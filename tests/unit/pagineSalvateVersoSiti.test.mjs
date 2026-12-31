// #589.12 — l'elenco «salva per dopo» e le sue tolte di recente (indirizzi, titoli, miniature) non escono verso un sito,
// da nessun canale di handlers/pages.js né dal messaggio della home, dallo stato o dalla chat di Filo; le pagine di Filo lo
// leggono intero. Ogni handler nuovo di pages.js passa da qui da solo: chi risponde a un sito con una voce intera diventa rosso.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'messages.js'));
const MSG = globalThis.SN_MSG.MSG;

const MINIATURA_A = 'data:image/jpeg;base64,TUlOSUFUVVJBLUE=';
const voceA = () => ({
  id: 'a1', url: 'https://banca.example/conto', title: 'Conto della banca', favicon: 'https://banca.example/f.ico',
  thumbnail: MINIATURA_A, savedAt: '2026-10-03T10:00:00.000Z', category: 'Finanza', categoryId: 'c1',
});

function montaHandler() {
  const stato = { pagine: [voceA()], tolte: [{ ...voceA(), id: 't1', toltaAt: '2026-10-04T10:00:00.000Z' }] };
  globalThis.SN_SAVED_PAGES = {
    list: async () => stato.pagine,
    listaTolte: async () => stato.tolte,
    save: async (p) => {
      const ex = stato.pagine.find((x) => x.url === p.url);
      if (ex) { ex.title = p.title || ex.title; return ex; }
      const e = { id: 'n' + stato.pagine.length, url: p.url, title: p.title || p.url, thumbnail: '' };
      stato.pagine.unshift(e);
      return e;
    },
    setThumbnail: async (id, t) => { const e = stato.pagine.find((x) => x.id === id); if (e) e.thumbnail = t; return e || null; },
    remove: async (id) => (stato.pagine = stato.pagine.filter((x) => x.id !== id)),
    rimetti: async (id) => {
      const t = stato.tolte.find((x) => x.id === id);
      if (!t) return { pages: stato.pagine, entry: null };
      stato.tolte = stato.tolte.filter((x) => x.id !== id);
      stato.pagine.unshift(t);
      return { pages: stato.pagine, entry: t };
    },
    dimentica: async (id) => { stato.tolte = stato.tolte.filter((x) => x.id !== id); return { ok: true, tolte: stato.tolte }; },
    consume: async (id) => (stato.pagine = stato.pagine.filter((x) => x.id !== id)),
  };
  const registro = new Map();
  const percorso = join(ROOT, 'src', 'main', 'services', 'handlers', 'pages.js');
  delete require.cache[percorso];
  require(percorso)((t, fn) => registro.set(t, fn), { MSG });
  return { stato, registro };
}

// Cattura finta: piccola e già nel formato che la miniatura accetta.
const catturaFinta = { isEmpty: () => false, getSize: () => ({ width: 8, height: 6 }), toJPEG: () => Buffer.from('MINIATURA-B') };
const SITO_B = 'https://sito-b.example/pagina';
const paginaB = { capturePage: async () => catturaFinta };
const daSitoB = {
  tab: { id: 7, url: SITO_B }, url: SITO_B, wc: paginaB,
  win: { _filoTabs: { tabs: [{ id: 7, view: { webContents: paginaB } }] } },
};
const DA_FILO = { tab: { id: 1, url: 'filo://newtab/' }, url: 'filo://newtab/' };
// Tutto ciò che un sito potrebbe mandare per far parlare un handler della voce A.
const richiestaDelSito = {
  id: 'a1', pageId: 'a1',
  page: { url: 'https://banca.example/conto', title: '' }, url: 'https://banca.example/conto', title: '',
};

test('nessun canale delle pagine salvate risponde a un sito con indirizzo, titolo o miniatura di una voce', async () => {
  const { registro } = montaHandler();
  const tipi = [...registro.keys()].filter((t) => t !== MSG.SHORTCUT_RECEIPT);
  assert.ok(tipi.includes(MSG.GET_SAVED_PAGES) && tipi.includes(MSG.GET_PAGINE_TOLTE), 'il registro non ha montato gli handler');
  for (const tipo of tipi) {
    const { registro: r } = montaHandler();
    const risposta = JSON.stringify(await r.get(tipo)({ type: tipo, ...richiestaDelSito }, daSitoB, SITO_B) ?? null);
    assert.ok(!risposta.includes('TUlOSUFUVVJBLUE'), `${tipo} dà a un sito la miniatura di un altro: ${risposta.slice(0, 160)}`);
    assert.ok(!risposta.includes('data:image'), `${tipo} dà a un sito una miniatura: ${risposta.slice(0, 160)}`);
    assert.ok(!risposta.includes('Conto della banca'), `${tipo} dà a un sito il titolo di una voce: ${risposta.slice(0, 160)}`);
    assert.ok(!risposta.includes('banca.example'), `${tipo} dà a un sito l'indirizzo di una voce: ${risposta.slice(0, 160)}`);
  }
});

