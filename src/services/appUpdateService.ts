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

export const CURRENT_APP_VERSION = '1.1.0';
export const CURRENT_BUILD_NUMBER = 2;

// Compare semver: returns true if remote is newer than current
export const isNewerVersion = (remoteVer: string, currentVer: string = CURRENT_APP_VERSION): boolean => {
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

// Check version from GitHub repository or hosting
export const fetchLatestVersion = async (): Promise<RemoteVersionInfo | null> => {
  const endpoints = [
    // 1. Direct GitHub Raw URL (immediate update when pushed to main)
    `https://raw.githubusercontent.com/yatharthkoshti/LEMON/main/public/version.json?_nocache=${Date.now()}`,
    // 2. GitHub Pages URL (live site / APK OTA check)
    `https://yatharthkoshti.github.io/LEMON/version.json?_nocache=${Date.now()}`,
    // 3. Relative endpoint on the hosted site
    `./version.json?_nocache=${Date.now()}`
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.version) {
          return data as RemoteVersionInfo;
        }
      }
    } catch (e) {
      // Try next endpoint
    }
  }

  return null;
};
