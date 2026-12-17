// Downloads a VS Code build into .vscode-test/ and runs the end-to-end test in it.
import { runTests } from '@vscode/test-electron';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
await runTests({
  extensionDevelopmentPath: path.resolve(here, '..'),
  extensionTestsPath: path.resolve(here, 'e2e.cjs'),
  launchArgs: ['--disable-extensions', '--disable-workspace-trust'],
});
