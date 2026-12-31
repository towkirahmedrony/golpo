import { describe, expect, it } from 'vitest';
import { authErrorMessage, validateDisplayName, validatePassword } from './errors';

describe('authErrorMessage', () => {
  it('explains wrong credentials without leaking which field was wrong', () => {
    expect(authErrorMessage({ message: 'Invalid login credentials' })).toBe(
      'That email and password do not match. Check both and try again.',
    );
  });

  it('covers an unconfirmed email and an existing account', () => {
    expect(authErrorMessage({ message: 'Email not confirmed' })).toContain('Confirm your email');
    expect(authErrorMessage({ message: 'User already registered' })).toContain('Sign in instead');
  });

  it('falls back to a plain sentence for anything else', () => {
    expect(authErrorMessage({ message: 'unexpected internal failure' })).toBe(
      'Something went wrong. Try again.',
    );
    expect(authErrorMessage(null)).toBe('Something went wrong. Try again.');
  });
});

describe('validateDisplayName', () => {
  it('rejects an empty or blank name and a name over 40 characters', () => {
    expect(validateDisplayName('   ')).not.toBeNull();
    expect(validateDisplayName('a'.repeat(41))).not.toBeNull();
    expect(validateDisplayName('Rony')).toBeNull();
  });
});

describe('validatePassword', () => {
  it('requires at least six characters', () => {
    expect(validatePassword('')).not.toBeNull();
    expect(validatePassword('12345')).not.toBeNull();
    expect(validatePassword('123456')).toBeNull();
  });
});
