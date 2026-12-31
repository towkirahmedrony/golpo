import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AuthPage } from './AuthPage';

describe('AuthPage', () => {
  it('shows the sign-in form with labelled fields', () => {
    render(<AuthPage />);

    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in to Golpo' })).toBeTruthy();
  });

  it('asks for a display name after switching to create account', () => {
    render(<AuthPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByLabelText('Display name')).toBeTruthy();
    expect(screen.getByText('At least 6 characters.')).toBeTruthy();
  });

  it('reports the missing fields without contacting the server', () => {
    render(<AuthPage />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to Golpo' }));

    expect(screen.getByText('Enter your password.')).toBeTruthy();
  });
});
