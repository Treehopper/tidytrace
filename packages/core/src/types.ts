export interface Framework {
  id: string;
  name: string;
  /** CSS colour used to mark the framework's frames. */
  color: string;
}

export interface Frame {
  /** Java: the frame text after "at ". JavaScript: the whole frame line, trimmed. */
  raw: string;
  /** Set for JavaScript frames; Java frames leave it out. */
  lang?: 'js';
  /** Module or class loader prefix, e.g. "java.base" or "app". */
  module?: string;
  /** Empty for JavaScript frames. */
  className: string;
  packageName: string;
  simpleName: string;
  /** JavaScript: the function name as printed, e.g. "Object.onInvoke", "async loadOrders"; '' if anonymous. */
  method: string;
  /** Text inside the parentheses, e.g. "Foo.java:12", "Native Method", "<generated>". */
  location: string;
  file?: string;
  line?: number;
  column?: number;
  /** JavaScript: the location's path without origin and query, e.g. "src/orders/OrderList.tsx". */
  path?: string;
  /** Logback packaging data, e.g. "spring-web-6.1.2.jar:6.1.2". */
  jar?: string;
  /** null means own code. */
  framework: Framework | null;
  /** The frame line was cut off. */
  truncated?: boolean;
}

export type FrameItem =
  | { kind: 'frame'; frame: Frame }
  | { kind: 'more'; count: number; text: string }
  | { kind: 'note'; text: string };

export interface EmbeddedJson {
  before: string;
  pretty: string;
  compact: string;
  after: string;
  truncated: boolean;
}

export interface ExceptionNode {
  /**
   * 'thread' is a thread from a thread dump: frames without an exception.
   * 'components' is a React component stack; its message is React's "The above error occurred…" line.
   */
  relation: 'root' | 'caused' | 'suppressed' | 'thread' | 'components';
  /** Nesting level: 0 for the main chain, 1+ inside Suppressed blocks. */
  depth: number;
  /** Fully qualified class name; empty for threads. */
  className: string;
  message: string;
  json?: EmbeddedJson;
  items: FrameItem[];
}

export interface Trace {
  exceptions: ExceptionNode[];
  /** Index into exceptions of the innermost cause of the main chain. */
  rootCauseIndex: number;
  /** The input ended before the trace did. */
  truncated: boolean;
}

export type Block = { kind: 'text'; text: string } | { kind: 'trace'; trace: Trace };

export type FixId =
  | 'ansi' | 'unescaped' | 'double-escaped' | 'json-extracted' | 'json-repaired'
  | 'json-mid-object' | 'json-truncated' | 'log-prefix' | 'rejoined' | 'reordered';

export interface Fix {
  id: FixId;
  label: string;
  count: number;
}

/** One log event, or a run of plain-text lines. */
export interface Entry {
  /** 1-based line numbers in the input. */
  lines: number[];
  time?: string;
  level?: string;
  /** Log message of a structured event, when separate from the trace. */
  message?: string;
  meta: { logger?: string; thread?: string; pod?: string };
  blocks: Block[];
  repairs: FixId[];
  truncated: boolean;
}

export interface FrameworkUsage {
  framework: Framework;
  count: number;
}

export interface TidyDocument {
  entries: Entry[];
  fixes: Fix[];
  frameworks: FrameworkUsage[];
  ownFrameCount: number;
}

export interface TidyOptions {
  /** Package prefixes that are your code. When set, unknown packages count as libraries. */
  ownPackages?: string[];
  /** Extra package prefixes to treat as framework code. */
  frameworkPackages?: string[];
}
