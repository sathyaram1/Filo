// Il testo di una pagina per archivio e blocco geografico (#1095): solo il visibile, la parte principale prima, e la
// lettura si ferma al tetto senza visitare tutta la pagina. Il documento è finto e conta i nodi toccati.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const TestoPagina = require('../../src/main/tabs/testoPagina.js');
const GeoBlock = require('../../src/main/services/geoBlock.js');

function documentoFinto() {
  const conta = { nodi: 0 };
  const nodo = (props) => {
    const n = { firstChild: null, nextSibling: null, parentNode: null, ...props };
    let tipo = n.nodeType;
    delete n.nodeType;
    Object.defineProperty(n, 'nodeType', { get() { conta.nodi++; return tipo; } });
    return n;
  };
  const el = (tagName, figli = [], { visibile = true, hidden = false } = {}) => {
    const e = nodo({ nodeType: 1, tagName, hidden, checkVisibility: () => visibile });
    let prima = null;
    for (const f of figli) {
      f.parentNode = e;
      if (prima) prima.nextSibling = f; else e.firstChild = f;
      prima = f;
    }
    return e;
  };
  const testo = (data) => nodo({ nodeType: 3, data });
  return { conta, el, testo };
}

test('una pagina da 50.000 paragrafi dà i primi 3000 caratteri senza visitarla tutta', () => {
  const { conta, el, testo } = documentoFinto();
  const paragrafi = [];
  for (let i = 0; i < 50_000; i++) paragrafi.push(el('P', [testo(`Paragrafo ${i} con lievito madre e farina. `)]));
  const body = el('BODY', paragrafi);
  const doc = { body, querySelector: () => null };
  const t = TestoPagina.estraiTestoVisibile(doc, TestoPagina.TETTO);
  assert.ok(t.length > 2990 && t.length <= 3000, `lunghezza ${t.length}`);
  assert.ok(t.startsWith('Paragrafo 0 con lievito madre e farina. Paragrafo 1 con'), t.slice(0, 80));
  assert.ok(conta.nodi < 2_000, `nodi toccati: ${conta.nodi}`);
});

test('il testo nascosto non entra: elementi invisibili, template, script', () => {
  const { el, testo } = documentoFinto();
  const nascosto = el('DIV', [testo('This video is not available in your country')], { visibile: false });
  const conAttributo = el('DIV', [testo('Questo contenuto non è disponibile nel tuo paese')], { hidden: true });
  const tpl = el('TEMPLATE', [testo('not available in your country')]);
  const script = el('SCRIPT', [testo('var blocked = "not available in your country";')]);
  const body = el('BODY', [el('H1', [testo('Video del giorno')]), nascosto, conAttributo, tpl, script, el('P', [testo('Guarda il video.')])]);
  const t = TestoPagina.estraiTestoVisibile({ body, querySelector: () => null }, 3000);
  assert.equal(t, 'Video del giorno Guarda il video.');
  assert.equal(GeoBlock.matchText(`Video\n${t}`), null);
  // Lo stesso testo, visibile, il blocco lo riconosce: la prova sopra non è verde per un testo che non scatta mai.
  assert.ok(GeoBlock.matchText('This video is not available in your country'));
});

test('un contenitore senza riquadro suo (display: contents) si attraversa; uno nascosto no (#1812.1)', () => {
  const { el, testo } = documentoFinto();
  const svelte = el('DIV', [el('H1', [testo('Il pane in casa')]), el('P', [testo('Lievito madre e farina.')])], { visibile: false });
  const nascosto = el('DIV', [el('P', [testo('This video is not available in your country')])], { visibile: false });
  const nascostoConContents = el('DIV', [testo('not available in your country')], { visibile: false });
  const stili = new Map([[svelte, { display: 'contents', visibility: 'visible' }], [nascosto, { display: 'none', visibility: 'visible' }],
    [nascostoConContents, { display: 'contents', visibility: 'hidden' }]]);
  const body = el('BODY', [svelte, nascosto, nascostoConContents]);
  const doc = { body, querySelector: () => null, defaultView: { getComputedStyle: (e) => stili.get(e) || { display: 'block', visibility: 'visible' } } };
  assert.equal(TestoPagina.estraiTestoVisibile(doc, 3000), 'Il pane in casa Lievito madre e farina.');
  // La parte principale senza riquadro suo resta la principale.
  const main = el('MAIN', [el('P', [testo('Ricetta')])], { visibile: false });
  stili.set(main, { display: 'contents', visibility: 'visible' });
  const doc2 = { body: el('BODY', [el('NAV', [testo('Menu')]), main]), querySelector: () => main, defaultView: doc.defaultView };
  assert.equal(TestoPagina.estraiTestoVisibile(doc2, 3000), 'Ricetta Menu');
});

test('prima la parte principale, poi il resto, una volta sola; le parole in riga restano attaccate', () => {
  const { el, testo } = documentoFinto();
  const main = el('MAIN', [el('P', [testo('Ricetta: '), el('B', [testo('lievito')]), testo(' madre')])]);
  const body = el('BODY', [el('NAV', [testo('Menu Home Contatti')]), main, el('FOOTER', [testo('Piè di pagina')])]);
  const t = TestoPagina.estraiTestoVisibile({ body, querySelector: () => main }, 3000);
  assert.equal(t, 'Ricetta: lievito madre Menu Home Contatti Piè di pagina');
});

test('il codice mandato alla pagina gira da solo e ridà titolo e testo', () => {
  const { el, testo } = documentoFinto();
  const body = el('BODY', [el('P', [testo('  Farina,\n\n acqua  e sale ')])]);
  const r = vm.runInNewContext(TestoPagina.codice(800), { document: { title: 'Pane', body, querySelector: () => null } });
  assert.deepEqual({ ...r }, { titolo: 'Pane', testo: 'Farina, acqua e sale', inizio: 'Farina, acqua e sale' });
});

test('un avviso di blocco geografico sopra un articolo lungo sta nell\'inizio della pagina, anche oltre il tetto del principale', () => {
  const { el, testo } = documentoFinto();
  const paragrafi = [];
  for (let i = 0; i < 80; i++) paragrafi.push(el('P', [testo(`Paragrafo ${i}: il consiglio comunale ha discusso del bilancio. `)]));
  const main = el('MAIN', paragrafi);
  const player = el('DIV', [el('P', [testo('This video is not available in your country')])]);
  const body = el('BODY', [el('NAV', [testo('Home Cronaca')]), player, main]);
  const doc = { title: 'Il consiglio', body, querySelector: () => main };
  const r = vm.runInNewContext(TestoPagina.codice(), { document: doc });
  assert.ok(r.testo.startsWith('Paragrafo 0'), r.testo.slice(0, 40));
  assert.ok(!r.testo.includes('not available'));
  assert.ok(r.inizio.startsWith('Home Cronaca This video is not available in your country'), r.inizio.slice(0, 60));
  assert.ok(GeoBlock.matchText(`${r.titolo}\n${r.inizio}`));
});
