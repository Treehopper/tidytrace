# TidyTrace

Makes Java and JavaScript stack traces readable: collapses framework frames, repairs broken and
escaped input (including Grafana JSON log lines), and shows the root cause first.

User documentation: [packages/vscode/README.md](packages/vscode/README.md) (also shown in
VS Code's Extensions view).

## Build and install

TidyTrace isn't on the Marketplace. You build a `.vsix` file and install it into VS Code (or
VSCodium, Cursor and other VS Code-based editors). You need [Git](https://git-scm.com/),
[Node.js](https://nodejs.org/) 22 or newer and VS Code 1.95 or newer.

### Windows

In PowerShell or the Command Prompt:

```powershell
winget install Git.Git OpenJS.NodeJS.LTS Microsoft.VisualStudioCode   # skip what you already have
```

Open a new terminal so the new `git`, `npm` and `code` commands are found, then:

```powershell
git clone https://github.com/Treehopper/tidytrace.git
cd tidytrace
npm install
npm run package
code --install-extension dist\tidytrace-0.2.0.vsix
```

If `code` isn't found, install the file from VS Code instead: Extensions view (Ctrl+Shift+X) →
`…` menu → **Install from VSIX…** → pick `dist\tidytrace-0.2.0.vsix`.

Then copy a stack trace, press **Ctrl+Shift+P**, type `tidy`, select
**TidyTrace: Tidy Clipboard** and press **Enter**.

To update later: `git pull`, `npm run package`, run the `code --install-extension` line again and
reload VS Code (Ctrl+Shift+P → **Developer: Reload Window**).

### macOS and Linux

```bash
git clone https://github.com/Treehopper/tidytrace.git
cd tidytrace
npm install
npm run package
code --install-extension dist/tidytrace-0.2.0.vsix
```

On macOS, `brew install --cask visual-studio-code` installs VS Code with the `code` command. Use
**⇧⌘P** instead of Ctrl+Shift+P.

## Layout

| Package | What it is | Depends on |
|---|---|---|
| `packages/core` | Parsing, cleanup, framework detection, summary. Plain TypeScript, no runtime dependencies, runs in Node and any browser engine. | nothing |
| `packages/ui` | The view, as plain DOM code and one stylesheet. Talks to its host through `HostBridge` (open source, copy, save state). | core |
| `packages/vscode` | VS Code extension: commands, webview panel, opening source files. | core, ui |

An IntelliJ plugin would load the same UI bundle in a JCEF panel and implement `HostBridge`
in Kotlin.

## Develop

```bash
npm install
npm test            # unit tests (core and UI)
npm run test:perf   # performance tests
npm run test:e2e    # end-to-end test in a downloaded VS Code
npm run typecheck
npm run build       # bundles into packages/vscode/dist and dist/preview
npm run package     # builds dist/tidytrace-<version>.vsix
```

`dist/preview/index.html` shows the UI in a browser with every test input; paste any text
into the page to try your own.

To run the extension from source, open this folder in VS Code and use **Run Extension**
(see `.vscode/launch.json`), or install the packaged `.vsix`.

## Tests

- `packages/core/test/fixtures.ts`: generated test inputs. A Spring Boot trace in several
  shapes (plain, escaped, CRLF and ANSI, inside a Logstash event), Grafana JSON lines (newest
  first, cut off, missing brace, starting mid-object, double-escaped), Grafana plain-text lines,
  `kubectl` output, Suppressed and nested causes, Spring bean failures, a thread dump, and more.
- `packages/core/test/fixtures-js.ts`: frontend inputs. React in Chrome (console copy with the
  component stack) and Vite, `Error.cause`, Firefox `error.stack` in a JSON log line, Angular
  NG0100, an HttpErrorResponse through Zone.js, NullInjectorError and a circular dependency.
- `packages/core/test/core.perf.test.ts`: 100 000-frame Java and JavaScript traces, 5 000 JSON lines (17 MB) and
  adversarial inputs that would expose runaway regular expressions or deep recursion.
- `packages/ui/test/ui.test.ts`: the view in jsdom, including a 10 000-frame render.
- `packages/vscode/test/e2e.cjs`: copy → **TidyTrace: Tidy Clipboard** → panel renders, in a
  real VS Code.

## License

[MIT](LICENSE)
