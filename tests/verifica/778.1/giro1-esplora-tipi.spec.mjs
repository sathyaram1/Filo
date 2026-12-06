// #778.1 giro 1, esplorazione: le risposte vuote del sistema vengono dalla richiesta delle finestre o anche dallo schermo?

import { test } from '../../fixtures/electron.mjs';

test('esplora: tipi chiesti al sistema, separati e insieme', async ({ app }) => {
  test.setTimeout(900_000);
  const conti = {};
  for (let i = 0; i < 25; i++) {
    for (const tipi of [['screen'], ['window'], ['window', 'screen']]) {
      const r = await app.evaluate(async ({ desktopCapturer }, tipi) => {
        const t0 = Date.now();
        const l = await desktopCapturer.getSources({ types: tipi, thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false });
        return { n: l.length, schermi: l.filter((s) => String(s.id).startsWith('screen:')).length, ms: Date.now() - t0 };
      }, tipi);
      const k = tipi.join('+');
      conti[k] = conti[k] || { vuote: 0, tot: 0, ms: [] };
      conti[k].tot += 1;
      if (r.n === 0) conti[k].vuote += 1;
      conti[k].ms.push(r.ms);
    }
  }
  console.log('TIPI', JSON.stringify(conti));
});
