// #2389 — la regia dell'editor che nasce dal campo: la bozza la prende una volta sola l'editor preparato per lei, una
// bozza non presa torna nel campo invece di sparire, l'editor viene davanti solo se la home è ancora davanti, e la home
// sa se torna dall'editor. Con schede finte: il main vero lo prova tests/editor-dal-campo.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { sorgenteSchede } from '../helpers/sorgenteSchede.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'messages.js'));
const D = require(join(ROOT, 'src', 'main', 'services', 'editorDalCampo.js'));
const { MSG } = globalThis.SN_MSG;
const pulisci = () => { for (const a of D._attese.values()) clearTimeout(a.timer); D._attese.clear(); };

function wc() { return { mandati: [], send(_c, m) { this.mandati.push(m); }, isDestroyed: () => false }; }
function schede() {
  const home = { id: 'h', url: 'filo://newtab/', view: { webContents: wc() } };
  const t = {
    tabs: [home], activeId: 'h', sotto: null, attivate: [],
    openTab(url) { const x = { id: `e${this.tabs.length}`, url, view: { webContents: wc(), setBackgroundColor(c) { this.fondo = c; } } }; this.tabs.push(x); return x.id; },
    navigate(id, url) { this.tabs.find((x) => x.id === id).url = url; },
    arrivoSotto(id) { this.sotto = id; },
    fineArrivo(id) { if (this.sotto === id) this.sotto = null; },
    activate(id) { this.activeId = id; this.attivate.push(id); },
  };
  return { t, home };
}

test('la bozza la prende una volta sola l\'editor preparato, poi l\'editor viene davanti quando il velo è arrivato', () => {
  const { t, home } = schede();
  const r = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'Caro condominio,', sfondo: 'rgb(248, 246, 240)', velo: true });
  assert.equal(r.ok, true);
  const editor = t.tabs.find((x) => x.url.startsWith('filo://editor/'));
  assert.equal(editor.url, `filo://editor/editor.html?bozza=${r.id}`);
  assert.equal(t.sotto, editor.id);
  assert.equal(editor.view.fondo, 'rgb(248, 246, 240)');
  assert.deepEqual(D.prendi(r.id, home), { ok: false }, 'un\'altra scheda non la prende');
  assert.deepEqual(D.prendi(r.id, editor), { ok: true, testo: 'Caro condominio,' });
  assert.deepEqual(D.prendi(r.id, editor), { ok: false }, 'una volta sola');
  D.editorPronto(r.id, editor, { testo: { left: 88, top: 32, width: 720, height: 27 }, font: { size: 16, colore: 'rgb(1, 2, 3)' }, vw: 1280, vh: 800, sfondo: 'javascript:x' });
  const arrivo = home.view.webContents.mandati.find((m) => m.type === MSG.EDITOR_ARRIVO);
  assert.equal(arrivo.geometria.testo.left, 88);
  assert.equal(arrivo.geometria.sfondo, '', 'un colore non valido non passa');
  assert.deepEqual(t.attivate, [], 'aspetta il velo');
  assert.equal(D.veloPronto(r.id, wc()).ok, false, 'lo dice solo la home che l\'ha chiesto');
  D.veloPronto(r.id, home.view.webContents);
  assert.deepEqual(t.attivate, [editor.id]);
  assert.equal(t.sotto, null);
  // Il campo si svuota solo adesso, con l'editor davanti (#2389.1).
  const esito = home.view.webContents.mandati.filter((m) => m.type === MSG.EDITOR_ARRIVO && 'davanti' in m);
  assert.deepEqual(esito, [{ type: MSG.EDITOR_ARRIVO, id: r.id, davanti: true }]);
  pulisci();
});

