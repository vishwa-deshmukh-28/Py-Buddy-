import { MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccountModal } from './components/AccountModal';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { CodeOutputPanel } from './components/CodeOutputPanel';
import { useFirebaseAuth } from './components/FirebaseProvider';
import { Header } from './components/Header';
import { LearningInsightsSection } from './components/LearningInsightsSection';
import { PracticeTally } from './components/PracticeTally';
import { ReviewPanel } from './components/ReviewPanel';
import { SAMPLES } from './data/samples';
import {
  recordIssuesInHistory,
  resolveIssuesInHistory,
} from './lib/mistakeInsights';
import {
  clearCloudMistakeStats,
  deleteCodeSnippet,
  fetchMistakeStats,
  fetchOrCreateProfile,
  fetchSavedSnippets,
  saveCodeSnippet,
  syncMistakeEntries,
  updateProfileStats,
  type SavedSnippet,
} from './lib/profileSync';
import { analyzePython, createRuntimeIssue } from './lib/pythonAnalyzer';
import { runPythonCode, type RunResult } from './lib/pythonRunner';
import type {
  CodeIssue,
  IssueFilter,
  MistakeHistoryMap,
  SampleKey,
} from './types/pybuddy';

const PRACTICED_STORAGE_KEY = 'pybuddy_practiced';
const RESOLVED_STORAGE_KEY = 'pybuddy_resolved';
const HISTORY_STORAGE_KEY = 'pybuddy_mistake_history';
const THEME_STORAGE_KEY = 'pybuddy_theme';

function readStoredTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return 'light';
}

function readStoredCount(key: string, fallback: number, min: number): number {
  try {
    const parsed = parseInt(localStorage.getItem(key) || '', 10);
    if (!Number.isNaN(parsed) && parsed >= min) {
      return parsed;
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return fallback;
}

function readStoredHistory(seedIssues: CodeIssue[]): MistakeHistoryMap {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const clean: MistakeHistoryMap = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (
            v &&
            typeof v === 'object' &&
            !Array.isArray(v) &&
            typeof (v as { key?: unknown }).key === 'string' &&
            Number.isFinite((v as { count?: unknown }).count) &&
            Number.isFinite((v as { resolved?: unknown }).resolved)
          ) {
            const entry = v as { key: string; count: number; resolved: number; lastSeen?: number };
            clean[k] = {
              key: entry.key,
              count: Math.max(0, entry.count),
              resolved: Math.max(0, entry.resolved),
              lastSeen: Number.isFinite(entry.lastSeen) ? (entry.lastSeen as number) : Date.now(),
            };
          }
        }
        return clean;
      }
    }
  } catch {
    // Ignore storage parse/access errors in restricted frames
  }
  return recordIssuesInHistory({}, seedIssues);
}

function saveCounts(practiced: number, resolved: number): void {
  try {
    localStorage.setItem(PRACTICED_STORAGE_KEY, String(practiced));
    localStorage.setItem(RESOLVED_STORAGE_KEY, String(resolved));
  } catch {
    // Ignore storage access errors in restricted frames
  }
}

function saveHistory(history: MistakeHistoryMap): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // Ignore storage access errors in restricted frames
  }
}

const INITIAL_SAMPLE = SAMPLES[0];
const INITIAL_ISSUES: CodeIssue[] = analyzePython(INITIAL_SAMPLE.code);

