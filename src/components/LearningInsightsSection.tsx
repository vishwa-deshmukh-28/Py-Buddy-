import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import {
  APPROACH_STAGES,
  buildLearningSummary,
  MISTAKE_CATEGORIES,
} from '../lib/mistakeInsights';
import type {
  ApproachStageKey,
  IssueFilter,
  MistakeHistoryMap,
} from '../types/pybuddy';

interface LearningInsightsSectionProps {
  history: MistakeHistoryMap;
  onResetHistory: () => void;
}

const SOLID_BAR_COLORS = [
  '#0D2137',
  '#1C3D8C',
  '#0E6F88',
  '#125E5B',
  '#1A8A86',
  '#1E7250',
];

const DARK_SOLID_BAR_COLORS = [
  '#3B62C4',
  '#229BB8',
  '#2AB0A6',
  '#1E7F7A',
  '#2E9B6E',
  '#58C4DC',
];

const STAGE_BLOCK_BG: Record<ApproachStageKey, string> = {
  plan: 'bg-[#0D2137] dark:bg-[#193A5C]',
  structure: 'bg-[#1C3D8C] dark:bg-[#3B62C4]',
  logic: 'bg-[#0E6F88] dark:bg-[#229BB8]',
  test: 'bg-[#1E7250] dark:bg-[#2E9B6E]',
};

const STAGE_STATUS_META: Record<
  'focus' | 'practicing' | 'strong',
  { text: string; className: string }
> = {
  focus: {
    text: 'Needs focus',
    className: 'text-[#9E2A3B] dark:text-[#F29EA9] font-semibold',
  },
  practicing: {
    text: 'Practicing',
    className: 'text-[#0E6F88] dark:text-[#58C4DC] font-medium',
  },
  strong: {
    text: 'Looking strong',
    className: 'text-[#1E7250] dark:text-[#5AD29E] font-medium',
  },
};

