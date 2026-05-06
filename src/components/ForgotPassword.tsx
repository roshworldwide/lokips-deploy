import React, { useState, useRef } from 'react';

interface ForgotPasswordProps {
  onBack: () => void;
  onSuccess: () => void;
}

export function ForgotPasswordFlow({ onBack, onSuccess }: ForgotPasswordProps) {
  const [step, setStep] = useState<'find' | 'code' | 'newpass' | 'done'>('find');
  const [identifier, setIdentifier] = useState(''); // email or phone
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [foundUser, setFoundUser] = useState<any>(null);
  const inputRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null)
  ];

  // Step 1: Find account
  function findAccount() {
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const user = allUsers.find((u: any) => u.email === identifier || u.phone === identifier);
    
    if (!user) {
      setError('No account found with this email or phone number');
      return;
    }
    
    setFoundUser(user);
    setStep('code');
    // MOCK: Code "sent" to both email and phone
    console.log('Password reset code sent to:', user.email, user.phone);
  }

  // Step 2: Verify code
  function verifyResetCode() {
    const fullCode = code.join('');
    if (fullCode === '123123') { // MOCK
      setStep('newpass');
      setError('');
    } else {
      setError('Invalid code. (Hint: use 123123)');
    }
  }

  // Step 3: Set new password
  function resetPassword() {
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    
    // Update password
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const idx = allUsers.findIndex((u: any) => u.id === foundUser.id);
    if (idx >= 0) {
      allUsers[idx].password = newPassword;
      localStorage.setItem('lokips_all_users', JSON.stringify(allUsers));
    }
    
    setStep('done');
    setTimeout(() => onSuccess(), 2000);
  }

  function handleCodeChange(index: number, value: string) {
    if (!/^\d*$/.test(value)) return;
    const newCode = [...code];
    newCode[index] = value.slice(-1);
    setCode(newCode);
    setError('');
    if (value && index < 5) {
      inputRefs[index + 1].current?.focus();
    }
    if (value && index === 5) {
      const full = [...code];
      full[index] = value;
      if (full.join('').length === 6) {
        setTimeout(() => verifyResetCode(), 100);
      }
    }
  }

  return (
    <div style={{ padding: '20px 0', textAlign: 'center' }}>
      {step === 'find' && (
        <>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔑</div>
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Find your account</h2>
          <p style={{ fontSize: 14, color: '#536471', marginBottom: 20 }}>
            Enter your email or phone number
          </p>
          
          <input
            type="text"
            placeholder="Email or phone number"
            value={identifier}
            onChange={(e) => { setIdentifier(e.target.value); setError(''); }}
            style={{
              width: '100%', padding: '12px 16px', borderRadius: 10,
              border: '1px solid #CFD9DE', fontSize: 15, outline: 'none', marginBottom: 8
            }}
          />
          
          {error && <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 8 }}>{error}</p>}
          
          <button
            onClick={findAccount}
            disabled={!identifier.trim()}
            style={{
              width: '100%', padding: '12px', borderRadius: 9999,
              background: identifier.trim() ? '#0F1419' : '#CFD9DE',
              color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none',
              cursor: identifier.trim() ? 'pointer' : 'not-allowed', marginTop: 8,
            }}
          >
            Find Account
          </button>
          
          <button onClick={onBack} style={{
            background: 'none', border: 'none', color: '#536471',
            fontSize: 14, cursor: 'pointer', marginTop: 12
          }}>
            ← Back to login
          </button>
        </>
      )}
      
      {step === 'code' && (
        <>
          <div style={{ fontSize: 48, marginBottom: 16 }}>📬</div>
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Enter reset code</h2>
          <p style={{ fontSize: 14, color: '#536471', marginBottom: 20 }}>
            We sent a code to your email and phone number
          </p>
          
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 16 }}>
            {code.map((digit, i) => (
              <input
                key={i}
                ref={inputRefs[i]}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                onChange={(e) => handleCodeChange(i, e.target.value)}
                style={{
                  width: 48, height: 56, textAlign: 'center', fontSize: 22,
                  fontWeight: 700, border: '2px solid #CFD9DE', borderRadius: 10, outline: 'none'
                }}
              />
            ))}
          </div>
          
          {error && <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 8 }}>{error}</p>}
          
          <button onClick={verifyResetCode} style={{
            width: '100%', padding: '12px', borderRadius: 9999, background: '#1D9BF0',
            color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer',
          }}>
            Verify Code
          </button>
        </>
      )}
      
      {step === 'newpass' && (
        <>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔒</div>
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Create new password</h2>
          <p style={{ fontSize: 14, color: '#536471', marginBottom: 20 }}>Must be at least 6 characters</p>
          
          <input
            type="password"
            placeholder="New password"
            value={newPassword}
            onChange={(e) => { setNewPassword(e.target.value); setError(''); }}
            style={{
              width: '100%', padding: '12px 16px', borderRadius: 10,
              border: '1px solid #CFD9DE', fontSize: 15, outline: 'none', marginBottom: 12
            }}
          />
          <input
            type="password"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => { setConfirmPassword(e.target.value); setError(''); }}
            style={{
              width: '100%', padding: '12px 16px', borderRadius: 10,
              border: '1px solid #CFD9DE', fontSize: 15, outline: 'none', marginBottom: 8
            }}
          />
          
          {error && <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 8 }}>{error}</p>}
          
          <button onClick={resetPassword} style={{
            width: '100%', padding: '12px', borderRadius: 9999, background: '#1D9BF0',
            color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer', marginTop: 8,
          }}>
            Reset Password
          </button>
        </>
      )}
      
      {step === 'done' && (
        <>
          <div style={{ fontSize: 64, marginBottom: 16 }}>✅</div>
          <h2 style={{ fontSize: 22, fontWeight: 800 }}>Password Reset!</h2>
          <p style={{ fontSize: 14, color: '#536471' }}>Redirecting to login...</p>
        </>
      )}
    </div>
  );
}
