import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  extensionFor,
  fileKind,
  formatBytes,
  isImageType,
  validateAttachment,
} from './attachments';

function fakeFile(name: string, type: string, size: number): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe('validateAttachment', () => {
  it('accepts an image inside the limit', () => {
    expect(validateAttachment(fakeFile('photo.png', 'image/png', 1024))).toBeNull();
  });

  it('accepts a document inside the limit', () => {
    expect(validateAttachment(fakeFile('plan.pdf', 'application/pdf', 2 * 1024 * 1024))).toBeNull();
  });

  it('refuses a type that is not on the list', () => {
    const problem = validateAttachment(fakeFile('run.exe', 'application/x-msdownload', 1000));
    expect(problem).toMatch(/not a supported file type/i);
  });

  it('refuses an oversized image and names the limit', () => {
    const problem = validateAttachment(fakeFile('huge.png', 'image/png', MAX_IMAGE_BYTES + 1));
    expect(problem).toMatch(/5\.0 MB/);
  });

  it('refuses an oversized document at the document limit', () => {
    const problem = validateAttachment(fakeFile('big.pdf', 'application/pdf', MAX_FILE_BYTES + 1));
    expect(problem).toMatch(/10 MB/);
  });

  it('refuses an empty file', () => {
    expect(validateAttachment(fakeFile('empty.txt', 'text/plain', 0))).toMatch(/empty/i);
  });
});

describe('formatBytes', () => {
  it('reads in KB and MB', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});

describe('fileKind and extensionFor', () => {
  it('labels common types', () => {
    expect(fileKind('application/pdf')).toBe('PDF');
    expect(fileKind('image/webp')).toBe('Image');
    expect(fileKind('text/csv')).toBe('Text');
  });

  it('picks the extension from the mime type, then the file name', () => {
    expect(extensionFor('image/jpeg')).toBe('jpg');
    expect(extensionFor('application/pdf', 'plan.bin')).toBe('pdf');
    expect(extensionFor('application/octet-stream', 'notes.md')).toBe('md');
    expect(extensionFor('application/octet-stream', 'noext')).toBe('bin');
  });

  it('knows which types preview as images', () => {
    expect(isImageType('image/png')).toBe(true);
    expect(isImageType('application/pdf')).toBe(false);
  });
});