// #2389.1 — la scheda Editor chiusa nel secondo in cui si prepara: la home lo sa subito, senza attendere i secondi di
// sicurezza, e niente viene portato davanti.
test('l\'editor chiuso mentre arriva: la home toglie il velo subito, e nessuna scheda viene davanti', () => {
  for (const quando of ['prima di prendere la bozza', 'con la bozza presa', 'col velo in corsa']) {
    const { t, home } = schede();
    const r = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'Chiudo a metà', velo: true });
    const editor = t.tabs.find((x) => x.url.startsWith('filo://editor/'));
    if (quando !== 'prima di prendere la bozza') D.prendi(r.id, editor);
    if (quando === 'col velo in corsa') D.editorPronto(r.id, editor, null);
    t.tabs = t.tabs.filter((x) => x !== editor);
    D.schedaChiusa(editor.id);
    const ultimo = home.view.webContents.mandati.at(-1);
    if (quando === 'prima di prendere la bozza') {
      assert.deepEqual({ type: ultimo.type, testo: ultimo.testo }, { type: MSG.EDITOR_BOZZA_RESA, testo: 'Chiudo a metà' }, quando);
    } else {
      assert.deepEqual(ultimo, { type: MSG.EDITOR_ARRIVO, id: r.id, davanti: false }, quando);
    }
    assert.deepEqual(t.attivate, [], quando);
    assert.equal(t.sotto, null, quando);
    assert.equal(D._attese.size, 0, quando);
  }
  pulisci();
});

test('la chiusura di un\'altra scheda non tocca l\'editor che arriva', () => {
  const { t, home } = schede();
  const r = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'x', velo: true });
  D.schedaChiusa('un-altra');
  assert.equal(D._attese.has(r.id), true);
  pulisci();
});

// #2389.1 — la durata del velo arriva a 10 s dalle Preferenze: la rete di sicurezza non porta l'editor davanti a metà.
test('un velo lungo non viene interrotto dalla rete di sicurezza', (c) => {
  c.mock.timers.enable({ apis: ['setTimeout'] });
  const { t, home } = schede();
  const r = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'x', velo: 8000 });
  const editor = t.tabs.find((x) => x.url.startsWith('filo://editor/'));
  D.prendi(r.id, editor);
  D.editorPronto(r.id, editor, null);
  c.mock.timers.tick(7900);
  assert.deepEqual(t.attivate, [], 'il velo corre ancora');
  D.veloPronto(r.id, home.view.webContents);
  assert.deepEqual(t.attivate, [editor.id]);
  const r2 = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'y', velo: 'tanto' });
  D.prendi(r2.id, editor);
  t.activeId = 'h';
  D.editorPronto(r2.id, editor, null);
  assert.deepEqual(t.attivate, [editor.id, editor.id], 'un velo non valido vale nessun velo');
  c.mock.timers.reset();
  pulisci();
});

// Una proprietà col nome di un metodo lo oscura: con `this._inArrivo = id` (#2389) la cronologia delle schede si
// rompeva dopo il primo editor nato dal campo.
test('in TabManager nessuna proprietà prende il nome di un metodo', () => {
  const s = sorgenteSchede();
  const PAROLE = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return']);
  const metodi = new Set([...s.matchAll(/^ {2}(?:async |static |get |set )?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/gm)].map((m) => m[1]).filter((n) => !PAROLE.has(n)));
  const scritte = [...s.matchAll(/this\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)].map((m) => m[1]);
  assert.ok(metodi.has('closeTab') && metodi.has('activate') && metodi.size > 50, 'la lettura dei metodi non trova più niente');
  assert.deepEqual([...new Set(scritte.filter((n) => metodi.has(n)))], []);
});

test('senza velo l\'editor viene davanti appena ha disegnato; un editor non ancora caricato si rinaviga', () => {
  const { t, home } = schede();
  t.openTab('filo://editor/editor.html?file=a');
  const r = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'x', velo: false });
  assert.equal(t.tabs.filter((x) => x.url.startsWith('filo://editor/')).length, 1);
  const editor = t.tabs.find((x) => x.url.startsWith('filo://editor/'));
  assert.equal(editor.url, `filo://editor/editor.html?bozza=${r.id}`);
  D.prendi(r.id, editor);
  D.editorPronto(r.id, editor, null);
  assert.deepEqual(t.attivate, [editor.id]);
  pulisci();
});

