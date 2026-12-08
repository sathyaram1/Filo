// #871 — la cronologia di una scheda sopravvive alla vista ricreata: sito → Home → Indietro torna al sito.
// La regola pura; che la barra ci arrivi davvero lo prova tests/barra-laterale.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Storia = require('../../src/main/tabs/storia.js');

const v = (url) => ({ url, titolo: url });
const urls = (lista) => lista.map((x) => x.url);

test('una navigazione nuova fuori dalla vista porta dietro le voci fino alla attiva e toglie il davanti', () => {
  const vista = { voci: [v('https://a/1'), v('https://a/2'), v('https://a/3')], attiva: 1 };
  const s = Storia.conserva({ prima: [v('filo://newtab/')], dopo: [v('https://x/')] }, vista, 'nuova', 'filo://newtab/');
  assert.deepEqual(urls(s.prima), ['filo://newtab/', 'https://a/1', 'https://a/2']);
  assert.deepEqual(s.dopo, []);
});

// #1905.11 — la scheda di un file del computer, chiusa e riaperta, torna alla pagina di prima.
test('le pagine di un file del computer restano nella cronologia della scheda', () => {
  const { voci, attiva } = Storia.vociDellaVista([{ url: 'file:///home/u/a.html', title: 'A' }, { url: 'file:///home/u/b.html', title: 'B' }], 1);
  assert.deepEqual(urls(voci), ['file:///home/u/a.html', 'file:///home/u/b.html']);
  const s = Storia.conserva(null, { voci, attiva }, 'stessa', 'file:///home/u/b.html');
  assert.deepEqual(urls(s.prima), ['file:///home/u/a.html']);
  assert.equal(Storia.salta(s, [v('file:///home/u/b.html')], 'indietro').meta.url, 'file:///home/u/a.html');
  assert.deepEqual(urls(Storia.vociDellaVista([{ url: 'about:blank' }, { url: 'data:text/html,x' }], 1).voci), []);
});

test('la stessa pagina ricreata (proxy, crash) tiene il dietro e il davanti', () => {
  const vista = { voci: [v('https://a/1'), v('https://a/2'), v('https://a/3')], attiva: 1 };
  const s = Storia.conserva(Storia.nuova(), vista, 'stessa', 'https://a/2');
  assert.deepEqual(urls(s.prima), ['https://a/1']);
  assert.deepEqual(urls(s.dopo), ['https://a/3']);
});

test('il ritorno da un salto fermato non lascia la pagina di prima anche dietro', () => {
  const s = Storia.conserva({ prima: [v('https://a/1')], dopo: [] }, { voci: [], attiva: 0 }, 'ritorno', 'https://a/1');
  assert.deepEqual(s.prima, []);
});

test('Indietro fuori dalla vista: la vista intera passa davanti; Avanti la riporta', () => {
  const s0 = { prima: [v('https://a/1'), v('https://a/2')], dopo: [] };
  const vistaHome = [v('filo://newtab/')];
  const indietro = Storia.salta(s0, vistaHome, 'indietro', 0);
  assert.equal(indietro.meta.url, 'https://a/2');
  assert.deepEqual(urls(indietro.storia.prima), ['https://a/1']);
  assert.deepEqual(urls(indietro.storia.dopo), ['filo://newtab/']);
  const avanti = Storia.salta(indietro.storia, [v('https://a/2')], 'avanti', 0);
  assert.equal(avanti.meta.url, 'filo://newtab/');
  assert.deepEqual(urls(avanti.storia.prima), ['https://a/1', 'https://a/2']);
  assert.deepEqual(avanti.storia.dopo, []);
  assert.equal(Storia.salta(avanti.storia, [], 'avanti', 0), null);
});

test('un salto lontano dall\'elenco del tasto destro tiene l\'ordine delle pagine', () => {
  const s0 = { prima: [v('p1'), v('p2'), v('p3')], dopo: [v('d1')] };
  const r = Storia.salta(s0, [v('vista')], 'indietro', 2);
  assert.equal(r.meta.url, 'p1');
  assert.deepEqual(urls(r.storia.dopo), ['p2', 'p3', 'vista', 'd1']);
  const el = Storia.elenco(s0, 'indietro', 4);
  assert.deepEqual(el.map((x) => [x.indice, x.url]), [[-1, 'p3'], [-2, 'p2'], [-3, 'p1']]);
  assert.deepEqual(Storia.fuori(-3, 4), { verso: 'indietro', k: 2 });
  assert.deepEqual(Storia.elenco(s0, 'avanti', 4).map((x) => x.indice), [4]);
  assert.deepEqual(Storia.fuori(4, 4), { verso: 'avanti', k: 0 });
  assert.equal(Storia.fuori(2, 4), null);
});

