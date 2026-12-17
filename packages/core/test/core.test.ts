import { describe, expect, it } from 'vitest';
import {
  tidy, shortenPackage, groupFrames, detectFramework, summarize, springBeanChain, findEmbeddedJson,
  type Frame, type Trace, type TidyDocument,
} from '../src/index';
import * as fx from './fixtures';

const traces = (doc: TidyDocument): Trace[] =>
  doc.entries.flatMap((e) => e.blocks.flatMap((b) => (b.kind === 'trace' ? [b.trace] : [])));
const frames = (t: Trace, i = 0): Frame[] =>
  t.exceptions[i]!.items.flatMap((it) => (it.kind === 'frame' ? [it.frame] : []));
const fixIds = (doc: TidyDocument) => doc.fixes.map((f) => f.id);

describe('plain Spring Boot trace', () => {
  const doc = tidy(fx.springBoot);
  const [t] = traces(doc);

  it('finds one trace with three exceptions in order', () => {
    expect(traces(doc)).toHaveLength(1);
    expect(t!.exceptions.map((e) => [e.relation, e.className])).toEqual([
      ['root', 'jakarta.servlet.ServletException'],
      ['caused', 'com.acme.orders.OrderProcessingException'],
      ['caused', 'org.springframework.web.client.HttpClientErrorException$UnprocessableEntity'],
    ]);
    expect(t!.rootCauseIndex).toBe(2);
  });

  it('parses messages', () => {
    expect(t!.exceptions[1]!.message).toBe('Failed to submit order 4711');
    expect(t!.exceptions[0]!.message).toMatch(/^Request processing failed: com\.acme/);
  });

  it('parses frames, modules and locations', () => {
    const f = frames(t!, 0);
    expect(f).toHaveLength(14);
    expect(f[0]).toMatchObject({
      className: 'org.springframework.web.servlet.FrameworkServlet', packageName: 'org.springframework.web.servlet',
      simpleName: 'FrameworkServlet', method: 'processRequest', file: 'FrameworkServlet.java', line: 1022,
    });
    expect(f[13]).toMatchObject({ module: 'java.base', className: 'java.lang.Thread', method: 'run', line: 1583 });
    const proxy = frames(t!, 1).find((x) => x.className.includes('$$'))!;
    expect(proxy).toMatchObject({ location: '<generated>', file: undefined, line: undefined });
  });

  it('keeps "... n more" lines', () => {
    const last = t!.exceptions[1]!.items.at(-1)!;
    expect(last).toEqual({ kind: 'more', count: 14, text: '... 14 more' });
  });

  it('marks own code and frameworks', () => {
    const f = frames(t!, 1);
    expect(f.filter((x) => x.framework === null).map((x) => `${x.simpleName}.${x.method}`)).toEqual([
      'OrderService.submit', 'OrderController.create',
    ]);
    expect(f.find((x) => x.className.includes('$$'))!.framework?.id).toBe('proxy');
    expect(f.find((x) => x.className.startsWith('org.springframework.aop'))!.framework?.id).toBe('spring-aop');
    expect(f.find((x) => x.className.startsWith('jdk.internal'))!.framework?.id).toBe('jdk');
  });

  it('prettifies the JSON body in the root cause message', () => {
    const root = t!.exceptions[2]!;
    expect(root.json).toBeDefined();
    expect(root.json!.before).toBe('422 Unprocessable Entity:');
    expect(root.json!.truncated).toBe(false);
    expect(root.json!.pretty).toContain('"field": "customer.vatId"');
    expect(root.json!.pretty.split('\n').length).toBeGreaterThan(5);
  });

  it('reports a summary of detected frameworks', () => {
    const names = doc.frameworks.map((f) => f.framework.id);
    expect(names).toEqual(expect.arrayContaining(['spring-web', 'spring-aop', 'tomcat', 'jdk', 'proxy']));
    expect(doc.ownFrameCount).toBe(4);
  });

  it('needs no fixes', () => {
    expect(doc.fixes).toEqual([]);
  });
});

