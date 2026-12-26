export type IssueKind = 'syntax' | 'logic';

export type IssueFilter = 'all' | IssueKind;

export type SampleKey = 'quiz' | 'cart' | 'temp';

export type ApproachStageKey = 'plan' | 'structure' | 'logic' | 'test';

export interface CodeIssue {
  id: string;
  line: number;
  kind: IssueKind;
  title: string;
  explanation: string;
  original: string;
  replacement: string;
  fullLineFix: string | null;
  removeLine?: boolean;
}

export interface SampleSnippet {
  key: SampleKey;
  label: string;
  icon: string;
  filename: string;
  code: string;
}

export interface MistakeCategoryMeta {
  key: string;
  label: string;
  kind: IssueKind;
  stage: ApproachStageKey;
  watchOut: string;
  howToImprove: string;
  exampleBad: string;
  exampleGood: string;
}

export interface MistakeHistoryEntry {
  key: string;
  count: number;
  resolved: number;
  lastSeen: number;
}

export type MistakeHistoryMap = Record<string, MistakeHistoryEntry>;
