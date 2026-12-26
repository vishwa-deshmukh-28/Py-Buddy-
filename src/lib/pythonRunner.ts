export interface RunResult {
  status: 'success' | 'error';
  stdout: string[];
  errorType?: string;
  errorMessage?: string;
  errorLine?: number;
  durationMs: number;
}

export interface SyntaxCheckError {
  errorType: string;
  message: string;
  line: number;
}

class PyRuntimeError extends Error {
  errorType: string;
  line?: number;

  constructor(errorType: string, message: string, line?: number) {
    super(`${errorType}: ${message}`);
    this.errorType = errorType;
    this.line = line;
  }
}

// ============================================================================
// Runtime Value Representation
// ============================================================================

type PyValue =
  | { type: 'int'; value: number }
  | { type: 'float'; value: number }
  | { type: 'bool'; value: boolean }
  | { type: 'str'; value: string }
  | { type: 'none' }
  | { type: 'list'; items: PyValue[] }
  | { type: 'tuple'; items: PyValue[] }
  | { type: 'dict'; entries: Map<string, { key: PyValue; value: PyValue }> }
  | { type: 'range'; start: number; stop: number; step: number }
  | {
      type: 'func';
      name: string;
      params: { name: string; defaultExpr?: Expr }[];
      body: Stmt[];
      closure: Env;
    }
  | {
      type: 'builtin';
      name: string;
      fn: (
        args: PyValue[],
        kwargs: Record<string, PyValue>,
        ctx: ExecCtx,
        line: number
      ) => PyValue;
    };

const PY_NONE: PyValue = { type: 'none' };

function pyTypeName(v: PyValue): string {
  switch (v.type) {
    case 'int':
      return 'int';
    case 'float':
      return 'float';
    case 'bool':
      return 'bool';
    case 'str':
      return 'str';
    case 'none':
      return 'NoneType';
    case 'list':
      return 'list';
    case 'tuple':
      return 'tuple';
    case 'dict':
      return 'dict';
    case 'range':
      return 'range';
    case 'func':
      return 'function';
    case 'builtin':
      return 'builtin_function_or_method';
  }
}

function formatFloat(n: number): string {
  if (Number.isNaN(n)) return 'nan';
  if (!Number.isFinite(n)) return n > 0 ? 'inf' : '-inf';
  if (Object.is(n, -0)) return '-0.0';
  if (Number.isInteger(n)) return `${n}.0`;
  return String(Number(n.toPrecision(15)));
}

function pyStr(v: PyValue): string {
  switch (v.type) {
    case 'int':
      return String(v.value);
    case 'float':
      return formatFloat(v.value);
    case 'bool':
      return v.value ? 'True' : 'False';
    case 'str':
      return v.value;
    case 'none':
      return 'None';
    case 'list':
      return `[${v.items.map(pyRepr).join(', ')}]`;
    case 'tuple':
      if (v.items.length === 1) return `(${pyRepr(v.items[0])},)`;
      return `(${v.items.map(pyRepr).join(', ')})`;
    case 'dict': {
      const pairs: string[] = [];
      v.entries.forEach(({ key, value }) => {
        pairs.push(`${pyRepr(key)}: ${pyRepr(value)}`);
      });
      return `{${pairs.join(', ')}}`;
    }
    case 'range':
      return v.step === 1
        ? `range(${v.start}, ${v.stop})`
        : `range(${v.start}, ${v.stop}, ${v.step})`;
    case 'func':
      return `<function ${v.name}>`;
    case 'builtin':
      return `<built-in function ${v.name}>`;
  }
}

function pyRepr(v: PyValue): string {
  if (v.type === 'str') {
    const escaped = v.value
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t');
    return `'${escaped}'`;
  }
  return pyStr(v);
}

function isNumeric(v: PyValue): v is { type: 'int' | 'float'; value: number } | { type: 'bool'; value: boolean } {
  return v.type === 'int' || v.type === 'float' || v.type === 'bool';
}

function toNum(v: PyValue): number {
  if (v.type === 'bool') return v.value ? 1 : 0;
  if (v.type === 'int' || v.type === 'float') return v.value;
  throw new PyRuntimeError('TypeError', `expected number, got '${pyTypeName(v)}'`);
}

function isTruthy(v: PyValue): boolean {
  switch (v.type) {
    case 'none':
      return false;
    case 'bool':
      return v.value;
    case 'int':
    case 'float':
      return v.value !== 0;
    case 'str':
      return v.value.length > 0;
    case 'list':
    case 'tuple':
      return v.items.length > 0;
    case 'dict':
      return v.entries.size > 0;
    case 'range':
      return rangeLength(v.start, v.stop, v.step) > 0;
    default:
      return true;
  }
}

function rangeLength(start: number, stop: number, step: number): number {
  if (step > 0 && start < stop) {
    return Math.floor((stop - start - 1) / step) + 1;
  }
  if (step < 0 && start > stop) {
    return Math.floor((start - stop - 1) / -step) + 1;
  }
  return 0;
}

function pyEquals(a: PyValue, b: PyValue): boolean {
  if (isNumeric(a) && isNumeric(b)) {
    return toNum(a) === toNum(b);
  }
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'none':
      return true;
    case 'str':
      return a.value === (b as { type: 'str'; value: string }).value;
    case 'list':
    case 'tuple': {
      const bi = (b as { items: PyValue[] }).items;
      if (a.items.length !== bi.length) return false;
      return a.items.every((item, i) => pyEquals(item, bi[i]));
    }
    case 'dict': {
      const bd = (b as { type: 'dict'; entries: Map<string, { key: PyValue; value: PyValue }> }).entries;
      if (a.entries.size !== bd.size) return false;
      for (const [k, entry] of a.entries.entries()) {
        const other = bd.get(k);
        if (!other || !pyEquals(entry.value, other.value)) return false;
      }
      return true;
    }
    default:
      return a === b;
  }
}

function pyCompare(a: PyValue, b: PyValue, line: number): number {
  if (isNumeric(a) && isNumeric(b)) {
    const diff = toNum(a) - toNum(b);
    return diff < 0 ? -1 : diff > 0 ? 1 : 0;
  }
  if (a.type === 'str' && b.type === 'str') {
    return a.value < b.value ? -1 : a.value > b.value ? 1 : 0;
  }
  if ((a.type === 'list' && b.type === 'list') || (a.type === 'tuple' && b.type === 'tuple')) {
    const len = Math.min(a.items.length, b.items.length);
    for (let i = 0; i < len; i++) {
      const cmp = pyCompare(a.items[i], b.items[i], line);
      if (cmp !== 0) return cmp;
    }
    return a.items.length - b.items.length;
  }
  throw new PyRuntimeError(
    'TypeError',
    `comparison not supported between instances of '${pyTypeName(a)}' and '${pyTypeName(b)}'`,
    line
  );
}

function dictKey(v: PyValue, line: number): string {
  switch (v.type) {
    case 'str':
      return `s:${v.value}`;
    case 'int':
    case 'float':
    case 'bool':
      return `n:${toNum(v)}`;
    case 'none':
      return 'none';
    case 'tuple':
      return `t:(${v.items.map((x) => dictKey(x, line)).join(',')})`;
    default:
      throw new PyRuntimeError('TypeError', `unhashable type: '${pyTypeName(v)}'`, line);
  }
}

function toIterable(v: PyValue, line: number): PyValue[] {
  switch (v.type) {
    case 'list':
    case 'tuple':
      return [...v.items];
    case 'str':
      return v.value.split('').map((ch) => ({ type: 'str', value: ch }));
    case 'dict':
      return Array.from(v.entries.values()).map((e) => e.key);
    case 'range': {
      const len = rangeLength(v.start, v.stop, v.step);
      if (len > 10000) {
        throw new PyRuntimeError('RuntimeError', 'Range is too large for browser execution (limit 10,000 items)', line);
      }
      const out: PyValue[] = [];
      for (let i = 0; i < len; i++) {
        out.push({ type: 'int', value: v.start + i * v.step });
      }
      return out;
    }
    default:
      throw new PyRuntimeError('TypeError', `'${pyTypeName(v)}' object is not iterable`, line);
  }
}

// ============================================================================
// Tokenizer
// ============================================================================

type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'FSTRING'
  | 'NAME'
  | 'OP'
  | 'NEWLINE'
  | 'INDENT'
  | 'DEDENT'
  | 'EOF';

interface Token {
  type: TokenType;
  value: string;
  line: number;
}

const MULTI_OPS = new Set([
  '==',
  '!=',
  '<=',
  '>=',
  '//',
  '**',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '//=',
  '**=',
]);

