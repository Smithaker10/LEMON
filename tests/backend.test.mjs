import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tables = {
  lemon_jobs: new Map(),
  lemon_payments: new Map(),
  lemon_otps: new Map(),
  lemon_workers: new Map(),
  lemon_posters: new Map(),
  lemon_referrals: new Map(),
  lemon_disputes: new Map(),
  lemon_deletion_requests: new Map()
};

function unwrapAttr(attr) {
  if (!attr || typeof attr !== 'object') return attr;
  if ('S' in attr) return attr.S;
  if ('N' in attr) return Number(attr.N);
  if ('BOOL' in attr) return Boolean(attr.BOOL);
  if ('NULL' in attr) return null;
  if ('M' in attr) {
    const out = {};
    for (const [k, v] of Object.entries(attr.M)) out[k] = unwrapAttr(v);
    return out;
  }
  if ('L' in attr) return attr.L.map(unwrapAttr);
  return attr;
}

function wrapAttr(val) {
  if (val === null || val === undefined) return { NULL: true };
  if (typeof val === 'string') return { S: val };
  if (typeof val === 'number') return { N: String(val) };
  if (typeof val === 'boolean') return { BOOL: val };
  if (Array.isArray(val)) return { L: val.map(wrapAttr) };
  if (typeof val === 'object') {
    const m = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) m[k] = wrapAttr(v);
    }
    return { M: m };
  }
  return { S: String(val) };
}

function unwrapItemDdb(item) {
  const out = {};
  for (const [k, v] of Object.entries(item)) out[k] = unwrapAttr(v);
  return out;
}

function wrapItemDdb(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = wrapAttr(v);
  }
  return out;
}

