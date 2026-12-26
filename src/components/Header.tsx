import { motion } from 'motion/react';
import { SAMPLES } from '../data/samples';
import type { SampleKey } from '../types/pybuddy';

interface HeaderProps {
  activeSample: SampleKey | null;
  theme: 'light' | 'dark';
  isSignedIn: boolean;
  userLabel: string | null;
  onOpenAccount: () => void;
  onToggleTheme: () => void;
  onLoadSample: (key: SampleKey) => void;
  onCheckCode: () => void;
}

export function Header({
  activeSample,
  theme,
  isSignedIn,
  userLabel,
  onOpenAccount,
  onToggleTheme,
  onLoadSample,
  onCheckCode,
}: HeaderProps) {
  return (
    <header className="bg-[#0D2137] dark:bg-[#07101B] text-[#F1F6FA] border-b-2 border-[#1C3D8C] dark:border-[#233B54]">
      <div className="max-w-[1280px] mx-auto px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
        {/* Brand Block */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-9 h-9 rounded-[4px] bg-[#1C3D8C] dark:bg-[#1E7F7A] text-[#F1F6FA] border border-[#2AB0A6]/40 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              terminal
            </span>
          </div>
          <div className="flex flex-col">
            <h1 className="font-headline text-[20px] leading-[24px] tracking-[-0.1px] font-semibold text-white whitespace-nowrap">
              PyBuddy
            </h1>
            <p className="font-body text-[12px] leading-[16px] text-[#9CC7D8] whitespace-nowrap">
              Python syntax &amp; logic workbook
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="#insights"
            className="hidden md:inline-flex items-center px-2.5 py-1.5 text-[12px] font-medium text-[#A9DCE5] hover:text-white underline-offset-4 hover:underline transition-colors duration-150 whitespace-nowrap shrink-0 mr-1"
          >
            Mistake Guide
          </a>

          <div
            className="inline-flex items-center border border-[#284766] rounded-[4px] overflow-hidden"
            role="group"
            aria-label="Sample programs"
          >
            {SAMPLES.map((sample, idx) => {
              const isSelected = activeSample === sample.key;
              return (
                <button
                  key={sample.key}
                  type="button"
                  onClick={() => onLoadSample(sample.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] leading-[16px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2AB0A6] ${
                    idx > 0 ? 'border-l border-[#284766]' : ''
                  } ${
                    isSelected
                      ? 'bg-[#0E6F88] text-white'
                      : 'bg-[#122B46] dark:bg-[#0D1A29] text-[#CBE4EF] hover:bg-[#18385A] dark:hover:bg-[#14273D]'
                  }`}
                >
                  <span className="font-label">{sample.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#284766] bg-[#122B46] dark:bg-[#0D1A29] text-[#CBE4EF] hover:bg-[#18385A] dark:hover:bg-[#14273D] hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6]"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {theme === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
            <span className="font-label text-[12px] leading-[16px] font-medium hidden sm:inline">
              {theme === 'dark' ? 'Light' : 'Dark'}
            </span>
          </button>

          <button
            id="account-btn"
            type="button"
            onClick={onOpenAccount}
            aria-label={isSignedIn ? 'Open profile and saved snippets' : 'Sign in with Google'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6] ${
              isSignedIn
                ? 'border-[#2AB0A6]/70 bg-[#125E5B] text-white hover:bg-[#1A8A86]'
                : 'border-[#284766] bg-[#122B46] dark:bg-[#0D1A29] text-[#CBE4EF] hover:bg-[#18385A] dark:hover:bg-[#14273D] hover:text-white'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {isSignedIn ? 'verified_user' : 'account_circle'}
            </span>
            <span className="font-label text-[12px] leading-[16px] font-medium">
              {isSignedIn ? userLabel || 'Profile' : 'Sign In'}
            </span>
          </button>

          <motion.button
            id="check-code-btn"
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onCheckCode}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-[4px] bg-[#1E7250] hover:bg-[#185C40] text-white border border-[#2E9B6E]/60 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              play_arrow
            </span>
            <span className="font-label text-[13px] leading-[18px] font-medium">
              Check Code
            </span>
          </motion.button>
        </div>
      </div>
    </header>
  );
}
