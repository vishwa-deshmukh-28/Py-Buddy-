import { useCallback, useEffect, useRef, useState } from 'react';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { CodeOutputPanel } from './components/CodeOutputPanel';
import { Header } from './components/Header';
import { PracticeTally } from './components/PracticeTally';
import { ReviewPanel } from './components/ReviewPanel';
import { SAMPLES } from './data/samples';
import { analyzePython } from './lib/pythonAnalyzer';
import { runPythonCode, type RunResult } from './lib/pythonRunner';
import type { CodeIssue, IssueFilter, SampleKey } from './types/pybuddy';

const PRACTICED_STORAGE_KEY = 'pybuddy_practiced';
const RESOLVED_STORAGE_KEY = 'pybuddy_resolved';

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

function saveCounts(practiced: number, resolved: number): void {
  try {
    localStorage.setItem(PRACTICED_STORAGE_KEY, String(practiced));
    localStorage.setItem(RESOLVED_STORAGE_KEY, String(resolved));
  } catch {
    // Ignore storage access errors in restricted frames
  }
}

export default function App() {
  const initialSample = SAMPLES[0];

  const [activeSample, setActiveSample] = useState<SampleKey | null>(initialSample.key);
  const [filename, setFilename] = useState<string>(initialSample.filename);
  const [code, setCode] = useState<string>(initialSample.code);
  const [issues, setIssues] = useState<CodeIssue[]>(() => analyzePython(initialSample.code));
  const [filter, setFilter] = useState<IssueFilter>('all');
  const [activeLine, setActiveLine] = useState<number | null>(() => {
    const initIssues = analyzePython(initialSample.code);
    return initIssues.length > 0 ? initIssues[0].line : null;
  });
  const [statusText, setStatusText] = useState<string>(() => {
    const initIssues = analyzePython(initialSample.code);
    return initIssues.length === 0
      ? 'Check complete — no issues found.'
      : `Found ${initIssues.length} ${initIssues.length === 1 ? 'issue' : 'issues'} across your code.`;
  });

  const [runResult, setRunResult] = useState<RunResult | null>(() => {
    const initIssues = analyzePython(initialSample.code);
    return initIssues.length === 0 && initialSample.code.trim().length > 0
      ? runPythonCode(initialSample.code)
      : null;
  });
  const [lastRunCode, setLastRunCode] = useState<string>(() => {
    const initIssues = analyzePython(initialSample.code);
    return initIssues.length === 0 ? initialSample.code : '';
  });

  const [practicedCount, setPracticedCount] = useState<number>(() =>
    readStoredCount(PRACTICED_STORAGE_KEY, 1, 1)
  );
  const [resolvedCount, setResolvedCount] = useState<number>(() =>
    readStoredCount(RESOLVED_STORAGE_KEY, 0, 0)
  );

  const lastCheckedCodeRef = useRef<string>(initialSample.code);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    saveCounts(practicedCount, resolvedCount);
  }, [practicedCount, resolvedCount]);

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

      if (
        !fromFix &&
        !isInit &&
        targetCode.trim().length > 0 &&
        targetCode !== lastCheckedCodeRef.current
      ) {
        setPracticedCount((c) => c + 1);
        if (lastCheckedCodeRef.current !== '' && prevIssueCount > nextIssues.length) {
          setResolvedCount((c) => c + (prevIssueCount - nextIssues.length));
        }
      }
      lastCheckedCodeRef.current = targetCode;

      setIssues(nextIssues);
      setActiveLine((prevActive) => {
        if (nextIssues.length === 0) return null;
        if (prevActive !== null && nextIssues.some((i) => i.line === prevActive)) {
          return prevActive;
        }
        return nextIssues[0].line;
      });

      const execution = executeIfClean(targetCode, nextIssues);

      if (customStatus) {
        setStatusText(
          execution && execution.status === 'success'
            ? `${customStatus} Program output updated below.`
            : customStatus
        );
      } else if (nextIssues.length === 0) {
        if (!targetCode.trim()) {
          setStatusText('Editor is empty. Paste or type Python code to check.');
        } else if (execution?.status === 'error') {
          setStatusText('Static checks passed, but a runtime error occurred.');
        } else {
          setStatusText('Check complete — code ran cleanly. See output below.');
        }
      } else {
        setStatusText(
          `Found ${nextIssues.length} ${nextIssues.length === 1 ? 'issue' : 'issues'} across your code.`
        );
      }
    },
    [executeIfClean, issues.length]
  );

  const handleManualRun = useCallback(() => {
    const nextIssues = analyzePython(code);
    setIssues(nextIssues);
    if (nextIssues.length > 0) {
      setRunResult(null);
      setLastRunCode('');
      setActiveLine(nextIssues[0].line);
      setStatusText(
        `Found ${nextIssues.length} ${nextIssues.length === 1 ? 'issue' : 'issues'} to fix before running.`
      );
      return;
    }
    if (!code.trim()) {
      setRunResult(null);
      setLastRunCode('');
      return;
    }
    const result = runPythonCode(code);
    setRunResult(result);
    setLastRunCode(code);
    setStatusText(
      result.status === 'success'
        ? 'Program executed — output updated below.'
        : 'Program stopped with a runtime error.'
    );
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
      setIssues(nextIssues);
      setActiveLine(nextIssues.length > 0 ? nextIssues[0].line : null);
      executeIfClean(sample.code, nextIssues);
      setStatusText(
        nextIssues.length === 0
          ? 'Check complete — no issues found.'
          : `Found ${nextIssues.length} ${nextIssues.length === 1 ? 'issue' : 'issues'} across your code.`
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
      runCheckOnCode(updatedCode, {
        fromFix: true,
        customStatus: `Applied fix on line ${issue.line}.`,
      });
    },
    [code, issues, runCheckOnCode]
  );

  const handleApplyAllFixes = useCallback(() => {
    const countBefore = issues.length;
    let workingCode = code;

    // Multi-pass fix so lines with two independent issues (e.g. missing colon + range(1, ...))
    // get both fixes cleanly applied in one click.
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
    setActiveLine(null);
    runCheckOnCode(workingCode, {
      fromFix: true,
      customStatus: 'Applied all suggested line fixes.',
    });
  }, [code, issues.length, runCheckOnCode]);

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

  const lineCount = code.split('\n').length;
  const isEmpty = code.trim().length === 0;
  const isOutputStale = Boolean(runResult && code !== lastRunCode);

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body">
      <Header
        activeSample={activeSample}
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
    </div>
  );
}
