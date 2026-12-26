import type {
  ApproachStageKey,
  CodeIssue,
  MistakeCategoryMeta,
  MistakeHistoryMap,
} from '../types/pybuddy';

export const MISTAKE_CATEGORIES: Record<string, MistakeCategoryMeta> = {
  'missing-quotes': {
    key: 'missing-quotes',
    label: 'Missing or mismatched quotes',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'Plain words inside print() or variables must be wrapped in matching quotation marks ("..." or \'...\'). Leaving quotes off makes Python treat text as variable names.',
    howToImprove:
      'Before hitting run, scan every piece of text you want to display and verify it starts and ends with the exact same quote symbol.',
    exampleBad: 'print(hello world)',
    exampleGood: 'print("hello world")',
  },
  'missing-colon': {
    key: 'missing-colon',
    label: 'Missing colon (:) on block headers',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'Every if, elif, else, for, while, and def line in Python must end with a colon to introduce the indented code block below it.',
    howToImprove:
      'Build the muscle memory of typing the colon immediately whenever you type if, for, while, or def, before pressing Enter.',
    exampleBad: 'for i in range(len(scores))',
    exampleGood: 'for i in range(len(scores)):',
  },
  'assign-in-condition': {
    key: 'assign-in-condition',
    label: 'Using "=" instead of "==" in conditions',
    kind: 'syntax',
    stage: 'logic',
    watchOut:
      'A single = assigns a value to a variable, whereas == compares two values. Mixing them up inside if/elif/while causes an immediate syntax error.',
    howToImprove:
      'Read conditions out loud as "is equal to." Whenever you ask a question in code, reach for double equals (==).',
    exampleBad: 'if total = 45:',
    exampleGood: 'if total == 45:',
  },
  'python2-print': {
    key: 'python2-print',
    label: 'Missing parentheses in print()',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'In Python 3, print is a function rather than a statement, so everything you want to display must sit inside parentheses.',
    howToImprove:
      'Type print() with both parentheses first, then move your cursor inside to add the message or variable.',
    exampleBad: 'print "Great job!"',
    exampleGood: 'print("Great job!")',
  },
  'print-case': {
    key: 'print-case',
    label: 'Wrong capitalization on print()',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'Python is strictly case-sensitive: print works, while Print or PRINT fails with a NameError or syntax issue.',
    howToImprove:
      'Keep built-in function names and keywords lowercase, except for True, False, and None which start with capital letters.',
    exampleBad: 'Print("Hello")',
    exampleGood: 'print("Hello")',
  },
  'elif-syntax': {
    key: 'elif-syntax',
    label: 'Writing "else if" instead of "elif"',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'Unlike JavaScript or C, Python merges "else if" into a single keyword: elif.',
    howToImprove:
      'Whenever you chain multiple conditions in Python, use if → elif → else.',
    exampleBad: 'else if result > 90:',
    exampleGood: 'elif result > 90:',
  },
  'unbalanced-delimiters': {
    key: 'unbalanced-delimiters',
    label: 'Unclosed or extra brackets & parentheses',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'Nested calls like print(len(scores)) or lists like [1, 2, 3 make it easy to drop or duplicate a closing ), ], or }.',
    howToImprove:
      'Always type pairs together — (), [], {} — and count opening vs. closing symbols from the inside out.',
    exampleBad: 'nums = [1, 2, 3',
    exampleGood: 'nums = [1, 2, 3]',
  },
  'foreign-operators': {
    key: 'foreign-operators',
    label: 'Using non-Python operators or semicolons',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'Habits from JavaScript/C/Java like &&, ||, ===, !==, true/false/null, or trailing ; cause syntax errors in Python.',
    howToImprove:
      'Think in plain English keywords in Python: and, or, not, True, False, None, and let line breaks end statements.',
    exampleBad: 'if a === 1 && b;',
    exampleGood: 'if a == 1 and b:',
  },
  'reversed-comparison': {
    key: 'reversed-comparison',
    label: 'Reversed comparison operator (=< / =>)',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'Comparison operators always put the angle bracket first (<= or >=), never the equals sign first.',
    howToImprove:
      'Read it in the same order you speak it: "less than or equal" (< then =), "greater than or equal" (> then =).',
    exampleBad: 'if score => 90:',
    exampleGood: 'if score >= 90:',
  },
  'loop-start-index': {
    key: 'loop-start-index',
    label: 'Off-by-one loop skipping index 0',
    kind: 'logic',
    stage: 'logic',
    watchOut:
      'Python lists are 0-indexed. Using range(1, len(items)) silently skips the very first element and gives wrong totals or averages.',
    howToImprove:
      'Default to `for item in items:` when you only need values, or `range(len(items))` when you need the index.',
    exampleBad: 'for i in range(1, len(scores)):',
    exampleGood: 'for i in range(len(scores)):',
  },
  'accumulator-reset': {
    key: 'accumulator-reset',
    label: 'Resetting a total/counter inside a loop',
    kind: 'logic',
    stage: 'logic',
    watchOut:
      'Setting total = 0 inside a loop wipes out previous progress on every iteration, leaving only the last value at the end.',
    howToImprove:
      'Always initialize accumulators (total, count, sum) once directly *before* the loop starts, never inside it.',
    exampleBad: 'for x in nums:\n    total = 0',
    exampleGood: 'total = 0\nfor x in nums:',
  },
  'is-vs-equals': {
    key: 'is-vs-equals',
    label: 'Comparing values with "is" instead of "=="',
    kind: 'logic',
    stage: 'logic',
    watchOut:
      '"is" checks object identity in memory rather than whether two numbers or strings have the same value.',
    howToImprove:
      'Reserve "is" strictly for None (e.g. `x is None`), and always use "==" to compare numbers, strings, or lists.',
    exampleBad: 'if result is 68:',
    exampleGood: 'if result == 68:',
  },
  'str-number-concat': {
    key: 'str-number-concat',
    label: 'Joining text and numbers with "+"',
    kind: 'logic',
    stage: 'test',
    watchOut:
      'Python raises a TypeError if you concatenate a string and a number directly with +. Both sides must be text.',
    howToImprove:
      'Wrap numbers in str(...) when using +, or switch to f-strings like f"Average: {average}" for cleaner output.',
    exampleBad: 'print("Average: " + average)',
    exampleGood: 'print("Average: " + str(average))',
  },
  'operator-precedence': {
    key: 'operator-precedence',
    label: 'Order-of-operations bug in math formulas',
    kind: 'logic',
    stage: 'logic',
    watchOut:
      'Multiplication and division run before addition and subtraction, so missing parentheses change your final result.',
    howToImprove:
      'Whenever you combine +/− with */÷, add explicit parentheses around the calculation you want performed first.',
    exampleBad: 'total - discount / 2',
    exampleGood: '(total - discount) / 2',
  },
  'undefined-variable': {
    key: 'undefined-variable',
    label: 'Using an undefined variable name',
    kind: 'logic',
    stage: 'test',
    watchOut:
      'A typo in a variable name, using it before assigning it, or forgetting quotes around a word triggers a NameError at runtime.',
    howToImprove:
      'Check spelling and capitalization carefully, and verify every variable is assigned a value above the line that reads it.',
    exampleBad: 'print(score_total)',
    exampleGood: 'score_total = 0\nprint(score_total)',
  },
  'zero-division': {
    key: 'zero-division',
    label: 'Dividing by zero at runtime',
    kind: 'logic',
    stage: 'test',
    watchOut:
      'If a divisor can become 0 (such as an empty list length or zero variable), Python stops with a ZeroDivisionError.',
    howToImprove:
      'Guard divisions with `if count > 0:` when the denominator comes from data that could be empty or zero.',
    exampleBad: 'avg = total / len(scores)',
    exampleGood: 'avg = total / len(scores) if scores else 0',
  },
  'indentation-or-syntax': {
    key: 'indentation-or-syntax',
    label: 'Indentation & general syntax slips',
    kind: 'syntax',
    stage: 'structure',
    watchOut:
      'Inconsistent spaces or missing punctuation prevent Python from parsing the code block before it can even start running.',
    howToImprove:
      'Use 4 spaces consistently per indent level and verify every line inside a block lines up cleanly with its neighbors.',
    exampleBad: 'if True:\nprint("hi")',
    exampleGood: 'if True:\n    print("hi")',
  },
};

