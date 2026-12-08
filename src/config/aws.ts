// AWS Public Resource Configuration for Digital Labour Naka
// Security: Never store or bundle IAM Access Keys (AKIA / secretAccessKey) in client code.
export const AWS_CONFIG = {
  region: (import.meta as any).env?.VITE_AWS_REGION || 'ap-south-1',
  disputeEmail: (import.meta as any).env?.VITE_DISPUTE_EMAIL || 'lemonabuses@gmail.com',
  tables: {
    jobs: 'lemon_jobs',
    workers: 'lemon_workers',
    posters: 'lemon_posters',
    referrals: 'lemon_referrals',
    disputes: 'lemon_disputes',
    deletionRequests: 'lemon_deletion_requests',
    adminAuth: 'lemon_admin_auth'
  }
};
