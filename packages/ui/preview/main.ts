// Browser preview: the real UI with the test inputs. Paste (⌘V) anywhere to try your own text.
import { createApp } from '../src/index';
import { all as java } from '../../core/test/fixtures';
import { allJs } from '../../core/test/fixtures-js';

const all = { ...java, ...allJs };

const app = createApp(document.getElementById('root')!, {
  openSource: (t) => console.log('openSource', t),
  copyText: (text) => void navigator.clipboard?.writeText(text),
});

const bar = document.getElementById('fixtures')!;
for (const [name, text] of Object.entries(all)) {
  const b = document.createElement('button');
  b.textContent = name;
  b.addEventListener('click', () => {
    app.show(text);
    location.hash = name;
  });
  bar.append(b);
}
document.addEventListener('paste', (e) => app.show(e.clipboardData?.getData('text') ?? ''));

const initial = decodeURIComponent(location.hash.slice(1)) as keyof typeof all;
app.show(all[initial] ?? all.springBoot);
