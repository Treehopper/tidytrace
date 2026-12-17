// Bundles the VS Code extension, its webview and a browser preview page.
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

const watch = process.argv.includes('--watch');
const common = { bundle: true, sourcemap: watch ? 'inline' : false, minify: !watch, logLevel: 'info' };

await mkdir('packages/vscode/dist', { recursive: true });
await mkdir('dist/preview', { recursive: true });

await Promise.all([
  build({
    ...common,
    entryPoints: ['packages/vscode/src/extension.ts'],
    outfile: 'packages/vscode/dist/extension.js',
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['vscode'],
  }),
  build({
    ...common,
    entryPoints: ['packages/vscode/webview/main.ts'],
    outfile: 'packages/vscode/dist/webview.js',
    platform: 'browser',
    format: 'iife',
    target: 'chrome120',
  }),
  build({
    ...common,
    entryPoints: ['packages/ui/preview/main.ts'],
    outfile: 'dist/preview/preview.js',
    platform: 'browser',
    format: 'iife',
    target: 'chrome120',
  }),
  copyFile('packages/ui/src/styles.css', 'packages/vscode/dist/webview.css'),
  copyFile('packages/ui/src/styles.css', 'dist/preview/styles.css'),
  copyFile('packages/ui/preview/index.html', 'dist/preview/index.html'),
  copyFile('packages/vscode/media/icon.svg', 'packages/vscode/dist/icon.svg'),
  copyFile('LICENSE', 'packages/vscode/dist/LICENSE'),
]);
