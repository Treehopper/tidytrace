import { frameLabel, shortLocation } from './parse';
import type { ExceptionNode, Frame, TidyDocument, Trace } from './types';

const simple = (cls: string) => cls.slice(cls.lastIndexOf('.') + 1);

export function summaryMessage(e: ExceptionNode): string {
  const text = e.json ? [e.json.before, e.json.compact, e.json.after].filter(Boolean).join(' ') : e.message;
  return text.replace(/\s*\n\s*/g, ' ').trim();
}

/** The main exception chain, innermost cause first. */
export function causeChain(t: Trace): ExceptionNode[] {
  return t.exceptions.filter((e) => e.depth === 0 && (e.relation === 'root' || e.relation === 'caused')).reverse();
}

/** The React component the error occurred in, from the trace's component stack. */
export function failedComponent(t: Trace): string | undefined {
  const c = t.exceptions.find((e) => e.relation === 'components');
  return c && /<([^>]+)> component/.exec(c.message)?.[1];
}

/** A trace of an error, as opposed to a thread dump entry or a lone React component stack. */
export const isErrorTrace = (t: Trace) => t.exceptions[0]?.relation === 'root';

const frameRow = (f: Frame) =>
  f.lang === 'js' ? `  at ${frameLabel(f)} (${shortLocation(f)})` : `  at ${frameLabel(f)}(${f.location})`;

/** A short plain-text summary: exception lines with messages, root cause first. */
export function summarize(doc: TidyDocument): string {
  const parts: string[] = [];
  for (const entry of doc.entries) {
    for (const b of entry.blocks) {
      if (b.kind !== 'trace' || !isErrorTrace(b.trace)) continue;
      const rows: string[] = [];
      causeChain(b.trace).forEach((e, i) => {
        const msg = summaryMessage(e);
        rows.push(`${i === 0 ? '' : 'wrapped by '}${simple(e.className) || '(no exception line)'}${msg ? ': ' + msg : ''}`);
        const own = e.items.find((it) => it.kind === 'frame' && it.frame.framework === null);
        if (own?.kind === 'frame') rows.push(frameRow(own.frame));
        const component = i === 0 ? failedComponent(b.trace) : undefined;
        if (component) rows.push(`  in <${component}>`);
      });
      parts.push(rows.join('\n'));
    }
  }
  return parts.join('\n\n');
}
