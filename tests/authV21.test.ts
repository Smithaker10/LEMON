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

describe('Version 2.1 Startup & Gmail ID/Password Auth (No Google OAuth)', () => {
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

  it('validates email addresses properly', () => {
    expect(otpService.isValidEmailAddress('worker.naka@gmail.com')).toBe(true);
    expect(otpService.isValidEmailAddress('invalid-email')).toBe(false);
    expect(otpService.isValidEmailAddress('')).toBe(false);
  });

  it('registers, rejects wrong password, and signs in with Gmail ID and password', async () => {
    const email = 'ramesh.worker@gmail.com';
    const reg = await otpService.registerWithEmailPassword(email, 'secret123');
    expect(reg.success).toBe(true);
    expect(reg.email).toBe(email);
    expect(reg.uid).toBeTruthy();

    const dup = await otpService.registerWithEmailPassword(email, 'secret123');
    expect(dup.success).toBe(false);

    const wrong = await otpService.signInWithEmailPassword(email, 'wrongpass');
    expect(wrong.success).toBe(false);

    const login = await otpService.signInWithEmailPassword(email, 'secret123');
    expect(login.success).toBe(true);
    expect(login.email).toBe(email);
  });
});
