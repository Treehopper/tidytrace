import type { EmbeddedJson } from './types';

/** A parsed JSON value. `open` means the input ended before the value was closed. */
export type JNode =
  | { t: 'obj'; entries: [string, JNode][]; open: boolean }
  | { t: 'arr'; items: JNode[]; open: boolean }
  | { t: 'str'; v: string; open: boolean }
  | { t: 'lit'; v: string };

export interface LenientResult {
  node: JNode | null;
  /** Index after the value. */
  end: number;
  /** The input ended inside a string. */
  cutInString: boolean;
  /** Something that is not JSON was found; parsing stopped there. */
  invalid: boolean;
}

const MAX_DEPTH = 256;
const LITERAL_RE = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;

/**
 * Parses JSON without ever throwing. Values cut off by the end of input are
 * kept and marked open; missing closing quotes, brackets and braces are fine.
 */
export function parseLenient(s: string, start = 0): LenientResult {
  let i = start;
  let cutInString = false;
  let invalid = false;
  const n = s.length;

  const ws = () => {
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c === 32 || c === 10 || c === 13 || c === 9) i++;
      else break;
    }
  };

  const str = (): { t: 'str'; v: string; open: boolean } => {
    i++; // opening quote
    let out = '';
    let runStart = i;
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c === 34) { // "
        out += s.slice(runStart, i);
        i++;
        return { t: 'str', v: out, open: false };
      }
      if (c === 92) { // backslash
        out += s.slice(runStart, i);
        if (i + 1 >= n) { i = runStart = n; break; }
        const e = s[i + 1]!;
        if (e === 'u') {
          const hex = s.slice(i + 2, i + 6);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) { out += String.fromCharCode(parseInt(hex, 16)); i += 6; }
          else { i = runStart = n; break; }
        } else {
          out += ESCAPES[e] ?? e;
          i += 2;
        }
        runStart = i;
        continue;
      }
      i++;
    }
    out += s.slice(runStart, n);
    cutInString = true;
    return { t: 'str', v: out, open: true };
  };

  const value = (depth: number): JNode | null => {
    ws();
    if (i >= n) return null;
    const c = s[i];
    if (c === '"') return str();
    if (c === '{' || c === '[') {
      if (depth >= MAX_DEPTH) { i = n; return null; }
      return c === '{' ? obj(depth) : arr(depth);
    }
    LITERAL_RE.lastIndex = i;
    const m = LITERAL_RE.exec(s);
    if (m) { i += m[0].length; return { t: 'lit', v: m[0] }; }
    invalid = true;
    return null;
  };

  const obj = (depth: number): JNode => {
    const node: { t: 'obj'; entries: [string, JNode][]; open: boolean } = { t: 'obj', entries: [], open: true };
    i++;
    for (;;) {
      ws();
      if (i >= n) return node;
      if (s[i] === '}') { i++; node.open = false; return node; }
      if (s[i] !== '"') { invalid = true; return node; }
      const key = str();
      if (key.open) return node;
      ws();
      if (i >= n) return node;
      if (s[i] !== ':') { invalid = true; return node; }
      i++;
      const v = value(depth + 1);
      if (v === null) return node;
      node.entries.push([key.v, v]);
      if (isOpen(v)) return node;
      ws();
      if (i >= n) return node;
      if (s[i] === ',') { i++; continue; }
      if (s[i] === '}') { i++; node.open = false; return node; }
      invalid = true;
      return node;
    }
  };

  const arr = (depth: number): JNode => {
    const node: { t: 'arr'; items: JNode[]; open: boolean } = { t: 'arr', items: [], open: true };
    i++;
    for (;;) {
      ws();
      if (i >= n) return node;
      if (s[i] === ']') { i++; node.open = false; return node; }
      const v = value(depth + 1);
      if (v === null) return node;
      node.items.push(v);
      if (isOpen(v)) return node;
      ws();
      if (i >= n) return node;
      if (s[i] === ',') { i++; continue; }
      if (s[i] === ']') { i++; node.open = false; return node; }
      invalid = true;
      return node;
    }
  };

  const node = value(0);
  return { node, end: i, cutInString, invalid };
}

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/' };

