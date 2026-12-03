import { test, expect } from './fixtures/electron.mjs';
import { EDITOR, apriAiuto } from './helpers/strumentiEditor.mjs';

const FRASI = {
  115: 'Riassumi il secondo paragrafo in tre righe e dimmi se il tono è adatto a una lettera formale da mandare domani.',
  135: 'Riassumi il secondo paragrafo in tre righe, poi dimmi se il tono è adatto a una lettera formale da mandare al direttore domani mattina.',
  160: 'Riassumi il secondo paragrafo in tre righe, poi dimmi se il tono è adatto a una lettera formale da mandare al direttore domani mattina e correggi gli errori.',
  breve: 'riassumi il secondo paragrafo e dimmi se il tono è adatto a una lettera',
};

async function finestra(app, w, h) {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(w, h), [w, h]);
}

const misura = (page) => page.evaluate(() => {
  const f = document.querySelector('.sn-sidebar-input');
  const ta = f.querySelector('textarea');
  const inv = f.querySelector('button[type="submit"]');
  const r = ta.getBoundingClientRect(); const ri = inv.getBoundingClientRect();
  return { w: r.width, h: r.height, nascosto: ta.scrollHeight - ta.clientHeight, sotto: ri.top >= r.bottom - 1, vw: innerWidth, len: ta.value.length };
});

for (const [w, h] of [[1280, 800], [1366, 768], [1000, 800], [960, 800]]) {
  test(`misura ${w}x${h}`, async ({ app, openTab }) => {
    const page = await openTab(EDITOR);
    await page.waitForSelector('#doc');
    await finestra(app, w, h);
    await apriAiuto(app, page);
    for (const k of Object.keys(FRASI)) {
      await page.fill('.sn-sidebar-input textarea', FRASI[k]);
      console.log(w, h, k, JSON.stringify(await misura(page)));
    }
  });
}
