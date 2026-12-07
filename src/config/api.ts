export const CLOUD_API_URL =
  (import.meta as any).env?.VITE_CLOUD_API_URL ||
  'https://m4n41jppr1.execute-api.ap-south-1.amazonaws.com/prod';
export const PAYMENT_API_URL =
  (import.meta as any).env?.VITE_PAYMENT_API_URL ||
  (import.meta as any).env?.VITE_LAMBDA_API_URL ||
  '';
