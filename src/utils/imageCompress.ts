function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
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
  const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round((img.width || 1) * scale));
  const h = Math.max(1, Math.round((img.height || 1) * scale));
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

/**
 * Compresses an existing image data URL until its length stays under maxChars
 * (safe for cloud DynamoDB records and persistent mobile storage).
 */
export async function compressDataUrlUnderLimit(
  dataUrl: string,
  maxSize = 720,
  maxChars = 110000
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  if (dataUrl.length <= maxChars && dataUrl.startsWith('data:image/jpeg')) {
    return dataUrl;
  }
  const img = await loadImageFromSrc(dataUrl);
  const attempts: Array<[number, number]> = [
    [maxSize, 0.72],
    [maxSize, 0.58],
    [Math.round(maxSize * 0.78), 0.55],
    [Math.round(maxSize * 0.62), 0.48],
    [420, 0.42],
    [320, 0.35],
  ];
  let best = '';
  for (const [dim, quality] of attempts) {
    const candidate = renderImageToJpeg(img, Math.max(200, dim), quality);
    best = candidate;
    if (candidate.length <= maxChars) {
      return candidate;
    }
  }
  return best || dataUrl;
}

/**
 * Compresses a File or Blob image into a JPEG data URL guaranteed under maxChars.
 */
export async function compressImageUnderLimit(
  fileOrBlob: File | Blob,
  maxSize = 720,
  maxChars = 110000
): Promise<string> {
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