export function LearningInsightsSection({
  history,
  onResetHistory,
}: LearningInsightsSectionProps) {
  const summary = buildLearningSummary(history);
  const [mistakeFilter, setMistakeFilter] = useState<IssueFilter>('all');
  const [expandedKey, setExpandedKey] = useState<string | null>(() => {
    return summary.rankedMistakes[0]?.meta.key ?? 'missing-quotes';
  });
  const [activeStage, setActiveStage] = useState<ApproachStageKey>(() => {
    if (summary.primaryStruggle === 'syntax') return 'structure';
    if (summary.primaryStruggle === 'logic') return 'logic';
    return 'plan';
  });

  const hasHistory = summary.rankedMistakes.length > 0;

  const starterKeys = [
    'missing-quotes',
    'missing-colon',
    'assign-in-condition',
    'loop-start-index',
    'str-number-concat',
  ];

  const displayedItems = hasHistory
    ? summary.rankedMistakes
    : starterKeys.map((key) => ({
        meta: MISTAKE_CATEGORIES[key],
        count: 0,
        resolved: 0,
        lastSeen: 0,
        sharePercent: 0,
      }));

  const filteredItems =
    mistakeFilter === 'all'
      ? displayedItems
      : displayedItems.filter((item) => item.meta.kind === mistakeFilter);

  const maxCount = Math.max(1, ...summary.rankedMistakes.map((m) => m.count));

  const filterButtons: { key: IssueFilter; label: string }[] = [
    { key: 'all', label: `All (${displayedItems.length})` },
    {
      key: 'syntax',
      label: `Syntax (${displayedItems.filter((i) => i.meta.kind === 'syntax').length})`,
    },
    {
      key: 'logic',
      label: `Logic (${displayedItems.filter((i) => i.meta.kind === 'logic').length})`,
    },
  ];

  return (
    <section
      id="insights"
      aria-label="Mistake patterns and learning guide"
      className="max-w-[1280px] w-full mx-auto px-6 pb-12 pt-2 flex flex-col gap-6"
    >
      {/* Part 1: Frequent Mistakes to Watch For */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] overflow-hidden"
      >
        <div className="p-5 bg-[#0D2137] dark:bg-[#07101B] text-white border-b border-[#B8CBD9] dark:border-[#233B54] flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1 max-w-2xl">
            <h2 className="font-headline text-[24px] leading-[30px] tracking-[-0.2px] font-semibold text-white text-balance">
              Frequent Mistakes to Watch For
            </h2>
            <p className="font-body text-[14px] leading-[21px] text-[#9CC7D8]">
              {hasHistory
                ? 'Ranked automatically from your checked code. Select any row to see what to watch for and how to fix the habit.'
                : 'A starter watchlist of common beginner Python traps. Check code above to rank your personal repeat mistakes.'}
            </p>
          </div>

          <div
            className="inline-flex items-center border border-[#284766] rounded-[3px] overflow-hidden"
            role="group"
            aria-label="Filter frequent mistakes"
          >
            {filterButtons.map((btn, idx) => {
              const active = mistakeFilter === btn.key;
              return (
                <button
                  key={btn.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMistakeFilter(btn.key)}
                  className={`px-3 py-1.5 text-[12px] leading-[16px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2AB0A6] ${
                    idx > 0 ? 'border-l border-[#284766]' : ''
                  } ${
                    active
                      ? 'bg-[#1A8A86] text-white'
                      : 'bg-[#122B46] dark:bg-[#0D1A29] text-[#CBE4EF] hover:bg-[#18385A]'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-[#B8CBD9] dark:divide-[#233B54]">
          {filteredItems.length === 0 ? (
            <div className="p-5 font-body text-[14px] text-[#4A6880] dark:text-[#93AFC6]">
              No {mistakeFilter} mistakes recorded yet. Switch to All to review the rest of your watchlist.
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isExpanded = expandedKey === item.meta.key;
              const widthPct = hasHistory
                ? Math.max(8, Math.round((item.count / maxCount) * 100))
                : 0;
              const lightBar = SOLID_BAR_COLORS[idx % SOLID_BAR_COLORS.length];
              const darkBar = DARK_SOLID_BAR_COLORS[idx % DARK_SOLID_BAR_COLORS.length];
              const isSyntax = item.meta.kind === 'syntax';

              return (
                <div key={item.meta.key} className="bg-[#FFFFFF] dark:bg-[#101F30]">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedKey(isExpanded ? null : item.meta.key)
                    }
                    className="w-full px-5 py-4 flex flex-col gap-2.5 text-left hover:bg-[#EBF1F5]/70 dark:hover:bg-[#15283E] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0E6F88]"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <span className="font-mono text-[12px] font-semibold text-[#0E6F88] dark:text-[#58C4DC] tabular-nums shrink-0">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span className="font-title text-[15px] leading-[22px] font-semibold text-[#0D2137] dark:text-[#E4EDF4]">
                            {item.meta.label}
                          </span>
                        </div>
                        <div className="pl-7 flex flex-wrap items-center gap-2 text-[12px] text-[#4A6880] dark:text-[#93AFC6]">
                          <span
                            className={
                              isSyntax
                                ? 'text-[#1C3D8C] dark:text-[#7DA2F5] font-medium'
                                : 'text-[#125E5B] dark:text-[#5AD0C8] font-medium'
                            }
                          >
                            {isSyntax ? 'Syntax pattern' : 'Logic pattern'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {hasHistory ? `${item.count}× flagged` : 'Starter tip'}
                          </span>
                          {hasHistory && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums text-[#1E7250] dark:text-[#5AD29E]">
                                {item.resolved} fixed
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {hasHistory && (
                          <span className="font-mono text-[13px] font-semibold text-[#0D2137] dark:text-[#E4EDF4] tabular-nums">
                            {item.sharePercent}%
                          </span>
                        )}
                        <motion.span
                          animate={{ rotate: isExpanded ? 180 : 0 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="material-symbols-outlined text-[20px] text-[#0E6F88] dark:text-[#58C4DC]"
                          aria-hidden="true"
                        >
                          expand_more
                        </motion.span>
                      </div>
                    </div>

                    {hasHistory && (
                      <div className="pl-7">
                        <div className="h-2.5 w-full rounded-[2px] bg-[#E1EBF2] dark:bg-[#0A1420] overflow-hidden">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: Math.min(1, Math.max(0, widthPct / 100)) }}
                            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                            style={{ transformOrigin: 'left center', backgroundColor: lightBar }}
                            className="h-full w-full dark:hidden"
                          />
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: Math.min(1, Math.max(0, widthPct / 100)) }}
                            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                            style={{ transformOrigin: 'left center', backgroundColor: darkBar }}
                            className="h-full w-full hidden dark:block"
                          />
                        </div>
                      </div>
                    )}
                  </button>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key="details"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="px-5 pb-5 pl-12 flex flex-col gap-3 border-t border-[#E1EBF2] dark:border-[#1B3148] pt-3 bg-[#F4F8FB] dark:bg-[#0C1826]"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="flex flex-col gap-1">
                            <span className="font-label text-[12px] font-semibold text-[#0D2137] dark:text-[#E4EDF4]">
                              What to keep an eye out for
                            </span>
                            <p className="font-body text-[13px] leading-[20px] text-[#355169] dark:text-[#93AFC6]">
                              {item.meta.watchOut}
                            </p>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="font-label text-[12px] font-semibold text-[#125E5B] dark:text-[#5AD0C8]">
                              How to improve
                            </span>
                            <p className="font-body text-[13px] leading-[20px] text-[#355169] dark:text-[#93AFC6]">
                              {item.meta.howToImprove}
                            </p>
                          </div>
                        </div>

                        <div className="rounded-[3px] border border-[#1E3B5A] bg-[#0D2137] dark:bg-[#07101B] px-4 py-3 font-mono text-[12px] leading-[20px] flex flex-col gap-1 overflow-x-auto">
                          <div className="text-[#F4A5B0] whitespace-pre">
                            - {item.meta.exampleBad}
                          </div>
                          <div className="text-[#8FE3BA] whitespace-pre">
                            + {item.meta.exampleGood}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })
          )}
        </div>
      </motion.div>

      {/* Part 2: Learning Summary & 4-Step Code Approach */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 6 cols: Summary & Struggles */}
        <motion.article
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-6 rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] overflow-hidden flex flex-col"
        >
          <div className="p-5 bg-[#1C3D8C] dark:bg-[#142B5E] text-white border-b border-[#B8CBD9] dark:border-[#233B54] flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-[21px] leading-[27px] tracking-[-0.15px] font-semibold text-white text-balance">
                Learning Summary &amp; Next Steps
              </h2>
              <p className="font-body text-[13px] leading-[19px] text-[#C6D8F8]">
                Where you struggle most and how to improve faster.
              </p>
            </div>
            {hasHistory && (
              <button
                type="button"
                onClick={onResetHistory}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] border border-[#4A6FC4] bg-[#153173] text-[12px] font-medium text-white hover:bg-[#0D2137] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AB0A6]"
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  restart_alt
                </span>
                Reset
              </button>
            )}
          </div>

          <div className="p-5 flex flex-col gap-5 flex-1">
            {/* Solid Block Numeric Breakdown */}
            <div className="grid grid-cols-3 border border-[#B8CBD9] dark:border-[#233B54] rounded-[3px] divide-x divide-[#B8CBD9] dark:divide-[#233B54] bg-[#F4F8FB] dark:bg-[#0C1826]">
              <div className="p-3 flex flex-col gap-0.5">
                <span className="font-body text-[11px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
                  Mistakes logged
                </span>
                <span className="font-mono text-[22px] leading-[28px] font-semibold text-[#0D2137] dark:text-[#E4EDF4] tabular-nums">
                  {summary.totalOccurrences}
                </span>
              </div>
              <div className="p-3 flex flex-col gap-0.5">
                <span className="font-body text-[11px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
                  Syntax / Logic
                </span>
                <span className="font-mono text-[20px] leading-[28px] font-semibold tabular-nums">
                  <span className="text-[#1C3D8C] dark:text-[#7DA2F5]">{summary.syntaxCount}</span>
                  <span className="text-[#7896AE] mx-1 font-normal">/</span>
                  <span className="text-[#125E5B] dark:text-[#5AD0C8]">{summary.logicCount}</span>
                </span>
              </div>
              <div className="p-3 flex flex-col gap-0.5">
                <span className="font-body text-[11px] font-medium text-[#4A6880] dark:text-[#93AFC6]">
                  Fix rate
                </span>
                <span className="font-mono text-[22px] leading-[28px] font-semibold text-[#1E7250] dark:text-[#5AD29E] tabular-nums">
                  {summary.resolveRate}%
                </span>
              </div>
            </div>

            {/* Flat Block Ratio Bar */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[12px] font-semibold">
                <span className="text-[#1C3D8C] dark:text-[#7DA2F5] tabular-nums">
                  Syntax {summary.syntaxPercent}%
                </span>
                <span className="text-[#125E5B] dark:text-[#5AD0C8] tabular-nums">
                  Logic {summary.logicPercent}%
                </span>
              </div>
              <div className="h-3.5 w-full rounded-[2px] bg-[#E1EBF2] dark:bg-[#0A1420] overflow-hidden flex">
                {summary.totalOccurrences === 0 ? (
                  <div className="h-full w-full grid grid-cols-4">
                    <div className="bg-[#0D2137]" />
                    <div className="bg-[#1C3D8C]" />
                    <div className="bg-[#0E6F88]" />
                    <div className="bg-[#1E7250]" />
                  </div>
                ) : (
                  <>
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: summary.syntaxPercent / 100 }}
                      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      style={{ transformOrigin: 'left center' }}
                      className="h-full bg-[#1C3D8C] dark:bg-[#3B62C4]"
                    />
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: summary.logicPercent / 100 }}
                      transition={{ duration: 0.4, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                      style={{ transformOrigin: 'right center' }}
                      className="h-full bg-[#125E5B] dark:bg-[#2AB0A6] flex-1"
                    />
                  </>
                )}
              </div>
            </div>

            {/* Diagnosis */}
            <div className="rounded-[3px] bg-[#E1EBF2] dark:bg-[#0C1826] border border-[#B8CBD9] dark:border-[#233B54] p-4 flex flex-col gap-1.5">
              <h3 className="font-title text-[15px] leading-[21px] font-semibold text-[#0D2137] dark:text-[#E4EDF4]">
                {summary.struggleHeadline}
              </h3>
              <p className="font-body text-[13px] leading-[20px] text-[#355169] dark:text-[#93AFC6]">
                {summary.struggleDetail}
              </p>
            </div>

            {/* Improvement tips */}
            <div className="flex flex-col gap-2.5">
              <h3 className="font-title text-[14px] leading-[20px] font-semibold text-[#0D2137] dark:text-[#E4EDF4]">
                Recommended focus to improve
              </h3>
              <ol className="flex flex-col gap-2.5">
                {summary.improvementTips.map((tip, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-3 font-body text-[13px] leading-[20px] text-[#355169] dark:text-[#93AFC6]"
                  >
                    <span className="font-mono text-[11px] font-semibold bg-[#125E5B] dark:bg-[#1E7F7A] text-white px-1.5 py-0.5 rounded-[2px] tabular-nums mt-0.5 shrink-0">
                      0{index + 1}
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </motion.article>

        {/* Right 6 cols: How to Approach Python Code */}
        <motion.article
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-6 rounded-[4px] border border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] overflow-hidden flex flex-col"
        >
          <div className="p-5 bg-[#125E5B] dark:bg-[#0F3D3C] text-white border-b border-[#B8CBD9] dark:border-[#233B54] flex flex-col gap-1">
            <h2 className="font-headline text-[21px] leading-[27px] tracking-[-0.15px] font-semibold text-white text-balance">
              How to Approach Any Python Program
            </h2>
            <p className="font-body text-[13px] leading-[19px] text-[#C8EAE3]">
              A 4-step workflow linked directly to your tracked mistakes.
            </p>
          </div>

          <div className="p-4 flex flex-col gap-2.5 flex-1">
            {APPROACH_STAGES.map((stage) => {
              const isOpen = activeStage === stage.key;
              const statusMeta = summary.stageStatus[stage.key];
              const badge = STAGE_STATUS_META[statusMeta.status];

              return (
                <div
                  key={stage.key}
                  className={`rounded-[3px] border transition-colors duration-150 overflow-hidden ${
                    isOpen
                      ? 'border-[#0E6F88] dark:border-[#2AB0A6] bg-[#F4F8FB] dark:bg-[#0C1826]'
                      : 'border-[#B8CBD9] dark:border-[#233B54] bg-[#FFFFFF] dark:bg-[#101F30] hover:border-[#0E6F88]'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setActiveStage(stage.key)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0E6F88]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono text-[12px] font-semibold tabular-nums w-8 h-8 rounded-[3px] flex items-center justify-center shrink-0 text-white ${STAGE_BLOCK_BG[stage.key]}`}
                      >
                        {stage.number}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="font-title text-[15px] leading-[21px] font-semibold text-[#0D2137] dark:text-[#E4EDF4] truncate">
                          {stage.title}
                        </span>
                        <span className="text-[12px] text-[#4A6880] dark:text-[#93AFC6] flex items-center gap-1.5">
                          <span className={badge.className}>{badge.text}</span>
                          {statusMeta.issuesSeen > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {statusMeta.issuesSeen} flagged
                              </span>
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    <motion.span
                      animate={{ rotate: isOpen ? 180 : 0 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="material-symbols-outlined text-[20px] text-[#0E6F88] dark:text-[#58C4DC] shrink-0"
                      aria-hidden="true"
                    >
                      expand_more
                    </motion.span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        key="stage-body"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="px-4 pb-4 pt-1 flex flex-col gap-2.5 border-t border-[#E1EBF2] dark:border-[#1B3148]"
                      >
                        <p className="font-body text-[13px] leading-[20px] text-[#355169] dark:text-[#93AFC6]">
                          {stage.summary}
                        </p>
                        <ul className="flex flex-col gap-1.5">
                          {stage.checklist.map((point, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2 font-body text-[13px] leading-[19px] text-[#0D2137] dark:text-[#E4EDF4]"
                            >
                              <span
                                className="material-symbols-outlined text-[16px] text-[#1E7250] dark:text-[#5AD29E] shrink-0 mt-0.5"
                                aria-hidden="true"
                              >
                                check_circle
                              </span>
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </motion.article>
      </div>
    </section>
  );
}
