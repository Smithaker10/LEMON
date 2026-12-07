import crypto from 'node:crypto';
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
const PAYMENTS_TABLE = process.env.PAYMENTS_TABLE || 'lemon_payments';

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

function isAuthorizedAdminOrWebhook(event, body) {
  const headers = event.headers || {};
  const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET || '';
  const providedSecret = headers['x-payment-secret'] || headers['X-Payment-Secret'] || body.webhookSecret || '';
  if (webhookSecret && providedSecret && providedSecret === webhookSecret) {
    return true;
  }
  const cleanPhone = String(body.adminPhone || body.phone || '').replace(/\D/g, '');
  const cleanPass = String(body.adminPassword || body.password || '').trim();
  const expectedPhone = process.env.ADMIN_PHONE || '';
  const expectedPass = process.env.ADMIN_PASSWORD || '';
  return Boolean(expectedPhone && expectedPass && cleanPhone === expectedPhone && cleanPass === expectedPass);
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

    if (method === 'POST' && (rawPath === '/admin/login' || rawPath === '/admin-login')) {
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

    // Payment Verification Flow: Initiate a pending payment session (idempotent per jobId)
    if (method === 'POST' && rawPath === '/payments/initiate') {
      const jobId = String(body.jobId || '').trim();
      const amount = Number(body.amount || 0);
      if (!jobId || !Number.isFinite(amount) || amount <= 0) {
        return respond(400, { ok: false, error: 'Missing valid jobId or amount' });
      }

      const existingRes = await ddb.send(new GetCommand({
        TableName: PAYMENTS_TABLE,
        Key: { id: jobId }
      }));
      const existing = unwrapItem(existingRes.Item);
      if (existing) {
        if (existing.consumed) {
          return respond(409, {
            ok: false,
            code: 'PAYMENT_ALREADY_USED',
            error: 'Payment for this Job ID has already been consumed.'
          });
        }
        return respond(200, {
          ok: true,
          alreadyExists: true,
          status: existing.status || 'pending',
          paymentRef: existing.paymentRef,
          jobId: existing.jobId || jobId,
          amount: existing.amount
        });
      }

      const paymentRecord = {
        id: jobId,
        jobId,
        posterId: String(body.posterId || ''),
        posterPhone: String(body.posterPhone || ''),
        amount,
        status: 'pending',
        paymentRef: `PAY-${jobId}-${Date.now().toString(36).toUpperCase()}`,
        consumed: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      try {
        await ddb.send(new PutCommand({
          TableName: PAYMENTS_TABLE,
          Item: paymentRecord,
          ConditionExpression: 'attribute_not_exists(id)'
        }));
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') {
          const retryRes = await ddb.send(new GetCommand({ TableName: PAYMENTS_TABLE, Key: { id: jobId } }));
          const retryItem = unwrapItem(retryRes.Item);
          return respond(200, {
            ok: true,
            alreadyExists: true,
            status: retryItem?.status || 'pending',
            paymentRef: retryItem?.paymentRef,
            jobId
          });
        }
        throw err;
      }

      return respond(200, {
        ok: true,
        status: 'pending',
        paymentRef: paymentRecord.paymentRef,
        jobId,
        amount
      });
    }

    // Payment Status Check: Called by Refresh button after app exit & reopen
    if ((method === 'GET' || method === 'POST') && (rawPath === '/payments/status' || rawPath === '/payment-status')) {
      const jobId = String(queryParams.jobId || body.jobId || '').trim();
      if (!jobId) {
        return respond(400, { ok: false, error: 'Missing jobId' });
      }

      const existingRes = await ddb.send(new GetCommand({
        TableName: PAYMENTS_TABLE,
        Key: { id: jobId }
      }));
      const payment = unwrapItem(existingRes.Item);

      if (!payment) {
        return respond(200, {
          ok: true,
          found: false,
          status: 'pending',
          jobId
        });
      }

      if (payment.consumed) {
        return respond(200, {
          ok: true,
          found: true,
          status: 'failed',
          code: 'PAYMENT_ALREADY_USED',
          error: 'This payment has already been used for a job submission.',
          jobId
        });
      }

      if (payment.status === 'verified') {
        return respond(200, {
          ok: true,
          found: true,
          status: 'verified',
          jobId,
          amount: payment.amount,
          paymentRef: payment.paymentRef,
          verificationToken: payment.verificationToken,
          verifiedAt: payment.verifiedAt
        });
      }

      if (payment.status === 'failed') {
        return respond(200, {
          ok: true,
          found: true,
          status: 'failed',
          jobId,
          reason: payment.reason || 'Payment failed'
        });
      }

      return respond(200, {
        ok: true,
        found: true,
        status: 'pending',
        jobId,
        amount: payment.amount,
        paymentRef: payment.paymentRef
      });
    }

    // Payment Gateway Webhook / Admin Payment Verification Endpoint (idempotent)
    if (method === 'POST' && rawPath === '/payments/verify') {
      if (!isAuthorizedAdminOrWebhook(event, body)) {
        return respond(403, { ok: false, error: 'Unauthorized payment verification request' });
      }

      const jobId = String(body.jobId || '').trim();
      const targetStatus = body.status === 'failed' ? 'failed' : 'verified';
      const amount = Number(body.amount || 0);
      if (!jobId) {
        return respond(400, { ok: false, error: 'Missing jobId' });
      }

      const existingRes = await ddb.send(new GetCommand({
        TableName: PAYMENTS_TABLE,
        Key: { id: jobId }
      }));
      const existing = unwrapItem(existingRes.Item);

      if (existing?.consumed) {
        return respond(409, {
          ok: false,
          code: 'PAYMENT_ALREADY_USED',
          error: 'Payment already consumed by a posted job'
        });
      }

      if (existing?.status === 'verified' && targetStatus === 'verified') {
        return respond(200, {
          ok: true,
          idempotent: true,
          status: 'verified',
          jobId,
          paymentRef: existing.paymentRef,
          verificationToken: existing.verificationToken,
          verifiedAt: existing.verifiedAt
        });
      }

      const verificationToken =
        targetStatus === 'verified'
          ? (existing?.verificationToken || `pv_${crypto.randomBytes(16).toString('hex')}`)
          : undefined;
      const nowIso = new Date().toISOString();

      const updatedRecord = {
        ...(existing || {
          id: jobId,
          jobId,
          posterId: String(body.posterId || ''),
          posterPhone: String(body.posterPhone || ''),
          paymentRef: `PAY-${jobId}-${Date.now().toString(36).toUpperCase()}`,
          consumed: false,
          createdAt: nowIso
        }),
        amount: amount > 0 ? amount : (existing?.amount || 20),
        status: targetStatus,
        transactionId: body.transactionId || existing?.transactionId,
        reason: targetStatus === 'failed' ? (body.reason || 'Payment failed') : undefined,
        verificationToken,
        verifiedAt: targetStatus === 'verified' ? nowIso : undefined,
        updatedAt: nowIso
      };

      await ddb.send(new PutCommand({
        TableName: PAYMENTS_TABLE,
        Item: updatedRecord
      }));

      return respond(200, {
        ok: true,
        status: targetStatus,
        jobId,
        amount: updatedRecord.amount,
        paymentRef: updatedRecord.paymentRef,
        verificationToken: updatedRecord.verificationToken,
        verifiedAt: updatedRecord.verifiedAt
      });
    }

    if (method === 'POST' && rawPath === '/jobs') {
      if (!body.id) return respond(400, { error: 'Missing job id' });
      const jobId = String(body.id).trim();

      const existingJobRes = await ddb.send(new GetCommand({
        TableName: 'lemon_jobs',
        Key: { id: jobId }
      }));
      const existingJob = unwrapItem(existingJobRes.Item);

      if (!existingJob) {
        // New job creation MUST be backed by a verified, unconsumed payment in lemon_payments
        const paymentRes = await ddb.send(new GetCommand({
          TableName: PAYMENTS_TABLE,
          Key: { id: jobId }
        }));
        const payment = unwrapItem(paymentRes.Item);

        if (!payment) {
          return respond(403, {
            ok: false,
            code: 'PAYMENT_REQUIRED',
            error: 'Payment verification record not found. Complete payment and refresh status first.'
          });
        }
        if (payment.consumed) {
          return respond(409, {
            ok: false,
            code: 'DUPLICATE_JOB_SUBMISSION',
            error: 'This payment has already been used to post a job.'
          });
        }
        if (payment.status !== 'verified') {
          return respond(403, {
            ok: false,
            code: 'PAYMENT_NOT_VERIFIED',
            error: payment.status === 'failed'
              ? 'Payment failed. Job submission rejected.'
              : 'Payment is still pending verification. Job submission rejected.'
          });
        }

        const expectedFee = Math.max(1, Number(body.workersRequired || 1)) * 20;
        if (Number(payment.amount) !== expectedFee) {
          return respond(403, {
            ok: false,
            code: 'PAYMENT_AMOUNT_MISMATCH',
            error: `Verified payment ₹${payment.amount} does not match required fee ₹${expectedFee}.`
          });
        }

        if (!body.paymentVerificationToken || body.paymentVerificationToken !== payment.verificationToken) {
          return respond(403, {
            ok: false,
            code: 'INVALID_VERIFICATION_TOKEN',
            error: 'Missing or invalid payment verification token.'
          });
        }

        // Atomically consume the payment record so concurrent requests cannot create duplicate jobs
        try {
          await ddb.send(new UpdateCommand({
            TableName: PAYMENTS_TABLE,
            Key: { id: jobId },
            UpdateExpression: 'SET consumed = :true, consumedJobId = :jid, consumedAt = :now',
            ConditionExpression: '#st = :verified AND (attribute_not_exists(consumed) OR consumed = :false)',
            ExpressionAttributeNames: { '#st': 'status' },
            ExpressionAttributeValues: {
              ':true': true,
              ':false': false,
              ':verified': 'verified',
              ':jid': jobId,
              ':now': new Date().toISOString()
            }
          }));
        } catch (err) {
          if (err.name === 'ConditionalCheckFailedException') {
            return respond(409, {
              ok: false,
              code: 'DUPLICATE_JOB_SUBMISSION',
              error: 'Payment already consumed or no longer verified.'
            });
          }
          throw err;
        }

        const authorizedJob = {
          ...body,
          id: jobId,
          paymentStatus: 'paid',
          adminApproved: true,
          platformPostingFee: expectedFee
        };

        try {
          await ddb.send(new PutCommand({
            TableName: 'lemon_jobs',
            Item: wrapItem(authorizedJob),
            ConditionExpression: 'attribute_not_exists(id)'
          }));
        } catch (err) {
          if (err.name === 'ConditionalCheckFailedException') {
            return respond(409, {
              ok: false,
              code: 'JOB_ALREADY_EXISTS',
              error: 'Job with this ID already exists.'
            });
          }
          throw err;
        }

        return respond(200, { ok: true, id: jobId, job: authorizedJob });
      }

      // Existing job updates: reject duplicate creation attempts, and prevent non-admin payment escalation
      if (body.paymentVerificationToken || body.isNewSubmission) {
        return respond(409, {
          ok: false,
          code: 'DUPLICATE_JOB_SUBMISSION',
          error: 'This job has already been posted.'
        });
      }
      const safeUpdate = {
        ...body,
        id: jobId,
        paymentStatus: isAuthorizedAdminOrWebhook(event, body) ? body.paymentStatus : existingJob.paymentStatus,
        adminApproved: isAuthorizedAdminOrWebhook(event, body) ? body.adminApproved : existingJob.adminApproved
      };
      await ddb.send(new PutCommand({ TableName: 'lemon_jobs', Item: wrapItem(safeUpdate) }));
      return respond(200, { ok: true, id: jobId });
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
