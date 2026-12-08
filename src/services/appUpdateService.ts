import pkg from '../../package.json';

export interface RemoteVersionInfo {
  version: string;
  buildNumber: number;
  mandatory?: boolean;
  title: string;
  titleGu?: string;
  releaseNotes: string;
  releaseNotesGu?: string;
  apkUrl: string;
  websiteUrl: string;
  updatedAt: string;
}

export const CURRENT_APP_VERSION: string = pkg.version || '1.9.1';
export const CURRENT_BUILD_NUMBER: number = Number((pkg as { buildNumber?: number }).buildNumber || 11);

export const isSelfUpdateEnabled = (): boolean => {
  const envChannel = String((import.meta as any).env?.VITE_DISTRIBUTION_CHANNEL || '').toLowerCase();
  if (envChannel === 'play') return false;
  if (typeof navigator !== 'undefined' && navigator.userAgent.includes('DLN-PlayStore')) {
    return false;
  }
  return true;
};

// Compare semver or buildNumber: returns true if remote is newer than current
export const isNewerVersion = (
  remoteVer: string,
  currentVer: string = CURRENT_APP_VERSION,
  remoteBuildNumber?: number,
  currentBuildNumber: number = CURRENT_BUILD_NUMBER
): boolean => {
  if (typeof remoteBuildNumber === 'number' && remoteBuildNumber > currentBuildNumber) {
    return true;
  }

  const remoteParts = remoteVer.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const currentParts = currentVer.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);

  for (let i = 0; i < Math.max(remoteParts.length, currentParts.length); i++) {
    const r = remoteParts[i] || 0;
    const c = currentParts[i] || 0;
    if (r > c) return true;
    if (r < c) return false;
  }
  return false;
};

// Check version from GitHub repository, GitHub Pages, or AWS S3
export const fetchLatestVersion = async (): Promise<RemoteVersionInfo | null> => {
  const ts = Date.now();
  const endpoints = [
    `https://raw.githubusercontent.com/Smithaker10/LEMON/main/public/version.json?_nocache=${ts}`,
    `https://smithaker10.github.io/LEMON/version.json?_nocache=${ts}`,
    `./version.json?_nocache=${ts}`
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (res.ok) {
        const data = await res.json();
        if (data && data.version) {
          return data as RemoteVersionInfo;
        }
      }
    } catch {
      // Try next endpoint
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
};