describe('the same trace in other shapes gives the same result', () => {
  const reference = JSON.stringify(traces(tidy(fx.springBoot)));

  it('escaped into one line (\\n, \\t, \\")', () => {
    const doc = tidy(fx.springBootEscaped);
    expect(JSON.stringify(traces(doc))).toBe(reference);
    expect(fixIds(doc)).toContain('unescaped');
  });

  it('CRLF line endings and ANSI colours', () => {
    const doc = tidy(fx.springBootCrlfAnsi);
    expect(JSON.stringify(traces(doc))).toBe(reference);
    expect(fixIds(doc)).toContain('ansi');
  });

  it('inside a Logstash JSON event', () => {
    const doc = tidy(fx.logstashEvent);
    expect(JSON.stringify(traces(doc))).toBe(reference);
    expect(fixIds(doc)).toContain('json-extracted');
    const [e] = doc.entries;
    expect(e).toMatchObject({ time: '2026-12-16T09:41:07.312+01:00', level: 'ERROR', message: 'Servlet.service() for servlet [dispatcherServlet] threw exception' });
    expect(e!.meta.thread).toBe('http-nio-8080-exec-7');
  });
});

describe('Grafana JSON lines, newest first, damaged', () => {
  const doc = tidy(fx.grafanaJsonLines);

  it('restores chronological order', () => {
    expect(fixIds(doc)).toContain('reordered');
    expect(doc.entries.map((e) => e.time)).toEqual([
      '2026-12-16 09:39:10.004', '2026-12-16 09:40:31.877', '2026-12-16 09:40:52.101',
      '2026-12-16 09:41:07.298', '2026-12-16 09:41:07.312',
    ]);
    expect(doc.entries.map((e) => e.lines)).toEqual([[5], [4], [3], [2], [1]]);
  });

  it('finds four traces and one plain message', () => {
    expect(traces(doc).map((t) => t.exceptions[0]!.className)).toEqual([
      'java.net.SocketTimeoutException',
      'org.springframework.orm.ObjectOptimisticLockingFailureException',
      'java.lang.NullPointerException',
      'org.springframework.web.client.HttpClientErrorException$UnprocessableEntity',
    ]);
    expect(doc.entries[3]).toMatchObject({ level: 'WARN', message: 'Retry 2/2 for POST /invoices', blocks: [] });
  });

  it('unescapes a double-escaped line', () => {
    const e = doc.entries[0]!;
    expect(e.repairs).toContain('double-escaped');
    expect(frames(traces({ ...doc, entries: [e] })[0]!)).toHaveLength(2);
  });

  it('reads a line that starts inside the object', () => {
    const e = doc.entries[1]!;
    expect(e.repairs).toContain('json-mid-object');
    expect(e.level).toBe('ERROR');
    expect(e.meta.pod).toBe('orders-2b1d');
  });

  it('repairs a missing closing brace without marking it cut off', () => {
    const e = doc.entries[2]!;
    expect(e.repairs).toContain('json-repaired');
    expect(e.truncated).toBe(false);
    const t = traces({ ...doc, entries: [e] })[0]!;
    expect(t.exceptions[0]!.message).toBe('Cannot invoke "com.acme.orders.Customer.getVatId()" because "order.customer" is null');
    expect(frames(t)).toHaveLength(2);
  });

  it('keeps a cut-off trace up to the cut and marks it', () => {
    const e = doc.entries[4]!;
    expect(e.truncated).toBe(true);
    expect(e.repairs).toContain('json-truncated');
    const t = traces({ ...doc, entries: [e] })[0]!;
    expect(t.truncated).toBe(true);
    const f = frames(t);
    expect(f).toHaveLength(2);
    expect(f[0]!.method).toBe('create');
    expect(f[1]).toMatchObject({ className: 'org.springframework.web.client.RestTemplate', method: 'handleRe', truncated: true });
  });

  it('keeps metadata', () => {
    expect(doc.entries[4]!.meta.pod).toBe('orders-7f9c');
    expect(doc.entries[4]!.level).toBe('ERROR');
  });
});

