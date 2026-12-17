import { isNewestFirst, readLine, stripAnsi } from './input';
import { isTraceContinuation, parseBlocks } from './parse';
import type { Entry, Fix, FixId, Framework, FrameworkUsage, TidyDocument, TidyOptions } from './types';

export * from './types';
export { detectFramework, shortenPackage } from './frameworks';
export { findEmbeddedJson } from './json';
export { groupFrames, type DisplayItem } from './group';
export { summarize, summaryMessage, causeChain, failedComponent, isErrorTrace } from './summary';
export { springBeanChain, type BeanChain } from './spring';
export { angularInjectorChain, dependencyChain } from './angular';
export { frameLabel, shortLocation } from './parse';

const FIX_LABELS: Record<FixId, string> = {
  reordered: 'Restored order: oldest first',
  'json-extracted': 'Extracted stack traces from JSON log lines',
  'json-repaired': 'Repaired broken JSON (missing quotes or braces)',
  'json-mid-object': 'Read JSON lines that start mid-object',
  'json-truncated': 'Kept cut-off lines up to the cut',
  unescaped: 'Turned escaped \\n and \\t into line breaks',
  'double-escaped': 'Unescaped text that was escaped twice',
  'log-prefix': 'Removed log prefixes (timestamp, level, thread)',
  rejoined: 'Rejoined wrapped lines',
  ansi: 'Removed ANSI colour codes',
};

const FRAME_START_RE = /^\s*at\s+\S/;
// A complete frame line: Java "…)" with optional packaging data, a JS location, or a bare component name.
const FRAME_END_RE = /\)\s*(?:~?\[[^\]]*\]?)?\s*$|:\d+(?::\d+)?\s*$|^\s*at\s+[\w$]+\s*$/;

/** Joins frame lines that a terminal or log viewer wrapped onto the next line. */
function rejoinWrapped(lines: string[]): { lines: string[]; count: number } {
  const out: string[] = [];
  let count = 0;
  for (const line of lines) {
    const prev = out.at(-1);
    if (prev !== undefined && FRAME_START_RE.test(prev) && !FRAME_END_RE.test(prev)
      && line.trim() !== '' && !/^\s/.test(line) && !isTraceContinuation(line)) {
      out[out.length - 1] = prev + line;
      count++;
    } else {
      out.push(line);
    }
  }
  return { lines: out, count };
}

function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** Cleans up pasted text and parses every stack trace in it. */
export function tidy(input: string, options: TidyOptions = {}): TidyDocument {
  const counts = new Map<FixId, number>();
  const add = (id: FixId, n = 1) => counts.set(id, (counts.get(id) ?? 0) + n);
  const doc: TidyDocument = { entries: [], fixes: [], frameworks: [], ownFrameCount: 0 };
  if (!input.trim()) return doc;

  const ansi = stripAnsi(input);
  if (ansi.count) add('ansi', ansi.count);

  let events = ansi.text.split(/\r\n|\r|\n/).map((line, i) => readLine(line, i + 1));
  for (const e of events) for (const r of e.repairs) add(r);
  if (isNewestFirst(events)) {
    events = events.reverse();
    add('reordered');
  }

  interface Draft { entry: Entry; text: string[]; json: boolean }
  const drafts: Draft[] = [];
  let cur: Draft | null = null;
  for (const ev of events) {
    if (ev.json) {
      const j = ev.json;
      cur = {
        entry: compact({
          lines: [ev.no], time: ev.time, level: j.level, message: j.message, meta: compact(j.meta),
          blocks: [], repairs: [...new Set(ev.repairs)], truncated: j.truncated,
        }),
        text: j.trace !== undefined ? [j.trace] : [],
        json: true,
      };
      drafts.push(cur);
      continue;
    }
    const text = ev.text ?? '';
    const continuesJson = cur?.json && cur.text.length > 0 && isTraceContinuation(text.split('\n', 1)[0]!);
    if (cur && (continuesJson || !cur.json)) {
      cur.text.push(text);
      cur.entry.lines.push(ev.no);
      for (const r of ev.repairs) if (!cur.entry.repairs.includes(r)) cur.entry.repairs.push(r);
      continue;
    }
    if (!text.trim()) continue;
    cur = { entry: compact({ lines: [ev.no], time: ev.time, meta: {}, blocks: [], repairs: [...new Set(ev.repairs)], truncated: false }), text: [text], json: false };
    drafts.push(cur);
  }

  const usage = new Map<string, FrameworkUsage>();
  for (const d of drafts) {
    const joined = rejoinWrapped(d.text.join('\n').split('\n'));
    if (joined.count) {
      add('rejoined', joined.count);
      d.entry.repairs.push('rejoined');
    }
    d.entry.blocks = parseBlocks(joined.lines.join('\n'), options);
    if (d.entry.truncated) {
      const last = d.entry.blocks.findLast((b) => b.kind === 'trace');
      if (last?.kind === 'trace') last.trace.truncated = true;
    }
    if (d.entry.blocks.length === 0 && d.entry.message === undefined && !d.json) continue;
    doc.entries.push(d.entry);

    for (const b of d.entry.blocks) {
      if (b.kind !== 'trace') continue;
      for (const ex of b.trace.exceptions) {
        for (const it of ex.items) {
          if (it.kind !== 'frame') continue;
          const fw: Framework | null = it.frame.framework;
          if (!fw) { doc.ownFrameCount++; continue; }
          const u = usage.get(fw.id) ?? { framework: fw, count: 0 };
          u.count++;
          usage.set(fw.id, u);
        }
      }
    }
  }

  doc.frameworks = [...usage.values()].sort((a, b) => b.count - a.count);
  doc.fixes = (Object.keys(FIX_LABELS) as FixId[])
    .filter((id) => counts.has(id))
    .map((id): Fix => ({ id, label: FIX_LABELS[id], count: counts.get(id)! }));
  return doc;
}
