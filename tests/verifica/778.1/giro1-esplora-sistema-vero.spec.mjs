// #778.1 giro 1, esplorazione: il sistema vero del contenitore (X senza window manager), l'elenco chiesto come in un
// turno. Conta le risposte vuote del sistema e quante volte Filo dice lo stesso che lo schermo non c'è.

import { test, expect } from '../../fixtures/electron.mjs';

test('esplora: elenco dello schermo vero, ripetuto', async ({ app }) => {
  test.setTimeout(900_000);
  await app.evaluate(({ desktopCapturer }) => {
    globalThis.__fonti = [];
    globalThis.SN_SCHERMO._perProve.usaSistema({
      fonti: async ({ tipi = ['window', 'screen'], lato = 0 } = {}) => {
        const t0 = Date.now();
        const lista = await desktopCapturer.getSources({ types: tipi, thumbnailSize: { width: lato, height: lato }, fetchWindowIcons: false });
        const out = lista.map((s) => ({
          id: String(s.id), nome: String(s.name || ''), tipo: String(s.id).startsWith('screen:') ? 'schermo' : 'finestra',
          displayId: String(s.display_id || ''), immagine: lato > 0 ? s.thumbnail : null,
        }));
        globalThis.__fonti.push({ vuota: out.length === 0, ms: Date.now() - t0 });
        return out;
      },
    });
  });
  const giri = [];
  for (let i = 0; i < 60; i++) {
    const r = await app.evaluate(async (_e, i) => {
      globalThis.__fonti = [];
      const t0 = Date.now();
      const p = await globalThis.SN_SCHERMO.prepara({ finestra: 'Schermo intero' }, { settings: { schermo: { guarda: true } }, chiave: `k${i}` });
      return { nessuna: !!(p.esito && p.esito.output && p.esito.output.nessuna), ms: Date.now() - t0, fonti: globalThis.__fonti };
    }, i);
    giri.push(r);
    console.log(i, JSON.stringify(r));
  }
  const sommario = {
    giri: giri.length,
    primaVuota: giri.filter((g) => g.fonti[0] && g.fonti[0].vuota).length,
    falliti: giri.filter((g) => g.nessuna).length,
    richieste: giri.reduce((n, g) => n + g.fonti.length, 0),
    vuote: giri.reduce((n, g) => n + g.fonti.filter((f) => f.vuota).length, 0),
  };
  console.log('SOMMARIO', JSON.stringify(sommario));
  expect(sommario.falliti).toBe(0);
});
