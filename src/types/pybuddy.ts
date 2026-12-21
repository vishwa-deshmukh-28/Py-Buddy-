export type IssueKind = 'syntax' | 'logic';

export type IssueFilter = 'all' | IssueKind;

export type SampleKey = 'quiz' | 'cart' | 'temp';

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