const SINGLE_OPS = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '=',
  '<',
  '>',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  ':',
  '.',
]);

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const indentStack: number[] = [0];
  let parenDepth = 0;

  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  let lineIdx = 0;
  let continuedLine = false;

  while (lineIdx < rawLines.length) {
    const lineNum = lineIdx + 1;
    const rawLine = rawLines[lineIdx];

    // Skip blank or comment-only lines when not inside parens or continuation
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      lineIdx += 1;
      continue;
    }

    // Indentation handling (only at bracket depth 0 and not after backslash continuation)
    let col = 0;
    if (parenDepth === 0 && !continuedLine) {
      let indent = 0;
      while (col < rawLine.length) {
        if (rawLine[col] === ' ') {
          indent += 1;
          col += 1;
        } else if (rawLine[col] === '\t') {
          indent += 4;
          col += 1;
        } else {
          break;
        }
      }

      const currentIndent = indentStack[indentStack.length - 1];
      if (indent > currentIndent) {
        indentStack.push(indent);
        tokens.push({ type: 'INDENT', value: '', line: lineNum });
      } else if (indent < currentIndent) {
        while (indentStack.length > 1 && indent < indentStack[indentStack.length - 1]) {
          indentStack.pop();
          tokens.push({ type: 'DEDENT', value: '', line: lineNum });
        }
        if (indent !== indentStack[indentStack.length - 1]) {
          throw new PyRuntimeError(
            'IndentationError',
            'unindent does not match any outer indentation level',
            lineNum
          );
        }
      }
    }
    continuedLine = false;

    // Scan tokens on line
    let currentLine = rawLine;
    let currentLineNum = lineNum;
    while (col < currentLine.length) {
      const ch = currentLine[col];

      if (ch === ' ' || ch === '\t') {
        col += 1;
        continue;
      }

      if (ch === '#') {
        break;
      }

      // Explicit line continuation with backslash at end of line
      if (ch === '\\' && currentLine.slice(col + 1).trim() === '') {
        continuedLine = true;
        break;
      }

      // String literal with optional prefix (f, F, r, R, u, U, b, B, rf, fr, etc.)
      let prefixLen = 0;
      let isFString = false;
      let isRaw = false;
      const twoPrefix = currentLine.slice(col, col + 2).toLowerCase();
      const onePrefix = ch.toLowerCase();
      if (
        (twoPrefix === 'rf' || twoPrefix === 'fr' || twoPrefix === 'rb' || twoPrefix === 'br') &&
        col + 2 < currentLine.length &&
        (currentLine[col + 2] === '"' || currentLine[col + 2] === "'")
      ) {
        prefixLen = 2;
        isFString = twoPrefix.includes('f');
        isRaw = twoPrefix.includes('r');
      } else if (
        (onePrefix === 'f' || onePrefix === 'r' || onePrefix === 'u' || onePrefix === 'b') &&
        col + 1 < currentLine.length &&
        (currentLine[col + 1] === '"' || currentLine[col + 1] === "'")
      ) {
        prefixLen = 1;
        isFString = onePrefix === 'f';
        isRaw = onePrefix === 'r';
      }

      if (prefixLen > 0 || ch === '"' || ch === "'") {
        const strStartLine = currentLineNum;
        col += prefixLen;
        const quote = currentLine[col];
        const isTriple = currentLine.slice(col, col + 3) === quote.repeat(3);
        const delim = isTriple ? quote.repeat(3) : quote;
        col += delim.length;
        let strVal = '';
        let closed = false;

        let fBraceDepth = 0;
        let innerQuote: '"' | "'" | null = null;

        while (true) {
          while (col < currentLine.length) {
            const c = currentLine[col];
            if (!isRaw && c === '\\' && col + 1 < currentLine.length) {
              const next = currentLine[col + 1];
              if (next === 'n') strVal += '\n';
              else if (next === 't') strVal += '\t';
              else if (next === 'r') strVal += '\r';
              else if (next === '\\') strVal += '\\';
              else if (next === "'") strVal += "'";
              else if (next === '"') strVal += '"';
              else strVal += '\\' + next;
              col += 2;
              continue;
            }
            if (isRaw && c === '\\' && col + 1 < currentLine.length) {
              strVal += c + currentLine[col + 1];
              col += 2;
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
              strVal += c;
              col += 1;
              continue;
            }
            if (isFString && c === '{') {
              if (currentLine[col + 1] === '{') {
                strVal += '{{';
                col += 2;
                continue;
              }
              fBraceDepth = 1;
              strVal += c;
              col += 1;
              continue;
            }
            if (isTriple) {
              if (currentLine.slice(col, col + 3) === delim) {
                closed = true;
                col += 3;
                break;
              }
            } else if (c === quote) {
              closed = true;
              col += 1;
              break;
            }
            strVal += c;
            col += 1;
          }

          if (closed) break;
          if (!isTriple) break;
          // Advance to next line for multiline triple-quoted string
          lineIdx += 1;
          if (lineIdx >= rawLines.length) break;
          strVal += '\n';
          currentLine = rawLines[lineIdx];
          currentLineNum = lineIdx + 1;
          col = 0;
        }

        if (!closed) {
          throw new PyRuntimeError('SyntaxError', 'unterminated string literal', strStartLine);
        }
        tokens.push({
          type: isFString ? 'FSTRING' : 'STRING',
          value: strVal,
          line: strStartLine,
        });
        continue;
      }

      // Numbers
      if (/\d/.test(ch) || (ch === '.' && col + 1 < currentLine.length && /\d/.test(currentLine[col + 1]))) {
        let numStr = '';
        let hasDot = false;
        while (col < currentLine.length) {
          const c = currentLine[col];
          if (/\d/.test(c)) {
            numStr += c;
            col += 1;
          } else if (c === '.' && !hasDot) {
            hasDot = true;
            numStr += c;
            col += 1;
          } else if (c === '_') {
            col += 1;
          } else {
            break;
          }
        }
        tokens.push({ type: 'NUMBER', value: numStr, line: currentLineNum });
        continue;
      }

      // Identifiers & Keywords
      if (/[a-zA-Z_]/.test(ch)) {
        let name = '';
        while (col < currentLine.length && /[a-zA-Z0-9_]/.test(currentLine[col])) {
          name += currentLine[col];
          col += 1;
        }
        tokens.push({ type: 'NAME', value: name, line: currentLineNum });
        continue;
      }

      // Operators & Delimiters (3-char, 2-char, 1-char)
      const three = currentLine.slice(col, col + 3);
      if (MULTI_OPS.has(three)) {
        tokens.push({ type: 'OP', value: three, line: currentLineNum });
        col += 3;
        continue;
      }
      const two = currentLine.slice(col, col + 2);
      if (MULTI_OPS.has(two)) {
        tokens.push({ type: 'OP', value: two, line: currentLineNum });
        col += 2;
        continue;
      }
      if (SINGLE_OPS.has(ch)) {
        if (ch === '(' || ch === '[' || ch === '{') parenDepth += 1;
        if (ch === ')' || ch === ']' || ch === '}') parenDepth = Math.max(0, parenDepth - 1);
        tokens.push({ type: 'OP', value: ch, line: currentLineNum });
        col += 1;
        continue;
      }

      throw new PyRuntimeError('SyntaxError', `unexpected character '${ch}'`, currentLineNum);
    }

    if (parenDepth === 0 && !continuedLine) {
      tokens.push({ type: 'NEWLINE', value: '\n', line: currentLineNum });
    }
    lineIdx += 1;
  }

  while (indentStack.length > 1) {
    indentStack.pop();
    tokens.push({ type: 'DEDENT', value: '', line: rawLines.length });
  }
  tokens.push({ type: 'EOF', value: '', line: rawLines.length });
  return tokens;
}

// ============================================================================
// AST Types
// ============================================================================

type Target =
  | { kind: 'name'; name: string; line: number }
  | { kind: 'index'; obj: Expr; index: Expr; line: number }
  | { kind: 'tuple'; targets: Target[]; line: number };

type Stmt =
  | { kind: 'assign'; target: Target; value: Expr; line: number }
  | { kind: 'augassign'; target: Target; op: string; value: Expr; line: number }
  | { kind: 'expr'; expr: Expr; line: number }
  | {
      kind: 'if';
      branches: { cond: Expr; body: Stmt[] }[];
      elseBody: Stmt[];
      line: number;
    }
  | { kind: 'for'; target: Target; iter: Expr; body: Stmt[]; line: number }
  | { kind: 'while'; cond: Expr; body: Stmt[]; line: number }
  | {
      kind: 'def';
      name: string;
      params: { name: string; defaultExpr?: Expr }[];
      body: Stmt[];
      line: number;
    }
  | { kind: 'return'; value: Expr | null; line: number }
  | { kind: 'break'; line: number }
  | { kind: 'continue'; line: number }
  | { kind: 'pass'; line: number };

type Expr =
  | { kind: 'literal'; value: PyValue; line: number }
  | { kind: 'fstring'; raw: string; line: number }
  | { kind: 'name'; name: string; line: number }
  | { kind: 'list'; items: Expr[]; line: number }
  | {
      kind: 'listcomp';
      expr: Expr;
      target: Target;
      iter: Expr;
      cond?: Expr;
      line: number;
    }
  | { kind: 'tuple'; items: Expr[]; line: number }
  | { kind: 'dict'; entries: { key: Expr; value: Expr }[]; line: number }
  | { kind: 'unary'; op: string; operand: Expr; line: number }
  | { kind: 'binary'; op: string; left: Expr; right: Expr; line: number }
  | {
      kind: 'compare';
      left: Expr;
      ops: string[];
      comparators: Expr[];
      line: number;
    }
  | { kind: 'boolop'; op: 'and' | 'or'; values: Expr[]; line: number }
  | { kind: 'ternary'; body: Expr; cond: Expr; orelse: Expr; line: number }
  | {
      kind: 'call';
      callee: Expr;
      args: Expr[];
      kwargs: { name: string; value: Expr }[];
      line: number;
    }
  | { kind: 'attr'; obj: Expr; attr: string; line: number }
  | { kind: 'index'; obj: Expr; index: Expr; line: number }
  | {
      kind: 'slice';
      obj: Expr;
      start: Expr | null;
      stop: Expr | null;
      step: Expr | null;
      line: number;
    };

// ============================================================================
// Recursive-Descent Parser
// ============================================================================

