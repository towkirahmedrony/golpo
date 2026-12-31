import { forgetSignedUrl, useSignedUrl } from '../../lib/signedUrls';

const BUCKET = 'avatars';

/**
 * Avatars live in a private bucket, so the browser shows them through a short
 * signed URL instead of a public link.
 */
export function useAvatarUrl(path: string | null): string | null {
  return useSignedUrl(BUCKET, path);
}

/** Drop a cached avatar after it has been replaced or removed. */
export function forgetAvatar(path: string): void {
  forgetSignedUrl(BUCKET, path);
}
