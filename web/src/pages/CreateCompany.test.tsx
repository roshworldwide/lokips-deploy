import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Radix Select needs layout jsdom doesn't have; a native <select> keeps the
// same value/onValueChange contract.
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));
const signUp = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ signUp, isAuthenticated: false, updateProfile: vi.fn() }),
  establishSession: vi.fn(),
}));
vi.mock('@/lib/api/companies', () => ({ createCompany: vi.fn() }));
vi.mock('@/lib/api/users', () => ({ uploadFile: vi.fn() }));
vi.mock('@/lib/api/auth', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/auth')>();
  return {
    ...actual,
    checkUsernameAvailable: vi.fn(),
    requestEmailVerification: vi.fn(),
    confirmEmailVerification: vi.fn(),
  };
});

import { ApiError } from '@/lib/apiClient';
import { checkUsernameAvailable, confirmEmailVerification } from '@/lib/api/auth';
import CreateCompany from './CreateCompany';

beforeEach(() => {
  signUp.mockReset().mockResolvedValue({ pending: true, email: 'admin@acme.co', expiresAt: 0 });
  vi.mocked(checkUsernameAvailable).mockReset().mockResolvedValue({ available: true, reason: null });
  vi.mocked(confirmEmailVerification).mockReset();
});

const field = (placeholder: string) => screen.getByPlaceholderText(placeholder) as HTMLInputElement;
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));

async function toCodeStep() {
  render(<MemoryRouter><CreateCompany /></MemoryRouter>);
  fireEvent.change(field('Enter your company name'), { target: { value: 'Acme Corp' } });
  fireEvent.change(screen.getByLabelText('Company User ID'), { target: { value: 'acme' } });
  const [industry, size] = screen.getAllByRole('combobox');
  fireEvent.change(industry, { target: { value: 'Technology' } });
  fireEvent.change(size, { target: { value: '1-10 employees' } });
  expect(await screen.findByText('✓ @acme is available')).toBeInTheDocument();
  next();
  fireEvent.change(field('contact@company.com'), { target: { value: 'hello@acme.co' } });
  fireEvent.change(field('Mumbai'), { target: { value: 'Pune' } });
  next();
  fireEvent.change(screen.getByPlaceholderText(/Tell us about your company/), { target: { value: 'We make things.' } });
  next();
  fireEvent.change(field('admin@yourcompany.com'), { target: { value: 'admin@acme.co' } });
  fireEvent.change(field('Enter password'), { target: { value: 'Sup3rsecret!' } });
  fireEvent.change(field('Confirm password'), { target: { value: 'Sup3rsecret!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue to Verification' }));
  expect(await screen.findByRole('heading', { name: 'Verify Your Email' })).toBeInTheDocument();
}

describe('company sign-up wizard (A1, A2, P-l)', () => {
  it('checks the Company User ID with the exact endpoint and blocks a taken one', async () => {
    vi.mocked(checkUsernameAvailable).mockResolvedValue({ available: false, reason: 'taken' });
    render(<MemoryRouter><CreateCompany /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Company User ID'), { target: { value: 'acme' } });
    expect(await screen.findByText('✗ @acme is already taken. Try another.')).toBeInTheDocument();
    expect(checkUsernameAvailable).toHaveBeenCalledWith('acme');
  });

  it('says when the ID couldn’t be checked — never "available"', async () => {
    vi.mocked(checkUsernameAvailable).mockRejectedValue(new ApiError(0, 'NetworkError', 'offline'));
    render(<MemoryRouter><CreateCompany /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Company User ID'), { target: { value: 'acme' } });
    expect(await screen.findByText(/Couldn't check if @acme is available/)).toBeInTheDocument();
    expect(screen.queryByText(/is available$/)).toBeNull();
  });

  it('a confirm-time 409 on the username goes back to step 1 with the server’s words, everything else kept', async () => {
    await toCodeStep();
    vi.mocked(confirmEmailVerification).mockRejectedValue(
      new ApiError(409, 'Conflict', 'username @acme was just taken — go back and choose another'),
    );
    fireEvent.change(field('Enter 6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify & Create Account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('username @acme was just taken — go back and choose another');
    expect(screen.getByRole('heading', { name: 'Basic Information' })).toBeInTheDocument();
    expect((screen.getByLabelText('Company User ID') as HTMLInputElement).value).toBe('acme');
    // The field is brought into view and focused (the press came from the bottom of step 5).
    expect(document.activeElement).toBe(screen.getByLabelText('Company User ID'));
    expect(field('Enter your company name').value).toBe('Acme Corp');
    // Choosing another ID and going forward keeps every later field too.
    fireEvent.change(screen.getByLabelText('Company User ID'), { target: { value: 'acmeworks' } });
    expect(await screen.findByText('✓ @acmeworks is available')).toBeInTheDocument();
    next();
    expect(field('Mumbai').value).toBe('Pune');
  });

  it('browser back on the code step goes back ONE step with the fields kept', async () => {
    await toCodeStep();
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Account Credentials' })).toBeInTheDocument());
    expect(field('admin@yourcompany.com').value).toBe('admin@acme.co');
    expect(field('Enter password').value).toBe('Sup3rsecret!');
    // …and again, one more step.
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'About Your Company' })).toBeInTheDocument());
  });

  it('the page’s Back on the code step goes back ONE step too — it never leaves sign-up', async () => {
    await toCodeStep();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Account Credentials' })).toBeInTheDocument();
    expect(field('admin@yourcompany.com').value).toBe('admin@acme.co');
    expect(field('Confirm password').value).toBe('Sup3rsecret!');
    // The step arrow does the same.
    fireEvent.click(screen.getByRole('button', { name: 'Previous step' }));
    expect(await screen.findByRole('heading', { name: 'About Your Company' })).toBeInTheDocument();
  });

  it('a signup-time username refusal also lands on the ID field', async () => {
    render(<MemoryRouter><CreateCompany /></MemoryRouter>);
    signUp.mockRejectedValueOnce(new ApiError(409, 'Conflict', 'username already taken'));
    fireEvent.change(field('Enter your company name'), { target: { value: 'Acme Corp' } });
    fireEvent.change(screen.getByLabelText('Company User ID'), { target: { value: 'acme' } });
    const [industry, size] = screen.getAllByRole('combobox');
    fireEvent.change(industry, { target: { value: 'Technology' } });
    fireEvent.change(size, { target: { value: '1-10 employees' } });
    await screen.findByText('✓ @acme is available');
    next();
    fireEvent.change(field('contact@company.com'), { target: { value: 'hello@acme.co' } });
    fireEvent.change(field('Mumbai'), { target: { value: 'Pune' } });
    next();
    fireEvent.change(screen.getByPlaceholderText(/Tell us about your company/), { target: { value: 'We make things.' } });
    next();
    fireEvent.change(field('admin@yourcompany.com'), { target: { value: 'admin@acme.co' } });
    fireEvent.change(field('Enter password'), { target: { value: 'Sup3rsecret!' } });
    fireEvent.change(field('Confirm password'), { target: { value: 'Sup3rsecret!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Verification' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('username already taken');
    expect(screen.getByRole('heading', { name: 'Basic Information' })).toBeInTheDocument();
  });
});
