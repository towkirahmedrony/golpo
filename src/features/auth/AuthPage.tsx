import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { BrandMark, BrandWordmark } from '../../components/layout/Brand';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { cn } from '../../lib/cn';
import { authErrorMessage, validateDisplayName, validatePassword } from './errors';
import { hasSessionEnded } from './sessionNotice';

type Mode = 'sign-in' | 'sign-up';

export function AuthPage() {
  const [mode, setMode] = useState<Mode>('sign-in');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ displayName?: string; email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(() =>
    hasSessionEnded() ? 'Your session ended. Sign in again to carry on.' : null,
  );
  const [pending, setPending] = useState(false);

  function switchMode(next: Mode) {
    setMode(next);
    setErrors({});
    setFormError(null);
    setNotice(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || pending) return;

    const nextErrors: typeof errors = {};
    const emailValue = email.trim();

    if (emailValue.length === 0) nextErrors.email = 'Enter your email address.';
    if (mode === 'sign-up') {
      const nameError = validateDisplayName(displayName);
      if (nameError) nextErrors.displayName = nameError;
      const pwCheck = validatePassword(password);
      if (pwCheck) nextErrors.password = pwCheck;
    } else if (password.length === 0) {
      nextErrors.password = 'Enter your password.';
    }

    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setPending(true);
    try {
      if (mode === 'sign-up') {
        const { data, error } = await supabase.auth.signUp({
          email: emailValue,
          password,
          options: { data: { display_name: displayName.trim() } },
        });
        if (error) {
          setFormError(authErrorMessage(error));
        } else if (!data.session) {
          setNotice('Account created. Open the confirmation link we emailed you, then sign in.');
          setMode('sign-in');
          setPassword('');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: emailValue, password });
        if (error) setFormError(authErrorMessage(error));
      }
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-start gap-4">
          <span className="flex items-center gap-3">
            <BrandMark />
            <BrandWordmark />
          </span>
          <p className="text-[15px] leading-relaxed text-muted">
            A private messenger for a small group of people who know each other.
          </p>
        </div>

        <div
          className="mb-6 grid grid-cols-2 gap-1 rounded-full border border-border bg-surface-2 p-1"
          role="group"
          aria-label="Account action"
        >
          {(['sign-in', 'sign-up'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => switchMode(option)}
              aria-pressed={mode === option}
              className={cn(
                'h-10 rounded-full text-sm font-medium transition-colors duration-150',
                mode === option ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink',
              )}
            >
              {option === 'sign-in' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {mode === 'sign-up' ? (
            <Field
              label="Display name"
              name="display_name"
              autoComplete="name"
              maxLength={40}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              error={errors.displayName ?? null}
              hint="This is the name other people see."
            />
          ) : null}

          <Field
            label="Email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="name@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email ?? null}
          />

          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password ?? null}
            hint={mode === 'sign-up' ? 'At least 6 characters.' : undefined}
          />

          {formError ? (
            <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
              {formError}
            </p>
          ) : null}

          {notice ? (
            <p role="status" className="rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm text-accent">
              {notice}
            </p>
          ) : null}

          <Button type="submit" loading={pending} className="mt-1 w-full">
            {mode === 'sign-in' ? 'Sign in to Golpo' : 'Create my account'}
          </Button>
        </form>
      </div>
    </main>
  );
}
