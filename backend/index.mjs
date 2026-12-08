import crypto from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  ScanCommand,
  PutCommand,
  GetCommand,
  UpdateCommand,
  DeleteCommand
} from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

const REGION = process.env.AWS_REGION || 'ap-south-1';
const MEDIA_BUCKET = process.env.MEDIA_BUCKET || 'lemon-app-mx3g9hk5';
const PAYMENTS_TABLE = process.env.PAYMENTS_TABLE || 'lemon_payments';
const OTP_TABLE = process.env.OTP_TABLE || 'lemon_otps';
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB payload cap
const ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET || crypto.randomBytes(32).toString('hex');

const DEFAULT_ALLOWED_ORIGINS = [
  'https://smithaker10.github.io',
  'https://localhost',
  'capacitor://localhost',
  'http://localhost:5173',
  'http://127.0.0.1:5173'
];
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS.join(','))
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

const ALLOWED_MEDIA_FOLDERS = new Set([
  'payment_proofs',
  'activation_proofs',
  'worker_photos',
  'poster_photos',
  'profile_photos',
  'chats',
  'voice_jds',
  'disputes'
]);

const ALLOWED_MEDIA_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['audio/webm', 'webm'],
  ['audio/mp4', 'm4a'],
  ['audio/mpeg', 'mp3']
]);

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), {
  marshallOptions: { removeUndefinedValues: true }
});
const s3 = new S3Client({ region: REGION });
const sns = new SNSClient({ region: REGION });

const rateLimitStore = new Map();

function checkRateLimit(bucketKey, maxRequests, windowMs) {
  const now = Date.now();
  const entries = (rateLimitStore.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (entries.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - entries[0])) / 1000));
    rateLimitStore.set(bucketKey, entries);
    return { allowed: false, retryAfterSec };
  }
  entries.push(now);
  rateLimitStore.set(bucketKey, entries);
  return { allowed: true, retryAfterSec: 0 };
}

function getRequestOrigin(event) {
  const headers = event?.headers || {};
  return String(headers.origin || headers.Origin || '').trim();
}

function buildCorsHeaders(event) {
  const origin = getRequestOrigin(event);
  const headers = {
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Payment-Secret',
    'Vary': 'Origin',
    'Content-Type': 'application/json'
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

const respond = (statusCode, body, event = null) => ({
  statusCode,
  headers: buildCorsHeaders(event),
  body: JSON.stringify(body)
});

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

export function issueAdminToken(phone) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: String(phone),
      role: 'admin',
      iat: nowSec,
      exp: nowSec + 12 * 60 * 60
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createHmac('sha256', ADMIN_JWT_SECRET)
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
}

export function verifyAdminToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest();
  let providedSig;
  try {
    providedSig = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (providedSig.length !== expectedSig.length || !crypto.timingSafeEqual(providedSig, expectedSig)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(payload));
    if (parsed?.role !== 'admin' || typeof parsed.exp !== 'number') return null;
    if (Math.floor(Date.now() / 1000) >= parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function normalizeTenDigitPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : '';
  return /^\d{10}$/.test(ten) ? ten : '';
}

function isValidEntityId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9._:-]{2,80}$/.test(id.trim());
}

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
  const headers = event?.headers || {};
  const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET || '';
  const providedSecret = headers['x-payment-secret'] || headers['X-Payment-Secret'] || body?.webhookSecret || '';
  if (webhookSecret && providedSecret && providedSecret === webhookSecret) {
    return true;
  }
  const authHeader = String(headers.authorization || headers.Authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    const verified = verifyAdminToken(authHeader.slice(7).trim());
    if (verified) return true;
  }
  const cleanPhone = String(body?.adminPhone || body?.phone || '').replace(/\D/g, '');
  const cleanPass = String(body?.adminPassword || body?.password || '').trim();
  const expectedPhone = process.env.ADMIN_PHONE || '';
  const expectedPass = process.env.ADMIN_PASSWORD || '';
  return Boolean(expectedPhone && expectedPass && cleanPhone === expectedPhone && cleanPass === expectedPass);
}

