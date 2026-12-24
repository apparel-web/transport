import React, { useState, useEffect, useMemo } from 'react';
import { UserSession, Language } from '../types';
import {
  X,
  Settings,
  Lock,
  Mail,
  Phone,
  CheckCircle2,
  KeyRound,
  Eye,
  EyeOff,
  UserCheck,
} from 'lucide-react';
import {
  checkStrongPassword,
  verifyCurrentPassword,
  verifyPasswordHash,
} from '../services/authService';
import { filterVisibleSheetDetails } from '../services/googleDriveService';
import { fetchUserCredentialFromFirestore } from '../services/firebaseDb';
import { PasswordChecklist } from './PasswordChecklist';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: UserSession;
  currentUserPassword?: string;
  onUpdateSession: (updated: Partial<UserSession>) => void;
  onResetPassword: (newPassword: string) => Promise<void> | void;
  lang: Language;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  session,
  currentUserPassword,
  onUpdateSession,
  onResetPassword,
  lang,
}) => {
  const isAr = lang === 'ar';
  const [email, setEmail] = useState(session.email || '');
  const [mobile, setMobile] = useState(session.mobile || '');
  const [showResetForm, setShowResetForm] = useState(false);

  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isUpdatingPwd, setIsUpdatingPwd] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setEmail(session.email || '');
      setMobile(session.mobile || '');
      setShowResetForm(false);
      setOldPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setShowOld(false);
      setShowNew(false);
      setShowConfirm(false);
      setErrorMsg('');
      setSuccessMsg('');
      setIsUpdatingPwd(false);
    }
  }, [isOpen, session.email, session.mobile]);

  const readOnlyDetails = useMemo(() => {
    const items: { label: string; value: string; mono?: boolean }[] = [
      { label: isAr ? 'رقم الموظف' : 'Employee Number', value: session.employeeId, mono: true },
      { label: isAr ? 'الاسم الكامل' : 'Full Name', value: session.fullName },
      ...(session.designation
        ? [{ label: isAr ? 'المسمى الوظيفي' : 'Designation', value: session.designation }]
        : []),
      {
        label: isAr ? 'صلاحيات المستخدم' : 'User Privileges',
        value: session.userTypeLabel || session.role,
      },
      ...(session.location
        ? [{ label: isAr ? 'الموقع' : 'Location', value: session.location }]
        : []),
      ...(session.store
        ? [{ label: isAr ? 'المتجر' : 'Store', value: session.store }]
        : []),
    ];

    const seenLabels = new Set(items.map((item) => item.label.toLowerCase()));
    const extraSheetFields = filterVisibleSheetDetails(session.sheetDetails);
    extraSheetFields.forEach(([key, val]) => {
      if (!seenLabels.has(key.toLowerCase())) {
        items.push({ label: key, value: val });
        seenLabels.add(key.toLowerCase());
      }
    });

    return items;
  }, [
    isAr,
    session.employeeId,
    session.fullName,
    session.designation,
    session.userTypeLabel,
    session.role,
    session.location,
    session.store,
    session.sheetDetails,
  ]);

  if (!isOpen) return null;

  const strength = checkStrongPassword(newPwd, session.employeeId);
  const passwordsMatch = newPwd.length > 0 && newPwd === confirmPwd;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSession({
      email: email.trim(),
      mobile: mobile.trim(),
    });
    setErrorMsg('');
    setSuccessMsg(
      isAr
        ? 'تم تحديث رقم الجوال والبريد الإلكتروني بنجاح!'
        : 'Email ID and Phone Number updated successfully!'
    );
    setTimeout(() => {
      setSuccessMsg('');
    }, 2500);
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPwd) {
      setErrorMsg('Please enter your old password first.');
      setSuccessMsg('');
      return;
    }
    if (!strength.isValid) {
      setErrorMsg('Please meet all strong password requirements.');
      setSuccessMsg('');
      return;
    }
    if (newPwd !== confirmPwd) {
      setErrorMsg('New password and Confirm password do not match.');
      setSuccessMsg('');
      return;
    }

    setIsUpdatingPwd(true);
    setErrorMsg('');
    try {
      let oldValid = false;
      try {
        const cred = await fetchUserCredentialFromFirestore(session.employeeId);
        if (cred && cred.passwordChanged && cred.passwordHash && cred.passwordSalt) {
          oldValid = await verifyPasswordHash(oldPwd, cred.passwordSalt, cred.passwordHash);
        } else {
          oldValid = verifyCurrentPassword(session.employeeId, oldPwd, currentUserPassword);
        }
      } catch {
        oldValid = verifyCurrentPassword(session.employeeId, oldPwd, currentUserPassword);
      }

      if (!oldValid) {
        setErrorMsg('Old password is incorrect.');
        setSuccessMsg('');
        return;
      }

      await onResetPassword(newPwd);
      setSuccessMsg('Password updated permanently in Firestore for your Employee Number!');
      setOldPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setShowResetForm(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to save new password to database. Please try again.'
      );
    } finally {
      setIsUpdatingPwd(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 w-full max-w-xl rounded-2xl p-6 shadow-2xl relative my-8 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 text-blue-700 rounded-xl">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {isAr ? 'الملف الشخصي والإعدادات' : 'Profile & Settings'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isAr
                  ? 'بيانات الموظف متزامنة من جوجل شيت (للقراءة فقط)'
                  : 'Employee details synced from Google Sheet (read-only)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center gap-2 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium">
            {errorMsg}
          </div>
        )}

        {/* Read-Only Profile Details Card (synced from Users Google Sheet, excluding Legal Employee) */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
              <UserCheck className="w-3.5 h-3.5 text-blue-700" />
              <span>{isAr ? 'تفاصيل الموظف' : 'Profile Details'}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-200/80 text-slate-600 rounded-full font-semibold text-[10px] uppercase">
              <Lock className="w-2.5 h-2.5" />
              <span>{isAr ? 'للقراءة فقط' : 'Read-Only'}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {readOnlyDetails.map((field) => (
              <div
                key={field.label}
                className="bg-white border border-slate-200/90 rounded-lg px-3 py-2"
              >
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {field.label}
                </span>
                <span
                  className={`block text-xs font-semibold text-slate-800 mt-0.5 break-words ${
                    field.mono ? 'font-mono text-blue-700' : ''
                  }`}
                >
                  {field.value}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {isAr ? 'أمان الحساب' : 'Account Security'}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowResetForm((prev) => !prev);
                setErrorMsg('');
                setSuccessMsg('');
                setOldPwd('');
                setNewPwd('');
                setConfirmPwd('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0c2340] hover:bg-blue-900 text-white rounded-lg text-xs font-semibold transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {showResetForm
                  ? isAr
                    ? 'إخفاء النموذج'
                    : 'Hide Reset Form'
                  : isAr
                    ? 'إعادة تعيين كلمة المرور'
                    : 'Reset Password'}
              </span>
            </button>
          </div>
        </div>

        {/* Inline Reset Password Section (requires Old Password + Strong New + Reconfirm) */}
        {showResetForm && (
          <form
            onSubmit={handleResetPasswordSubmit}
            className="p-4 bg-blue-50/50 border border-blue-200 rounded-xl space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0c2340] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-blue-700" />
              <span>Reset Password</span>
            </h3>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Old Password *
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  type={showOld ? 'text' : 'password'}
                  required
                  value={oldPwd}
                  onChange={(e) => {
                    setOldPwd(e.target.value);
                    setErrorMsg('');
                  }}
                  autoComplete="current-password"
                  className="w-full pl-9 pr-9 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                  placeholder="Enter your current password"
                />
                <button
                  type="button"
                  onClick={() => setShowOld((p) => !p)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                  aria-label="Toggle old password visibility"
                >
                  {showOld ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                New Strong Password *
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  value={newPwd}
                  onChange={(e) => {
                    setNewPwd(e.target.value);
                    setErrorMsg('');
                  }}
                  autoComplete="new-password"
                  className="w-full pl-9 pr-9 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                  placeholder="Create a strong new password"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((p) => !p)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                  aria-label="Toggle new password visibility"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <PasswordChecklist password={newPwd} employeeId={session.employeeId} />

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Confirm New Password *
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  value={confirmPwd}
                  onChange={(e) => {
                    setConfirmPwd(e.target.value);
                    setErrorMsg('');
                  }}
                  autoComplete="new-password"
                  className={`w-full pl-9 pr-9 py-2.5 bg-white border rounded-xl text-slate-800 text-sm focus:outline-none ${
                    confirmPwd.length > 0
                      ? passwordsMatch
                        ? 'border-emerald-400 focus:border-emerald-600'
                        : 'border-rose-400 focus:border-rose-600'
                      : 'border-slate-300 focus:border-blue-600'
                  }`}
                  placeholder="Re-enter your new password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((p) => !p)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                  aria-label="Toggle confirm password visibility"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmPwd.length > 0 && !passwordsMatch && (
                <p className="mt-1 text-[11px] text-rose-600 font-medium">Passwords do not match.</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowResetForm(false);
                  setOldPwd('');
                  setNewPwd('');
                  setConfirmPwd('');
                  setErrorMsg('');
                }}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-medium rounded-xl text-xs transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!oldPwd || !strength.isValid || !passwordsMatch || isUpdatingPwd}
                className="px-4 py-2 bg-[#1e40af] hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold rounded-xl text-xs shadow-sm transition-all"
              >
                {isUpdatingPwd ? 'Saving...' : 'Update Password'}
              </button>
            </div>
          </form>
        )}

        {/* Editable Contact Details Form (ONLY Email ID & Phone Number) */}
        <form onSubmit={handleSaveProfile} className="space-y-3.5 pt-2 border-t border-slate-100">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {isAr ? 'بيانات الاتصال القابلة للتعديل' : 'Editable Contact Details'}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isAr
                ? 'يمكنك تعديل البريد الإلكتروني ورقم الهاتف فقط.'
                : 'Only your Email ID and Phone Number can be edited.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                {isAr ? 'البريد الإلكتروني' : 'Email ID'}
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4 h-4" />
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                  placeholder="user@transport.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                {isAr ? 'رقم الهاتف' : 'Phone Number'}
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Phone className="w-4 h-4" />
                </span>
                <input
                  type="text"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                  placeholder="+968 9123 4567"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm transition-all"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 bg-[#1e40af] hover:bg-blue-800 text-white font-semibold rounded-xl text-sm shadow-md transition-all"
            >
              {isAr ? 'حفظ التغييرات' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