describe('backend/index.mjs security and API routes', () => {
  let ddbServer;
  let handler;
  let issueAdminToken;
  let verifyAdminToken;

  beforeAll(async () => {
    ddbServer = http.createServer(async (req, res) => {
      const target = String(req.headers['x-amz-target'] || '');
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      const tbl = tables[body.TableName];
      if (!tbl) {
        res.writeHead(400, { 'Content-Type': 'application/x-amz-json-1.0' });
        res.end(JSON.stringify({ __type: 'ResourceNotFoundException' }));
        return;
      }
      if (target.endsWith('GetItem')) {
        const item = tbl.get(body.Key?.id?.S);
        res.writeHead(200, { 'Content-Type': 'application/x-amz-json-1.0' });
        res.end(JSON.stringify(item ? { Item: wrapItemDdb(item) } : {}));
        return;
      }
      if (target.endsWith('PutItem')) {
        const item = unwrapItemDdb(body.Item);
        if (body.ConditionExpression?.includes('attribute_not_exists(id)') && tbl.has(item.id)) {
          res.writeHead(400, { 'Content-Type': 'application/x-amz-json-1.0' });
          res.end(JSON.stringify({ __type: 'ConditionalCheckFailedException' }));
          return;
        }
        tbl.set(item.id, item);
        res.writeHead(200, { 'Content-Type': 'application/x-amz-json-1.0' });
        res.end(JSON.stringify({}));
        return;
      }
      if (target.endsWith('DeleteItem')) {
        tbl.delete(body.Key?.id?.S);
        res.writeHead(200, { 'Content-Type': 'application/x-amz-json-1.0' });
        res.end(JSON.stringify({}));
        return;
      }
      if (target.endsWith('UpdateItem')) {
        const id = body.Key?.id?.S;
        const existing = tbl.get(id);
        if (!existing) {
          res.writeHead(400, { 'Content-Type': 'application/x-amz-json-1.0' });
          res.end(JSON.stringify({ __type: 'ConditionalCheckFailedException' }));
          return;
        }
        const vals = body.ExpressionAttributeValues || {};
        if (body.UpdateExpression?.includes('attempts')) {
          existing.attempts = Number(existing.attempts || 0) + 1;
        }
        if (vals[':true']) existing.consumed = true;
        tbl.set(id, existing);
        res.writeHead(200, { 'Content-Type': 'application/x-amz-json-1.0' });
        res.end(JSON.stringify({}));
        return;
      }
      if (target.endsWith('Scan')) {
        res.writeHead(200, { 'Content-Type': 'application/x-amz-json-1.0' });
        res.end(JSON.stringify({ Items: Array.from(tbl.values()).map(wrapItemDdb) }));
        return;
      }
      res.writeHead(400);
      res.end();
    });

    await new Promise((resolve) => ddbServer.listen(0, '127.0.0.1', resolve));
    const ddbEndpoint = `http://127.0.0.1:${ddbServer.address().port}`;
    process.env.AWS_REGION = 'ap-south-1';
    process.env.AWS_ACCESS_KEY_ID = 'test-dummy-key-id';
    process.env.AWS_SECRET_ACCESS_KEY = 'test-dummy-secret';
    process.env.AWS_ENDPOINT_URL = ddbEndpoint;
    process.env.AWS_ENDPOINT_URL_DYNAMODB = ddbEndpoint;
    process.env.ADMIN_PHONE = '9999988888';
    process.env.ADMIN_PASSWORD = 'test-admin-password';
    process.env.ADMIN_JWT_SECRET = 'test-jwt-secret-key';
    process.env.DISABLE_SNS_SEND = 'true';

    const mod = await import('../backend/index.mjs');
    handler = mod.handler;
    issueAdminToken = mod.issueAdminToken;
    verifyAdminToken = mod.verifyAdminToken;
  });

  afterAll(() => {
    ddbServer?.close();
  });

  it('enforces CORS allowlist and rejects disallowed origins', async () => {
    const allowed = await handler({
      requestContext: { http: { method: 'GET', sourceIp: '127.0.0.1' } },
      rawPath: '/health',
      headers: { origin: 'https://smithaker10.github.io' }
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.headers['Access-Control-Allow-Origin']).toBe('https://smithaker10.github.io');

    const denied = await handler({
      requestContext: { http: { method: 'GET', sourceIp: '127.0.0.1' } },
      rawPath: '/health',
      headers: { origin: 'https://evil-attacker.example.com' }
    });
    expect(denied.statusCode).toBe(403);
  });

  it('issues and verifies HMAC-SHA256 admin JWT tokens and rejects forged tokens', async () => {
    const loginRes = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.1' } },
      rawPath: '/admin-login',
      body: JSON.stringify({ phone: '9999988888', password: 'test-admin-password' })
    });
    expect(loginRes.statusCode).toBe(200);
    const loginJson = JSON.parse(loginRes.body);
    expect(loginJson.ok).toBe(true);
    expect(verifyAdminToken(loginJson.token)?.role).toBe('admin');

    expect(verifyAdminToken('forged.jwt.signature')).toBeNull();
    expect(verifyAdminToken(`${issueAdminToken('9999988888')}tampered`)).toBeNull();

    const verifiedPay = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.1' } },
      rawPath: '/payments/verify',
      headers: { authorization: `Bearer ${loginJson.token}` },
      body: JSON.stringify({ jobId: '54321', status: 'verified', amount: 40 })
    });
    expect(verifiedPay.statusCode).toBe(200);

    const forgedPay = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.1' } },
      rawPath: '/payments/verify',
      headers: { authorization: 'Bearer invalid.token.here' },
      body: JSON.stringify({ jobId: '54321', status: 'verified', amount: 40 })
    });
    expect(forgedPay.statusCode).toBe(403);
  });

  it('rejects hardcoded OTP bypasses and enforces attempt limits on salted hashed OTPs', async () => {
    const sendRes = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.2' } },
      rawPath: '/auth/send-otp',
      body: JSON.stringify({ phone: '9876543210' })
    });
    expect(sendRes.statusCode).toBe(200);
    expect(tables.lemon_otps.get('9876543210')?.otpHash).toMatch(/^[0-9a-f]{64}$/);

    // Hardcoded bypass 123456/000000 MUST fail
    const bypassRes = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.2' } },
      rawPath: '/auth/verify-otp',
      body: JSON.stringify({ phone: '9876543210', code: '123456' })
    });
    expect(bypassRes.statusCode).toBe(401);

    // Exhaust max attempts (5 wrong tries -> 6th attempt returns 429)
    for (let i = 0; i < 4; i++) {
      const r = await handler({
        requestContext: { http: { method: 'POST', sourceIp: '10.0.0.2' } },
        rawPath: '/auth/verify-otp',
        body: JSON.stringify({ phone: '9876543210', code: '999999' })
      });
      expect(r.statusCode).toBe(401);
    }
    const lockedRes = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.2' } },
      rawPath: '/auth/verify-otp',
      body: JSON.stringify({ phone: '9876543210', code: '999999' })
    });
    expect(lockedRes.statusCode).toBe(429);
  });

  it('issues presigned S3 upload URLs only for valid folder, contentType, and size', async () => {
    const okRes = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.3' } },
      rawPath: '/media/presign',
      body: JSON.stringify({ folder: 'worker_photos', contentType: 'image/jpeg', sizeBytes: 45000 })
    });
    expect(okRes.statusCode).toBe(200);
    const okJson = JSON.parse(okRes.body);
    expect(okJson.uploadUrl).toContain('X-Amz-Signature=');
    expect(okJson.fileUrl).toContain('worker_photos/');

    const badFolder = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.3' } },
      rawPath: '/media/presign',
      body: JSON.stringify({ folder: '../etc', contentType: 'image/jpeg', sizeBytes: 1000 })
    });
    expect(badFolder.statusCode).toBe(400);

    const badSize = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.3' } },
      rawPath: '/media/presign',
      body: JSON.stringify({ folder: 'chats', contentType: 'audio/webm', sizeBytes: 9 * 1024 * 1024 })
    });
    expect(badSize.statusCode).toBe(400);
  });

  it('rejects oversized >1MB JSON payloads cleanly with 413', async () => {
    const big = await handler({
      requestContext: { http: { method: 'POST', sourceIp: '10.0.0.4' } },
      rawPath: '/workers',
      body: JSON.stringify({ id: 'w-big', pad: 'x'.repeat(1_100_000) })
    });
    expect(big.statusCode).toBe(413);
  });
});
