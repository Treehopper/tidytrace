import { flatten, isOpen, parseLenient, unescapeOnce, type JNode } from './json';
import { isTraceContinuation } from './parse';
import type { FixId } from './types';

/** One input line after cleanup. */
export interface LogEvent {
  /** 1-based input line number. */
  no: number;
  time?: string;
  repairs: FixId[];
  /** Plain text (may contain newlines after unescaping). */
  text?: string;
  /** A structured event with its fields. */
  json?: {
    trace?: string;
    message?: string;
    level?: string;
    time?: string;
    meta: { logger?: string; thread?: string; pod?: string };
    truncated: boolean;
  };
}

const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const TS_RE = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})?)(?:[ \t]|$)/;
// Spring Boot:  " INFO 18244 --- [app] [thread] logger : message"
const SPRING_PREFIX_RE = /^\s*(?:TRACE|DEBUG|INFO|WARN|ERROR|FATAL)\s+\d+\s+---\s+(?:\[[^\]]*\]\s*){1,3}\S+\s+:\s/;
// Logback default: "[thread] LEVEL logger - message"
const LOGBACK_PREFIX_RE = /^\s*\[[^\]]*\]\s+(?:TRACE|DEBUG|INFO|WARN|ERROR|FATAL)\s+\S+\s+-\s/;
// "LEVEL [thread] logger - message" and "LEVEL logger : message"
const LEVEL_PREFIX_RE = /^\s*(?:TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL|SEVERE)\s+(?:\[[^\]]*\]\s+)?[\w.$[\]/-]+\s+[-:]\s/;
const ESCAPED_TRACE_RE = /\\n(?:\\t|[ \t])*(?:at |Caused by: )|\\tat [\w$]/;
const MID_OBJECT_RE = /^[\w@.$-]{1,100}"\s*:/;
const MID_VALUE_RE = /^[^"{}\\\n]{0,200}",\s*"[\w@.$-]{1,100}"\s*:/;

const TRACE_KEYS = ['stack_trace', 'stacktrace', 'stackTrace', 'stack', 'exception', 'exc_info', 'throwable', 'error', 'err', 'full_message'];
const MESSAGE_KEYS = ['message', 'msg', 'short_message', 'log', 'body'];
const TIME_KEYS = ['@timestamp', 'timestamp', 'time', 'ts', '@t', 'date', 'datetime'];
const LEVEL_KEYS = ['level', 'severity', 'log.level', 'loglevel', 'levelname', '@l', 'level_name'];
const LOGGER_KEYS = ['logger_name', 'logger', 'log.logger', 'loggerName'];
const THREAD_KEYS = ['thread_name', 'thread', 'process.thread.name', 'threadName'];
const POD_KEYS = ['pod', 'kubernetes.pod_name', 'kubernetes.pod.name', 'k8s.pod.name', 'pod_name', 'container_name', 'host.name', 'hostname', 'host'];

export function stripAnsi(text: string): { text: string; count: number } {
  let count = 0;
  const out = text.replace(ANSI_RE, () => { count++; return ''; });
  return { text: out, count };
}

/** Removes timestamp and log-pattern prefixes. */
function stripPrefixes(line: string): { rest: string; time?: string; stripped: boolean } {
  let rest = line;
  let time: string | undefined;
  let stripped = false;
  for (let round = 0; round < 2; round++) {
    const ts = TS_RE.exec(rest);
    if (!ts) break;
    time ??= ts[1];
    rest = rest.slice(ts[0].length);
    stripped = true;
  }
  const p = SPRING_PREFIX_RE.exec(rest) ?? LOGBACK_PREFIX_RE.exec(rest) ?? (stripped ? LEVEL_PREFIX_RE.exec(rest) : null);
  if (p) {
    rest = rest.slice(p[0].length);
    stripped = true;
  }
  return { rest, time, stripped };
}

/** Undoes escaping of a trace pasted as one escaped string, at most three levels deep. */
export function unescapeTrace(s: string, repairs: FixId[]): string {
  let out = s;
  for (let level = 0; level < 3 && !out.includes('\n') && ESCAPED_TRACE_RE.test(out); level++) {
    out = unescapeOnce(out);
    repairs.push(level === 0 ? 'unescaped' : 'double-escaped');
  }
  return out;
}

const str = (v: JNode | undefined): string | undefined => (v && (v.t === 'str' || v.t === 'lit') ? v.v : undefined);

function pick(fields: Map<string, JNode>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = str(fields.get(k));
    if (v !== undefined && v !== '') return v;
  }
  return undefined;
}

