// I divisori delle colonne di Gestione e del deck builder stanno in un posto solo (SN_PANE_LAYOUT.colonne, #634):
// coi numeri di ciascuna pagina devono dare le stesse larghezze di quando ognuna aveva la sua copia. Il DOM è finto:
// eventi, misura della griglia e chrome.storage, niente Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'paneLayout.js'));
const PL = globalThis.SN_PANE_LAYOUT;

// I numeri delle due pagine, come li passano.
const GESTIONE = {
  chiave: 'manageUi', predefinite: { leftW: 220, rightW: 280 }, minimi: { leftW: 150, rightW: 180 },
  minCentro: 320, divisore: 12, presa: { leftW: 6, rightW: 6 }, classeTrascina: 'mg-divider--dragging',
  tastiera: { passo: 16 },
};
const DECKS = {
  chiave: 'decksUi', predefinite: { leftW: 340, rightW: 340, module: 'default' }, minimi: { leftW: 260, rightW: 280 },
  minCentro: 260, divisore: 6, presa: { leftW: 0, rightW: 6 }, classeTrascina: 'dragging',
};

// Le copie di prima, riga per riga: il riferimento contro cui si misura quella condivisa.
function primaGestione(prop, w, larghezza, layout) {
  const min = { leftW: 150, rightW: 180 };
  const other = prop === 'leftW' ? layout.rightW : layout.leftW;
  const maxW = Math.max(min[prop], larghezza - 12 * 2 - other - 320);
  return Math.min(maxW, Math.max(min[prop], Math.round(w)));
}
function primaDecks(prop, w, larghezza, layout) {
  const min = { leftW: 260, rightW: 280 };
  const other = prop === 'leftW' ? layout.rightW : layout.leftW;
  const maxW = Math.max(min[prop], larghezza - 12 - other - 260);
  return Math.min(maxW, Math.max(min[prop], Math.round(w)));
}

function elemento() {
  const ascolti = {};
  const classi = new Set();
  return {
    ascolti, classi,
    addEventListener(t, f) { (ascolti[t] ||= []).push(f); },
    classList: { add: (c) => classi.add(c), remove: (c) => classi.delete(c) },
    emetti(t, e) { for (const f of ascolti[t] || []) f({ preventDefault() {}, button: 0, ...e }); },
  };
}

function ambiente(larghezza, salvato) {
  const doc = elemento();
  doc.removeEventListener = (t, f) => { doc.ascolti[t] = (doc.ascolti[t] || []).filter((x) => x !== f); };
  doc.body = { style: {} };
  const scritti = [];
  globalThis.document = doc;
  globalThis.chrome = {
    storage: { local: {
      get: async (k) => (salvato ? { [k]: salvato } : {}),
      set: (o) => { scritti.push(JSON.parse(JSON.stringify(o))); return Promise.resolve(); },
    } },
  };
  const griglia = { clientWidth: larghezza, style: {}, getBoundingClientRect: () => ({ left: 0, right: larghezza, width: larghezza }) };
  return { doc, griglia, scritti };
}

function trascina(env, divisore, daX, aX) {
  divisore.emetti('mousedown', { clientX: daX });
  env.doc.emetti('mousemove', { clientX: aX });
  env.doc.emetti('mouseup', {});
}

test('la larghezza ristretta ai minimi è quella di prima, per Gestione e per Decks', () => {
  for (const larghezza of [500, 900, 1280, 1600, 2400]) {
    for (const w of [-50, 0, 100, 150, 179, 260, 300, 455.4, 455.6, 900, 5000]) {
      for (const prop of ['leftW', 'rightW']) {
        const lg = { leftW: 220, rightW: 280 };
        assert.equal(PL.larghezzaColonna({ prop, w, griglia: larghezza, layout: lg, minimi: GESTIONE.minimi, divisore: 12, minCentro: 320 }),
          primaGestione(prop, w, larghezza, lg), `Gestione ${prop} ${w} su ${larghezza}`);
        const ld = { leftW: 340, rightW: 340 };
        assert.equal(PL.larghezzaColonna({ prop, w, griglia: larghezza, layout: ld, minimi: DECKS.minimi, divisore: 6, minCentro: 260 }),
          primaDecks(prop, w, larghezza, ld), `Decks ${prop} ${w} su ${larghezza}`);
      }
    }
  }
});

test('il passo dei tasti: 16 px, speculare sulla colonna destra, niente per gli altri tasti', () => {
  assert.equal(PL.passoTasto('leftW', 'ArrowRight', 16), 16);
  assert.equal(PL.passoTasto('leftW', 'ArrowLeft', 16), -16);
  assert.equal(PL.passoTasto('rightW', 'ArrowLeft', 16), 16);
  assert.equal(PL.passoTasto('rightW', 'ArrowRight', 16), -16);
  assert.equal(PL.passoTasto('leftW', 'Enter', 16), 0);
});

