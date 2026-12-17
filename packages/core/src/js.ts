import { LIBRARY } from './frameworks';
import type { Frame, Framework } from './types';

// JavaScript stack frames as V8 (Chrome, Edge, Node), Gecko (Firefox) and JavaScriptCore (Safari)
// print them, plus React's component stacks.

const REACT = '#61dafb';
const ANGULAR = '#dd0031';
const RXJS = '#d81b60';
const VUE = '#42b883';
const BUILD = '#d7ba7d';
const RUNTIME = '#a99cf0';
const OTHER = '#8a8a8a';

const fw = (id: string, name: string, color: string): Framework => ({ id, name, color });
const F = {
  react: fw('react', 'React', REACT),
  reactRouter: fw('react-router', 'React Router', REACT),
  next: fw('nextjs', 'Next.js', REACT),
  redux: fw('redux', 'Redux', REACT),
  tanstack: fw('tanstack', 'TanStack', REACT),
  angular: fw('angular', 'Angular', ANGULAR),
  ngrx: fw('ngrx', 'NgRx', ANGULAR),
  zone: fw('zonejs', 'Zone.js', ANGULAR),
  rxjs: fw('rxjs', 'RxJS', RXJS),
  vue: fw('vue', 'Vue', VUE),
  build: fw('bundler', 'Bundler runtime', BUILD),
  polyfills: fw('polyfills', 'Polyfills', OTHER),
  builtin: fw('js', 'JS built-ins', RUNTIME),
  node: fw('node', 'Node.js', RUNTIME),
  dom: fw('dom', 'DOM elements', RUNTIME),
};

/** npm packages; a name ending in "/" matches the whole scope. */
const PACKAGES: [string[], Framework][] = [
  [['react', 'react-dom', 'react-is', 'react-reconciler', 'react-refresh', 'scheduler'], F.react],
  [['react-router', 'react-router-dom', '@remix-run/'], F.reactRouter],
  [['next'], F.next],
  [['redux', 'react-redux', 'redux-thunk', '@reduxjs/'], F.redux],
  [['@tanstack/'], F.tanstack],
  [['@angular/'], F.angular], [['@ngrx/'], F.ngrx], [['zone.js'], F.zone], [['rxjs'], F.rxjs],
  [['vue', '@vue/'], F.vue],
  [['webpack', 'webpack-dev-server', 'vite', '@vite/'], F.build],
  [['core-js', 'regenerator-runtime', 'tslib', '@babel/'], F.polyfills],
];

/** Bundled framework files that appear without a node_modules path, e.g. after source mapping. */
const FILES: [RegExp, Framework][] = [
  [/^react(?:-dom(?:-client)?|-jsx(?:-dev)?-runtime)?\.(?:development|production|profiling)(?:\.min)?\.js$/, F.react],
  [/^scheduler\.(?:development|production)(?:\.min)?\.js$/, F.react],
  [/^(?:core|common|http|router|forms|animations|platform-browser(?:-dynamic)?)\.mjs$/, F.angular],
  [/^zone(?:-evergreen|\.umd)?(?:\.min)?\.js$/, F.zone],
  [/^polyfills(?:[.-][\w]+)?\.js$/, F.zone],
];

