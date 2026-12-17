import { springBeanChain, type BeanChain } from './spring';

const INJECTOR_RE = /R3InjectorError\((.+?)\)\[([^\]\n]+)\]/;
const NO_PROVIDER_RE = /No provider (?:for|found for) (.+?)(?:!| found in|\.(?:\s|$))/;
const CYCLE_RE = /Circular dependency in DI detected for ([^\s.]+)/;
const CYCLE_PATH_RE = /Dependency path: ([^\n]+?)\.?(?:\s+Find more|\s*$)/m;

/** esbuild renames classes to "_OrderService"; show the name as written. */
const name = (s: string) => s.trim().replace(/(^|\[)_(?=[A-Z])/g, '$1');

/** Reads the provider chain out of Angular's NullInjectorError or NG0200 circular dependency message. */
export function angularInjectorChain(message: string): BeanChain | null {
  const cycle = CYCLE_RE.exec(message);
  if (cycle) {
    const path = CYCLE_PATH_RE.exec(message)?.[1];
    const tokens = path ? path.split(' > ').map(name) : [name(cycle[1]!)];
    return { kind: 'angular', beans: tokens.map((t) => ({ name: t })), cycle: true };
  }
  const inj = INJECTOR_RE.exec(message);
  const missing = NO_PROVIDER_RE.exec(message)?.[1];
  if (!inj && !missing) return null;
  const tokens = inj ? inj[2]!.split(' -> ').map(name).filter((t, i, a) => t !== a[i - 1]) : [];
  const missingType = missing ? name(missing) : undefined;
  if (missingType && tokens.at(-1) === missingType) tokens.pop();
  const beans: BeanChain['beans'] = tokens.map((t) => ({ name: t }));
  if (inj && beans[0]) beans[0].source = name(inj[1]!);
  const chain: BeanChain = { kind: 'angular', beans, cycle: false };
  if (missingType) chain.missingType = missingType;
  return chain;
}

/** A Spring bean chain or an Angular provider chain, whichever the message contains. */
export function dependencyChain(message: string): BeanChain | null {
  return springBeanChain(message) ?? angularInjectorChain(message);
}