test('Gestione: trascinare, le frecce, Home, il doppio clic e il menu danno le misure di prima e le salvano', async () => {
  const env = ambiente(1400);
  const sx = elemento();
  const dx = elemento();
  let voci = null;
  const c = PL.colonne({ ...GESTIONE, griglia: env.griglia, menu: (x, y, v) => { voci = v; } });
  c.collegaDivisori(sx, dx);
  await c.carica();
  assert.equal(env.griglia.style.gridTemplateColumns, '220px 12px minmax(0, 1fr) 12px 280px');

  trascina(env, sx, 220, 400);
  assert.equal(c.layout.leftW, primaGestione('leftW', 400 - 6, 1400, { leftW: 220, rightW: 280 }));
  assert.equal(env.griglia.style.gridTemplateColumns, '394px 12px minmax(0, 1fr) 12px 280px');
  assert.deepEqual(env.scritti.at(-1), { manageUi: { leftW: 394, rightW: 280 } });
  assert.equal(sx.classi.size, 0, 'finito il trascinamento la classe se ne va');
  assert.equal(env.doc.body.style.cursor, '');

  // Oltre lo spazio: si ferma dove il dettaglio tiene i suoi 320 px.
  trascina(env, dx, 1100, 100);
  assert.equal(c.layout.rightW, primaGestione('rightW', 1400 - 100 - 6, 1400, { leftW: 394, rightW: 280 }));

  dx.emetti('keydown', { key: 'ArrowLeft' });
  assert.equal(c.layout.rightW, primaGestione('rightW', 662 + 16, 1400, { leftW: 394, rightW: 662 }));
  sx.emetti('keydown', { key: 'ArrowLeft' });
  assert.equal(c.layout.leftW, 378);
  sx.emetti('keydown', { key: 'Home' });
  assert.equal(c.layout.leftW, 220);
  dx.emetti('dblclick', {});
  assert.equal(c.layout.rightW, 280);

  sx.emetti('keydown', { key: 'ArrowRight' });
  dx.emetti('keydown', { key: 'ArrowLeft' });
  sx.emetti('contextmenu', { clientX: 1, clientY: 1 });
  assert.equal(voci.length, 2);
  voci[1].azione();
  assert.deepEqual({ ...c.layout }, { leftW: 220, rightW: 280 });
  assert.deepEqual(env.scritti.at(-1), { manageUi: { leftW: 220, rightW: 280 } });
});

test('Gestione: le preferenze salvate si rileggono uguali, quelle illeggibili tornano alla misura iniziale', async () => {
  const env = ambiente(1400, { leftW: 300, rightW: 100 });
  const c = PL.colonne({ ...GESTIONE, griglia: env.griglia });
  await c.carica();
  assert.deepEqual({ ...c.layout }, { leftW: 300, rightW: 180 });
  const env2 = ambiente(1400, { leftW: 'x' });
  const c2 = PL.colonne({ ...GESTIONE, griglia: env2.griglia });
  await c2.carica();
  assert.deepEqual({ ...c2.layout }, { leftW: 220, rightW: 280 });
});

test('Decks: trascina coi suoi numeri, tiene il modulo nella stessa chiave e non ha tasti né doppio clic', async () => {
  const env = ambiente(1600, { leftW: 400, rightW: 350, module: 'opinion' });
  const sx = elemento();
  const dx = elemento();
  const c = PL.colonne({ ...DECKS, griglia: env.griglia, leggiAltro: (s, l) => { if (s.module === 'opinion') l.module = s.module; } });
  c.collegaDivisori(sx, dx);
  await c.carica();
  assert.deepEqual({ ...c.layout }, { leftW: 400, rightW: 350, module: 'opinion' });
  assert.equal(env.griglia.style.gridTemplateColumns, '400px 6px minmax(0, 1fr) 6px 350px');

  trascina(env, dx, 1250, 1000);
  assert.equal(c.layout.rightW, primaDecks('rightW', 1600 - 1000 - 6, 1600, { leftW: 400, rightW: 350 }));
  trascina(env, sx, 400, 2000);
  assert.equal(c.layout.leftW, primaDecks('leftW', 2000, 1600, { leftW: 400, rightW: 594 }));
  assert.deepEqual(env.scritti.at(-1), { decksUi: { leftW: c.layout.leftW, rightW: 594, module: 'opinion' } });
  assert.equal(sx.ascolti.keydown, undefined);
  assert.equal(sx.ascolti.dblclick, undefined);
  assert.equal(sx.ascolti.contextmenu, undefined);
});

test('una griglia nascosta si misura sulla riserva della pagina, o non si adatta', async () => {
  const env = ambiente(0);
  const c = PL.colonne({ ...DECKS, griglia: env.griglia, larghezzaDiRiserva: () => 700 });
  await c.carica();
  const { left, right } = PL.fitWidths({ avail: 700, gutters: 12, left: 340, right: 340, minLeft: 260, minRight: 280, minCenter: 260 });
  assert.equal(env.griglia.style.gridTemplateColumns, PL.colonneGriglia(left, right, 6));
  const c2 = PL.colonne({ ...GESTIONE, griglia: env.griglia });
  await c2.carica();
  assert.equal(env.griglia.style.gridTemplateColumns, '220px 12px minmax(0, 1fr) 12px 280px');
});

test('il tasto destro del mouse non trascina', () => {
  const env = ambiente(1400);
  const sx = elemento();
  const c = PL.colonne({ ...GESTIONE, griglia: env.griglia });
  c.collegaDivisori(sx, null);
  sx.emetti('mousedown', { button: 2 });
  assert.equal(env.doc.ascolti.mousemove, undefined);
  delete globalThis.document;
  delete globalThis.chrome;
});
