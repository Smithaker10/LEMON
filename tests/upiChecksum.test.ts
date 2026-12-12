import { describe, expect, it } from 'vitest';
import { calculateUniqueUpiAmount, buildUpiPaymentUri } from '../src/utils/upiChecksum';
import { maskAadhaar } from '../src/utils/aadhaarMask';

describe('unique UPI amount checksum & Aadhaar masking', () => {
  it('computes 208.28 for 10 workers and jobId 1200 (1200 * 69 = 82800 -> 828 -> +8.28)', () => {
    expect(calculateUniqueUpiAmount(10, '1200')).toBe(208.28);
  });

  it('computes unique paise offset for 5-digit job IDs', () => {
    // 54321 * 69 = 3748149 -> first 3 digits = 374 -> +3.74; 2 workers = 40 -> 43.74
    expect(calculateUniqueUpiAmount(2, '54321')).toBe(43.74);
  });

  it('builds a valid upi://pay deep link with Job ID note and 2-decimal amount', () => {
    const uri = buildUpiPaymentUri({
      upiId: 'koshtiyatharth7777-1@okicici',
      amount: 208.28,
      jobId: '1200'
    });
    expect(uri).toContain('upi://pay?');
    expect(uri).toContain('am=208.28');
    expect(uri).toContain('tn=Job%20ID%201200');
  });

  it('masks 12-digit Aadhaar numbers to XXXX-XXXX-1234', () => {
    expect(maskAadhaar('1234 5678 9012')).toBe('XXXX-XXXX-9012');
    expect(maskAadhaar('12345')).toBe('');
  });
});
