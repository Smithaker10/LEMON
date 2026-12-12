/**
 * Computes a deterministic unique UPI payable amount for a job posting:
 *   baseAmount = workersRequired * 20
 *   firstThree = Number(String(numericJobId * 69).slice(0, 3))
 *   payableAmount = baseAmount + firstThree / 100
 *
 * Example: 10 workers (₹200) + jobId 1200 -> 1200 * 69 = 82800 -> 828 -> 8.28 -> ₹208.28
 */
export function calculateUniqueUpiAmount(workersRequired: number, jobId: string | number): number {
  const workers = Math.max(1, Math.floor(workersRequired || 1));
  const baseAmount = workers * 20;
  const numericJobId = Number(String(jobId).replace(/\D/g, '')) || 10000;
  const productStr = String(numericJobId * 69);
  const firstThree = Number(productStr.slice(0, 3)) || 0;
  const paiseOffset = firstThree / 100;
  return Number((baseAmount + paiseOffset).toFixed(2));
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName?: string;
  amount: number;
  jobId: string;
}): string {
  const pa = encodeURIComponent(params.upiId);
  const pn = encodeURIComponent(params.payeeName || 'Digital Labour Naka');
  const am = params.amount.toFixed(2);
  const tn = encodeURIComponent(`Job ID ${params.jobId}`);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}
