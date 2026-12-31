import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const TTL_MS = 45 * 60 * 1000;
const cache = new Map<string, { url: string; expiresAt: number }>();

function cached(path: string): string | null {
  const hit = cache.get(path);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    cache.delete(path);
    return null;
  }
  return hit.url;
}

/**
 * Avatars live in a private bucket, so the browser shows them through a short
 * signed URL instead of a public link.
 */
export function useAvatarUrl(path: string | null): string | null {
  const [url, setUrl] = useState<string | null>(() => (path ? cached(path) : null));

  useEffect(() => {
    if (!path) {
      setUrl(null);
      return;
    }

    const hit = cached(path);
    if (hit) {
      setUrl(hit);
      return;
    }
    if (!supabase) return;

    let active = true;
    supabase.storage
      .from('avatars')
      .createSignedUrl(path, 3600)
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        cache.set(path, { url: data.signedUrl, expiresAt: Date.now() + TTL_MS });
        setUrl(data.signedUrl);
      });

    return () => {
      active = false;
    };
  }, [path]);

  return url;
}

/** Drop a cached avatar after it has been replaced or removed. */
export function forgetAvatar(path: string): void {
  cache.delete(path);
}
