import type { TidyOptions } from '@tidytrace/core';
import type { SourceTarget, UiState } from '@tidytrace/ui';

/** Extension → webview */
export type ToWebview = { type: 'show'; text: string; options: TidyOptions; state?: UiState };

/** Webview → extension */
export type FromWebview =
  | { type: 'ready' }
  | { type: 'openSource'; target: SourceTarget }
  | { type: 'copy'; text: string }
  | { type: 'saveState'; state: UiState }
  /** Sent after each render; lets the end-to-end test see what the webview drew. */
  | { type: 'rendered'; traces: number; exceptions: number };
