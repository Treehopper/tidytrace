import {
  causeChain, dependencyChain, failedComponent, frameLabel, groupFrames, isErrorTrace, shortenPackage, shortLocation,
  summarize, summaryMessage, tidy,
  type DisplayItem, type Entry, type ExceptionNode, type FixId, type Frame, type FrameItem, type TidyDocument,
  type TidyOptions, type Trace,
} from '@tidytrace/core';

export type View = 'trace' | 'reversed' | 'summary';

export interface UiState {
  view: View;
  collapse: boolean;
  shortPackages: boolean;
}

export interface SourceTarget {
  /** Empty for JavaScript frames. */
  className: string;
  method: string;
  file?: string;
  /** JavaScript: the path from the URL, e.g. "src/orders/OrderList.tsx". */
  path?: string;
  line?: number;
  column?: number;
}

/** What the hosting IDE provides. */
export interface HostBridge {
  openSource(target: SourceTarget): void;
  copyText(text: string): void;
  saveState?(state: UiState): void;
}

export interface TidyApp {
  show(text: string, options?: TidyOptions): void;
  getState(): UiState;
}

const DEFAULT_STATE: UiState = { view: 'trace', collapse: true, shortPackages: true };

/** Runs of at most this many framework frames are never collapsed. */
const SMALL_RUN = 3;

const REPAIR_CHIPS: Partial<Record<FixId, string>> = {
  'json-truncated': 'cut off',
  'json-repaired': 'repaired',
  'json-mid-object': 'repaired',
  'double-escaped': 'double-escaped',
  unescaped: 'unescaped',
  rejoined: 'rejoined',
};

