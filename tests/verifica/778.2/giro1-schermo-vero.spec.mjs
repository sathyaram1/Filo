// #778.2 giro 1 — col sistema vero del contenitore (X11 senza window manager): «guarda lo schermo» sessanta volte di
// fila trova lo schermo ogni volta e lo cattura, senza le attese delle riprove. Più un'altra app vera (xterm), se c'è.
import { test, expect } from '../../fixtures/electron.mjs';

const ACCESA = { schermo: { guarda: true } };

test('sessanta richieste di fila: lo schermo intero si sceglie e si guarda ogni volta, in fretta', async ({ app }) => {
  test.setTimeout(240_000);
  const esiti = await app.evaluate(async (_e, settings) => {
    const S = globalThis.SN_SCHERMO;
    const out = [];
    for (let i = 0; i < 60; i++) {
      const action = { finestra: 'Schermo intero', domanda: 'cosa vedi' };
      const t0 = Date.now();
      const r = await S.prepara(action, { settings, chiave: `v${i}` });
      const tScelta = Date.now() - t0;
      let guardata = null;
      if (r.voce) {
        const g = await S.guarda(action, { chiave: `v${i}`, leggi: async ({ dataUrl }) => (String(dataUrl).startsWith('data:image/jpeg') ? 'visto' : '') });
        guardata = { executed: g.executed, errore: g.output && g.output.errore };
      }
      out.push({ i, tScelta, tipo: r.voce && r.voce.tipo, nessuna: !!(r.esito && r.esito.output && r.esito.output.nessuna), guardata, tTot: Date.now() - t0 });
    }
    return out;
  }, ACCESA);
  const mancate = esiti.filter((e) => e.tipo !== 'schermo' || !e.guardata || !e.guardata.executed);
  console.log('scelta ms max', Math.max(...esiti.map((e) => e.tScelta)), 'tot ms max', Math.max(...esiti.map((e) => e.tTot)));
  expect(mancate, JSON.stringify(mancate.slice(0, 5))).toEqual([]);
  expect(Math.max(...esiti.map((e) => e.tScelta))).toBeLessThan(1500);
});

test('un\'altra app vera aperta accanto si trova per nome, anche richiesta più volte', async ({ app }) => {
  test.setTimeout(180_000);
  const r = await app.evaluate(async (_e, settings) => {
    const { spawn } = require('node:child_process');
    let figlio;
    try { figlio = spawn('xterm', ['-T', 'Prova Ottosette Ottootto', '-e', 'sleep 120'], { env: process.env, stdio: 'ignore' }); } catch (e) { return { manca: String(e) }; }
    await new Promise((ok) => setTimeout(ok, 2500));
    const S = globalThis.SN_SCHERMO;
    const out = [];
    try {
      for (let i = 0; i < 30; i++) {
        const t0 = Date.now();
        const p = await S.prepara({ finestra: 'Prova Ottosette Ottootto' }, { settings, chiave: `x${i}` });
        out.push({ trovata: !!(p.voce && p.voce.tipo === 'finestra' && !p.voce.filo), ms: Date.now() - t0 });
      }
      const elenco = await S.elenca();
      return { out, nomi: elenco.voci.map((v) => v.nome) };
    } finally { try { figlio.kill(); } catch (_) {} }
  }, ACCESA);
  console.log(JSON.stringify(r).slice(0, 800));
  test.skip(!!r.manca || !r.nomi.some((n) => /Ottosette/.test(n)), 'il sistema non elenca la finestra di xterm in questo ambiente');
  expect(r.out.filter((x) => !x.trovata).length).toBe(0);
});