export const isOpen = (v: JNode): boolean => v.t !== 'lit' && v.open;

/** Undoes one level of string escaping: \n, \t, \", \\ and \uXXXX. */
export function unescapeOnce(s: string): string {
  return s.replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, (_, e: string) =>
    e.length === 5 ? String.fromCharCode(parseInt(e.slice(1), 16)) : (ESCAPES[e] ?? e));
}

const ELLIPSIS = '…';

/** Pretty-prints like JSON.stringify(v, null, 2); an open value ends in "…" and is not closed. */
export function printPretty(node: JNode, indent = ''): string {
  switch (node.t) {
    case 'lit': return node.v;
    case 'str': return node.open ? JSON.stringify(node.v).slice(0, -1) + ELLIPSIS : JSON.stringify(node.v);
    case 'obj':
    case 'arr': {
      const [o, c] = node.t === 'obj' ? ['{', '}'] : ['[', ']'];
      const inner = indent + '  ';
      const parts = node.t === 'obj'
        ? node.entries.map(([k, v]) => `${inner}${JSON.stringify(k)}: ${printPretty(v, inner)}`)
        : node.items.map((v) => inner + printPretty(v, inner));
      const children = node.t === 'obj' ? node.entries.map((e) => e[1]) : node.items;
      const last = children.at(-1);
      if (!node.open) return parts.length === 0 ? o + c : `${o}\n${parts.join(',\n')}\n${indent}${c}`;
      if (last && isOpen(last)) return `${o}\n${parts.join(',\n')}`;
      return `${o}\n${[...parts, inner + ELLIPSIS].join(',\n')}`;
    }
  }
}

export function printCompact(node: JNode): string {
  switch (node.t) {
    case 'lit': return node.v;
    case 'str': return node.open ? JSON.stringify(node.v).slice(0, -1) + ELLIPSIS : JSON.stringify(node.v);
    case 'obj':
    case 'arr': {
      const parts = node.t === 'obj'
        ? node.entries.map(([k, v]) => `${JSON.stringify(k)}:${printCompact(v)}`)
        : node.items.map(printCompact);
      const [o, c] = node.t === 'obj' ? ['{', '}'] : ['[', ']'];
      if (!node.open) return o + parts.join(',') + c;
      const children = node.t === 'obj' ? node.entries.map((e) => e[1]) : node.items;
      const last = children.at(-1);
      return o + parts.join(',') + (last && isOpen(last) ? '' : (parts.length ? ',' : '') + ELLIPSIS);
    }
  }
}

const JSON_START_RE = /[{[]\s*(\\?)"/g;
const MAX_EMBEDDED = 200_000;

/** Finds a JSON object or array inside an exception message and prettifies it. */
export function findEmbeddedJson(message: string): EmbeddedJson | null {
  JSON_START_RE.lastIndex = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    const m = JSON_START_RE.exec(message);
    if (!m) return null;
    const start = m.index;
    let rest = message.slice(start, start + MAX_EMBEDDED);
    if (m[1]) rest = unescapeOnce(rest);
    const r = parseLenient(rest);
    const node = r.node;
    const size = node?.t === 'obj' ? node.entries.length : node?.t === 'arr' ? node.items.length : 0;
    if (!node || r.invalid || size === 0) {
      JSON_START_RE.lastIndex = start + 1;
      continue;
    }
    const before = message.slice(0, start).trimEnd().replace(/"$/, '').trimEnd();
    const after = rest.slice(r.end).replace(/^"/, '').trim();
    return { before, pretty: printPretty(node), compact: printCompact(node), after, truncated: isOpen(node) };
  }
  return null;
}

/** Flattens an object to dotted keys with string values ("kubernetes.pod_name" → "orders-1"). */
export function flatten(node: JNode, prefix = '', out: Map<string, JNode> = new Map(), depth = 0): Map<string, JNode> {
  if (node.t !== 'obj' || depth > 4) return out;
  for (const [k, v] of node.entries) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v.t === 'obj') flatten(v, key, out, depth + 1);
    if (!out.has(key)) out.set(key, v);
  }
  return out;
}
