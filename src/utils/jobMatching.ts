import { Job, PosterProfile, WorkerProfile } from '../types';
import { formatDateToIso } from './dateUtils';

const SPECIFIC_TRADE_MAP: Record<string, string[]> = {
  saliya: ['saliya', 'સળિયા', 'सरिया', 'steel', 'rebar'],
  chantar: ['chantar', 'ચણતર', 'चिनाई', 'mason', 'masonry', 'brick'],
  plaster: ['plaster', 'પ્લાસ્ટર', 'प्लास्टर'],
  senting: ['senting', 'centering', 'shuttering', 'સેન્ટિંગ', 'सेंटरिंग'],
  bharai: ['bharai', 'ભરાઈ', 'भराई', 'concrete'],
  casting: ['casting', 'કાસ્ટિંગ', 'कास्टिंग'],
  color: ['color', 'colour', 'paint', 'painter', 'કલર', 'પેઇન્ટ', 'पेंट', 'रंग'],
  rcc: ['rcc', 'આરસીસી'],
  tiles: ['tiles', 'tile', 'ટાઇલ્સ', 'टाइल', 'marble', 'flooring'],
  plumber: ['plumber', 'plumbing', 'પ્લમ્બર', 'प्लंबर'],
  electrician: ['electrician', 'electric', 'ઇલેક્ટ્રિશિયન', 'इलेक्ट्रीशियन'],
  carpenter: ['carpenter', 'સુથાર', 'बढ़ई'],
  driver: ['driver', 'ડ્રાઇવર', 'ड्राइवर'],
  loader: ['loader', 'loading', 'લોડર', 'लोडर'],
  cleaner: ['cleaner', 'cleaning', 'ક્લીનર', 'सफाई']
};

const GENERIC_MAJUR_TOKENS = ['majur', 'majdoor', 'helper', 'labour', 'general_labour', 'મજૂર', 'હેલ્પર', 'मजदूर', 'हेल्पर'];
const GENERIC_KARIGAR_TOKENS = ['kaarigar', 'karigar', 'mistri', 'કારીગર', 'મિસ્ત્રી', 'कारीगर', 'मिस्त्री'];

function extractSpecificTrades(text: string): string[] {
  const lower = (text || '').toLowerCase();
  const matched: string[] = [];
  for (const [canonical, keywords] of Object.entries(SPECIFIC_TRADE_MAP)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      matched.push(canonical);
    }
  }
  return matched;
}

function hasAnyToken(text: string, tokens: string[]): boolean {
  const lower = (text || '').toLowerCase();
  return tokens.some((t) => lower.includes(t));
}

/**
 * Checks whether a job's requested roles match the worker's skills / workerType.
 * - If worker is already in assignedWorkers, always returns true.
 * - If job has no workerRoles specified, returns true.
 * - If a slot specifies a specific trade (e.g. Saliya, Tiles, Color, Plaster),
 *   only workers with that trade match that slot.
 * - If a job has multiple slots (e.g. 10 Saliya Majdoor + 2 Tiles Karigar),
 *   workers matching ANY slot see the job.
 */
export function doesJobMatchWorker(job: Job, worker: WorkerProfile): boolean {
  if (!job || !worker) return true;

  if (job.assignedWorkers?.some((w) => w.workerId === worker.id)) {
    return true;
  }

  if (!job.workerRoles || job.workerRoles.length === 0) {
    return true;
  }

  const workerSkillText = (worker.skills || []).join(' ');
  const workerTrades = extractSpecificTrades(workerSkillText);

  return job.workerRoles.some((slot) => {
    const slotText = slot.role || '';
    const slotTrades = extractSpecificTrades(slotText);
    const slotNeedsMajur = hasAnyToken(slotText, GENERIC_MAJUR_TOKENS);
    const slotNeedsKarigar = hasAnyToken(slotText, GENERIC_KARIGAR_TOKENS);

    // Strict workerType check: Saliya Majdoor !== Saliya Karigar
    if (slotNeedsMajur && !slotNeedsKarigar && worker.workerType === 'kaarigar') {
      return false;
    }
    if (slotNeedsKarigar && !slotNeedsMajur && worker.workerType === 'majur') {
      return false;
    }

    // Specific trade slot (e.g. "Saliya Majdoor", "Saliya Karigar")
    if (slotTrades.length > 0) {
      return slotTrades.some((st) => workerTrades.includes(st));
    }

    // Generic Majdoor / Helper slot
    if (slotNeedsMajur) {
      return worker.workerType === 'majur' || hasAnyToken(workerSkillText, GENERIC_MAJUR_TOKENS) || workerTrades.length === 0;
    }

    // Generic Karigar / Mistri slot
    if (slotNeedsKarigar) {
      return worker.workerType === 'kaarigar' || hasAnyToken(workerSkillText, GENERIC_KARIGAR_TOKENS);
    }

    // Fallback substring match for custom roles
    const cleanSlot = slotText.replace(/^(Custom|Karigar|Majdoor):\s*/i, '').trim().toLowerCase();
    if (!cleanSlot) return true;
    return workerSkillText.toLowerCase().includes(cleanSlot);
  });
}