describe('Grafana plain-text lines, one per trace line, newest first', () => {
  const doc = tidy(fx.grafanaPlainLines);

  it('rebuilds one trace in the right order', () => {
    expect(fixIds(doc)).toContain('reordered');
    const ts = traces(doc);
    expect(ts).toHaveLength(1);
    expect(ts[0]!.exceptions.map((e) => e.className)).toEqual([
      'org.springframework.orm.ObjectOptimisticLockingFailureException',
      'org.hibernate.StaleObjectStateException',
    ]);
    expect(frames(ts[0]!, 0).map((f) => f.method)).toEqual(['convertJpaAccessExceptionIfPossible', 'reserve']);
    expect(frames(ts[0]!, 1).map((f) => f.method)).toEqual(['reserve', 'book']);
    expect(ts[0]!.exceptions[1]!.items.at(-1)).toMatchObject({ kind: 'more', count: 12 });
  });

  it('keeps the plain log line as text before the trace', () => {
    const blocks = doc.entries.flatMap((e) => e.blocks);
    expect(blocks[0]).toEqual({ kind: 'text', text: 'INFO  Reserving stock for order 4712' });
  });
});

describe('kubectl --timestamps output with Spring Boot console format', () => {
  const doc = tidy(fx.kubectlPrefixed);

  it('strips prefixes and ANSI, rejoins the wrapped frame', () => {
    expect(fixIds(doc)).toEqual(expect.arrayContaining(['log-prefix', 'ansi', 'rejoined']));
    const [t] = traces(doc);
    expect(t!.exceptions[0]!.className).toBe('java.lang.IllegalStateException');
    expect(frames(t!).map((f) => `${f.simpleName}.${f.method}:${f.line}`)).toEqual([
      'InvoiceRenderer.render:88', 'FrameworkServlet.processRequest:1022', 'Thread.run:1583',
    ]);
  });

  it('keeps the log messages as text', () => {
    const text = doc.entries.flatMap((e) => e.blocks).filter((b) => b.kind === 'text').map((b) => (b.kind === 'text' ? b.text : ''));
    expect(text.join('\n')).toContain('Servlet.service() for servlet [dispatcherServlet] threw exception');
    expect(text.join('\n')).toContain('Order 4713 accepted');
  });
});

describe('Suppressed, nested causes and packaging data', () => {
  const [t] = traces(tidy(fx.suppressed));

  it('keeps structure and depth', () => {
    expect(t!.exceptions.map((e) => [e.relation, e.depth, e.className])).toEqual([
      ['root', 0, 'java.lang.IllegalStateException'],
      ['suppressed', 1, 'java.io.UncheckedIOException'],
      ['caused', 1, 'java.io.IOException'],
      ['caused', 0, 'java.sql.SQLTransientConnectionException'],
    ]);
    expect(t!.rootCauseIndex).toBe(3);
  });

  it('reads jar names and "common frames omitted"', () => {
    expect(frames(t!, 0)[1]!.jar).toBe('spring-batch-core-5.1.0.jar:5.1.0');
    expect(t!.exceptions[3]!.items.at(-1)).toMatchObject({ kind: 'more', count: 5 });
    expect(frames(t!, 3)[0]!.framework?.id).toBe('hikari');
  });
});

describe('Spring context failures', () => {
  const [t] = traces(tidy(fx.beanCreation));

  it('does not treat "Dependency annotations: {}" as JSON', () => {
    expect(t!.exceptions[0]!.json).toBeUndefined();
  });

  it('extracts the bean dependency chain', () => {
    expect(springBeanChain(t!.exceptions[0]!.message)).toEqual({
      kind: 'spring',
      beans: [
        { name: 'orderController', source: '/app/classes/com/acme/orders/web/OrderController.class', via: 'constructor parameter 0' },
        { name: 'orderService', source: '/app/classes/com/acme/orders/service/OrderService.class', via: 'constructor parameter 1' },
      ],
      missingType: 'com.acme.billing.BillingClient',
      cycle: false,
    });
  });

  it('recognises a circular reference', () => {
    const [c] = traces(tidy(fx.beanCycle));
    expect(springBeanChain(c!.exceptions[0]!.message)).toMatchObject({ beans: [{ name: 'securityConfig' }], cycle: true });
  });

  it('returns null for other messages', () => {
    expect(springBeanChain('Failed to submit order 4711')).toBeNull();
  });
});

