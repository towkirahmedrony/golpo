/**
 * Attachment rules. The limits here mirror the `attachments` bucket and the
 * `message_attachments` constraints, so the browser refuses a file before it
 * travels, and the database refuses it again if the browser is bypassed.
 */

export const ATTACHMENT_BUCKET = 'attachments';
export const MAX_ATTACHMENTS = 4;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

export const DOCUMENT_TYPES = [
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const;

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/zip': 'zip',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
};

/** `<input type="file" accept>` value for the picker. */
export const ACCEPT_ATTRIBUTE = [...IMAGE_TYPES, ...DOCUMENT_TYPES].join(',');

export function isImageType(mime: string): boolean {
  return (IMAGE_TYPES as readonly string[]).includes(mime);
}

export function isAllowedType(mime: string): boolean {
  return (IMAGE_TYPES as readonly string[]).includes(mime) || (DOCUMENT_TYPES as readonly string[]).includes(mime);
}

export function extensionFor(mime: string, fileName = ''): string {
  const known = EXTENSIONS[mime];
  if (known) return known;
  const parts = fileName.split('.');
  const fromName = parts.length > 1 ? (parts.pop() ?? '').toLowerCase() : '';
  return /^[a-z0-9]{1,5}$/.test(fromName) ? fromName : 'bin';
}

/** Returns a sentence to show the sender, or null when the file is acceptable. */
export function validateAttachment(file: File): string | null {
  if (!isAllowedType(file.type)) {
    return `“${file.name}” is not a supported file type. Use an image, PDF, document, spreadsheet, presentation, text file or zip.`;
  }
  if (file.size === 0) {
    return `“${file.name}” is empty.`;
  }
  const limit = isImageType(file.type) ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
  if (file.size > limit) {
    return `“${file.name}” is ${formatBytes(file.size)}. The limit for this type is ${formatBytes(limit)}.`;
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** Short label for a file chip: "PDF", "Word", "Image". */
export function fileKind(mime: string): string {
  if (isImageType(mime)) return 'Image';
  if (mime === 'application/pdf') return 'PDF';
  if (mime.startsWith('text/')) return 'Text';
  if (mime.includes('word')) return 'Word';
  if (mime.includes('excel') || mime.includes('spreadsheet')) return 'Spreadsheet';
  if (mime.includes('presentation') || mime.includes('powerpoint')) return 'Slides';
  if (mime === 'application/zip') return 'Zip';
  return 'File';
}

/** Width and height of an image file, or nulls when it cannot be read. */
export function imageSize(file: File): Promise<{ width: number | null; height: number | null }> {
  if (!isImageType(file.type)) return Promise.resolve({ width: null, height: null });

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth || null, height: image.naturalHeight || null });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      resolve({ width: null, height: null });
      URL.revokeObjectURL(url);
    };
    image.src = url;
  });
}
