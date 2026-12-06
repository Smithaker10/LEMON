import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { AWS_CONFIG } from '../config/aws';

const s3Client = new S3Client({
  region: AWS_CONFIG.region,
  credentials: {
    accessKeyId: AWS_CONFIG.accessKeyId,
    secretAccessKey: AWS_CONFIG.secretAccessKey
  }
});

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Uploads media (voice notes, dispute recordings, payment proofs, job audio descriptions)
 * to AWS S3, falling back to a persistent base64 data URL if S3 is unreachable.
 */
export async function uploadMediaToS3(
  blob: Blob,
  folder: 'voice_jds' | 'disputes' | 'chats' | 'payment_proofs' = 'voice_jds'
): Promise<string> {
  try {
    let extension = 'bin';
    if (blob.type.includes('audio')) extension = 'webm';
    else if (blob.type.includes('png')) extension = 'png';
    else if (blob.type.includes('webp')) extension = 'webp';
    else if (blob.type.includes('image')) extension = 'jpg';

    const key = `${folder}/${Date.now()}-${Math.random().toString(36).substring(2, 7)}.${extension}`;

    const arrayBuffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    await s3Client.send(new PutObjectCommand({
      Bucket: AWS_CONFIG.mediaBucket,
      Key: key,
      Body: bytes,
      ContentType: blob.type || 'application/octet-stream'
    }));

    return `https://${AWS_CONFIG.mediaBucket}.s3.${AWS_CONFIG.region}.amazonaws.com/${key}`;
  } catch (err) {
    console.warn('Failed to upload to S3, falling back to data URL:', err);
    return await blobToDataUrl(blob);
  }
}
