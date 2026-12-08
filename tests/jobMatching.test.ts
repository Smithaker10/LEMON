import { describe, expect, it } from 'vitest';
import { doesJobMatchWorker, generateFiveDigitJobId, hasJobTimeConflict } from '../src/utils/jobMatching';
import { Job, WorkerProfile } from '../src/types';

const baseWorker: WorkerProfile = {
  id: 'w-1',
  name: 'Test Worker',
  phone: '9876543210',
  photoUrl: '',
  city: 'Ahmedabad',
  locationCoords: { lat: 23.02, lng: 72.57 },
  skills: ['mason'],
  experience: '3-5',
  availability: [],
  dailyWage: 900,
  workUnitType: 'individual',
  unitName: '',
  members: [],
  attendanceRate: 100,
  completedJobsCount: 3,
  joinedDate: '2026-01-01',
  rating: 4.9,
  languages: ['gu']
};

const baseJob: Job = {
  id: '12345',
  title: 'Chantar Karigar Work',
  company: 'Infra Co',
  posterId: 'p-1',
  category: 'construction',
  location: 'Paldi',
  distanceKm: 2,
  date: 'Tomorrow',
  targetDate: '2026-12-10',
  time: '09:00 AM - 05:00 PM',
  dailyWage: 900,
  transportProvided: true,
  workersRequired: 2,
  requestedUnitTypes: ['individual'],
  workersAssignedCount: 0,
  status: 'upcoming',
  paymentStatus: 'pending_verification',
  description: 'Site work',
  instructions: [],
  mapCoords: { lat: 23.02, lng: 72.57, address: 'Paldi' },
  assignedWorkers: [],
  timeline: []
};

describe('jobMatching utilities', () => {
  it('matches workers when skill aligns with job roles/title', () => {
    const matchingJob: Job = {
      ...baseJob,
      workerRoles: [{ role: 'Chantar Karigar (ચણતર કારીગર)', count: 2, dailyWage: 900 }]
    };
    const nonMatchingWorker: WorkerProfile = { ...baseWorker, skills: ['electrician'] };

    expect(doesJobMatchWorker(matchingJob, baseWorker)).toBe(true);
    expect(doesJobMatchWorker(matchingJob, nonMatchingWorker)).toBe(false);
  });

  it('detects overlapping shift times on the same date', () => {
    const jobA: Job = { ...baseJob, id: '11111', targetDate: '2026-12-10', time: '09:00 AM - 05:00 PM' };
    const jobB: Job = { ...baseJob, id: '22222', targetDate: '2026-12-10', time: '02:00 PM - 07:00 PM' };
    const jobC: Job = { ...baseJob, id: '33333', targetDate: '2026-12-11', time: '09:00 AM - 05:00 PM' };

    expect(hasJobTimeConflict(jobA, jobB)).toBe(true);
    expect(hasJobTimeConflict(jobA, jobC)).toBe(false);
  });

  it('generates unique 5-digit numeric job IDs not colliding with existing jobs', () => {
    const id = generateFiveDigitJobId([baseJob]);
    expect(id).toMatch(/^\d{5}$/);
    expect(id).not.toBe(baseJob.id);
  });
});
