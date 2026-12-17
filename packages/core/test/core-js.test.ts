import { describe, expect, it } from 'vitest';
import {
  tidy, summarize, dependencyChain, frameLabel, shortLocation,
  type Frame, type Trace, type TidyDocument,
} from '../src/index';
import * as fx from './fixtures-js';

const traces = (doc: TidyDocument): Trace[] =>
  doc.entries.flatMap((e) => e.blocks.flatMap((b) => (b.kind === 'trace' ? [b.trace] : [])));
const frames = (t: Trace, i = 0): Frame[] =>
  t.exceptions[i]!.items.flatMap((it) => (it.kind === 'frame' ? [it.frame] : []));
const fwIds = (fs: Frame[]) => fs.map((f) => f.framework?.id ?? 'own');

describe('React in Chrome (Create React App)', () => {
  const doc = tidy(fx.reactChrome);
  const ts = traces(doc);
  const t = ts[0]!;

  it('reads the error line behind Chrome\'s source link and "Uncaught"', () => {
    expect(ts).toHaveLength(1);
    expect(t.exceptions[0]).toMatchObject({ relation: 'root', className: 'TypeError', message: "Cannot read properties of undefined (reading 'map')" });
  });

  it('parses V8 frames', () => {
    const f = frames(t);
    expect(f).toHaveLength(10);
    expect(f[0]).toMatchObject({ lang: 'js', method: 'OrderList', file: 'OrderList.tsx', line: 14, column: 20, path: 'OrderList.tsx', framework: null });
    expect(f[4]).toMatchObject({ method: 'HTMLUnknownElement.callCallback', file: 'react-dom.development.js', line: 4164 });
    expect(frameLabel(f[4]!)).toBe('HTMLUnknownElement.callCallback');
  });

  it('marks React internals as framework code', () => {
    expect(fwIds(frames(t))).toEqual(['own', ...Array(9).fill('react')]);
  });

  it('attaches the component stack to the error', () => {
    expect(t.exceptions).toHaveLength(2);
    const c = t.exceptions[1]!;
    expect(c).toMatchObject({ relation: 'components', className: '', message: 'The above error occurred in the <OrderList> component:' });
    expect(frames(t, 1).map(frameLabel)).toEqual(['OrderList', 'div', 'OrderPage', 'RenderedRoute', 'Routes', 'Router', 'BrowserRouter', 'App']);
    expect(fwIds(frames(t, 1))).toEqual(['own', 'dom', 'own', 'react-router', 'react-router', 'react-router', 'react-router', 'own']);
    expect(t.rootCauseIndex).toBe(0);
  });

  it('keeps React\'s advice as text after the trace', () => {
    const last = doc.entries.at(-1)!.blocks.at(-1)!;
    expect(last).toMatchObject({ kind: 'text' });
    expect(last.kind === 'text' && last.text).toMatch(/^Consider adding an error boundary/);
  });

  it('summarizes with the component', () => {
    expect(summarize(doc).split('\n')).toEqual([
      "TypeError: Cannot read properties of undefined (reading 'map')",
      '  at OrderList (OrderList.tsx:14:20)',
      '  in <OrderList>',
    ]);
  });
});

describe('React with Vite', () => {
  const [t] = traces(tidy(fx.reactVite));

  it('reads the header and full URLs', () => {
    expect(t!.exceptions[0]).toMatchObject({ className: 'Error', message: 'Order 4711 has no customer' });
    const f = frames(t!)[0]!;
    expect(f).toMatchObject({ method: 'OrderSummary', path: 'src/orders/OrderSummary.tsx', file: 'OrderSummary.tsx', line: 9, column: 11 });
    expect(f.location).toBe('http://localhost:5173/src/orders/OrderSummary.tsx?t=1734000000000:9:11');
  });

  it('shortens locations: no origin, no cache-busting query', () => {
    const f = frames(t!);
    expect(shortLocation(f[0]!)).toBe('src/orders/OrderSummary.tsx:9:11');
    expect(shortLocation(f[1]!)).toBe('node_modules/.vite/deps/chunk-QJTFJ6OV.js:11548:26');
  });

  it('recognises React by function name inside an anonymous dependency chunk', () => {
    expect(fwIds(frames(t!))).toEqual(['own', ...Array(15).fill('react')]);
  });
});

describe('Error.cause', () => {
  const [t] = traces(tidy(fx.jsErrorCause));

  it('reads "Caused by:" with a JS error name and picks it as root cause', () => {
    expect(t!.exceptions.map((e) => [e.relation, e.className, e.message])).toEqual([
      ['root', 'Error', 'Could not load orders'],
      ['caused', 'TypeError', 'Failed to fetch'],
    ]);
    expect(t!.rootCauseIndex).toBe(1);
  });

  it('parses async, built-in and anonymous frames', () => {
    const [a, b, c] = frames(t!, 0);
    expect(a).toMatchObject({ method: 'loadOrders', framework: null });
    expect(b).toMatchObject({ method: 'async Promise.all', location: 'index 0', framework: { id: 'js' } });
    expect(b!.file).toBeUndefined();
    expect(c).toMatchObject({ method: 'async OrderPage', file: 'OrderPage.tsx', framework: null });
    const [, n, , anon] = frames(t!, 1);
    expect(n).toMatchObject({ method: 'new Promise', location: '<anonymous>', framework: { id: 'js' } });
    expect(anon).toMatchObject({ method: '', path: 'node_modules/.vite/deps/react-dom_client.js', framework: { id: 'react' } });
    expect(frameLabel(anon!)).toBe('<anonymous>');
  });
});

