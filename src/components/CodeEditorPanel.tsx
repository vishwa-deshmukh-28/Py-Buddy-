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
            if (target.isConnected) {
              target.setSelectionRange(
                Math.max(lineStart, start - spacesToRemove),
                Math.max(lineStart, end - spacesToRemove)
              );
            }
          });
        }
      } else {
        const updated = code.slice(0, start) + '    ' + code.slice(end);
        onCodeChange(updated);
        window.requestAnimationFrame(() => {
          if (target.isConnected) {
            target.setSelectionRange(start + 4, start + 4);
          }
        });
      }
    }
  };

  return (
    <section className="rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] overflow-hidden flex flex-col">
      {/* Solid Matte Navy Editor Top Bar */}
      <div className="px-4 py-2.5 border-b border-[#B8CBD9] dark:border-[#233B54] bg-[#1C3D8C] dark:bg-[#0D1A29] text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="material-symbols-outlined text-[17px] text-[#7BD4E0] shrink-0"
            aria-hidden="true"
          >
            description
          </span>
          <span className="font-mono text-[12px] leading-[18px] font-medium text-white truncate">
            {filename}
          </span>
          <span className="text-[#7FA2CE] dark:text-[#4F6D8A]" aria-hidden="true">
            ·
          </span>
          <span className="font-label text-[12px] leading-[16px] font-medium text-[#D6E6F5] dark:text-[#93AFC6] tabular-nums whitespace-nowrap shrink-0">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy Python code"
            title="Copy Python code"
            className={`inline-flex items-center justify-center w-8 h-8 rounded-[3px] border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6] ${
              copied
                ? 'border-[#2E9B6E] bg-[#1E7250] text-white'
                : 'border-[#3A5BB0] dark:border-[#233B54] bg-[#153173] dark:bg-[#132539] text-[#E4EDF4] hover:bg-[#0E6F88] hover:border-[#229BB8]'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {copied ? 'check' : 'content_copy'}
            </span>
          </button>
          <button
            type="button"
            onClick={onClearEditor}
            aria-label="Clear editor"
            title="Clear editor"
            className="inline-flex items-center justify-center w-8 h-8 rounded-[3px] border border-[#3A5BB0] dark:border-[#233B54] bg-[#153173] dark:bg-[#132539] text-[#E4EDF4] hover:bg-[#9E2A3B] hover:border-[#C24557] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6]"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              delete_outline
            </span>
          </button>
        </div>
      </div>

      {/* Code Input Area with Line Gutter */}
      <div className="flex items-stretch bg-[#FFFFFF] dark:bg-[#101F30]">
        <div
          id="line-gutter"
          style={{ minHeight: `${editorHeightPx}px` }}
          className="w-14 shrink-0 py-4 bg-[#E1EBF2] dark:bg-[#0C1826] border-r border-[#B8CBD9] dark:border-[#233B54] select-none flex flex-col"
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
                className={`h-[22px] px-2 flex items-center justify-between gap-1 text-right font-mono text-[13px] leading-[22px] transition-colors duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-[#0E6F88] dark:bg-[#1E7F7A] text-white font-medium'
                    : 'text-[#4A6880] dark:text-[#7E9EB8] hover:bg-[#D2E2EC] dark:hover:bg-[#14273D]'
                }`}
              >
                {issue ? (
                  <span
                    role="status"
                    aria-label={`${issue.kind} issue on line ${lineNum}`}
                    className={`inline-block w-2 h-2 rounded-[2px] shrink-0 ${
                      isSyntax
                        ? 'bg-[#9E2A3B] dark:bg-[#F29EA9]'
                        : 'bg-[#125E5B] dark:bg-[#2AB0A6]'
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
            className="code-input w-full p-4 border-0 bg-transparent font-mono text-[13px] leading-[22px] text-[#0D2137] dark:text-[#E4EDF4] placeholder:text-[#6B889F] dark:placeholder:text-[#5F7E99] block"
          />
        </div>
      </div>

      {/* Editor Footer */}
      <div className="px-4 py-2 border-t border-[#B8CBD9] dark:border-[#233B54] bg-[#E1EBF2] dark:bg-[#0C1826] flex items-center justify-between gap-3">
        <span className="font-body text-[12px] leading-[17px] text-[#355169] dark:text-[#93AFC6]">
          {statusText}
        </span>
        <span className="font-mono text-[11px] leading-[16px] text-[#0E6F88] dark:text-[#58C4DC] font-medium whitespace-nowrap shrink-0">
          Python 3
        </span>
      </div>
    </section>
  );
}
