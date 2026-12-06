const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const fs = require('fs');
const path = require('path');

// Load .env
try {
  const envContent = fs.readFileSync(path.resolve('.env'), 'utf8');
  envContent.split('\n').forEach(line => {
    const [k, ...v] = line.trim().split('=');
    if (k && v.length) process.env[k] = v.join('=');
  });
} catch (e) {}

const credentials = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || ''
};

const region = process.env.AWS_REGION || 'ap-south-1';
const distDir = path.resolve('dist');
const s3 = new S3Client({ region, credentials });

function getContentType(filePath) {
  if (filePath.endsWith('.apk')) return 'application/vnd.android.package-archive';
  if (filePath.endsWith('.html')) return 'text/html';
  if (filePath.endsWith('.css')) return 'text/css';
  if (filePath.endsWith('.js')) return 'application/javascript';
  if (filePath.endsWith('.json')) return 'application/json';
  if (filePath.endsWith('.webmanifest')) return 'application/manifest+json';
  if (filePath.endsWith('.png')) return 'image/png';
  if (filePath.endsWith('.jpg') || filePath.endsWith('.jpeg')) return 'image/jpeg';
  if (filePath.endsWith('.svg')) return 'image/svg+xml';
  if (filePath.endsWith('.ico')) return 'image/x-icon';
  return 'application/octet-stream';
}

async function uploadDirectory(bucket, dir, s3Prefix = '') {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      await uploadDirectory(bucket, fullPath, path.join(s3Prefix, file).replace(/\\/g, '/'));
    } else {
      const s3Key = path.join(s3Prefix, file).replace(/\\/g, '/');
      const fileContent = fs.readFileSync(fullPath);
      await s3.send(new PutObjectCommand({
        Bucket: bucket,
        Key: s3Key,
        Body: fileContent,
        ContentType: getContentType(fullPath)
      }));
      console.log(`[${bucket}] Uploaded: ${s3Key} (${(fileContent.length / 1024).toFixed(1)} KB)`);
    }
  }
}

async function main() {
  const buckets = ['lemon-app-mx3g9hk5', 'lemon-web-app-1791565982304'];
  for (const bucket of buckets) {
    console.log(`\n🚀 Uploading dist/ to AWS S3 bucket: ${bucket}...`);
    await uploadDirectory(bucket, distDir);
    console.log(`✅ Deployment to ${bucket} complete!`);
    console.log(`🌐 Live URL: http://${bucket}.s3-website.${region}.amazonaws.com`);
    console.log(`📦 APK Direct Download: http://${bucket}.s3-website.${region}.amazonaws.com/Digital-Labour-Naka.apk`);
  }
}

main().catch(err => {
  console.error('Deployment error:', err);
  process.exit(1);
});
