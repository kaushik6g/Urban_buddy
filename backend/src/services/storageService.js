const fs = require('fs/promises');
const path = require('path');
const { cloudinary, hasCloudinaryConfig } = require('../config/cloudinary');

const supabase = require('../config/supabase');
const bucket = 'urbanbuddy-complaint-photos';
const prefix = 'storage:' + bucket + '/';

const signedPhoto = async (value) => {
  if (!value?.startsWith(prefix)) return value;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(value.slice(prefix.length), 3600);
  return error ? '' : data.signedUrl;
};

const uploadImage = async (file, rollbackUploads) => {
  if (!file) return '';

  if (hasCloudinaryConfig) {
    const result = await cloudinary.uploader.upload(file.path, {
      folder: 'urbanbuddy/complaints',
      resource_type: 'image',
    });

    await fs.unlink(file.path).catch(() => {});
    rollbackUploads?.push(() => cloudinary.uploader.destroy(result.public_id));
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
      rollbackUploads?.push(() => storage.remove([key]));
      return prefix + key;
    } finally {
      await fs.unlink(file.path).catch(() => {});
    }
  }

  rollbackUploads?.push(() => fs.unlink(file.path));
  return `/uploads/${path.basename(file.path)}`;
};

const uploadImages = async (files = [], rollbackUploads) => {
  if (!files.length) return [];

  const urls = [];
  for (const file of files) {
    const url = await uploadImage(file, rollbackUploads);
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
  const results = await Promise.allSettled(data.map(async ({ photo }) => {
    await removeArchivedPhoto(photo);
    const { error: ackError } = await supabase.from('report_photo_cleanup').delete().eq('photo', photo);
    if (ackError) throw ackError;
  }));
  if (results.some(result => result.status === 'rejected')) throw new Error('Archived photos pending retry');
  return results.length;
}

module.exports = {
  cleanArchivedPhotos,
  uploadImage,
  uploadImages,
  signedPhoto,
};