type Child = Node | string | null | undefined | false;
interface Props {
  class?: string;
  title?: string;
  data?: Record<string, string>;
  vars?: Record<string, string>;
  onclick?: () => void;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    if (props.class) el.className = props.class;
    if (props.title) el.title = props.title;
    if (props.data) for (const [k, v] of Object.entries(props.data)) el.dataset[k] = v;
    if (props.vars) for (const [k, v] of Object.entries(props.vars)) el.style.setProperty(k, v);
    if (props.onclick) el.addEventListener('click', props.onclick);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

const simpleOf = (cls: string) => cls.slice(cls.lastIndexOf('.') + 1);
const pkgOf = (cls: string) => cls.slice(0, Math.max(0, cls.lastIndexOf('.')));
const tracesOf = (e: Entry): Trace[] => e.blocks.flatMap((b) => (b.kind === 'trace' ? [b.trace] : []));
const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + '…' : s);
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function createApp(root: HTMLElement, host: HostBridge, initial: Partial<UiState> = {}): TidyApp {
  const state: UiState = { ...DEFAULT_STATE, ...initial };
  let doc: TidyDocument = tidy('');
  let input = '';
  let expanded = new Set<string>();
  let showAllEntries = false;

  const set = (patch: Partial<UiState>) => {
    Object.assign(state, patch);
    host.saveState?.({ ...state });
    render();
  };

  // ---------- frames ----------

  function sourceTarget(f: Frame): SourceTarget {
    const target: SourceTarget = { className: f.className, method: f.method };
    if (f.file) target.file = f.file;
    if (f.path) target.path = f.path;
    if (f.line !== undefined) target.line = f.line;
    if (f.column !== undefined) target.column = f.column;
    return target;
  }

  function frameEl(f: Frame): HTMLElement {
    const own = f.framework === null;
    const js = f.lang === 'js';
    const pkg = f.packageName ? (state.shortPackages ? shortenPackage(f.packageName) : f.packageName) + '.' : '';
    const loc = h('span', {
      class: 'tt-loc' + (f.file ? ' tt-link' : ''),
      onclick: f.file ? () => host.openSource(sourceTarget(f)) : undefined,
    }, state.shortPackages ? shortLocation(f) : f.location);
    // A React component-stack entry such as "at div" has no location.
    const hasLoc = !js || f.location !== '';
    return h('div', { class: 'tt-frame' + (own ? ' own' : ''), title: f.raw, vars: { '--fw': f.framework?.color ?? 'var(--tt-link)' } },
      h('span', { class: 'tt-at' }, 'at '),
      pkg && h('span', { class: 'tt-pkg' }, pkg),
      !js && h('span', { class: 'tt-cls' }, f.simpleName),
      h('span', { class: 'tt-method' }, js ? frameLabel(f) : '.' + f.method),
      hasLoc && h('span', { class: 'tt-paren' }, js ? ' (' : '('), hasLoc && loc,
      hasLoc && !f.truncated && h('span', { class: 'tt-paren' }, ')'),
      f.truncated && h('span', { class: 'tt-cut-inline' }, ' ✂'),
      f.jar && h('span', { class: 'tt-jar' }, ` [${f.jar}]`),
      own && h('span', { class: 'tt-own-badge' }, 'your code'),
    );
  }

  /** A one-line link to a frame, for the summary and the side panel. */
  function frameLink(f: Frame): HTMLElement {
    return h('span', { class: 'tt-frame-link tt-link', title: f.raw, onclick: () => host.openSource(sourceTarget(f)) },
      `${frameLabel(f)}${f.line !== undefined ? ':' + f.line : ''}`);
  }

  function itemEl(it: FrameItem): HTMLElement {
    if (it.kind === 'frame') return frameEl(it.frame);
    if (it.kind === 'more') return h('div', { class: 'tt-more' }, it.text);
    return h('div', { class: 'tt-note' }, it.text);
  }

  function groupRow(g: Extract<DisplayItem, { kind: 'group' }>, key: string, open: boolean, hidden: number): HTMLElement {
    const toggle = () => {
      if (expanded.has(key)) expanded.delete(key);
      else expanded.add(key);
      render();
    };
    return h('div', { class: 'tt-group', onclick: toggle },
      h('span', { class: 'tt-chev' }, open ? '▾' : '▸'),
      h('span', { class: 'tt-group-count' }, open ? plural(g.frames.length, 'framework frame') : `${hidden} frames hidden`),
      ...g.frameworks.map((fw) => h('span', { class: 'tt-fw', vars: { '--fw': fw.color } }, fw.name)),
      h('span', { class: 'tt-group-hint' }, open ? 'click to fold' : 'click to expand'),
    );
  }

  function framesEl(items: FrameItem[], keyBase: string): HTMLElement {
    const box = h('div', { class: 'tt-frames' });
    if (!state.collapse) {
      for (const it of items) box.append(itemEl(it));
      return box;
    }
    groupFrames(items).forEach((d, gi) => {
      if (d.kind !== 'group') { box.append(itemEl(d)); return; }
      const key = `${keyBase}:${gi}`;
      const open = expanded.has(key);
      if (d.frames.length <= SMALL_RUN) { for (const it of d.items) box.append(itemEl(it)); return; }
      if (open) {
        box.append(groupRow(d, key, true, 0));
        for (const it of d.items) box.append(itemEl(it));
        return;
      }
      // Keep the first and last frame, lock notes and the frame each note belongs to.
      const its = d.items;
      const firstFrame = its.findIndex((x) => x.kind === 'frame');
      const lastFrame = its.findLastIndex((x) => x.kind === 'frame');
      const visible = its.map((x, i) => i === firstFrame || i === lastFrame || x.kind === 'note' || its[i + 1]?.kind === 'note');
      let i = 0;
      while (i < its.length) {
        if (visible[i]) { box.append(itemEl(its[i]!)); i++; continue; }
        let j = i;
        while (j < its.length && !visible[j]) j++;
        if (j - i === 1) box.append(itemEl(its[i]!));
        else box.append(groupRow(d, key, false, j - i));
        i = j;
      }
    });
    return box;
  }

  // ---------- exceptions ----------

  function jsonEl(pretty: string, truncated: boolean): HTMLElement {
    const pre = h('pre', { class: 'tt-json' });
    const re = /("(?:[^"\\]|\\.)*")(\s*:)|("(?:[^"\\]|\\.)*(?:"|…))|(-?\d[\d.eE+-]*|true|false|null)|(…)/g;
    let last = 0;
    for (const m of pretty.matchAll(re)) {
      pre.append(pretty.slice(last, m.index));
      if (m[1]) pre.append(h('span', { class: 'tt-j-key' }, m[1]), m[2]!);
      else if (m[3]) pre.append(h('span', { class: 'tt-j-str' }, m[3]));
      else if (m[4]) pre.append(h('span', { class: 'tt-j-lit' }, m[4]));
      else pre.append(h('span', { class: 'tt-j-cut' }, m[5]!));
      last = m.index + m[0].length;
    }
    pre.append(pretty.slice(last));
    if (truncated) pre.append(h('span', { class: 'tt-j-cut' }, '  (cut off)'));
    return pre;
  }

  function beansEl(message: string): HTMLElement | null {
    const chain = dependencyChain(message);
    if (!chain || (chain.beans.length === 0 && !chain.missingType)) return null;
    const spring = chain.kind === 'spring';
    const title = chain.cycle ? (spring ? 'Circular bean reference' : 'Circular dependency') : spring ? 'Bean dependency chain' : 'Provider chain';
    const box = h('div', { class: 'tt-beans' }, h('div', { class: 'tt-card-title' }, title));
    chain.beans.forEach((b, i) => {
      box.append(h('div', { class: 'tt-bean' },
        h('span', { class: 'tt-bean-name' }, b.name),
        b.source && h('span', { class: 'tt-bean-src', title: b.source }, spring ? b.source.slice(b.source.lastIndexOf('/') + 1) : `in ${b.source}`),
      ));
      if (b.via) box.append(h('div', { class: 'tt-bean-edge' }, `↓ ${b.via} requires`));
      else if (!spring && (i < chain.beans.length - 1 || chain.missingType)) box.append(h('div', { class: 'tt-bean-edge' }, '↓ injects'));
    });
    if (chain.missingType) {
      box.append(h('div', { class: 'tt-bean tt-bean-missing' }, spring ? '✗ No bean of type ' : '✗ No provider for ', h('span', { class: 'tt-bean-name' }, chain.missingType)));
    }
    if (chain.cycle) box.append(h('div', { class: 'tt-bean-edge' }, '↺ the bean depends on itself through this chain'));
    return box;
  }

  function exceptionEl(t: Trace, ex: ExceptionNode, idx: number, keyBase: string, withBeans: boolean): HTMLElement {
    const label = ex.relation === 'caused' ? 'Caused by: ' : ex.relation === 'suppressed' ? 'Suppressed: '
      : ex.relation === 'components' ? 'Component stack' : '';
    const pkg = pkgOf(ex.className);
    const message = ex.json ? ex.json.before : ex.message;
    const head = h('div', { class: 'tt-ex-head' },
      label && h('span', { class: 'tt-ex-rel' }, label),
      ex.className && h('span', { class: 'tt-ex-class', title: ex.className },
        pkg && h('span', { class: 'tt-ex-pkg' }, (state.shortPackages ? shortenPackage(pkg) : pkg) + '.'),
        simpleOf(ex.className)),
      message && h('span', { class: 'tt-ex-message' + (ex.relation === 'thread' || ex.relation === 'components' ? ' tt-thread' : '') }, message),
      idx === t.rootCauseIndex && t.exceptions.length > 1 && h('span', { class: 'tt-root-badge' }, 'ROOT CAUSE'),
    );
    const el = h('div', { class: 'tt-exception' + (idx === t.rootCauseIndex ? ' root' : ''), vars: { '--depth': String(ex.depth) } }, head);
    if (ex.json) {
      el.append(jsonEl(ex.json.pretty, ex.json.truncated));
      if (ex.json.after) el.append(h('div', { class: 'tt-ex-message tt-after' }, ex.json.after));
    }
    if (withBeans) {
      const beans = beansEl(ex.message);
      if (beans) el.append(beans);
    }
    el.append(framesEl(ex.items, `${keyBase}:${idx}`));
    return el;
  }

  function traceEl(t: Trace, keyBase: string): HTMLElement {
    const box = h('div', { class: 'tt-trace' });
    let beansShown = false;
    const beansFor = (ex: ExceptionNode) => !beansShown && (beansShown = dependencyChain(ex.message) !== null);

    if (state.view === 'reversed') {
      const chain = causeChain(t);
      chain.forEach((ex, i) => {
        if (i > 0) box.append(h('div', { class: 'tt-wrapped-by' }, '▲ wrapped by'));
        box.append(exceptionEl(t, ex, t.exceptions.indexOf(ex), keyBase, beansFor(ex)));
      });
      t.exceptions.forEach((ex, i) => {
        if (ex.relation === 'components') box.append(exceptionEl(t, ex, i, keyBase, false));
      });
      const others = t.exceptions.filter((ex) => ex.relation === 'suppressed').length;
      if (others > 0) box.append(h('div', { class: 'tt-more' }, `${plural(others, 'suppressed exception')} — see the Trace view`));
    } else {
      t.exceptions.forEach((ex, i) => box.append(exceptionEl(t, ex, i, keyBase, beansFor(ex))));
    }
    if (t.truncated) box.append(h('div', { class: 'tt-cut' }, '✂ Cut off here — the input ended before the trace did.'));
    return box;
  }

  function summaryEl(t: Trace): HTMLElement {
    const box = h('div', { class: 'tt-summary' });
    const component = failedComponent(t);
    causeChain(t).forEach((ex, i) => {
      const own = ex.items.find((x) => x.kind === 'frame' && x.frame.framework === null);
      box.append(h('div', { class: 'tt-summary-item' + (i === 0 ? ' root' : '') },
        h('div', { class: 'tt-summary-head' },
          i === 0 ? h('span', { class: 'tt-root-badge' }, 'ROOT CAUSE') : h('span', { class: 'tt-ex-rel' }, 'wrapped by'),
          h('span', { class: 'tt-ex-class', title: ex.className }, simpleOf(ex.className) || '(no exception line)'),
          h('span', { class: 'tt-ex-pkg' }, pkgOf(ex.className))),
        h('div', { class: 'tt-ex-message' }, summaryMessage(ex)),
        own?.kind === 'frame' && h('div', { class: 'tt-summary-frame' }, 'first own frame ', frameLink(own.frame)),
        i === 0 && component && h('div', { class: 'tt-summary-frame' }, `in <${component}>`),
      ));
    });
    if (t.truncated) box.append(h('div', { class: 'tt-cut' }, '✂ Cut off — later causes may be missing.'));
    return box;
  }

  // ---------- entries ----------

  function entryHead(e: Entry): HTMLElement {
    const chips = [...new Set(e.repairs.map((r) => REPAIR_CHIPS[r]).filter((x): x is string => !!x))];
    return h('div', { class: 'tt-entry-head' },
      e.time && h('span', { class: 'tt-time' }, e.time),
      e.level && h('span', { class: 'tt-level', data: { level: e.level.toUpperCase() } }, e.level),
      e.meta.pod && h('span', { class: 'tt-meta' }, e.meta.pod),
      e.meta.thread && h('span', { class: 'tt-meta' }, e.meta.thread),
      e.message && h('span', { class: 'tt-entry-msg' }, e.message),
      ...chips.map((c) => h('span', { class: 'tt-chip' + (c === 'cut off' ? ' warn' : '') }, c)),
      h('span', { class: 'tt-lines' }, e.lines.length === 1 ? `line ${e.lines[0]}` : `lines ${Math.min(...e.lines)}–${Math.max(...e.lines)}`),
    );
  }

  function blocksEl(e: Entry, ei: number): HTMLElement {
    const box = h('div', { class: 'tt-blocks' });
    e.blocks.forEach((b, bi) => {
      if (b.kind === 'text') {
        if (state.view === 'trace') box.append(h('pre', { class: 'tt-text' }, b.text));
      } else if (state.view === 'summary') {
        if (isErrorTrace(b.trace)) box.append(summaryEl(b.trace));
      } else {
        box.append(traceEl(b.trace, `${ei}:${bi}`));
      }
    });
    return box;
  }

  function mainEl(): HTMLElement {
    const main = h('div', { class: 'tt-main' });
    const withTrace = doc.entries.filter((e) => tracesOf(e).length > 0);
    if (withTrace.length === 0) {
      main.append(h('div', { class: 'tt-empty' },
        h('div', { class: 'tt-empty-title' }, input.trim() ? 'No stack trace found in this text.' : 'No stack trace found — the clipboard is empty.'),
        h('div', null, 'Copy a Java or JavaScript stack trace, a log excerpt or JSON log lines (e.g. from Grafana), then run “TidyTrace: Tidy Clipboard” again.')));
      if (input.trim()) main.append(h('pre', { class: 'tt-text' }, input.slice(0, 20_000)));
      return main;
    }
    const cards = doc.entries.length > 1 || doc.entries.some((e) => e.time || e.message || e.meta.pod || e.meta.thread);
    if (!cards) {
      doc.entries.forEach((e, ei) => main.append(blocksEl(e, ei)));
      return main;
    }
    const hidden = doc.entries.length - withTrace.length;
    if (hidden > 0) {
      main.append(h('div', { class: 'tt-hidden-entries' },
        `${plural(hidden, 'log line')} without a stack trace ${showAllEntries ? 'shown' : 'hidden'} · `,
        h('span', { class: 'tt-link', onclick: () => { showAllEntries = !showAllEntries; render(); } }, showAllEntries ? 'hide' : 'show')));
    }
    doc.entries.forEach((e, ei) => {
      if (!showAllEntries && tracesOf(e).length === 0) return;
      main.append(h('div', { class: 'tt-entry' + (e.truncated ? ' truncated' : '') }, entryHead(e), blocksEl(e, ei)));
    });
    return main;
  }

  function sideEl(): HTMLElement | null {
    if (state.view === 'summary') return null;
    const traces = doc.entries.flatMap(tracesOf);
    if (traces.length === 0) return null;
    const side = h('div', { class: 'tt-side' });
    if (traces.length === 1 && isErrorTrace(traces[0]!)) {
      const t = traces[0]!;
      const root = t.exceptions[t.rootCauseIndex]!;
      const own = root.items.find((x) => x.kind === 'frame' && x.frame.framework === null)
        ?? t.exceptions.flatMap((x) => x.items).find((x) => x.kind === 'frame' && x.frame.framework === null);
      side.append(h('div', { class: 'tt-section' },
        h('div', { class: 'tt-section-title' }, 'ROOT CAUSE'),
        h('div', { class: 'tt-root-card' },
          h('div', { class: 'tt-ex-class' }, simpleOf(root.className)),
          h('div', { class: 'tt-ex-message' }, clip(summaryMessage(root), 240)),
          own?.kind === 'frame' && h('div', { class: 'tt-muted' }, 'first own frame'),
          own?.kind === 'frame' && frameLink(own.frame))));
    }
    side.append(h('div', { class: 'tt-section tt-frameworks' },
      h('div', { class: 'tt-section-title' }, 'DETECTED'),
      h('div', { class: 'tt-fw-row' }, h('span', { class: 'tt-dot', vars: { '--fw': 'var(--tt-link)' } }), h('span', { class: 'tt-fw-name' }, 'Your code'), h('span', { class: 'tt-fw-count' }, String(doc.ownFrameCount))),
      ...doc.frameworks.map((u) => h('div', { class: 'tt-fw-row' },
        h('span', { class: 'tt-dot', vars: { '--fw': u.framework.color } }), h('span', { class: 'tt-fw-name' }, u.framework.name), h('span', { class: 'tt-fw-count' }, String(u.count))))));
    return side;
  }

  function toolbarEl(): HTMLElement {
    const viewBtn = (v: View, label: string) =>
      h('button', { class: 'tt-view-btn' + (state.view === v ? ' active' : ''), data: { view: v }, onclick: () => set({ view: v }) }, label);
    const toggle = (key: 'collapse' | 'short', label: string, on: boolean) =>
      h('button', {
        class: 'tt-toggle' + (on ? ' active' : ''), data: { toggle: key },
        onclick: () => set(key === 'collapse' ? { collapse: !state.collapse } : { shortPackages: !state.shortPackages }),
      }, label);
    const traceCount = doc.entries.reduce((n, e) => n + tracesOf(e).length, 0);
    return h('div', { class: 'tt-toolbar' },
      h('div', { class: 'tt-segmented' }, viewBtn('trace', 'Trace'), viewBtn('reversed', 'Root cause first'), viewBtn('summary', 'Summary')),
      toggle('collapse', 'Collapse frameworks', state.collapse),
      toggle('short', 'Short packages', state.shortPackages),
      h('span', { class: 'tt-stats' }, traceCount > 1 ? plural(traceCount, 'trace') : ''),
      h('button', { class: 'tt-btn', data: { action: 'copy' }, onclick: () => host.copyText(state.view === 'summary' ? summarize(doc) : cleanText(doc)) },
        state.view === 'summary' ? 'Copy summary' : 'Copy cleaned trace'),
    );
  }

  function fixesEl(): HTMLElement | null {
    if (doc.fixes.length === 0) return null;
    return h('div', { class: 'tt-fixes' }, h('span', { class: 'tt-muted' }, 'Fixed: '),
      ...doc.fixes.map((f) => h('span', { class: 'tt-chip', title: `${f.count}×` }, f.label)));
  }

  function render() {
    const prevMain = root.querySelector('.tt-main');
    const scroll = prevMain?.scrollTop ?? 0;
    const app = h('div', { class: 'tt-app', data: { mode: state.view } },
      toolbarEl(), fixesEl(), h('div', { class: 'tt-body' }, mainEl(), sideEl()));
    root.replaceChildren(app);
    const main = root.querySelector('.tt-main');
    if (main) main.scrollTop = scroll;
  }

  return {
    show(text: string, options?: TidyOptions) {
      input = text;
      doc = tidy(text, options);
      expanded = new Set();
      showAllEntries = false;
      render();
      const main = root.querySelector('.tt-main');
      if (main) main.scrollTop = 0;
    },
    getState: () => ({ ...state }),
  };
}

/** The cleaned trace as plain text, as Java or the browser would print it. */
export function cleanText(doc: TidyDocument): string {
  const out: string[] = [];
  for (const e of doc.entries) {
    for (const b of e.blocks) {
      if (b.kind === 'text') { out.push(b.text); continue; }
      for (const ex of b.trace.exceptions) {
        const indent = '\t'.repeat(ex.depth);
        const label = ex.relation === 'caused' ? 'Caused by: ' : ex.relation === 'suppressed' ? 'Suppressed: ' : '';
        out.push(indent + label + (ex.className ? ex.className + (ex.message ? ': ' + ex.message : '') : ex.message));
        for (const it of ex.items) {
          const line = it.kind !== 'frame' ? it.text : it.frame.lang === 'js' ? it.frame.raw : 'at ' + it.frame.raw;
          out.push(indent + '\t' + line);
        }
      }
    }
  }
  return out.join('\n');
}