describe('Firefox error.stack in a JSON log line', () => {
  const doc = tidy(fx.firefoxJson);
  const [t] = traces(doc);

  it('uses the message as the error line', () => {
    expect(t!.exceptions[0]).toMatchObject({ className: 'TypeError', message: 'can\'t access property "map", orders is undefined' });
    expect(doc.entries[0]!.message).toBeUndefined();
  });

  it('parses Gecko frames', () => {
    const f = frames(t!);
    expect(f.map(frameLabel)).toEqual([
      'OrderList', 'renderWithHooks', 'mountIndeterminateComponent', 'beginWork', 'callCallback2',
      'loadOrders/<', 'async*OrderPage', '<anonymous>',
    ]);
    expect(f[0]).toMatchObject({ lang: 'js', path: 'src/orders/OrderList.tsx', line: 14, column: 20, framework: null });
    expect(fwIds(f)).toEqual(['own', 'react', 'react', 'react', 'react', 'own', 'own', 'own']);
  });
});

describe('Angular', () => {
  it('reads "ERROR Error: NG0100" behind the source link and marks Angular frames', () => {
    const [t] = traces(tidy(fx.angularChanged));
    expect(t!.exceptions[0]).toMatchObject({ className: 'Error' });
    expect(t!.exceptions[0]!.message).toMatch(/^NG0100: ExpressionChangedAfterItHasBeenCheckedError/);
    const f = frames(t!);
    expect(fwIds(f)).toEqual(['angular', 'angular', 'angular', 'own', 'angular', 'angular', 'angular', 'angular', 'angular', 'angular']);
    expect(f[3]).toMatchObject({ method: 'OrderListComponent_Template', file: 'order-list.component.html', line: 3 });
  });

  it('prettifies the HttpErrorResponse and marks Zone.js frames', () => {
    const [t] = traces(tidy(fx.angularHttp));
    const e = t!.exceptions[0]!;
    expect(e.className).toBe('Error');
    expect(e.json?.before).toBe('Uncaught (in promise): HttpErrorResponse:');
    expect(e.json?.pretty).toContain('"statusText": "Internal Server Error"');
    const f = frames(t!);
    expect(f[2]).toMatchObject({ method: '', path: 'zone.js', line: 1260, column: 17 });
    expect(new Set(fwIds(f))).toEqual(new Set(['zonejs', 'angular']));
  });

  it('reads the injector chain of a missing provider', () => {
    const [t] = traces(tidy(fx.angularInjector));
    const e = t!.exceptions[0]!;
    expect(e.className).toBe('NullInjectorError');
    expect(e.message).toContain('No provider for _HttpClient!');
    expect(dependencyChain(e.message)).toEqual({
      kind: 'angular',
      beans: [{ name: 'OrderService', source: 'Standalone[OrderPageComponent]' }],
      missingType: 'HttpClient',
      cycle: false,
    });
    const f = frames(t!);
    expect(f[5]).toMatchObject({ method: 'Object.OrderService_Factory [as factory]', file: 'order.service.ts', framework: null });
  });

  it('reads a circular dependency path', () => {
    const [t] = traces(tidy(fx.angularCycle));
    expect(t!.exceptions[0]!.className).toBe('RuntimeError');
    expect(dependencyChain(t!.exceptions[0]!.message)).toEqual({
      kind: 'angular',
      beans: [{ name: 'OrderPageComponent' }, { name: 'OrderService' }, { name: 'CartService' }, { name: 'OrderService' }],
      cycle: true,
    });
  });

  it('still reads Spring bean chains', () => {
    expect(dependencyChain("Error creating bean with name 'a': x")).toMatchObject({ kind: 'spring', beans: [{ name: 'a' }] });
    expect(dependencyChain('Failed to fetch')).toBeNull();
  });
});

describe('React 16/17 component stack on its own', () => {
  it('becomes a component stack with locations', () => {
    const [t] = traces(tidy(fx.reactLegacyComponents));
    expect(t!.exceptions).toHaveLength(1);
    expect(t!.exceptions[0]).toMatchObject({ relation: 'components', message: 'The above error occurred in the <OrderList> component:' });
    const f = frames(t!);
    expect(f.map(frameLabel)).toEqual(['OrderList', 'div', 'OrderPage', 'App']);
    expect(f[0]).toMatchObject({ file: 'OrderPage.js', line: 30, framework: null });
    expect(f[1]).toMatchObject({ location: 'created by OrderPage', framework: { id: 'dom' } });
    expect(f[3]).toMatchObject({ path: 'src/index.js', line: 7 });
  });

  it('is left out of the summary', () => {
    expect(summarize(tidy(fx.reactLegacyComponents))).toBe('');
  });
});

describe('no false positives', () => {
  it('does not read prose, e-mail addresses or a lone "Error:" line as a trace', () => {
    expect(traces(tidy(fx.jsNoTrace))).toHaveLength(0);
  });
});

describe('Java is unaffected', () => {
  it('a Java frame is never read as JS', () => {
    const [t] = traces(tidy('java.lang.IllegalStateException: x\n\tat com.acme.Foo.bar(Foo.java:12)\n\tat com.acme.Foo.baz(Foo.java)'));
    expect(frames(t!).map((f) => f.lang)).toEqual([undefined, undefined]);
    expect(shortLocation(frames(t!)[0]!)).toBe('Foo.java:12');
  });
});
