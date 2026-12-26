import { AnimatePresence, motion } from 'motion/react';
import type { CodeIssue, IssueFilter } from '../types/pybuddy';

interface ReviewPanelProps {
  issues: CodeIssue[];
  lineCount: number;
  filter: IssueFilter;
  activeLine: number | null;
  onSetFilter: (filter: IssueFilter) => void;
  onFocusLine: (lineNum: number) => void;
  onApplyFix: (issueId: string) => void;
  onApplyAllFixes: () => void;
}

export function ReviewPanel({
  issues,
  lineCount,
  filter,
  activeLine,
  onSetFilter,
  onFocusLine,
  onApplyFix,
  onApplyAllFixes,
}: ReviewPanelProps) {
  const syntaxCount = issues.filter((i) => i.kind === 'syntax').length;
  const logicCount = issues.filter((i) => i.kind === 'logic').length;
  const totalCount = issues.length;

  const filteredIssues =
    filter === 'all' ? issues : issues.filter((i) => i.kind === filter);

  const hasAutoFixable = issues.some(
    (i) => i.fullLineFix !== null || Boolean(i.removeLine)
  );

  const filterOptions: { key: IssueFilter; label: string }[] = [
    { key: 'all', label: `All (${totalCount})` },
    { key: 'syntax', label: `Syntax (${syntaxCount})` },
    { key: 'logic', label: `Logic (${logicCount})` },
  ];

  return (
    <>
      {/* Summary & Filter Header */}
      <div className="rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#0E6F88] dark:bg-[#10475A] text-white flex items-center justify-between gap-2 border-b border-[#B8CBD9] dark:border-[#233B54]">
          <div className="flex items-center gap-2">
            <h2 className="font-headline text-[18px] leading-[22px] tracking-[-0.1px] font-semibold text-white">
              Line-by-Line Review
            </h2>
            <motion.span
              key={totalCount}
              initial={{ scale: 0.85 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              role="status"
              className={`inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-[2px] tabular-nums ${
                totalCount === 0
                  ? 'bg-[#1E7250] text-white'
                  : 'bg-[#9E2A3B] text-white'
              }`}
            >
              <span className="font-mono text-[11px] leading-[16px] font-semibold">
                {totalCount}
              </span>
            </motion.span>
          </div>

          {totalCount > 0 && hasAutoFixable && (
            <motion.button
              id="fix-all-btn"
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={onApplyAllFixes}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-[3px] bg-[#0D2137] dark:bg-[#07101B] text-white border border-[#2AB0A6]/50 hover:bg-[#1E7250] hover:border-[#2E9B6E] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6]"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                done_all
              </span>
              <span className="font-label text-[12px] leading-[16px] font-medium">
                Fix All
              </span>
            </motion.button>
          )}
        </div>

        {/* Segmented Filter Controls */}
        <div className="p-2.5 bg-[#E1EBF2] dark:bg-[#0C1826]">
          <div
            className="inline-flex items-center border border-[#B8CBD9] dark:border-[#233B54] rounded-[3px] overflow-hidden"
            role="group"
            aria-label="Filter issues by type"
          >
            {filterOptions.map((option, idx) => {
              const selected = filter === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSetFilter(option.key)}
                  className={`px-3 py-1 text-[12px] leading-[16px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0E6F88] ${
                    idx > 0 ? 'border-l border-[#B8CBD9] dark:border-[#233B54]' : ''
                  } ${
                    selected
                      ? 'bg-[#1C3D8C] dark:bg-[#229BB8] text-white'
                      : 'bg-[#FFFFFF] dark:bg-[#101F30] text-[#355169] dark:text-[#93AFC6] hover:bg-[#F1F6FA] dark:hover:bg-[#15293F]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Cards Container */}
      <div className="flex flex-col gap-3">
        <AnimatePresence initial={false}>
          {totalCount === 0 ? (
            <motion.article
              key="clean-state"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-[4px] border border-[#1E7250] dark:border-[#2E9B6E] bg-[#E6F4ED] dark:bg-[#0F2A22] p-4 flex flex-col gap-2"
            >
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-title text-[15px] leading-[22px] font-semibold text-[#0D2137] dark:text-[#E4EDF4] text-balance">
                  All {lineCount} {lineCount === 1 ? 'line looks' : 'lines look'} clean
                </h3>
                <span
                  role="status"
                  className="text-[12px] leading-[16px] font-semibold text-[#1E7250] dark:text-[#5AD29E] shrink-0"
                >
                  Ready to run
                </span>
              </header>
              <p className="font-body text-[13px] leading-[19px] text-[#285042] dark:text-[#A9D5C2]">
                No syntax errors or beginner logic pitfalls were found. Check your output below the editor, or scroll down to inspect your mistake patterns.
              </p>
            </motion.article>
          ) : filteredIssues.length === 0 ? (
            <motion.article
              key="filter-empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] p-3.5"
            >
              <p className="font-body text-[13px] leading-[18px] text-[#4A6880] dark:text-[#93AFC6]">
                No {filter} issues found. Switch to &ldquo;All&rdquo; to review the remaining items.
              </p>
            </motion.article>
          ) : (
            filteredIssues.map((issue) => {
              const isActive = activeLine === issue.line;
              const isSyntax = issue.kind === 'syntax';

              return (
                <motion.article
                  key={issue.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 10, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => onFocusLine(issue.line)}
                  className={`rounded-[4px] border p-3.5 flex flex-col gap-2.5 matte-lift cursor-pointer ${
                    isActive
                      ? 'border-[#1C3D8C] dark:border-[#2AB0A6] bg-[#FFFFFF] dark:bg-[#13263B]'
                      : 'border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] hover:border-[#0E6F88] dark:hover:border-[#229BB8]'
                  }`}
                >
                  <header className="flex items-start justify-between gap-2">
                    <h3 className="font-title text-[15px] leading-[21px] font-semibold text-[#0D2137] dark:text-[#E4EDF4] text-balance">
                      {issue.title}
                    </h3>
                    <span
                      className={`text-[12px] leading-[16px] font-semibold whitespace-nowrap shrink-0 mt-0.5 ${
                        isSyntax
                          ? 'text-[#9E2A3B] dark:text-[#F29EA9]'
                          : 'text-[#125E5B] dark:text-[#5AD0C8]'
                      }`}
                    >
                      {isSyntax ? 'Syntax' : 'Logic'}
                    </span>
                  </header>

                  <p className="font-body text-[13px] leading-[19px] text-[#355169] dark:text-[#93AFC6] text-pretty">
                    {issue.explanation}
                  </p>

                  <div className="rounded-[3px] border border-[#1E3B5A] bg-[#0D2137] dark:bg-[#07101B] px-3 py-2 flex flex-col gap-1 font-mono text-[12px] leading-[18px] overflow-x-auto">
                    {issue.replacement && issue.replacement !== issue.original ? (
                      <>
                        <div className="text-[#F4A5B0] line-through">
                          - {issue.original}
                        </div>
                        <div className="text-[#8FE3BA]">
                          + {issue.replacement}
                        </div>
                      </>
                    ) : (
                      <div className="text-[#F4A5B0]">{issue.original}</div>
                    )}
                  </div>

                  <footer className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="font-mono text-[12px] leading-[16px] font-medium text-[#4A6880] dark:text-[#93AFC6] tabular-nums">
                      Line {issue.line}
                    </span>
                    {(issue.fullLineFix !== null || issue.removeLine) && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onApplyFix(issue.id);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[3px] bg-[#1C3D8C] hover:bg-[#125E5B] dark:bg-[#229BB8] dark:hover:bg-[#2E9B6E] text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6]"
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          auto_fix_high
                        </span>
                        <span className="font-label text-[12px] leading-[16px] font-medium">
                          Apply Fix
                        </span>
                      </motion.button>
                    )}
                  </footer>
                </motion.article>
              );
            })
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
