import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  ScanCommand,
  PutCommand,
  GetCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const REGION = process.env.AWS_REGION || 'ap-south-1';
const MEDIA_BUCKET = process.env.MEDIA_BUCKET || 'lemon-app-mx3g9hk5';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), {
  marshallOptions: { removeUndefinedValues: true }
});
const s3 = new S3Client({ region: REGION });

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Content-Type': 'application/json'
};

const respond = (statusCode, body) => ({
  statusCode,
  headers: CORS_HEADERS,
  body: JSON.stringify(body)
});

function unwrapItem(item) {
  if (!item) return null;
  if (typeof item.payload === 'string') {
    try {
      return JSON.parse(item.payload);
    } catch {
      return null;
    }
  }
  return item;
}

function wrapItem(record) {
  return {
    id: record.id,
    payload: JSON.stringify(record)
  };
}

function isActiveOrRecentJob(job) {
  if (!job || !job.id) return false;
  if (job.status === 'upcoming' || job.status === 'assigned' || job.status === 'accepted') {
    return true;
  }
  // Keep recently completed jobs (last 48 hours) so workers & posters can still submit ratings
  if (job.status === 'completed') {
    const refDateStr = job.completedAt || job.targetDate;
    if (!refDateStr) return true;
    const refMs = Date.parse(refDateStr);
    if (Number.isNaN(refMs)) return true;
    const twoDaysMs = 48 * 60 * 60 * 1000;
    return Date.now() - refMs <= twoDaysMs;
  }
  return false;
}

async function scanAll(tableName) {
  const items = [];
  let ExclusiveStartKey = undefined;
  try {
    do {
      const res = await ddb.send(new ScanCommand({ TableName: tableName, ExclusiveStartKey }));
      if (res.Items) {
        for (const raw of res.Items) {
          const parsed = unwrapItem(raw);
          if (parsed) items.push(parsed);
        }
      }
      ExclusiveStartKey = res.LastEvaluatedKey;
    } while (ExclusiveStartKey);
  } catch (err) {
    console.warn(`Scan error on ${tableName}:`, err.message);
  }
  return items;
}

