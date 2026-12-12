import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  User
} from 'firebase/auth';
import { auth } from '../config/firebase';

export async function signInWithGoogleAuth(): Promise<{
  success: boolean;
  user?: User;
  email?: string;
  uid?: string;
  error?: string;
}> {
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await FirebaseAuthentication.signInWithGoogle();
      const idToken = res.credential?.idToken;
      if (idToken) {
        const cred = GoogleAuthProvider.credential(idToken);
        const fbRes = await signInWithCredential(auth, cred);
        return {
          success: true,
          user: fbRes.user,
          email: fbRes.user.email || res.user?.email || '',
          uid: fbRes.user.uid
        };
      }
      if (res.user) {
        return {
          success: true,
          email: res.user.email || '',
          uid: res.user.uid
        };
      }
      return { success: false, error: 'Google sign-in did not return credentials' };
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    return {
      success: true,
      user: result.user,
      email: result.user.email || '',
      uid: result.user.uid
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Google Sign-In failed'
    };
  }
}
