import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_POSTERS } from '../src/data/samplePosters';
import { SAMPLE_WORKERS } from '../src/data/sampleWorkers';

function installMemoryStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      }
    }
  });
}

describe('Admin Panel Worker & Contractor ID deletion with RBAC', () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it('blocks non-admin portals from deleting worker or contractor IDs', async () => {
    const { useAppStore } = await import('../src/store/useAppStore');

    useAppStore.setState({
      currentPortal: 'job_poster',
      workers: [...SAMPLE_WORKERS],
      posters: [...SAMPLE_POSTERS]
    });

    const wDenied = await useAppStore.getState().deleteWorkerByAdmin(SAMPLE_WORKERS[0].id);
    const pDenied = await useAppStore.getState().deletePosterByAdmin(SAMPLE_POSTERS[0].id);

    expect(wDenied).toBe(false);
    expect(pDenied).toBe(false);
    expect(useAppStore.getState().workers.some((w) => w.id === SAMPLE_WORKERS[0].id)).toBe(true);
    expect(useAppStore.getState().posters.some((p) => p.id === SAMPLE_POSTERS[0].id)).toBe(true);
  });

  it('allows authorized admins to delete individual worker and contractor IDs and updates active records', async () => {
    const { useAppStore } = await import('../src/store/useAppStore');
    const targetWorker = SAMPLE_WORKERS[0];
    const targetPoster = SAMPLE_POSTERS[0];

    useAppStore.setState({
      currentPortal: 'admin',
      workers: [...SAMPLE_WORKERS],
      posters: [...SAMPLE_POSTERS],
      profile: { ...targetWorker },
      posterProfile: { ...targetPoster }
    });

    const wDeleted = await useAppStore.getState().deleteWorkerByAdmin(targetWorker.id);
    expect(wDeleted).toBe(true);
    expect(useAppStore.getState().workers.some((w) => w.id === targetWorker.id)).toBe(false);
    expect(useAppStore.getState().profile.id).not.toBe(targetWorker.id);

    const pDeleted = await useAppStore.getState().deletePosterByAdmin(targetPoster.id);
    expect(pDeleted).toBe(true);
    expect(useAppStore.getState().posters.some((p) => p.id === targetPoster.id)).toBe(false);
    expect(useAppStore.getState().posterProfile.id).not.toBe(targetPoster.id);
  });
});
