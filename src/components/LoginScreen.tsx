import React, { useState } from 'react';
import { PortalUser, Language } from '../types';
import { translations } from '../i18n/translations';
import { Lock, User, ShieldCheck, Eye, EyeOff, AlertCircle, Loader2 } from 'lucide-react';
import {
  normalizeEmpNumber,
  verifyUserPassword,
  verifyPasswordHash,
  getDefaultPassword,
  savePermanentPassword,
} from '../services/authService';
import { fetchUserCredentialFromFirestore } from '../services/firebaseDb';

interface LoginScreenProps {
  users: PortalUser[];
  onLogin: (user: PortalUser, mustResetPassword: boolean) => void;
  lang: Language;
  onToggleLang: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  users,
  onLogin,
  lang,
  onToggleLang,
}) => {
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const t = translations[lang];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const inputId = employeeNumber.trim();
    if (!inputId) {
      setErrorMsg('Please enter your Employee Number.');
      return;
    }

    const normalizedInput = normalizeEmpNumber(inputId);
    const matched =
      users.find((u) => normalizeEmpNumber(u.employeeId) === normalizedInput) ||
      users.find((u) => u.username.trim().toLowerCase() === inputId.toLowerCase());

    if (!matched) {
      setErrorMsg('Employee Number not found in the Users list.');
      return;
    }

    if (!matched.isActive) {
      setErrorMsg('This employee account is inactive. Contact Admin.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const cloudCred = await fetchUserCredentialFromFirestore(matched.employeeId);

      if (cloudCred && cloudCred.passwordChanged && cloudCred.passwordHash && cloudCred.passwordSalt) {
        const isMatch = await verifyPasswordHash(
          password,
          cloudCred.passwordSalt,
          cloudCred.passwordHash
        );
        if (!isMatch) {
          setErrorMsg('Incorrect password. Please try again.');
          return;
        }

        // Sync permanent password & saved contacts to local session state
        savePermanentPassword(matched.employeeId, password);
        const syncedUser: PortalUser = {
          ...matched,
          password,
          passwordChanged: true,
          passwordUpdatedAt: cloudCred.updatedAt,
          ...(cloudCred.email !== undefined ? { email: cloudCred.email } : {}),
          ...(cloudCred.mobile !== undefined ? { mobile: cloudCred.mobile } : {}),
        };
        onLogin(syncedUser, false);
        return;
      }

      // First-time user (no Firestore credential yet): require default `<Employee Number>123` -> forced reset
      const expectedDefault = getDefaultPassword(matched.employeeId);
      const expectedNormalized = `${normalizeEmpNumber(matched.employeeId)}123`;
      if (
        password === expectedDefault ||
        password.trim().toLowerCase() === expectedNormalized.toLowerCase()
      ) {
        onLogin(matched, true);
        return;
      }

      setErrorMsg(`Invalid password. First-time users must enter ${expectedDefault}.`);
    } catch {
      // Offline / network fallback
      const result = verifyUserPassword(matched, password);
      if (!result.ok) {
        setErrorMsg(result.error || 'Incorrect password.');
        return;
      }
      onLogin(matched, result.mustReset);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center p-4 relative overflow-hidden text-slate-800">
      <div className="absolute top-6 right-6">
        <button
          onClick={onToggleLang}
          className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium transition-all shadow-sm"
        >
          {t.languageSwitch}
        </button>
      </div>

      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-xl relative z-10">
        <div className="text-center mb-7">
          <div className="inline-flex p-3 bg-blue-50 border border-blue-100 rounded-2xl text-blue-700 mb-4">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mb-2">{t.portalTitle}</h1>
          <p className="text-sm text-slate-500">{t.loginSubtitle}</p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {t.username}
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <User className="w-4 h-4" />
              </span>
              <input
                type="text"
                required
                value={employeeNumber}
                onChange={(e) => {
                  setEmployeeNumber(e.target.value);
                  setErrorMsg('');
                }}
                autoComplete="username"
                className="w-full pl-10 pr-4 py-3 bg-white border border-slate-300 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-600 text-sm font-mono"
                placeholder="e.g. 118485"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {t.password}
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrorMsg('');
                }}
                autoComplete="current-password"
                className="w-full pl-10 pr-10 py-3 bg-white border border-slate-300 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-600 text-sm"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 bg-[#1e40af] hover:bg-blue-800 disabled:opacity-70 disabled:cursor-not-allowed text-white font-semibold rounded-xl shadow-md transition-all text-sm mt-2 flex items-center justify-center gap-2"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isSubmitting ? 'Checking...' : t.signIn}</span>
          </button>
        </form>

        <div className="mt-6 text-center bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
          <p className="text-[11px] text-slate-600 leading-relaxed">{t.demoCredentialsNote}</p>
        </div>
      </div>
    </div>
  );
};
