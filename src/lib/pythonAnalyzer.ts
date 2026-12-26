import type { CodeIssue } from '../types/pybuddy';
import { checkPythonSyntax, type RunResult } from './pythonRunner';

// ============================================================================
// Constants
// ============================================================================

const PYTHON_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await',
  'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except',
  'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is',
  'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try',
  'while', 'with', 'yield', 'match', 'case', 'type',
]);

const PYTHON_BUILTINS = new Set([
  'abs', 'all', 'any', 'ascii', 'bin', 'bool', 'breakpoint', 'bytearray',
  'bytes', 'callable', 'chr', 'classmethod', 'compile', 'complex', 'delattr',
  'dict', 'dir', 'divmod', 'enumerate', 'eval', 'exec', 'filter', 'float',
  'format', 'frozenset', 'getattr', 'globals', 'hasattr', 'hash', 'help',
  'hex', 'id', 'input', 'int', 'isinstance', 'issubclass', 'iter', 'len',
  'list', 'locals', 'map', 'max', 'memoryview', 'min', 'next', 'object',
  'oct', 'open', 'ord', 'pow', 'print', 'property', 'range', 'repr',
  'reversed', 'round', 'set', 'setattr', 'slice', 'sorted', 'staticmethod',
  'str', 'sum', 'super', 'tuple', 'type', 'vars', 'zip',
  'Exception', 'ValueError', 'TypeError', 'KeyError', 'IndexError',
  'NameError', 'ZeroDivisionError', 'AttributeError', 'RuntimeError',
  'FileNotFoundError', 'StopIteration', 'NotImplementedError', 'ImportError',
  'KeyboardInterrupt', 'OSError', 'IOError', 'ArithmeticError',
  '__name__', '__main__', '__file__', '__doc__', 'self', 'cls',
]);

const CAPITALIZED_BUILTINS: Record<string, string> = {
  Print: 'print', PRINT: 'print',
  Input: 'input', INPUT: 'input',
  Len: 'len', LEN: 'len',
  Range: 'range', RANGE: 'range',
  Int: 'int', INT: 'int',
  Str: 'str', STR: 'str',
  Float: 'float', FLOAT: 'float',
  Bool: 'bool', BOOL: 'bool',
  List: 'list', LIST: 'list',
  Dict: 'dict', DICT: 'dict',
  Set: 'set', SET: 'set',
  Tuple: 'tuple', TUPLE: 'tuple',
  Sum: 'sum', SUM: 'sum',
  Max: 'max', MAX: 'max',
  Min: 'min', MIN: 'min',
  Sorted: 'sorted', SORTED: 'sorted',
  Open: 'open', OPEN: 'open',
  Enumerate: 'enumerate',
  Zip: 'zip',
  Abs: 'abs',
  Round: 'round',
  Type: 'type',
};

const KEYWORD_TYPOS: Record<string, { fix: string; label: string }> = {
  whlie: { fix: 'while', label: 'while' },
  wihle: { fix: 'while', label: 'while' },
  fro: { fix: 'for', label: 'for' },
  retrun: { fix: 'return', label: 'return' },
  retun: { fix: 'return', label: 'return' },
  imoprt: { fix: 'import', label: 'import' },
  improt: { fix: 'import', label: 'import' },
  eliff: { fix: 'elif', label: 'elif' },
  esle: { fix: 'else', label: 'else' },
  calss: { fix: 'class', label: 'class' },
  exepct: { fix: 'except', label: 'except' },
  excpet: { fix: 'except', label: 'except' },
  finallly: { fix: 'finally', label: 'finally' },
  function: { fix: 'def', label: 'def' },
  func: { fix: 'def', label: 'def' },
  pritn: { fix: 'print', label: 'print' },
  prnt: { fix: 'print', label: 'print' },
  prnit: { fix: 'print', label: 'print' },
  pirnt: { fix: 'print', label: 'print' },
};

const IN_PLACE_LIST_METHODS = new Set([
  'append', 'sort', 'reverse', 'extend', 'remove', 'clear', 'insert',
]);

// Constructs that our lightweight interpreter cannot execute yet; we still
// statically check them thoroughly, and avoid throwing false parser errors.
const UNSUPPORTED_BY_RUNNER_RE =
  /^\s*(class|try|except|finally|with|import|from|async|match|case|global|nonlocal|del|assert|raise|@)\b|\b(lambda|yield|await)\b/m;

// ============================================================================
// Lexical Scanner (multi-line strings, prefixes, comments, bracket stack)
// ============================================================================

interface UnclosedQuoteInfo {
  quote: '"' | "'";
  startIdx: number;
}

interface DelimOpen {
  ch: '(' | '[' | '{';
  line: number;
  col: number;
}

interface FStringIssue {
  kind: 'unclosed-brace' | 'extra-brace' | 'empty-expr';
  message: string;
}

interface ScannedLine {
  lineNum: number;
  raw: string;
  trimmed: string;
  indent: number;
  hasMixedIndent: boolean;
  cleanCode: string; // Same length as raw; strings replaced with spaces, comments cleared
  comment: string;
  codeNoComment: string; // Trimmed-end code part before trailing comment
  startedInTriple: boolean;
  endsInTriple: boolean;
  unclosedSingle: UnclosedQuoteInfo | null;
  fStringIssues: FStringIssue[];
  depthBefore: number;
  depthAfter: number;
  continuesBackslash: boolean;
}

const MATCHING_CLOSE: Record<'(' | '[' | '{', ')' | ']' | '}'> = {
  '(': ')',
  '[': ']',
  '{': '}',
};

const MATCHING_OPEN: Record<')' | ']' | '}', '(' | '[' | '{'> = {
  ')': '(',
  ']': '[',
  '}': '{',
};

function checkFStringContent(content: string): FStringIssue | null {
  let i = 0;
  while (i < content.length) {
    const ch = content[i];
    if (ch === '{') {
      if (content[i + 1] === '{') {
        i += 2;
        continue;
      }
      let depth = 1;
      let j = i + 1;
      while (j < content.length && depth > 0) {
        if (content[j] === '{') depth += 1;
        else if (content[j] === '}') depth -= 1;
        j += 1;
      }
      if (depth > 0) {
        return {
          kind: 'unclosed-brace',
          message: 'An opening "{" inside this f-string is missing its closing "}".',
        };
      }
      const inside = content.slice(i + 1, j - 1).trim();
      if (!inside) {
        return {
          kind: 'empty-expr',
          message: 'Empty "{}" is not allowed inside an f-string. Put a variable or expression inside the braces.',
        };
      }
      i = j;
      continue;
    }
    if (ch === '}') {
      if (content[i + 1] === '}') {
        i += 2;
        continue;
      }
      return {
        kind: 'extra-brace',
        message: 'Single "}" inside an f-string has no matching "{". Double it as "}}" to print a literal brace.',
      };
    }
    i += 1;
  }
  return null;
}

interface ScanResult {
  lines: ScannedLine[];
  unclosedTriple: { quote: '"""' | "'''"; line: number } | null;
  delimiterIssues: CodeIssue[];
}

