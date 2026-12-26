import { test } from './fixtures/electron.mjs';

test('conta', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<style>html{width:0;height:0}</style><p style="white-space:nowrap">testo</p>');
  console.log('CONTA', JSON.stringify(await page.evaluate(async () => {
    let n = 0;
    const ro = new ResizeObserver(() => { n++; });
    ro.observe(document.documentElement);
    await new Promise((r) => setTimeout(r, 300));
    const p = document.querySelector('p');
    const g = document.createRange(); g.selectNodeContents(p.firstChild);
    const r = g.getBoundingClientRect();
    return { n, r, pr: p.getBoundingClientRect(), pila: document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).map((x) => x.localName), vis: p.checkVisibility(), h: getComputedStyle(document.documentElement).height, o: getComputedStyle(document.documentElement).overflow };
  })));
});
