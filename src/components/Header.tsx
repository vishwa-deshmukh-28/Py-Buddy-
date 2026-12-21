import { SAMPLES } from '../data/samples';
import type { SampleKey } from '../types/pybuddy';

interface HeaderProps {
  activeSample: SampleKey | null;
  onLoadSample: (key: SampleKey) => void;
  onCheckCode: () => void;
}

export function Header({ activeSample, onLoadSample, onCheckCode }: HeaderProps) {
  return (
    <header className="border-b border-light-outline-variant bg-light-surface-container-lowest">
      <div className="max-w-[1280px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              terminal
            </span>
          </div>
          <div className="flex flex-col">
            <h1 className="font-headline text-[20px] leading-[26px] tracking-[-0.1px] font-semibold text-light-on-surface">
              PyBuddy
            </h1>
            <p className="font-body text-[13px] leading-[18px] text-light-on-surface-variant">
              Line-by-line Python syntax &amp; logic tutor
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium text-light-on-surface-variant mr-1 whitespace-nowrap">
            Try a sample:
          </span>

          {SAMPLES.map((sample) => {
            const isSelected = activeSample === sample.key;
            return (
              <button
                key={sample.key}
                type="button"
                onClick={() => onLoadSample(sample.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border transition-colors duration-120 ease-out whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 ${
                  isSelected
                    ? 'border-light-primary bg-light-surface-variant/60 text-light-on-surface'
                    : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container'
                }`}
              >
                <span
                  className="material-symbols-outlined text-[16px] text-light-primary"
                  aria-hidden="true"
                >
                  {sample.icon}
                </span>
                <span className="font-label text-[12px] leading-[16px] tracking-[0.2px] font-medium">
                  {sample.label}
                </span>
              </button>
            );
          })}

          <button
            id="check-code-btn"
            type="button"
            onClick={onCheckCode}
            className="ml-2 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[6px] bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              play_arrow
            </span>
            <span className="font-label text-[14px] leading-[20px] tracking-[0.1px] font-medium">
              Check Code
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