function scanSource(rawLines: string[]): ScanResult {
  const scanned: ScannedLine[] = [];
  const delimStack: DelimOpen[] = [];
  const delimiterIssues: CodeIssue[] = [];

  let activeTriple: '"""' | "'''" | null = null;
  let tripleStartLine = 0;
  let tripleIsFString = false;
  let tripleBuffer = '';

  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNum = idx + 1;
    const raw = rawLines[idx];
    const trimmed = raw.trim();

    // Compute leading indentation & mixed tabs/spaces
    let indent = 0;
    let sawTab = false;
    let sawSpace = false;
    let k = 0;
    while (k < raw.length && (raw[k] === ' ' || raw[k] === '\t')) {
      if (raw[k] === '\t') {
        sawTab = true;
        indent += 4;
      } else {
        sawSpace = true;
        indent += 1;
      }
      k += 1;
    }
    const hasMixedIndent = sawTab && sawSpace;

    const startedInTriple = activeTriple !== null;
    const depthBefore = delimStack.length;
    const fStringIssues: FStringIssue[] = [];
    let unclosedSingle: UnclosedQuoteInfo | null = null;
    let cleanChars = '';
    let comment = '';
    let commentStart = -1;
    let i = 0;

    while (i < raw.length) {
      if (activeTriple) {
        if (raw[i] === '\\' && i + 1 < raw.length) {
          cleanChars += '  ';
          tripleBuffer += raw.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (raw.slice(i, i + 3) === activeTriple) {
          if (tripleIsFString) {
            const fErr = checkFStringContent(tripleBuffer);
            if (fErr) fStringIssues.push(fErr);
          }
          cleanChars += '   ';
          activeTriple = null;
          tripleIsFString = false;
          tripleBuffer = '';
          i += 3;
          continue;
        }
        cleanChars += ' ';
        tripleBuffer += raw[i];
        i += 1;
        continue;
      }

      const ch = raw[i];

      if (ch === '#') {
        comment = raw.slice(i);
        commentStart = i;
        cleanChars += ' '.repeat(raw.length - i);
        break;
      }

      // Check string prefixes (f, r, u, b, rf, fr, rb, br)
      let prefixLen = 0;
      let isFString = false;
      const two = raw.slice(i, i + 2).toLowerCase();
      const one = ch.toLowerCase();
      if (
        (two === 'rf' || two === 'fr' || two === 'rb' || two === 'br') &&
        i + 2 < raw.length &&
        (raw[i + 2] === '"' || raw[i + 2] === "'")
      ) {
        prefixLen = 2;
        isFString = two.includes('f');
      } else if (
        (one === 'f' || one === 'r' || one === 'u' || one === 'b') &&
        i + 1 < raw.length &&
        (raw[i + 1] === '"' || raw[i + 1] === "'")
      ) {
        prefixLen = 1;
        isFString = one === 'f';
      }

      if (prefixLen > 0 || ch === '"' || ch === "'") {
        const quoteStart = i + prefixLen;
        const quote = raw[quoteStart] as '"' | "'";
        const isTriple = raw.slice(quoteStart, quoteStart + 3) === quote.repeat(3);

        if (isTriple) {
          activeTriple = (quote.repeat(3) as '"""' | "'''");
          tripleStartLine = lineNum;
          tripleIsFString = isFString;
          tripleBuffer = '';
          cleanChars += ' '.repeat(prefixLen + 3);
          i = quoteStart + 3;
          continue;
        }

        // Single-line string literal (tracks { ... } brace depth for f-strings)
        cleanChars += ' '.repeat(prefixLen + 1);
        i = quoteStart + 1;
        let closed = false;
        let content = '';
        let escaped = false;
        let fBraceDepth = 0;
        let innerQuote: '"' | "'" | null = null;
        while (i < raw.length) {
          const c = raw[i];
          if (escaped) {
            escaped = false;
            content += c;
            cleanChars += ' ';
            i += 1;
            continue;
          }
          if (c === '\\') {
            escaped = true;
            content += c;
            cleanChars += ' ';
            i += 1;
            continue;
          }
          if (isFString && fBraceDepth > 0) {
            if (innerQuote) {
              if (c === innerQuote) innerQuote = null;
            } else if (c === '"' || c === "'") {
              innerQuote = c;
            } else if (c === '{') {
              fBraceDepth += 1;
            } else if (c === '}') {
              fBraceDepth = Math.max(0, fBraceDepth - 1);
            }
            content += c;
            cleanChars += ' ';
            i += 1;
            continue;
          }
          if (isFString && c === '{') {
            if (raw[i + 1] === '{') {
              content += '{{';
              cleanChars += '  ';
              i += 2;
              continue;
            }
            fBraceDepth = 1;
            content += c;
            cleanChars += ' ';
            i += 1;
            continue;
          }
          if (c === quote) {
            closed = true;
            cleanChars += ' ';
            i += 1;
            break;
          }
          content += c;
          cleanChars += ' ';
          i += 1;
        }

        if (!closed) {
          if (isFString && fBraceDepth > 0) {
            fStringIssues.push({
              kind: 'unclosed-brace',
              message: 'An opening "{" inside this f-string is missing its closing "}".',
            });
          }
          unclosedSingle = { quote, startIdx: quoteStart };
        } else if (isFString) {
          const fErr = checkFStringContent(content);
          if (fErr) fStringIssues.push(fErr);
        }
        continue;
      }

      // Delimiter stack tracking (handles multi-line (), [], {})
      if (ch === '(' || ch === '[' || ch === '{') {
        delimStack.push({ ch, line: lineNum, col: i });
      } else if (ch === ')' || ch === ']' || ch === '}') {
        const expectedOpen = MATCHING_OPEN[ch];
        if (delimStack.length === 0) {
          const fixed = raw.slice(0, i) + raw.slice(i + 1);
          delimiterIssues.push({
            id: `line-${lineNum}-extra-delim-${i}`,
            line: lineNum,
            kind: 'syntax',
            title: `Line ${lineNum}: Extra closing "${ch}"`,
            explanation: `There is a closing "${ch}" here without a matching opening "${expectedOpen}".`,
            original: trimmed,
            replacement: fixed.trim(),
            fullLineFix: fixed,
          });
        } else {
          const top = delimStack[delimStack.length - 1];
          if (top.ch === expectedOpen) {
            delimStack.pop();
          } else {
            const expectedClose = MATCHING_CLOSE[top.ch];
            const fixed = raw.slice(0, i) + expectedClose + raw.slice(i + 1);
            delimiterIssues.push({
              id: `line-${lineNum}-mismatch-delim-${i}`,
              line: lineNum,
              kind: 'syntax',
              title: `Line ${lineNum}: Mismatched "${ch}" — expected "${expectedClose}"`,
              explanation: `You opened "${top.ch}" on line ${top.line}, so it must be closed with "${expectedClose}" instead of "${ch}".`,
              original: trimmed,
              replacement: fixed.trim(),
              fullLineFix: fixed,
            });
            delimStack.pop();
          }
        }
      }

      cleanChars += ch;
      i += 1;
    }

    const codeNoComment = (commentStart >= 0 ? raw.slice(0, commentStart) : raw).trimEnd();
    const continuesBackslash = !startedInTriple && !activeTriple && /\\\s*$/.test(codeNoComment);

    scanned.push({
      lineNum,
      raw,
      trimmed,
      indent,
      hasMixedIndent,
      cleanCode: cleanChars,
      comment,
      codeNoComment,
      startedInTriple,
      endsInTriple: activeTriple !== null,
      unclosedSingle,
      fStringIssues,
      depthBefore,
      depthAfter: delimStack.length,
      continuesBackslash,
    });
  }

  // Flag any unclosed delimiters left on the stack at EOF
  for (let d = delimStack.length - 1; d >= 0; d--) {
    const open = delimStack[d];
    const lineInfo = scanned[open.line - 1];
    const closer = MATCHING_CLOSE[open.ch];
    const suffix = lineInfo.comment ? ` ${lineInfo.comment}` : '';
    const fixed =
      open.line === scanned.length || (lineInfo.depthAfter > lineInfo.depthBefore && !lineInfo.codeNoComment.endsWith(','))
        ? `${lineInfo.codeNoComment}${closer}${suffix}`
        : null;
    delimiterIssues.push({
      id: `line-${open.line}-unclosed-delim-${open.col}`,
      line: open.line,
      kind: 'syntax',
      title: `Line ${open.line}: Unclosed "${open.ch}"`,
      explanation: `An opening "${open.ch}" on line ${open.line} is never closed with a matching "${closer}".`,
      original: lineInfo.trimmed,
      replacement: fixed ? fixed.trim() : '',
      fullLineFix: fixed,
    });
  }

  const unclosedTriple = activeTriple
    ? { quote: activeTriple, line: tripleStartLine }
    : null;

  return { lines: scanned, unclosedTriple, delimiterIssues };
}

// ============================================================================
// Helper Utilities
// ============================================================================

function escapeQuotes(text: string, quote: '"' | "'" = '"'): string {
  return text.replace(new RegExp(quote, 'g'), `\\${quote}`);
}

function looksLikeUnquotedPrintText(arg: string): boolean {
  const trimmed = arg.trim();
  if (!trimmed) return false;
  if (/["'`]/.test(trimmed)) return false;
  if (/[+\-*/%<>=\[\]{}:]/.test(trimmed)) return false;
  if (/\b(and|or|not|in|is|if|else)\b/.test(trimmed)) return false;
  if (/[a-zA-Z_]\w*\s*\(/.test(trimmed)) return false;
  if (/^[a-zA-Z_][\w'!?.]*\s+[a-zA-Z0-9_][\w\s,'!?.]*$/.test(trimmed)) {
    return true;
  }
  if (/^[a-zA-Z_]\w*[!?.]+$/.test(trimmed)) {
    return true;
  }
  return false;
}

function buildClosedQuoteFix(
  raw: string,
  codeNoComment: string,
  comment: string,
  quote: '"' | "'",
  startIdx: number
): string {
  const tailSuffix = comment ? ` ${comment}` : '';
  const trailingMatch = codeNoComment.match(/([)\]}]+)\s*$/);
  if (trailingMatch && trailingMatch.index !== undefined && trailingMatch.index > startIdx) {
    const beforeDelim = codeNoComment.slice(0, trailingMatch.index);
    const otherQuote = quote === '"' ? "'" : '"';
    if (beforeDelim.endsWith(otherQuote) && beforeDelim.length - 1 > startIdx) {
      return `${beforeDelim.slice(0, -1)}${quote}${trailingMatch[0]}${tailSuffix}`;
    }
    return `${beforeDelim}${quote}${trailingMatch[0]}${tailSuffix}`;
  }
  const otherQuote = quote === '"' ? "'" : '"';
  if (codeNoComment.endsWith(otherQuote) && codeNoComment.length - 1 > startIdx) {
    return `${codeNoComment.slice(0, -1)}${quote}${tailSuffix}`;
  }
  return `${codeNoComment}${quote}${tailSuffix}`;
}

/**
 * Splits a string at top-level commas (outside nested brackets/strings).
 */
function splitTopLevelCommas(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      current += ch;
      continue;
    }
    if (quote) {
      if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim() || parts.length > 0) parts.push(current.trim());
  return parts;
}

