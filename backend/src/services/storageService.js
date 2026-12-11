const fs = require('fs/promises');
const path = require('path');
const { cloudinary, hasCloudinaryConfig } = require('../config/cloudinary');

const supabase = require('../config/supabase');
const bucket = 'urbanbuddy-complaint-photos';
const prefix = 'storage:' + bucket + '/';

// Object names are immutable. Reuse signatures only after the caller has fetched authorized rows.
const signatures = new Map();
async function signPhotos(values) {
  const urls = new Map();
  const missing = new Set();
  const now = Date.now();
  for (const value of values) {
    if (!value.startsWith(prefix)) { urls.set(value, value); continue; }
    const cached = signatures.get(value);
    if (cached && cached.until > now) urls.set(value, cached.url);
    else missing.add(value.slice(prefix.length));
  }
  const keys = [...missing];
  for (let start = 0; start < keys.length; start += 100) {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(keys.slice(start, start + 100), 3600);
    for (const item of data || []) {
      if (!item.path || !item.signedUrl || item.error) continue;
      const key = prefix + item.path;
      urls.set(key, item.signedUrl);
      signatures.set(key, { url: item.signedUrl, until: now + 50 * 60_000 });
      if (signatures.size > 2048) signatures.delete(signatures.keys().next().value);
    }
  }
  return urls;
}

const uploadImage = async (file) => {
  if (!file) return '';

  if (hasCloudinaryConfig) {
    const result = await cloudinary.uploader.upload(file.path, {
      folder: 'urbanbuddy/complaints',
      resource_type: 'image',
    });

    await fs.unlink(file.path).catch(() => {});
    return result.secure_url;
  }

  if (process.env.VERCEL) {
    const key = path.basename(file.path);
    try {
      const bytes = await fs.readFile(file.path);
      const storage = supabase.storage.from(bucket);
      const options = { contentType: file.mimetype };
      let { error } = await storage.upload(key, bytes, options);
      if (error && /bucket not found/i.test(error.message)) {
        const created = await supabase.storage.createBucket(bucket, {
          public: false, allowedMimeTypes: ['image/png', 'image/jpeg'], fileSizeLimit: 5242880
        });
        if (created.error && !/exist/i.test(created.error.message)) throw created.error;
        ({ error } = await storage.upload(key, bytes, options));
      }
      if (error) throw error;
      return prefix + key;
    } finally {
      await fs.unlink(file.path).catch(() => {});
    }
  }

  return `/uploads/${path.basename(file.path)}`;
};

const uploadImages = async (files = [], urls = []) => {
  if (!files.length) return [];

  for (const file of files) {
    const url = await uploadImage(file);
    if (url) {
      urls.push(url);
    }
  }
  return urls;
};

async function removeArchivedPhoto(photo) {
  if (photo.startsWith(prefix)) {
    const { error } = await supabase.storage.from(bucket).remove([photo.slice(prefix.length)]);
    if (error) throw error;
    return;
  }
  if (/^\/uploads\/[\w-]+\.(jpe?g|png)$/i.test(photo)) {
    await fs.unlink(path.resolve(__dirname, '../../uploads', path.basename(photo))).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    return;
  }
  const match = /^https:\/\/res\.cloudinary\.com\/([^/]+)\/image\/upload\/(?:v\d+\/)?(urbanbuddy\/complaints\/[\w-]+)\.[a-z0-9]+$/i.exec(photo);
  if (match) {
    if (!hasCloudinaryConfig || match[1] !== cloudinary.config().cloud_name) {
      throw new Error('Missing credentials for the archived photo');
    }
    const { result } = await cloudinary.uploader.destroy(match[2]);
    if (!['ok', 'not found'].includes(result)) throw new Error('Cloudinary deletion failed');
  }
}

// After commit only. Rows with failed deletions become eligible again after their lease.
async function cleanArchivedPhotos() {
  const { data, error } = await supabase.rpc('claim_report_photos');
  if (error) throw error;
  const stored = data.map(row => row.photo).filter(photo => photo.startsWith(prefix));
  const other = data.map(row => row.photo).filter(photo => !photo.startsWith(prefix));
  const removed = [];
  if (stored.length) {
    const { error } = await supabase.storage.from(bucket).remove(stored.map(photo => photo.slice(prefix.length)));
    if (!error) removed.push(...stored);
  }
  const results = await Promise.allSettled(other.map(removeArchivedPhoto));
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') removed.push(other[index]);
  });
  if (removed.length) {
    const { error } = await supabase.from('report_photo_cleanup').delete().in('photo', removed);
    if (error) throw error;
    removed.forEach(photo => signatures.delete(photo));
  }
  if (removed.length !== data.length) throw new Error('Archived photos pending retry');
  return removed.length;
}

async function discardUploadedPhotos(photos) {
  if (!photos.length) return;
  // Persist the keys before trying storage so a failed removal can be retried.
  const { error } = await supabase.from('report_photo_cleanup')
    .upsert(photos.map(photo => ({ photo })), { onConflict: 'photo', ignoreDuplicates: true });
  if (error) {
    for (const photo of photos) {
      try { await removeArchivedPhoto(photo); }
      catch (failure) { console.error('Photo needs manual cleanup', { photo, error: failure.message }); }
    }
    return;
  }
  await cleanArchivedPhotos().catch(error => console.error('Photo cleanup deferred', error.message));
}

module.exports = {
  discardUploadedPhotos,
  cleanArchivedPhotos,
  uploadImage,
  uploadImages,
  signPhotos,
};
