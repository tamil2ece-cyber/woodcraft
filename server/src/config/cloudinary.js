import { v2 as cloudinary } from 'cloudinary';
import fs from 'fs';
import { Readable } from 'stream';

const PLACEHOLDER_VALUES = new Set([
  '',
  'your_cloud_name',
  'your_api_key',
  'your_api_secret',
]);

let configured = false;

export function isCloudinaryConfigured() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  if (
    PLACEHOLDER_VALUES.has(cloudName) ||
    PLACEHOLDER_VALUES.has(apiKey) ||
    PLACEHOLDER_VALUES.has(apiSecret)
  ) {
    return false;
  }

  if (!configured) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
    configured = true;
  }
  return true;
}

export async function uploadFileToCloudinary(file, folder = 'woodcraft/orders') {
  if (!isCloudinaryConfigured()) {
    throw new Error('Cloudinary credentials are not configured in server/.env');
  }

  const isRawCad = /\.dwg$/i.test(file.originalname || '');
  const resourceType = isRawCad ? 'raw' : 'auto';
  const baseName = (file.originalname || 'file')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 60);

  // Stream directly from memory buffer (avoids writing temp files to disk / triggering node --watch)
  if (file.buffer) {
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: resourceType,
          public_id: `${Date.now()}-${Math.round(Math.random() * 1e6)}-${baseName}${isRawCad ? '.dwg' : ''}`,
          overwrite: false,
        },
        (error, res) => {
          if (error) {
            return reject(new Error(error.message || error.error?.message || 'Cloudinary upload failed'));
          }
          resolve(res);
        }
      );
      Readable.from(file.buffer).pipe(stream);
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      resourceType: result.resource_type || 'image',
      bytes: result.bytes ?? file.size,
      format: result.format,
    };
  }

  // Fallback for disk-backed Multer files
  try {
    const result = await cloudinary.uploader.upload(file.path, {
      folder,
      resource_type: resourceType,
      use_filename: true,
      unique_filename: true,
      overwrite: false,
    });
    return {
      url: result.secure_url,
      publicId: result.public_id,
      resourceType: result.resource_type || 'image',
      bytes: result.bytes ?? file.size,
      format: result.format,
    };
  } catch (err) {
    throw new Error(err?.message || err?.error?.message || 'Cloudinary upload failed');
  } finally {
    if (file?.path) {
      fs.unlink(file.path, () => {});
    }
  }
}

export async function deleteFromCloudinary(publicId, resourceType = 'image') {
  if (!publicId || !isCloudinaryConfigured()) return;
  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType || 'image',
      invalidate: true,
    });
  } catch (err) {
    console.warn(`Cloudinary delete failed for ${publicId}:`, err.message);
  }
}

export default cloudinary;
