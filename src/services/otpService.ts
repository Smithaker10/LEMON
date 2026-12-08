import { CLOUD_API_URL, PAYMENT_API_URL } from '../config/api';

/**
 * OTP Service — Server-Verified SMS OTP via API Gateway / Lambda
 * Zero AWS IAM credentials, zero client-side OTP storage, and zero hardcoded bypass codes.
 */

const OTP_API_BASE = PAYMENT_API_URL || CLOUD_API_URL;

export async function sendOtp(phone: string): Promise<{ success: boolean; error?: string }> {
  const cleanPhone = phone.replace(/\D/g, '').slice(-10);
  if (cleanPhone.length !== 10) {
    return { success: false, error: 'Invalid 10-digit mobile number' };
  }

  try {
    const res = await fetch(`${OTP_API_BASE}/auth/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: cleanPhone })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        success: false,
        error: data?.error || `Failed to send OTP (HTTP ${res.status})`
      };
    }
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error sending OTP'
    };
  }
}

export async function verifyOtpCode(
  phone: string,
  code: string
): Promise<{ success: boolean; error?: string }> {
  const cleanPhone = phone.replace(/\D/g, '').slice(-10);
  const cleanCode = code.trim();
  if (cleanPhone.length !== 10 || !/^\d{6}$/.test(cleanCode)) {
    return { success: false, error: 'Enter a valid 6-digit OTP' };
  }

  try {
    const res = await fetch(`${OTP_API_BASE}/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: cleanPhone, code: cleanCode })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        success: false,
        error: data?.error || `OTP verification failed (HTTP ${res.status})`
      };
    }
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error verifying OTP'
    };
  }
}