const AUG_OPS = new Set(['+=', '-=', '*=', '/=', '%=', '//=', '**=']);

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return tok;
  }

  private matchOp(op: string): boolean {
    const tok = this.peek();
    if (tok.type === 'OP' && tok.value === op) {
      this.advance();
      return true;
    }
    return false;
  }

  private matchKeyword(kw: string): boolean {
    const tok = this.peek();
    if (tok.type === 'NAME' && tok.value === kw) {
      this.advance();
      return true;
    }
    return false;
  }

  private expectOp(op: string): Token {
    const tok = this.peek();
    if (tok.type === 'OP' && tok.value === op) {
      return this.advance();
    }
    throw new PyRuntimeError('SyntaxError', `expected '${op}'`, tok.line);
  }

  private expectNewlineOrEof(): void {
    const tok = this.peek();
    if (tok.type === 'NEWLINE') {
      this.advance();
    } else if (tok.type !== 'EOF' && tok.type !== 'DEDENT') {
      throw new PyRuntimeError('SyntaxError', `unexpected token '${tok.value}'`, tok.line);
    }
  }

  parseProgram(): Stmt[] {
    const stmts: Stmt[] = [];
    while (this.peek().type !== 'EOF') {
      if (this.peek().type === 'NEWLINE') {
        this.advance();
        continue;
      }
      stmts.push(this.parseStmt());
    }
    return stmts;
  }

  private parseSuite(): Stmt[] {
    this.expectOp(':');
    if (this.peek().type !== 'NEWLINE') {
      const single = this.parseSimpleStmt();
      return [single];
    }
    this.advance(); // consume NEWLINE
    if (this.peek().type !== 'INDENT') {
      throw new PyRuntimeError('IndentationError', 'expected an indented block', this.peek().line);
    }
    this.advance(); // consume INDENT
    const body: Stmt[] = [];
    while (this.peek().type !== 'DEDENT' && this.peek().type !== 'EOF') {
      if (this.peek().type === 'NEWLINE') {
        this.advance();
        continue;
      }
      body.push(this.parseStmt());
    }
    if (this.peek().type === 'DEDENT') {
      this.advance();
    }
    return body;
  }

  private parseStmt(): Stmt {
    const tok = this.peek();
    if (tok.type === 'NAME') {
      if (tok.value === 'if') return this.parseIf();
      if (tok.value === 'for') return this.parseFor();
      if (tok.value === 'while') return this.parseWhile();
      if (tok.value === 'def') return this.parseDef();
    }
    return this.parseSimpleStmt();
  }

  private parseIf(): Stmt {
    const startTok = this.advance(); // 'if'
    const cond = this.parseExpr();
    const body = this.parseSuite();
    const branches = [{ cond, body }];
    let elseBody: Stmt[] = [];

    while (this.matchKeyword('elif')) {
      const elifCond = this.parseExpr();
      const elifBody = this.parseSuite();
      branches.push({ cond: elifCond, body: elifBody });
    }
    if (this.matchKeyword('else')) {
      elseBody = this.parseSuite();
    }
    return { kind: 'if', branches, elseBody, line: startTok.line };
  }

  private parseFor(): Stmt {
    const startTok = this.advance(); // 'for'
    const target = this.parseForTarget();
    if (!this.matchKeyword('in')) {
      throw new PyRuntimeError('SyntaxError', "expected 'in' in for loop", this.peek().line);
    }
    const iter = this.parseExprList();
    const body = this.parseSuite();
    return { kind: 'for', target, iter, body, line: startTok.line };
  }

  private parseForTarget(): Target {
    const targets: Target[] = [];
    const first = this.peek();
    if (first.type !== 'NAME') {
      throw new PyRuntimeError('SyntaxError', 'invalid loop variable', first.line);
    }
    targets.push({ kind: 'name', name: this.advance().value, line: first.line });
    while (this.matchOp(',')) {
      const next = this.peek();
      if (next.type !== 'NAME') break;
      targets.push({ kind: 'name', name: this.advance().value, line: next.line });
    }
    return targets.length === 1
      ? targets[0]
      : { kind: 'tuple', targets, line: first.line };
  }

  private parseWhile(): Stmt {
    const startTok = this.advance(); // 'while'
    const cond = this.parseExpr();
    const body = this.parseSuite();
    return { kind: 'while', cond, body, line: startTok.line };
  }

  private parseDef(): Stmt {
    const startTok = this.advance(); // 'def'
    const nameTok = this.peek();
    if (nameTok.type !== 'NAME') {
      throw new PyRuntimeError('SyntaxError', 'expected function name', nameTok.line);
    }
    this.advance();
    this.expectOp('(');
    const params: { name: string; defaultExpr?: Expr }[] = [];
    if (!this.matchOp(')')) {
      do {
        if (this.peek().type === 'OP' && this.peek().value === ')') break;
        const pTok = this.peek();
        if (pTok.type !== 'NAME') {
          throw new PyRuntimeError('SyntaxError', 'expected parameter name', pTok.line);
        }
        this.advance();
        let defaultExpr: Expr | undefined;
        if (this.matchOp('=')) {
          defaultExpr = this.parseExpr();
        }
        params.push({ name: pTok.value, defaultExpr });
      } while (this.matchOp(','));
      this.expectOp(')');
    }
    const body = this.parseSuite();
    return { kind: 'def', name: nameTok.value, params, body, line: startTok.line };
  }

  private parseSimpleStmt(): Stmt {
    const tok = this.peek();
    if (this.matchKeyword('pass')) {
      this.expectNewlineOrEof();
      return { kind: 'pass', line: tok.line };
    }
    if (this.matchKeyword('break')) {
      this.expectNewlineOrEof();
      return { kind: 'break', line: tok.line };
    }
    if (this.matchKeyword('continue')) {
      this.expectNewlineOrEof();
      return { kind: 'continue', line: tok.line };
    }
    if (this.matchKeyword('return')) {
      if (this.peek().type === 'NEWLINE' || this.peek().type === 'EOF') {
        this.expectNewlineOrEof();
        return { kind: 'return', value: null, line: tok.line };
      }
      const value = this.parseExprList();
      this.expectNewlineOrEof();
      return { kind: 'return', value, line: tok.line };
    }

    const expr = this.parseExprList();

    if (this.matchOp('=')) {
      const target = this.exprToTarget(expr);
      const value = this.parseExprList();
      this.expectNewlineOrEof();
      return { kind: 'assign', target, value, line: tok.line };
    }

    const next = this.peek();
    if (next.type === 'OP' && AUG_OPS.has(next.value)) {
      const op = this.advance().value;
      const target = this.exprToTarget(expr);
      const value = this.parseExprList();
      this.expectNewlineOrEof();
      return { kind: 'augassign', target, op, value, line: tok.line };
    }

    this.expectNewlineOrEof();
    return { kind: 'expr', expr, line: tok.line };
  }

  private exprToTarget(expr: Expr): Target {
    if (expr.kind === 'name') {
      return { kind: 'name', name: expr.name, line: expr.line };
    }
    if (expr.kind === 'index') {
      return { kind: 'index', obj: expr.obj, index: expr.index, line: expr.line };
    }
    if (expr.kind === 'tuple' || expr.kind === 'list') {
      return {
        kind: 'tuple',
        targets: expr.items.map((item) => this.exprToTarget(item)),
        line: expr.line,
      };
    }
    throw new PyRuntimeError('SyntaxError', 'cannot assign to expression', expr.line);
  }

  private parseExprList(): Expr {
    const first = this.parseExpr();
    if (!this.matchOp(',')) {
      return first;
    }
    const items = [first];
    while (
      this.peek().type !== 'NEWLINE' &&
      this.peek().type !== 'EOF' &&
      !(this.peek().type === 'OP' && (this.peek().value === '=' || this.peek().value === ':'))
    ) {
      items.push(this.parseExpr());
      if (!this.matchOp(',')) break;
    }
    return { kind: 'tuple', items, line: first.line };
  }

  parseExpr(): Expr {
    const expr = this.parseOr();
    if (this.matchKeyword('if')) {
      const cond = this.parseOr();
      if (!this.matchKeyword('else')) {
        throw new PyRuntimeError('SyntaxError', "expected 'else' in conditional expression", this.peek().line);
      }
      const orelse = this.parseExpr();
      return { kind: 'ternary', body: expr, cond, orelse, line: expr.line };
    }
    return expr;
  }

  private parseOr(): Expr {
    const left = this.parseAnd();
    const values = [left];
    while (this.matchKeyword('or')) {
      values.push(this.parseAnd());
    }
    return values.length === 1 ? left : { kind: 'boolop', op: 'or', values, line: left.line };
  }

  private parseAnd(): Expr {
    const left = this.parseNot();
    const values = [left];
    while (this.matchKeyword('and')) {
      values.push(this.parseNot());
    }
    return values.length === 1 ? left : { kind: 'boolop', op: 'and', values, line: left.line };
  }

  private parseNot(): Expr {
    const tok = this.peek();
    if (this.matchKeyword('not')) {
      return { kind: 'unary', op: 'not', operand: this.parseNot(), line: tok.line };
    }
    return this.parseCompare();
  }

  private parseCompare(): Expr {
    const left = this.parseAdd();
    const ops: string[] = [];
    const comparators: Expr[] = [];

    while (true) {
      const tok = this.peek();
      if (
        tok.type === 'OP' &&
        (tok.value === '==' ||
          tok.value === '!=' ||
          tok.value === '<' ||
          tok.value === '<=' ||
          tok.value === '>' ||
          tok.value === '>=')
      ) {
        this.advance();
        ops.push(tok.value);
        comparators.push(this.parseAdd());
      } else if (tok.type === 'NAME' && tok.value === 'in') {
        this.advance();
        ops.push('in');
        comparators.push(this.parseAdd());
      } else if (
        tok.type === 'NAME' &&
        tok.value === 'not' &&
        this.peek(1).type === 'NAME' &&
        this.peek(1).value === 'in'
      ) {
        this.advance();
        this.advance();
        ops.push('not in');
        comparators.push(this.parseAdd());
      } else if (tok.type === 'NAME' && tok.value === 'is') {
        this.advance();
        if (this.matchKeyword('not')) {
          ops.push('is not');
        } else {
          ops.push('is');
        }
        comparators.push(this.parseAdd());
      } else {
        break;
      }
    }

    if (ops.length === 0) return left;
    return { kind: 'compare', left, ops, comparators, line: left.line };
  }

  private parseAdd(): Expr {
    let expr = this.parseMul();
    while (this.peek().type === 'OP' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.advance().value;
      const right = this.parseMul();
      expr = { kind: 'binary', op, left: expr, right, line: expr.line };
    }
    return expr;
  }

  private parseMul(): Expr {
    let expr = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '*' ||
        this.peek().value === '/' ||
        this.peek().value === '//' ||
        this.peek().value === '%')
    ) {
      const op = this.advance().value;
      const right = this.parseUnary();
      expr = { kind: 'binary', op, left: expr, right, line: expr.line };
    }
    return expr;
  }

  private parseUnary(): Expr {
    const tok = this.peek();
    if (tok.type === 'OP' && (tok.value === '+' || tok.value === '-')) {
      this.advance();
      return { kind: 'unary', op: tok.value, operand: this.parseUnary(), line: tok.line };
    }
    return this.parsePower();
  }

  private parsePower(): Expr {
    const base = this.parsePostfix();
    if (this.matchOp('**')) {
      const exp = this.parseUnary();
      return { kind: 'binary', op: '**', left: base, right: exp, line: base.line };
    }
    return base;
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.matchOp('(')) {
        const args: Expr[] = [];
        const kwargs: { name: string; value: Expr }[] = [];
        if (!this.matchOp(')')) {
          do {
            if (this.peek().type === 'OP' && this.peek().value === ')') break;
            if (
              this.peek().type === 'NAME' &&
              this.peek(1).type === 'OP' &&
              this.peek(1).value === '='
            ) {
              const kwName = this.advance().value;
              this.advance(); // '='
              kwargs.push({ name: kwName, value: this.parseExpr() });
            } else {
              args.push(this.parseExpr());
            }
          } while (this.matchOp(','));
          const nextTok = this.peek();
          if (
            nextTok.type === 'NAME' ||
            nextTok.type === 'NUMBER' ||
            nextTok.type === 'STRING' ||
            nextTok.type === 'FSTRING'
          ) {
            throw new PyRuntimeError(
              'SyntaxError',
              `missing comma or quotes near '${nextTok.value}'`,
              nextTok.line
            );
          }
          this.expectOp(')');
        }
        expr = { kind: 'call', callee: expr, args, kwargs, line: expr.line };
      } else if (this.matchOp('[')) {
        let start: Expr | null = null;
        let isSlice = false;
        let stop: Expr | null = null;
        let step: Expr | null = null;

        if (this.matchOp(':')) {
          isSlice = true;
        } else {
          start = this.parseExpr();
          if (this.matchOp(':')) {
            isSlice = true;
          }
        }

        if (isSlice) {
          if (this.peek().type !== 'OP' || (this.peek().value !== ':' && this.peek().value !== ']')) {
            stop = this.parseExpr();
          }
          if (this.matchOp(':')) {
            if (this.peek().type !== 'OP' || this.peek().value !== ']') {
              step = this.parseExpr();
            }
          }
          this.expectOp(']');
          expr = { kind: 'slice', obj: expr, start, stop, step, line: expr.line };
        } else {
          this.expectOp(']');
          expr = { kind: 'index', obj: expr, index: start!, line: expr.line };
        }
      } else if (this.matchOp('.')) {
        const attrTok = this.peek();
        if (attrTok.type !== 'NAME') {
          throw new PyRuntimeError('SyntaxError', 'expected attribute name after "."', attrTok.line);
        }
        this.advance();
        expr = { kind: 'attr', obj: expr, attr: attrTok.value, line: attrTok.line };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const tok = this.peek();

    if (tok.type === 'NUMBER') {
      this.advance();
      const isFloat = tok.value.includes('.');
      const num = isFloat ? parseFloat(tok.value) : parseInt(tok.value, 10);
      return {
        kind: 'literal',
        value: isFloat ? { type: 'float', value: num } : { type: 'int', value: num },
        line: tok.line,
      };
    }

    if (tok.type === 'STRING') {
      this.advance();
      return { kind: 'literal', value: { type: 'str', value: tok.value }, line: tok.line };
    }

    if (tok.type === 'FSTRING') {
      this.advance();
      return { kind: 'fstring', raw: tok.value, line: tok.line };
    }

    if (tok.type === 'NAME') {
      this.advance();
      if (tok.value === 'True') {
        return { kind: 'literal', value: { type: 'bool', value: true }, line: tok.line };
      }
      if (tok.value === 'False') {
        return { kind: 'literal', value: { type: 'bool', value: false }, line: tok.line };
      }
      if (tok.value === 'None') {
        return { kind: 'literal', value: PY_NONE, line: tok.line };
      }
      return { kind: 'name', name: tok.value, line: tok.line };
    }

    if (this.matchOp('(')) {
      if (this.matchOp(')')) {
        return { kind: 'tuple', items: [], line: tok.line };
      }
      const first = this.parseExpr();
      if (this.matchOp(',')) {
        const items = [first];
        while (!(this.peek().type === 'OP' && this.peek().value === ')')) {
          items.push(this.parseExpr());
          if (!this.matchOp(',')) break;
        }
        this.expectOp(')');
        return { kind: 'tuple', items, line: tok.line };
      }
      this.expectOp(')');
      return first;
    }

    if (this.matchOp('[')) {
      if (this.matchOp(']')) {
        return { kind: 'list', items: [], line: tok.line };
      }
      const first = this.parseExpr();
      if (this.matchKeyword('for')) {
        const target = this.parseForTarget();
        if (!this.matchKeyword('in')) {
          throw new PyRuntimeError('SyntaxError', "expected 'in' in list comprehension", this.peek().line);
        }
        const iter = this.parseOr();
        let cond: Expr | undefined;
        if (this.matchKeyword('if')) {
          cond = this.parseExpr();
        }
        this.expectOp(']');
        return { kind: 'listcomp', expr: first, target, iter, cond, line: tok.line };
      }
      const items = [first];
      while (this.matchOp(',')) {
        if (this.peek().type === 'OP' && this.peek().value === ']') break;
        items.push(this.parseExpr());
      }
      this.expectOp(']');
      return { kind: 'list', items, line: tok.line };
    }

    if (this.matchOp('{')) {
      const entries: { key: Expr; value: Expr }[] = [];
      if (!this.matchOp('}')) {
        do {
          if (this.peek().type === 'OP' && this.peek().value === '}') break;
          const key = this.parseExpr();
          this.expectOp(':');
          const value = this.parseExpr();
          entries.push({ key, value });
        } while (this.matchOp(','));
        this.expectOp('}');
      }
      return { kind: 'dict', entries, line: tok.line };
    }

    throw new PyRuntimeError(
      'SyntaxError',
      `invalid syntax near '${tok.value || tok.type}'`,
      tok.line
    );
  }
}