/** Paths of bundler runtimes and framework chunks. */
const PATHS: [RegExp, Framework][] = [
  [/(?:^|\/)_next\/static\/chunks\/framework-/, F.react],
  [/(?:^|\/)_next\//, F.next],
  [/(?:^|\/)(?:@vite\/client|@react-refresh)$|^webpack\/(?:bootstrap|runtime)/, F.build],
];

// Function names of framework internals, for bundles that mix them with application code.
const REACT_NAMES = new Set([
  'renderWithHooks', 'renderWithHooksAgain', 'mountIndeterminateComponent', 'updateFunctionComponent', 'updateClassComponent',
  'updateForwardRef', 'updateMemoComponent', 'updateSimpleMemoComponent', 'updateHostRoot', 'updateHostComponent',
  'mountClassInstance', 'finishClassComponent', 'mountLazyComponent', 'reconcileChildren', 'reconcileChildFibers',
  'beginWork', 'beginWork$1', 'completeWork', 'completeUnitOfWork', 'performUnitOfWork', 'workLoopSync', 'workLoopConcurrent',
  'renderRootSync', 'renderRootConcurrent', 'performSyncWorkOnRoot', 'performConcurrentWorkOnRoot', 'performWorkOnRoot',
  'recoverFromConcurrentError', 'commitRoot', 'commitRootImpl', 'commitRootWhenReady', 'commitHookEffectListMount',
  'commitHookEffectListUnmount', 'commitPassiveMountOnFiber', 'commitPassiveMountEffects', 'commitLayoutEffects',
  'commitLayoutEffectOnFiber', 'commitMutationEffects', 'flushSyncCallbacks', 'flushSyncCallbacksOnlyInLegacyMode',
  'flushPassiveEffects', 'flushPassiveEffectsImpl', 'flushSync', 'flushWork', 'flushActQueue', 'workLoop',
  'performWorkUntilDeadline', 'invokeGuardedCallback', 'invokeGuardedCallbackDev', 'invokeGuardedCallbackImpl',
  'invokeGuardedCallbackAndCatchFirstError', 'executeDispatch', 'processDispatchQueue', 'processDispatchQueueItemsInOrder',
  'dispatchEvent', 'dispatchDiscreteEvent', 'dispatchContinuousEvent', 'dispatchEventForPluginEventSystem', 'batchedUpdates',
  'batchedUpdates$1', 'runWithFiberInDEV', 'react-stack-bottom-frame', 'jsxDEV', 'legacyRenderSubtreeIntoContainer',
  'Suspense', 'StrictMode', 'Profiler', 'Fragment',
]);
const REACT_NAME_RE = /^(?:HTMLUnknownElement\.)?callCallback\d*$/;
const REACT_ROUTER_NAMES = new Set([
  'RenderedRoute', 'Routes', 'Router', 'BrowserRouter', 'HashRouter', 'MemoryRouter', 'RouterProvider', 'DataRoutes',
  'Outlet', 'Navigate', 'Route',
]);
const ANGULAR_NAMES = new Set([
  'executeTemplate', 'refreshView', 'renderView', 'detectChangesInView', 'detectChangesInViewIfAttached',
  'detectChangesInViewWhileDirty', 'detectChangesInComponent', 'detectChangesInChildComponents',
  'detectChangesInEmbeddedViews', 'detectChangesInternal', 'renderChildComponents', 'renderComponent',
  'createRootComponentView', 'callHook', 'callHookInternal', 'callHooks', 'executeCheckHooks', 'executeInitAndCheckHooks',
  'preOrderHooksInternal', 'executeViewQueryFn', 'throwErrorIfNoChangesMode', 'bindingUpdated', 'instantiateAllDirectives',
  'createDirectivesInstances', 'getNodeInjectable', 'injectInjectorOnly', 'lookupTokenUsingModuleInjector',
  'getOrCreateInjectable', 'searchTokensOnInjector', 'runInInjectorProfilerContext', 'throwCyclicDependencyError',
  'executeListenerWithErrorHandling', 'wrapListenerIn_markDirtyAndPreventDefault',
]);
const ANGULAR_NAME_RE = /^(?:(?:Object|Module)\.)?ɵ|^(?:R3Injector|NullInjector|NodeInjector|ChainedInjector|EnvironmentInjector|ApplicationRef|NgZone|ComponentFactory|ComponentRef|ViewRef|RootViewRef|ChangeDetectionSchedulerImpl|RouterOutlet|HttpXhrBackend|HttpInterceptorHandler|HttpInterceptingHandler|DomRendererFactory2|DefaultDomRenderer2|DomEventsPlugin|AsyncStackTaggingZoneSpec)\.|^Object\.onInvoke(?:Task)?$/;
const ZONE_NAME_RE = /^(?:_?ZoneDelegate|Zone|ZoneImpl|ZoneTask|ZoneAwarePromise)\.|^drainMicroTaskQueue$/;
const RXJS_NAME_RE = /^(?:Subscriber|SafeSubscriber|ConsumerObserver|OperatorSubscriber|Observable|Subject|BehaviorSubject|ReplaySubject|AsyncAction|AsyncScheduler|InnerSubscriber|SimpleOuterSubscriber)\./;

/** Locations that are not files: V8 and Safari built-ins. */
const BUILTIN_LOCATION_RE = /^(?:<anonymous>|native|\[native code\]|index \d+)$/;
const OWN_SOURCE_RE = /(?:^|\/)src\/|\.(?:tsx?|jsx|vue|svelte|html)$/;

/** A V8 location: URL or path with line and column, or a built-in. */
const V8_LOCATION_RE = /^(?:\S+:\d+(?::\d+)?|<anonymous>|native|index \d+|eval at .*)$/;
/** A V8 function name: "fn", "Type.fn", "async fn", "new Type", "Type.fn [as alias]". */
const V8_NAME_RE = /^(?:(?:async|new)\s+)*[^\s()]+(?:\s+\[as [^\]\s]+\])?$/;
const BARE_NAME_RE = /^[\w$]+$/;
const GECKO_RE = /^\s*([^@\s]*|(?:global|module|eval) code|[\w ]+\*[^@\s]*)@((?:[a-z][\w+.-]*:\/\/\S*|\/\S*|[\w.@/-]+\.(?:m?[jt]sx?|vue|svelte|html)(?:\?\S*)?):\d+:\d+|\[native code\])\s*$/i;
/** React 16/17 component stack line: "in OrderList (at OrderPage.js:30)" / "in div (created by OrderPage)". */
const COMPONENT_RE = /^\s+in\s+([\w$.]+)(?:\s+\(((?:at|created by)\s[^)]*)\))?\s*$/;

