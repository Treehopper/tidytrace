// Runs inside VS Code. Exercises the Command Palette flow: copy → "TidyTrace: Tidy Clipboard" → panel.
const vscode = require('vscode');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const waitFor = async (what, fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

const TRACE = [
  'jakarta.servlet.ServletException: Request processing failed',
  '\tat org.springframework.web.servlet.FrameworkServlet.processRequest(FrameworkServlet.java:1022)',
  'Caused by: com.acme.orders.OrderProcessingException: Failed to submit order 4711',
  '\tat com.acme.orders.service.OrderService.submit(OrderService.java:88)',
  '\t... 14 more',
].join('\n');

exports.run = async function () {
  const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
  const id = `${manifest.publisher}.${manifest.name}`;

  // 1. The palette entry, as VS Code loaded it from the manifest (before activation).
  const ext = vscode.extensions.getExtension(id);
  assert.ok(ext, 'extension installed');
  const cmd = ext.packageJSON.contributes.commands.find((c) => c.command === 'tidytrace.tidyClipboard');
  assert.equal(`${cmd.category}: ${cmd.title}`, 'TidyTrace: Tidy Clipboard');

  // 2. Copy a trace and run the command, as from the palette.
  await vscode.env.clipboard.writeText(TRACE);
  await vscode.commands.executeCommand('tidytrace.tidyClipboard');
  assert.ok(ext.isActive, 'running the command activated the extension');
  assert.ok((await vscode.commands.getCommands(true)).includes('tidytrace.tidyClipboard'), 'command registered');
  const api = ext.exports;

  const tab = await waitFor('TidyTrace tab', () => vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .find((t) => t.input instanceof vscode.TabInputWebview && t.input.viewType.endsWith('tidytrace')));
  assert.equal(tab.label, 'TidyTrace · clipboard');
  assert.ok(tab.isActive, 'panel is focused');

  // 3. The webview read the clipboard text and drew one trace with two exceptions.
  const r = await waitFor('first render', () => api.lastRender());
  assert.deepEqual(r, { traces: 1, exceptions: 2 });

  // 4. Running it again reuses the same tab and shows the new clipboard content.
  await vscode.env.clipboard.writeText('no trace here');
  await vscode.commands.executeCommand('tidytrace.tidyClipboard');
  const r2 = await waitFor('second render', () => api.lastRender());
  assert.deepEqual(r2, { traces: 0, exceptions: 0 });
  const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputWebview);
  assert.equal(tabs.length, 1, 'one TidyTrace tab');

  console.log('E2E OK: palette command, clipboard read, webview rendered, tab reused');
};
