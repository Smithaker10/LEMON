-- Configure dln-media bucket as public with 5 MB cap, allowed MIME types, and prefix-scoped RLS policies
UPDATE storage.buckets
SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/mpeg']
WHERE id = 'dln-media';

DROP POLICY IF EXISTS "dln_media_public_read" ON storage.objects;
CREATE POLICY "dln_media_public_read"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'dln-media');

DROP POLICY IF EXISTS "dln_media_prefix_upload" ON storage.objects;
CREATE POLICY "dln_media_prefix_upload"
ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (
  bucket_id = 'dln-media'
  AND (
    name LIKE 'worker_photos/%'
    OR name LIKE 'poster_photos/%'
    OR name LIKE 'profile_photos/%'
    OR name LIKE 'voice_jds/%'
    OR name LIKE 'disputes/%'
    OR name LIKE 'chats/%'
  )
);
