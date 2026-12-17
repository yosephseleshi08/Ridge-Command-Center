import React, { useState } from 'react';
import {
  X,
  Sun,
  Moon,
  Download,
  Lock,
  KeyRound,
  LogOut,
  Check,
  ShieldAlert,
} from 'lucide-react';
import type {
  AuthStatus,
  DiaryKeyMetadata,
  ThemeMode,
  VaultData,
} from '../types/vault';
import {
  changeVaultPassword,
  exportVaultJsonBackup,
  saveVaultCollection,
} from '../services/vaultApi';
import { changeDiaryPassphrase } from '../services/diaryCrypto';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  authStatus: AuthStatus;
  vaultData: VaultData;
  diaryUnlocked: boolean;
  onLockDiary: () => void;
  onUpdateDiaryKeyMeta: (meta: DiaryKeyMetadata, dek: CryptoKey) => void;
  onLogout: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  theme,
  onToggleTheme,
  authStatus,
  vaultData,
  diaryUnlocked,
  onLockDiary,
  onUpdateDiaryKeyMeta,
  onLogout,
}) => {
  const [currentVaultPass, setCurrentVaultPass] = useState('');
  const [newVaultPass, setNewVaultPass] = useState('');
  const [vaultPassMsg, setVaultPassMsg] = useState<string | null>(null);
  const [vaultPassErr, setVaultPassErr] = useState<string | null>(null);
  const [savingVaultPass, setSavingVaultPass] = useState(false);

  const [currentDiaryPass, setCurrentDiaryPass] = useState('');
  const [newDiaryPass, setNewDiaryPass] = useState('');
  const [diaryPassMsg, setDiaryPassMsg] = useState<string | null>(null);
  const [diaryPassErr, setDiaryPassErr] = useState<string | null>(null);
  const [savingDiaryPass, setSavingDiaryPass] = useState(false);

  if (!open) return null;

  const handleVaultPasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultPassMsg(null);
    setVaultPassErr(null);

    if (newVaultPass.length < 6) {
      setVaultPassErr('New vault password must be at least 6 characters.');
      return;
    }

    setSavingVaultPass(true);
    try {
      await changeVaultPassword(currentVaultPass, newVaultPass);
      setCurrentVaultPass('');
      setNewVaultPass('');
      setVaultPassMsg('Vault password updated.');
    } catch (err) {
      setVaultPassErr(
        err instanceof Error ? err.message : 'Could not update vault password.'
      );
    } finally {
      setSavingVaultPass(false);
    }
  };

  const handleDiaryPassphraseUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setDiaryPassMsg(null);
    setDiaryPassErr(null);

    if (!vaultData.diaryKeyMeta) {
      setDiaryPassErr(
        'Set up encryption inside Secret File Vault first.'
      );
      return;
    }
    if (newDiaryPass.length < 6) {
      setDiaryPassErr('New file vault passphrase must be at least 6 characters.');
      return;
    }

    setSavingDiaryPass(true);
    try {
      const { updatedMeta, dek } = await changeDiaryPassphrase(
        currentDiaryPass,
        newDiaryPass,
        vaultData.diaryKeyMeta
      );
      await saveVaultCollection('diaryKeyMeta', updatedMeta);
      onUpdateDiaryKeyMeta(updatedMeta, dek);
      setCurrentDiaryPass('');
      setNewDiaryPass('');
      setDiaryPassMsg('File Vault passphrase updated.');
    } catch (err) {
      setDiaryPassErr(
        err instanceof Error
          ? err.message
          : 'Could not update File Vault passphrase.'
      );
    } finally {
      setSavingDiaryPass(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Vault Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Appearance */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Appearance
            </h3>
            <div className="flex items-center justify-between p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12]">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Color Theme
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Switch between light and dark surfaces
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5" />
                    <span>Light Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" />
                    <span>Dark Mode</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Secret File Vault Encryption */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                File Vault Encryption (AES-256-GCM)
              </h3>
              {vaultData.diaryKeyMeta && (
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {diaryUnlocked ? 'Unlocked in memory' : 'Locked'}
                </span>
              )}
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12] space-y-3">
              <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-slate-500 dark:text-slate-400" />
                <p>
                  Secret File Vault documents and attached evidence images are
                  encrypted in your browser with AES-256-GCM before saving. Keys
                  are never stored in plaintext. If you forget your passphrase
                  and lose your Recovery Key, encrypted files cannot be
                  recovered.
                </p>
              </div>

              {diaryUnlocked && (
                <button
                  type="button"
                  onClick={onLockDiary}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock File Now</span>
                </button>
              )}

              {vaultData.diaryKeyMeta && (
                <form
                  onSubmit={handleDiaryPassphraseUpdate}
                  className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
                >
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Change File Vault Passphrase</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      value={currentDiaryPass}
                      onChange={(e) => setCurrentDiaryPass(e.target.value)}
                      placeholder="Current passphrase"
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                    <input
                      type="password"
                      value={newDiaryPass}
                      onChange={(e) => setNewDiaryPass(e.target.value)}
                      placeholder="New passphrase (6+ chars)"
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                  </div>
                  {diaryPassErr && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {diaryPassErr}
                    </p>
                  )}
                  {diaryPassMsg && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>{diaryPassMsg}</span>
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={savingDiaryPass}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 transition-colors"
                  >
                    {savingDiaryPass
                      ? 'Updating...'
                      : 'Update File Vault Passphrase'}
                  </button>
                </form>
              )}
            </div>
          </section>

          {/* Vault Password */}
          <section className="space-y-3">
            <h3 className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Vault Access Password
            </h3>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12] space-y-3">
              {authStatus.envPasscodeActive ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Vault access password is managed by the{' '}
                  <code className="font-mono">VAULT_PASSCODE</code> server
                  environment variable.
                </p>
              ) : (
                <form onSubmit={handleVaultPasswordUpdate} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      value={currentVaultPass}
                      onChange={(e) => setCurrentVaultPass(e.target.value)}
                      placeholder="Current password"
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                    <input
                      type="password"
                      value={newVaultPass}
                      onChange={(e) => setNewVaultPass(e.target.value)}
                      placeholder="New password (6+ chars)"
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                  </div>
                  {vaultPassErr && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {vaultPassErr}
                    </p>
                  )}
                  {vaultPassMsg && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>{vaultPassMsg}</span>
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={savingVaultPass}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 transition-colors"
                  >
                    {savingVaultPass ? 'Saving...' : 'Change Vault Password'}
                  </button>
                </form>
              )}
            </div>
          </section>

          {/* Data Backup & Sign Out */}
          <section className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
            {authStatus.storageMode === 'browser' && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Static hosting detected — data is saved locally in this
                browser&apos;s IndexedDB. Export a JSON backup periodically if
                you switch browsers or devices.
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => exportVaultJsonBackup(vaultData)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON Backup</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock & Sign Out</span>
            </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