/** Cheap pre-check before parsing a line as a JS frame. */
export const maybeJsFrame = (line: string) => line.includes('@') || /^\s+in\s/.test(line);

/** Parses one V8 frame (the text after "at "). */
export function parseV8Frame(raw: string, line: string): Frame | null {
  let text = raw.replace(/\s+\{$/, '');
  let name = '';
  let location = '';
  let truncated = false;
  if (text.endsWith(')')) {
    // The location runs from the parenthesis matching the last one (eval locations nest).
    let depth = 0;
    let open = -1;
    for (let i = text.length - 1; i >= 0; i--) {
      const c = text[i];
      if (c === ')') depth++;
      else if (c === '(' && --depth === 0) { open = i; break; }
    }
    if (open <= 0 || text[open - 1] !== ' ') return null;
    name = text.slice(0, open - 1).trim();
    location = text.slice(open + 1, -1);
  } else if (text.includes(' (')) {
    const open = text.indexOf(' (');
    name = text.slice(0, open).trim();
    location = text.slice(open + 2);
    truncated = true;
  } else if (V8_LOCATION_RE.test(text)) {
    location = text;
  } else if (BARE_NAME_RE.test(text)) {
    name = text; // a component in a React component stack
  } else {
    return null;
  }
  if (name && !V8_NAME_RE.test(name)) return null;
  if (!truncated && location && !V8_LOCATION_RE.test(location)) return null;
  text = line.trim();
  return jsFrame(text, name, location, truncated);
}

/** Parses a Gecko/JavaScriptCore frame ("fn@url:line:col") or a React 16/17 component line. */
export function parseOtherJsFrame(line: string): Frame | null {
  const g = GECKO_RE.exec(line);
  if (g) return jsFrame(line.trim(), g[1]!.replace(/^(?:global|module|eval) code$/, ''), g[2]!, false);
  const c = COMPONENT_RE.exec(line);
  if (c) return jsFrame(line.trim(), c[1]!, c[2]?.replace(/^at\s+/, '') ?? '', false);
  return null;
}

function jsFrame(raw: string, name: string, location: string, truncated: boolean): Frame {
  const frame: Frame = {
    raw, lang: 'js', className: '', packageName: '', simpleName: '', method: name, location, framework: null,
  };
  const m = /^(.*?):(\d+)(?::(\d+))?$/.exec(location);
  if (m && !location.startsWith('eval at ')) {
    const path = cleanPath(m[1]!);
    frame.path = path;
    frame.file = path.slice(path.lastIndexOf('/') + 1);
    frame.line = Number(m[2]);
    if (m[3]) frame.column = Number(m[3]);
  }
  if (truncated) frame.truncated = true;
  return frame;
}

/** "http://localhost:5173/src/A.tsx?t=1" → "src/A.tsx"; also webpack-internal:/// and file:// URLs. */
export function cleanPath(url: string): string {
  return url
    .replace(/[?#].*$/, '')
    .replace(/^webpack(?:-internal)?:\/\/\/?(?:\[name\]\/)?/, '')
    .replace(/^[a-z][\w+.-]*:\/\/[^/]*\/?/i, '')
    .replace(/^\.\//, '')
    .replace(/^\/+(?=[^/])/, '');
}

/** The npm package a path belongs to, '' for an anonymous dependency chunk, null outside node_modules. */
function npmPackage(path: string): string | null {
  const i = path.lastIndexOf('node_modules/');
  if (i === -1) return null;
  const rest = path.slice(i + 'node_modules/'.length);
  if (rest.startsWith('.vite/deps/')) {
    const f = rest.slice('.vite/deps/'.length).replace(/\.[mc]?js$/, '');
    if (/^chunk-/.test(f)) return '';
    const segs = f.split('_');
    return segs[0]!.startsWith('@') ? `${segs[0]}/${segs[1] ?? ''}` : segs[0]!;
  }
  const segs = rest.split('/');
  return segs[0]!.startsWith('@') ? `${segs[0]}/${segs[1] ?? ''}` : segs[0]!;
}

function byName(name: string): Framework | null {
  const n = name.replace(/^(?:async|new)\s+|^[\w ]*\*/g, '').replace(/\s+\[as [^\]]+\]$/, '').replace(/\/<$/, '');
  const fn = n.slice(n.lastIndexOf('.') + 1);
  if (REACT_NAMES.has(n) || REACT_NAMES.has(fn) || REACT_NAME_RE.test(n)) return F.react;
  if (ANGULAR_NAMES.has(n) || ANGULAR_NAME_RE.test(n)) return F.angular;
  if (ZONE_NAME_RE.test(n)) return F.zone;
  if (RXJS_NAME_RE.test(n)) return F.rxjs;
  return null;
}

const npmCache = new Map<string, Framework>();

/** The framework a JS frame belongs to, or null for your own code. */
export function detectJsFramework(f: Frame): Framework | null {
  const path = f.path;
  if (path === undefined) {
    if (BUILTIN_LOCATION_RE.test(f.location)) return F.builtin;
    if (!f.location && BARE_NAME_RE.test(f.method)) {
      // A component-stack entry without a location.
      if (/^[a-z]/.test(f.method)) return F.dom;
      if (REACT_ROUTER_NAMES.has(f.method)) return F.reactRouter;
      return REACT_NAMES.has(f.method) ? F.react : null;
    }
    if (f.location.startsWith('created by')) return /^[a-z]/.test(f.method) ? F.dom : null;
    return byName(f.method);
  }
  if (/^(?:node:|internal\/)/.test(path)) return F.node;
  const pkg = npmPackage(path);
  if (pkg) {
    const known = PACKAGES.find(([names]) => names.some((p) => pkg === p || (p.endsWith('/') && pkg.startsWith(p))));
    if (known) return known[1];
    let lib = npmCache.get(pkg);
    if (!lib) npmCache.set(pkg, (lib = { id: 'npm:' + pkg, name: pkg, color: OTHER }));
    return lib;
  }
  const file = f.file ?? '';
  for (const [re, framework] of FILES) if (re.test(file)) return framework;
  for (const [re, framework] of PATHS) if (re.test(path)) return framework;
  if (pkg === '') return byName(f.method) ?? LIBRARY;
  if (OWN_SOURCE_RE.test(path)) return null;
  if (REACT_ROUTER_NAMES.has(f.method)) return F.reactRouter;
  return byName(f.method);
}

/** The location without origin and query string, e.g. "src/orders/OrderList.tsx:14:20". */
export function shortJsLocation(f: Frame): string {
  if (f.path === undefined) return f.location;
  return `${f.path}:${f.line}${f.column !== undefined ? ':' + f.column : ''}`;
}