test('le voci della vista: la pagina d\'errore vale per l\'indirizzo fallito, about:blank e gli schemi non web no', () => {
  const entries = [{ url: 'about:blank' }, { url: 'filo://neterror?u=https://giu' }, { url: 'https://a/', title: 'A' }, { url: 'javascript:alert(1)' }];
  const utente = (u) => (u.startsWith('filo://neterror') ? 'https://giu' : u);
  const r = Storia.vociDellaVista(entries, 2, utente);
  assert.deepEqual(urls(r.voci), ['https://giu', 'https://a/']);
  assert.equal(r.attiva, 1);
});

test('vista caduta (#1868): Ricarica riapre la stessa pagina, Indietro e Avanti le vicine, e la cronologia resta intera', () => {
  const s0 = { prima: [v('filo://newtab/')], dopo: [v('https://x/')] };
  const vista = { voci: [v('https://a/1'), v('https://a/2'), v('https://a/3')], attiva: 1 };
  const ricarica = Storia.daCaduta(s0, vista, 0);
  assert.equal(ricarica.meta.url, 'https://a/2');
  assert.deepEqual(urls(ricarica.storia.prima), ['filo://newtab/', 'https://a/1']);
  assert.deepEqual(urls(ricarica.storia.dopo), ['https://a/3', 'https://x/']);
  const indietro = Storia.daCaduta(s0, vista, -1);
  assert.equal(indietro.meta.url, 'https://a/1');
  assert.deepEqual(urls(indietro.storia.dopo), ['https://a/2', 'https://a/3', 'https://x/']);
  assert.equal(Storia.daCaduta(s0, vista, -2).meta.url, 'filo://newtab/');
  assert.equal(Storia.daCaduta(s0, vista, 2).meta.url, 'https://x/');
  assert.equal(Storia.daCaduta(s0, vista, -3), null);
  assert.equal(Storia.daCaduta(s0, vista, 3), null);
});

test('vista caduta senza voci: sta fra il dietro e il davanti, e Ricarica non ha niente da riaprire', () => {
  const s0 = { prima: [v('https://a/1')], dopo: [v('https://a/2')] };
  const vuota = { voci: [], attiva: 0 };
  assert.equal(Storia.daCaduta(s0, vuota, 0), null);
  assert.equal(Storia.daCaduta(s0, vuota, -1).meta.url, 'https://a/1');
  assert.equal(Storia.daCaduta(s0, vuota, 1).meta.url, 'https://a/2');
  assert.deepEqual(Storia.vociDellaVista([{ url: 'about:blank' }, { url: 'https://a/' }], 1).indici, [1]);
});

test('una pagina nuova nella vista toglie il davanti; un passo chiesto da Filo o dalla pagina no', () => {
  const M = Storia.movimento;
  assert.equal(M({ n: 1, a: 0 }, { n: 2, a: 1 }, false), 'nuova');
  assert.equal(M({ n: 3, a: 0, avanti: 'https://a/b' }, { n: 2, a: 1, url: 'https://a/c' }, false), 'nuova');
  assert.equal(M({ n: 2, a: 0 }, { n: 2, a: 1 }, true), 'storia');
  assert.equal(M({ n: 2, a: 1 }, { n: 2, a: 0 }, false), 'storia', 'Indietro chiesto dalla pagina: resta il davanti');
  assert.equal(M({ n: 2, a: 1 }, { n: 2, a: 1 }, false), null, 'ricarica o sostituzione');
  assert.equal(M(null, { n: 1, a: 0 }, false), null);
  assert.equal(M({ n: 4, a: 0 }, { n: 4, a: 3 }, false), 'storia', 'un salto di più voci avanti');
});

test('#1717.1 una voce avanti chiesta dalla pagina è un passo; una pagina nuova che taglia la sola voce davanti no', () => {
  const prima = { n: 2, a: 0, url: 'https://a/a', avanti: 'https://a/b', stato: 'sA', statoAvanti: 'sB' };
  assert.equal(Storia.movimento(prima, { n: 2, a: 1, url: 'https://a/b', avanti: '', stato: 'sB' }, false), 'storia');
  assert.equal(Storia.movimento(prima, { n: 2, a: 1, url: 'https://a/c', avanti: '', stato: 'sC' }, false), 'nuova');
  // Lo stesso collegamento riaperto dopo Indietro: stesso indirizzo, voce nuova con uno stato suo.
  assert.equal(Storia.movimento(prima, { n: 2, a: 1, url: 'https://a/b', avanti: '', stato: 'sB2' }, false), 'nuova');
  assert.equal(Storia.movimento({ ...prima, statoAvanti: '' }, { n: 2, a: 1, url: 'https://a/b', avanti: '', stato: '' }, false), 'nuova', 'senza stato non si sa che è la stessa');
});

