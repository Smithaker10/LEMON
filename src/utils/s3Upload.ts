import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { AWS_CONFIG } from '../config/aws';
import { compressDataUrlUnderLimit, compressImageUnderLimit } from './imageCompress';
import { CloudMediaItem, saveCloudMediaItem } from '../services/cloudSync';

const hasS3Credentials = Boolean(AWS_CONFIG.accessKeyId && AWS_CONFIG.secretAccessKey);

const s3Client = hasS3Credentials
  ? new S3Client({
      region: AWS_CONFIG.region,
      credentials: {
        accessKeyId: AWS_CONFIG.accessKeyId,
        secretAccessKey: AWS_CONFIG.secretAccessKey
      }
    })
  : null;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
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

  let dataUrl = '';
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

  if (s3Client && typeof input !== 'string') {
    try {
      let extension = 'bin';
      if (contentType.includes('audio')) extension = 'webm';
      else if (contentType.includes('png')) extension = 'png';
      else if (contentType.includes('webp')) extension = 'webp';
      else if (contentType.includes('image')) extension = 'jpg';

      const key = `${folder}/${meta.jobId || meta.ownerId || Date.now()}-${Math.random().toString(36).substring(2, 7)}.${extension}`;
      const arrayBuffer = await input.arrayBuffer();
      await s3Client.send(
        new PutObjectCommand({
          Bucket: AWS_CONFIG.mediaBucket,
          Key: key,
          Body: new Uint8Array(arrayBuffer),
          ContentType: contentType
        })
      );
      finalUrl = `https://${AWS_CONFIG.mediaBucket}.s3.${AWS_CONFIG.region}.amazonaws.com/${key}`;
      storage = 's3';
    } catch (err) {
      console.warn('[CloudMedia] S3 upload skipped/failed, falling back to Cloud Media Bucket:', err);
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
