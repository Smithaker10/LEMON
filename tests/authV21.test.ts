import { beforeEach, describe, expect, it } from 'vitest';
import { app, auth, db, isFirebaseConfigured } from '../src/config/firebase';
import * as otpService from '../src/services/otpService';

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

describe('Version 2.1 Startup & Direct Phone Auth (No Google / No Worker Email Required)', () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it('initializes Firebase config module safely without crashing when API key is unset', () => {
    if (!isFirebaseConfigured) {
      expect(app).toBeNull();
      expect(auth).toBeNull();
      expect(db).toBeNull();
    } else {
      expect(app).not.toBeNull();
    }
  });

  it('completely removes Google OAuth helper from otpService', () => {
    expect('signInWithGoogleAuth' in otpService).toBe(false);
  });

  it('allows workers and contractors to sign in directly with phone number without email', async () => {
    const { useAppStore } = await import('../src/store/useAppStore');

    useAppStore.getState().login('+91 98250-12345');
    expect(useAppStore.getState().phone).toBe('9825012345');
    expect(useAppStore.getState().profile.phone).toBe('9825012345');
    expect(useAppStore.getState().posterProfile.phone).toBe('9825012345');

    const verified = useAppStore.getState().verifyOtp('authenticated');
    expect(verified).toBe(true);
    expect(useAppStore.getState().isAuthenticated).toBe(true);
  });

  it('retains secure admin credential helper without interfering with phone login', async () => {
    const email = 'yatharthkoshti@gmail.com';
    const reg = await otpService.registerWithEmailPassword(email, 'secret123');
    expect(reg.success).toBe(true);

    const wrong = await otpService.signInWithEmailPassword(email, 'wrongpass');
    expect(wrong.success).toBe(false);

    const login = await otpService.signInWithEmailPassword(email, 'secret123');
    expect(login.success).toBe(true);
    expect(login.email).toBe(email);
  });
});
