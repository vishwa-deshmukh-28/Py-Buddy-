import { useState } from 'react';
import type { RunResult } from '../lib/pythonRunner';

interface CodeOutputPanelProps {
  isEmpty: boolean;
  issueCount: number;
  runResult: RunResult | null;
  isStale: boolean;
  onRunCode: () => void;
  onFocusLine: (lineNum: number) => void;
}

export function CodeOutputPanel({
  isEmpty,
  issueCount,
  runResult,
  isStale,
  onRunCode,
  onFocusLine,
}: CodeOutputPanelProps) {
  const [copied, setCopied] = useState(false);

  const canRun = !isEmpty && issueCount === 0;
  const hasOutputText = Boolean(runResult && runResult.stdout.length > 0);

  const handleCopyOutput = async () => {
    if (!runResult || runResult.stdout.length === 0) return;
    const text = runResult.stdout.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      } catch {
        // Ignore clipboard errors in restricted frames
      }
    }
  };

  let statusSummary = 'Waiting for code';
  if (isEmpty) {
    statusSummary = 'No code to run';
  } else if (issueCount > 0) {
    statusSummary = `${issueCount} ${issueCount === 1 ? 'issue' : 'issues'} to fix first`;
  } else if (isStale) {
    statusSummary = 'Code modified';
  } else if (runResult?.status === 'error') {
    statusSummary = 'Runtime error';
  } else if (runResult?.status === 'success') {
    const count = runResult.stdout.length;
    statusSummary =
      count === 0
        ? 'Finished with no output'
        : `${count} ${count === 1 ? 'line' : 'lines'} printed`;
  }

  return (
    <section
      aria-label="Program Output"
      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest overflow-hidden flex flex-col"
    >
      {/* Output Header */}
      <div className="px-4 py-3 border-b border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`material-symbols-outlined text-[18px] shrink-0 ${
              canRun
                ? runResult?.status === 'error'
                  ? 'text-light-error'
                  : 'text-light-primary'
                : 'text-light-on-surface-variant'
            }`}
            aria-hidden="true"
          >
            output
          </span>
          <h2 className="font-title text-[14px] leading-[20px] font-semibold text-light-on-surface whitespace-nowrap">
            Program Output
          </h2>
          <span className="text-light-outline-variant" aria-hidden="true">
            ·
          </span>
          <span
            className={`font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium truncate tabular-nums ${
              runResult?.status === 'error' && canRun
                ? 'text-light-error'
                : isStale && canRun
                  ? 'text-light-secondary'
                  : 'text-light-on-surface-variant'
            }`}
          >
            {statusSummary}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canRun && hasOutputText && (
            <button
              type="button"
              onClick={handleCopyOutput}
              aria-label="Copy program output"
              title="Copy program output"
              className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors duration-120 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                {copied ? 'check' : 'content_copy'}
              </span>
            </button>
          )}

          {canRun && (
            <button
              type="button"
              onClick={onRunCode}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low transition-colors duration-120 ease-out whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                play_arrow
              </span>
              <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium">
                {runResult && !isStale ? 'Run Again' : 'Run Output'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Output Body */}
      <div className="p-4 bg-light-surface-container-lowest">
        {isEmpty ? (
          <p className="font-body text-[13px] leading-[18px] text-light-on-surface-variant">
            Paste or write Python code above, then click Check Code to inspect and run it.
          </p>
        ) : issueCount > 0 ? (
          <div className="flex items-center gap-2.5 text-light-on-surface-variant">
            <span
              className="material-symbols-outlined text-[18px] text-light-secondary shrink-0"
              aria-hidden="true"
            >
              lock_clock
            </span>
            <p className="font-body text-[13px] leading-[18px]">
              Output unlocks automatically once all{' '}
              <span className="font-medium text-light-on-surface tabular-nums">
                {issueCount}
              </span>{' '}
              {issueCount === 1 ? 'issue is' : 'issues are'} resolved.
            </p>
          </div>
        ) : !runResult ? (
          <p className="font-body text-[13px] leading-[18px] text-light-on-surface-variant">
            Click <span className="font-medium text-light-on-surface">Check Code</span> or{' '}
            <span className="font-medium text-light-on-surface">Run Output</span> to execute this program.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {runResult.stdout.length > 0 ? (
              <div
                role="region"
                aria-label="Console stdout"
                className="rounded-[6px] border border-light-outline-variant bg-light-surface-container-low px-3 py-2.5 overflow-x-auto"
              >
                <div className="flex flex-col gap-0.5 font-mono text-[13px] leading-[22px] text-light-on-surface">
                  {runResult.stdout.map((line, index) => (
                    <div key={index} className="flex items-baseline gap-3">
                      <span
                        className="text-[11px] text-light-outline select-none tabular-nums w-5 text-right shrink-0"
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>
                      <span className="whitespace-pre-wrap break-words">
                        {line === '' ? '\u00A0' : line}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : runResult.status === 'success' ? (
              <p className="font-body text-[13px] leading-[18px] text-light-on-surface-variant">
                Program ran cleanly with no printed output. Add a{' '}
                <code className="font-mono text-[12px] text-light-on-surface">print()</code>{' '}
                statement to display results here.
              </p>
            ) : null}

            {runResult.status === 'error' && runResult.errorMessage && (
              <div
                role="alert"
                className="rounded-[6px] border border-light-error/30 bg-light-error-container/50 px-3 py-2.5 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <span
                    className="material-symbols-outlined text-[18px] text-light-error shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    error_outline
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-mono text-[12px] leading-[18px] text-light-on-error-container break-words">
                      {runResult.errorMessage}
                    </span>
                    {runResult.errorLine && (
                      <span className="font-body text-[12px] leading-[16px] text-light-on-error-container/80 tabular-nums">
                        Occurred on line {runResult.errorLine}
                      </span>
                    )}
                  </div>
                </div>
                {runResult.errorLine && (
                  <button
                    type="button"
                    onClick={() => onFocusLine(runResult.errorLine!)}
                    className="font-label text-[12px] leading-[16px] font-medium text-light-on-error-container underline underline-offset-2 hover:opacity-80 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Jump to line
                  </button>
                )}
              </div>
            )}

            {isStale && (
              <p className="font-body text-[12px] leading-[16px] text-light-secondary">
                Code was edited after the last run. Click Check Code or Run Output to refresh.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