export interface ApproachStageInfo {
  key: ApproachStageKey;
  number: string;
  title: string;
  summary: string;
  checklist: string[];
  accentColor: 'navy' | 'ultramarine' | 'teal' | 'emerald';
}

export const APPROACH_STAGES: ApproachStageInfo[] = [
  {
    key: 'plan',
    number: '01',
    title: 'Understand & plan before typing',
    summary:
      'State the inputs, the calculation, and the exact output in plain English before writing a single line of Python.',
    checklist: [
      'Write down what data you start with (lists, numbers, strings).',
      'Break the goal into 2–4 small steps (setup → loop/process → print result).',
      'Pick clear, consistent variable names so typos are easier to spot.',
    ],
    accentColor: 'navy',
  },
  {
    key: 'structure',
    number: '02',
    title: 'Write clean structure & syntax',
    summary:
      'Focus on Python grammar first: matching quotes, colons on headers, balanced brackets, and consistent 4-space indentation.',
    checklist: [
      'Close every (, [, {, and quote mark as soon as you open it.',
      'End every if, elif, else, for, while, and def line with a colon (:).',
      'Stick to Python keywords: elif, and, or, True, False, None — no semicolons.',
    ],
    accentColor: 'ultramarine',
  },
  {
    key: 'logic',
    number: '03',
    title: 'Trace logic & data step by step',
    summary:
      'Pretend you are Python executing each line on paper to catch silent bugs that do not crash the program.',
    checklist: [
      'Initialize totals and counters outside loops so they do not reset.',
      'Remember Python lists start at index 0 — prefer `for x in items:` or `range(len(items))`.',
      'Use `==` to compare values and parentheses to make math precedence explicit.',
    ],
    accentColor: 'teal',
  },
  {
    key: 'test',
    number: '04',
    title: 'Test edge cases & read output',
    summary:
      'Run the corrected code, inspect every printed line against your expectation, and guard against runtime traps.',
    checklist: [
      'Convert numbers with `str()` (or use f-strings) before combining them with text.',
      'Test edge inputs like 0, empty lists, or boundary values (e.g., exactly 90).',
      'Read error messages from bottom to top — the line number tells you where to look first.',
    ],
    accentColor: 'emerald',
  },
];

