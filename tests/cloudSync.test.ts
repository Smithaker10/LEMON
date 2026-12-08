import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearAdminSessionToken,
  getAdminSessionToken,
  normalizeCloudPhone,
  syncAllFromCloud,
  verifyAdminLogin
} from '../src/services/cloudSync';

describe('cloudSync utilities and API client', () => {
  afterEach(() => {
    clearAdminSessionToken();
    vi.restoreAllMocks();
  });

  it('normalizes phone numbers to the trailing 10 digits', () => {
    expect(normalizeCloudPhone('+91 98765-43210')).toBe('9876543210');
    expect(normalizeCloudPhone('09876543210')).toBe('9876543210');
    expect(normalizeCloudPhone('9876543210')).toBe('9876543210');
    expect(normalizeCloudPhone('')).toBe('');
  });

  it('caches admin bearer token returned by verifyAdminLogin', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: true, role: 'admin', token: 'jwt.header.sig' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    );

    const ok = await verifyAdminLogin('9876543210', 'secret');
    expect(ok).toBe(true);
    expect(getAdminSessionToken()).toBe('jwt.header.sig');
  });

  it('returns false when admin login returns 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false }), { status: 401 }))
    );

    const ok = await verifyAdminLogin('9876543210', 'wrong');
    expect(ok).toBe(false);
    expect(getAdminSessionToken()).toBe('');
  });

  it('parses DynamoDB VTL Items payloads across collections and separates media/payment items', async () => {
    const vtl = (items: unknown[]) =>
      new Response(
        JSON.stringify({
          Items: items.map((obj: any) => ({ id: { S: obj.id }, payload: { S: JSON.stringify(obj) } }))
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL) => {
        const u = String(url);
        if (u.endsWith('/jobs')) return vtl([{ id: '12345', title: 'Job A' }, { id: '99999', deleted: true }]);
        if (u.endsWith('/referrals')) {
          return vtl([
            { id: 'ref-1', code: 'LEM123', ownerPhone: '9876543210' },
            { id: 'media-1', type: 'cloud_media_bucket', folder: 'worker_photos', dataUrl: 'data:image/jpeg;base64,abc' },
            { id: 'pay-12345', type: 'job_payment_request', jobId: '12345', amount: 20, status: 'pending' }
          ]);
        }
        return vtl([]);
      })
    );

    const synced = await syncAllFromCloud();
    expect(synced.jobs).toHaveLength(1);
    expect(synced.jobs[0].id).toBe('12345');
    expect(synced.referralAccounts).toHaveLength(1);
    expect(synced.mediaItems).toHaveLength(1);
    expect(synced.paymentRequests).toHaveLength(1);
  });
});