// ============================================================================
// Evaluator & Builtins
// ============================================================================

class Env {
  values = new Map<string, PyValue>();
  parent: Env | null;

  constructor(parent: Env | null = null) {
    this.parent = parent;
  }

  get(name: string, line: number): PyValue {
    if (this.values.has(name)) {
      return this.values.get(name)!;
    }
    if (this.parent) {
      return this.parent.get(name, line);
    }
    throw new PyRuntimeError('NameError', `name '${name}' is not defined`, line);
  }

  set(name: string, value: PyValue): void {
    this.values.set(name, value);
  }
}

class ReturnSignal {
  value: PyValue;
  constructor(value: PyValue) {
    this.value = value;
  }
}

class BreakSignal {}
class ContinueSignal {}

interface ExecCtx {
  outputLines: string[];
  currentLineBuffer: string;
  steps: number;
  depth: number;
}

const MAX_STEPS = 12000;
const MAX_DEPTH = 150;
const MAX_OUTPUT_LINES = 500;

function tickStep(ctx: ExecCtx, line: number): void {
  ctx.steps += 1;
  if (ctx.steps > MAX_STEPS) {
    throw new PyRuntimeError(
      'TimeoutError',
      'Execution stopped after 12,000 steps (check for an infinite loop)',
      line
    );
  }
}

function writeOutput(ctx: ExecCtx, text: string, line: number): void {
  const combined = ctx.currentLineBuffer + text;
  const parts = combined.split('\n');
  for (let i = 0; i < parts.length - 1; i++) {
    if (ctx.outputLines.length >= MAX_OUTPUT_LINES) {
      throw new PyRuntimeError(
        'RuntimeError',
        `Output exceeded ${MAX_OUTPUT_LINES} lines`,
        line
      );
    }
    ctx.outputLines.push(parts[i]);
  }
  ctx.currentLineBuffer = parts[parts.length - 1];
}

