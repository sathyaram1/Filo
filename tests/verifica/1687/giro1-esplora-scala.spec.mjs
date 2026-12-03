// Esplorazione: la casella alla scala dello schermo dell'owner.

import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, apriAiuto } from '../../helpers/strumentiEditor.mjs';

test.use({ argomentiInPiu: ['--force-device-scale-factor=1.25'] });

const CASELLA = '.sn-sidebar-input textarea';
const FRASI = [
  'Riassumi il secondo paragrafo in tre righe e dimmi se il tono è adatto a una lettera formale da mandare domani.',
  'Riassumi il secondo paragrafo in tre righe, poi dimmi se il tono è adatto a una lettera formale da mandare al direttore domani mattina.',
  'Riassumi il secondo paragrafo in tre righe, poi dimmi se il tono è adatto a una lettera formale da mandare al direttore domani mattina e correggi gli errori.',
];

for (const [w, h] of [[1280, 800], [1366, 768], [1000, 800]]) {
  test(`scala 1.25 a ${w}x${h}`, async ({ app, openTab }) => {
    const page = await openTab(EDITOR);
    await page.waitForSelector('#doc');
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(w, h), [w, h]);
    await apriAiuto(app, page);
    for (const f of FRASI) {
      await page.fill(CASELLA, f);
      const m = await page.evaluate(() => {
        const form = document.querySelector('.sn-sidebar-input');
        const ta = form.querySelector('textarea');
        return { vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, sotto: form.classList.contains('sn-sidebar-sotto'), h: ta.getBoundingClientRect().height, nascosto: ta.scrollHeight - ta.clientHeight };
      });
      console.log('SCALA', w, h, f.length, JSON.stringify(m));
      expect(m.nascosto).toBeLessThanOrEqual(1);
    }
  });
}
