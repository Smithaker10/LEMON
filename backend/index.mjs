import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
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

async function scanAll(tableName) {
  const items = [];
  let ExclusiveStartKey = undefined;
  try {
    do {
      const res = await ddb.send(new ScanCommand({ TableName: tableName, ExclusiveStartKey }));
      if (res.Items) items.push(...res.Items);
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

    if (method === 'POST' && rawPath === '/workers') {
      if (!body.id) return respond(400, { error: 'Missing worker id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_workers', Item: body }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/posters') {
      if (!body.id) return respond(400, { error: 'Missing poster id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_posters', Item: body }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/jobs') {
      if (!body.id) return respond(400, { error: 'Missing job id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_jobs', Item: body }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/referrals') {
      if (!body.id) return respond(400, { error: 'Missing referral id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_referrals', Item: body }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/disputes') {
      if (!body.id) return respond(400, { error: 'Missing dispute id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_disputes', Item: body }));
      return respond(200, { ok: true, id: body.id });
    }

    if (method === 'POST' && rawPath === '/deletion-requests') {
      if (!body.id) return respond(400, { error: 'Missing request id' });
      await ddb.send(new PutCommand({ TableName: 'lemon_deletion_requests', Item: body }));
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
