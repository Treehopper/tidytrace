import { createApp, type HostBridge, type TidyApp } from '@tidytrace/ui';
import type { FromWebview, ToWebview } from '../src/protocol';

declare function acquireVsCodeApi(): { postMessage(message: FromWebview): void };

const vscode = acquireVsCodeApi();
const root = document.getElementById('root')!;

const bridge: HostBridge = {
  openSource: (target) => vscode.postMessage({ type: 'openSource', target }),
  copyText: (text) => vscode.postMessage({ type: 'copy', text }),
  saveState: (state) => vscode.postMessage({ type: 'saveState', state }),
};

let app: TidyApp | undefined;

window.addEventListener('message', (event: MessageEvent<ToWebview>) => {
  const m = event.data;
  if (m.type !== 'show') return;
  app ??= createApp(root, bridge, m.state);
  app.show(m.text, m.options);
  vscode.postMessage({
    type: 'rendered',
    traces: root.querySelectorAll('.tt-trace, .tt-summary').length,
    exceptions: root.querySelectorAll('.tt-exception, .tt-summary-item').length,
  });
});

vscode.postMessage({ type: 'ready' });