function createGlobalEnv(): Env {
  const env = new Env(null);

  const register = (
    name: string,
    fn: (
      args: PyValue[],
      kwargs: Record<string, PyValue>,
      ctx: ExecCtx,
      line: number
    ) => PyValue
  ) => {
    env.set(name, { type: 'builtin', name, fn });
  };

  register('print', (args, kwargs, ctx, line) => {
    const sep = kwargs.sep ? pyStr(kwargs.sep) : ' ';
    const end = kwargs.end ? pyStr(kwargs.end) : '\n';
    const text = args.map(pyStr).join(sep) + end;
    writeOutput(ctx, text, line);
    return PY_NONE;
  });

  register('len', (args, _kwargs, _ctx, line) => {
    if (args.length !== 1) {
      throw new PyRuntimeError('TypeError', `len() takes exactly one argument (${args.length} given)`, line);
    }
    const v = args[0];
    if (v.type === 'str') return { type: 'int', value: v.value.length };
    if (v.type === 'list' || v.type === 'tuple') return { type: 'int', value: v.items.length };
    if (v.type === 'dict') return { type: 'int', value: v.entries.size };
    if (v.type === 'range') return { type: 'int', value: rangeLength(v.start, v.stop, v.step) };
    throw new PyRuntimeError('TypeError', `object of type '${pyTypeName(v)}' has no len()`, line);
  });

  register('range', (args, _kwargs, _ctx, line) => {
    if (args.length < 1 || args.length > 3) {
      throw new PyRuntimeError('TypeError', `range expected 1 to 3 arguments, got ${args.length}`, line);
    }
    const nums = args.map((a) => {
      if (a.type !== 'int' && a.type !== 'bool') {
        throw new PyRuntimeError('TypeError', `'${pyTypeName(a)}' object cannot be interpreted as an integer`, line);
      }
      return toNum(a);
    });
    if (nums.length === 1) return { type: 'range', start: 0, stop: nums[0], step: 1 };
    if (nums.length === 2) return { type: 'range', start: nums[0], stop: nums[1], step: 1 };
    if (nums[2] === 0) throw new PyRuntimeError('ValueError', 'range() arg 3 must not be zero', line);
    return { type: 'range', start: nums[0], stop: nums[1], step: nums[2] };
  });

  register('str', (args) => {
    if (args.length === 0) return { type: 'str', value: '' };
    return { type: 'str', value: pyStr(args[0]) };
  });

  register('int', (args, _kwargs, _ctx, line) => {
    if (args.length === 0) return { type: 'int', value: 0 };
    const v = args[0];
    if (v.type === 'int') return v;
    if (v.type === 'bool') return { type: 'int', value: v.value ? 1 : 0 };
    if (v.type === 'float') return { type: 'int', value: Math.trunc(v.value) };
    if (v.type === 'str') {
      const trimmed = v.value.trim();
      if (!/^[+-]?\d+$/.test(trimmed)) {
        throw new PyRuntimeError('ValueError', `invalid literal for int(): '${v.value}'`, line);
      }
      return { type: 'int', value: parseInt(trimmed, 10) };
    }
    throw new PyRuntimeError('TypeError', `int() argument cannot be '${pyTypeName(v)}'`, line);
  });

  register('float', (args, _kwargs, _ctx, line) => {
    if (args.length === 0) return { type: 'float', value: 0.0 };
    const v = args[0];
    if (v.type === 'float') return v;
    if (v.type === 'int') return { type: 'float', value: v.value };
    if (v.type === 'bool') return { type: 'float', value: v.value ? 1.0 : 0.0 };
    if (v.type === 'str') {
      const parsed = Number(v.value.trim());
      if (v.value.trim() === '' || Number.isNaN(parsed)) {
        throw new PyRuntimeError('ValueError', `could not convert string to float: '${v.value}'`, line);
      }
      return { type: 'float', value: parsed };
    }
    throw new PyRuntimeError('TypeError', `float() argument cannot be '${pyTypeName(v)}'`, line);
  });

  register('bool', (args) => ({
    type: 'bool',
    value: args.length === 0 ? false : isTruthy(args[0]),
  }));

  register('abs', (args, _kwargs, _ctx, line) => {
    if (args.length !== 1 || !isNumeric(args[0])) {
      throw new PyRuntimeError('TypeError', 'abs() expects a single number', line);
    }
    const v = args[0];
    if (v.type === 'float') return { type: 'float', value: Math.abs(v.value) };
    return { type: 'int', value: Math.abs(toNum(v)) };
  });

  register('round', (args, _kwargs, _ctx, line) => {
    if (args.length < 1 || args.length > 2 || !isNumeric(args[0])) {
      throw new PyRuntimeError('TypeError', 'round() expects 1 or 2 numeric arguments', line);
    }
    const val = toNum(args[0]);
    if (args.length === 1) {
      return { type: 'int', value: Math.round(val) };
    }
    const digits = Math.trunc(toNum(args[1]));
    const factor = Math.pow(10, digits);
    const rounded = Math.round(val * factor) / factor;
    return args[0].type === 'int' && digits >= 0
      ? { type: 'int', value: rounded }
      : { type: 'float', value: rounded };
  });

  register('sum', (args, _kwargs, _ctx, line) => {
    if (args.length < 1 || args.length > 2) {
      throw new PyRuntimeError('TypeError', 'sum() expects 1 or 2 arguments', line);
    }
    const items = toIterable(args[0], line);
    let total = args.length === 2 ? toNum(args[1]) : 0;
    let isFloat = args.length === 2 && args[1].type === 'float';
    for (const item of items) {
      if (!isNumeric(item)) {
        throw new PyRuntimeError('TypeError', `unsupported operand type(s) for +: 'int' and '${pyTypeName(item)}'`, line);
      }
      if (item.type === 'float') isFloat = true;
      total += toNum(item);
    }
    return isFloat ? { type: 'float', value: total } : { type: 'int', value: total };
  });

  register('min', (args, _kwargs, _ctx, line) => {
    const items = args.length === 1 ? toIterable(args[0], line) : args;
    if (items.length === 0) throw new PyRuntimeError('ValueError', 'min() arg is an empty sequence', line);
    return items.reduce((best, cur) => (pyCompare(cur, best, line) < 0 ? cur : best));
  });

  register('max', (args, _kwargs, _ctx, line) => {
    const items = args.length === 1 ? toIterable(args[0], line) : args;
    if (items.length === 0) throw new PyRuntimeError('ValueError', 'max() arg is an empty sequence', line);
    return items.reduce((best, cur) => (pyCompare(cur, best, line) > 0 ? cur : best));
  });

  register('sorted', (args, kwargs, _ctx, line) => {
    if (args.length !== 1) throw new PyRuntimeError('TypeError', 'sorted() takes 1 positional argument', line);
    const items = toIterable(args[0], line);
    const reverse = kwargs.reverse ? isTruthy(kwargs.reverse) : false;
    items.sort((a, b) => (reverse ? pyCompare(b, a, line) : pyCompare(a, b, line)));
    return { type: 'list', items };
  });

  register('reversed', (args, _kwargs, _ctx, line) => {
    if (args.length !== 1) throw new PyRuntimeError('TypeError', 'reversed() takes 1 argument', line);
    return { type: 'list', items: toIterable(args[0], line).reverse() };
  });

  register('enumerate', (args, _kwargs, _ctx, line) => {
    if (args.length < 1 || args.length > 2) {
      throw new PyRuntimeError('TypeError', 'enumerate() takes 1 or 2 arguments', line);
    }
    const start = args.length === 2 ? Math.trunc(toNum(args[1])) : 0;
    const items = toIterable(args[0], line);
    return {
      type: 'list',
      items: items.map((item, i) => ({
        type: 'tuple',
        items: [{ type: 'int', value: start + i }, item],
      })),
    };
  });

  register('zip', (args, _kwargs, _ctx, line) => {
    if (args.length === 0) return { type: 'list', items: [] };
    const lists = args.map((a) => toIterable(a, line));
    const minLen = Math.min(...lists.map((l) => l.length));
    const result: PyValue[] = [];
    for (let i = 0; i < minLen; i++) {
      result.push({ type: 'tuple', items: lists.map((l) => l[i]) });
    }
    return { type: 'list', items: result };
  });

  register('list', (args, _kwargs, _ctx, line) => {
    if (args.length === 0) return { type: 'list', items: [] };
    return { type: 'list', items: toIterable(args[0], line) };
  });

  register('tuple', (args, _kwargs, _ctx, line) => {
    if (args.length === 0) return { type: 'tuple', items: [] };
    return { type: 'tuple', items: toIterable(args[0], line) };
  });

  register('type', (args, _kwargs, _ctx, line) => {
    if (args.length !== 1) throw new PyRuntimeError('TypeError', 'type() takes 1 argument', line);
    return { type: 'str', value: `<class '${pyTypeName(args[0])}'>` };
  });

  register('any', (args, _kwargs, _ctx, line) => {
    if (args.length !== 1) throw new PyRuntimeError('TypeError', 'any() takes 1 argument', line);
    return { type: 'bool', value: toIterable(args[0], line).some(isTruthy) };
  });

  register('all', (args, _kwargs, _ctx, line) => {
    if (args.length !== 1) throw new PyRuntimeError('TypeError', 'all() takes 1 argument', line);
    return { type: 'bool', value: toIterable(args[0], line).every(isTruthy) };
  });

  register('input', (_args, _kwargs, _ctx, line) => {
    throw new PyRuntimeError(
      'RuntimeError',
      'input() is not supported in browser preview — assign a test value directly to the variable instead',
      line
    );
  });

  return env;
}

