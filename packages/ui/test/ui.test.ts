// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, type HostBridge, type TidyApp } from '../src/index';
import { summarize, tidy } from '@tidytrace/core';
import * as fx from '../../core/test/fixtures';
import * as js from '../../core/test/fixtures-js';

let root: HTMLElement;
let host: { openSource: ReturnType<typeof vi.fn>; copyText: ReturnType<typeof vi.fn>; saveState: ReturnType<typeof vi.fn> };
let app: TidyApp;

const $ = (sel: string) => root.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
const text = (sel: string) => $$(sel).map((e) => e.textContent ?? '');

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  root = document.getElementById('root')!;
  host = { openSource: vi.fn(), copyText: vi.fn(), saveState: vi.fn() };
  app = createApp(root, host as HostBridge);
});

describe('empty and non-trace input', () => {
  it('explains what to do when the clipboard is empty', () => {
    app.show('');
    expect($('.tt-empty')?.textContent).toMatch(/no stack trace/i);
  });

  it('still shows text that contains no trace', () => {
    app.show(fx.noTrace);
    expect($('.tt-empty')?.textContent).toMatch(/no stack trace/i);
  });
});

describe('trace view', () => {
  beforeEach(() => app.show(fx.springBoot));

  it('shows the exception chain and marks the root cause', () => {
    expect($$('.tt-exception')).toHaveLength(3);
    expect($$('.tt-exception')[2]!.querySelector('.tt-root-badge')).not.toBeNull();
    expect(text('.tt-exception .tt-ex-class')[1]).toContain('OrderProcessingException');
  });

  it('collapses framework runs and keeps the first and last frame', () => {
    const groups = $$('.tt-group');
    expect(groups).toHaveLength(4);
    expect(groups[0]!.textContent).toContain('12 frames hidden');
    const ex0Frames = $$('.tt-exception')[0]!.querySelectorAll('.tt-frame');
    expect(ex0Frames).toHaveLength(2);
    expect(ex0Frames[0]!.textContent).toContain('processRequest');
    expect(ex0Frames[1]!.textContent).toContain('Thread');
  });

  it('expands and folds a group on click', () => {
    const before = $$('.tt-frame').length;
    $$('.tt-group')[0]!.click();
    expect($$('.tt-frame').length).toBe(before + 12);
    expect($$('.tt-group')[0]!.textContent).toContain('click to fold');
    $$('.tt-group')[0]!.click();
    expect($$('.tt-frame').length).toBe(before);
  });

  it('shows every frame when collapsing is turned off', () => {
    $('[data-toggle="collapse"]')!.click();
    expect($$('.tt-group')).toHaveLength(0);
    expect($$('.tt-frame')).toHaveLength(14 + 16 + 8);
    expect(host.saveState).toHaveBeenLastCalledWith(expect.objectContaining({ collapse: false }));
  });

  it('shortens packages and shows the full name on hover', () => {
    const f = $$('.tt-frame')[0]!;
    expect(f.querySelector('.tt-pkg')!.textContent).toBe('o.s.w.s.');
    expect(f.title).toBe('org.springframework.web.servlet.FrameworkServlet.processRequest(FrameworkServlet.java:1022)');
    $('[data-toggle="short"]')!.click();
    expect($$('.tt-frame')[0]!.querySelector('.tt-pkg')!.textContent).toBe('org.springframework.web.servlet.');
  });

  it('opens source for own frames', () => {
    const own = $('.tt-frame.own .tt-loc')!;
    expect(own.textContent).toBe('OrderService.java:88');
    own.click();
    expect(host.openSource).toHaveBeenCalledWith({
      className: 'com.acme.orders.service.OrderService', method: 'submit', file: 'OrderService.java', line: 88,
    });
  });

  it('prettifies the JSON body', () => {
    expect($('.tt-json')!.textContent).toContain('"field": "customer.vatId"');
  });

  it('lists detected frameworks', () => {
    expect($('.tt-frameworks')!.textContent).toMatch(/Spring Web/);
    expect($('.tt-frameworks')!.textContent).toMatch(/Your code\s*4/);
  });
});

describe('root cause first', () => {
  it('reverses the exception order', () => {
    app.show(fx.springBoot);
    $('[data-view="reversed"]')!.click();
    const classes = text('.tt-exception .tt-ex-class');
    expect(classes[0]).toContain('HttpClientErrorException$UnprocessableEntity');
    expect(classes[2]).toContain('ServletException');
    expect($$('.tt-wrapped-by')).toHaveLength(2);
  });
});

describe('summary', () => {
  it('shows only exception lines and copies the text summary', () => {
    app.show(fx.springBoot);
    $('[data-view="summary"]')!.click();
    expect($$('.tt-frame')).toHaveLength(0);
    expect($$('.tt-summary-item')).toHaveLength(3);
    $('[data-action="copy"]')!.click();
    expect(host.copyText).toHaveBeenCalledWith(summarize(tidy(fx.springBoot)));
  });
});

