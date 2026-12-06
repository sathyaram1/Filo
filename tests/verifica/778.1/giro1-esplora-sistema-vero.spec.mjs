// #778.1 giro 1, esplorazione: il sistema vero del contenitore (X senza window manager), richieste ravvicinate come in un
// turno (elenco, scelta, cattura). Conta quante volte Filo dice che lo schermo non c'è o non è più aperto.

import { test, expect } from '../../fixtures/electron.mjs';

test('esplora: elenco e cattura dello schermo vero, ripetuti', async ({ app }) => {
  test.setTimeout(400_000);
  await app.evaluate(() => { globalThis.SN_SCHERMO._perProve.usaSistema(null); });
  const esiti = { crudoVuote: 0, nessuna: 0, nonPiu: 0, ok: 0, altro: [] };
  for (let i = 0; i < 24; i++) {
    const t0 = Date.now();
    const r = await app.evaluate(async ({ desktopCapturer }, i) => {
      const S = globalThis.SN_SCHERMO;
      const l = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
      const crudoVuota = !l.some((s) => String(s.id).startsWith('screen:'));
      const action = { finestra: 'Schermo intero (schermo)' };
      const p = await S.prepara(action, { settings: { schermo: { guarda: true } }, chiave: `k${i}` });
      if (p.esito) return { crudoVuota, prepara: p.esito.output };
      const g = await Promise.race([
        S.guarda(action, { chiave: `k${i}`, leggi: async () => 'letto' }),
        new Promise((ok) => setTimeout(() => ok({ appesa: true }), 8000)),
      ]);
      return { crudoVuota, guarda: g.appesa ? 'appesa' : { executed: g.executed, errore: g.output && g.output.errore } };
    }, i);
    console.log(i, Date.now() - t0, JSON.stringify(r).slice(0, 300));
    if (r.crudoVuota) esiti.crudoVuote += 1;
    if (r.prepara && r.prepara.nessuna) esiti.nessuna += 1;
    else if (r.prepara) esiti.altro.push(JSON.stringify(r.prepara).slice(0, 200));
    else if (r.guarda && r.guarda.executed) esiti.ok += 1;
    else if (r.guarda && /non è più aperta/.test(String(r.guarda.errore))) esiti.nonPiu += 1;
    else esiti.altro.push(JSON.stringify(r.guarda).slice(0, 200));
  }
  console.log(JSON.stringify(esiti));
  expect(esiti.nessuna + esiti.nonPiu).toBe(0);
});