export const handler = async (event) => {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET';
  const rawPath = event.rawPath || event.path || '/';
  const queryParams = event.queryStringParameters || {};

  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  let body = {};
  if (event.body) {
    try {
      body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    } catch {
      return respond(400, { error: 'Invalid JSON body' });
    }
  }

  try {
    if (method === 'GET' && rawPath === '/health') {
      return respond(200, { ok: true, service: 'digital-labour-chowk-api', ts: Date.now() });
    }

    if (method === 'GET' && rawPath === '/jobs') {
      const allJobs = await scanAll('lemon_jobs');
      const scope = queryParams.scope || 'active';
      const jobs = scope === 'all' ? allJobs : allJobs.filter(isActiveOrRecentJob);
      return respond(200, { ok: true, jobs, total: jobs.length });
    }

    if (method === 'GET' && rawPath === '/sync') {
      const [jobs, workers, posters, referralAccounts, disputes, dataDeletionRequests] = await Promise.all([
        scanAll('lemon_jobs'),
        scanAll('lemon_workers'),
        scanAll('lemon_posters'),
        scanAll('lemon_referrals'),
        scanAll('lemon_disputes'),
        scanAll('lemon_deletion_requests')
      ]);
      return respond(200, {
        ok: true,
        jobs,
        workers,
        posters,
        referralAccounts,
        disputes,
        dataDeletionRequests,
        syncedAt: new Date().toISOString()
      });
    }

    if (method === 'POST' && rawPath === '/admin/login') {
      const cleanPhone = String(body.phone || '').replace(/\D/g, '');
      const cleanPass = String(body.password || '').trim();
      const expectedPhone = process.env.ADMIN_PHONE || '';
      const expectedPass = process.env.ADMIN_PASSWORD || '';

      if (expectedPhone && expectedPass && cleanPhone === expectedPhone && cleanPass === expectedPass) {
        return respond(200, { ok: true, role: 'admin', token: `adm_${Date.now()}` });
      }
      return respond(401, { ok: false, error: 'Invalid admin credentials' });
    }

    // Atomic slot-checked job application using optimistic locking (ConditionExpression)
    if (method === 'POST' && rawPath === '/jobs/apply') {
      const { jobId, worker } = body;
      if (!jobId || !worker?.workerId) {
        return respond(400, { ok: false, error: 'Missing jobId or worker.workerId' });
      }

      const MAX_RETRIES = 5;
      for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        const existingRes = await ddb.send(new GetCommand({
          TableName: 'lemon_jobs',
          Key: { id: jobId }
        }));
        const rawItem = existingRes.Item;
        if (!rawItem) {
          return respond(404, { ok: false, error: 'Job not found' });
        }

        const job = unwrapItem(rawItem);
        if (!job) {
          return respond(500, { ok: false, error: 'Corrupted job payload' });
        }

        const assignedWorkers = Array.isArray(job.assignedWorkers) ? job.assignedWorkers : [];
        if (assignedWorkers.some((w) => w.workerId === worker.workerId)) {
          return respond(200, { ok: true, alreadyApplied: true, job });
        }

        const filledCount = assignedWorkers.filter((w) =>
          ['applied', 'accepted', 'checked_in'].includes(w.status)
        ).length;

        if (filledCount >= (job.workersRequired || 1)) {
          return respond(409, { ok: false, code: 'JOB_FULL', error: 'Job is already full', job });
        }

        const newAssignment = {
          workerId: worker.workerId,
          workerName: worker.workerName || 'Worker',
          skills: Array.isArray(worker.skills) ? worker.skills : [],
          status: 'applied',
          appliedAt: worker.appliedAt || 'હમણાં જ (Just now)'
        };

        const updatedJob = {
          ...job,
          workersAssignedCount: filledCount + 1,
          assignedWorkers: [...assignedWorkers, newAssignment],
          timeline: [
            ...(Array.isArray(job.timeline) ? job.timeline : []),
            {
              timestamp: 'હમણાં જ',
              event: `${newAssignment.workerName} દ્વારા અરજી કરવામાં આવી`
            }
          ]
        };

        const newPayload = JSON.stringify(updatedJob);

        try {
          if (typeof rawItem.payload === 'string') {
            await ddb.send(new UpdateCommand({
              TableName: 'lemon_jobs',
              Key: { id: jobId },
              UpdateExpression: 'SET #p = :newPayload',
              ConditionExpression: '#p = :expectedPayload',
              ExpressionAttributeNames: { '#p': 'payload' },
              ExpressionAttributeValues: {
                ':newPayload': newPayload,
                ':expectedPayload': rawItem.payload
              }
            }));
          } else {
            await ddb.send(new PutCommand({
              TableName: 'lemon_jobs',
              Item: wrapItem(updatedJob)
            }));
          }
          return respond(200, { ok: true, job: updatedJob });
        } catch (err) {
          if (err.name === 'ConditionalCheckFailedException' && attempt < MAX_RETRIES - 1) {
            continue;
          }
          if (err.name === 'ConditionalCheckFailedException') {
            return respond(409, { ok: false, code: 'CONFLICT', error: 'High demand, please retry' });
          }
          throw err;
        }
      }
      return respond(409, { ok: false, code: 'CONFLICT', error: 'High demand, please retry' });
    }

    if (method === 'POST' && rawPath === '/workers') {
      if (!body.id) return respond(400, { error: 'Missing worker id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_workers', Item: wrapItem(body) }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/posters') {
      if (!body.id) return respond(400, { error: 'Missing poster id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_posters', Item: wrapItem(body) }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/jobs') {
      if (!body.id) return respond(400, { error: 'Missing job id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_jobs', Item: wrapItem(body) }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/referrals') {
      if (!body.id) return respond(400, { error: 'Missing referral id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_referrals', Item: wrapItem(body) }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/disputes') {
      if (!body.id) return respond(400, { error: 'Missing dispute id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_disputes', Item: wrapItem(body) }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/deletion-requests') {
      if (!body.id) return respond(400, { error: 'Missing request id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_deletion_requests', Item: wrapItem(body) }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/upload-media') {
      const { base64, folder = 'uploads', contentType = 'image/jpeg' } = body;
      if (!base64) return respond(400, { error: 'Missing base64 data' });
      const cleanB64 = base64.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(cleanB64, 'base64');
      const ext = contentType.includes('png') ? 'png' : contentType.includes('webm') ? 'webm' : 'jpg';
      const key = `media/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      await s3.send(new PutObjectCommand({
        Bucket: MEDIA_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: contentType
      }));
      const url = `https://${MEDIA_BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
      return respond(200, { ok: true, url });
    }

    return respond(404, { error: `Route not found: ${method} ${rawPath}` });
  } catch (err) {
    console.error('Lambda error:', err);
    return respond(500, { error: err.message || 'Internal server error' });
  }
};
