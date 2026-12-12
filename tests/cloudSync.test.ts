import { describe, expect, it } from 'vitest';
import {
  clearAdminSessionToken,
  getAdminSessionToken,
  normalizeCloudJobId,
  normalizeCloudPhone
} from '../src/services/cloudSync';

describe('cloudSync utilities', () => {
  it('normalizes phone numbers to the trailing 10 digits', () => {
    expect(normalizeCloudPhone('+91 98765-43210')).toBe('9876543210');
    expect(normalizeCloudPhone('09876543210')).toBe('9876543210');
    expect(normalizeCloudPhone('9876543210')).toBe('9876543210');
    expect(normalizeCloudPhone('')).toBe('');
  });

  it('normalizes 5-digit job IDs cleanly', () => {
    expect(normalizeCloudJobId(' 12345 ')).toBe('12345');
    expect(normalizeCloudJobId('job-12345')).toBe('12345');
  });

  it('clears admin session token cleanly', () => {
    clearAdminSessionToken();
    expect(getAdminSessionToken()).toBe('');
  });
});