test('un sito non toglie, non rimette e non cancella le voci salvate né le tolte', async () => {
  for (const tipo of [MSG.REMOVE_SAVED_PAGE, MSG.RESTORE_SAVED_PAGE, MSG.CONSUME_SAVED_PAGE, MSG.APRI_PAGINA_SALVATA, MSG.DIMENTICA_PAGINA_TOLTA]) {
    const { stato, registro } = montaHandler();
    const r = await registro.get(tipo)({ type: tipo, ...richiestaDelSito, id: tipo === MSG.REMOVE_SAVED_PAGE ? 'a1' : 't1' }, daSitoB, SITO_B);
    assert.deepEqual(r, { ok: false, error: 'forbidden' }, tipo);
    assert.equal(stato.pagine.length, 1, tipo);
    assert.equal(stato.tolte.length, 1, tipo);
  }
});

test('il salvataggio da un sito risponde col solo id, quello che la conferma e la miniatura usano', async () => {
  const { registro, stato } = montaHandler();
  const r = await registro.get(MSG.SAVE_PAGE)({ type: MSG.SAVE_PAGE, page: { url: SITO_B, title: 'Pagina B' } }, daSitoB, SITO_B);
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.entry).sort(), ['id']);
  const t = await registro.get(MSG.SET_SAVED_PAGE_THUMB)({ type: MSG.SET_SAVED_PAGE_THUMB, id: r.entry.id }, daSitoB, SITO_B);
  assert.equal(t.ok, true);
  assert.ok(stato.pagine.find((p) => p.id === r.entry.id).thumbnail.startsWith('data:image/jpeg;base64,'), 'la miniatura non è stata salvata');
  assert.ok(!JSON.stringify(t).includes('data:image'));
  // #1527 — la miniatura un sito la mette solo sulle voci che ha appena salvato lui.
  const altrui = await registro.get(MSG.SET_SAVED_PAGE_THUMB)({ type: MSG.SET_SAVED_PAGE_THUMB, id: 'a1' }, daSitoB, SITO_B);
  assert.equal(altrui.ok, false);
  assert.equal(stato.pagine.find((p) => p.id === 'a1').thumbnail, MINIATURA_A, 'la miniatura di una voce altrui resta');
});

test('le pagine di Filo leggono l\'elenco intero, miniature comprese', async () => {
  const { registro } = montaHandler();
  const elenco = await registro.get(MSG.GET_SAVED_PAGES)({ type: MSG.GET_SAVED_PAGES }, DA_FILO, 'filo://newtab/');
  assert.equal(elenco.ok, true);
  assert.equal(elenco.pages[0].thumbnail, MINIATURA_A);
  assert.equal(elenco.pages[0].title, 'Conto della banca');
  const tolte = await registro.get(MSG.GET_PAGINE_TOLTE)({ type: MSG.GET_PAGINE_TOLTE }, DA_FILO, 'filo://home/home.html');
  assert.equal(tolte.tolte[0].thumbnail, MINIATURA_A);
  const via = await registro.get(MSG.REMOVE_SAVED_PAGE)({ type: MSG.REMOVE_SAVED_PAGE, id: 'a1' }, DA_FILO, 'filo://newtab/');
  assert.deepEqual(via, { ok: true, pages: [] });
});

test('il messaggio della home, che mette in fila le pagine salvate, si chiede solo da una pagina di Filo', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'filo.js'), 'utf8');
  const corpo = src.slice(src.indexOf('on(MSG.FILO_GENERATE_DASHBOARD'), src.indexOf('handleFiloGenerateDashboard('));
  assert.match(corpo, /if \(!isFilo\(origin\)\) return \{[^}]*forbidden/, 'FILO_GENERATE_DASHBOARD risponde anche a un sito');
});

test('lo stato di Filo, che contiene il messaggio della home e le schede aperte, si chiede solo da una pagina di Filo', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'filo.js'), 'utf8');
  const inizio = src.indexOf('on(MSG.FILO_GET_STATE');
  const corpo = src.slice(inizio, src.indexOf('FiloState.assemble(', inizio));
  assert.match(corpo, /if \(!isFilo\(origin\)\) return \{[^}]*forbidden/, 'FILO_GET_STATE risponde anche a un sito');
});

test('la chat di Filo, che ha davanti lo stato intero, e memoria, timer e notifiche rispondono solo alle pagine di Filo', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'filo.js'), 'utf8');
  const tipi = ['FILO_CHAT', 'FILO_GET_MEMORY', 'FILO_GET_TIMERS', 'FILO_ADD_TIMER', 'FILO_DELETE_TIMER', 'FILO_RESTORE_TIMER', 'FILO_PAUSE_TIMER',
    'FILO_RESUME_TIMER', 'FILO_STOP_TIMER_ALARM', 'FILO_SNOOZE_TIMER', 'FILO_REPEAT_TIMER', 'FILO_GET_NOTIFICATIONS', 'FILO_DISMISS_NOTIFICATION', 'FILO_INSTALLA_AGGIORNAMENTO'];
  for (const t of tipi) assert.match(src, new RegExp(`on\\(MSG\\.${t}, soloFilo\\(`), `${t} risponde anche a un sito`);
  assert.match(src, /const soloFilo = \(fn\) => \(msg, sender, origin\) => \(\s*isFilo\(origin\) \? fn\(/);
});
