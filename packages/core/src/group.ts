import type { Frame, FrameItem, Framework } from './types';

export type DisplayItem =
  | FrameItem
  | { kind: 'group'; frames: Frame[]; items: FrameItem[]; frameworks: Framework[] };

/** Groups consecutive framework frames (and lock notes between them) into runs. */
export function groupFrames(items: FrameItem[]): DisplayItem[] {
  const out: DisplayItem[] = [];
  let run: Extract<DisplayItem, { kind: 'group' }> | null = null;
  for (const it of items) {
    const isFw = it.kind === 'frame' && it.frame.framework !== null;
    if (isFw || (it.kind === 'note' && run)) {
      if (!run) {
        run = { kind: 'group', frames: [], items: [], frameworks: [] };
        out.push(run);
      }
      run.items.push(it);
      if (it.kind === 'frame') {
        run.frames.push(it.frame);
        const fw = it.frame.framework!;
        if (!run.frameworks.some((f) => f.id === fw.id)) run.frameworks.push(fw);
      }
    } else {
      run = null;
      out.push(it);
    }
  }
  return out;
}
