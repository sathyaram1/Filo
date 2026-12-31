// L'indirizzo da cui è partita una segnalazione, in cima al suo dettaglio in Gestione (#582, #3071): lo sceglie chi
// scrive, e la scritta deve dire dove porta davvero. Regola: patterns/un-collegamento-dice-dove-porta.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import '../../src/shared/pagineFilo.js';
import '../../src/shared/origineSegnalazione.js';

const FB = globalThis.SN_ORIGINE;
const TAGLIO = '…';

test('si apre solo un sito o una pagina di Filo senza i parametri scelti da chi scrive; il resto è testo', () => {
  const href = (url) => FB.origine(url).href;
  const sito = 'https://negozio.it/scarpe/123?taglia=42#foto';
  assert.equal(href(sito), sito);
  assert.equal(href('filo://preferences/preferences.html?x=1#sec-pannello'), 'filo://preferences/preferences.html');
  assert.equal(href(`filo://error/error.html?url=${encodeURIComponent(sito)}`), sito);
  for (const no of ['javascript:alert(1)', 'data:text/html,<script>', 'file:///C:/Users/x/a.html', 'filo://constructor/x', 'filo://error/error.html?url=javascript:alert(1)<"', 'testo qualunque']) {
    const o = FB.origine(no);
    assert.ok(o.href === '' || o.href === 'filo://error/error.html', `si apre: ${no}`);
    assert.ok(o.sito || o.percorso, `non si legge: ${no}`);
  }
  assert.equal(FB.origine('  '), null);
});

test('un indirizzo corto si legge tutto, senza lo schema; i parametri diventano puntini', () => {
  assert.equal(FB.linkLabel('https://esempio.it/pagina?x=1#in-fondo'), 'esempio.it/pagina…');
  assert.equal(FB.linkLabel('http://esempio.it/'), 'esempio.it/');
  // La porta fa parte di dove si va, quindi si vede.
  assert.equal(FB.linkLabel('https://esempio.it:8443/x'), 'esempio.it:8443/x');
});

test('il posto vero si legge anche quando chi manda ha messo un’esca davanti alla chiocciola', () => {
  // Tutto quello che sta prima della chiocciola non è il sito: sono
  // credenziali, e qui servono solo a riempire gli 80 caratteri che si leggono.
  // Con la scritta di prima si leggeva
  //   https://filo.app-aggiornamento-obbligatorio-per-i-tester-di-settembre-2026-okay@
  // e si finiva dall'estraneo.
  const esca = 'https://filo.app-aggiornamento-obbligatorio-per-i-tester-di-settembre-2026-okay@sito-di-un-estraneo.invalid/accedi';
  const scritta = FB.linkLabel(esca);
  assert.ok(scritta.startsWith('sito-di-un-estraneo.invalid'), `la scritta non nomina il posto vero: ${scritta}`);
  assert.ok(!scritta.includes('filo.app'), `la scritta mostra ancora l'esca: ${scritta}`);
});

test('il posto vero si legge anche quando l’esca è fatta di sottodomini', () => {
  // La stessa bugia senza chiocciola, e più credibile: il sito è davvero quello
  // scritto in fondo, ma i primi 80 caratteri li riempiono i sottodomini. Con
  // la scritta di prima si leggeva
  //   https://filo.app.guida.aggiornamento-obbligatorio.per-i-tester.settembre-2026.si
  // e il posto vero non compariva affatto.
  const esca = 'https://filo.app.guida.aggiornamento-obbligatorio.per-i-tester.settembre-2026.sito-di-un-estraneo.invalid/accedi';
  const scritta = FB.linkLabel(esca);
  assert.ok(scritta.endsWith('sito-di-un-estraneo.invalid'), `la scritta non finisce sul posto vero: ${scritta}`);
  assert.ok(scritta.startsWith(TAGLIO), `un sito tagliato deve dirlo: ${scritta}`);
});

test('quello che si taglia è la coda dell’indirizzo, mai la coda del sito', () => {
  const lungo = `https://esempio.it/${'a'.repeat(500)}`;
  const scritta = FB.linkLabel(lungo);
  assert.ok(scritta.startsWith('esempio.it/'), scritta);
  assert.ok(scritta.endsWith(TAGLIO), `un indirizzo tagliato deve dirlo: ${scritta}`);
  assert.equal(scritta.length, FB.LINK_LABEL_MAX);
});

test('se è il sito a non entrare, si taglia da DAVANTI: la fine è il posto vero', () => {
  // La stessa bugia un piano più sotto: un sito che comincia come Filo e
  // finisce altrove. Tagliando dalla coda si sarebbe letto «filo.app.…».
  const sottodomini = `https://filo.app.${'aggiornamento.'.repeat(12)}sito-di-un-estraneo.invalid/accedi`;
  const scritta = FB.linkLabel(sottodomini);
  assert.ok(scritta.startsWith(TAGLIO), `un sito tagliato deve dirlo: ${scritta}`);
  assert.ok(scritta.endsWith('sito-di-un-estraneo.invalid'), `la fine non è il posto vero: ${scritta}`);
  assert.equal(scritta.length, FB.LINK_LABEL_MAX);
});

test('mai più lunga del tetto, qualunque cosa arrivi', () => {
  const casi = [
    'https://esempio.it/',
    `https://${'x'.repeat(300)}.it/${'y'.repeat(300)}`,
    `https://utente:parola@${'z'.repeat(70)}.it/${'k'.repeat(200)}`,
    `https://esempio.it/?${'q=1&'.repeat(200)}`,
    `https://esempio.it/#${'f'.repeat(300)}`,
  ];
  for (const c of casi) {
    const scritta = FB.linkLabel(c);
    assert.ok(scritta.length <= FB.LINK_LABEL_MAX, `troppo lunga (${scritta.length}): ${c}`);
    assert.ok(scritta.length > 0, `scritta vuota per ${c}`);
  }
});

test('un tetto passato a mano vale, uno storto no (si ricade sul tetto di serie)', () => {
  assert.equal(FB.linkLabel(`https://esempio.it/${'a'.repeat(100)}`, 20).length, 20);
  for (const storto of [0, -5, 3, NaN, Infinity, 'venti', null, undefined]) {
    const scritta = FB.linkLabel(`https://esempio.it/${'a'.repeat(300)}`, storto);
    assert.equal(scritta.length, FB.LINK_LABEL_MAX, `tetto storto accettato: ${String(storto)}`);
  }
});

test('quello che non è un indirizzo torna vuoto, invece di inventarsi una scritta', () => {
  for (const niente of ['', null, undefined, 'non un indirizzo', 'esempio.it/senza-schema', {}, 42]) {
    assert.equal(FB.linkLabel(niente), '', `ha inventato una scritta per ${String(niente)}`);
  }
});

test('un indirizzo che non porta da nessuna parte resta riconoscibile', () => {
  // safeHref lascia passare solo http/https, ma linkLabel non deve rompersi su
  // quello che le arriva: qui interessa che non menta, non che filtri.
  assert.equal(FB.linkLabel('javascript:alert(1)'), '');
  assert.equal(FB.linkLabel('data:text/html,<script>'), '');
});