/**
 * Computes Levenshtein edit distance (capped quickly for typo matching).
 */
function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function findClosestName(target: string, candidates: Iterable<string>): string | null {
  if (target.length < 3) return null;
  let best: string | null = null;
  let bestDist = 3;
  for (const cand of candidates) {
    if (cand === target || cand.length < 3) continue;
    const d = editDistance(target, cand);
    if (d > 0 && d < bestDist && (target.length >= 4 || d === 1)) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

/**
 * Lightweight type inference for catching genuine str + num concatenation bugs
 * across both print() and variable assignments.
 */
type InferredType = 'str' | 'num' | 'bool' | 'list' | 'dict' | 'unknown';

function inferExprType(expr: string, env: Map<string, InferredType>): InferredType {
  const t = expr.trim();
  if (!t) return 'unknown';
  if (/^([fFrRbBuU]{0,2})(["']).*\2$/.test(t)) return 'str';
  if (/^(True|False)$/.test(t)) return 'bool';
  if (/^-?\d+(\.\d+)?$/.test(t)) return 'num';
  if (/^\[.*\]$/.test(t)) return 'list';
  if (/^\{.*\}$/.test(t)) return 'dict';
  if (/^(str|input|format|repr)\s*\(/.test(t)) return 'str';
  if (/^(int|float|len|sum|abs|round|pow|ord)\s*\(/.test(t)) return 'num';
  if (/^[a-zA-Z_]\w*$/.test(t)) return env.get(t) ?? 'unknown';
  // Simple arithmetic like total / len(scores) or a - b
  if (/[+\-*/%]{1,2}/.test(t) && !/["']/.test(t)) return 'num';
  return 'unknown';
}

function formatParserExplanation(errorType: string, message: string): {
  titleSuffix: string;
  explanation: string;
} {
  const lower = message.toLowerCase();

  if (errorType === 'IndentationError') {
    if (lower.includes('expected an indented block')) {
      return {
        titleSuffix: 'Missing indented block',
        explanation:
          'Lines inside an if, for, while, or def block must be indented (usually 4 spaces) right below the colon (:).',
      };
    }
    return {
      titleSuffix: 'Indentation mismatch',
      explanation:
        'Python uses consistent spacing to group code blocks. Check that this line lines up with its surrounding block (4 spaces per level).',
    };
  }

  if (lower.includes('unterminated string')) {
    return {
      titleSuffix: 'Missing closing quote on text',
      explanation:
        'Every text string must start and end with matching quotation marks ("..." or \'...\').',
    };
  }

  if (lower.includes('missing comma or quotes')) {
    return {
      titleSuffix: 'Missing quotes or comma inside parentheses',
      explanation:
        'Python saw two items side by side inside parentheses. Wrap plain text in quotes ("...") or separate multiple values with commas.',
    };
  }

  if (lower.includes("expected ':'")) {
    return {
      titleSuffix: 'Missing colon (:)',
      explanation:
        'Python needs a colon (:) here to begin a block or separate dictionary keys and values.',
    };
  }

  if (lower.includes("expected ')'")) {
    return {
      titleSuffix: 'Missing closing parenthesis ")"',
      explanation: 'An opening "(" needs a matching closing ")" on this line.',
    };
  }

  if (lower.includes("expected ']'")) {
    return {
      titleSuffix: 'Missing closing bracket "]"',
      explanation: 'An opening "[" needs a matching closing "]" on this line.',
    };
  }

  if (lower.includes("expected '}'")) {
    return {
      titleSuffix: 'Missing closing brace "}"',
      explanation: 'An opening "{" needs a matching closing "}" on this line.',
    };
  }

  if (lower.includes('cannot assign to expression')) {
    return {
      titleSuffix: 'Cannot assign to an expression or literal',
      explanation:
        'The left side of "=" must be a variable name (or list item / dictionary key), not a number, string, or calculation.',
    };
  }

  return {
    titleSuffix: `Syntax error (${message})`,
    explanation:
      'Python could not read this line. Check for missing quotes, commas, colons, or mismatched brackets.',
  };
}

// ============================================================================
// Block / Indentation & Scope Trackers
// ============================================================================

interface BlockFrame {
  keyword: string;
  indent: number;
  line: number;
  hasTerminal: boolean;
  bodyCount: number;
}

function isBlockHeaderLine(codeTrimmed: string): string | null {
  const m = codeTrimmed.match(/^(if|elif|else|for|while|def|class|try|except|finally|with|async\s+def|async\s+for|async\s+with|match|case)\b/);
  if (!m) return null;
  return m[1].replace(/\s+/g, ' ');
}

function collectDefinedNamesAndCheckUndefined(
  scanned: ScannedLine[],
  linesWithSyntaxIssues: Set<number>,
  existingIssues: CodeIssue[]
): void {
  const fullCode = scanned.map((l) => l.codeNoComment).join('\n');
  // Bail out gracefully if code uses dynamic execution or wildcard imports
  if (/\b(from\s+\S+\s+import\s+\*|exec\s*\(|eval\s*\()\b/.test(fullCode)) return;

  const defined = new Set<string>();
  const used: Array<{ name: string; line: number; raw: string; trimmed: string }> = [];

  // Pass A: collect all assigned / declared / imported names across the file
  // (hoisted pass prevents false positives on mutually recursive functions)
  // First collect multi-line function signatures across fullCode
  const fullDefRe = /(?:^|\n)\s*(?:async\s+)?def\s+([a-zA-Z_]\w*)\s*\(([\s\S]*?)\)\s*(?:->\s*[^:]+)?\s*:/g;
  let fdm: RegExpExecArray | null;
  while ((fdm = fullDefRe.exec(fullCode)) !== null) {
    defined.add(fdm[1]);
    for (const param of splitTopLevelCommas(fdm[2])) {
      const pm = param.replace(/^\*+/, '').match(/^([a-zA-Z_]\w*)/);
      if (pm) defined.add(pm[1]);
    }
  }

  for (const s of scanned) {
    if (s.startedInTriple || !s.trimmed || s.trimmed.startsWith('#')) continue;
    const c = s.cleanCode;

    // Function & class definitions + parameter names (single-line fallback)
    const defMatch = c.match(/^\s*(?:async\s+)?def\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)/);
    if (defMatch) {
      defined.add(defMatch[1]);
      for (const param of splitTopLevelCommas(defMatch[2])) {
        const pm = param.replace(/^\*+/, '').match(/^([a-zA-Z_]\w*)/);
        if (pm) defined.add(pm[1]);
      }
    }
    const clsMatch = c.match(/^\s*class\s+([a-zA-Z_]\w*)/);
    if (clsMatch) defined.add(clsMatch[1]);

    // Imports
    const importMatch = c.match(/^\s*import\s+(.+)$/);
    if (importMatch) {
      for (const part of importMatch[1].split(',')) {
        const asM = part.match(/\bas\s+([a-zA-Z_]\w*)/);
        const modM = part.trim().match(/^([a-zA-Z_]\w*)/);
        if (asM) defined.add(asM[1]);
        else if (modM) defined.add(modM[1]);
      }
    }
    const fromMatch = c.match(/^\s*from\s+\S+\s+import\s+(.+)$/);
    if (fromMatch) {
      for (const part of fromMatch[1].replace(/[()]/g, '').split(',')) {
        const asM = part.match(/\bas\s+([a-zA-Z_]\w*)/);
        const symM = part.trim().match(/^([a-zA-Z_]\w*)/);
        if (asM) defined.add(asM[1]);
        else if (symM && symM[1] !== '*') defined.add(symM[1]);
      }
    }

    // for loop targets & comprehension targets
    const forRe = /\bfor\s+([a-zA-Z_][\w,\s()]*?)\s+in\b/g;
    let fm: RegExpExecArray | null;
    while ((fm = forRe.exec(c)) !== null) {
      for (const id of fm[1].matchAll(/\b([a-zA-Z_]\w*)\b/g)) {
        defined.add(id[1]);
      }
    }

    // except ... as e / with ... as w
    const asRe = /\bas\s+([a-zA-Z_]\w*)/g;
    let am: RegExpExecArray | null;
    while ((am = asRe.exec(c)) !== null) {
      defined.add(am[1]);
    }

    // lambda parameters
    const lamRe = /\blambda\s+([^:]+):/g;
    let lm: RegExpExecArray | null;
    while ((lm = lamRe.exec(c)) !== null) {
      for (const param of splitTopLevelCommas(lm[1])) {
        const pm = param.replace(/^\*+/, '').match(/^([a-zA-Z_]\w*)/);
        if (pm) defined.add(pm[1]);
      }
    }

    // Walrus operator (x := ...)
    const walrusRe = /\b([a-zA-Z_]\w*)\s*:=/g;
    let wm: RegExpExecArray | null;
    while ((wm = walrusRe.exec(c)) !== null) {
      defined.add(wm[1]);
    }

    // Standard assignments (lhs = rhs), annotated assignments (x: int = 1), tuple unpacking (a, b = ...)
    const assignMatch = c.match(/^\s*([a-zA-Z_][\w\s,()]*?)(?::\s*[^=]+)?\s*(?<![=!<>])=(?!=)/);
    if (assignMatch && !/^\s*(if|elif|while|for|def|class|return|print)\b/.test(c)) {
      const lhs = assignMatch[1];
      if (!/[.\[]/.test(lhs) && !lhs.includes('(')) {
        for (const id of lhs.matchAll(/\b([a-zA-Z_]\w*)\b/g)) {
          if (!PYTHON_KEYWORDS.has(id[1])) defined.add(id[1]);
        }
      }
    }
    const tupleAssign = c.match(/^\s*\(([^)]+)\)\s*=(?!=)/);
    if (tupleAssign) {
      for (const id of tupleAssign[1].matchAll(/\b([a-zA-Z_]\w*)\b/g)) {
        if (!PYTHON_KEYWORDS.has(id[1])) defined.add(id[1]);
      }
    }
  }

  // Pass B: collect candidate undefined identifier references
  for (const s of scanned) {
    if (
      s.startedInTriple ||
      !s.trimmed ||
      s.trimmed.startsWith('#') ||
      linesWithSyntaxIssues.has(s.lineNum) ||
      s.unclosedSingle
    ) {
      continue;
    }
    const c = s.cleanCode;
    // Skip import / def / class headers for ref checking (decorators/annotations/bases are subtle)
    if (/^\s*(import|from|def|async\s+def|class|@|except|global|nonlocal)\b/.test(c)) continue;

    // Mask out attribute names after `.` and keyword-arg names (`foo=`)
    let masked = c.replace(/\.\s*[a-zA-Z_]\w*/g, (m) => ' '.repeat(m.length));
    masked = masked.replace(/\b([a-zA-Z_]\w*)\s*=(?!=)/g, (m, name, offset) => {
      // Only mask lhs at start of statement or keyword arg after ( or ,
      const before = masked.slice(0, offset).trimEnd();
      if (before === '' || before.endsWith('(') || before.endsWith(',')) {
        return ' '.repeat(m.length);
      }
      return m;
    });
    // Mask dict keys before `:` inside braces (heuristic: `key:` not inside `if/for/while`)
    masked = masked.replace(/[{,]\s*([a-zA-Z_]\w*)\s*:/g, (m) => ' '.repeat(m.length));

    const idRe = /\b([a-zA-Z_]\w*)\b/g;
    let im: RegExpExecArray | null;
    while ((im = idRe.exec(masked)) !== null) {
      const name = im[1];
      if (PYTHON_KEYWORDS.has(name) || PYTHON_BUILTINS.has(name) || defined.has(name)) {
        continue;
      }
      // Avoid flagging numbers or hex/format tokens
      used.push({ name, line: s.lineNum, raw: s.raw, trimmed: s.trimmed });
    }
  }

  // Flag each unique (line, name) once (skip if line already has a print-quotes/runtime issue)
  const seen = new Set<string>();
  const allCandidates = [...defined, ...PYTHON_BUILTINS];

  for (const ref of used) {
    const key = `${ref.line}:${ref.name}`;
    if (seen.has(key)) continue;
    seen.add(key);

    // Avoid duplicating an existing issue for the same print(word) / typo on this line
    if (
      existingIssues.some(
        (i) =>
          i.line === ref.line &&
          (i.id.includes('print-quotes') || i.id.includes('print-case') || i.id.includes('kw-typo'))
      )
    ) {
      continue;
    }

    // Check if this is a standalone single-word print(word) call
    const singlePrintRe = new RegExp(`^print\\s*\\(\\s*${ref.name}\\s*\\)$`);
    const isSinglePrint = singlePrintRe.test(ref.trimmed);

    // Prefer typo fix when close to a user-defined variable (or builtin for non-print calls)
    const closestUser = findClosestName(ref.name, defined);
    const closest = closestUser ?? (isSinglePrint ? null : findClosestName(ref.name, allCandidates));
    if (closest) {
      const fixed = ref.raw.replace(new RegExp(`\\b${ref.name}\\b`), closest);
      existingIssues.push({
        id: `line-${ref.line}-runtime-name`,
        line: ref.line,
        kind: 'logic',
        title: `Line ${ref.line}: "${ref.name}" is not defined — did you mean "${closest}"?`,
        explanation: `No variable or function named "${ref.name}" exists in this program. It looks like a typo for "${closest}".`,
        original: ref.trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
      continue;
    }

    // Special beginner-friendly fix: print(word) where word is undefined
    if (isSinglePrint) {
      const indent = ref.raw.slice(0, ref.raw.length - ref.raw.trimStart().length);
      const fixed = `${indent}print("${ref.name}")`;
      existingIssues.push({
        id: `line-${ref.line}-runtime-name-quote`,
        line: ref.line,
        kind: 'logic',
        title: `Line ${ref.line}: "${ref.name}" is not defined — add quotes for text`,
        explanation: `Python looked for a variable named "${ref.name}" and could not find one. If you meant to print the word "${ref.name}", wrap it in quotes.`,
        original: ref.trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
      continue;
    }

    existingIssues.push({
      id: `line-${ref.line}-runtime-name`,
      line: ref.line,
      kind: 'logic',
      title: `Line ${ref.line}: "${ref.name}" is not defined`,
      explanation: `Define "${ref.name}" before using it here, check its spelling and capitalization, or wrap it in quotes if it is text.`,
      original: ref.trimmed,
      replacement: '',
      fullLineFix: null,
    });
  }
}

// ============================================================================
// Main Multi-Pass Python Analyzer
// ============================================================================

export function analyzePython(code: string): CodeIssue[] {
  const normalized = code.replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');
  const issues: CodeIssue[] = [];
  const syntaxLines = new Set<number>();

  const pushIssue = (issue: CodeIssue) => {
    issues.push(issue);
    if (issue.kind === 'syntax') syntaxLines.add(issue.line);
  };

  // ── Pass 1: Cross-line lexical scan (strings, f-strings, comments, delimiters) ──
  const scan = scanSource(rawLines);

  if (scan.unclosedTriple) {
    const startLine = scan.lines[scan.unclosedTriple.line - 1];
    pushIssue({
      id: `line-${scan.unclosedTriple.line}-quote`,
      line: scan.unclosedTriple.line,
      kind: 'syntax',
      title: `Line ${scan.unclosedTriple.line}: Unclosed triple-quoted string (${scan.unclosedTriple.quote})`,
      explanation: `A multi-line string opened with ${scan.unclosedTriple.quote} on line ${scan.unclosedTriple.line} is never closed before the end of the file.`,
      original: startLine?.trimmed || scan.unclosedTriple.quote,
      replacement: '',
      fullLineFix: null,
    });
  }

  for (const delimIssue of scan.delimiterIssues) {
    pushIssue(delimIssue);
  }

  // ── Pass 2 & 3: Indentation, Block Structure, Syntax & Logic Rules ──
  const blockStack: BlockFrame[] = [];
  let awaitingBodyFor: { keyword: string; parentIndent: number; line: number } | null = null;
  let pendingMultiLineHeader: { keyword: string; indent: number; line: number } | null = null;
  const loopStack: number[] = [];
  const typeEnv = new Map<string, InferredType>();
  let prevContinued = false;

  for (const s of scan.lines) {
    const { lineNum, raw, trimmed, indent, cleanCode, comment, codeNoComment } = s;

    if (s.startedInTriple || !trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const insideContinuation = s.depthBefore > 0 || prevContinued;
    prevContinued = s.continuesBackslash;

    // 1. Mixed tabs and spaces
    if (!insideContinuation && s.hasMixedIndent) {
      const leadingEnd = raw.length - raw.trimStart().length;
      const fixedLeading = raw.slice(0, leadingEnd).replace(/\t/g, '    ');
      const fixed = fixedLeading + raw.slice(leadingEnd);
      pushIssue({
        id: `line-${lineNum}-mixed-indent`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Mixed tabs and spaces in indentation`,
        explanation:
          'Mixing tabs and spaces causes a TabError in Python 3. Convert tabs to 4 spaces for consistent indentation.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 2. Indentation & block structure checks (only when at bracket depth 0)
    if (!insideContinuation) {
      if (awaitingBodyFor) {
        if (indent <= awaitingBodyFor.parentIndent) {
          const neededIndent = ' '.repeat(awaitingBodyFor.parentIndent + 4);
          const fixed = `${neededIndent}${trimmed}`;
          pushIssue({
            id: `line-${lineNum}-missing-indent`,
            line: lineNum,
            kind: 'syntax',
            title: `Line ${lineNum}: Expected indented block after "${awaitingBodyFor.keyword}"`,
            explanation: `The "${awaitingBodyFor.keyword}" line on line ${awaitingBodyFor.line} ended with a colon (:), so this line inside its block must be indented.`,
            original: trimmed,
            replacement: fixed.trim(),
            fullLineFix: fixed,
          });
          // Pop the block frame so subsequent lines aren't cascade-flagged
          if (blockStack.length > 0 && blockStack[blockStack.length - 1].line === awaitingBodyFor.line) {
            blockStack.pop();
          }
          awaitingBodyFor = null;
        } else {
          awaitingBodyFor = null;
        }
      } else {
        // Check unexpected extra indent or unmatched dedent
        const topFrame = blockStack[blockStack.length - 1];
        const expectedLevel = topFrame ? topFrame.indent + 4 : 0;
        const lastValidIndents = [0, ...blockStack.map((b) => b.indent + 4)];

        if (indent > 0 && blockStack.length === 0) {
          pushIssue({
            id: `line-${lineNum}-unexpected-indent`,
            line: lineNum,
            kind: 'syntax',
            title: `Line ${lineNum}: Unexpected indentation`,
            explanation:
              'This line is indented even though no block header (if, for, while, def, class) is open above it.',
            original: trimmed,
            replacement: trimmed,
            fullLineFix: trimmed,
          });
        } else if (topFrame && indent > topFrame.indent && !lastValidIndents.includes(indent)) {
          // Allow consistent custom indentation widths (e.g. 2 spaces) inside an open block
          if (topFrame.bodyCount === 0) {
            // Establish custom width cleanly — do not complain about 2-space style
          } else if (indent !== expectedLevel) {
            // Wait: only flag if indent doesn't match topFrame's actual body indent
            const fixed = `${' '.repeat(topFrame.indent + 4)}${trimmed}`;
            // Only flag when clearly misaligned (> 0 diff from any outer block)
            if (indent < topFrame.indent || !blockStack.some((b) => b.indent === indent)) {
              pushIssue({
                id: `line-${lineNum}-indent-mismatch`,
                line: lineNum,
                kind: 'syntax',
                title: `Line ${lineNum}: Indentation does not match block`,
                explanation:
                  'This line is indented differently from the rest of its block. Align all lines in the same block evenly.',
                original: trimmed,
                replacement: fixed.trim(),
                fullLineFix: fixed,
              });
            }
          }
        } else if (topFrame && indent <= topFrame.indent) {
          // Pop finished blocks
          while (blockStack.length > 0 && indent <= blockStack[blockStack.length - 1].indent) {
            blockStack.pop();
          }
          if (
            indent > 0 &&
            blockStack.length > 0 &&
            !blockStack.some((b) => indent === b.indent + 4) &&
            indent !== blockStack[blockStack.length - 1].indent + 4
          ) {
            const targetIndent = blockStack[blockStack.length - 1].indent + 4;
            const fixed = `${' '.repeat(targetIndent)}${trimmed}`;
            pushIssue({
              id: `line-${lineNum}-unindent`,
              line: lineNum,
              kind: 'syntax',
              title: `Line ${lineNum}: Unindent does not match any outer level`,
              explanation:
                'This line steps back to an indentation level that does not match any enclosing if, for, while, or def block.',
              original: trimmed,
              replacement: fixed.trim(),
              fullLineFix: fixed,
            });
          }
        }
      }

      // Sync loop stack with current indent
      while (loopStack.length > 0 && indent <= loopStack[loopStack.length - 1]) {
        loopStack.pop();
      }

      // Unreachable code check inside current block
      const currentBlock = blockStack[blockStack.length - 1];
      const headerKwNow = isBlockHeaderLine(cleanCode.trim());
      if (
        currentBlock &&
        indent > currentBlock.indent &&
        currentBlock.hasTerminal &&
        !['elif', 'else', 'except', 'finally', 'case'].includes(headerKwNow ?? '')
      ) {
        issues.push({
          id: `line-${lineNum}-unreachable`,
          line: lineNum,
          kind: 'logic',
          title: `Line ${lineNum}: Unreachable code after exit statement`,
          explanation:
            'A return, break, continue, or raise earlier in this block exits before Python can ever reach this line.',
          original: trimmed,
          replacement: '',
          fullLineFix: null,
        });
      } else if (currentBlock && indent > currentBlock.indent) {
        currentBlock.bodyCount += 1;
        if (/^(return|break|continue|raise)\b/.test(trimmed)) {
          currentBlock.hasTerminal = true;
        }
      }
    }

    // 3. Unterminated / mismatched single-line string
    if (s.unclosedSingle) {
      const { quote, startIdx } = s.unclosedSingle;
      const otherQuote = quote === '"' ? "'" : '"';
      const isMismatched = new RegExp(`${otherQuote}[)\\]}]*\\s*$`).test(codeNoComment);
      const fixed = buildClosedQuoteFix(raw, codeNoComment, comment, quote, startIdx);
      pushIssue({
        id: `line-${lineNum}-quote`,
        line: lineNum,
        kind: 'syntax',
        title: isMismatched
          ? `Line ${lineNum}: Mismatched quotation marks`
          : `Line ${lineNum}: Missing closing quote (${quote})`,
        explanation: isMismatched
          ? `You opened the text with ${quote} but closed it with ${otherQuote}. Both quotes must match.`
          : `A string opened with ${quote} is never closed on this line. Add a matching ${quote} at the end of your text.`,
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 4. f-string structural errors
    for (const fErr of s.fStringIssues) {
      pushIssue({
        id: `line-${lineNum}-fstring-${fErr.kind}`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Invalid f-string braces`,
        explanation: fErr.message,
        original: trimmed,
        replacement: '',
        fullLineFix: null,
      });
    }

    // 5. Common misspelled Python keywords & `function` -> `def`
    const firstWordMatch = trimmed.match(/^([a-zA-Z_]\w*)(?=\s|\(|:|$)/);
    if (firstWordMatch && !s.unclosedSingle) {
      const firstWord = firstWordMatch[1];
      const typo = KEYWORD_TYPOS[firstWord];
      if (typo) {
        const fixed = raw.replace(new RegExp(`^(\\s*)${firstWord}\\b`), `$1${typo.fix}`);
        pushIssue({
          id: `line-${lineNum}-kw-typo`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Did you mean "${typo.label}" instead of "${firstWord}"?`,
          explanation: `"${firstWord}" is not a valid Python keyword or built-in function. Use "${typo.label}" here.`,
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixed,
        });
      }
    }

    // 6. Wrong capitalization on built-in functions (Print, Input, Len, Range, etc.)
    if (!s.unclosedSingle) {
      const capRe = /\b([A-Z][a-zA-Z]+)\s*\(/g;
      let cm: RegExpExecArray | null;
      while ((cm = capRe.exec(cleanCode)) !== null) {
        const wrongName = cm[1];
        const rightName = CAPITALIZED_BUILTINS[wrongName];
        if (rightName) {
          const fixed = raw.replace(new RegExp(`\\b${wrongName}(\\s*\\()`), `${rightName}$1`);
          pushIssue({
            id: `line-${lineNum}-print-case`,
            line: lineNum,
            kind: 'syntax',
            title: `Line ${lineNum}: Use lowercase "${rightName}()"`,
            explanation: `Python is case-sensitive. The built-in "${rightName}()" function must be written in lowercase.`,
            original: trimmed,
            replacement: fixed.trim(),
            fullLineFix: fixed,
          });
          break;
        }
      }
    }

    // 7. "else if" instead of "elif"
    if (/^else\s+if\b/.test(trimmed)) {
      const fixed = raw.replace(/\belse\s+if\b/, 'elif');
      pushIssue({
        id: `line-${lineNum}-elif`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Use "elif" instead of "else if"`,
        explanation: 'Python shortens "else if" to a single keyword: elif.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 8. Python 2 except syntax: `except Exception, e:` -> `except Exception as e:`
    const py2Except = trimmed.match(/^except\s+([a-zA-Z_][\w.]*)\s*,\s*([a-zA-Z_]\w*)\s*:?\s*$/);
    if (py2Except) {
      const fixed = `${raw.slice(0, indent)}except ${py2Except[1]} as ${py2Except[2]}:`;
      pushIssue({
        id: `line-${lineNum}-py2-except`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Use "as" instead of "," in except`,
        explanation:
          'In Python 3, catching an exception variable requires the keyword "as" instead of a comma.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 9. Missing colon at end of block header (skip multi-line headers)
    const headerKw = isBlockHeaderLine(cleanCode.trim());
    const isMultiLineHeader = s.depthAfter > s.depthBefore || s.continuesBackslash;
    const isTernaryOrComprehension =
      headerKw === 'if' && /\bfor\b/.test(cleanCode); // rare guard
    if (
      !insideContinuation &&
      headerKw &&
      !isMultiLineHeader &&
      !isTernaryOrComprehension &&
      !codeNoComment.endsWith(':') &&
      !new RegExp(`^${headerKw}\\s*:.*\\S`).test(cleanCode.trim()) &&
      !/^from\s/.test(cleanCode.trim()) &&
      !(headerKw === 'if' && /\belse\b/.test(cleanCode.trim()) && !/^if\s+[^:]+:\s*/.test(cleanCode.trim())) &&
      // Wait: don't flag inline single-line `if cond: stmt`
      !cleanCode.includes(':')
    ) {
      const suffix = comment ? ` ${comment}` : '';
      const fixed = `${codeNoComment}:${suffix}`;
      pushIssue({
        id: `line-${lineNum}-colon`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Missing colon at end of header`,
        explanation:
          'Python needs a colon (:) at the end of this line to start the indented block below it.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // Track loop & block headers for indentation, return/break/continue, and accumulator rules
    if (!insideContinuation && headerKw) {
      if (isMultiLineHeader) {
        pendingMultiLineHeader = { keyword: headerKw, indent, line: lineNum };
      } else {
        const endsHeader =
          codeNoComment.endsWith(':') ||
          !cleanCode.includes(':');
        const isSingleLineSuite =
          /^[^:]+:\s*\S/.test(cleanCode.trim()) &&
          !/^\s*(?:if|elif|while|for|def|class|except|with)\b[^:]*:\s*$/.test(cleanCode);

        if (endsHeader && !isSingleLineSuite) {
          if (headerKw === 'for' || headerKw === 'while' || headerKw === 'async for') {
            loopStack.push(indent);
          }
          blockStack.push({
            keyword: headerKw,
            indent,
            line: lineNum,
            hasTerminal: false,
            bodyCount: 0,
          });
          awaitingBodyFor = { keyword: headerKw, parentIndent: indent, line: lineNum };
        }
      }
    } else if (pendingMultiLineHeader && s.depthAfter === 0 && !s.continuesBackslash) {
      if (codeNoComment.endsWith(':')) {
        if (
          pendingMultiLineHeader.keyword === 'for' ||
          pendingMultiLineHeader.keyword === 'while' ||
          pendingMultiLineHeader.keyword === 'async for'
        ) {
          loopStack.push(pendingMultiLineHeader.indent);
        }
        blockStack.push({
          keyword: pendingMultiLineHeader.keyword,
          indent: pendingMultiLineHeader.indent,
          line: pendingMultiLineHeader.line,
          hasTerminal: false,
          bodyCount: 0,
        });
        awaitingBodyFor = {
          keyword: pendingMultiLineHeader.keyword,
          parentIndent: pendingMultiLineHeader.indent,
          line: lineNum,
        };
      }
      pendingMultiLineHeader = null;
    }

    // 10. return outside function / break & continue outside loop
    if (!insideContinuation && !s.unclosedSingle) {
      if (/^return\b/.test(cleanCode.trim())) {
        const insideFunc = blockStack.some((b) => b.keyword === 'def' || b.keyword === 'async def');
        if (!insideFunc) {
          pushIssue({
            id: `line-${lineNum}-return-outside`,
            line: lineNum,
            kind: 'syntax',
            title: `Line ${lineNum}: "return" used outside a function`,
            explanation:
              '"return" can only be used inside a function defined with "def". Outside a function, use print() or assign to a variable.',
            original: trimmed,
            replacement: '',
            fullLineFix: null,
          });
        }
      }
      if (/^(break|continue)\b/.test(cleanCode.trim()) && loopStack.length === 0) {
        const kw = cleanCode.trim().startsWith('break') ? 'break' : 'continue';
        pushIssue({
          id: `line-${lineNum}-loop-ctrl-outside`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: "${kw}" used outside a loop`,
          explanation: `"${kw}" only works inside a "for" or "while" loop.`,
          original: trimmed,
          replacement: '',
          fullLineFix: null,
        });
      }
    }

    // 11. Single "=" used in condition (if x=5:, if a == 1 and b = 2:, ignores ==, !=, <=, >=, :=, kwargs)
    if (!s.unclosedSingle && /^(if|elif|while)\b/.test(cleanCode.trim())) {
      const condEqRe = /([a-zA-Z_\]\)"']\s*)(?<![=!<>:])=(?![=>])\s*([^=\s])/;
      const cleanCond = cleanCode;
      // Ignore keyword arguments inside nested calls `if func(x=1):`
      let depth = 0;
      let badEqPos = -1;
      for (let idxC = 0; idxC < cleanCond.length; idxC++) {
        const ch = cleanCond[idxC];
        if (ch === '(' || ch === '[' || ch === '{') depth += 1;
        else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
        else if (ch === '=' && depth === 0) {
          const prevC = cleanCond[idxC - 1] ?? '';
          const nextC = cleanCond[idxC + 1] ?? '';
          if (prevC !== '=' && prevC !== '!' && prevC !== '<' && prevC !== '>' && prevC !== ':' && nextC !== '=' && nextC !== '>') {
            badEqPos = idxC;
            break;
          }
        }
      }
      if (badEqPos !== -1 && (condEqRe.test(cleanCond) || badEqPos > 0)) {
        const fixed = `${raw.slice(0, badEqPos)}==${raw.slice(badEqPos + 1)}`;
        const spacedFixed = fixed
          .replace(/([^\s])==/, '$1 ==')
          .replace(/==([^\s])/, '== $1');
        pushIssue({
          id: `line-${lineNum}-eq`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Assignment "=" used in condition`,
          explanation:
            'A single = stores a value, while == checks if two values are equal. Use == inside if/elif/while.',
          original: trimmed,
          replacement: spacedFixed.trim(),
          fullLineFix: spacedFixed,
        });
      }
    }

    // 12. Foreign operators: ===, !==, &&, ||, !flag, i++, i--
    if (!s.unclosedSingle) {
      if (/===|!==/.test(cleanCode)) {
        const fixed = raw.replace(/===/g, '==').replace(/!==/g, '!=');
        pushIssue({
          id: `line-${lineNum}-strict-eq`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Use "==" or "!=" in Python`,
          explanation:
            'Python does not have === or !==. Use == to check equality and != to check inequality.',
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixed,
        });
      }
      if (/&&|\|\|/.test(cleanCode)) {
        const fixed = raw
          .replace(/&&/g, ' and ')
          .replace(/\|\|/g, ' or ')
          .replace(/ {2,}/g, ' ');
        const fixedIndented = raw.slice(0, indent) + fixed.trim();
        pushIssue({
          id: `line-${lineNum}-bool-op`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Use "and" / "or" instead of "&&" / "||"`,
          explanation:
            'Python uses plain English words (and, or, not) instead of && and ||.',
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixedIndented,
        });
      }
      // Standalone !negation (not !=)
      if (/!(?!=)\s*[a-zA-Z_(]/.test(cleanCode)) {
        const fixed = raw.replace(/!(?!=)\s*/g, 'not ');
        pushIssue({
          id: `line-${lineNum}-bool-op`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Use "not" instead of "!"`,
          explanation:
            'In Python, write "not x" instead of "!x" to negate a condition or boolean.',
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixed,
        });
      }
      // i++ or i--
      const incDecMatch = cleanCode.match(/^\s*([a-zA-Z_]\w*)\s*(\+\+|--)\s*;?\s*$/);
      if (incDecMatch) {
        const op = incDecMatch[2] === '++' ? '+=' : '-=';
        const fixed = `${raw.slice(0, indent)}${incDecMatch[1]} ${op} 1`;
        pushIssue({
          id: `line-${lineNum}-inc-dec`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Python does not have "${incDecMatch[2]}"`,
          explanation: `Use "${incDecMatch[1]} ${op} 1" instead of "${incDecMatch[1]}${incDecMatch[2]}" in Python.`,
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixed,
        });
      }
    }

    // 13. Reversed comparison operators "=<" or "=>"
    if (/=<|=>/.test(cleanCode)) {
      const fixed = raw.replace(/=</g, '<=').replace(/=>/g, '>=');
      pushIssue({
        id: `line-${lineNum}-cmp-order`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Comparison operator order is reversed`,
        explanation:
          'Write <= or >= with the angle bracket first, followed by the equals sign.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 14. Python 2 print statement without parentheses
    if (/^print\s+(?!\()(.+)$/.test(trimmed) && !/^print\s*=/.test(trimmed)) {
      const argMatch = trimmed.match(/^print\s+(.+)$/);
      const rawArg = argMatch ? argMatch[1].trim() : '';
      const wrappedArg =
        !s.unclosedSingle && looksLikeUnquotedPrintText(rawArg)
          ? `"${escapeQuotes(rawArg)}"`
          : rawArg;
      const fixed = `${raw.slice(0, indent)}print(${wrappedArg})`;
      pushIssue({
        id: `line-${lineNum}-print`,
        line: lineNum,
        kind: 'syntax',
        title:
          wrappedArg !== rawArg
            ? `Line ${lineNum}: Missing parentheses and quotes in print()`
            : `Line ${lineNum}: Missing parentheses in print()`,
        explanation:
          wrappedArg !== rawArg
            ? 'In Python 3, print() needs parentheses and plain text needs quotation marks around it.'
            : 'In Python 3, print is a function and needs parentheses around what you want to display.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 15. Unquoted plain text inside print(...) — e.g. print(hello world)
    if (!s.unclosedSingle) {
      const printCallMatch = codeNoComment.trim().match(/^print\s*\((.*)\)\s*$/);
      if (printCallMatch) {
        const inner = printCallMatch[1].trim();
        if (looksLikeUnquotedPrintText(inner)) {
          const suffix = comment ? ` ${comment}` : '';
          const fixed = `${raw.slice(0, indent)}print("${escapeQuotes(inner)}")${suffix}`;
          pushIssue({
            id: `line-${lineNum}-print-quotes`,
            line: lineNum,
            kind: 'syntax',
            title: `Line ${lineNum}: Missing quotes around text in print()`,
            explanation:
              'Plain text inside print() must be wrapped in quotation marks ("...") so Python treats it as a string instead of variable names.',
            original: trimmed,
            replacement: fixed.trim(),
            fullLineFix: fixed,
          });
        }
      }
    }

    // 16. Trailing semicolon
    if (!s.unclosedSingle && /;\s*$/.test(cleanCode)) {
      const stripped = codeNoComment.replace(/;+\s*$/, '');
      const fixed = comment ? `${stripped} ${comment}` : stripped;
      pushIssue({
        id: `line-${lineNum}-semicolon`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Remove unnecessary semicolon ";"`,
        explanation:
          'Python uses new lines instead of semicolons to end statements.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 17. Lowercase / uppercase foreign literals (true / false / null / TRUE / FALSE / NONE)
    if (!s.unclosedSingle) {
      const litMatch = cleanCode.match(/\b(true|false|null|TRUE|FALSE|NONE|undefined)\b/);
      if (litMatch) {
        const literal = litMatch[1];
        const pyLiteral =
          literal.toLowerCase() === 'true'
            ? 'True'
            : literal.toLowerCase() === 'false'
            ? 'False'
            : 'None';
        const fixed = raw.replace(new RegExp(`\\b${literal}\\b`), pyLiteral);
        pushIssue({
          id: `line-${lineNum}-literal`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Use "${pyLiteral}" instead of "${literal}"`,
          explanation:
            'Python capitalizes True and False, and uses None instead of null/undefined.',
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixed,
        });
      }
    }

    // 18. Non-default parameter after default parameter & mutable default argument in def
    if (!s.unclosedSingle) {
      const defSig = trimmed.match(/^(?:async\s+)?def\s+[a-zA-Z_]\w*\s*\(([^)]*)\)/);
      if (defSig) {
        const params = splitTopLevelCommas(defSig[1]);
        let sawDefault = false;
        for (const param of params) {
          if (!param || param === '/' || param === '*') continue;
          const hasDefault = param.includes('=');
          if (hasDefault) {
            sawDefault = true;
            if (/=\s*(\[\]|\{\})\s*$/.test(param)) {
              issues.push({
                id: `line-${lineNum}-mutable-default`,
                line: lineNum,
                kind: 'logic',
                title: `Line ${lineNum}: Mutable default argument in function`,
                explanation:
                  'Using [] or {} as a default parameter shares the same object across every call. Default to None and create a new list/dict inside the function instead.',
                original: trimmed,
                replacement: '',
                fullLineFix: null,
              });
            }
          } else if (sawDefault && !param.startsWith('*')) {
            pushIssue({
              id: `line-${lineNum}-default-param-order`,
              line: lineNum,
              kind: 'syntax',
              title: `Line ${lineNum}: Non-default parameter "${param}" follows default parameter`,
              explanation:
                'In Python, parameters with default values (like b=0) must come after all required parameters.',
              original: trimmed,
              replacement: '',
              fullLineFix: null,
            });
          }
        }
      }
    }

    // 19. In-place list method assigned back to the list (e.g. nums = nums.append(5))
    if (!s.unclosedSingle) {
      const inPlaceMatch = trimmed.match(
        /^([a-zA-Z_]\w*)\s*=\s*\1\.(append|sort|reverse|extend|remove|clear|insert)\s*\((.*)\)\s*$/
      );
      if (inPlaceMatch && IN_PLACE_LIST_METHODS.has(inPlaceMatch[2])) {
        const [, varName, method, args] = inPlaceMatch;
        const fixed = `${raw.slice(0, indent)}${varName}.${method}(${args})`;
        issues.push({
          id: `line-${lineNum}-inplace-assign`,
          line: lineNum,
          kind: 'logic',
          title: `Line ${lineNum}: ".${method}()" modifies the list in place and returns None`,
          explanation: `Assigning "${varName} = ${varName}.${method}(...)" replaces your list with None. Call "${varName}.${method}(...)" on its own line instead.`,
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixed,
        });
      }
    }

    // 20. Literal division or modulo by zero (e.g. x / 0, x // 0, x % 0)
    if (!s.unclosedSingle && /(\/\/|\/|%)\s*0(?![.\d_a-fA-FxXoObB])/.test(cleanCode)) {
      issues.push({
        id: `line-${lineNum}-runtime-zero-div`,
        line: lineNum,
        kind: 'logic',
        title: `Line ${lineNum}: Division or modulo by zero`,
        explanation:
          'Dividing or taking the remainder by 0 always crashes with a ZeroDivisionError. Guard against 0 or use a non-zero divisor.',
        original: trimmed,
        replacement: '',
        fullLineFix: null,
      });
    }

    // 21. Incomplete trailing assignment (`x =`) or dangling binary operator (`x = 1 +`)
    if (
      !s.unclosedSingle &&
      !insideContinuation &&
      s.depthAfter === s.depthBefore &&
      !/^\s*(def|class|if|elif|else|for|while|try|except|finally|with)\b/.test(cleanCode)
    ) {
      const trimmedNoComment = codeNoComment.trim();
      if (/(?<![=!<>:])=\s*$/.test(trimmedNoComment)) {
        pushIssue({
          id: `line-${lineNum}-incomplete-assign`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Incomplete assignment — missing value after "="`,
          explanation:
            'Add a value or expression to the right of "=" so Python knows what to assign.',
          original: trimmed,
          replacement: '',
          fullLineFix: null,
        });
      } else if (/[+\-*/%]\s*$/.test(trimmedNoComment) && !/^\s*[+\-]\s*$/.test(trimmedNoComment)) {
        pushIssue({
          id: `line-${lineNum}-incomplete-expr`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: Incomplete expression — trailing operator`,
          explanation:
            'This line ends with an operator without a value after it. Complete the expression or wrap it in parentheses to continue on the next line.',
          original: trimmed,
          replacement: '',
          fullLineFix: null,
        });
      }
    }

    // 22. Duplicate keys inside a single-line dict literal
    if (!s.unclosedSingle && /\{[^{}]+\}/.test(cleanCode)) {
      const dictMatches = raw.matchAll(/\{([^{}]+)\}/g);
      for (const dm of dictMatches) {
        const pairs = splitTopLevelCommas(dm[1]);
        const seenKeys = new Set<string>();
        for (const pair of pairs) {
          const colonIdx = pair.indexOf(':');
          if (colonIdx === -1) continue;
          const key = pair.slice(0, colonIdx).trim();
          if (/^(["']).*\1$|^-?\d+(\.\d+)?$/.test(key)) {
            if (seenKeys.has(key)) {
              issues.push({
                id: `line-${lineNum}-dup-dict-key`,
                line: lineNum,
                kind: 'logic',
                title: `Line ${lineNum}: Duplicate dictionary key ${key}`,
                explanation: `The key ${key} appears more than once in this dictionary. Later entries silently overwrite earlier ones.`,
                original: trimmed,
                replacement: '',
                fullLineFix: null,
              });
              break;
            }
            seenKeys.add(key);
          }
        }
      }
    }

    // 23. Missing comma in list literals like `[1 2 3]`
    if (!s.unclosedSingle) {
      const listMatch = cleanCode.match(/\[([^\[\]]+)\]/);
      if (listMatch) {
        const insideList = listMatch[1].trim();
        if (
          insideList &&
          !/\b(for|in|if|else|and|or|not|is)\b/.test(insideList) &&
          /\d\s+\d/.test(insideList)
        ) {
          pushIssue({
            id: `line-${lineNum}-missing-comma`,
            line: lineNum,
            kind: 'syntax',
            title: `Line ${lineNum}: Missing comma between items`,
            explanation:
              'Separate items inside a list with commas, for example: [1, 2, 3].',
            original: trimmed,
            replacement: '',
            fullLineFix: null,
          });
        }
      }
    }

    // 24. range(1, len(x)) skipping index 0
    if (/range\(\s*1\s*,\s*len\(([^)]+)\)\s*\)/.test(trimmed)) {
      const fixed = raw.replace(
        /range\(\s*1\s*,\s*len\(([^)]+)\)\s*\)/,
        'range(len($1))'
      );
      issues.push({
        id: `line-${lineNum}-range`,
        line: lineNum,
        kind: 'logic',
        title: `Line ${lineNum}: Loop skips the first item (index 0)`,
        explanation:
          'Python lists start at index 0. Starting range(1, ...) skips the very first element in your list.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 25. Accumulator reset inside loop (uses real loopStack for nested loops!)
    if (
      loopStack.length > 0 &&
      indent > loopStack[loopStack.length - 1] &&
      /^(total|sum|count|score)\s*=\s*0\b/.test(trimmed)
    ) {
      issues.push({
        id: `line-${lineNum}-reset`,
        line: lineNum,
        kind: 'logic',
        title: `Line ${lineNum}: Accumulator reset inside loop`,
        explanation:
          'Setting this variable to 0 inside the loop erases the previous total on every step. Remove this line so it keeps adding.',
        original: trimmed,
        replacement: '# Removed duplicate reset inside loop',
        fullLineFix: null,
        removeLine: true,
      });
    }

    // 26. Using "is" to compare values & "==" / "!=" with None
    if (!s.unclosedSingle) {
      if (/\b(if|elif|while)\b.*\bis\s+(\d+|["'][^"']+["'])/.test(trimmed)) {
        const fixed = raw.replace(/\bis\s+(\d+|["'][^"']+["'])/, '== $1');
        issues.push({
          id: `line-${lineNum}-is`,
          line: lineNum,
          kind: 'logic',
          title: `Line ${lineNum}: Use "==" instead of "is" for values`,
          explanation:
            '"is" checks if two variables are the exact same object in memory. Use "==" to compare numbers or text.',
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixed,
        });
      }
      if (/\b(if|elif|while)\b.*\s(==|!=)\s*None\b/.test(cleanCode)) {
        const isNotEq = /!=\s*None\b/.test(cleanCode);
        const fixed = raw.replace(
          isNotEq ? /!=\s*None\b/ : /==\s*None\b/,
          isNotEq ? 'is not None' : 'is None'
        );
        issues.push({
          id: `line-${lineNum}-none-eq`,
          line: lineNum,
          kind: 'logic',
          title: `Line ${lineNum}: Use "${isNotEq ? 'is not None' : 'is None'}"`,
          explanation:
            'In Python, compare against None using identity operators ("is None" / "is not None") instead of == or !=.',
          original: trimmed,
          replacement: fixed.trim(),
          fullLineFix: fixed,
        });
      }
    }

    // 27. Type-aware string + number concatenation (in print() AND assignments!)
    if (!s.unclosedSingle) {
      const strPlusVar = /(["'][^"']*["'])\s*\+\s*([a-zA-Z_]\w*)\b(?!\s*\()/;
      const concatMatch = codeNoComment.match(strPlusVar);
      if (concatMatch) {
        const varName = concatMatch[2];
        const varType = typeEnv.get(varName) ?? 'unknown';
        // Flag whenever var is known numeric OR inside print() with non-string var
        const isInsidePrint = /\bprint\s*\(/.test(codeNoComment);
        if (
          varType !== 'str' &&
          (varType === 'num' || varType === 'bool' || isInsidePrint) &&
          !codeNoComment.includes(`str(${varName})`)
        ) {
          const fixed = raw.replace(
            new RegExp(`\\+\\s*${varName}\\b`),
            `+ str(${varName})`
          );
          issues.push({
            id: `line-${lineNum}-concat`,
            line: lineNum,
            kind: 'logic',
            title: `Line ${lineNum}: Wrap "${varName}" with str() for text`,
            explanation:
              'Joining text and a number with + causes a TypeError at runtime. Wrap the number in str() first (or use an f-string).',
            original: trimmed,
            replacement: fixed.trim(),
            fullLineFix: fixed,
          });
        }
      } else {
        const varPlusStr = /(?:print\(\s*|^\s*[a-zA-Z_]\w*\s*=\s*)([a-zA-Z_]\w*)\s*\+\s*["'][^"']*["']/;
        const revMatch = codeNoComment.match(varPlusStr);
        if (revMatch) {
          const varName = revMatch[1];
          const varType = typeEnv.get(varName) ?? 'unknown';
          if (varType !== 'str' && !codeNoComment.includes(`str(${varName})`)) {
            const fixed = raw.replace(
              new RegExp(`\\b${varName}(\\s*\\+\\s*["'])`),
              `str(${varName})$1`
            );
            issues.push({
              id: `line-${lineNum}-rev-concat`,
              line: lineNum,
              kind: 'logic',
              title: `Line ${lineNum}: Wrap "${varName}" with str() for text`,
              explanation:
                'Joining a number and text with + causes a TypeError at runtime. Wrap the number in str() first (or use an f-string).',
              original: trimmed,
              replacement: fixed.trim(),
              fullLineFix: fixed,
            });
          }
        }
      }
    }

    // 28. Division precedence in total - discount / 2
    if (/total\s*-\s*discount\s*\/\s*2/.test(trimmed) && !trimmed.includes('(')) {
      const fixed = raw.replace(
        /total\s*-\s*discount\s*\/\s*2/,
        '(total - discount) / 2'
      );
      issues.push({
        id: `line-${lineNum}-precedence`,
        line: lineNum,
        kind: 'logic',
        title: `Line ${lineNum}: Division runs before subtraction`,
        explanation:
          'Python divides discount by 2 before subtracting from total. Add parentheses if you meant half of the discounted total.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // Update lightweight variable type map for subsequent lines
    const typeAssign = codeNoComment.trim().match(/^([a-zA-Z_]\w*)\s*=\s*(.+)$/);
    if (typeAssign && !/^(if|elif|while|for|return|def|class)\b/.test(codeNoComment.trim())) {
      typeEnv.set(typeAssign[1], inferExprType(typeAssign[2], typeEnv));
    }
  }

  // ── Pass 4: Scope-aware undefined variable / typo detection ──
  collectDefinedNamesAndCheckUndefined(scan.lines, syntaxLines, issues);

  // ── Pass 5: Parser-backed safety net for remaining Syntax/Indentation errors ──
  const hasUnsupportedSyntax = UNSUPPORTED_BY_RUNNER_RE.test(normalized);
  if (!hasUnsupportedSyntax) {
    const parserError = checkPythonSyntax(normalized);
    if (parserError) {
      const lineNum = Math.min(Math.max(1, parserError.line), Math.max(1, rawLines.length));
      const hasEarlierOrSameSyntaxIssue = issues.some(
        (issue) => issue.kind === 'syntax' && issue.line <= lineNum
      );
      if (!hasEarlierOrSameSyntaxIssue) {
        const rawLine = rawLines[lineNum - 1] ?? '';
        const trimmedLine = rawLine.trim();
        const { titleSuffix, explanation } = formatParserExplanation(
          parserError.errorType,
          parserError.message
        );
        let fullLineFix: string | null = null;
        if (
          parserError.errorType === 'IndentationError' &&
          parserError.message.toLowerCase().includes('expected an indented block') &&
          trimmedLine
        ) {
          fullLineFix = `    ${trimmedLine}`;
        } else if (parserError.message.toLowerCase().includes("expected ':'") && !rawLine.trimEnd().endsWith(':')) {
          fullLineFix = `${rawLine.trimEnd()}:`;
        }
        issues.push({
          id: `line-${lineNum}-parser-syntax`,
          line: lineNum,
          kind: 'syntax',
          title: `Line ${lineNum}: ${titleSuffix}`,
          explanation,
          original: trimmedLine || `Line ${lineNum}`,
          replacement: fullLineFix ? fullLineFix.trim() : '',
          fullLineFix,
        });
      }
    }
  }

  // Keep issues sorted cleanly by line number
  issues.sort((a, b) => a.line - b.line);
  return issues;
}

/**
 * Converts a runtime error from runPythonCode into a review card so learners
 * get clear line-level feedback (and a quick fix for common NameErrors like print(hello)).
 */
export function createRuntimeIssue(runResult: RunResult, code: string): CodeIssue | null {
  if (runResult.status !== 'error' || !runResult.errorMessage) {
    return null;
  }

  const lines = code.split('\n');
  const lineNum = Math.min(
    Math.max(1, runResult.errorLine ?? 1),
    Math.max(1, lines.length)
  );
  const rawLine = lines[lineNum - 1] ?? '';
  const trimmed = rawLine.trim();
  const indent = rawLine.slice(0, rawLine.length - rawLine.trimStart().length);
  const errType = runResult.errorType ?? 'RuntimeError';

  const nameErrMatch = runResult.errorMessage.match(/name '([a-zA-Z_]\w*)' is not defined/);
  if (errType === 'NameError' && nameErrMatch) {
    const missingName = nameErrMatch[1];
    const singlePrintRe = new RegExp(`^print\\s*\\(\\s*${missingName}\\s*\\)$`);
    if (singlePrintRe.test(trimmed)) {
      const fixed = `${indent}print("${missingName}")`;
      return {
        id: `line-${lineNum}-runtime-name-quote`,
        line: lineNum,
        kind: 'logic',
        title: `Line ${lineNum}: "${missingName}" is not defined — add quotes for text`,
        explanation: `Python looked for a variable named "${missingName}" and could not find one. If you want to print the word "${missingName}", wrap it in quotes.`,
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      };
    }
    return {
      id: `line-${lineNum}-runtime-name`,
      line: lineNum,
      kind: 'logic',
      title: `Line ${lineNum}: Variable "${missingName}" is not defined`,
      explanation: `Define "${missingName}" before using it here, check its spelling, or wrap it in quotes if it is meant to be text.`,
      original: trimmed,
      replacement: '',
      fullLineFix: null,
    };
  }

  if (errType === 'ZeroDivisionError') {
    return {
      id: `line-${lineNum}-runtime-zero-div`,
      line: lineNum,
      kind: 'logic',
      title: `Line ${lineNum}: Cannot divide by zero`,
      explanation:
        'Dividing by 0 stops the program with a ZeroDivisionError. Make sure the divisor is not 0 before dividing.',
      original: trimmed,
      replacement: '',
      fullLineFix: null,
    };
  }

  return {
    id: `line-${lineNum}-runtime-error`,
    line: lineNum,
    kind: errType === 'SyntaxError' || errType === 'IndentationError' ? 'syntax' : 'logic',
    title: `Line ${lineNum}: ${runResult.errorMessage}`,
    explanation:
      'Fix this runtime issue and run again to see your program output.',
    original: trimmed,
    replacement: '',
    fullLineFix: null,
  };
}
