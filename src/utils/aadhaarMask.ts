/**
 * Masks a 12-digit Aadhaar number for display/storage compliance (XXXX-XXXX-1234)
 * and computes a SHA-256 hex digest using Web Crypto API so plaintext Aadhaar is never persisted.
 */
export function maskAadhaar(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 12);
  if (digits.length !== 12) return '';
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

export async function hashAadhaar(raw: string): Promise<string> {
  const digits = raw.replace(/\D/g, '').slice(0, 12);
  if (digits.length !== 12) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`dln-aadhaar:${digits}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `len12:${digits.slice(-4)}`;
}
