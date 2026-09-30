import React, { useState } from 'react';
import { ForgotPasswordFlow } from './ForgotPassword';
import { Eye, EyeOff } from 'lucide-react';

interface ChangePasswordModalProps {
  onClose: () => void;
}

export function ChangePasswordModal({ onClose }: ChangePasswordModalProps) {
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [error, setError] = useState('');
  const [showForgot, setShowForgot] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');

  if (showForgot) {
    return (
      <div
        style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 9999
        }}
        onClick={() => setShowForgot(false)}
      >
        <div
          style={{
            background: '#FFFFFF', borderRadius: 16, padding: 24,
            width: '90%', maxWidth: 400
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <ForgotPasswordFlow
            onBack={() => setShowForgot(false)}
            onSuccess={() => {
              setShowForgot(false);
              onClose();
            }}
          />
        </div>
      </div>
    );
  }

  function handleChange() {
    if (currentPass !== currentUser.password) {
      setError('Current password is incorrect');
      return;
    }
    if (newPass.length < 6) {
      setError('New password must be at least 6 characters');
      return;
    }
    if (newPass !== confirmPass) {
      setError('New passwords do not match');
      return;
    }
    
    // Update password
    currentUser.password = newPass;
    localStorage.setItem('lokips_current_user', JSON.stringify(currentUser));
    
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const idx = allUsers.findIndex((u: any) => u.id === currentUser.id);
    if (idx >= 0) {
      allUsers[idx].password = newPass;
      localStorage.setItem('lokips_all_users', JSON.stringify(allUsers));
    }
    
    // Show success popup instead of browser alert
    setShowSuccess(true);
    setTimeout(() => {
      setShowSuccess(false);
      onClose();
    }, 2000);
  }

  // Show success popup
  if (showSuccess) {
    return (
      <div
        style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 9999, padding: 16
        }}
      >
        <div
          style={{
            background: '#FFFFFF', borderRadius: 16, padding: 32,
            textAlign: 'center', maxWidth: 400, width: '100%'
          }}
        >
          <div style={{ fontSize: 64, marginBottom: 16 }}>✅</div>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0F1419', marginBottom: 8 }}>
            Password Changed!
          </h2>
          <p style={{ fontSize: 14, color: '#536471' }}>
            Your password has been updated successfully.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', zIndex: 9999, padding: 16
      }}
      onClick={(e) => {
        // Only close if clicking the backdrop, not the modal content
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        style={{
          background: '#FFFFFF', borderRadius: 16, padding: 24,
          width: '100%', maxWidth: 400
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', marginBottom: 20
        }}>
          <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Change Password</h3>
          <button
            onClick={onClose}
            style={{
              background: 'none', border: 'none', fontSize: 18,
              cursor: 'pointer', color: '#536471'
            }}
          >
            ✕
          </button>
        </div>
        
        {/* Current Password */}
        <div style={{ position: 'relative', marginBottom: 12 }}>
          <input
            type={showCurrentPass ? "text" : "password"}
            placeholder="Current password"
            value={currentPass}
            onChange={(e) => { setCurrentPass(e.target.value); setError(''); }}
            style={{
              width: '100%', padding: '12px 40px 12px 14px', borderRadius: 8,
              border: '1px solid #CFD9DE', fontSize: 14, outline: 'none'
            }}
          />
          <button
            type="button"
            onClick={() => setShowCurrentPass(!showCurrentPass)}
            style={{
              position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
              background: 'none', border: 'none', cursor: 'pointer',
              color: '#536471', display: 'flex', alignItems: 'center'
            }}
          >
            {showCurrentPass ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        {/* New Password */}
        <div style={{ position: 'relative', marginBottom: 12 }}>
          <input
            type={showNewPass ? "text" : "password"}
            placeholder="New password"
            value={newPass}
            onChange={(e) => { setNewPass(e.target.value); setError(''); }}
            style={{
              width: '100%', padding: '12px 40px 12px 14px', borderRadius: 8,
              border: '1px solid #CFD9DE', fontSize: 14, outline: 'none'
            }}
          />
          <button
            type="button"
            onClick={() => setShowNewPass(!showNewPass)}
            style={{
              position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
              background: 'none', border: 'none', cursor: 'pointer',
              color: '#536471', display: 'flex', alignItems: 'center'
            }}
          >
            {showNewPass ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        {/* Confirm Password */}
        <div style={{ position: 'relative', marginBottom: 8 }}>
          <input
            type={showConfirmPass ? "text" : "password"}
            placeholder="Confirm new password"
            value={confirmPass}
            onChange={(e) => { setConfirmPass(e.target.value); setError(''); }}
            style={{
              width: '100%', padding: '12px 40px 12px 14px', borderRadius: 8,
              border: '1px solid #CFD9DE', fontSize: 14, outline: 'none'
            }}
          />
          <button
            type="button"
            onClick={() => setShowConfirmPass(!showConfirmPass)}
            style={{
              position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
              background: 'none', border: 'none', cursor: 'pointer',
              color: '#536471', display: 'flex', alignItems: 'center'
            }}
          >
            {showConfirmPass ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        
        {error && <p style={{ fontSize: 13, color: '#F4212E', marginBottom: 8 }}>{error}</p>}
        
        <button
          onClick={handleChange}
          style={{
            width: '100%', padding: '12px', borderRadius: 9999, background: '#0F1419',
            color: '#FFFFFF', fontSize: 15, fontWeight: 700, border: 'none',
            cursor: 'pointer', marginTop: 8,
          }}
        >
          Change Password
        </button>
        
        <button
          onClick={() => setShowForgot(true)}
          style={{
            width: '100%', background: 'none', border: 'none', color: '#1D9BF0',
            fontSize: 14, cursor: 'pointer', marginTop: 12, padding: 8,
          }}
        >
          Forgot password?
        </button>
      </div>
    </div>
  );
}