export function getMistakeCategoryKey(issue: CodeIssue): string {
  const id = issue.id;
  if (
    id.includes('print-quotes') ||
    id.endsWith('-quote') ||
    id.includes('runtime-name-quote') ||
    id.includes('fstring')
  ) {
    return 'missing-quotes';
  }
  if (id.endsWith('-colon')) return 'missing-colon';
  if (id.endsWith('-eq')) return 'assign-in-condition';
  if (id.endsWith('-print-case')) return 'print-case';
  if (id.endsWith('-print')) return 'python2-print';
  if (id.endsWith('-elif')) return 'elif-syntax';
  if (
    id.endsWith('-paren') ||
    id.endsWith('-extra-paren') ||
    id.endsWith('-bracket') ||
    id.endsWith('-extra-bracket') ||
    id.endsWith('-brace') ||
    id.endsWith('-extra-brace') ||
    id.includes('extra-delim') ||
    id.includes('mismatch-delim') ||
    id.includes('unclosed-delim')
  ) {
    return 'unbalanced-delimiters';
  }
  if (
    id.endsWith('-strict-eq') ||
    id.endsWith('-bool-op') ||
    id.endsWith('-semicolon') ||
    id.endsWith('-literal') ||
    id.endsWith('-inc-dec') ||
    id.endsWith('-py2-except')
  ) {
    return 'foreign-operators';
  }
  if (id.endsWith('-cmp-order')) return 'reversed-comparison';
  if (id.endsWith('-range')) return 'loop-start-index';
  if (id.endsWith('-reset')) return 'accumulator-reset';
  if (id.endsWith('-is') || id.endsWith('-none-eq')) return 'is-vs-equals';
  if (id.endsWith('-concat') || id.endsWith('-rev-concat')) return 'str-number-concat';
  if (id.endsWith('-precedence')) return 'operator-precedence';
  if (id.includes('runtime-name')) return 'undefined-variable';
  if (id.includes('runtime-zero-div')) return 'zero-division';
  if (
    id.endsWith('-inplace-assign') ||
    id.endsWith('-mutable-default') ||
    id.endsWith('-dup-dict-key') ||
    id.endsWith('-unreachable')
  ) {
    return 'accumulator-reset';
  }
  return 'indentation-or-syntax';
}

