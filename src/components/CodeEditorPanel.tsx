import { useState, type KeyboardEvent, type RefObject } from 'react';
import type { CodeIssue } from '../types/pybuddy';

interface CodeEditorPanelProps {
  filename: string;
  code: string;
  issues: CodeIssue[];
  activeLine: number | null;
  statusText: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onCodeChange: (newCode: string) => void;
  onFocusLine: (lineNum: number) => void;
  onCopyCode: () => Promise<boolean>;
  onClearEditor: () => void;
  onCheckCode: () => void;
}

export function CodeEditorPanel({
  filename,
  code,
  issues,
  activeLine,
  statusText,
  textareaRef,
  onCodeChange,
  onFocusLine,
  onCopyCode,
  onClearEditor,
  onCheckCode,
}: CodeEditorPanelProps) {
  const [copied, setCopied] = useState(false);

  const lines = code.split('\n');
  const issueByLine = new Map<number, CodeIssue>();
  for (const issue of issues) {
    if (!issueByLine.has(issue.line)) {
      issueByLine.set(issue.line, issue);
    }
  }

  const editorHeightPx = Math.max(460, lines.length * 22 + 32);

  const handleCopy = async () => {
    const ok = await onCopyCode();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onCheckCode();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;

      if (e.shiftKey) {
        const lineStart = code.lastIndexOf('\n', start - 1) + 1;
        const linePrefix = code.slice(lineStart, start);
        const spacesToRemove = linePrefix.startsWith('    ')
          ? 4
          : linePrefix.match(/^ +/)?.[0].length ?? 0;
        if (spacesToRemove > 0) {
          const updated =
            code.slice(0, lineStart) + code.slice(lineStart + spacesToRemove);
          onCodeChange(updated);
          window.requestAnimationFrame(() => {
            target.setSelectionRange(
              Math.max(lineStart, start - spacesToRemove),
              Math.max(lineStart, end - spacesToRemove)
            );
          });
        }
      } else {
        const updated = code.slice(0, start) + '    ' + code.slice(end);
        onCodeChange(updated);
        window.requestAnimationFrame(() => {
          target.setSelectionRange(start + 4, start + 4);
        });
      }
    }
  };

  return (
    <section className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest overflow-hidden flex flex-col">
      {/* Editor Top Bar */}
      <div className="px-4 py-3 border-b border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="material-symbols-outlined text-[18px] text-light-primary shrink-0"
            aria-hidden="true"
          >
            description
          </span>
          <span className="font-mono text-[12px] leading-[18px] text-light-on-surface truncate">
            {filename}
          </span>
          <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium text-light-on-surface-variant tabular-nums whitespace-nowrap shrink-0">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy Python code"
            title="Copy Python code"
            className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors duration-120 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              {copied ? 'check' : 'content_copy'}
            </span>
          </button>
          <button
            type="button"
            onClick={onClearEditor}
            aria-label="Clear editor"
            title="Clear editor"
            className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors duration-120 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              delete_outline
            </span>
          </button>
        </div>
      </div>

      {/* Code Input Area with Line Gutter */}
      <div className="flex items-stretch bg-light-surface-container-lowest">
        <div
          id="line-gutter"
          style={{ minHeight: `${editorHeightPx}px` }}
          className="w-14 shrink-0 py-4 bg-light-surface-container-low border-r border-light-outline-variant select-none flex flex-col"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const issue = issueByLine.get(lineNum);
            const isActive = activeLine === lineNum;
            const isSyntax = issue?.kind === 'syntax';

            return (
              <button
                key={lineNum}
                type="button"
                onClick={() => onFocusLine(lineNum)}
                title={issue ? issue.title : `Line ${lineNum}`}
                className={`h-[22px] px-2 flex items-center justify-between gap-1 text-right font-mono text-[13px] leading-[22px] hover:bg-light-surface-container transition-colors duration-120 cursor-pointer ${
                  isActive
                    ? 'bg-light-surface-variant text-light-primary font-medium'
                    : 'text-light-on-surface-variant'
                }`}
              >
                {issue ? (
                  <span
                    role="status"
                    aria-label={`${issue.kind} issue on line ${lineNum}`}
                    className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                      isSyntax ? 'bg-light-error' : 'bg-light-secondary'
                    }`}
                  />
                ) : (
                  <span className="w-2 h-2 inline-block shrink-0" />
                )}
                <span className="tabular-nums">{lineNum}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            id="code-editor"
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            aria-label="Python code editor"
            placeholder="Paste or type your Python code here, then click Check Code..."
            style={{ height: `${editorHeightPx}px` }}
            className="code-input w-full p-4 border-0 bg-transparent font-mono text-[13px] leading-[22px] text-light-on-surface placeholder:text-light-on-surface-variant block"
          />
        </div>
      </div>

      {/* Editor Footer Hint */}
      <div className="px-4 py-2 border-t border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-3">
        <span className="font-body text-[13px] leading-[18px] text-light-on-surface-variant">
          {statusText}
        </span>
        <span className="font-mono text-[12px] leading-[18px] text-light-on-surface-variant whitespace-nowrap shrink-0">
          Python 3
        </span>
      </div>
    </section>
  );
}