test('#1717.1 oltre le 50 voci della vista Chromium scarta la più vecchia: è una pagina nuova, e la voce scartata si scorda', () => {
  const prima = { n: 50, a: 49, stato: 's49', statoZero: 's0', statoUno: 's1' };
  const ora = { n: 50, a: 49, stato: 's50', statoZero: 's1', statoUno: 's2' };
  assert.equal(Storia.scartata(prima, ora), true);
  assert.equal(Storia.movimento(prima, ora, false), 'nuova');
  // Ricarica o sostituzione: la prima voce resta quella.
  assert.equal(Storia.scartata(prima, { ...ora, statoZero: 's0', statoUno: 's1' }), false);
  assert.equal(Storia.movimento(prima, { ...ora, statoZero: 's0', statoUno: 's1' }, false), null);
});

test('#1717.1 il posto di una voce resta lo stesso quando la vista rinasce su di lei', () => {
  const vista = Storia.vociDellaVista([{ url: 'https://a/1' }, { url: 'https://a/2' }, { url: 'https://a/3' }], 1);
  const s = { prima: [v('https://z/0')], dopo: [] };
  assert.equal(Storia.posizione(s, vista, 1), 2);
  // Indietro fuori dalla vista: la vista nuova nasce sulla voce subito prima, al posto subito prima.
  const salto = Storia.salta(s, vista.voci, 'indietro', 0);
  const rinata = Storia.vociDellaVista([{ url: salto.meta.url }], 0);
  assert.equal(Storia.posizione(salto.storia, rinata, 0), 0);
  // Una voce che non si riapre non ha posto.
  assert.equal(Storia.posizione(s, Storia.vociDellaVista([{ url: 'about:blank' }], 0), 0), null);
});

test('una vista appena nata conta già la pagina che sta caricando: due Indietro di fila non la perdono', () => {
  const s0 = { prima: [v('https://a/1'), v('https://a/2')], dopo: [] };
  const primo = Storia.salta(s0, [v('filo://newtab/')], 'indietro', 0);
  const vistaInCarico = Storia.vociDellaVista([], 0, (u) => u, { url: primo.meta.url, titolo: 'A2' });
  assert.deepEqual(urls(vistaInCarico.voci), ['https://a/2']);
  const secondo = Storia.salta(primo.storia, vistaInCarico.voci, 'indietro', 0);
  assert.equal(secondo.meta.url, 'https://a/1');
  assert.deepEqual(urls(secondo.storia.dopo), ['https://a/2', 'filo://newtab/']);
  // Committata la pagina, contano le voci vere.
  assert.deepEqual(urls(Storia.vociDellaVista([{ url: 'https://a/3' }], 0, (u) => u, { url: 'https://a/2' }).voci), ['https://a/3']);
});

// #2886.3 — la cronologia che esce dalla sessione (archivio, sessione salvata) tiene le voci più vicine e solo quelle buone.
test('la cronologia da conservare tiene le voci vicine alla pagina, fino al tetto, e scarta quelle che non si riaprono', () => {
  const N = Storia.VOCI_CONSERVATE;
  const tante = Array.from({ length: N + 10 }, (_, i) => v(`https://a/${i}`));
  const s = Storia.perConservare({ prima: tante, dopo: tante });
  assert.equal(s.prima.length, N);
  assert.equal(s.prima[N - 1].url, `https://a/${N + 9}`, 'dietro restano le più vicine, le ultime');
  assert.equal(s.dopo[0].url, 'https://a/0', 'davanti restano le più vicine, le prime');
  assert.deepEqual(Storia.perConservare({ prima: [v('data:text/html,x'), { url: 'x'.repeat(9000) }, null], dopo: [] }), null);
  assert.deepEqual(Storia.perConservare({ prima: [{ url: 'file:///tmp/a.html', titolo: 7 }], dopo: [] }), { prima: [{ url: 'file:///tmp/a.html', titolo: '' }], dopo: [] });
  assert.equal(Storia.perConservare(undefined), null);
});
