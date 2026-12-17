export interface BeanChain {
  /** Spring beans or Angular providers. */
  kind: 'spring' | 'angular';
  /** Outermost bean first. */
  beans: { name: string; source?: string; via?: string }[];
  /** The type no bean was found for, if that was the failure. */
  missingType?: string;
  /** A circular reference was reported. */
  cycle: boolean;
}

const BEAN_RE = /Error creating bean with name '([^']+)'(?: defined in (?:(?:file|class path resource|URL|ServletContext resource) \[([^\]]+)\]|([^:]+?)))?(?::\s*Unsatisfied dependency expressed through ((?:constructor parameter \d+|field '[^']+'|method '[^']+' parameter \d+)))?/g;
const MISSING_RE = /No qualifying bean of type '([^']+)'/;
const CYCLE_RE = /currently in creation|circular reference/i;

/** Reads the chain of beans out of a Spring "Error creating bean" message. */
export function springBeanChain(message: string): BeanChain | null {
  const beans: BeanChain['beans'] = [];
  for (const m of message.matchAll(BEAN_RE)) {
    const bean: BeanChain['beans'][number] = { name: m[1]! };
    const source = m[2] ?? m[3]?.trim();
    if (source) bean.source = source;
    if (m[4]) bean.via = m[4];
    beans.push(bean);
  }
  const missingType = MISSING_RE.exec(message)?.[1];
  if (beans.length === 0 && !missingType) return null;
  const chain: BeanChain = { kind: 'spring', beans, cycle: CYCLE_RE.test(message) };
  if (missingType) chain.missingType = missingType;
  return chain;
}