// #1435 — la vista codice sta anche lei sotto filo://editor/: la bozza va al foglio, il file di codice resta com'è.
test('una scheda della vista codice non prende la bozza: nasce un foglio', () => {
  const { t, home } = schede();
  const id = t.openTab('filo://editor/codice.html?f=x');
  const codice = t.tabs.find((x) => x.id === id);
  Object.assign(codice.view.webContents, { getURL: () => 'filo://editor/codice.html?f=x', isLoading: () => false });
  const r = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'Caro condominio,', velo: false });
  assert.equal(r.ok, true);
  assert.equal(codice.url, 'filo://editor/codice.html?f=x');
  assert.deepEqual(codice.view.webContents.mandati, []);
  assert.ok(t.tabs.some((x) => x.url === `filo://editor/editor.html?bozza=${r.id}`));
  D.schedaDavanti(codice, home);
  assert.equal(home.view.webContents.mandati.at(-1).daEditor, false, 'tornando da un file di codice la home non si restringe nell\'editor');
  pulisci();
});

test('un editor già caricato prende la bozza dove sta, senza ricaricarsi', () => {
  const { t, home } = schede();
  const id = t.openTab('filo://editor/editor.html?file=a');
  const editor = t.tabs.find((x) => x.id === id);
  Object.assign(editor.view.webContents, { getURL: () => 'filo://editor/editor.html?file=a', isLoading: () => false });
  const r = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'x', velo: false });
  assert.equal(editor.url, 'filo://editor/editor.html?file=a');
  assert.deepEqual(editor.view.webContents.mandati, [{ type: MSG.EDITOR_BOZZA, id: r.id }]);
  assert.equal(t.sotto, editor.id);
  pulisci();
});

test('una bozza mai presa torna nel campo, e una home lasciata non si vede strappare via', async (c) => {
  c.mock.timers.enable({ apis: ['setTimeout'] });
  const { t, home } = schede();
  const r = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'Caro condominio,', velo: true });
  c.mock.timers.tick(10_000);
  const resa = home.view.webContents.mandati.find((m) => m.type === MSG.EDITOR_BOZZA_RESA);
  assert.deepEqual({ id: resa.id, testo: resa.testo }, { id: r.id, testo: 'Caro condominio,' });
  assert.deepEqual(t.attivate, []);

  const r2 = D.consegna({ tabs: t, homeTab: home, homeWc: home.view.webContents, testo: 'altro', velo: false });
  const editor = t.tabs.find((x) => x.url.startsWith('filo://editor/'));
  D.prendi(r2.id, editor);
  t.activeId = 'altrove';
  D.editorPronto(r2.id, editor, null);
  assert.deepEqual(t.attivate, []);
  c.mock.timers.reset();
  pulisci();
});

test('rifiuta il campo vuoto e dice il tetto quando lo supera', () => {
  const { t, home } = schede();
  assert.equal(D.consegna({ tabs: t, homeTab: home, testo: '  \n ' }).ok, false);
  const lungo = D.consegna({ tabs: t, homeTab: home, testo: 'a'.repeat(5_000_001) });
  assert.equal(lungo.ok, false);
  assert.match(lungo.error, /5000001 caratteri/);
});

test('la home che torna davanti sa se arriva dall\'editor', () => {
  const { home } = schede();
  D.schedaDavanti({ url: 'filo://editor/editor.html?file=a' }, home);
  D.schedaDavanti({ url: 'https://esempio.it/' }, home);
  D.schedaDavanti({ url: 'filo://editor/editor.html' }, { url: 'https://esempio.it/', view: { webContents: wc() } });
  const rientri = home.view.webContents.mandati.filter((m) => m.type === MSG.EDITOR_RIENTRO).map((m) => m.daEditor);
  assert.deepEqual(rientri, [true, false]);
});
