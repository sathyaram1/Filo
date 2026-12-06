// #778.1 giro 1, esplorazione: il sistema vero del contenitore (X senza window manager), richieste ravvicinate come in un
// turno (elenco, scelta, cattura). Conta quante volte Filo dice che lo schermo non c'è o non è più aperto.

import { test, expect } from '../../fixtures/electron.mjs';

test('esplora: elenco e cattura dello schermo vero, ripetuti', async ({ app }) => {
  test.setTimeout(240_000);
  const r = await app.evaluate(async ({ desktopCapturer }) => {
    const S = globalThis.SN_SCHERMO;
    S._perProve.usaSistema(null);
    const settings = { schermo: { guarda: true } };
    const crudo = { vuote: 0, tot: 0 };
    const esiti = { nessuna: 0, nonPiu: 0, ok: 0, altro: [] };
    for (let i = 0; i < 40; i++) {
      const l = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
      crudo.tot += 1;
      if (!l.some((s) => String(s.id).startsWith('screen:'))) crudo.vuote += 1;
      const action = { finestra: 'Schermo intero (schermo)' };
      const p = await S.prepara(action, { settings, chiave: `k${i}` });
      if (p.esito) {
        if (p.esito.output && p.esito.output.nessuna) esiti.nessuna += 1;
        else esiti.altro.push(JSON.stringify(p.esito.output).slice(0, 200));
        continue;
      }
      const g = await S.guarda(action, { chiave: `k${i}`, leggi: async () => 'letto' });
      if (g.executed) esiti.ok += 1;
      else if (/non è più aperta/.test(String(g.output && g.output.errore))) esiti.nonPiu += 1;
      else esiti.altro.push(JSON.stringify(g.output).slice(0, 200));
    }
    return { crudo, esiti };
  });
  console.log(JSON.stringify(r));
  expect(r.esiti.nessuna + r.esiti.nonPiu).toBe(0);
});
