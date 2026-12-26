import { AnimatePresence, motion } from 'motion/react';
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
    statusSummary = `${issueCount} ${issueCount === 1 ? 'issue' : 'issues'} remaining`;
  } else if (isStale) {
    statusSummary = 'Edited since last run';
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
      className="rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] overflow-hidden flex flex-col"
    >
      {/* Solid Matte Teal Header Bar */}
      <div className="px-4 py-2.5 border-b border-[#B8CBD9] dark:border-[#233B54] bg-[#125E5B] dark:bg-[#0F3D3C] text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="material-symbols-outlined text-[17px] text-[#9BE3D6] shrink-0"
            aria-hidden="true"
          >
            output
          </span>
          <h2 className="font-title text-[13px] leading-[18px] font-semibold text-white whitespace-nowrap">
            Program Output
          </h2>
          <span className="text-[#69ACA4]" aria-hidden="true">
            ·
          </span>
          <span className="font-label text-[12px] leading-[16px] font-medium text-[#D6F2EC] truncate tabular-nums">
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
              className={`inline-flex items-center justify-center w-7 h-7 rounded-[3px] border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6] ${
                copied
                  ? 'border-[#2E9B6E] bg-[#1E7250] text-white'
                  : 'border-[#267A76] bg-[#0D4A48] text-[#D6F2EC] hover:bg-[#1A8A86] hover:text-white'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                {copied ? 'check' : 'content_copy'}
              </span>
            </button>
          )}

          {canRun && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={onRunCode}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-[3px] bg-[#1E7250] hover:bg-[#185C40] text-white border border-[#2E9B6E]/60 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6]"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                play_arrow
              </span>
              <span className="font-label text-[12px] leading-[16px] font-medium">
                {runResult && !isStale ? 'Run Again' : 'Run Output'}
              </span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Output Body */}
      <div className="p-4 bg-[#FFFFFF] dark:bg-[#101F30]">
        <AnimatePresence mode="wait">
          {isEmpty ? (
            <motion.p
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="font-body text-[13px] leading-[18px] text-[#4A6880] dark:text-[#93AFC6]"
            >
              Paste or write Python code above, then click Check Code to inspect and run it.
            </motion.p>
          ) : issueCount > 0 ? (
            <motion.div
              key="locked"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="flex items-center gap-2.5 text-[#355169] dark:text-[#93AFC6]"
            >
              <span
                className="material-symbols-outlined text-[17px] text-[#0E6F88] dark:text-[#58C4DC] shrink-0"
                aria-hidden="true"
              >
                lock
              </span>
              <p className="font-body text-[13px] leading-[18px]">
                Output unlocks automatically once all{' '}
                <span className="font-semibold text-[#0D2137] dark:text-[#E4EDF4] tabular-nums">
                  {issueCount}
                </span>{' '}
                {issueCount === 1 ? 'issue is' : 'issues are'} resolved.
              </p>
            </motion.div>
          ) : !runResult ? (
            <motion.p
              key="ready"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="font-body text-[13px] leading-[18px] text-[#4A6880] dark:text-[#93AFC6]"
            >
              Click <span className="font-medium text-[#0D2137] dark:text-[#E4EDF4]">Check Code</span> or{' '}
              <span className="font-medium text-[#0D2137] dark:text-[#E4EDF4]">Run Output</span> to execute this program.
            </motion.p>
          ) : (
            <motion.div
              key={`result-${runResult.stdout.join('|')}-${runResult.status}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col gap-3"
            >
              {runResult.stdout.length > 0 ? (
                <div
                  role="region"
                  aria-label="Console stdout"
                  className="rounded-[3px] border border-[#1E3B5A] bg-[#0D2137] dark:bg-[#07101B] px-4 py-3 overflow-x-auto"
                >
                  <div className="flex flex-col gap-1 font-mono text-[13px] leading-[22px]">
                    {runResult.stdout.map((line, index) => (
                      <div key={index} className="flex items-baseline gap-3">
                        <span
                          className="text-[11px] text-[#6AAEC0] select-none tabular-nums w-5 text-right shrink-0"
                          aria-hidden="true"
                        >
                          {index + 1}
                        </span>
                        <span className="whitespace-pre-wrap break-words text-[#8FE3BA]">
                          {line === '' ? '\u00A0' : line}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : runResult.status === 'success' ? (
                <p className="font-body text-[13px] leading-[18px] text-[#4A6880] dark:text-[#93AFC6]">
                  Program ran cleanly with no printed output. Add a{' '}
                  <code className="font-mono text-[12px] text-[#0D2137] dark:text-[#E4EDF4]">print()</code>{' '}
                  statement to display results here.
                </p>
              ) : null}

              {runResult.status === 'error' && runResult.errorMessage && (
                <div
                  role="alert"
                  className="rounded-[3px] border border-[#D49AA5] dark:border-[#6B2D39] bg-[#F7E5E8] dark:bg-[#3A1922] px-3 py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      className="material-symbols-outlined text-[17px] text-[#9E2A3B] dark:text-[#F29EA9] shrink-0 mt-0.5"
                      aria-hidden="true"
                    >
                      error_outline
                    </span>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-mono text-[12px] leading-[18px] text-[#7D1D2D] dark:text-[#F7C3CA] break-words">
                        {runResult.errorMessage}
                      </span>
                      {runResult.errorLine && (
                        <span className="font-body text-[12px] leading-[16px] text-[#7D1D2D]/80 dark:text-[#F29EA9]/80 tabular-nums">
                          Occurred on line {runResult.errorLine}
                        </span>
                      )}
                    </div>
                  </div>
                  {runResult.errorLine && (
                    <button
                      type="button"
                      onClick={() => onFocusLine(runResult.errorLine!)}
                      className="font-label text-[12px] leading-[16px] font-medium text-[#7D1D2D] dark:text-[#F7C3CA] underline underline-offset-2 hover:opacity-80 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Jump to line
                    </button>
                  )}
                </div>
              )}

              {isStale && (
                <p className="font-body text-[12px] leading-[16px] text-[#1C3D8C] dark:text-[#7DA2F5]">
                  Code was edited after the last run. Click Check Code or Run Output to refresh.
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
