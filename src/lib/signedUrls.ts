import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Signed links for private storage objects.
 *
 * Avatars and chat attachments both live in private buckets, so the browser can
 * only see them through a short-lived URL. Links are cached per path, and two
 * components asking for the same path share one request.
 */
const TTL_MS = 45 * 60 * 1000;

type Entry = { url: string; expiresAt: number };

const cache = new Map<string, Entry>();
const inFlight = new Map<string, Promise<string | null>>();

const keyOf = (bucket: string, path: string) => `${bucket}:${path}`;

function cached(key: string): string | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.url;
}

/** Resolve a signed URL for one object, reusing the cache and any request in flight. */
export function signedUrl(bucket: string, path: string): Promise<string | null> {
  const key = keyOf(bucket, path);
  const hit = cached(key);
  if (hit) return Promise.resolve(hit);

  const pending = inFlight.get(key);
  if (pending) return pending;

  if (!supabase) return Promise.resolve(null);

  const request = supabase.storage
    .from(bucket)
    .createSignedUrl(path, 3600)
    .then(({ data, error }) => {
      if (error || !data) return null;
      cache.set(key, { url: data.signedUrl, expiresAt: Date.now() + TTL_MS });
      return data.signedUrl;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, request);
  return request;
}

/** Drop a cached link after the object was replaced or removed. */
export function forgetSignedUrl(bucket: string, path: string): void {
  cache.delete(keyOf(bucket, path));
}

export function useSignedUrl(bucket: string, path: string | null): string | null {
  const [url, setUrl] = useState<string | null>(() => (path ? cached(keyOf(bucket, path)) : null));

  useEffect(() => {
    if (!path) {
      setUrl(null);
      return;
    }

    const hit = cached(keyOf(bucket, path));
    if (hit) {
      setUrl(hit);
      return;
    }

    let active = true;
    void signedUrl(bucket, path).then((next) => {
      if (active && next) setUrl(next);
    });

    return () => {
      active = false;
    };
  }, [bucket, path]);

  return url;
}
