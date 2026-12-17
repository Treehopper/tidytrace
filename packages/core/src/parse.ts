import { detectFramework } from './frameworks';
import { findEmbeddedJson } from './json';
import { detectJsFramework, maybeJsFrame, parseOtherJsFrame, parseV8Frame, shortJsLocation } from './js';
import type { Block, ExceptionNode, Frame, TidyOptions, Trace } from './types';

const enum K { Other, Blank, Frame, Caused, More, Note }

const FRAME_START_RE = /^\s*at\s+\S/;
const CAUSED_RE = /^([ \t]*)(Caused by|Suppressed|Wrapped by):[ \t]*(.*)$/;
const MORE_RE = /^\s*\.\.\.\s*(\d+)\s+(?:more|common frames omitted)\s*$/;
const NOTE_RE = /^\s*-\s+(?:locked|waiting|parking|eliminated)\b/;
const HEADER_RE = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(?::[ \t]?([\s\S]*))?$/;
const THREAD_PREFIX_RE = /^Exception in thread "[^"]*"\s+/;
// Chrome's source link in front of a copied console message, then "Uncaught" or Angular's "ERROR".
const CONSOLE_PREFIX_RE = /^(?:\S+:\d+\s+)?(?:Uncaught(?: \(in promise\))?\s+|ERROR\s+)?/;
const REACT_COMPONENTS_RE = /(?:The above error|An error) occurred in (?:the )?<[^>]+> component/;
const JS_LOCATION_END_RE = /:\d+(?::\d+)?$/;
const EXCEPTIONISH_RE = /(?:Exception|Error|Throwable)|(?:Failure|Fault)$/;
const FILE_RE = /^(?:[^/]*\/)?([^/:\s]+\.[A-Za-z]{1,10})(?::(\d+))?$/;
const JAR_RE = /^~?\[([^\]]*)\]?$/;
/** Message lines between a header and its first frame. */
const MAX_MESSAGE_LINES = 60;

const mayBeFrame = (line: string) => FRAME_START_RE.test(line) || maybeJsFrame(line);

function kindOf(line: string, frame?: Frame | null): K {
  if (line.trim() === '') return K.Blank;
  if (mayBeFrame(line) && (frame === undefined ? parseFrame(line, {}) : frame)) return K.Frame;
  if (CAUSED_RE.test(line)) return K.Caused;
  if (MORE_RE.test(line)) return K.More;
  if (NOTE_RE.test(line)) return K.Note;
  return K.Other;
}

export function isTraceContinuation(line: string): boolean {
  const k = kindOf(line);
  return k === K.Frame || k === K.Caused || k === K.More || k === K.Note;
}

/** Parses a Java or JavaScript frame line. */
export function parseFrame(line: string, options: TidyOptions): Frame | null {
  const m = /^\s*at\s+/.exec(line);
  if (!m) return withJsFramework(maybeJsFrame(line) ? parseOtherJsFrame(line) : null);
  const raw = line.slice(m[0].length).trim();
  if (!raw.includes('(') && JS_LOCATION_END_RE.test(raw)) return withJsFramework(parseV8Frame(raw, line));
  return parseJavaFrame(raw, options) ?? withJsFramework(parseV8Frame(raw, line));
}

const jsFrameworkCache = new Map<string, Frame['framework']>();

function withJsFramework(f: Frame | null): Frame | null {
  if (!f) return null;
  const key = `${f.method}\0${f.location}`;
  let fw = jsFrameworkCache.get(key);
  if (fw === undefined) {
    if (jsFrameworkCache.size > 50_000) jsFrameworkCache.clear();
    jsFrameworkCache.set(key, (fw = detectJsFramework(f)));
  }
  f.framework = fw;
  return f;
}

/** "Type.method" for Java, the function name for JavaScript. */
export function frameLabel(f: Frame): string {
  return f.lang === 'js' ? f.method || '<anonymous>' : `${f.simpleName}.${f.method}`;
}

/** The location to show: JavaScript URLs without origin and query, Java locations as they are. */
export function shortLocation(f: Frame): string {
  return f.lang === 'js' ? shortJsLocation(f) : f.location;
}