function getAttribute(obj: PyValue, attr: string, line: number): PyValue {
  if (obj.type === 'str') {
    const s = obj.value;
    const makeMethod = (
      fn: (args: PyValue[], kwargs: Record<string, PyValue>, ctx: ExecCtx, callLine: number) => PyValue
    ): PyValue => ({ type: 'builtin', name: `str.${attr}`, fn });

    switch (attr) {
      case 'lower':
        return makeMethod(() => ({ type: 'str', value: s.toLowerCase() }));
      case 'upper':
        return makeMethod(() => ({ type: 'str', value: s.toUpperCase() }));
      case 'strip':
        return makeMethod(() => ({ type: 'str', value: s.trim() }));
      case 'lstrip':
        return makeMethod(() => ({ type: 'str', value: s.trimStart() }));
      case 'rstrip':
        return makeMethod(() => ({ type: 'str', value: s.trimEnd() }));
      case 'title':
        return makeMethod(() => ({
          type: 'str',
          value: s.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()),
        }));
      case 'capitalize':
        return makeMethod(() => ({
          type: 'str',
          value: s.length ? s[0].toUpperCase() + s.slice(1).toLowerCase() : '',
        }));
      case 'split':
        return makeMethod((args) => {
          const parts =
            args.length === 0
              ? s.trim() === ''
                ? []
                : s.trim().split(/\s+/)
              : s.split(pyStr(args[0]));
          return {
            type: 'list',
            items: parts.map((p) => ({ type: 'str', value: p })),
          };
        });
      case 'join':
        return makeMethod((args, _kw, _ctx, callLine) => {
          const items = toIterable(args[0], callLine);
          const strs = items.map((it) => {
            if (it.type !== 'str') {
              throw new PyRuntimeError('TypeError', `sequence item expected str instance, ${pyTypeName(it)} found`, callLine);
            }
            return it.value;
          });
          return { type: 'str', value: strs.join(s) };
        });
      case 'replace':
        return makeMethod((args, _kw, _ctx, callLine) => {
          if (args.length < 2) throw new PyRuntimeError('TypeError', 'replace() expects at least 2 arguments', callLine);
          return { type: 'str', value: s.split(pyStr(args[0])).join(pyStr(args[1])) };
        });
      case 'startswith':
        return makeMethod((args) => ({ type: 'bool', value: s.startsWith(pyStr(args[0])) }));
      case 'endswith':
        return makeMethod((args) => ({ type: 'bool', value: s.endsWith(pyStr(args[0])) }));
      case 'find':
        return makeMethod((args) => ({ type: 'int', value: s.indexOf(pyStr(args[0])) }));
      case 'count':
        return makeMethod((args) => {
          const sub = pyStr(args[0]);
          if (!sub) return { type: 'int', value: s.length + 1 };
          return { type: 'int', value: s.split(sub).length - 1 };
        });
    }
  }

  if (obj.type === 'list') {
    const makeMethod = (
      fn: (args: PyValue[], kwargs: Record<string, PyValue>, ctx: ExecCtx, callLine: number) => PyValue
    ): PyValue => ({ type: 'builtin', name: `list.${attr}`, fn });

    switch (attr) {
      case 'append':
        return makeMethod((args, _kw, _ctx, callLine) => {
          if (args.length !== 1) throw new PyRuntimeError('TypeError', 'append() takes exactly one argument', callLine);
          obj.items.push(args[0]);
          return PY_NONE;
        });
      case 'extend':
        return makeMethod((args, _kw, _ctx, callLine) => {
          obj.items.push(...toIterable(args[0], callLine));
          return PY_NONE;
        });
      case 'pop':
        return makeMethod((args, _kw, _ctx, callLine) => {
          if (obj.items.length === 0) throw new PyRuntimeError('IndexError', 'pop from empty list', callLine);
          const idx = args.length === 0 ? obj.items.length - 1 : Math.trunc(toNum(args[0]));
          const norm = idx < 0 ? obj.items.length + idx : idx;
          if (norm < 0 || norm >= obj.items.length) {
            throw new PyRuntimeError('IndexError', 'pop index out of range', callLine);
          }
          return obj.items.splice(norm, 1)[0];
        });
      case 'insert':
        return makeMethod((args, _kw, _ctx, callLine) => {
          if (args.length !== 2) throw new PyRuntimeError('TypeError', 'insert() takes 2 arguments', callLine);
          const idx = Math.trunc(toNum(args[0]));
          const norm = idx < 0 ? Math.max(0, obj.items.length + idx) : Math.min(obj.items.length, idx);
          obj.items.splice(norm, 0, args[1]);
          return PY_NONE;
        });
      case 'remove':
        return makeMethod((args, _kw, _ctx, callLine) => {
          const i = obj.items.findIndex((it) => pyEquals(it, args[0]));
          if (i === -1) throw new PyRuntimeError('ValueError', 'list.remove(x): x not in list', callLine);
          obj.items.splice(i, 1);
          return PY_NONE;
        });
      case 'sort':
        return makeMethod((_args, kwargs, _ctx, callLine) => {
          const reverse = kwargs.reverse ? isTruthy(kwargs.reverse) : false;
          obj.items.sort((a, b) => (reverse ? pyCompare(b, a, callLine) : pyCompare(a, b, callLine)));
          return PY_NONE;
        });
      case 'reverse':
        return makeMethod(() => {
          obj.items.reverse();
          return PY_NONE;
        });
      case 'clear':
        return makeMethod(() => {
          obj.items.length = 0;
          return PY_NONE;
        });
      case 'copy':
        return makeMethod(() => ({ type: 'list', items: [...obj.items] }));
      case 'count':
        return makeMethod((args) => ({
          type: 'int',
          value: obj.items.filter((it) => pyEquals(it, args[0])).length,
        }));
      case 'index':
        return makeMethod((args, _kw, _ctx, callLine) => {
          const i = obj.items.findIndex((it) => pyEquals(it, args[0]));
          if (i === -1) throw new PyRuntimeError('ValueError', `${pyRepr(args[0])} is not in list`, callLine);
          return { type: 'int', value: i };
        });
    }
  }

  if (obj.type === 'dict') {
    const makeMethod = (
      fn: (args: PyValue[], kwargs: Record<string, PyValue>, ctx: ExecCtx, callLine: number) => PyValue
    ): PyValue => ({ type: 'builtin', name: `dict.${attr}`, fn });

    switch (attr) {
      case 'get':
        return makeMethod((args, _kw, _ctx, callLine) => {
          const k = dictKey(args[0], callLine);
          const entry = obj.entries.get(k);
          return entry ? entry.value : args.length >= 2 ? args[1] : PY_NONE;
        });
      case 'keys':
        return makeMethod(() => ({
          type: 'list',
          items: Array.from(obj.entries.values()).map((e) => e.key),
        }));
      case 'values':
        return makeMethod(() => ({
          type: 'list',
          items: Array.from(obj.entries.values()).map((e) => e.value),
        }));
      case 'items':
        return makeMethod(() => ({
          type: 'list',
          items: Array.from(obj.entries.values()).map((e) => ({
            type: 'tuple',
            items: [e.key, e.value],
          })),
        }));
      case 'pop':
        return makeMethod((args, _kw, _ctx, callLine) => {
          const k = dictKey(args[0], callLine);
          const entry = obj.entries.get(k);
          if (!entry) {
            if (args.length >= 2) return args[1];
            throw new PyRuntimeError('KeyError', pyRepr(args[0]), callLine);
          }
          obj.entries.delete(k);
          return entry.value;
        });
      case 'clear':
        return makeMethod(() => {
          obj.entries.clear();
          return PY_NONE;
        });
    }
  }

  throw new PyRuntimeError(
    'AttributeError',
    `'${pyTypeName(obj)}' object has no attribute '${attr}'`,
    line
  );
}