export function getMistakeCategory(issue: CodeIssue): MistakeCategoryMeta {
  const key = getMistakeCategoryKey(issue);
  return MISTAKE_CATEGORIES[key] ?? MISTAKE_CATEGORIES['indentation-or-syntax'];
}

function safeBaseHistory(prev: MistakeHistoryMap): MistakeHistoryMap {
  if (!prev || typeof prev !== 'object' || Array.isArray(prev)) return {};
  const clean: MistakeHistoryMap = {};
  for (const [k, v] of Object.entries(prev)) {
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      typeof v.key === 'string' &&
      Number.isFinite(v.count) &&
      v.count >= 0 &&
      Number.isFinite(v.resolved) &&
      v.resolved >= 0
    ) {
      clean[k] = {
        key: v.key,
        count: v.count,
        resolved: v.resolved,
        lastSeen: Number.isFinite(v.lastSeen) ? v.lastSeen : Date.now(),
      };
    }
  }
  return clean;
}

export function recordIssuesInHistory(
  prev: MistakeHistoryMap,
  issues: CodeIssue[]
): MistakeHistoryMap {
  if (issues.length === 0) return prev;
  const now = Date.now();
  const next: MistakeHistoryMap = safeBaseHistory(prev);

  for (const issue of issues) {
    const key = getMistakeCategoryKey(issue);
    const existing = next[key];
    if (existing) {
      next[key] = {
        ...existing,
        count: existing.count + 1,
        lastSeen: now,
      };
    } else {
      next[key] = {
        key,
        count: 1,
        resolved: 0,
        lastSeen: now,
      };
    }
  }
  return next;
}

export function resolveIssuesInHistory(
  prev: MistakeHistoryMap,
  resolvedIssues: CodeIssue[]
): MistakeHistoryMap {
  if (resolvedIssues.length === 0) return prev;
  const next: MistakeHistoryMap = safeBaseHistory(prev);

  for (const issue of resolvedIssues) {
    const key = getMistakeCategoryKey(issue);
    const existing = next[key];
    if (existing) {
      next[key] = {
        ...existing,
        resolved: existing.resolved + 1,
      };
    } else {
      next[key] = {
        key,
        count: 1,
        resolved: 1,
        lastSeen: Date.now(),
      };
    }
  }
  return next;
}

export interface RankedMistake {
  meta: MistakeCategoryMeta;
  count: number;
  resolved: number;
  lastSeen: number;
  sharePercent: number;
}

export interface LearningSummary {
  totalOccurrences: number;
  totalResolved: number;
  syntaxCount: number;
  logicCount: number;
  syntaxPercent: number;
  logicPercent: number;
  resolveRate: number;
  rankedMistakes: RankedMistake[];
  primaryStruggle: 'syntax' | 'logic' | 'balanced' | 'none';
  struggleHeadline: string;
  struggleDetail: string;
  improvementTips: string[];
  stageStatus: Record<ApproachStageKey, { issuesSeen: number; status: 'focus' | 'practicing' | 'strong' }>;
}

