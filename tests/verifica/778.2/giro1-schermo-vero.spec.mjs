// #778.2 giro 1 — col sistema vero del contenitore (X11 senza window manager): «guarda lo schermo» sessanta volte di
// fila trova lo schermo ogni volta e lo cattura, senza le attese delle riprove. Più un'altra app vera (xterm), se c'è.
import { test, expect } from '../../fixtures/electron.mjs';
import { spawn } from 'node:child_process';

const ACCESA = { schermo: { guarda: true } };

test('misura: quanto rispondono il sistema e le sue richieste, chiesti da soli e insieme', async ({ app }) => {
  test.setTimeout(240_000);
  const m = await app.evaluate(async ({ desktopCapturer }) => {
    const prova = async (types) => {
      const t0 = Date.now();
      const l = await desktopCapturer.getSources({ types, thumbnailSize: { width: 0, height: 0 } });
      return { n: l.length, ms: Date.now() - t0 };
    };
    const out = { screen: [], window: [], insieme: [], paralleli: [] };
    for (let i = 0; i < 8; i++) {
      out.screen.push(await prova(['screen']));
      out.window.push(await prova(['window']));
      out.insieme.push(await prova(['window', 'screen']));
      const t0 = Date.now();
      const [s, w] = await Promise.all([prova(['screen']), prova(['window'])]);
      out.paralleli.push({ s: s.n, w: w.n, sMs: s.ms, ms: Date.now() - t0 });
    }
    return out;
  });
  console.log(JSON.stringify(m));
});

test('sessanta richieste di fila: lo schermo intero si sceglie e si guarda ogni volta, in fretta', async ({ app }) => {
  test.setTimeout(260_000);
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
  console.log('scelta ms: mediana', tempi[30], 'max', tempi[59]);
  const mancate = esiti.filter((e) => e.tipo !== 'schermo' || e.errore);
  expect(mancate, JSON.stringify(mancate.slice(0, 5))).toEqual([]);
  expect(tempi[30], 'mediana dell\'attesa prima del riquadro di OK').toBeLessThan(1000);
});

test('un\'altra app vera aperta accanto si trova per nome, anche richiesta più volte', async ({ app }) => {
  test.setTimeout(180_000);
  let figlio;
  try { figlio = spawn('xterm', ['-T', 'Prova Ottosette Ottootto', '-e', 'sleep 150'], { env: process.env, stdio: 'ignore' }); } catch (_) { figlio = null; }
  try {
    await new Promise((ok) => setTimeout(ok, 2500));
    const r = await app.evaluate(async (_e, settings) => {
      const S = globalThis.SN_SCHERMO;
      const out = [];
      for (let i = 0; i < 20; i++) {
        const t0 = Date.now();
        const p = await S.prepara({ finestra: 'Prova Ottosette Ottootto' }, { settings, chiave: `x${i}` });
        out.push({ trovata: !!(p.voce && p.voce.tipo === 'finestra' && !p.voce.filo), ms: Date.now() - t0 });
      }
      const elenco = await S.elenca();
      return { out, nomi: elenco.voci.map((v) => v.nome) };
    }, ACCESA);
    console.log(JSON.stringify(r).slice(0, 1200));
    test.skip(!figlio || !r.nomi.some((n) => /Ottosette/.test(n)), 'il sistema non elenca la finestra di xterm in questo ambiente');
    expect(r.out.filter((x) => !x.trovata).length).toBe(0);
  } finally { try { figlio && figlio.kill(); } catch (_) {} }
});
