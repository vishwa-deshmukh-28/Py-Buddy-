interface PracticeTallyProps {
  practicedCount: number;
  resolvedCount: number;
}

function formatDigits(num: number): string[] {
  return String(Math.min(999, Math.max(0, num)))
    .padStart(3, '0')
    .split('');
}

export function PracticeTally({
  practicedCount,
  resolvedCount,
}: PracticeTallyProps) {
  const practicedDigits = formatDigits(practicedCount);
  const resolvedDigits = formatDigits(resolvedCount);

  return (
    <section
      aria-label="Practice tally"
      className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-3 grid grid-cols-2 gap-3"
    >
      <div className="rounded-[6px] border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex flex-col min-w-0">
          <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium text-light-on-surface-variant">
            Codes practiced
          </span>
          <span className="font-body text-[13px] leading-[18px] text-light-on-surface">
            Session tally
          </span>
        </div>
        <div
          aria-live="polite"
          aria-label={`Codes practiced count: ${practicedCount}`}
          className="flex items-center gap-1 shrink-0"
        >
          {practicedDigits.map((digit, index) => (
            <span
              key={index}
              className="rounded-[4px] border border-light-outline-variant bg-light-surface-container px-1.5 py-0.5 font-mono text-[16px] leading-[22px] font-semibold text-light-primary tabular-nums"
            >
              {digit}
            </span>
          ))}
        </div>
      </div>

      <div className="rounded-[6px] border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex flex-col min-w-0">
          <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium text-light-on-surface-variant">
            Errors resolved
          </span>
          <span className="font-body text-[13px] leading-[18px] text-light-on-surface">
            Fixes applied
          </span>
        </div>
        <div
          aria-live="polite"
          aria-label={`Errors resolved count: ${resolvedCount}`}
          className="flex items-center gap-1 shrink-0"
        >
          {resolvedDigits.map((digit, index) => (
            <span
              key={index}
              className="rounded-[4px] border border-light-outline-variant bg-light-surface-container px-1.5 py-0.5 font-mono text-[16px] leading-[22px] font-semibold text-light-secondary tabular-nums"
            >
              {digit}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