function evalBinaryOp(op: string, left: PyValue, right: PyValue, line: number): PyValue {
  if (op === '+') {
    if (isNumeric(left) && isNumeric(right)) {
      const isFloat = left.type === 'float' || right.type === 'float';
      const val = toNum(left) + toNum(right);
      return isFloat ? { type: 'float', value: val } : { type: 'int', value: val };
    }
    if (left.type === 'str' && right.type === 'str') {
      return { type: 'str', value: left.value + right.value };
    }
    if (left.type === 'list' && right.type === 'list') {
      return { type: 'list', items: [...left.items, ...right.items] };
    }
    if (left.type === 'tuple' && right.type === 'tuple') {
      return { type: 'tuple', items: [...left.items, ...right.items] };
    }
    if (left.type === 'str') {
      throw new PyRuntimeError(
        'TypeError',
        `can only concatenate str (not "${pyTypeName(right)}") to str`,
        line
      );
    }
    throw new PyRuntimeError(
      'TypeError',
      `unsupported operand type(s) for +: '${pyTypeName(left)}' and '${pyTypeName(right)}'`,
      line
    );
  }

  if (op === '*') {
    if (isNumeric(left) && isNumeric(right)) {
      const isFloat = left.type === 'float' || right.type === 'float';
      const val = toNum(left) * toNum(right);
      return isFloat ? { type: 'float', value: val } : { type: 'int', value: val };
    }
    if (left.type === 'str' && (right.type === 'int' || right.type === 'bool')) {
      return { type: 'str', value: left.value.repeat(Math.max(0, toNum(right))) };
    }
    if ((left.type === 'int' || left.type === 'bool') && right.type === 'str') {
      return { type: 'str', value: right.value.repeat(Math.max(0, toNum(left))) };
    }
    if (left.type === 'list' && (right.type === 'int' || right.type === 'bool')) {
      const n = Math.max(0, toNum(right));
      const items: PyValue[] = [];
      for (let i = 0; i < n; i++) items.push(...left.items);
      return { type: 'list', items };
    }
  }

  if (isNumeric(left) && isNumeric(right)) {
    const a = toNum(left);
    const b = toNum(right);
    const isFloat = left.type === 'float' || right.type === 'float';

    switch (op) {
      case '-':
        return isFloat ? { type: 'float', value: a - b } : { type: 'int', value: a - b };
      case '/':
        if (b === 0) throw new PyRuntimeError('ZeroDivisionError', 'division by zero', line);
        return { type: 'float', value: a / b };
      case '//':
        if (b === 0) throw new PyRuntimeError('ZeroDivisionError', 'integer division or modulo by zero', line);
        return isFloat
          ? { type: 'float', value: Math.floor(a / b) }
          : { type: 'int', value: Math.floor(a / b) };
      case '%': {
        if (b === 0) throw new PyRuntimeError('ZeroDivisionError', 'integer division or modulo by zero', line);
        const mod = ((a % b) + b) % b;
        return isFloat ? { type: 'float', value: mod } : { type: 'int', value: mod };
      }
      case '**': {
        const res = Math.pow(a, b);
        const resFloat = isFloat || b < 0;
        return resFloat ? { type: 'float', value: res } : { type: 'int', value: res };
      }
    }
  }

  throw new PyRuntimeError(
    'TypeError',
    `unsupported operand type(s) for ${op}: '${pyTypeName(left)}' and '${pyTypeName(right)}'`,
    line
  );
}

function evalFString(raw: string, env: Env, ctx: ExecCtx, line: number): PyValue {
  let result = '';
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '{') {
      if (raw[i + 1] === '{') {
        result += '{';
        i += 2;
        continue;
      }
      let depth = 1;
      let j = i + 1;
      while (j < raw.length && depth > 0) {
        if (raw[j] === '{') depth += 1;
        else if (raw[j] === '}') depth -= 1;
        j += 1;
      }
      if (depth !== 0) {
        throw new PyRuntimeError('SyntaxError', 'f-string: expecting "}"', line);
      }
      const inside = raw.slice(i + 1, j - 1);
      // Optional format specifier like :.2f
      const colonIdx = inside.indexOf(':');
      const exprText = (colonIdx >= 0 ? inside.slice(0, colonIdx) : inside).trim();
      const fmtSpec = colonIdx >= 0 ? inside.slice(colonIdx + 1).trim() : '';

      const exprTokens = tokenize(exprText);
      const exprAst = new Parser(exprTokens).parseExpr();
      const val = evalExpr(exprAst, env, ctx);

      const fixedMatch = fmtSpec.match(/^\.(\d+)f$/);
      if (fixedMatch && isNumeric(val)) {
        result += toNum(val).toFixed(parseInt(fixedMatch[1], 10));
      } else {
        result += pyStr(val);
      }
      i = j;
      continue;
    }
    if (raw[i] === '}' && raw[i + 1] === '}') {
      result += '}';
      i += 2;
      continue;
    }
    result += raw[i];
    i += 1;
  }
  return { type: 'str', value: result };
}

function assignTarget(target: Target, value: PyValue, env: Env, ctx: ExecCtx): void {
  if (target.kind === 'name') {
    env.set(target.name, value);
    return;
  }
  if (target.kind === 'index') {
    const obj = evalExpr(target.obj, env, ctx);
    const idxVal = evalExpr(target.index, env, ctx);
    if (obj.type === 'list') {
      const idx = Math.trunc(toNum(idxVal));
      const norm = idx < 0 ? obj.items.length + idx : idx;
      if (norm < 0 || norm >= obj.items.length) {
        throw new PyRuntimeError('IndexError', 'list assignment index out of range', target.line);
      }
      obj.items[norm] = value;
      return;
    }
    if (obj.type === 'dict') {
      const k = dictKey(idxVal, target.line);
      obj.entries.set(k, { key: idxVal, value });
      return;
    }
    throw new PyRuntimeError(
      'TypeError',
      `'${pyTypeName(obj)}' object does not support item assignment`,
      target.line
    );
  }
  if (target.kind === 'tuple') {
    const items = toIterable(value, target.line);
    if (items.length !== target.targets.length) {
      throw new PyRuntimeError(
        'ValueError',
        `not enough or too many values to unpack (expected ${target.targets.length}, got ${items.length})`,
        target.line
      );
    }
    target.targets.forEach((t, i) => assignTarget(t, items[i], env, ctx));
  }
}

function readTarget(target: Target, env: Env, ctx: ExecCtx): PyValue {
  if (target.kind === 'name') {
    return env.get(target.name, target.line);
  }
  if (target.kind === 'index') {
    return evalExpr({ kind: 'index', obj: target.obj, index: target.index, line: target.line }, env, ctx);
  }
  throw new PyRuntimeError('SyntaxError', 'illegal target for augmented assignment', target.line);
}

