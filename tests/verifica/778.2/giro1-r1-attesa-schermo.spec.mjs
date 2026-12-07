// #778.2 giro 1 — col sistema vero del contenitore (X11 senza window manager, dove l'elenco delle finestre torna sempre
// vuoto dopo tre secondi e lo schermo da solo risponde in pochi millesimi): «guarda lo schermo» sessanta volte di fila
// trova e guarda lo schermo ogni volta, e il riquadro dell'OK non aspetta l'elenco delle finestre.
import { test, expect } from '../../fixtures/electron.mjs';

const ACCESA = { schermo: { guarda: true } };

test('r1 sessanta richieste di fila: lo schermo intero si sceglie e si guarda ogni volta, senza aspettare le finestre', async ({ app }) => {
  test.setTimeout(900_000);
  const esiti = await app.evaluate(async (_e, settings) => {
    const S = globalThis.SN_SCHERMO;
    const out = [];
    for (let i = 0; i < 60; i++) {
      const action = { finestra: 'Schermo intero', domanda: 'cosa vedi' };
      const t0 = Date.now();
      const r = await S.prepara(action, { settings, chiave: `v${i}` });
      const tScelta = Date.now() - t0;
      let errore = null;
      if (r.voce) {
        const g = await S.guarda(action, { chiave: `v${i}`, leggi: async () => 'visto' });
        // Lo schermo di Xvfb è nero: l'immagine è arrivata anche quando Filo dice «tutta nera».
        errore = g.executed || /tutta nera/.test(String(g.output && g.output.errore)) ? null : String(g.output && g.output.errore);
      }
      out.push({ i, tScelta, tipo: r.voce && r.voce.tipo, errore });
    }
    return out;
  }, ACCESA);
  const tempi = esiti.map((e) => e.tScelta).sort((a, b) => a - b);
  const mancate = esiti.filter((e) => e.tipo !== 'schermo' || e.errore);
  expect(mancate, JSON.stringify(mancate.slice(0, 5))).toEqual([]);
  expect(tempi[30], 'mediana dell\'attesa prima del riquadro di OK, in millisecondi').toBeLessThan(1000);
});
