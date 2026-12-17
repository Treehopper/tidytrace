# TidyTrace

Makes Java and JavaScript stack traces readable, so you find the root cause faster. Copy a
trace, a log excerpt, JSON log lines from Grafana or an error from the browser console, then run
**TidyTrace: Tidy Clipboard**.

## Use it

1. Copy a stack trace (from a log, a terminal, Grafana, Kibana, the browser console, a ticket…).
2. Open the Command Palette (**⇧⌘P** on macOS, **Ctrl+Shift+P** on Linux and Windows).
3. Type `tidy`, select **TidyTrace: Tidy Clipboard** and press **Enter**.

The trace opens in a TidyTrace tab beside your code. Running the command again replaces it.

To tidy text that is already in an editor, select it and run **TidyTrace: Tidy Selection**
(also in the editor's right-click menu). With nothing selected it takes the whole file.

## What it does

- **Collapses framework frames.** Runs of Spring, Tomcat, JDK reflection, proxies and other
  library frames fold into one row. The first and last frame stay visible so you can see where
  your code enters and leaves the framework. Click a row to expand it.
- **Highlights your code.** Click a file name to open it at that line.
- **Shortens packages:** `org.springframework.web.servlet` becomes `o.s.w.s`. Hover a frame for
  the full name.
- **Three views:** *Trace*, *Root cause first* (innermost cause on top) and *Summary* (only the
  exception lines and messages, ready to copy into a ticket).
- **Fixes the input:**
  - escaped `\n` and `\t` turned back into line breaks (also when escaped twice)
  - timestamps and log prefixes removed (Logback, Spring Boot, `kubectl logs --timestamps`)
  - lines wrapped by a terminal rejoined
  - ANSI colour codes removed
- **Reads JSON log lines** (Logstash, ECS, Docker, Grafana/Loki copies), including many lines at
  once and lines in newest-first order. Broken JSON is read as far as it goes: cut-off lines,
  missing quotes or braces, and lines that start in the middle of an object. Nothing is made up;
  each card says what was repaired and where a trace was cut off.
- **Prettifies JSON inside exception messages**, such as an HTTP error body.
- **Spring context failures:** "Error creating bean…" messages are shown as a bean dependency chain.
- **Frontend errors (React, Angular):** Chrome, Edge, Firefox and Safari stack formats, copied
  straight from the console (`Uncaught …`, Angular's `ERROR …`) or from a frontend error log.
  - React, React Router, Angular, Zone.js, RxJS and other npm packages are collapsed like
    framework code, also inside Vite and webpack bundles.
  - Locations are shortened to the source path (`src/orders/OrderList.tsx:14:20`); click one to
    open the file at that line and column.
  - React's component stack ("The above error occurred in the <OrderList> component") is shown
    under its error, and the summary names the component.
  - Angular's `NullInjectorError` and circular dependency errors are shown as a provider chain.
  - `Error.cause` chains are read like Java's "Caused by:".
- **Thread dumps:** each thread with its state and lock lines.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `tidytrace.ownPackages` | `[]` | Java package prefixes of your own code, e.g. `["com.acme"]`. When empty, every package that isn't a known framework or library counts as your code. |
| `tidytrace.frameworkPackages` | `[]` | Extra package prefixes to collapse like framework code, e.g. a shared in-house library. |

The toolbar choices (view, collapsing, short packages) are remembered between sessions.

## Install without the Marketplace

```bash
code --install-extension tidytrace-0.2.0.vsix
```

Or in VS Code: Extensions view → `…` menu → **Install from VSIX…**. The same file works in
VSCodium, Cursor and other VS Code-based editors.
