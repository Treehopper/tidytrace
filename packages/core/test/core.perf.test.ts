import { describe, expect, it } from 'vitest';
import { tidy, summarize, type TidyDocument } from '../src/index';

// Budgets are generous upper bounds for a laptop; the point is to catch
// quadratic behaviour and catastrophic regex backtracking, not to benchmark.

function time<T>(fn: () => T): { result: T; ms: number } {
  fn(); // warm-up so JIT compilation is not measured
  const start = performance.now();
  const result = fn();
  return { result, ms: performance.now() - start };
}

const PACKAGES = [
  'org.springframework.web.servlet.DispatcherServlet', 'org.apache.catalina.core.ApplicationFilterChain',
  'com.acme.orders.service.OrderService', 'java.base/java.lang.reflect.Method', 'io.netty.channel.AbstractChannelHandlerContext',
  'org.hibernate.internal.SessionImpl', 'com.fasterxml.jackson.databind.ObjectMapper', 'reactor.core.publisher.Mono',
];

function frame(i: number): string {
  const cls = PACKAGES[i % PACKAGES.length]!;
  const simple = cls.slice(cls.lastIndexOf('.') + 1);
  return `\tat ${cls}.method${i % 97}(${simple}.java:${(i % 2000) + 1})`;
}

function bigTrace(causes: number, framesPerCause: number): string {
  const out: string[] = [];
  for (let c = 0; c < causes; c++) {
    out.push(`${c === 0 ? '' : 'Caused by: '}com.acme.Failure${c}Exception: level ${c} failed with {"id":${c},"payload":"${'x'.repeat(50)}"}`);
    for (let f = 0; f < framesPerCause; f++) out.push(frame(c * framesPerCause + f));
    if (c > 0) out.push(`\t... ${c * 3} more`);
  }
  return out.join('\n');
}

const countFrames = (doc: TidyDocument) =>
  doc.entries.reduce((n, e) => n + e.blocks.reduce((m, b) =>
    m + (b.kind === 'trace' ? b.trace.exceptions.reduce((k, x) => k + x.items.filter((i) => i.kind === 'frame').length, 0) : 0), 0), 0);

describe('performance', () => {
  it('one trace with 100 000 frames (≈9 MB) in under 2 s', () => {
    const input = bigTrace(200, 500);
    const { result, ms } = time(() => tidy(input));
    expect(countFrames(result)).toBe(100_000);
    console.log(`100k frames, ${(input.length / 1e6).toFixed(1)} MB: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2000);
  });

  it('5 000 Grafana JSON lines with 40-frame traces, newest first, in under 2 s', () => {
    const rows: string[] = [];
    for (let i = 0; i < 5000; i++) {
      const ts = new Date(Date.UTC(2026, 11, 16, 9, 0, 0) + (5000 - i) * 37).toISOString().replace('T', ' ').slice(0, 23);
      const stack = bigTrace(2, 20);
      let row = `${ts}\t${JSON.stringify({ level: 'ERROR', pod: `orders-${i % 7}`, stack_trace: stack })}`;
      if (i % 10 === 3) row = row.slice(0, row.length - 300); // some lines cut off
      if (i % 10 === 7) row = row.slice(0, -1); // some lines missing the closing brace
      rows.push(row);
    }
    const input = rows.join('\n');
    const { result, ms } = time(() => tidy(input));
    expect(result.entries).toHaveLength(5000);
    expect(result.fixes.map((f) => f.id)).toContain('reordered');
    console.log(`5000 JSON lines, ${(input.length / 1e6).toFixed(1)} MB: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2000);
  });

  it('a JavaScript trace with 100 000 V8 and Gecko frames in under 2 s', () => {
    const rows = ['Uncaught TypeError: x is undefined'];
    for (let i = 0; i < 100_000; i++) {
      const url = i % 3 === 0
        ? `http://localhost:5173/src/feature${i % 50}/Component${i % 400}.tsx?t=1734000000000:${i % 900 + 1}:${i % 80 + 1}`
        : `http://localhost:5173/node_modules/.vite/deps/chunk-QJTFJ6OV.js?v=0f3b1c2d:${i}:${i % 80 + 1}`;
      rows.push(i % 2 === 0 ? `    at fn${i % 997} (${url})` : `fn${i % 997}@${url}`);
    }
    const input = rows.join('\n');
    const { result, ms } = time(() => tidy(input));
    expect(countFrames(result)).toBe(100_000);
    console.log(`100k JS frames, ${(input.length / 1e6).toFixed(1)} MB: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2000);
  });

  it('summary of the 100 000-frame trace in under 1 s', () => {
    const doc = tidy(bigTrace(200, 500));
    const { ms } = time(() => summarize(doc));
    expect(ms).toBeLessThan(1000);
  });

  describe('adversarial input finishes quickly (no regex backtracking blow-up)', () => {
    const cases: Record<string, string> = {
      '1 MB single line without newlines': 'a.b.c.D'.repeat(150_000),
      '1 MB of dots': '.'.repeat(1_000_000),
      'frame line with 200 000-char class name': `\tat ${'a.'.repeat(100_000)}X.m(`,
      '100 000 unclosed braces': '{"a":'.repeat(100_000),
      '100 000 unclosed brackets in a message': `java.lang.IllegalStateException: ${'[{"x":'.repeat(100_000)}`,
      '200 000 backslashes': '\\'.repeat(200_000),
      'header-like line repeated 50 000 times': 'com.acme.FooException: x\n'.repeat(50_000),
      '50 000 "Caused by:" lines without frames': 'Caused by: com.acme.E: y\n'.repeat(50_000),
      'escaped trace 2 MB': JSON.stringify(bigTrace(20, 1000)).slice(1, -1),
      'V8 frame with 100 000 nested parentheses': `    at f ${'('.repeat(100_000)}x${')'.repeat(100_000)}`,
      'V8 frame with 200 000 colons': `    at f (${':1'.repeat(100_000)}x)`,
      'Gecko-like line with 200 000 @ and colons': `${'a@b:1'.repeat(40_000)}`,
      'Gecko name with 100 000 words and no *': `${'word '.repeat(100_000)}@http://x/a.js:1`,
      '50 000 "in X" lines': '    in Foo (created by Bar)\n'.repeat(50_000),
      '50 000 React component headers': 'The above error occurred in the <A> component:\n    at A\n'.repeat(50_000),
      '50 000 "TypeError:" lines without frames': 'TypeError: y\n'.repeat(50_000),
    };
    for (const [name, input] of Object.entries(cases)) {
      it(name, () => {
        const { ms } = time(() => tidy(input));
        expect(ms).toBeLessThan(1500);
      });
    }
  });
});