function parseJavaFrame(raw: string, options: TidyOptions): Frame | null {
  const open = raw.indexOf('(');
  let qualified: string;
  let location = '';
  let tail = '';
  let truncated = false;
  if (open === -1) {
    qualified = raw;
    truncated = true;
  } else {
    qualified = raw.slice(0, open);
    const close = raw.indexOf(')', open);
    if (close === -1) {
      location = raw.slice(open + 1);
      truncated = true;
    } else {
      location = raw.slice(open + 1, close);
      tail = raw.slice(close + 1).trim();
    }
  }
  if (!qualified || /\s/.test(qualified) || !qualified.includes('.')) return null;

  let module: string | undefined;
  const slash = qualified.lastIndexOf('/');
  if (slash !== -1) {
    module = qualified.slice(0, slash).replace(/\/+$/, '') || undefined;
    qualified = qualified.slice(slash + 1);
  }
  const dot = qualified.lastIndexOf('.');
  const className = qualified.slice(0, dot);
  const method = qualified.slice(dot + 1);
  const pdot = className.lastIndexOf('.');
  const fm = truncated ? null : FILE_RE.exec(location);
  const jar = tail ? JAR_RE.exec(tail)?.[1] : undefined;

  const frame: Frame = {
    raw,
    className,
    packageName: pdot === -1 ? '' : className.slice(0, pdot),
    simpleName: className.slice(pdot + 1),
    method,
    location,
    file: fm?.[1],
    line: fm?.[2] ? Number(fm[2]) : undefined,
    framework: frameworkOf(className, options),
  };
  if (module) frame.module = module;
  if (jar) frame.jar = jar;
  if (truncated) frame.truncated = true;
  return frame;
}

const frameworkCache = new WeakMap<TidyOptions, Map<string, Frame['framework']>>();

function frameworkOf(className: string, options: TidyOptions): Frame['framework'] {
  let cache = frameworkCache.get(options);
  if (!cache) frameworkCache.set(options, (cache = new Map()));
  let fw = cache.get(className);
  if (fw === undefined) cache.set(className, (fw = detectFramework(className, options)));
  return fw;
}

interface Header { className: string; message: string; qualified: boolean }

function parseHeader(line: string): Header | null {
  const s = line.trim().replace(THREAD_PREFIX_RE, '');
  const m = HEADER_RE.exec(s);
  if (m && m[1]!.includes('.') && isClassName(m[1]!)) return { className: m[1]!, message: m[2] ?? '', qualified: true };
  // JavaScript errors have no package: "TypeError: …", "Uncaught Error: …", "core.mjs:6531 ERROR Error: …".
  const js = HEADER_RE.exec(s.replace(CONSOLE_PREFIX_RE, ''));
  if (!js) return null;
  return { className: js[1]!, message: js[2] ?? '', qualified: js[1]!.includes('.') };
}

const simpleNameOf = (cls: string) => cls.slice(cls.lastIndexOf('.') + 1);
const isExceptionish = (cls: string) => EXCEPTIONISH_RE.test(simpleNameOf(cls));
const isClassName = (cls: string) => /^[A-Z_$]/.test(simpleNameOf(cls)) && cls !== 'java.lang.Thread.State';

function indentDepth(ws: string): number {
  let tabs = 0;
  let spaces = 0;
  for (const c of ws) c === '\t' ? tabs++ : spaces++;
  return tabs + Math.floor(spaces / 4);
}

function makeException(relation: ExceptionNode['relation'], depth: number, className: string, message: string): ExceptionNode {
  const node: ExceptionNode = { relation, depth, className, message, items: [] };
  const json = className ? findEmbeddedJson(message) : null;
  if (json) node.json = json;
  return node;
}