export default function App() {
  const initialSample = INITIAL_SAMPLE;
  const initialIssues = INITIAL_ISSUES;

  const [activeSample, setActiveSample] = useState<SampleKey | null>(initialSample.key);
  const [filename, setFilename] = useState<string>(initialSample.filename);
  const [code, setCode] = useState<string>(initialSample.code);
  const [issues, setIssues] = useState<CodeIssue[]>(initialIssues);
  const [filter, setFilter] = useState<IssueFilter>('all');
  const [activeLine, setActiveLine] = useState<number | null>(
    initialIssues.length > 0 ? initialIssues[0].line : null
  );
  const [statusText, setStatusText] = useState<string>(
    initialIssues.length === 0
      ? 'Check complete — no issues found.'
      : `Found ${initialIssues.length} ${initialIssues.length === 1 ? 'issue' : 'issues'} across your code.`
  );

  const [runResult, setRunResult] = useState<RunResult | null>(() =>
    initialIssues.length === 0 && initialSample.code.trim().length > 0
      ? runPythonCode(initialSample.code)
      : null
  );
  const [lastRunCode, setLastRunCode] = useState<string>(
    initialIssues.length === 0 ? initialSample.code : ''
  );

  const [practicedCount, setPracticedCount] = useState<number>(() =>
    readStoredCount(PRACTICED_STORAGE_KEY, 1, 1)
  );
  const [resolvedCount, setResolvedCount] = useState<number>(() =>
    readStoredCount(RESOLVED_STORAGE_KEY, 0, 0)
  );
  const [mistakeHistory, setMistakeHistory] = useState<MistakeHistoryMap>(() =>
    readStoredHistory(initialIssues)
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(readStoredTheme);
  const [accountOpen, setAccountOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'loading' | 'synced' | 'error'>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [savedSnippets, setSavedSnippets] = useState<SavedSnippet[]>([]);

  const {
    user,
    authReady,
    authBusy,
    authError,
    signInWithGoogle,
    signOutUser,
  } = useFirebaseAuth();

  const lastCheckedCodeRef = useRef<string>(initialSample.code);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const lastSyncedMistakesRef = useRef<string>('');
  const syncTimerRef = useRef<number | null>(null);
  const latestStateRef = useRef({
    practicedCount,
    resolvedCount,
    theme,
    mistakeHistory,
  });

  useEffect(() => {
    latestStateRef.current = { practicedCount, resolvedCount, theme, mistakeHistory };
  }, [practicedCount, resolvedCount, theme, mistakeHistory]);

  // Hydrate cloud profile once per signed-in user
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      cloudHydratedUidRef.current = null;
      lastSyncedMistakesRef.current = '';
      setSavedSnippets([]);
      setSyncStatus('local');
      setSyncError(null);
      return;
    }

    const uid = user.uid;
    let cancelled = false;
    setSyncStatus('loading');
    setSyncError(null);

    void (async () => {
      try {
        const snapshot = latestStateRef.current;
        const { profile, isNew } = await fetchOrCreateProfile(user, {
          practicedCount: snapshot.practicedCount,
          resolvedCount: snapshot.resolvedCount,
          theme: snapshot.theme,
        });
        if (cancelled) return;

        if (isNew) {
          const seedEntries = Object.values(snapshot.mistakeHistory);
          if (seedEntries.length > 0) {
            await syncMistakeEntries(uid, seedEntries);
          }
          lastSyncedMistakesRef.current = JSON.stringify(snapshot.mistakeHistory);
        } else {
          const cloudMistakes = await fetchMistakeStats(uid);
          if (cancelled) return;
          setPracticedCount(profile.practicedCount);
          setResolvedCount(profile.resolvedCount);
          setTheme(profile.theme);
          setMistakeHistory(cloudMistakes);
          lastSyncedMistakesRef.current = JSON.stringify(cloudMistakes);
        }

        const snippets = await fetchSavedSnippets(uid);
        if (cancelled) return;
        setSavedSnippets(snippets);
        cloudHydratedUidRef.current = uid;
        setSyncStatus('synced');
      } catch (err) {
        if (cancelled) return;
        setSyncStatus('error');
        setSyncError(
          err instanceof Error && err.message.includes('Quota exceeded')
            ? 'Daily database quota exceeded. Progress stays saved locally until reset.'
            : 'Could not sync your profile right now. Changes remain saved locally.'
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Debounced cloud sync when counters or theme change (never on keystrokes)
  useEffect(() => {
    if (!user || cloudHydratedUidRef.current !== user.uid) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    const uid = user.uid;
    syncTimerRef.current = window.setTimeout(() => {
      void (async () => {
        try {
          await updateProfileStats(uid, {
            practicedCount,
            resolvedCount,
            theme,
          });
          setSyncStatus('synced');
          setSyncError(null);
        } catch {
          setSyncStatus('error');
          setSyncError('Could not save latest progress to your profile.');
        }
      })();
    }, 1200);

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [user, practicedCount, resolvedCount, theme]);

  // Debounced cloud sync for modified mistake stats
  useEffect(() => {
    if (!user || cloudHydratedUidRef.current !== user.uid) return;
    const serialized = JSON.stringify(mistakeHistory);
    if (serialized === lastSyncedMistakesRef.current) return;

    const uid = user.uid;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const entries = Object.values(mistakeHistory);
          if (entries.length === 0) {
            await clearCloudMistakeStats(uid);
          } else {
            await syncMistakeEntries(uid, entries);
          }
          lastSyncedMistakesRef.current = serialized;
          setSyncStatus('synced');
        } catch {
          setSyncStatus('error');
        }
      })();
    }, 1400);

    return () => window.clearTimeout(timer);
  }, [user, mistakeHistory]);

  useEffect(() => {
    if (typeof document !== 'undefined' && document.documentElement) {
      const root = document.documentElement;
      if (theme === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors in restricted frames
    }
  }, [theme]);

  useEffect(() => {
    saveCounts(practicedCount, resolvedCount);
  }, [practicedCount, resolvedCount]);

  useEffect(() => {
    saveHistory(mistakeHistory);
  }, [mistakeHistory]);

  const executeIfClean = useCallback((targetCode: string, nextIssues: CodeIssue[]) => {
    if (nextIssues.length === 0 && targetCode.trim().length > 0) {
      const result = runPythonCode(targetCode);
      setRunResult(result);
      setLastRunCode(targetCode);
      return result;
    }
    setRunResult(null);
    setLastRunCode('');
    return null;
  }, []);

  const runCheckOnCode = useCallback(
    (
      targetCode: string,
      options: { fromFix?: boolean; isInit?: boolean; customStatus?: string } = {}
    ) => {
      const { fromFix = false, isInit = false, customStatus } = options;
      const nextIssues = analyzePython(targetCode);
      const prevIssueCount = issues.length;
      const isNewCode =
        !fromFix &&
        !isInit &&
        targetCode.trim().length > 0 &&
        targetCode !== lastCheckedCodeRef.current;

      if (isNewCode) {
        setPracticedCount((c) => c + 1);
        if (lastCheckedCodeRef.current !== '' && prevIssueCount > nextIssues.length) {
          setResolvedCount((c) => c + (prevIssueCount - nextIssues.length));
        }
      }
      lastCheckedCodeRef.current = targetCode;

      const execution = executeIfClean(targetCode, nextIssues);
      const runtimeIssue =
        nextIssues.length === 0 && execution ? createRuntimeIssue(execution, targetCode) : null;
      const finalIssues = runtimeIssue ? [runtimeIssue] : nextIssues;

      if (isNewCode && finalIssues.length > 0) {
        setMistakeHistory((prev) => recordIssuesInHistory(prev, finalIssues));
      }

      setIssues(finalIssues);
      setActiveLine((prevActive) => {
        if (finalIssues.length === 0) return null;
        if (runtimeIssue) return runtimeIssue.line;
        if (prevActive !== null && finalIssues.some((i) => i.line === prevActive)) {
          return prevActive;
        }
        return finalIssues[0].line;
      });

      if (customStatus) {
        setStatusText(
          execution && execution.status === 'success'
            ? `${customStatus} Program output updated below.`
            : customStatus
        );
      } else if (finalIssues.length === 0) {
        if (!targetCode.trim()) {
          setStatusText('Editor is empty. Paste or type Python code to check.');
        } else {
          setStatusText('Check complete — code ran cleanly. See output below.');
        }
      } else {
        setStatusText(
          `Found ${finalIssues.length} ${finalIssues.length === 1 ? 'issue' : 'issues'} across your code.`
        );
      }
    },
    [executeIfClean, issues.length]
  );

  const handleManualRun = useCallback(() => {
    const nextIssues = analyzePython(code);
    if (nextIssues.length > 0) {
      setIssues(nextIssues);
      setRunResult(null);
      setLastRunCode('');
      setActiveLine(nextIssues[0].line);
      setStatusText(
        `Found ${nextIssues.length} ${nextIssues.length === 1 ? 'issue' : 'issues'} to fix before running.`
      );
      return;
    }
    if (!code.trim()) {
      setIssues([]);
      setRunResult(null);
      setLastRunCode('');
      return;
    }
    const result = runPythonCode(code);
    setRunResult(result);
    setLastRunCode(code);
    const runtimeIssue = createRuntimeIssue(result, code);
    if (runtimeIssue) {
      setIssues([runtimeIssue]);
      setActiveLine(runtimeIssue.line);
      setStatusText('Found 1 issue during execution. See review panel.');
    } else {
      setIssues([]);
      setStatusText('Program executed — output updated below.');
    }
  }, [code]);

  const handleLoadSample = useCallback(
    (key: SampleKey) => {
      const sample = SAMPLES.find((s) => s.key === key);
      if (!sample) return;
      setActiveSample(key);
      setFilename(sample.filename);
      setCode(sample.code);
      setActiveLine(null);
      setFilter('all');

      const nextIssues = analyzePython(sample.code);
      const isDifferentCode = sample.code !== lastCheckedCodeRef.current;
      if (isDifferentCode) {
        setPracticedCount((c) => c + 1);
      }
      lastCheckedCodeRef.current = sample.code;
      const execution = executeIfClean(sample.code, nextIssues);
      const runtimeIssue =
        nextIssues.length === 0 && execution ? createRuntimeIssue(execution, sample.code) : null;
      const finalIssues = runtimeIssue ? [runtimeIssue] : nextIssues;

      if (isDifferentCode && finalIssues.length > 0) {
        setMistakeHistory((prev) => recordIssuesInHistory(prev, finalIssues));
      }

      setIssues(finalIssues);
      setActiveLine(finalIssues.length > 0 ? finalIssues[0].line : null);
      setStatusText(
        finalIssues.length === 0
          ? 'Check complete — no issues found.'
          : `Found ${finalIssues.length} ${finalIssues.length === 1 ? 'issue' : 'issues'} across your code.`
      );
    },
    [executeIfClean]
  );

  const handleCodeChange = useCallback((newCode: string) => {
    setCode(newCode);
    setActiveSample((prev) => {
      if (!prev) return null;
      const sample = SAMPLES.find((s) => s.key === prev);
      return sample && sample.code === newCode ? prev : null;
    });
  }, []);

  const handleFocusLine = useCallback(
    (lineNum: number) => {
      setActiveLine(lineNum);
      const textarea = textareaRef.current;
      if (textarea) {
        const lines = code.split('\n');
        let start = 0;
        for (let i = 0; i < lineNum - 1 && i < lines.length; i++) {
          start += lines[i].length + 1;
        }
        const end = start + (lines[lineNum - 1] ? lines[lineNum - 1].length : 0);
        textarea.focus();
        textarea.setSelectionRange(start, end);
      }
      setStatusText(`Focused line ${lineNum}.`);
    },
    [code]
  );

  const handleApplyFix = useCallback(
    (issueId: string) => {
      const issue = issues.find((i) => i.id === issueId);
      if (!issue) return;

      const lines = code.split('\n');
      const idx = issue.line - 1;
      if (idx < 0 || idx >= lines.length) return;

      if (issue.removeLine) {
        lines.splice(idx, 1);
      } else if (issue.fullLineFix !== null) {
        lines[idx] = issue.fullLineFix;
      }

      const updatedCode = lines.join('\n');
      setCode(updatedCode);
      setActiveLine(issue.line);
      setResolvedCount((c) => c + 1);
      setMistakeHistory((prev) => resolveIssuesInHistory(prev, [issue]));
      runCheckOnCode(updatedCode, {
        fromFix: true,
        customStatus: `Applied fix on line ${issue.line}.`,
      });
    },
    [code, issues, runCheckOnCode]
  );

  const handleApplyAllFixes = useCallback(() => {
    const countBefore = issues.length;
    const issuesBefore = [...issues];
    let workingCode = code;

    for (let pass = 0; pass < 5; pass++) {
      const passIssues = analyzePython(workingCode);
      const fixable = passIssues.filter(
        (i) => i.fullLineFix !== null || Boolean(i.removeLine)
      );
      if (fixable.length === 0) break;

      const lines = workingCode.split('\n');
      const sorted = [...fixable].sort((a, b) => b.line - a.line);
      const touchedLines = new Set<number>();

      for (const issue of sorted) {
        const idx = issue.line - 1;
        if (idx < 0 || idx >= lines.length || touchedLines.has(issue.line)) {
          continue;
        }
        if (issue.removeLine) {
          lines.splice(idx, 1);
          touchedLines.add(issue.line);
        } else if (issue.fullLineFix !== null) {
          lines[idx] = issue.fullLineFix;
          touchedLines.add(issue.line);
        }
      }

      const nextCode = lines.join('\n');
      if (nextCode === workingCode) break;
      workingCode = nextCode;
    }

    const afterCount = analyzePython(workingCode).length;
    const resolvedDelta = Math.max(0, countBefore - afterCount);
    setCode(workingCode);
    setResolvedCount((c) => c + resolvedDelta);
    if (resolvedDelta > 0) {
      setMistakeHistory((prev) => resolveIssuesInHistory(prev, issuesBefore));
    }
    setActiveLine(null);
    runCheckOnCode(workingCode, {
      fromFix: true,
      customStatus: 'Applied all suggested line fixes.',
    });
  }, [code, issues, runCheckOnCode]);

  const handleClearEditor = useCallback(() => {
    setActiveSample(null);
    setFilename('untitled.py');
    setCode('');
    setActiveLine(null);
    setIssues([]);
    setRunResult(null);
    setLastRunCode('');
    lastCheckedCodeRef.current = '';
    setStatusText('Editor cleared. Paste or type Python code to check.');
  }, []);

  const handleResetHistory = useCallback(() => {
    setMistakeHistory({});
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage access errors in restricted frames
    }
    setStatusText('Mistake history reset. Check code to start a fresh summary.');
  }, []);

  const handleCopyCode = useCallback(async (): Promise<boolean> => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(code);
        setStatusText('Copied Python code to clipboard.');
        return true;
      } catch {
        // Fallback below
      }
    }
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.select();
    }
    setStatusText('Code selected — press Ctrl/Cmd+C to copy.');
    return false;
  }, [code]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleSaveSnippet = useCallback(
    async (title: string) => {
      if (!user) return;
      const saved = await saveCodeSnippet(user.uid, title, code, issues.length);
      setSavedSnippets((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      setStatusText(`Saved "${saved.title}" to your profile.`);
    },
    [user, code, issues.length]
  );

  const handleLoadSnippet = useCallback(
    (snippet: SavedSnippet) => {
      setActiveSample(null);
      setFilename(`${snippet.title.replace(/\s+/g, '_')}.py`);
      setCode(snippet.code);
      setFilter('all');
      const nextIssues = analyzePython(snippet.code);
      lastCheckedCodeRef.current = snippet.code;
      const execution = executeIfClean(snippet.code, nextIssues);
      const runtimeIssue =
        nextIssues.length === 0 && execution ? createRuntimeIssue(execution, snippet.code) : null;
      const finalIssues = runtimeIssue ? [runtimeIssue] : nextIssues;
      setIssues(finalIssues);
      setActiveLine(finalIssues.length > 0 ? finalIssues[0].line : null);
      setStatusText(
        finalIssues.length === 0
          ? `Loaded "${snippet.title}" — code looks clean.`
          : `Loaded "${snippet.title}" — found ${finalIssues.length} ${finalIssues.length === 1 ? 'issue' : 'issues'}.`
      );
    },
    [executeIfClean]
  );

  const handleDeleteSnippet = useCallback(
    async (snippetId: string) => {
      if (!user) return;
      await deleteCodeSnippet(user.uid, snippetId);
      setSavedSnippets((prev) => prev.filter((s) => s.id !== snippetId));
    },
    [user]
  );

  const userLabel = user
    ? (user.displayName || user.email?.split('@')[0] || 'Profile').split(' ')[0]
    : null;

  const lineCount = code.split('\n').length;
  const isEmpty = code.trim().length === 0;
  const isOutputStale = Boolean(runResult && code !== lastRunCode);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#EBF1F5] dark:bg-[#0A1420] text-[#0D2137] dark:text-[#E4EDF4] font-body transition-colors duration-150">
        <Header
          activeSample={activeSample}
          theme={theme}
          isSignedIn={Boolean(user)}
          userLabel={userLabel}
          onOpenAccount={() => setAccountOpen(true)}
          onToggleTheme={handleToggleTheme}
          onLoadSample={handleLoadSample}
          onCheckCode={() => runCheckOnCode(code)}
        />

        <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 flex flex-col gap-4">
            <CodeEditorPanel
              filename={filename}
              code={code}
              issues={issues}
              activeLine={activeLine}
              statusText={statusText}
              textareaRef={textareaRef}
              onCodeChange={handleCodeChange}
              onFocusLine={handleFocusLine}
              onCopyCode={handleCopyCode}
              onClearEditor={handleClearEditor}
              onCheckCode={() => runCheckOnCode(code)}
            />

            <CodeOutputPanel
              isEmpty={isEmpty}
              issueCount={issues.length}
              runResult={runResult}
              isStale={isOutputStale}
              onRunCode={handleManualRun}
              onFocusLine={handleFocusLine}
            />
          </div>

          <aside className="lg:col-span-5 flex flex-col gap-3">
            <PracticeTally
              practicedCount={practicedCount}
              resolvedCount={resolvedCount}
            />
            <ReviewPanel
              issues={issues}
              lineCount={lineCount}
              filter={filter}
              activeLine={activeLine}
              onSetFilter={setFilter}
              onFocusLine={handleFocusLine}
              onApplyFix={handleApplyFix}
              onApplyAllFixes={handleApplyAllFixes}
            />
          </aside>
        </main>

        <LearningInsightsSection
          history={mistakeHistory}
          onResetHistory={handleResetHistory}
        />

        <footer className="border-t border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#07101B] py-4 px-6">
          <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#4A6880] dark:text-[#93AFC6]">
            <span>PyBuddy · Python Syntax &amp; Logic Workbook</span>
            <span>
              {user
                ? 'Synced to your Google profile'
                : 'Sign in with Google to save across devices'}
            </span>
          </div>
        </footer>

        <AccountModal
          open={accountOpen}
          user={user}
          authReady={authReady}
          authBusy={authBusy}
          authError={authError}
          syncStatus={syncStatus}
          syncError={syncError}
          practicedCount={practicedCount}
          resolvedCount={resolvedCount}
          savedSnippets={savedSnippets}
          currentCode={code}
          currentFilename={filename}
          onClose={() => setAccountOpen(false)}
          onSignIn={signInWithGoogle}
          onSignOut={signOutUser}
          onSaveSnippet={handleSaveSnippet}
          onLoadSnippet={handleLoadSnippet}
          onDeleteSnippet={handleDeleteSnippet}
        />
      </div>
    </MotionConfig>
  );
}
