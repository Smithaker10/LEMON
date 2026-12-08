import { PAYMENT_API_URL } from '../config/api';
import { compressDataUrlUnderLimit, compressImageUnderLimit } from './imageCompress';
import { CloudMediaItem, saveCloudMediaItem } from '../services/cloudSync';

const ALLOWED_PRESIGN_FOLDERS = new Set<string>([
  'payment_proofs',
  'activation_proofs',
  'worker_photos',
  'poster_photos',
  'profile_photos',
  'chats',
  'voice_jds',
  'disputes'
]);

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

async function tryPresignedS3Upload(
  blob: Blob,
  folder: CloudMediaFolder,
  contentType: string
): Promise<string | null> {
  if (!PAYMENT_API_URL || !ALLOWED_PRESIGN_FOLDERS.has(folder)) return null;
  try {
    const presignRes = await fetch(`${PAYMENT_API_URL}/media/presign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder,
        contentType,
        sizeBytes: blob.size
      })
    });
    if (!presignRes.ok) return null;
    const presignData = await presignRes.json();
    if (!presignData?.uploadUrl || !presignData?.fileUrl) return null;

    const putRes = await fetch(presignData.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: blob
    });
    return putRes.ok ? String(presignData.fileUrl) : null;
  } catch {
    return null;
  }
}

export type CloudMediaFolder = CloudMediaItem['folder'];

export interface UploadMediaMeta {
  jobId?: string;
  ownerId?: string;
  ownerName?: string;
  ownerPhone?: string;
  amount?: number;
}

export interface UploadMediaResult {
  url: string;
  mediaId: string;
  cloudSaved: boolean;
  storage: 's3' | 'cloud_bucket' | 'local';
  item: CloudMediaItem;
}

/**
 * Compresses images safely and stores media in S3 (when configured) and in the
 * dedicated AWS Cloud Media Bucket (`cloud_media_bucket`), returning both the URL
 * and the saved bucket metadata.
 */
export async function uploadMediaToCloud(
  input: Blob | string,
  folder: CloudMediaFolder = 'payment_proofs',
  meta: UploadMediaMeta = {}
): Promise<UploadMediaResult> {
  const isProfilePhoto = folder === 'worker_photos' || folder === 'poster_photos';
  const maxDim = isProfilePhoto ? 480 : 720;
  const maxChars = isProfilePhoto ? 70000 : 110000;

  let dataUrl: string;
  let contentType = 'application/octet-stream';

  if (typeof input === 'string') {
    dataUrl = input.startsWith('data:')
      ? await compressDataUrlUnderLimit(input, maxDim, maxChars)
      : input;
    const match = dataUrl.match(/^data:([^;]+);/);
    if (match?.[1]) contentType = match[1];
  } else {
    contentType = input.type || 'application/octet-stream';
    const isImageFolder =
      folder === 'payment_proofs' ||
      folder === 'activation_proofs' ||
      isProfilePhoto;
    if (contentType.startsWith('image/') || isImageFolder) {
      dataUrl = await compressImageUnderLimit(input, maxDim, maxChars);
      contentType = 'image/jpeg';
    } else {
      dataUrl = await blobToDataUrl(input);
    }
  }

  let finalUrl = dataUrl;
  let storage: 's3' | 'cloud_bucket' | 'local' = 'local';

  if (typeof input !== 'string') {
    const presignedUrl = await tryPresignedS3Upload(input, folder, contentType);
    if (presignedUrl) {
      finalUrl = presignedUrl;
      storage = 's3';
    }
  }

  const mediaId = `media-${folder}-${meta.jobId || meta.ownerId || Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const item: CloudMediaItem = {
    id: mediaId,
    type: 'cloud_media_bucket',
    folder,
    dataUrl: finalUrl,
    jobId: meta.jobId,
    ownerId: meta.ownerId,
    ownerName: meta.ownerName,
    ownerPhone: meta.ownerPhone,
    amount: meta.amount,
    sizeBytes: finalUrl.length,
    storage: storage === 's3' ? 's3' : 'cloud_bucket',
    createdAt: new Date().toISOString()
  };

  let cloudSaved = false;
  if (finalUrl && finalUrl.length <= 320000) {
    cloudSaved = await saveCloudMediaItem(item);
    if (cloudSaved && storage === 'local') {
      storage = 'cloud_bucket';
    }
  } else {
    console.warn(`[CloudMedia] Payload too large (${finalUrl.length} chars) for cloud bucket item ${mediaId}`);
  }

  return {
    url: finalUrl,
    mediaId,
    cloudSaved,
    storage,
    item
  };
}

/**
 * Legacy helper preserved for audio notes and chats.
 */
export async function uploadMediaToS3(
  blob: Blob,
  folder: CloudMediaFolder = 'voice_jds',
  meta: UploadMediaMeta = {}
): Promise<string> {
  const result = await uploadMediaToCloud(blob, folder, meta);
  return result.url;
}
