/**
 * A session that ends on its own (expired refresh token, sign-out in another tab)
 * should say so on the sign-in screen instead of silently dropping the person
 * back to a blank login form.
 */
const KEY = 'golpo.session-ended';

export function markSessionEnded(): void {
  try {
    sessionStorage.setItem(KEY, '1');
  } catch {
    // Private mode or blocked storage: the sign-in screen simply has no notice.
  }
}

export function hasSessionEnded(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function clearSessionEnded(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing to clean up
  }
}
