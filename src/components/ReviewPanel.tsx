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
      <div className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-3 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-headline text-[20px] leading-[26px] tracking-[-0.1px] font-semibold text-light-on-surface">
              Line-by-Line Review
            </h2>
            <span
              role="status"
              className={`inline-flex items-center justify-center min-w-6 h-5 px-1.5 rounded-full tabular-nums ${
                totalCount === 0
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-error text-light-on-error'
              }`}
            >
              <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium">
                {totalCount}
              </span>
            </span>
          </div>

          {totalCount > 0 && hasAutoFixable && (
            <button
              id="fix-all-btn"
              type="button"
              onClick={onApplyAllFixes}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low transition-colors duration-120 ease-out whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                done_all
              </span>
              <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium">
                Fix All
              </span>
            </button>
          )}
        </div>

        {/* Filter Chips */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter issues by type"
        >
          {filterOptions.map((option) => {
            const selected = filter === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={selected}
                onClick={() => onSetFilter(option.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors duration-120 ease-out whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  selected
                    ? 'bg-light-primary text-light-on-primary'
                    : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium">
                  {option.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cards Container */}
      <div className="flex flex-col gap-3">
        {totalCount === 0 ? (
          <article className="rounded-md border border-light-primary bg-light-surface-container-lowest p-3 flex flex-col gap-2">
            <header className="flex items-center justify-between gap-2">
              <h3 className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface text-balance">
                All {lineCount} {lineCount === 1 ? 'line looks' : 'lines look'} clean
              </h3>
              <span
                role="status"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-surface-variant text-light-primary shrink-0"
              >
                <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium">
                  Ready to run
                </span>
              </span>
            </header>
            <p className="font-body text-[13px] leading-[18px] text-light-on-surface-variant">
              No syntax errors or beginner logic pitfalls were found. Your program output is shown below the editor—edit any line or load another sample above to keep practicing.
            </p>
          </article>
        ) : filteredIssues.length === 0 ? (
          <article className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-3">
            <p className="font-body text-[13px] leading-[18px] text-light-on-surface-variant">
              No {filter} issues found. Switch to &ldquo;All&rdquo; to review the remaining items.
            </p>
          </article>
        ) : (
          filteredIssues.map((issue) => {
            const isActive = activeLine === issue.line;
            const isSyntax = issue.kind === 'syntax';

            return (
              <article
                key={issue.id}
                onClick={() => onFocusLine(issue.line)}
                className={`rounded-md border p-3 flex flex-col gap-2 transition-colors duration-120 ease-out cursor-pointer ${
                  isActive
                    ? 'border-light-primary bg-light-surface-container-lowest'
                    : 'border-light-outline-variant bg-light-surface-container-lowest hover:border-light-outline'
                }`}
              >
                <header className="flex items-start justify-between gap-2">
                  <h3 className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface text-balance">
                    {issue.title}
                  </h3>
                  <span
                    role="status"
                    className={`inline-flex items-center shrink-0 px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                      isSyntax
                        ? 'bg-light-error-container text-light-on-error-container'
                        : 'bg-light-secondary-container text-light-on-secondary-container'
                    }`}
                  >
                    <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium">
                      {isSyntax ? 'Syntax Error' : 'Logic Issue'}
                    </span>
                  </span>
                </header>

                <p className="font-body text-[13px] leading-[18px] text-light-on-surface-variant text-pretty">
                  {issue.explanation}
                </p>

                <div className="rounded-[6px] bg-light-surface-container-low border border-light-outline-variant px-3 py-2 flex flex-col gap-1 font-mono text-[12px] leading-[18px] overflow-x-auto">
                  <div className="text-light-error line-through">
                    - {issue.original}
                  </div>
                  <div className="text-light-primary">
                    + {issue.replacement}
                  </div>
                </div>

                <footer className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium text-light-on-surface-variant tabular-nums">
                    Line {issue.line}
                  </span>
                  {(issue.fullLineFix !== null || issue.removeLine) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onApplyFix(issue.id);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-120 ease-out whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        auto_fix_high
                      </span>
                      <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium">
                        Apply Fix
                      </span>
                    </button>
                  )}
                </footer>
              </article>
            );
          })
        )}
      </div>
    </>
  );
}