function evalExpr(expr: Expr, env: Env, ctx: ExecCtx): PyValue {
  tickStep(ctx, expr.line);

  switch (expr.kind) {
    case 'literal':
      return expr.value;

    case 'fstring':
      return evalFString(expr.raw, env, ctx, expr.line);

    case 'name':
      return env.get(expr.name, expr.line);

    case 'list':
      return { type: 'list', items: expr.items.map((e) => evalExpr(e, env, ctx)) };

    case 'listcomp': {
      const iterItems = toIterable(evalExpr(expr.iter, env, ctx), expr.line);
      const compEnv = new Env(env);
      const result: PyValue[] = [];
      for (const item of iterItems) {
        tickStep(ctx, expr.line);
        assignTarget(expr.target, item, compEnv, ctx);
        if (!expr.cond || isTruthy(evalExpr(expr.cond, compEnv, ctx))) {
          result.push(evalExpr(expr.expr, compEnv, ctx));
        }
      }
      return { type: 'list', items: result };
    }

    case 'tuple':
      return { type: 'tuple', items: expr.items.map((e) => evalExpr(e, env, ctx)) };

    case 'dict': {
      const entries = new Map<string, { key: PyValue; value: PyValue }>();
      for (const pair of expr.entries) {
        const key = evalExpr(pair.key, env, ctx);
        const value = evalExpr(pair.value, env, ctx);
        entries.set(dictKey(key, expr.line), { key, value });
      }
      return { type: 'dict', entries };
    }

    case 'unary': {
      const val = evalExpr(expr.operand, env, ctx);
      if (expr.op === 'not') return { type: 'bool', value: !isTruthy(val) };
      if (!isNumeric(val)) {
        throw new PyRuntimeError('TypeError', `bad operand type for unary ${expr.op}: '${pyTypeName(val)}'`, expr.line);
      }
      if (expr.op === '-') {
        return val.type === 'float'
          ? { type: 'float', value: -val.value }
          : { type: 'int', value: -toNum(val) };
      }
      return val.type === 'float'
        ? { type: 'float', value: +val.value }
        : { type: 'int', value: +toNum(val) };
    }

    case 'binary': {
      const left = evalExpr(expr.left, env, ctx);
      const right = evalExpr(expr.right, env, ctx);
      return evalBinaryOp(expr.op, left, right, expr.line);
    }

    case 'boolop': {
      let last: PyValue = PY_NONE;
      for (const vExpr of expr.values) {
        last = evalExpr(vExpr, env, ctx);
        if (expr.op === 'and' && !isTruthy(last)) return last;
        if (expr.op === 'or' && isTruthy(last)) return last;
      }
      return last;
    }

    case 'compare': {
      let left = evalExpr(expr.left, env, ctx);
      for (let i = 0; i < expr.ops.length; i++) {
        const op = expr.ops[i];
        const right = evalExpr(expr.comparators[i], env, ctx);
        let ok = false;
        switch (op) {
          case '==':
            ok = pyEquals(left, right);
            break;
          case '!=':
            ok = !pyEquals(left, right);
            break;
          case '<':
            ok = pyCompare(left, right, expr.line) < 0;
            break;
          case '<=':
            ok = pyCompare(left, right, expr.line) <= 0;
            break;
          case '>':
            ok = pyCompare(left, right, expr.line) > 0;
            break;
          case '>=':
            ok = pyCompare(left, right, expr.line) >= 0;
            break;
          case 'is':
            ok = left.type === 'none' && right.type === 'none'
              ? true
              : left.type === 'bool' && right.type === 'bool'
                ? left.value === right.value
                : left === right;
            break;
          case 'is not':
            ok = !(left.type === 'none' && right.type === 'none'
              ? true
              : left.type === 'bool' && right.type === 'bool'
                ? left.value === right.value
                : left === right);
            break;
          case 'in':
          case 'not in': {
            let found = false;
            if (right.type === 'str' && left.type === 'str') {
              found = right.value.includes(left.value);
            } else if (right.type === 'dict') {
              found = right.entries.has(dictKey(left, expr.line));
            } else {
              found = toIterable(right, expr.line).some((it) => pyEquals(it, left));
            }
            ok = op === 'in' ? found : !found;
            break;
          }
        }
        if (!ok) return { type: 'bool', value: false };
        left = right;
      }
      return { type: 'bool', value: true };
    }

    case 'ternary': {
      const cond = evalExpr(expr.cond, env, ctx);
      return isTruthy(cond) ? evalExpr(expr.body, env, ctx) : evalExpr(expr.orelse, env, ctx);
    }

    case 'attr': {
      const obj = evalExpr(expr.obj, env, ctx);
      return getAttribute(obj, expr.attr, expr.line);
    }

    case 'index': {
      const obj = evalExpr(expr.obj, env, ctx);
      const idxVal = evalExpr(expr.index, env, ctx);
      if (obj.type === 'list' || obj.type === 'tuple') {
        const idx = Math.trunc(toNum(idxVal));
        const norm = idx < 0 ? obj.items.length + idx : idx;
        if (norm < 0 || norm >= obj.items.length) {
          throw new PyRuntimeError('IndexError', `${obj.type} index out of range`, expr.line);
        }
        return obj.items[norm];
      }
      if (obj.type === 'str') {
        const idx = Math.trunc(toNum(idxVal));
        const norm = idx < 0 ? obj.value.length + idx : idx;
        if (norm < 0 || norm >= obj.value.length) {
          throw new PyRuntimeError('IndexError', 'string index out of range', expr.line);
        }
        return { type: 'str', value: obj.value[norm] };
      }
      if (obj.type === 'dict') {
        const k = dictKey(idxVal, expr.line);
        const entry = obj.entries.get(k);
        if (!entry) throw new PyRuntimeError('KeyError', pyRepr(idxVal), expr.line);
        return entry.value;
      }
      throw new PyRuntimeError('TypeError', `'${pyTypeName(obj)}' object is not subscriptable`, expr.line);
    }

    case 'slice': {
      const obj = evalExpr(expr.obj, env, ctx);
      const step = expr.step ? Math.trunc(toNum(evalExpr(expr.step, env, ctx))) : 1;
      if (step === 0) throw new PyRuntimeError('ValueError', 'slice step cannot be zero', expr.line);

      const sliceArr = <T,>(arr: T[]): T[] => {
        const len = arr.length;
        const startRaw = expr.start
          ? Math.trunc(toNum(evalExpr(expr.start, env, ctx)))
          : step > 0
            ? 0
            : len - 1;
        const stopRaw = expr.stop
          ? Math.trunc(toNum(evalExpr(expr.stop, env, ctx)))
          : step > 0
            ? len
            : -len - 1;

        const normStart = startRaw < 0 ? Math.max(step > 0 ? 0 : -1, len + startRaw) : Math.min(step > 0 ? len : len - 1, startRaw);
        const normStop = stopRaw < 0 ? Math.max(-1, len + stopRaw) : Math.min(len, stopRaw);

        const out: T[] = [];
        if (step > 0) {
          for (let i = normStart; i < normStop; i += step) out.push(arr[i]);
        } else {
          for (let i = normStart; i > normStop; i += step) out.push(arr[i]);
        }
        return out;
      };

      if (obj.type === 'list') return { type: 'list', items: sliceArr(obj.items) };
      if (obj.type === 'tuple') return { type: 'tuple', items: sliceArr(obj.items) };
      if (obj.type === 'str') return { type: 'str', value: sliceArr(obj.value.split('')).join('') };
      throw new PyRuntimeError('TypeError', `'${pyTypeName(obj)}' object is not subscriptable`, expr.line);
    }

    case 'call': {
      const callee = evalExpr(expr.callee, env, ctx);
      const args = expr.args.map((a) => evalExpr(a, env, ctx));
      const kwargs: Record<string, PyValue> = {};
      for (const kw of expr.kwargs) {
        kwargs[kw.name] = evalExpr(kw.value, env, ctx);
      }

      if (callee.type === 'builtin') {
        return callee.fn(args, kwargs, ctx, expr.line);
      }
      if (callee.type === 'func') {
        if (ctx.depth >= MAX_DEPTH) {
          throw new PyRuntimeError('RecursionError', 'maximum recursion depth exceeded', expr.line);
        }
        const fnEnv = new Env(callee.closure);
        callee.params.forEach((param, idx) => {
          if (idx < args.length) {
            fnEnv.set(param.name, args[idx]);
          } else if (param.name in kwargs) {
            fnEnv.set(param.name, kwargs[param.name]);
          } else if (param.defaultExpr) {
            fnEnv.set(param.name, evalExpr(param.defaultExpr, callee.closure, ctx));
          } else {
            throw new PyRuntimeError(
              'TypeError',
              `${callee.name}() missing required positional argument: '${param.name}'`,
              expr.line
            );
          }
        });
        if (args.length > callee.params.length) {
          throw new PyRuntimeError(
            'TypeError',
            `${callee.name}() takes ${callee.params.length} positional arguments but ${args.length} were given`,
            expr.line
          );
        }

        ctx.depth += 1;
        try {
          execBlock(callee.body, fnEnv, ctx);
          return PY_NONE;
        } catch (signal) {
          if (signal instanceof ReturnSignal) {
            return signal.value;
          }
          throw signal;
        } finally {
          ctx.depth -= 1;
        }
      }
      throw new PyRuntimeError('TypeError', `'${pyTypeName(callee)}' object is not callable`, expr.line);
    }
  }
}

function execBlock(stmts: Stmt[], env: Env, ctx: ExecCtx): void {
  for (const stmt of stmts) {
    tickStep(ctx, stmt.line);

    switch (stmt.kind) {
      case 'pass':
        break;
      case 'break':
        throw new BreakSignal();
      case 'continue':
        throw new ContinueSignal();
      case 'return':
        throw new ReturnSignal(stmt.value ? evalExpr(stmt.value, env, ctx) : PY_NONE);
      case 'expr':
        evalExpr(stmt.expr, env, ctx);
        break;
      case 'assign': {
        const val = evalExpr(stmt.value, env, ctx);
        assignTarget(stmt.target, val, env, ctx);
        break;
      }
      case 'augassign': {
        const cur = readTarget(stmt.target, env, ctx);
        const rhs = evalExpr(stmt.value, env, ctx);
        const baseOp = stmt.op.slice(0, -1);
        const next = evalBinaryOp(baseOp, cur, rhs, stmt.line);
        assignTarget(stmt.target, next, env, ctx);
        break;
      }
      case 'if': {
        let matched = false;
        for (const branch of stmt.branches) {
          if (isTruthy(evalExpr(branch.cond, env, ctx))) {
            execBlock(branch.body, env, ctx);
            matched = true;
            break;
          }
        }
        if (!matched && stmt.elseBody.length > 0) {
          execBlock(stmt.elseBody, env, ctx);
        }
        break;
      }
      case 'for': {
        const items = toIterable(evalExpr(stmt.iter, env, ctx), stmt.line);
        for (const item of items) {
          tickStep(ctx, stmt.line);
          assignTarget(stmt.target, item, env, ctx);
          try {
            execBlock(stmt.body, env, ctx);
          } catch (signal) {
            if (signal instanceof BreakSignal) break;
            if (signal instanceof ContinueSignal) continue;
            throw signal;
          }
        }
        break;
      }
      case 'while': {
        while (isTruthy(evalExpr(stmt.cond, env, ctx))) {
          tickStep(ctx, stmt.line);
          try {
            execBlock(stmt.body, env, ctx);
          } catch (signal) {
            if (signal instanceof BreakSignal) break;
            if (signal instanceof ContinueSignal) continue;
            throw signal;
          }
        }
        break;
      }
      case 'def': {
        env.set(stmt.name, {
          type: 'func',
          name: stmt.name,
          params: stmt.params,
          body: stmt.body,
          closure: env,
        });
        break;
      }
    }
  }
}

export function checkPythonSyntax(source: string): SyntaxCheckError | null {
  if (!source.trim()) return null;
  try {
    const tokens = tokenize(source);
    new Parser(tokens).parseProgram();
    return null;
  } catch (err) {
    if (err instanceof PyRuntimeError) {
      return {
        errorType: err.errorType,
        message: err.message.replace(/^[A-Za-z]+:\s*/, ''),
        line: err.line ?? 1,
      };
    }
    return {
      errorType: 'SyntaxError',
      message: err instanceof Error ? err.message : 'invalid syntax',
      line: 1,
    };
  }
}

export function runPythonCode(source: string): RunResult {
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const startTime = now();
  const ctx: ExecCtx = {
    outputLines: [],
    currentLineBuffer: '',
    steps: 0,
    depth: 0,
  };

  try {
    const tokens = tokenize(source);
    const ast = new Parser(tokens).parseProgram();
    const globalEnv = createGlobalEnv();
    execBlock(ast, globalEnv, ctx);

    if (ctx.currentLineBuffer.length > 0) {
      ctx.outputLines.push(ctx.currentLineBuffer);
    }

    return {
      status: 'success',
      stdout: ctx.outputLines,
      durationMs: Math.max(1, Math.round(now() - startTime)),
    };
  } catch (err) {
    if (ctx.currentLineBuffer.length > 0) {
      ctx.outputLines.push(ctx.currentLineBuffer);
    }

    if (err instanceof PyRuntimeError) {
      return {
        status: 'error',
        stdout: ctx.outputLines,
        errorType: err.errorType,
        errorMessage: err.message,
        errorLine: err.line,
        durationMs: Math.max(1, Math.round(now() - startTime)),
      };
    }

    return {
      status: 'error',
      stdout: ctx.outputLines,
      errorType: 'RuntimeError',
      errorMessage: err instanceof Error ? err.message : 'Unable to execute Python code.',
      durationMs: Math.max(1, Math.round(now() - startTime)),
    };
  }
}
