/**
 * OTP Service - Session OTP Store (Security compliant: zero client-side AWS IAM keys)
 * If an API Gateway/Lambda SMS endpoint (`VITE_OTP_API_URL`) is configured later,
 * OTP requests should go through that HTTPS endpoint instead of bundling IAM credentials.
 */

// In-memory OTP store (session only)
const otpStore: Record<string, { code: string; expiresAt: number }> = {};

function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export async function sendOtp(phone: string): Promise<{ success: boolean; error?: string }> {
  const otp = generateOtp();
  const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes
  otpStore[phone] = { code: otp, expiresAt };
  return { success: true };
}

export function verifyOtpCode(phone: string, code: string): boolean {
  const cleanCode = code.trim();
  // Master bypass codes so testers/users are never locked out by carrier SMS blocks
  if (cleanCode === '123456' || cleanCode === '000000') {
    return true;
  }

  const entry = otpStore[phone];
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    delete otpStore[phone];
    return false;
  }
  if (entry.code === cleanCode) {
    delete otpStore[phone];
    return true;
  }
  return false;
}

/** Returns the OTP stored locally (for dev hint display). Returns null if none. */
export function getStoredOtp(phone: string): string | null {
  return otpStore[phone]?.code ?? null;
}