describe('Grafana lines', () => {
  beforeEach(() => app.show(fx.grafanaJsonLines));

  it('shows one card per log entry with a trace, oldest first', () => {
    const cards = $$('.tt-entry');
    expect(cards).toHaveLength(4);
    expect(cards[0]!.querySelector('.tt-entry-head')!.textContent).toContain('09:39:10.004');
    expect($('.tt-hidden-entries')!.textContent).toContain('1 log line without a stack trace');
  });

  it('lists what was fixed and marks the cut', () => {
    expect($('.tt-fixes')!.textContent).toMatch(/oldest first/i);
    expect($$('.tt-cut')).toHaveLength(1);
    expect(text('.tt-entry-head').join(' ')).toMatch(/repaired/);
  });
});

describe('Spring bean chain', () => {
  it('draws the dependency chain', () => {
    app.show(fx.beanCreation);
    const chain = $('.tt-beans')!;
    expect(chain.textContent).toContain('orderController');
    expect(chain.textContent).toContain('constructor parameter 1');
    expect(chain.textContent).toContain('com.acme.billing.BillingClient');
  });
});

describe('thread dump', () => {
  it('shows threads with their state', () => {
    app.show(fx.threadDump);
    expect(text('.tt-exception .tt-ex-message').join('\n')).toContain('"scheduler-1"');
    expect($$('.tt-note').length).toBeGreaterThanOrEqual(3);
  });
});

describe('JavaScript traces', () => {
  it('shows function names and short locations, and opens own files by path', () => {
    app.show(js.reactVite);
    const own = $('.tt-frame.own')!;
    expect(own.querySelector('.tt-method')!.textContent).toBe('OrderSummary');
    expect(own.querySelector('.tt-pkg')).toBeNull();
    const loc = own.querySelector<HTMLElement>('.tt-loc')!;
    expect(loc.textContent).toBe('src/orders/OrderSummary.tsx:9:11');
    expect(own.title).toBe('at OrderSummary (http://localhost:5173/src/orders/OrderSummary.tsx?t=1734000000000:9:11)');
    loc.click();
    expect(host.openSource).toHaveBeenCalledWith({
      className: '', method: 'OrderSummary', file: 'OrderSummary.tsx', path: 'src/orders/OrderSummary.tsx', line: 9, column: 11,
    });
    $('[data-toggle="short"]')!.click();
    expect($('.tt-frame.own .tt-loc')!.textContent).toBe('http://localhost:5173/src/orders/OrderSummary.tsx?t=1734000000000:9:11');
  });

  it('collapses React internals', () => {
    app.show(js.reactVite);
    expect($('.tt-group')!.textContent).toContain('13 frames hidden');
    expect($('.tt-group')!.textContent).toContain('React');
  });

  it('shows the component stack below the error, not as root cause', () => {
    app.show(js.reactChrome);
    const ex = $$('.tt-exception');
    expect(ex).toHaveLength(2);
    expect(ex[1]!.querySelector('.tt-ex-rel')!.textContent).toBe('Component stack');
    expect(ex[1]!.querySelector('.tt-root-badge')).toBeNull();
    expect(ex[1]!.textContent).toContain('The above error occurred in the <OrderList> component:');
    $('[data-view="reversed"]')!.click();
    expect($$('.tt-exception')).toHaveLength(2);
    expect($$('.tt-exception')[1]!.querySelector('.tt-ex-rel')!.textContent).toBe('Component stack');
    expect($('.tt-trace')!.textContent).not.toMatch(/suppressed/);
    $('[data-view="summary"]')!.click();
    expect($('.tt-summary')!.textContent).toContain('in <OrderList>');
  });

  it('copies the cleaned trace in the browser\'s format', () => {
    app.show(js.jsErrorCause);
    $('[data-action="copy"]')!.click();
    expect(host.copyText.mock.calls[0]![0].split('\n').slice(0, 3)).toEqual([
      'Error: Could not load orders',
      '\tat loadOrders (http://localhost:5173/src/api/orders.ts:21:11)',
      '\tat async Promise.all (index 0)',
    ]);
  });

  it('draws Angular\'s provider chain', () => {
    app.show(js.angularInjector);
    const chain = $('.tt-beans')!;
    expect(chain.querySelector('.tt-card-title')!.textContent).toBe('Provider chain');
    expect(chain.textContent).toContain('OrderService');
    expect(chain.textContent).toContain('No provider for HttpClient');
  });
});

describe('state', () => {
  it('starts with the saved state', () => {
    app = createApp(root, host as HostBridge, { view: 'summary', collapse: false, shortPackages: false });
    app.show(fx.springBoot);
    expect($('[data-view="summary"]')!.classList.contains('active')).toBe(true);
  });
});

describe('rendering performance', () => {
  it('renders a 10 000-frame trace in under 2 s', () => {
    const rows = ['java.lang.IllegalStateException: deep'];
    for (let i = 0; i < 10_000; i++) {
      rows.push(i % 5 === 0 ? `\tat com.acme.Deep.step${i}(Deep.java:${i})` : `\tat org.springframework.Frame${i}.call(Frame${i}.java:1)`);
    }
    const start = performance.now();
    app.show(rows.join('\n'));
    const ms = performance.now() - start;
    expect($$('.tt-frame.own')).toHaveLength(2000);
    expect(ms).toBeLessThan(2000);
  });
});
