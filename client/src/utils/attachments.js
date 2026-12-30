import api from '../api/client';

export const ATTACHMENT_CATEGORIES = [
  {
    kind: 'reference_image',
    fieldName: 'referenceImages',
    label: 'Reference Images',
    hint: 'JPG / PNG / WEBP, max 10 MB each',
    accept: '.jpg,.jpeg,.png,.webp',
    allowedExt: ['.jpg', '.jpeg', '.png', '.webp'],
    maxBytes: 10 * 1024 * 1024,
    maxFiles: 10,
  },
  {
    kind: 'design_pdf',
    fieldName: 'designPdf',
    label: 'Furniture Design Files',
    hint: 'PDF, max 20 MB each',
    accept: '.pdf',
    allowedExt: ['.pdf'],
    maxBytes: 20 * 1024 * 1024,
    maxFiles: 5,
  },
  {
    kind: 'measurement_drawing',
    fieldName: 'measurementDrawings',
    label: 'Measurement Drawings',
    hint: 'JPG / PNG / WEBP / PDF / DWG, max 15 MB each',
    accept: '.jpg,.jpeg,.png,.webp,.pdf,.dwg',
    allowedExt: ['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.dwg'],
    maxBytes: 15 * 1024 * 1024,
    maxFiles: 10,
  },
  {
    kind: 'other',
    fieldName: 'otherDocuments',
    label: 'Other Supporting Documents',
    hint: 'JPG / PNG / WEBP / PDF / DWG, max 15 MB each',
    accept: '.jpg,.jpeg,.png,.webp,.pdf,.dwg',
    allowedExt: ['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.dwg'],
    maxBytes: 15 * 1024 * 1024,
    maxFiles: 10,
  },
];

export function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getAttachmentLabel(kind) {
  return ATTACHMENT_CATEGORIES.find((c) => c.kind === kind)?.label || 'Supporting Document';
}

export function isImageAttachment(att) {
  if (!att) return false;
  if (att.mimeType?.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp)$/i.test(att.originalName || att.path || '');
}

export function isCloudinaryUrl(att) {
  return att?.storageProvider === 'cloudinary' || /^https?:\/\/res\.cloudinary\.com\//i.test(att?.path || '');
}

export function isDwgAttachment(att) {
  return /\.dwg$/i.test(att?.originalName || att?.path || '');
}

export async function openOrderAttachment(orderId, attachment, download = false) {
  const forceDownload = download || isDwgAttachment(attachment);
  // Fast direct preview for Cloudinary URLs
  if (!forceDownload && isCloudinaryUrl(attachment)) {
    window.open(attachment.path, '_blank', 'noopener,noreferrer');
    return;
  }

  const res = await api.get(
    `/orders/${orderId}/attachments/${attachment._id}${forceDownload ? '?download=1' : ''}`,
    { responseType: 'blob' }
  );
  const blobUrl = URL.createObjectURL(res.data);
  if (forceDownload) {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = attachment.originalName || 'document';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else {
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  }
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

export async function openPaymentProof(payment, download = false) {
  const proof = payment?.proofAttachment;
  if (!proof?.path) return;
  const isCloud =
    proof.storageProvider === 'cloudinary' ||
    /^https?:\/\/res\.cloudinary\.com\//i.test(proof.path);
  if (!download && isCloud) {
    window.open(proof.path, '_blank', 'noopener,noreferrer');
    return;
  }
  const res = await api.get(
    `/payments/${payment._id}/proof${download ? '?download=1' : ''}`,
    { responseType: 'blob' }
  );
  const blobUrl = URL.createObjectURL(res.data);
  if (download) {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = proof.originalName || 'payment_proof';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else {
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  }
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}
