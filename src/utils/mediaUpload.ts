import { supabase, SUPABASE_BUCKET, isSupabaseConfigured } from '../config/supabase';
import { compressDataUrlUnderLimit, compressImageUnderLimit, compressSelfie100x100 } from './imageCompress';
import { CloudMediaItem, saveCloudMediaItem } from '../services/cloudSync';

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
  storage: 'supabase' | 'cloud_bucket' | 'local';
  item: CloudMediaItem;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+);/);
  const mime = mimeMatch?.[1] || 'image/jpeg';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function trySupabaseUpload(
  blob: Blob,
  folder: CloudMediaFolder,
  contentType: string
): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const ext = contentType.includes('webm')
      ? 'webm'
      : contentType.includes('png')
      ? 'png'
      : contentType.includes('audio')
      ? 'm4a'
      : 'jpg';
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from(SUPABASE_BUCKET).upload(path, blob, {
      contentType,
      upsert: false
    });
    if (error) {
      console.warn('[MediaUpload] Supabase upload failed:', error.message);
      return null;
    }
    const { data } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(path);
    return data?.publicUrl || null;
  } catch (err) {
    console.warn('[MediaUpload] Supabase upload exception:', err);
    return null;
  }
}

/**
 * Compresses profile/selfie images to 100x100 JPEG (<100 KB) and uploads media to Supabase Storage
 * (when configured), with compressed data-URL fallback.
 */
export async function uploadMediaToCloud(
  input: Blob | string,
  folder: CloudMediaFolder = 'worker_photos',
  meta: UploadMediaMeta = {}
): Promise<UploadMediaResult> {
  const isProfilePhoto =
    folder === 'worker_photos' ||
    folder === 'poster_photos' ||
    folder === 'profile_photos';

  let dataUrl: string;
  let uploadBlob: Blob;
  let contentType = 'image/jpeg';

  if (isProfilePhoto) {
    const compressed = await compressSelfie100x100(input, 100 * 1024);
    dataUrl = compressed.dataUrl;
    uploadBlob = compressed.blob;
  } else if (typeof input === 'string') {
    dataUrl = input.startsWith('data:')
      ? await compressDataUrlUnderLimit(input, 720, 100000)
      : input;
    const match = dataUrl.match(/^data:([^;]+);/);
    if (match?.[1]) contentType = match[1];
    uploadBlob = dataUrl.startsWith('data:') ? dataUrlToBlob(dataUrl) : new Blob();
  } else {
    contentType = input.type || 'application/octet-stream';
    const isImage = contentType.startsWith('image/') || folder === 'disputes' || folder === 'chats';
    dataUrl = isImage
      ? await compressImageUnderLimit(input, 720, 100000)
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
          reader.readAsDataURL(input);
        });
    uploadBlob = dataUrl.startsWith('data:') ? dataUrlToBlob(dataUrl) : input;
  }

  const supabaseUrl = uploadBlob.size > 0 ? await trySupabaseUpload(uploadBlob, folder, contentType) : null;
  const finalUrl = supabaseUrl || dataUrl;
  const storage: UploadMediaResult['storage'] = supabaseUrl ? 'supabase' : 'cloud_bucket';

  const item: CloudMediaItem = {
    id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: 'cloud_media_bucket',
    folder,
    dataUrl: finalUrl,
    jobId: meta.jobId,
    ownerId: meta.ownerId,
    ownerName: meta.ownerName,
    ownerPhone: meta.ownerPhone,
    amount: meta.amount,
    sizeBytes: uploadBlob.size || finalUrl.length,
    storage: supabaseUrl ? 'supabase' : 'cloud_bucket',
    createdAt: new Date().toISOString()
  };

  const cloudSaved = await saveCloudMediaItem(item);

  return {
    url: finalUrl,
    mediaId: item.id,
    cloudSaved,
    storage: cloudSaved ? storage : 'local',
    item
  };
}

export async function uploadMediaToS3(
  blob: Blob | string,
  folder: CloudMediaFolder = 'worker_photos',
  meta: UploadMediaMeta = {}
): Promise<string> {
  const res = await uploadMediaToCloud(blob, folder, meta);
  return res.url;
}
