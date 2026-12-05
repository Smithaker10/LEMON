export type Language = 'gu' | 'hi' | 'en';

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

export type IdDocumentType = 'aadhaar' | 'voter_id' | 'pan' | 'driving_license';
export type IdVerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type GenderOption = 'male' | 'female' | 'other';

export interface RatingEntry {
  id: string;
  jobId: string;
  jobTitle?: string;
  raterId: string;
  raterName: string;
  raterRole: UserRole;
  stars: number;
  comment?: string;
  createdAt: string;
}

export interface GroupMember {
  id: string;
  name: string;
  role: string;
  wage: number;
  hasAccepted?: boolean;
}

export interface WorkerProfile {
  id: string;
  name: string;
  phone: string; // Worker phone is stored in worker profile, but NEVER exposed to job posters
  gender?: GenderOption;
  age?: number;
  bio?: string;
  aadhaarNumber?: string; // 12-digit Aadhaar or Govt ID number for worker identity verification
  idDocumentType?: IdDocumentType;
  idDocumentPhotoUrl?: string;
  idVerificationStatus?: IdVerificationStatus;
  idVerified?: boolean;
  idRejectionReason?: string;
  verifiedAt?: string;
  photoUrl: string; // Worker photo is stored, but NEVER exposed to job posters (only initials/avatar badge)
  city: string;
  locationCoords: { lat: number; lng: number };
  primaryCategory?: SkillCategory;
  skills: string[];
  experience: ExperienceLevel;
  availability: AvailabilitySlot[];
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
  ratingsReceived?: RatingEntry[];
  languages: Language[];
  isShortlisted?: boolean;
  isAvailableToday?: boolean;
  approvalStatus?: 'approved' | 'pending_approval'; // Admin approval status
  activationMethod?: 'referral' | 'paid_50' | 'pending';
  referralCount?: number; // Target 4 referrals to unlock or pay ₹50
  paymentScreenshotUrl?: string; // If paid ₹50
  updatedAt?: string;
  _version?: number;
  deletedAt?: string;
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

export interface Job {
  id: string;
  title: string;
  company: string;
  posterId: string;
  posterPhone?: string;
  posterType: PosterType;
  category: SkillCategory;
  location: string;
  distanceKm: number;
  date: string;
  targetDate?: string; // Standard ISO date 'YYYY-MM-DD' for date filtering
  time: string;
  dailyWage: number;
  transportProvided: boolean;
  
  // Job Poster requirements (Needed person criteria)
  requestedUnitTypes: RequestedUnitType[];
  workersRequired: number;
  preferredGender?: 'any' | 'male' | 'female';
  requiredExperience?: ExperienceLevel | 'any';
  minAge?: number;
  maxAge?: number;
  neededPersonSummary?: string;
  
  workersAssignedCount: number;
  status: JobStatus;
  paymentStatus: JobPaymentStatus;
  paymentScreenshotUrl?: string; // Contractor uploaded screenshot of 20 rs/person advance
  platformPostingFee?: number; // 20 rs per worker
  adminApproved?: boolean; // Set by Admin upon payment verification
  cancellationReason?: string; // Populated if Admin cancels due to non-payment
  totalJobCost: number;
  platformFee: number; // 10%
  netWorkerPayout: number;
  description: string;
  instructions: string[];
  mapCoords: { lat: number; lng: number; address: string };
  assignedWorkers: JobAssignment[];
  timeline: JobTimelineEvent[];
  chatMessages?: ChatMessage[]; // Synced per-job group chat messages
  urgent?: boolean;
  voiceDescriptionUrl?: string;
  groupChatId?: string;
  workerRoles?: WorkerRoleSlot[];  // Per-role wage breakdown
  attendanceQrCode?: string; // Secret attendance verification QR token for this job
  
  // 10-minute timer for group acceptance
  acceptanceTimerStartedAt?: string; // ISO string
  updatedAt?: string;
  _version?: number;
  deletedAt?: string;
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
  adminNote?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt?: string;
  _version?: number;
}

export interface ChatMessage {
  id: string;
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
  name: string;
  companyName: string;
  posterType: PosterType;
  gender?: GenderOption;
  age?: number;
  primaryCategory?: SkillCategory;
  skills?: string[];
  experience?: ExperienceLevel;
  bio?: string;
  city: string;
  email: string;
  phone: string;
  photoUrl?: string;
  aadhaarNumber?: string;
  gstOrPanNumber?: string;
  idDocumentType?: IdDocumentType;
  idDocumentPhotoUrl?: string;
  idVerificationStatus?: IdVerificationStatus;
  locationCoords: { lat: number; lng: number };
  verified: boolean;
  rating?: number;
  ratingCount?: number;
  ratingsReceived?: RatingEntry[];
  totalJobsPosted: number;
  activeJobsCount: number;
  totalSpent: number;
  updatedAt?: string;
  _version?: number;
  deletedAt?: string;
}

export interface DataDeletionRequest {
  id: string;
  phone: string;
  name: string;
  role: UserRole;
  reason?: string;
  requestedAt: string;
  status: 'pending' | 'processed';
  processedAt?: string;
  adminNote?: string;
  updatedAt?: string;
  _version?: number;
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
  updatedAt?: string;
  _version?: number;
  deletedAt?: string;
}