export function buildLearningSummary(history: MistakeHistoryMap): LearningSummary {
  const safeHistory = safeBaseHistory(history);
  const entries = Object.values(safeHistory).filter(
    (e) => e.count > 0 && Boolean(MISTAKE_CATEGORIES[e.key])
  );
  const totalOccurrences = entries.reduce((sum, e) => sum + e.count, 0);
  const totalResolved = entries.reduce((sum, e) => sum + Math.min(e.resolved, e.count), 0);

  let syntaxCount = 0;
  let logicCount = 0;
  const stageCounts: Record<ApproachStageKey, number> = {
    plan: 0,
    structure: 0,
    logic: 0,
    test: 0,
  };

  for (const entry of entries) {
    const meta = MISTAKE_CATEGORIES[entry.key];
    if (meta.kind === 'syntax') syntaxCount += entry.count;
    else logicCount += entry.count;
    stageCounts[meta.stage] += entry.count;
  }

  const rankedMistakes: RankedMistake[] = entries
    .map((entry) => ({
      meta: MISTAKE_CATEGORIES[entry.key],
      count: entry.count,
      resolved: entry.resolved,
      lastSeen: entry.lastSeen,
      sharePercent:
        totalOccurrences > 0 ? Math.round((entry.count / totalOccurrences) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen);

  const syntaxPercent =
    totalOccurrences > 0 ? Math.round((syntaxCount / totalOccurrences) * 100) : 0;
  const logicPercent = totalOccurrences > 0 ? 100 - syntaxPercent : 0;
  const resolveRate =
    totalOccurrences > 0 ? Math.min(100, Math.round((totalResolved / totalOccurrences) * 100)) : 0;

  let primaryStruggle: LearningSummary['primaryStruggle'] = 'none';
  let struggleHeadline = 'Check a snippet to start tracking your habits';
  let struggleDetail =
    'As you test code and apply fixes, PyBuddy automatically maps the exact Python mistakes you run into most often and turns them into a personalized improvement plan.';

  if (totalOccurrences > 0) {
    const top = rankedMistakes[0];
    if (syntaxCount > logicCount + 1) {
      primaryStruggle = 'syntax';
      struggleHeadline = 'Python grammar & punctuation need the most attention';
      struggleDetail = `${syntaxPercent}% of your flagged issues are syntax errors, led by "${top.meta.label}". Slowing down to pair quotes, brackets, and colons before running will immediately cut most errors.`;
    } else if (logicCount > syntaxCount + 1) {
      primaryStruggle = 'logic';
      struggleHeadline = 'Program logic & data types are your main growth area';
      struggleDetail = `${logicPercent}% of your flagged issues are logic errors, led by "${top.meta.label}". Tracing values step by step through loops and print expressions will catch these silently wrong results.`;
    } else {
      primaryStruggle = 'balanced';
      struggleHeadline = 'Balanced mix of syntax and logic slips';
      struggleDetail = `You encounter both syntax (${syntaxPercent}%) and logic (${logicPercent}%) mistakes at a similar pace, with "${top.meta.label}" appearing most often. Tightening structure and dry-running loops together will level you up fastest.`;
    }
  }

  const improvementTips: string[] = [];
  if (rankedMistakes.length > 0) {
    for (const item of rankedMistakes.slice(0, 3)) {
      improvementTips.push(item.meta.howToImprove);
    }
  } else {
    improvementTips.push(
      'Load one of the sample scripts above or paste your own Python code to uncover your repeat patterns.',
      'Fix errors one card at a time instead of clicking Fix All immediately so you build recall.',
      'Once your code runs cleanly, tweak an input value and predict the new output before running again.'
    );
  }

  const maxStage = Math.max(stageCounts.plan, stageCounts.structure, stageCounts.logic, stageCounts.test);
  const stageStatus = (['plan', 'structure', 'logic', 'test'] as ApproachStageKey[]).reduce(
    (acc, key) => {
      const seen = stageCounts[key];
      let status: 'focus' | 'practicing' | 'strong' = 'strong';
      if (totalOccurrences === 0) {
        status = 'practicing';
      } else if (seen > 0 && seen === maxStage) {
        status = 'focus';
      } else if (seen > 0) {
        status = 'practicing';
      }
      acc[key] = { issuesSeen: seen, status };
      return acc;
    },
    {} as LearningSummary['stageStatus']
  );

  return {
    totalOccurrences,
    totalResolved,
    syntaxCount,
    logicCount,
    syntaxPercent,
    logicPercent,
    resolveRate,
    rankedMistakes,
    primaryStruggle,
    struggleHeadline,
    struggleDetail,
    improvementTips,
    stageStatus,
  };
}
