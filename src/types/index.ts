export type Language = 'gu' | 'hi' | 'en';

export type Gender = 'male' | 'female' | 'other';

export type UserRole = 'worker' | 'job_poster' | 'admin';

export type PosterType = 'staffing_agency' | 'business' | 'individual';

export type ExperienceLevel = '0-1' | '1-3' | '3-5' | '5+';

export type AvailabilitySlot = 
  | 'morning' 
  | 'afternoon' 
  | 'evening' 
  | 'night' 
  | 'weekdays' 
  | 'weekends' 
  | 'anytime';

export type SkillCategory = 
  | 'general_labour'
  | 'construction'
  | 'household'
  | 'loading'
  | 'other';

export interface SkillItem {
  id: string;
  category: SkillCategory;
  icon: string;
  titleKey: string;
  descKey: string;
}

export type WorkUnitType = 'individual' | 'group' | 'family' | 'friends';
export type RequestedUnitType = 'individual' | 'group' | 'family' | 'friends' | 'mixed' | 'any';

export interface GroupMember {
  id: string;
  name: string;
  role: string;
  wage: number;
  hasAccepted?: boolean;
}

export interface WorkerProfile {
  id: string;
  firebaseUid?: string;
  associatedEmails?: string[];
  name: string;
  phone: string; // Worker phone is stored in private user/worker record, NEVER exposed to job posters
  aadhaarNumber?: string; // Masked XXXX-XXXX-1234 in client/cloud
  aadhaarMasked?: string;
  aadhaarHash?: string;
  photoUrl: string;
  city: string;
  naka?: string;
  nakaId?: string;
  locationCoords: { lat: number; lng: number };
  skills: string[];
  workerType?: 'majur' | 'kaarigar';
  experience: ExperienceLevel;
  availability: AvailabilitySlot[];
  availableDates?: string[]; // 4-day advance availability ISO dates (YYYY-MM-DD)
  dailyWage: number;
  
  // Group / Family / Friends details
  workUnitType: WorkUnitType;
  unitName?: string;
  members: GroupMember[];
  
  attendanceRate: number; // e.g., 98
  completedJobsCount: number; // e.g., 42
  joinedDate: string;
  rating: number; // e.g. 4.9
  ratingCount?: number;
  gender?: Gender;
  languages: Language[];
  isShortlisted?: boolean;
  approvalStatus?: 'approved' | 'pending_approval'; // Admin approval status
  activationMethod?: 'referral' | 'paid_50' | 'pending';
  referralCount?: number; // Target 4 referrals to unlock or pay ₹50
  paymentScreenshotUrl?: string; // If paid ₹50
  deleted?: boolean;
}

export type JobStatus = 'upcoming' | 'assigned' | 'accepted' | 'declined' | 'completed' | 'cancelled';

export interface JobAssignment {
  workerId: string;
  workerName: string;
  skills: string[];
  status: 'invited' | 'applied' | 'accepted' | 'declined' | 'checked_in';
  appliedAt?: string;
  checkedInAt?: string;
  selfieUrl?: string;
  coords?: { lat: number; lng: number };
  memberAcceptances?: Record<string, boolean>; // memberId -> boolean
  photoUrl?: string;
  phone?: string;
}

export interface JobTimelineEvent {
  timestamp: string;
  event: string;
}

export type JobPaymentStatus = 'paid' | 'pending' | 'pending_verification' | 'rejected';

export type PaymentVerificationStatus = 'idle' | 'pending' | 'verified' | 'failed';
export type PaymentLifecycleStage = 'awaiting_payment' | 'awaiting_exit' | 'ready_to_refresh' | 'verified';

export interface JobPaymentRequest {
  id: string; // e.g. pay-12345
  type: 'job_payment_request';
  jobId: string;
  jobTitle?: string;
  posterId?: string;
  posterName?: string;
  posterPhone?: string;
  amount: number;
  status: 'pending' | 'verified' | 'failed';
  paymentRef: string;
  verificationToken?: string;
  consumed?: boolean;
  consumedAt?: string;
  reason?: string;
  createdAt: string;
  verifiedAt?: string;
  updatedAt: string;
}

export interface PendingJobDraft {
  draftJobId: string;
  step: number;
  title: string;
  location: string;
  mapCoords: { lat: number; lng: number };
  unitTypes: RequestedUnitType[];
  transportProvided: boolean;
  targetDate: string;
  startTime: string;
  endTime: string;
  workerSlots: WorkerRoleSlot[];
  voiceUrl: string;
  textDescription: string;
  notifyPreviousWorkers: boolean;
  selectedPrevWorkerIds: string[];
  fillMode: 'previous_only' | 'mixed';
  paymentStage: PaymentLifecycleStage;
  paymentStatus: PaymentVerificationStatus;
  paymentRef?: string;
  paymentVerificationToken?: string;
  paymentInitiatedAt?: string;
  exitGateArmedBootId?: string;
  exitGateArmedAt?: number;
  backgroundedAt?: number;
  hasExitedAndReopened: boolean;
  reopenedBootId?: string;
  lastCheckedAt?: string;
  statusMessage?: string;
}

