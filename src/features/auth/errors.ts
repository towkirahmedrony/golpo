/** Turns a Supabase auth error into a sentence a person can act on. */
export function authErrorMessage(error: unknown): string {
  const raw =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message: unknown }).message)
        : '';
  const message = raw.toLowerCase();

  if (message.includes('invalid login credentials')) {
    return 'That email and password do not match. Check both and try again.';
  }
  if (message.includes('email not confirmed')) {
    return 'Confirm your email address from the link we sent, then sign in.';
  }
  if (message.includes('user already registered') || message.includes('already been registered')) {
    return 'An account already uses this email. Sign in instead.';
  }
  if (message.includes('password should be at least')) {
    return 'Use a password with at least 6 characters.';
  }
  if (message.includes('unable to validate email') || message.includes('invalid email')) {
    return 'Enter an email address in the form name@example.com.';
  }
  if (message.includes('rate limit') || message.includes('too many')) {
    return 'Too many attempts. Wait a minute and try again.';
  }
  if (message.includes('network') || message.includes('failed to fetch')) {
    return 'Golpo could not reach the server. Check your connection and try again.';
  }
  return 'Something went wrong. Try again.';
}

/** Client-side checks that mirror the database constraints. */
export function validateDisplayName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return 'Enter a display name so people know who you are.';
  if (trimmed.length > 40) return 'Keep the display name to 40 characters or fewer.';
  return null;
}

export function validatePassword(value: string): string | null {
  if (value.length === 0) return 'Enter a password.';
  if (value.length < 6) return 'Use a password with at least 6 characters.';
  return null;
}
