// #2406 giro 2 — «Annulla» su un cambio di un programma solo lo rimette com'era. Sulla porta vera (comandiSistema.js) con
// un computer finto: non serve aprire Filo.
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);
require('../../../src/shared/contenutoEsterno.js');
require('../../../src/shared/sistema.js');
const C = require('../../../src/main/services/comandiSistema.js');
const Schede = require('../../../src/main/services/audioSchede.js');

let s;
test.beforeEach(() => {
  s = { pid: 7, id: 'vlc', nome: 'VLC', volume: 70, muto: false, attivo: true, uscita: 'u1', fissata: null, flussi: [4] };
  Schede._perProve.usaFinestre(() => []);
  C._perProve.usaComputer({
    audioElenco: async () => ({ ok: true, porta: true, uscite: [{ id: 'u1', nome: 'Casse', attuale: true }], ingressi: [], sessioni: [{ ...s }] }),
    // Come pactl: un suono finito non risponde più al suo numero, e alzare toglie il muto come fa Windows.
    audioProgramma: async (p) => {
      if (p.flussi && !p.flussi.includes(s.flussi[0])) return { ok: false, errore: 'programma-muto' };
      const prima = s.volume;
      if (p.livello != null) { s.volume = p.livello; if (p.livello > 0 && p.muto == null) s.muto = false; }
      if (p.muto != null) s.muto = p.muto;
      return { ok: true, volume: s.volume, muto: s.muto, prima };
    },
  });
});
test.afterAll(() => C._perProve.usaComputer(null));
const comanda = (q) => C.comanda({ cosa: 'volume', ...q });

test('r3 su Linux «Annulla» funziona anche dopo il brano seguente, che è un suono nuovo dello stesso programma', async () => {
  test.skip(process.platform !== 'linux', 'i numeri dei suoni li ha solo Linux');
  const r = await comanda({ programma: 'vlc', livello: 20 });
  expect(r.volume).toBe(20);
  s.flussi = [9];
  const torna = await comanda({ ...r.annulla });
  expect([torna.ok, torna.frase || '', s.volume]).toEqual([true, '', 70]);
});

test('r3 «alza VLC al 90» su un programma in muto, annullato, torna in muto', async () => {
  s.muto = true;
  const r = await comanda({ programma: 'vlc', livello: 90 });
  expect([r.ok, s.muto]).toEqual([true, false]);
  await comanda({ ...r.annulla });
  expect([s.volume, s.muto]).toEqual([70, true]);
});

test('r3 «metti muto VLC» quando era già in muto, annullato, non gli ridà la voce', async () => {
  s.muto = true;
  const r = await comanda({ programma: 'vlc', muto: true });
  if (r.annulla) await comanda({ ...r.annulla });
  expect(s.muto).toBe(true);
});

// Il computer con due uscite: `ora` è quella in uso, `livello` il suo volume.
function dueUscite() {
  const pc = { ora: 'u1', livello: 80, muto: false };
  C._perProve.usaComputer({
    audioElenco: async () => ({ ok: true, porta: true, ingressi: [], sessioni: [], uscite: [{ id: 'u1', nome: 'Casse' }, { id: 'u2', nome: 'Televisore' }].map((u) => ({ ...u, attuale: u.id === pc.ora })) }),
    audioUscita: async (p) => { pc.ora = p.uscita; return { ok: true }; },
    volume: async (p) => {
      const prima = pc.livello;
      if (p.livello != null) pc.livello = p.livello;
      return { ok: true, volume: pc.livello, muto: pc.muto, prima };
    },
  });
  return pc;
}

test('r3 «audio sul televisore al 30%», annullato, rimette l\'uscita e anche il volume', async () => {
  const pc = dueUscite();
  const r = await comanda({ uscita: 'televisore', livello: 30 });
  expect([r.ok, pc.ora, pc.livello]).toEqual([true, 'u2', 30]);
  await comanda({ ...r.annulla });
  expect([pc.ora, pc.livello]).toEqual(['u1', 80]);
});

test('r3 «audio sulle casse al 30%» quando esce già da lì cambia il volume: non risulta «già così», che toglie «Annulla» dalla riga', async () => {
  const pc = dueUscite();
  const r = await comanda({ uscita: 'casse', livello: 30 });
  expect([r.ok, pc.livello]).toEqual([true, 30]);
  expect(!!r.gia).toBe(false);
});