export const handler = async (event) => {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET';
  const rawPath = event.rawPath || event.path || '/';
  const queryParams = event.queryStringParameters || {};
  const reqOrigin = getRequestOrigin(event);
  const clientIp =
    event.requestContext?.http?.sourceIp ||
    event.requestContext?.identity?.sourceIp ||
    'unknown';

  if (reqOrigin && !ALLOWED_ORIGINS.has(reqOrigin)) {
    return {
      statusCode: 403,
      headers: { 'Content-Type': 'application/json', Vary: 'Origin' },
      body: JSON.stringify({ ok: false, error: 'Origin not allowed' })
    };
  }

  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: buildCorsHeaders(event), body: '' };
  }

  let body = {};
  if (event.body) {
    const rawStr = typeof event.body === 'string' ? event.body : JSON.stringify(event.body);
    if (Buffer.byteLength(rawStr, 'utf8') > MAX_BODY_BYTES) {
      return respond(413, { ok: false, error: 'Payload too large (max 1MB)' }, event);
    }
    try {
      body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return respond(400, { ok: false, error: 'Request body must be a JSON object' }, event);
      }
    } catch {
      return respond(400, { ok: false, error: 'Invalid JSON body' }, event);
    }
  }

  try {
    if (method === 'GET' && rawPath === '/health') {
      return respond(200, { ok: true, service: 'digital-labour-naka-api', ts: Date.now() }, event);
    }

    if (method === 'POST' && rawPath === '/auth/send-otp') {
      const cleanPhone = normalizeTenDigitPhone(body.phone);
      if (!cleanPhone) {
        return respond(400, { ok: false, error: 'Valid 10-digit phone number required' }, event);
      }
      const rl = checkRateLimit(`otp-send:${cleanPhone}:${clientIp}`, 3, 10 * 60 * 1000);
      if (!rl.allowed) {
        return respond(429, { ok: false, error: `Too many OTP requests. Retry in ${rl.retryAfterSec}s.` }, event);
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const otpHash = crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
      const expiresAt = Date.now() + 5 * 60 * 1000;

      await ddb.send(
        new PutCommand({
          TableName: OTP_TABLE,
          Item: {
            id: cleanPhone,
            salt,
            otpHash,
            attempts: 0,
            expiresAt,
            createdAt: new Date().toISOString()
          }
        })
      );

      if (process.env.DISABLE_SNS_SEND !== 'true') {
        const message = `Your Digital Labour Naka verification code is: ${otp}. Valid for 5 minutes. Do not share.`;
        await sns.send(
          new PublishCommand({
            Message: message,
            PhoneNumber: `+91${cleanPhone}`,
            MessageAttributes: {
              'AWS.SNS.SMS.SMSType': {
                DataType: 'String',
                StringValue: 'Transactional'
              }
            }
          })
        );
      }

      return respond(200, { ok: true, expiresInSec: 300 }, event);
    }

    if (method === 'POST' && rawPath === '/auth/verify-otp') {
      const cleanPhone = normalizeTenDigitPhone(body.phone);
      const cleanCode = String(body.code || '').trim();
      if (!cleanPhone || !/^\d{6}$/.test(cleanCode)) {
        return respond(400, { ok: false, error: 'Valid 10-digit phone and 6-digit code required' }, event);
      }
      const rl = checkRateLimit(`otp-verify:${cleanPhone}:${clientIp}`, 10, 10 * 60 * 1000);
      if (!rl.allowed) {
        return respond(429, { ok: false, error: `Too many attempts. Retry in ${rl.retryAfterSec}s.` }, event);
      }

      const otpRes = await ddb.send(new GetCommand({ TableName: OTP_TABLE, Key: { id: cleanPhone } }));
      const record = unwrapItem(otpRes.Item);
      if (!record || !record.salt || !record.otpHash) {
        return respond(401, { ok: false, error: 'No active OTP found. Request a new code.' }, event);
      }
      if (Date.now() > Number(record.expiresAt || 0)) {
        await ddb.send(new DeleteCommand({ TableName: OTP_TABLE, Key: { id: cleanPhone } })).catch(() => {});
        return respond(401, { ok: false, error: 'OTP expired. Request a new code.' }, event);
      }
      if (Number(record.attempts || 0) >= 5) {
        await ddb.send(new DeleteCommand({ TableName: OTP_TABLE, Key: { id: cleanPhone } })).catch(() => {});
        return respond(429, { ok: false, error: 'Maximum verification attempts exceeded. Request a new code.' }, event);
      }

      const candidateHash = crypto.createHash('sha256').update(`${record.salt}:${cleanCode}`).digest('hex');
      const expectedBuf = Buffer.from(record.otpHash, 'hex');
      const candidateBuf = Buffer.from(candidateHash, 'hex');
      const matched = expectedBuf.length === candidateBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf);

      if (!matched) {
        await ddb.send(
          new UpdateCommand({
            TableName: OTP_TABLE,
            Key: { id: cleanPhone },
            UpdateExpression: 'SET attempts = if_not_exists(attempts, :z) + :one',
            ExpressionAttributeValues: { ':z': 0, ':one': 1 }
          })
        );
        return respond(401, { ok: false, error: 'Invalid OTP code' }, event);
      }

      await ddb.send(new DeleteCommand({ TableName: OTP_TABLE, Key: { id: cleanPhone } })).catch(() => {});
      return respond(200, { ok: true, phone: cleanPhone, verified: true }, event);
    }

    if (method === 'GET' && rawPath === '/jobs') {
      const allJobs = await scanAll('lemon_jobs');
      const scope = queryParams.scope || 'active';
      const jobs = scope === 'all' ? allJobs : allJobs.filter(isActiveOrRecentJob);
      return respond(200, { ok: true, jobs, total: jobs.length }, event);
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
      }, event);
    }

    if (method === 'POST' && (rawPath === '/admin/login' || rawPath === '/admin-login')) {
      const rl = checkRateLimit(`admin-login:${clientIp}`, 8, 15 * 60 * 1000);
      if (!rl.allowed) {
        return respond(429, { ok: false, error: `Too many login attempts. Retry in ${rl.retryAfterSec}s.` }, event);
      }
      const cleanPhone = String(body.phone || '').replace(/\D/g, '');
      const cleanPass = String(body.password || '').trim();
      const expectedPhone = process.env.ADMIN_PHONE || '';
      const expectedPass = process.env.ADMIN_PASSWORD || '';

      if (expectedPhone && expectedPass && cleanPhone === expectedPhone && cleanPass === expectedPass) {
        const token = issueAdminToken(cleanPhone);
        return respond(200, { ok: true, role: 'admin', token }, event);
      }
      return respond(401, { ok: false, error: 'Invalid admin credentials' }, event);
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

    if (method === 'POST' && rawPath === '/media/presign') {
      const rl = checkRateLimit(`media-presign:${clientIp}`, 20, 5 * 60 * 1000);
      if (!rl.allowed) {
        return respond(429, { ok: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, event);
      }
      const folder = String(body.folder || '').trim();
      const contentType = String(body.contentType || '').trim();
      const sizeBytes = Number(body.sizeBytes || 0);

      if (!ALLOWED_MEDIA_FOLDERS.has(folder)) {
        return respond(400, { ok: false, error: 'Invalid media folder' }, event);
      }
      const ext = ALLOWED_MEDIA_TYPES.get(contentType);
      if (!ext) {
        return respond(400, { ok: false, error: 'Unsupported media contentType' }, event);
      }
      if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > 5 * 1024 * 1024) {
        return respond(400, { ok: false, error: 'Invalid sizeBytes (must be 1 byte to 5MB)' }, event);
      }

      const key = `${folder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const cmd = new PutObjectCommand({
        Bucket: MEDIA_BUCKET,
        Key: key,
        ContentType: contentType,
        ContentLength: sizeBytes
      });
      const uploadUrl = await getSignedUrl(s3, cmd, { expiresIn: 60 });
      const fileUrl = `https://${MEDIA_BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
      return respond(200, { ok: true, uploadUrl, fileUrl, key, expiresIn: 60 }, event);
    }

    if (method === 'POST' && rawPath === '/upload-media') {
      const { base64, folder = 'payment_proofs', contentType = 'image/jpeg' } = body;
      if (!base64 || typeof base64 !== 'string') {
        return respond(400, { ok: false, error: 'Missing base64 data' }, event);
      }
      if (!ALLOWED_MEDIA_FOLDERS.has(String(folder))) {
        return respond(400, { ok: false, error: 'Invalid media folder' }, event);
      }
      const ext = ALLOWED_MEDIA_TYPES.get(String(contentType));
      if (!ext) {
        return respond(400, { ok: false, error: 'Unsupported contentType' }, event);
      }
      const cleanB64 = base64.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.byteLength === 0 || buffer.byteLength > 5 * 1024 * 1024) {
        return respond(400, { ok: false, error: 'Media size must be between 1B and 5MB' }, event);
      }
      const key = `${folder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      await s3.send(new PutObjectCommand({
        Bucket: MEDIA_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: contentType
      }));
      const url = `https://${MEDIA_BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
      return respond(200, { ok: true, url }, event);
    }

    return respond(404, { error: `Route not found: ${method} ${rawPath}` }, event);
  } catch (err) {
    console.error('Lambda error:', err);
    return respond(500, { error: err.message || 'Internal server error' }, event);
  }
};