function normalizeJobDayKey(job: { date?: string; targetDate?: string }): string {
  const todayIso = formatDateToIso(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowIso = formatDateToIso(tomorrow);

  const dLower = (job.date || '').toLowerCase();
  if (job.targetDate) {
    const norm = String(job.targetDate).trim().slice(0, 10);
    if (norm === '2026-11-18') {
      if (dLower.includes('આજે') || dLower.includes('today') || dLower.includes('आज')) return todayIso;
      if (dLower.includes('આવતીકાલે') || dLower.includes('tomorrow') || dLower.includes('कल')) return tomorrowIso;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(norm)) return norm;
  }

  if (dLower.includes('આજે') || dLower.includes('today') || dLower.includes('आज')) return todayIso;
  if (dLower.includes('આવતીકાલે') || dLower.includes('tomorrow') || dLower.includes('कल')) return tomorrowIso;
  return (job.date || '').trim();
}

function parseTimeRangeMinutes(timeStr?: string): [number, number] | null {
  if (!timeStr) return null;
  const regex = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/gi;
  const matches = [...timeStr.matchAll(regex)];
  if (matches.length < 2) return null;

  const toMinutes = (m: RegExpMatchArray): number => {
    let hour = parseInt(m[1], 10);
    const min = parseInt(m[2] || '0', 10);
    const mer = (m[3] || '').toLowerCase();
    if (mer === 'pm' && hour < 12) hour += 12;
    if (mer === 'am' && hour === 12) hour = 0;
    return hour * 60 + min;
  };

  const start = toMinutes(matches[0]);
  const end = toMinutes(matches[1]);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;
  return [start, end];
}

/**
 * Checks if two jobs overlap on the same date and time window.
 */
export function hasJobTimeConflict(jobA: Job, jobB: Job): boolean {
  const dayA = normalizeJobDayKey(jobA);
  const dayB = normalizeJobDayKey(jobB);
  if (!dayA || !dayB || dayA !== dayB) return false;

  const rangeA = parseTimeRangeMinutes(jobA.time);
  const rangeB = parseTimeRangeMinutes(jobB.time);
  if (!rangeA || !rangeB) {
    // If either time range cannot be parsed, treat same-day as a conflict
    return true;
  }

  return rangeA[0] < rangeB[1] && rangeB[0] < rangeA[1];
}

export function getPosterPhoneForJob(job: Job, posters: PosterProfile[]): string | undefined {
  if (job.posterPhone) return job.posterPhone;
  const found = posters.find((p) => p.id === job.posterId || p.companyName === job.company);
  return found?.phone;
}

export function getWorkerActiveScheduledJobs(workerId: string, jobs: Job[]): Job[] {
  return jobs.filter(
    (j) =>
      j.status !== 'completed' &&
      j.status !== 'cancelled' &&
      j.assignedWorkers.some(
        (w) => w.workerId === workerId && ['accepted', 'checked_in'].includes(w.status)
      )
  );
}

export function getWorkerBusySummary(workerId: string, jobs: Job[]): {
  hasLiveToday: boolean;
  liveTodayJob?: Job;
  scheduledJobs: Job[];
  busyLabel?: string;
} {
  const todayIso = formatDateToIso(new Date());
  const scheduledJobs = getWorkerActiveScheduledJobs(workerId, jobs);
  const liveTodayJob = scheduledJobs.find((j) => {
    const dayKey = normalizeJobDayKey(j);
    return dayKey === todayIso;
  });

  if (liveTodayJob) {
    return {
      hasLiveToday: true,
      liveTodayJob,
      scheduledJobs,
      busyLabel: `વ્યસ્ત (Live): ${liveTodayJob.time || liveTodayJob.date}`
    };
  }

  if (scheduledJobs.length > 0) {
    const nextJob = scheduledJobs[0];
    return {
      hasLiveToday: false,
      scheduledJobs,
      busyLabel: `વ્યસ્ત (${nextJob.date}): ${nextJob.time}`
    };
  }

  return { hasLiveToday: false, scheduledJobs: [] };
}

export function isJobOwnedByPoster(
  job: Job,
  posterProfile: PosterProfile,
  fallbackPhone?: string
): boolean {
  if (!job) return false;
  if (posterProfile?.id && job.posterId === posterProfile.id) return true;
  const rawMy = (posterProfile?.phone || fallbackPhone || '').replace(/\D/g, '');
  const rawJob = (job.posterPhone || '').replace(/\D/g, '');
  const myPhone = rawMy.length > 10 ? rawMy.slice(-10) : rawMy;
  const jobPhone = rawJob.length > 10 ? rawJob.slice(-10) : rawJob;
  if (myPhone && jobPhone && myPhone === jobPhone) return true;
  return false;
}

export function isJobChatExpired(job: Job | null | undefined): boolean {
  if (!job) return true;
  if (job.status === 'completed' || job.status === 'cancelled') return true;

  const dayKey = normalizeJobDayKey(job);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;

  const range = parseTimeRangeMinutes(job.time);
  if (!range) return false;

  const endTotalMinutes = range[1];
  const endHour = Math.floor(endTotalMinutes / 60);
  const endMin = endTotalMinutes % 60;
  const endDt = new Date(`${dayKey}T00:00:00`);
  endDt.setHours(endHour, endMin, 0, 0);

  return Date.now() > endDt.getTime();
}

/**
 * Generates a unique 5-digit numeric Job ID string (10000–99999) not present in existingJobs.
 */
export function generateFiveDigitJobId(existingJobs: Array<{ id?: string }> = []): string {
  const used = new Set(existingJobs.map((j) => String(j?.id || '').trim()));
  for (let i = 0; i < 60; i++) {
    const code = String(Math.floor(10000 + Math.random() * 90000));
    if (!used.has(code)) {
      return code;
    }
  }
  const fallback = String(10000 + (Date.now() % 90000));
  return used.has(fallback) ? String(10000 + ((Date.now() + 7919) % 90000)) : fallback;
}
