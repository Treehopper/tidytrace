import * as vscode from 'vscode';
import type { SourceTarget, UiState } from '@tidytrace/ui';
import type { FromWebview, ToWebview } from './protocol';

const STATE_KEY = 'tidytrace.uiState';

/** Returned from activate() for the end-to-end test. */
export interface TidyTraceApi {
  lastRender(): { traces: number; exceptions: number } | undefined;
}

export function activate(context: vscode.ExtensionContext): TidyTraceApi {
  const panel = new TidyPanel(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('tidytrace.tidyClipboard', async () => {
      panel.show(await vscode.env.clipboard.readText(), 'clipboard');
    }),
    vscode.commands.registerCommand('tidytrace.tidySelection', () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showInformationMessage('TidyTrace: open a file or select text first.');
        return;
      }
      const sel = editor.selection;
      panel.show(sel.isEmpty ? editor.document.getText() : editor.document.getText(sel), 'selection');
    }),
  );
  return { lastRender: () => panel.lastRender };
}

export function deactivate(): void {}

/** The single TidyTrace tab; reused for every command. */
class TidyPanel {
  private panel: vscode.WebviewPanel | undefined;
  private ready = false;
  private pending: ToWebview | undefined;
  lastRender: { traces: number; exceptions: number } | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {}

  show(text: string, source: string): void {
    this.lastRender = undefined;
    const config = vscode.workspace.getConfiguration('tidytrace');
    const message: ToWebview = {
      type: 'show',
      text,
      options: {
        ownPackages: config.get<string[]>('ownPackages', []).filter(Boolean),
        frameworkPackages: config.get<string[]>('frameworkPackages', []).filter(Boolean),
      },
      state: this.context.globalState.get<UiState>(STATE_KEY),
    };
    if (!this.panel) this.panel = this.create();
    this.panel.title = `TidyTrace · ${source}`;
    this.panel.reveal(undefined, false);
    if (this.ready) void this.panel.webview.postMessage(message);
    else this.pending = message;
  }

  private create(): vscode.WebviewPanel {
    const dist = vscode.Uri.joinPath(this.context.extensionUri, 'dist');
    const column = vscode.window.activeTextEditor ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active;
    const panel = vscode.window.createWebviewPanel('tidytrace', 'TidyTrace', column, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [dist],
    });
    panel.iconPath = vscode.Uri.joinPath(dist, 'icon.svg');
    panel.webview.html = html(panel.webview, dist);
    panel.webview.onDidReceiveMessage((m: FromWebview) => this.onMessage(m), undefined, this.context.subscriptions);
    panel.onDidDispose(() => {
      this.panel = undefined;
      this.ready = false;
    }, undefined, this.context.subscriptions);
    return panel;
  }

  private onMessage(m: FromWebview): void {
    switch (m.type) {
      case 'ready':
        this.ready = true;
        if (this.pending && this.panel) void this.panel.webview.postMessage(this.pending);
        this.pending = undefined;
        break;
      case 'openSource':
        void openSource(m.target, this.panel?.viewColumn);
        break;
      case 'copy':
        void vscode.env.clipboard.writeText(m.text).then(() => vscode.window.setStatusBarMessage('TidyTrace: copied', 2000));
        break;
      case 'saveState':
        void this.context.globalState.update(STATE_KEY, m.state);
        break;
      case 'rendered':
        this.lastRender = { traces: m.traces, exceptions: m.exceptions };
        break;
    }
  }
}

/** Finds the frame's source file in the workspace and opens it at the line. */
async function openSource(target: SourceTarget, panelColumn: vscode.ViewColumn | undefined): Promise<void> {
  const outer = target.className.replace(/\$.*$/, '');
  const file = target.file ?? outer.slice(outer.lastIndexOf('.') + 1) + '.java';
  const exclude = '**/{node_modules,.git}/**';
  // The most specific path first: the package directory for Java, the URL's path for JavaScript.
  const segments = target.path
    ? target.path.split('/').filter((s) => s && s !== '..').slice(-4, -1)
    : outer.split('.').slice(0, -1);
  let uris: vscode.Uri[] = [];
  for (let n = segments.length; n >= 0 && uris.length === 0; n--) {
    if (target.path === undefined && n > 0 && n < segments.length) continue;
    uris = await vscode.workspace.findFiles(`**/${[...segments.slice(segments.length - n), file].join('/')}`, exclude, 20);
  }
  if (uris.length === 0) {
    void vscode.window.showInformationMessage(`TidyTrace: ${file} is not in this workspace.`);
    return;
  }
  let uri = uris[0]!;
  if (uris.length > 1) {
    const pick = await vscode.window.showQuickPick(
      uris.map((u) => ({ label: vscode.workspace.asRelativePath(u), uri: u })),
      { placeHolder: `Several files are called ${file}` });
    if (!pick) return;
    uri = pick.uri;
  }
  const column = panelColumn === vscode.ViewColumn.One ? vscode.ViewColumn.Two : vscode.ViewColumn.One;
  const editor = await vscode.window.showTextDocument(uri, { viewColumn: column, preview: true });
  if (target.line) {
    const pos = new vscode.Position(target.line - 1, Math.max(0, (target.column ?? 1) - 1));
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }
}

function html(webview: vscode.Webview, dist: vscode.Uri): string {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const script = webview.asWebviewUri(vscode.Uri.joinPath(dist, 'webview.js'));
  const style = webview.asWebviewUri(vscode.Uri.joinPath(dist, 'webview.css'));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${style}">
<title>TidyTrace</title>
</head>
<body>
<div id="root"></div>
<script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
}
