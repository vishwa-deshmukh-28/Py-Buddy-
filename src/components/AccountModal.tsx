import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import type { SavedSnippet } from '../lib/profileSync';

interface AccountModalProps {
  open: boolean;
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  syncStatus: 'local' | 'loading' | 'synced' | 'error';
  syncError: string | null;
  practicedCount: number;
  resolvedCount: number;
  savedSnippets: SavedSnippet[];
  currentCode: string;
  currentFilename: string;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSaveSnippet: (title: string) => Promise<void>;
  onLoadSnippet: (snippet: SavedSnippet) => void;
  onDeleteSnippet: (snippetId: string) => Promise<void>;
}

function getInitials(user: User): string {
  const source = (user.displayName || user.email || 'PY').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AccountModal({
  open,
  user,
  authReady,
  authBusy,
  authError,
  syncStatus,
  syncError,
  practicedCount,
  resolvedCount,
  savedSnippets,
  currentCode,
  currentFilename,
  onClose,
  onSignIn,
  onSignOut,
  onSaveSnippet,
  onLoadSnippet,
  onDeleteSnippet,
}: AccountModalProps) {
  const [snippetTitle, setSnippetTitle] = useState(
    currentFilename.replace(/\.py$/i, '') || 'my_script'
  );
  const [savingSnippet, setSavingSnippet] = useState(false);
  const [snippetFeedback, setSnippetFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSnippetTitle(currentFilename.replace(/\.py$/i, '') || 'my_script');
      setSnippetFeedback(null);
    }
  }, [open, currentFilename]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentCode.trim()) {
      setSnippetFeedback('Write or paste Python code in the editor first.');
      return;
    }
    setSavingSnippet(true);
    setSnippetFeedback(null);
    try {
      await onSaveSnippet(snippetTitle);
      setSnippetFeedback('Saved to your profile.');
    } catch {
      setSnippetFeedback('Could not save snippet right now.');
    } finally {
      setSavingSnippet(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-modal-title"
        >
          {/* Matte solid backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#07101B]/70"
          />

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg max-h-[88vh] flex flex-col rounded-[4px] border border-[#284766] bg-[#FFFFFF] dark:bg-[#101F30] text-[#0D2137] dark:text-[#E4EDF4] overflow-hidden"
          >
            {/* Header Bar */}
            <div className="px-5 py-3.5 bg-[#0D2137] dark:bg-[#07101B] text-white border-b border-[#284766] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="material-symbols-outlined text-[20px] text-[#7BD4E0]"
                  aria-hidden="true"
                >
                  account_circle
                </span>
                <h2
                  id="account-modal-title"
                  className="font-headline text-[19px] leading-[24px] font-semibold truncate"
                >
                  {user ? 'Your PyBuddy Profile' : 'Sign in to PyBuddy'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close profile dialog"
                className="w-8 h-8 rounded-[3px] border border-[#284766] bg-[#122B46] text-[#CBE4EF] hover:bg-[#1C3D8C] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {/* Content */}
            <div className="p-5 overflow-y-auto flex flex-col gap-5">
              {!authReady ? (
                <p className="font-body text-[14px] text-[#4A6880] dark:text-[#93AFC6]">
                  Checking your account session…
                </p>
              ) : !user ? (
                <div className="flex flex-col gap-4">
                  <p className="font-body text-[14px] leading-[21px] text-[#355169] dark:text-[#93AFC6]">
                    Sign in with Google to save your practiced snippets, resolved errors, mistake history, and theme preference to your profile instead of just this device.
                  </p>

                  <div className="grid grid-cols-2 border border-[#B8CBD9] dark:border-[#233B54] rounded-[3px] divide-x divide-[#B8CBD9] dark:divide-[#233B54] bg-[#F4F8FB] dark:bg-[#0C1826]">
                    <div className="p-3 flex flex-col gap-0.5">
                      <span className="text-[11px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
                        Current device practiced
                      </span>
                      <span className="font-mono text-[20px] font-semibold text-[#1C3D8C] dark:text-[#7DA2F5] tabular-nums">
                        {practicedCount}
                      </span>
                    </div>
                    <div className="p-3 flex flex-col gap-0.5">
                      <span className="text-[11px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
                        Current device resolved
                      </span>
                      <span className="font-mono text-[20px] font-semibold text-[#1E7250] dark:text-[#5AD29E] tabular-nums">
                        {resolvedCount}
                      </span>
                    </div>
                  </div>

                  {authError && (
                    <div className="rounded-[3px] border border-[#D49AA5] dark:border-[#6B2D39] bg-[#F7E5E8] dark:bg-[#3A1922] px-3 py-2 text-[13px] text-[#7D1D2D] dark:text-[#F7C3CA]">
                      {authError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void onSignIn()}
                    className="w-full py-2.5 px-4 rounded-[4px] bg-[#1C3D8C] hover:bg-[#125E5B] disabled:opacity-60 text-white font-label text-[14px] font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      login
                    </span>
                    {authBusy ? 'Opening Google Sign-In…' : 'Continue with Google'}
                  </button>

                  <p className="font-body text-[12px] leading-[17px] text-[#4A6880] dark:text-[#93AFC6]">
                    When you sign in for the first time, your progress from this device is imported automatically into your profile.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-5">
                  {/* Identity card */}
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-[3px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#F4F8FB] dark:bg-[#0C1826]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-[3px] bg-[#0E6F88] text-white font-mono text-[14px] font-semibold flex items-center justify-center shrink-0">
                        {getInitials(user)}
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="font-title text-[15px] font-semibold text-[#0D2137] dark:text-[#E4EDF4] truncate">
                          {user.displayName || 'Python Learner'}
                        </span>
                        <span className="font-body text-[12px] text-[#4A6880] dark:text-[#93AFC6] truncate">
                          {user.email}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void onSignOut()}
                      className="px-3 py-1.5 rounded-[3px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] text-[12px] font-medium text-[#0D2137] dark:text-[#E4EDF4] hover:border-[#9E2A3B] hover:text-[#9E2A3B] dark:hover:text-[#F29EA9] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                    >
                      Sign Out
                    </button>
                  </div>

                  {/* Sync summary */}
                  <div className="grid grid-cols-3 border border-[#B8CBD9] dark:border-[#233B54] rounded-[3px] divide-x divide-[#B8CBD9] dark:divide-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30]">
                    <div className="p-3 flex flex-col gap-0.5">
                      <span className="text-[11px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
                        Practiced
                      </span>
                      <span className="font-mono text-[18px] font-semibold text-[#1C3D8C] dark:text-[#7DA2F5] tabular-nums">
                        {practicedCount}
                      </span>
                    </div>
                    <div className="p-3 flex flex-col gap-0.5">
                      <span className="text-[11px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
                        Resolved
                      </span>
                      <span className="font-mono text-[18px] font-semibold text-[#1E7250] dark:text-[#5AD29E] tabular-nums">
                        {resolvedCount}
                      </span>
                    </div>
                    <div className="p-3 flex flex-col gap-0.5">
                      <span className="text-[11px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
                        Profile
                      </span>
                      <span
                        className={`font-label text-[13px] font-semibold ${
                          syncStatus === 'synced'
                            ? 'text-[#1E7250] dark:text-[#5AD29E]'
                            : syncStatus === 'error'
                            ? 'text-[#9E2A3B] dark:text-[#F29EA9]'
                            : 'text-[#0E6F88] dark:text-[#58C4DC]'
                        }`}
                      >
                        {syncStatus === 'synced'
                          ? 'Synced'
                          : syncStatus === 'loading'
                          ? 'Syncing…'
                          : syncStatus === 'error'
                          ? 'Sync issue'
                          : 'Local'}
                      </span>
                    </div>
                  </div>

                  {(syncError || authError) && (
                    <div className="rounded-[3px] border border-[#D49AA5] dark:border-[#6B2D39] bg-[#F7E5E8] dark:bg-[#3A1922] px-3 py-2 text-[12px] text-[#7D1D2D] dark:text-[#F7C3CA] break-words">
                      {syncError || authError}
                    </div>
                  )}

                  {/* Save Current Snippet */}
                  <form
                    onSubmit={handleSave}
                    className="flex flex-col gap-2 pt-3 border-t border-[#E1EBF2] dark:border-[#1B3148]"
                  >
                    <label
                      htmlFor="snippet-title-input"
                      className="font-title text-[13px] font-semibold text-[#0D2137] dark:text-[#E4EDF4]"
                    >
                      Save current code to your profile
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="snippet-title-input"
                        type="text"
                        maxLength={80}
                        value={snippetTitle}
                        onChange={(e) => setSnippetTitle(e.target.value)}
                        placeholder="Snippet name"
                        className="flex-1 min-w-0 px-3 py-2 rounded-[3px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#F4F8FB] dark:bg-[#0A1420] text-[13px] text-[#0D2137] dark:text-[#E4EDF4] focus:outline-none focus:border-[#0E6F88]"
                      />
                      <button
                        type="submit"
                        disabled={savingSnippet}
                        className="px-3.5 py-2 rounded-[3px] bg-[#1E7250] hover:bg-[#185C40] disabled:opacity-60 text-white text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors"
                      >
                        {savingSnippet ? 'Saving…' : 'Save'}
                      </button>
                    </div>
                    {snippetFeedback && (
                      <span className="text-[12px] text-[#125E5B] dark:text-[#5AD0C8]">
                        {snippetFeedback}
                      </span>
                    )}
                  </form>

                  {/* Saved Cloud Snippets List */}
                  <div className="flex flex-col gap-2">
                    <h3 className="font-title text-[13px] font-semibold text-[#0D2137] dark:text-[#E4EDF4]">
                      Saved snippets ({savedSnippets.length})
                    </h3>
                    {savedSnippets.length === 0 ? (
                      <p className="font-body text-[13px] text-[#4A6880] dark:text-[#93AFC6]">
                        No snippets saved yet. Save your current script to access it from any device.
                      </p>
                    ) : (
                      <ul className="border border-[#B8CBD9] dark:border-[#233B54] rounded-[3px] divide-y divide-[#B8CBD9] dark:divide-[#233B54] overflow-hidden">
                        {savedSnippets.map((snip) => (
                          <li
                            key={snip.id}
                            className="px-3 py-2.5 bg-[#FFFFFF] dark:bg-[#0C1826] flex items-center justify-between gap-3"
                          >
                            <div className="flex flex-col min-w-0">
                              <span className="font-mono text-[13px] font-medium text-[#0D2137] dark:text-[#E4EDF4] truncate">
                                {snip.title}
                              </span>
                              <span className="text-[11px] text-[#4A6880] dark:text-[#93AFC6] tabular-nums">
                                {snip.issueCount === 0
                                  ? 'Clean'
                                  : `${snip.issueCount} ${snip.issueCount === 1 ? 'issue' : 'issues'}`}{' '}
                                · {snip.code.split('\n').length} lines
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onLoadSnippet(snip);
                                  onClose();
                                }}
                                className="px-2.5 py-1 rounded-[3px] bg-[#1C3D8C] hover:bg-[#0E6F88] text-white text-[12px] font-medium cursor-pointer transition-colors"
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteSnippet(snip.id)}
                                aria-label={`Delete ${snip.title}`}
                                className="w-7 h-7 rounded-[3px] border border-[#B8CBD9] dark:border-[#233B54] text-[#4A6880] dark:text-[#93AFC6] hover:bg-[#9E2A3B] hover:border-[#9E2A3B] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                              >
                                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                  delete
                                </span>
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
