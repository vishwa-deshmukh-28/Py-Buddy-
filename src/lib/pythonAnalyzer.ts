import type { CodeIssue } from '../types/pybuddy';

/**
 * Strips string literals and trailing comments so bracket/keyword checks
 * do not trigger on characters inside quotes.
 */
function stripStringsAndComments(line: string): string {
  let result = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote) {
      if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      result += ' ';
      continue;
    }
    if (ch === '#') {
      break;
    }
    result += ch;
  }

  return result;
}

export function analyzePython(code: string): CodeIssue[] {
  const lines = code.split('\n');
  const issues: CodeIssue[] = [];
  let inLoop = false;
  let loopIndent = 0;

  lines.forEach((raw, idx) => {
    const lineNum = idx + 1;
    const trimmed = raw.trim();
    const indent = raw.length - raw.trimStart().length;

    if (!trimmed || trimmed.startsWith('#')) {
      return;
    }

    if (/^(for|while)\b/.test(trimmed)) {
      inLoop = true;
      loopIndent = indent;
    } else if (indent <= loopIndent && !/^(for|while)\b/.test(trimmed)) {
      inLoop = false;
    }

    // 1. "else if" instead of "elif"
    if (/^else\s+if\b/.test(trimmed)) {
      const fixed = raw.replace(/\belse\s+if\b/, 'elif');
      issues.push({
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

    // 2. Missing colon at end of block header
    const blockHeader = /^(if|elif|else|for|while|def|class|try|except|finally|with)\b/;
    const codeNoComment = raw.replace(/\s+#.*$/, '').trimEnd();
    if (blockHeader.test(trimmed) && !codeNoComment.trimEnd().endsWith(':')) {
      const fixed = raw.replace(/\s*$/, ':');
      issues.push({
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

    // 3. Single "=" used in condition
    const condAssign = /^((?:if|elif|while)\s+[^=!<>]+?)\s=\s([^=].*)$/;
    if (condAssign.test(trimmed)) {
      const fixed = raw.replace(/([^=!<>])\s=\s([^=])/, '$1 == $2');
      issues.push({
        id: `line-${lineNum}-eq`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Assignment "=" used in condition`,
        explanation:
          'A single = stores a value, while == checks if two values are equal. Use == inside if/elif/while.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 4. Reversed comparison operators "=<" or "=>"
    const cleanCode = stripStringsAndComments(trimmed);
    if (/=<|=>/.test(cleanCode)) {
      const fixed = raw.replace(/=</g, '<=').replace(/=>/g, '>=');
      issues.push({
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

    // 5. Python 2 print statement without parentheses
    const printNoParen = /^print\s+(?!\()(.+)$/;
    if (printNoParen.test(trimmed) && !/^print\s*=/.test(trimmed)) {
      const fixed = raw.replace(/^(\s*)print\s+(.+)$/, '$1print($2)');
      issues.push({
        id: `line-${lineNum}-print`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Missing parentheses in print()`,
        explanation:
          'In Python 3, print is a function and needs parentheses around what you want to display.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 6. Unclosed or extra parentheses (checked outside strings/comments)
    const openParens = (cleanCode.match(/\(/g) || []).length;
    const closeParens = (cleanCode.match(/\)/g) || []).length;
    if (openParens > closeParens) {
      const fixed = raw + ')'.repeat(openParens - closeParens);
      issues.push({
        id: `line-${lineNum}-paren`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Unclosed parenthesis`,
        explanation:
          'There is an opening "(" without a matching closing ")" on this line.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    } else if (closeParens > openParens) {
      const extra = closeParens - openParens;
      let fixed = raw;
      for (let k = 0; k < extra; k++) {
        fixed = fixed.replace(/\)\s*$/, '');
      }
      issues.push({
        id: `line-${lineNum}-extra-paren`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Extra closing parenthesis`,
        explanation:
          'There is a closing ")" without a matching opening "(" on this line.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed !== raw ? fixed : null,
      });
    }

    // 7. Unclosed square brackets
    const openBrackets = (cleanCode.match(/\[/g) || []).length;
    const closeBrackets = (cleanCode.match(/\]/g) || []).length;
    if (openBrackets > closeBrackets) {
      const fixed = raw + ']'.repeat(openBrackets - closeBrackets);
      issues.push({
        id: `line-${lineNum}-bracket`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Unclosed square bracket`,
        explanation:
          'There is an opening "[" without a matching closing "]" on this line.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 8. Lowercase boolean or null literals (true / false / null)
    const jsLiteralMatch = cleanCode.match(/\b(true|false|null)\b/);
    if (jsLiteralMatch) {
      const literal = jsLiteralMatch[1];
      const pyLiteral =
        literal === 'true' ? 'True' : literal === 'false' ? 'False' : 'None';
      const fixed = raw.replace(new RegExp(`\\b${literal}\\b`), pyLiteral);
      issues.push({
        id: `line-${lineNum}-literal`,
        line: lineNum,
        kind: 'syntax',
        title: `Line ${lineNum}: Use "${pyLiteral}" instead of "${literal}"`,
        explanation: `Python capitalizes True and False, and uses None instead of null.`,
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 9. range(1, len(x)) skipping index 0
    const rangeOneMatch = trimmed.match(/range\(\s*1\s*,\s*len\(([^)]+)\)\s*\)/);
    if (rangeOneMatch) {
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

    // 10. Accumulator reset inside loop
    if (
      inLoop &&
      indent > loopIndent &&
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

    // 11. Using "is" to compare values
    const isCompareMatch = trimmed.match(
      /\b(if|elif|while)\b.*\bis\s+(\d+|["'][^"']+["'])/
    );
    if (isCompareMatch) {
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

    // 12. String + variable concatenation in print()
    const strPlusVar = /print\(\s*["'][^"']*["']\s*\+\s*([a-zA-Z_]\w*)\s*\)/;
    const concatMatch = trimmed.match(strPlusVar);
    if (concatMatch && !trimmed.includes(`str(${concatMatch[1]})`)) {
      const varName = concatMatch[1];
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
          'Joining text and a number with + causes a TypeError at runtime. Wrap the number in str() first.',
        original: trimmed,
        replacement: fixed.trim(),
        fullLineFix: fixed,
      });
    }

    // 13. Division precedence in total - discount / 2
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
  });

  return issues;
}
