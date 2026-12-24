import { test } from './fixtures/electron.mjs';
import { EDITOR, strumento, pannelloAperto } from './helpers/strumentiEditor.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
for (let g = 0; g < 6; g++) test(`giro ${g}`, async ({ openTab }) => {
  const ed = await openTab(EDITOR);
  await ed.waitForSelector('.pd-elemento[data-elemento="word-count"]', { state: 'attached' });
  await ed.evaluate(() => {
    const t0 = performance.now(); const L = window.__zz = [];
    const di = (x) => L.push(Math.round(performance.now() - t0) + ' ' + x);
    for (const ev of ['mouseover', 'mouseout', 'mousemove', 'mousedown', 'mouseup', 'blur', 'focusin'])
      window.addEventListener(ev, (e) => di(`${ev} ${e.target?.tagName || 'win'}#${e.target?.id || ''}.${String(e.target?.className || '').slice(0, 24)} ${e.clientX},${e.clientY} rel=${e.relatedTarget?.tagName}`), true);
    new MutationObserver(() => di('html ' + document.documentElement.className)).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  });
  await ed.click('#doc'); await ed.keyboard.type('ciao mondo');
  const s = await ed.locator('.pd-striscia').boundingBox();
  await ed.mouse.click(s.x + s.width / 2, 400);
  await ed.waitForTimeout(300);
  await strumento(ed, 'word-count').locator('.pd-contenuto').click({ button: 'right' });
  await menuDi(ed).scegli('Impostazioni di');
  await ed.waitForSelector('#cfgSave');
  await ed.selectOption('#cfgCount', 'chars');
  await ed.click('#cfgSave');
  await ed.waitForTimeout(1200);
  console.log(`GIRO ${g} aperto=${await pannelloAperto(ed)}\n` + (await ed.evaluate(() => window.__zz.slice(-22))).join('\n'));
});
