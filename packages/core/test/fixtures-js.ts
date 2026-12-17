// Frontend test inputs: JavaScript stack traces as React, Angular and the browsers print them.

const lines = (...l: string[]) => l.join('\n');

const VITE_DEPS = 'http://localhost:5173/node_modules/.vite/deps/chunk-QJTFJ6OV.js?v=0f3b1c2d';

/**
 * Chrome console copy of a React 18 render error in a Create React App dev build: the source link
 * Chrome puts in front of each message, source-mapped file names, then React's component stack.
 */
export const reactChrome = lines(
  "react-dom.development.js:4312 Uncaught TypeError: Cannot read properties of undefined (reading 'map')",
  '    at OrderList (OrderList.tsx:14:20)',
  '    at renderWithHooks (react-dom.development.js:16305:18)',
  '    at mountIndeterminateComponent (react-dom.development.js:20074:13)',
  '    at beginWork (react-dom.development.js:21587:16)',
  '    at HTMLUnknownElement.callCallback (react-dom.development.js:4164:14)',
  '    at Object.invokeGuardedCallbackDev (react-dom.development.js:4213:16)',
  '    at invokeGuardedCallback (react-dom.development.js:4277:31)',
  '    at beginWork$1 (react-dom.development.js:27451:7)',
  '    at performUnitOfWork (react-dom.development.js:26557:12)',
  '    at workLoopSync (react-dom.development.js:26466:5)',
  'react-dom.development.js:18687 The above error occurred in the <OrderList> component:',
  '',
  '    at OrderList (http://localhost:3000/static/js/bundle.js:112:5)',
  '    at div',
  '    at OrderPage (http://localhost:3000/static/js/bundle.js:180:3)',
  '    at RenderedRoute (http://localhost:3000/static/js/bundle.js:40012:5)',
  '    at Routes (http://localhost:3000/static/js/bundle.js:40711:5)',
  '    at Router (http://localhost:3000/static/js/bundle.js:40645:15)',
  '    at BrowserRouter (http://localhost:3000/static/js/bundle.js:38612:5)',
  '    at App',
  '',
  'Consider adding an error boundary to your tree to customize error handling behavior.',
  'Visit https://reactjs.org/link/error-boundaries to learn more about error boundaries.',
);

/** React 18 with Vite: full URLs, cache-busting queries, React bundled into a shared dependency chunk. */
export const reactVite = lines(
  'Uncaught Error: Order 4711 has no customer',
  '    at OrderSummary (http://localhost:5173/src/orders/OrderSummary.tsx?t=1734000000000:9:11)',
  `    at renderWithHooks (${VITE_DEPS}:11548:26)`,
  `    at mountIndeterminateComponent (${VITE_DEPS}:14926:21)`,
  `    at beginWork (${VITE_DEPS}:15914:22)`,
  `    at HTMLUnknownElement.callCallback2 (${VITE_DEPS}:3674:22)`,
  `    at Object.invokeGuardedCallbackDev (${VITE_DEPS}:3699:24)`,
  `    at invokeGuardedCallback (${VITE_DEPS}:3733:39)`,
  `    at beginWork$1 (${VITE_DEPS}:19765:15)`,
  `    at performUnitOfWork (${VITE_DEPS}:19198:20)`,
  `    at workLoopSync (${VITE_DEPS}:19137:13)`,
  `    at renderRootSync (${VITE_DEPS}:19116:15)`,
  `    at recoverFromConcurrentError (${VITE_DEPS}:18736:28)`,
  `    at performConcurrentWorkOnRoot (${VITE_DEPS}:18684:30)`,
  `    at workLoop (${VITE_DEPS}:197:42)`,
  `    at flushWork (${VITE_DEPS}:176:22)`,
  `    at MessagePort.performWorkUntilDeadline (${VITE_DEPS}:384:29)`,
);

/** Error.cause as Chrome prints it, with async frames and built-in frames. */
export const jsErrorCause = lines(
  'Error: Could not load orders',
  '    at loadOrders (http://localhost:5173/src/api/orders.ts:21:11)',
  '    at async Promise.all (index 0)',
  '    at async OrderPage (http://localhost:5173/src/orders/OrderPage.tsx:12:5)',
  'Caused by: TypeError: Failed to fetch',
  '    at fetchJson (http://localhost:5173/src/api/http.ts:5:9)',
  '    at new Promise (<anonymous>)',
  '    at loadOrders (http://localhost:5173/src/api/orders.ts:18:5)',
  '    at http://localhost:5173/node_modules/.vite/deps/react-dom_client.js?v=0f3b1c2d:16021:9',
);

/**
 * Firefox's error.stack inside a JSON log line (e.g. from a frontend error reporter): Firefox
 * puts no header in error.stack, so the error line is only in the message field.
 */