export interface Job {
  id: string;
  title: string;
  company: string;
  posterId: string;
  posterUid?: string;
  posterPhone?: string;
  nakaId?: string;
  expectedAmount?: number;
  upiNote?: string;
  posterType: PosterType;
  category: SkillCategory;
  location: string;
  distanceKm: number;
  date: string;
  targetDate?: string; // Standard ISO date 'YYYY-MM-DD' for date filtering
  time: string;
  dailyWage: number;
  transportProvided: boolean;
  
  // Job Poster requirements
  requestedUnitTypes: RequestedUnitType[];
  workersRequired: number;
  
  workersAssignedCount: number;
  status: JobStatus;
  paymentStatus: JobPaymentStatus;
  paymentScreenshotUrl?: string; // Legacy field for historical records
  paymentVerificationToken?: string; // Backend-issued token proving verified payment
  platformPostingFee?: number; // 20 rs per worker
  adminApproved?: boolean; // Set by Admin upon payment verification
  cancellationReason?: string; // Populated if Admin cancels due to non-payment
  deleted?: boolean;
  totalJobCost: number;
  platformFee: number; // 10%
  netWorkerPayout: number;
  description: string;
  instructions: string[];
  mapCoords: { lat: number; lng: number; address: string };
  assignedWorkers: JobAssignment[];
  timeline: JobTimelineEvent[];
  urgent?: boolean;
  voiceDescriptionUrl?: string;
  groupChatId?: string;
  workerRoles?: WorkerRoleSlot[];  // Per-role wage breakdown
  attendanceQrCode?: string; // Secret attendance verification QR token for this job
  
  // 10-minute timer for group acceptance
  acceptanceTimerStartedAt?: string; // ISO string
  completedAt?: string; // ISO timestamp when completed
  workerRatingsToPoster?: Record<string, { rating: number; comment?: string; ratedAt: string }>;
  posterRatingsToWorkers?: Record<string, { rating: number; comment?: string; ratedAt: string }>;
}

export interface WorkerRoleSlot {
  role: string;       // e.g. 'Majdoor', 'Karigar', 'Mistri', 'Helper'
  count: number;      // how many of this role
  dailyWage: number;  // wage per day for this role
}

export interface DisputeRecord {
  id: string;
  ticketId: string;
  jobId: string;
  jobTitle: string;
  company: string;
  workerId: string;
  workerName: string;
  workerPhone: string;
  category: string;
  disputedAmount: number;
  statement: string;
  audioUrl?: string;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  chatId?: string;
  jobId: string;
  senderId: string;
  senderName: string;
  senderPhone: string;
  type: 'text' | 'voice';
  content: string; // text content or audio URL
  timestamp: string;
}

export interface PosterProfile {
  id: string;
  firebaseUid?: string;
  associatedEmails?: string[];
  name: string;
  companyName: string;
  posterType: PosterType;
  city: string;
  email: string;
  phone: string;
  aadhaarNumber?: string;
  aadhaarMasked?: string;
  aadhaarHash?: string;
  photoUrl?: string;
  locationCoords: { lat: number; lng: number };
  verified: boolean;
  totalJobsPosted: number;
  activeJobsCount: number;
  totalSpent: number;
  gender?: Gender;
  rating?: number;
  ratingCount?: number;
  deleted?: boolean;
}

export interface DataDeletionRequest {
  id: string;
  phone: string;
  name: string;
  role: UserRole;
  reason?: string;
  requestedAt: string;
  status: 'pending' | 'processed';
}

export interface NotificationItem {
  id: string;
  type: 'new_job' | 'tomorrow_reminder' | 'job_cancelled' | 'job_accepted' | 'payment_received' | 'worker_applied' | 'worker_checked_in' | 'group_acceptance_pending';
  titleKey: string;
  messageKey: string;
  timeAgoKey: string;
  date: string;
  read: boolean;
  jobId?: string;
  workerId?: string;
}

export type NavigationTab = 'home' | 'jobs' | 'map' | 'my_work' | 'notifications' | 'profile';

export type PosterTab = 'overview' | 'create_job' | 'jobs' | 'workers' | 'map' | 'analytics' | 'profile';

export interface ReferralEnrollment {
  id: string;
  phone: string;
  name: string;
  role: 'worker' | 'job_poster';
  rewardAmount: number;
  enrolledAt: string;
}

export interface ReferralAccount {
  id: string;
  code: string;
  ownerName: string;
  ownerPhone: string;
  ownerRole: 'worker' | 'job_poster' | 'admin' | 'partner';
  source: 'admin_assigned' | 'profile_generated';
  workersReferred: number;
  contractorsReferred: number;
  totalEarned: number;
  payoutStatus: 'unverified' | 'pending_verification' | 'verified' | 'paid';
  upiScannerUrl?: string;
  upiScannerUploadedAt?: string;
  createdAt: string;
  enrollments: ReferralEnrollment[];
}