/** Splits text into plain text blocks and parsed traces. */
export function parseBlocks(text: string, options: TidyOptions = {}): Block[] {
  const lines = text.split('\n');
  const n = lines.length;
  const frames = lines.map((l) => (mayBeFrame(l) ? parseFrame(l, options) : null));
  const kinds = lines.map((l, idx) => kindOf(l, frames[idx]));
  const blocks: Block[] = [];
  let textBuf: string[] = [];

  const flushText = () => {
    let a = 0;
    let b = textBuf.length;
    while (a < b && textBuf[a]!.trim() === '') a++;
    while (b > a && textBuf[b - 1]!.trim() === '') b--;
    if (b > a) blocks.push({ kind: 'text', text: textBuf.slice(a, b).join('\n') });
    textBuf = [];
  };

  /** Index of the first trace line after a header at i, or i + 1 if the header has no frames. */
  const messageEnd = (i: number): { end: number; hasTrace: boolean } => {
    for (let j = i + 1; j < n && j - i <= MAX_MESSAGE_LINES; j++) {
      const k = kinds[j]!;
      if (k === K.Frame || k === K.Caused || k === K.More) return { end: j, hasTrace: true };
      if (k === K.Blank) break;
    }
    return { end: i + 1, hasTrace: false };
  };

  const messageWith = (first: string, from: number, to: number) =>
    [first, ...lines.slice(from, to).map((l) => l.trimEnd())].join('\n');

  let i = 0;
  while (i < n) {
    const kind = kinds[i]!;
    let first: ExceptionNode | null = null;
    let attachTo: Trace | null = null;

    if (kind === K.Other) {
      const h = parseHeader(lines[i]!);
      if (h && isClassName(h.className)) {
        const { end, hasTrace } = messageEnd(i);
        if (h.qualified ? hasTrace || isExceptionish(h.className) : hasTrace && isExceptionish(h.className)) {
          first = makeException('root', 0, h.className, messageWith(h.message, i + 1, end));
          i = end;
        }
      }
    } else if (kind === K.Caused) {
      const c = CAUSED_RE.exec(lines[i]!)!;
      const { end } = messageEnd(i);
      first = causedException(c, messageWith('', i + 1, end));
      i = end;
    } else if (kind === K.Frame) {
      // Frames without a header: a thread from a thread dump, or a trace whose header was cut off.
      let p = textBuf.length;
      while (p > 0 && textBuf[p - 1]!.trim() !== '') p--;
      const para = textBuf.slice(p).map((l) => l.trim());
      const react = para.length === 0 || !para[0]!.startsWith('"') ? reactComponentsHeader(textBuf) : null;
      if (para[0]?.startsWith('"')) {
        textBuf = textBuf.slice(0, p);
        first = makeException('thread', 0, '', para.join('\n'));
      } else if (react) {
        // React logs the component stack as a separate message after the error; attach it to that error.
        textBuf = textBuf.slice(0, react.start);
        first = makeException('components', 0, '', react.message);
        const prev = blocks.at(-1);
        if (prev?.kind === 'trace' && !prev.trace.exceptions.some((e) => e.relation === 'components')
          && textBuf.every((l) => l.trim() === '')) attachTo = prev.trace;
      } else {
        first = makeException('root', 0, '', '');
      }
    }

    if (!first) {
      textBuf.push(lines[i]!);
      i++;
      continue;
    }

    flushText();
    const exceptions = [first];
    let current = first;
    while (i < n) {
      const k = kinds[i]!;
      const line = lines[i]!;
      if (k === K.Frame) {
        current.items.push({ kind: 'frame', frame: frames[i]! });
      } else if (k === K.More) {
        current.items.push({ kind: 'more', count: Number(MORE_RE.exec(line)![1]), text: line.trim() });
      } else if (k === K.Note) {
        current.items.push({ kind: 'note', text: line.trim() });
      } else if (k === K.Caused) {
        const { end } = messageEnd(i);
        current = causedException(CAUSED_RE.exec(line)!, messageWith('', i + 1, end));
        exceptions.push(current);
        i = end;
        continue;
      } else {
        break;
      }
      i++;
    }
    // The component stack never becomes the root cause, so rootCauseIndex stays valid.
    if (attachTo) attachTo.exceptions.push(...exceptions);
    else blocks.push({ kind: 'trace', trace: makeTrace(exceptions) });
  }
  flushText();
  return blocks;
}

function causedException(c: RegExpExecArray, continuation: string): ExceptionNode {
  const relation = c[2] === 'Suppressed' ? 'suppressed' : 'caused';
  let h = parseHeader(c[3]!);
  if (h && !h.qualified && !(isClassName(h.className) && isExceptionish(h.className))) h = null;
  const className = h?.className ?? '';
  const firstLine = h ? h.message : c[3]!;
  const message = continuation ? firstLine + continuation : firstLine;
  return makeException(relation, indentDepth(c[1]!), className, message);
}

/** React's "The above error occurred in the <X> component:" paragraph at the end of the text. */
function reactComponentsHeader(text: string[]): { start: number; message: string } | null {
  let end = text.length;
  while (end > 0 && text[end - 1]!.trim() === '') end--;
  let start = end;
  while (start > 0 && text[start - 1]!.trim() !== '') start--;
  const para = text.slice(start, end).map((l) => l.trim());
  if (para.length === 0 || para.length > 5 || !REACT_COMPONENTS_RE.test(para.join(' '))) return null;
  para[0] = para[0]!.replace(/^\S+:\d+\s+(?=The above|An error)/, '');
  return { start, message: para.join('\n') };
}

function makeTrace(exceptions: ExceptionNode[]): Trace {
  let rootCauseIndex = 0;
  exceptions.forEach((e, idx) => {
    if (e.depth === 0 && e.relation !== 'suppressed' && e.relation !== 'components') rootCauseIndex = idx;
  });
  return { exceptions, rootCauseIndex, truncated: false };
}
