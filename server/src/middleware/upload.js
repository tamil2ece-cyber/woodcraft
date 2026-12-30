import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}-${safeName}`);
  },
});

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.dwg']);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const DWG_MIME_TYPES = new Set([
  'application/acad',
  'application/x-acad',
  'application/autocad_dwg',
  'image/x-dwg',
  'application/dwg',
  'application/x-dwg',
  'application/x-autocad',
  'image/vnd.dwg',
  'application/octet-stream',
  '',
]);

export const FIELD_LIMITS = {
  referenceImages: {
    maxBytes: 10 * 1024 * 1024,
    label: 'Reference image',
    allowedExt: new Set(['.jpg', '.jpeg', '.png', '.webp']),
    allowedMime: new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp']),
  },
  designPdf: {
    maxBytes: 20 * 1024 * 1024,
    label: 'Design PDF',
    allowedExt: new Set(['.pdf']),
    allowedMime: new Set(['application/pdf']),
  },
  measurementDrawings: {
    maxBytes: 15 * 1024 * 1024,
    label: 'Measurement drawing',
    allowedExt: ALLOWED_EXTENSIONS,
    allowedMime: ALLOWED_MIME_TYPES,
    allowDwg: true,
  },
  otherDocuments: {
    maxBytes: 15 * 1024 * 1024,
    label: 'Supporting document',
    allowedExt: ALLOWED_EXTENSIONS,
    allowedMime: ALLOWED_MIME_TYPES,
    allowDwg: true,
  },
  paymentProof: {
    maxBytes: 10 * 1024 * 1024,
    label: 'Payment proof',
    allowedExt: new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']),
    allowedMime: new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp', 'application/pdf']),
  },
  qcPhotos: {
    maxBytes: 10 * 1024 * 1024,
    label: 'QC photo',
    allowedExt: new Set(['.jpg', '.jpeg', '.png', '.webp']),
    allowedMime: new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp']),
  },
  progressPhotos: {
    maxBytes: 10 * 1024 * 1024,
    label: 'Production photo',
    allowedExt: new Set(['.jpg', '.jpeg', '.png', '.webp']),
    allowedMime: new Set(['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp']),
  },
};

function isAllowedFile(file) {
  const ext = path.extname(file.originalname).toLowerCase();
  const rule = FIELD_LIMITS[file.fieldname];
  const allowedExt = rule?.allowedExt || ALLOWED_EXTENSIONS;
  const allowedMime = rule?.allowedMime || ALLOWED_MIME_TYPES;

  if (!allowedExt.has(ext)) return { ok: false, rule };
  if (ext === '.dwg' && rule?.allowDwg) {
    return { ok: DWG_MIME_TYPES.has(file.mimetype || ''), rule };
  }
  return { ok: allowedMime.has(file.mimetype), rule };
}

export const ORDER_UPLOAD_FIELDS = [
  { name: 'referenceImages', maxCount: 10 },
  { name: 'designPdf', maxCount: 5 },
  { name: 'measurementDrawings', maxCount: 10 },
  { name: 'otherDocuments', maxCount: 10 },
];

export const orderUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    const { ok, rule } = isAllowedFile(file);
    if (!ok) {
      const err = new Error(
        rule
          ? `Invalid file type for ${rule.label}: ${file.originalname}`
          : 'Only JPG, PNG, WEBP, PDF, and DWG files are allowed'
      );
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    const { ok, rule } = isAllowedFile(file);
    if (!ok) {
      const err = new Error(
        rule
          ? `Invalid file type for ${rule.label}: ${file.originalname}`
          : 'Only JPG, PNG, WEBP, PDF, and DWG files are allowed'
      );
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

export function validateUploadedFiles(filesByField = {}) {
  for (const [fieldName, files] of Object.entries(filesByField)) {
    const rule = FIELD_LIMITS[fieldName];
    if (!rule) continue;
    for (const f of files) {
      if (f.size > rule.maxBytes) {
        const mb = Math.round(rule.maxBytes / (1024 * 1024));
        return `${rule.label} "${f.originalname}" exceeds the ${mb} MB limit`;
      }
    }
  }
  return null;
}

export function cleanupUploadedFiles(filesByField = {}) {
  for (const files of Object.values(filesByField)) {
    for (const f of files || []) {
      if (f?.path) {
        fs.unlink(f.path, () => {});
      }
    }
  }
}

export function saveBufferLocally(file) {
  const safeName = (file.originalname || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
  const filename = `${Date.now()}-${Math.round(Math.random() * 1e6)}-${safeName}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, file.buffer);
  return { filename, path: `/uploads/${filename}` };
}

export function removeStoredFile(filename) {
  if (!filename) return;
  const fullPath = path.resolve(UPLOADS_DIR, path.basename(filename));
  if (fullPath.startsWith(UPLOADS_DIR)) {
    fs.unlink(fullPath, () => {});
  }
}
