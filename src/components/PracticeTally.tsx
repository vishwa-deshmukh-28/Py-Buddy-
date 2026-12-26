import { AnimatePresence, motion } from 'motion/react';

interface PracticeTallyProps {
  practicedCount: number;
  resolvedCount: number;
}

function formatDigits(num: number): string[] {
  return String(Math.min(999, Math.max(0, num)))
    .padStart(3, '0')
    .split('');
}

function AnimatedDigit({ digit, colorClass }: { digit: string; colorClass: string }) {
  return (
    <span className="rounded-[2px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#EBF1F5] dark:bg-[#0A1420] px-1.5 py-0.5 font-mono text-[15px] leading-[22px] font-semibold tabular-nums overflow-hidden inline-flex items-center justify-center min-w-[23px]">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={digit}
          initial={{ y: -8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 8, opacity: 0 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className={colorClass}
        >
          {digit}
        </motion.span>
      </AnimatePresence>
    </span>
  );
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
      className="rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] grid grid-cols-2 divide-x divide-[#B8CBD9] dark:divide-[#233B54] overflow-hidden"
    >
      <div className="px-3.5 py-3 flex items-center justify-between gap-2">
        <div className="flex flex-col min-w-0">
          <span className="font-label text-[11px] leading-[15px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
            Practiced
          </span>
          <span className="font-body text-[13px] leading-[18px] font-medium text-[#0D2137] dark:text-[#E4EDF4]">
            Snippets
          </span>
        </div>
        <div
          aria-live="polite"
          aria-label={`Codes practiced count: ${practicedCount}`}
          className="flex items-center gap-1 shrink-0"
        >
          {practicedDigits.map((digit, index) => (
            <AnimatedDigit
              key={index}
              digit={digit}
              colorClass="text-[#1C3D8C] dark:text-[#7DA2F5]"
            />
          ))}
        </div>
      </div>

      <div className="px-3.5 py-3 flex items-center justify-between gap-2">
        <div className="flex flex-col min-w-0">
          <span className="font-label text-[11px] leading-[15px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
            Resolved
          </span>
          <span className="font-body text-[13px] leading-[18px] font-medium text-[#0D2137] dark:text-[#E4EDF4]">
            Fixes
          </span>
        </div>
        <div
          aria-live="polite"
          aria-label={`Errors resolved count: ${resolvedCount}`}
          className="flex items-center gap-1 shrink-0"
        >
          {resolvedDigits.map((digit, index) => (
            <AnimatedDigit
              key={index}
              digit={digit}
              colorClass="text-[#1E7250] dark:text-[#5AD29E]"
            />
          ))}
        </div>
      </div>
    </section>
  );
}