export const firefoxJson = JSON.stringify({
  '@timestamp': '2026-12-16T09:41:07.312Z',
  level: 'error',
  message: 'TypeError: can\'t access property "map", orders is undefined',
  stack: [
    'OrderList@http://localhost:5173/src/orders/OrderList.tsx?t=1734000000000:14:20',
    `renderWithHooks@${VITE_DEPS}:11548:26`,
    `mountIndeterminateComponent@${VITE_DEPS}:14926:21`,
    `beginWork@${VITE_DEPS}:15914:22`,
    `callCallback2@${VITE_DEPS}:3674:22`,
    'loadOrders/<@http://localhost:5173/src/api/orders.ts:21:11',
    'async*OrderPage@http://localhost:5173/src/orders/OrderPage.tsx:12:5',
    '@http://localhost:5173/src/main.tsx:8:1',
  ].join('\n'),
});

/** Angular 17 ExpressionChangedAfterItHasBeenCheckedError with source maps, logged by Angular's ErrorHandler. */
export const angularChanged = lines(
  "core.mjs:6531 ERROR Error: NG0100: ExpressionChangedAfterItHasBeenCheckedError: Expression has changed after it was checked. Previous value: 'false'. Current value: 'true'. Expression location: _OrderListComponent component. Find more at https://angular.dev/errors/NG0100",
  '    at throwErrorIfNoChangesMode (core.mjs:11912:11)',
  '    at bindingUpdated (core.mjs:17587:17)',
  '    at ɵɵproperty (core.mjs:20396:9)',
  '    at OrderListComponent_Template (order-list.component.html:3:5)',
  '    at executeTemplate (core.mjs:11268:9)',
  '    at refreshView (core.mjs:12791:13)',
  '    at detectChangesInView (core.mjs:13015:9)',
  '    at detectChangesInViewIfAttached (core.mjs:12978:5)',
  '    at detectChangesInComponent (core.mjs:12967:5)',
  '    at detectChangesInChildComponents (core.mjs:13028:9)',
);

/** Angular HttpClient failure rejected through Zone.js: the error body is JSON in the message. */
export const angularHttp = lines(
  'ERROR Error: Uncaught (in promise): HttpErrorResponse: {"headers":{"normalizedNames":{},"lazyUpdate":null},"status":500,"statusText":"Internal Server Error","url":"http://localhost:4200/api/orders","ok":false,"name":"HttpErrorResponse","message":"Http failure response for http://localhost:4200/api/orders: 500 Internal Server Error","error":{"status":500,"error":"Internal Server Error","path":"/api/orders"}}',
  '    at resolvePromise (zone.js:1193:31)',
  '    at resolvePromise (zone.js:1147:17)',
  '    at zone.js:1260:17',
  '    at _ZoneDelegate.invokeTask (zone.js:402:31)',
  '    at core.mjs:14556:55',
  '    at AsyncStackTaggingZoneSpec.onInvokeTask (core.mjs:14556:36)',
  '    at _ZoneDelegate.invokeTask (zone.js:401:60)',
  '    at Object.onInvokeTask (core.mjs:14869:33)',
  '    at _ZoneDelegate.invokeTask (zone.js:401:60)',
  '    at Zone.runTask (zone.js:173:47)',
  '    at drainMicroTaskQueue (zone.js:581:35)',
);

/** Angular's missing-provider error with the injector path, esbuild's underscore-prefixed class names. */
export const angularInjector = lines(
  'ERROR NullInjectorError: R3InjectorError(Standalone[_OrderPageComponent])[_OrderService -> _HttpClient -> _HttpClient]: ',
  '  NullInjectorError: No provider for _HttpClient!',
  '    at NullInjector.get (core.mjs:1654:27)',
  '    at R3Injector.get (core.mjs:3093:33)',
  '    at R3Injector.get (core.mjs:3093:33)',
  '    at injectInjectorOnly (core.mjs:1100:40)',
  '    at Module.ɵɵinject (core.mjs:1106:42)',
  '    at Object.OrderService_Factory [as factory] (order.service.ts:9:27)',
  '    at core.mjs:3219:47',
  '    at runInInjectorProfilerContext (core.mjs:866:9)',
  '    at R3Injector.hydrate (core.mjs:3218:21)',
  '    at R3Injector.get (core.mjs:3082:33)',
);

/** Angular's circular dependency report. */
export const angularCycle = lines(
  'ERROR RuntimeError: NG0200: Circular dependency in DI detected for _OrderService. Dependency path: _OrderPageComponent > _OrderService > _CartService > _OrderService. Find more at https://angular.dev/errors/NG0200',
  '    at throwCyclicDependencyError (core.mjs:910:11)',
  '    at R3Injector.hydrate (core.mjs:3212:13)',
);

/** React 16/17 component stack ("in X (at File.js:n)"), on its own. */
export const reactLegacyComponents = lines(
  'The above error occurred in the <OrderList> component:',
  '    in OrderList (at OrderPage.js:30)',
  '    in div (created by OrderPage)',
  '    in OrderPage (at App.js:12)',
  '    in App (at src/index.js:7)',
);

/** Prose that must not be read as frames. */
export const jsNoTrace = lines(
  'Meet me at Noon',
  '    at least once a day',
  'Contact max@example.com or ops@acme.io:443 for access',
  'Error: something went wrong',
  '    in the morning',
);

export const allJs = {
  reactChrome, reactVite, jsErrorCause, firefoxJson, angularChanged, angularHttp, angularInjector, angularCycle,
  reactLegacyComponents, jsNoTrace,
};
