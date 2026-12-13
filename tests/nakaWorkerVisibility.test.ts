import { describe, expect, it } from 'vitest';
import { DEFAULT_NAKAS } from '../src/data/nakasCatalog';
import { SAMPLE_WORKERS } from '../src/data/sampleWorkers';
import { doesWorkerBelongToNaka, toContractorSafeWorkerView } from '../src/utils/workerNaka';

describe('Contractor Worker ID visibility via Naka & RBAC', () => {
  it('matches workers by nakaId, English name, Gujarati name, and Hindi name', () => {
    const akhbarNaka = DEFAULT_NAKAS.find((n) => n.id === 'akhbarnagar')!;
    const paldiNaka = DEFAULT_NAKAS.find((n) => n.id === 'paldi')!;

    expect(doesWorkerBelongToNaka(SAMPLE_WORKERS[0], akhbarNaka)).toBe(true);
    expect(doesWorkerBelongToNaka(SAMPLE_WORKERS[0], paldiNaka)).toBe(false);

    const guWorker = {
      ...SAMPLE_WORKERS[1],
      nakaId: undefined,
      naka: 'પાલડી નાકા'
    };
    expect(doesWorkerBelongToNaka(guWorker, paldiNaka)).toBe(true);

    const hiWorker = {
      ...SAMPLE_WORKERS[1],
      nakaId: undefined,
      naka: 'अखबारनगर'
    };
    expect(doesWorkerBelongToNaka(hiWorker, akhbarNaka)).toBe(true);
  });

  it('excludes deleted or empty placeholder workers from Naka visibility', () => {
    const akhbarNaka = DEFAULT_NAKAS.find((n) => n.id === 'akhbarnagar')!;
    expect(
      doesWorkerBelongToNaka({ ...SAMPLE_WORKERS[0], deleted: true }, akhbarNaka)
    ).toBe(false);
    expect(
      doesWorkerBelongToNaka({ ...SAMPLE_WORKERS[0], id: 'worker-empty' }, akhbarNaka)
    ).toBe(false);
  });

  it('exposes Worker ID and work stats to contractors while redacting sensitive private fields', () => {
    const rawWorker = {
      ...SAMPLE_WORKERS[0],
      aadhaarMasked: 'XXXX-XXXX-1234',
      aadhaarHash: 'hash123',
      associatedEmails: ['ramesh@gmail.com'],
      firebaseUid: 'uid-ramesh'
    };

    const contractorView = toContractorSafeWorkerView(rawWorker, 'job_poster');
    expect(contractorView.id).toBe(rawWorker.id);
    expect(contractorView.name).toBe(rawWorker.name);
    expect(contractorView.nakaId).toBe(rawWorker.nakaId);
    expect(contractorView.phone).toBe('');
    expect(contractorView.aadhaarMasked).toBeUndefined();
    expect(contractorView.aadhaarHash).toBeUndefined();
    expect(contractorView.associatedEmails).toBeUndefined();
    expect(contractorView.firebaseUid).toBeUndefined();

    const adminView = toContractorSafeWorkerView(rawWorker, 'admin');
    expect(adminView.phone).toBe(rawWorker.phone);
    expect(adminView.aadhaarMasked).toBe('XXXX-XXXX-1234');
  });
});