const looksLikeTrace = (s: string) =>
  /\n\s*at \S|^[\w$]+(?:\.[\w$]+)+(?::|$)|^[^@\s]*@\S+:\d+:\d+$/m.test(s) || /\\n\s*(?:\\t)?at /.test(s);
const ERROR_LINE_RE = /^[A-Za-z_$][\w$.]*(?:Error|Exception)(?::[^\n]*)?$/;

function readJson(body: string, repairs: FixId[]): LogEvent['json'] | null {
  let src = body;
  if (src.startsWith('{\\"')) {
    src = unescapeOnce(src);
    repairs.push('double-escaped');
  } else if (!src.startsWith('{')) {
    if (MID_OBJECT_RE.test(src)) src = '{"' + src;
    else if (MID_VALUE_RE.test(src)) src = '{"_":"' + src;
    else return null;
    repairs.push('json-mid-object');
  }
  const r = parseLenient(src);
  if (!r.node || r.node.t !== 'obj' || r.node.entries.length === 0) return null;
  const fields = flatten(r.node);

  let trace: string | undefined;
  let traceKey: string | undefined;
  for (const [key, v] of fields) {
    const last = key.slice(key.lastIndexOf('.') + 1);
    if (v.t === 'str' && TRACE_KEYS.includes(last) && looksLikeTrace(v.v)) {
      trace = v.v;
      traceKey = key;
      break;
    }
  }
  let message = pick(fields, MESSAGE_KEYS);
  if (trace === undefined && message !== undefined && looksLikeTrace(message) && message.includes('\n')) {
    trace = message;
    traceKey = MESSAGE_KEYS.find((k) => str(fields.get(k)) === message);
    message = undefined;
  }
  if (trace !== undefined) trace = unescapeTrace(trace, repairs);
  // Firefox and Safari leave the error line out of error.stack; reporters put it in the message.
  if (trace !== undefined && message !== undefined && ERROR_LINE_RE.test(message) && isTraceContinuation(trace.split('\n', 1)[0]!)) {
    trace = `${message}\n${trace}`;
    message = undefined;
  }

  const traceNode = traceKey ? fields.get(traceKey) : undefined;
  const truncated = r.cutInString && (!traceNode || isOpen(traceNode));
  if (isOpen(r.node) || r.invalid) repairs.push(truncated ? 'json-truncated' : 'json-repaired');

  return {
    trace,
    message,
    level: pick(fields, LEVEL_KEYS),
    time: pick(fields, TIME_KEYS),
    meta: { logger: pick(fields, LOGGER_KEYS), thread: pick(fields, THREAD_KEYS), pod: pick(fields, POD_KEYS) },
    truncated,
  };
}

/** Turns one input line into an event. */
export function readLine(line: string, no: number): LogEvent {
  const repairs: FixId[] = [];
  const { rest, time, stripped } = stripPrefixes(line);
  const body = rest.trimStart();
  if (body.startsWith('{') || MID_OBJECT_RE.test(body) || MID_VALUE_RE.test(body)) {
    const json = readJson(body, repairs);
    if (json) {
      // A JSON event that only carries one line of a plain-text trace (e.g. Docker's "log" field).
      if (json.trace === undefined && json.message !== undefined && isTraceContinuation(json.message)) {
        return { no, time: time ?? json.time, repairs, text: json.message.replace(/\n$/, '') };
      }
      if (json.trace !== undefined) repairs.push('json-extracted');
      return { no, time: time ?? json.time, repairs, json };
    }
    repairs.length = 0;
  }
  if (stripped) repairs.push('log-prefix');
  const text = unescapeTrace(rest, repairs);
  return { no, time, repairs, text };
}

const sortKey = (t: string) => t.replace('T', ' ').replace(',', '.');

/** True when timestamps mostly go backwards, as in Grafana's newest-first view. */
export function isNewestFirst(events: LogEvent[]): boolean {
  let asc = 0;
  let desc = 0;
  let prev: string | undefined;
  for (const e of events) {
    const t = e.time ?? e.json?.time;
    if (!t) continue;
    const k = sortKey(t);
    if (prev !== undefined) {
      if (k > prev) asc++;
      else if (k < prev) desc++;
    }
    prev = k;
  }
  return desc > asc;
}