describe('thread dumps', () => {
  const ts = traces(tidy(fx.threadDump));

  it('makes one frames-only trace per thread with its header as message', () => {
    expect(ts).toHaveLength(2);
    expect(ts[0]!.exceptions[0]).toMatchObject({ className: '', relation: 'thread' });
    expect(ts[0]!.exceptions[0]!.message).toMatch(/^"scheduler-1" #31/);
    expect(ts[0]!.exceptions[0]!.message).toContain('java.lang.Thread.State: BLOCKED');
  });

  it('keeps lock lines as notes and parses Native Method', () => {
    expect(ts[0]!.exceptions[0]!.items[1]).toEqual({ kind: 'note', text: '- waiting to lock <0x000000070ff3a1b8> (a com.acme.orders.stock.PriceCache)' });
    expect(frames(ts[1]!)[0]).toMatchObject({ method: 'park', location: 'java.base@21.0.2/Native Method', file: undefined });
  });
});

describe('other trace shapes', () => {
  it('handles module prefixes, missing line numbers and "Exception in thread"', () => {
    const [t] = traces(tidy(fx.javaModules));
    expect(t!.exceptions[0]).toMatchObject({ className: 'java.lang.IllegalArgumentException', message: 'bad input' });
    const f = frames(t!);
    expect(f.map((x) => [x.module, x.className, x.file, x.line])).toEqual([
      ['app', 'com.acme.cli.Main', 'Main.java', 12],
      ['java.base', 'java.util.Optional', 'Optional.java', 403],
      [undefined, 'com.acme.cli.Main', 'Main.java', undefined],
      ['java.base@21.0.2', 'jdk.internal.reflect.NativeMethodAccessorImpl', undefined, undefined],
      [undefined, 'com.acme.legacy.Old', undefined, undefined],
    ]);
  });

  it('keeps a multi-line message and prettifies its JSON', () => {
    const [t] = traces(tidy(fx.multilineMessage));
    const e = t!.exceptions[0]!;
    expect(e.message).toBe('POST /invoices failed with\n{\n  "error": "INTERNAL",\n  "retryable": false\n}');
    expect(e.json?.pretty).toBe('{\n  "error": "INTERNAL",\n  "retryable": false\n}');
    expect(frames(t!)).toHaveLength(1);
  });

  it('does not let a message run across a blank line', () => {
    const doc = tidy([
      'com.acme.config.Settings: loaded',
      '',
      '"worker-1" #12 prio=5',
      '   java.lang.Thread.State: RUNNABLE',
      '\tat com.acme.Worker.run(Worker.java:10)',
    ].join('\n'));
    const blocks = doc.entries.flatMap((e) => e.blocks);
    expect(blocks[0]).toEqual({ kind: 'text', text: 'com.acme.config.Settings: loaded' });
    expect(traces(doc)[0]!.exceptions[0]).toMatchObject({ relation: 'thread', message: '"worker-1" #12 prio=5\njava.lang.Thread.State: RUNNABLE' });
  });

  it('finds no trace in ordinary log lines', () => {
    const doc = tidy(fx.noTrace);
    expect(traces(doc)).toHaveLength(0);
    expect(doc.entries.flatMap((e) => e.blocks).every((b) => b.kind === 'text')).toBe(true);
  });

  it('separates two traces in one log and keeps the text between them', () => {
    const doc = tidy(fx.twoTraces);
    expect(traces(doc).map((t) => t.exceptions[0]!.className)).toEqual(['java.io.FileNotFoundException', 'java.lang.IllegalStateException']);
    expect(doc.entries.flatMap((e) => e.blocks).map((b) => b.kind)).toEqual(['text', 'trace', 'text', 'trace']);
  });

  it('handles empty input', () => {
    expect(tidy('').entries).toEqual([]);
    expect(tidy('   \n\n').entries).toEqual([]);
  });
});

describe('embedded JSON', () => {
  it('prettifies a cut-off body up to the cut', () => {
    const j = findEmbeddedJson('422: {"error":"VALIDATION_FAILED","details":[{"field":"customer.vatId","mess')!;
    expect(j.truncated).toBe(true);
    expect(j.before).toBe('422:');
    expect(j.pretty).toContain('"field": "customer.vatId"');
    expect(j.pretty.trimEnd().endsWith('…')).toBe(true);
  });

  it('reads an escaped body in quotes', () => {
    const j = findEmbeddedJson('400 Bad Request: "{\\"error\\":\\"x\\",\\"n\\":1}"')!;
    expect(j.pretty).toBe('{\n  "error": "x",\n  "n": 1\n}');
    expect(j.after).toBe('');
  });

  it('ignores braces that are not JSON objects', () => {
    expect(findEmbeddedJson('must match ^DE[0-9]{9}$')).toBeNull();
    expect(findEmbeddedJson('Dependency annotations: {}')).toBeNull();
    expect(findEmbeddedJson('Map {a=1, b=2}')).toBeNull();
  });
});

describe('helpers', () => {
  it('shortens package names', () => {
    expect(shortenPackage('org.springframework.web.servlet')).toBe('o.s.w.s');
    expect(shortenPackage('')).toBe('');
  });

  it('detects frameworks, own code and configured packages', () => {
    expect(detectFramework('org.springframework.aop.framework.CglibAopProxy')?.id).toBe('spring-aop');
    expect(detectFramework('com.fasterxml.jackson.databind.ObjectMapper')?.id).toBe('jackson');
    expect(detectFramework('com.acme.Foo')).toBeNull();
    expect(detectFramework('com.acme.Foo$$EnhancerBySpringCGLIB$$1')?.id).toBe('proxy');
    expect(detectFramework('jdk.proxy2.$Proxy120')?.id).toBe('proxy');
    expect(detectFramework('com.other.Lib', { ownPackages: ['com.acme'] })?.id).toBe('library');
    expect(detectFramework('com.acme.Foo', { ownPackages: ['com.acme'] })).toBeNull();
    expect(detectFramework('com.acme.shared.Util', { frameworkPackages: ['com.acme.shared'] })?.id).toBe('custom');
  });

  it('groups consecutive framework frames', () => {
    const [t] = traces(tidy(fx.springBoot));
    const g = groupFrames(t!.exceptions[1]!.items);
    expect(g.map((x) => (x.kind === 'group' ? `group:${x.frames.length}` : x.kind))).toEqual([
      'frame', 'group:8', 'frame', 'group:6', 'more',
    ]);
    const group = g[1]!;
    expect(group.kind === 'group' && group.frameworks.map((f) => f.id)).toEqual(['jdk', 'spring-aop', 'spring-tx', 'proxy']);
  });

  it('writes a text summary with the root cause first', () => {
    const s = summarize(tidy(fx.springBoot));
    const rows = s.split('\n');
    expect(rows[0]).toBe('HttpClientErrorException$UnprocessableEntity: 422 Unprocessable Entity: {"error":"VALIDATION_FAILED","traceId":"7f3a9c21e4b0","details":[{"field":"customer.vatId","message":"must match ^DE[0-9]{9}$","rejected":"DE12345"}]}');
    expect(rows[1]).toBe('  at BillingClient.createInvoice(BillingClient.java:57)');
    expect(rows[2]).toBe('wrapped by OrderProcessingException: Failed to submit order 4711');
    expect(rows[3]).toBe('  at OrderService.submit(OrderService.java:88)');
    expect(rows[4]).toBe('wrapped by ServletException: Request processing failed: com.acme.orders.OrderProcessingException: Failed to submit order 4711');
    expect(rows).toHaveLength(5);
  });
});
