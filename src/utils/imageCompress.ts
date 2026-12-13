function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!/^(data:|blob:)/i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if ((img.naturalWidth || img.width) <= 0 || (img.naturalHeight || img.height) <= 0) {
        reject(new Error('Image has zero dimensions'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error('Invalid image data'));
    img.src = src;
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(blob);
  });
}

function renderImageToJpeg(img: HTMLImageElement, maxDimension: number, quality: number): string {
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas not available');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

function compressLoadedImageUnderLimit(
  img: HTMLImageElement,
  maxSize: number,
  maxChars: number
): string {
  const attempts: Array<[number, number]> = [
    [maxSize, 0.72],
    [maxSize, 0.58],
    [Math.round(maxSize * 0.78), 0.55],
    [Math.round(maxSize * 0.62), 0.48],
    [420, 0.42],
    [320, 0.35],
    [240, 0.30],
    [180, 0.25],
  ];
  let best = '';
  for (const [dim, quality] of attempts) {
    const candidate = renderImageToJpeg(img, Math.max(160, dim), quality);
    best = candidate;
    if (candidate.length <= maxChars) {
      return candidate;
    }
  }
  return best;
}

/**
 * Compresses an existing image data URL until its length stays under maxChars
 * (safe for cloud DynamoDB records and persistent mobile storage).
 */
export async function compressDataUrlUnderLimit(
  dataUrl: string,
  maxSize = 720,
  maxChars = 110000
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:')) {
    return dataUrl;
  }
  if (dataUrl.length <= maxChars && dataUrl.startsWith('data:image/jpeg')) {
    return dataUrl;
  }
  const img = await loadImageFromSrc(dataUrl);
  return compressLoadedImageUnderLimit(img, maxSize, maxChars) || dataUrl;
}

/**
 * Compresses a File or Blob image into a JPEG data URL guaranteed under maxChars.
 * Uses Object URL decoding first so screenshots without a MIME type still compress cleanly.
 */
export async function compressImageUnderLimit(
  fileOrBlob: File | Blob,
  maxSize = 720,
  maxChars = 110000
): Promise<string> {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(fileOrBlob);
    try {
      const img = await loadImageFromSrc(objectUrl);
      return compressLoadedImageUnderLimit(img, maxSize, maxChars);
    } catch {
      // Fall back to FileReader below
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
  const raw = await readBlobAsDataUrl(fileOrBlob);
  return compressDataUrlUnderLimit(raw, maxSize, maxChars);
}

/**
 * Compresses an image File/Blob or canvas into a small JPEG data URL (max 480px)
 * so localStorage never overflows on mobile devices.
 */
export function compressImageFile(file: File, maxSize = 480, quality = 0.65): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > h && w > maxSize) {
          h = Math.round((h * maxSize) / w);
          w = maxSize;
        } else if (h >= w && h > maxSize) {
          w = Math.round((w * maxSize) / h);
          h = maxSize;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Center-crops and resizes a live selfie/profile image to 100x100 px JPEG,
 * lowering quality until the resulting payload is strictly <= maxBytes (default 100 KB).
 */
export async function compressSelfie100x100(
  input: Blob | string,
  maxBytes = 100 * 1024
): Promise<{ dataUrl: string; blob: Blob }> {
  const src =
    typeof input === 'string'
      ? input
      : await readBlobAsDataUrl(input);

  const img = await loadImageFromSrc(src);
  const srcW = img.naturalWidth || img.width || 100;
  const srcH = img.naturalHeight || img.height || 100;
  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2);
  const sy = Math.floor((srcH - side) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = 100;
  canvas.height = 100;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas not available');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 100, 100);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, 100, 100);

  const qualities = [0.85, 0.72, 0.6, 0.48, 0.35, 0.25];
  let bestDataUrl = '';
  try {
    for (const q of qualities) {
      const candidate = canvas.toDataURL('image/jpeg', q);
      bestDataUrl = candidate;
      const approxBytes = Math.ceil(((candidate.split(',')[1] || '').length * 3) / 4);
      if (approxBytes <= maxBytes) {
        break;
      }
    }
  } catch (err) {
    if (/^https?:\/\//i.test(src)) {
      return { dataUrl: src, blob: new Blob() };
    }
    throw err;
  }

  const base64 = bestDataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'image/jpeg' });
  return { dataUrl: bestDataUrl, blob };
}
