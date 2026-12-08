// #1813 — le eccezioni per sito: il formato dei riquadri nascosti (che finisce in un foglio di stile), i tre elenchi
// che la chat legge e cambia, le voci del menu della scheda e il confronto per sito del main.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['constants', 'contenutoEsterno', 'timeFormat', 'storage', 'i18n', 'themeTokens', 'tabColor', 'nomiSito', 'tasti',
  'ttsVoices', 'filoMemory', 'autonomia', 'preferences', 'cambi', 'actionLevels', 'actionTools', 'capabilities', 'vociImpostazioni',
  'menuLinguetta', 'riquadriNascosti']) {
  require(`../../src/shared/${m}.js`);
}
const R = globalThis.SN_RIQUADRI_NASCOSTI;
const P = globalThis.SN_PREF;
const V = globalThis.SN_VOCI_IMPOSTAZIONI;
const M = globalThis.SN_MENU_LINGUETTA;
const C = globalThis.SN_CONST;

test('un riquadro nascosto si salva col sito della pagina e si ritrova solo lì', () => {
  const v = R.voce('https://www.sito.test/articolo?x=1', 'div.box:nth-of-type(2) > aside', 'Offerta\tdel\ngiorno');
  assert.equal(v, 'sito.test\tdiv.box:nth-of-type(2) > aside\tOfferta del giorno');
  const id = R.voce('https://www.sito.test/', '#promo', 'Offerta');
  assert.deepEqual(R.selettoriPer([v, id], 'https://m.sito.test/altra'), ['#promo']);
  assert.deepEqual(R.selettoriPer([v, id], 'https://articolo.test/'), []);
  assert.deepEqual(R.testiPer([v, id], 'https://articolo.test/'), []);
  assert.equal(R.leggibile(v), 'sito.test: «Offerta del giorno»');
  assert.deepEqual(R.senzaSiti([v, R.voce('https://altro.test/', '#ad', '')], ['sito.test']), ['altro.test\t#ad\t']);
});

test('#1813.1: un riquadro scelto per posizione e con un testo si ritrova dal testo, non dal posto', () => {
  const v = R.voce('https://sito.test/', 'section.feed > div.card:nth-of-type(2)', 'Offerta del giorno');
  // Il foglio non lo nasconde per posizione: alla visita dopo al secondo posto c'è un'altra notizia.
  assert.deepEqual(R.selettoriPer([v], 'https://sito.test/'), []);
  assert.deepEqual(R.testiPer([v], 'https://sito.test/'), [{ selettore: 'section.feed > div.card', nota: 'Offerta del giorno' }]);
  // Senza testo resta la posizione, l'unico segno che c'è.
  const muto = R.voce('https://sito.test/', 'section.feed > div.card:nth-of-type(2)', '');
  assert.deepEqual(R.selettoriPer([muto], 'https://sito.test/'), ['section.feed > div.card:nth-of-type(2)']);
  assert.deepEqual(R.testiPer([muto], 'https://sito.test/'), []);
});

test('#1813.2: la scritta da annuncio vale come pezzo a sé, mai dentro una frase', () => {
  const { scrittaAnnuncio } = require('../../src/content/riquadroDaNascondere.js');
  for (const [t, s] of [['Offerta del giorno · Sponsorizzato', 'Sponsorizzato'], ['Sponsored', 'Sponsored'], ['PUBBLICITÀ', 'PUBBLICITÀ'],
    ['Scarpe | Annuncio', 'Annuncio'], ['Ad:', 'Ad'], ['Prodotto\nSponsorizzata', 'Sponsorizzata'],
    ['Scarpe · Sponsorizzato da Corrimarca', 'Sponsorizzato da Corrimarca'], ['Contenuti sponsorizzati', 'Contenuti sponsorizzati'],
    ['Sponsored by Nike', 'Sponsored by Nike'], ['Annuncio pubblicitario', 'Annuncio pubblicitario']]) assert.equal(scrittaAnnuncio(t), s, t);
  for (const t of ['Il comune ha sponsorizzato la sagra', 'La pubblicità in tv cala', 'Adidas in saldo', '', null,
    'Sponsor da record per la squadra', 'Sponsorizzato da Nike, scopri di più sul nuovo modello']) assert.equal(scrittaAnnuncio(t), '', String(t));
  // «AD» maiuscolo sono anche le iniziali nel cerchietto di un autore: vale solo come etichetta del riquadro.
  assert.equal(scrittaAnnuncio('AD'), '');
  assert.equal(scrittaAnnuncio('AD', true), 'AD');
});

test('un selettore che uscirebbe dalla sua regola non entra nel foglio di stile', () => {
  for (const cattivo of ['#a{}body', 'div;x', '#a } body { display:none', '<b>', '@import x', 'a\\7b', '> div', '']) {
    assert.equal(R.selettoreBuono(cattivo), false, cattivo);
    assert.equal(R.voce('https://sito.test/', cattivo, ''), '', cattivo);
  }
  assert.equal(R.voce('filo://home/', '#promo', ''), '', 'una pagina di Filo non ha riquadri da nascondere');
  assert.equal(R.css(['#promo', 'a{b}']), '#promo { display: none !important; }');
});

test('la chat legge e cambia i tre elenchi nuovi', () => {
  const S = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
  const ecc = P.buildPreferencePartial('pubblicita_consentita', 'aggiungi sito.test', { attuali: S });
  assert.deepEqual(ecc.elenco, { percorso: 'security.adblock.eccezioni', op: 'aggiungi', voci: ['sito.test'], nome: 'Siti dove la pubblicità passa' });
  const pop = P.buildPreferencePartial('finestre_consentite', 'aggiungi sito.test', { attuali: S });
  assert.equal(pop.elenco.percorso, 'security.popupConsentiti');
  S.security.riquadriNascosti = ['sito.test\t#promo\tOfferta', 'altro.test\t#ad\t'];
  const togli = P.buildPreferencePartial('riquadri_nascosti', 'togli sito.test', { attuali: S });
  assert.deepEqual(togli.partial, { security: { riquadriNascosti: ['altro.test\t#ad\t'] } });
  assert.deepEqual(P.buildPreferencePartial('riquadri_nascosti', 'svuota', { attuali: S }).partial, { security: { riquadriNascosti: [] } });
  assert.match(P.buildPreferencePartial('riquadri_nascosti', 'aggiungi sito.test', { attuali: S }).rifiuto, /tasto destro/);
  assert.match(P.buildPreferencePartial('riquadri_nascosti', 'togli niente.test', { attuali: S }).rifiuto, /nessun riquadro/);
  // E li legge, coi nomi che vede in Sicurezza.
  S.security.adblock.eccezioni = ['sito.test'];
  const { righe } = V.righePerModello(S, { cerca: 'pubblicità' });
  assert.ok(righe.some((r) => /siti dove la pubblicità passa: 1 voce: sito\.test/i.test(r)), righe.join('\n'));
  const r2 = V.righePerModello(S, { cerca: 'riquadri nascosti' }).righe;
  assert.ok(r2.some((r) => /sito\.test: «Offerta»/.test(r)), r2.join('\n'));
});

test('#1813.1: la chat salva pubblicità e finestre per sito intero, come il tasto destro, e toglie anche le voci di prima', () => {
  for (const [chiave, percorso] of [['pubblicita_consentita', 'security.adblock.eccezioni'], ['finestre_consentite', 'security.popupConsentiti']]) {
    const S = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));
    const add = P.buildPreferencePartial(chiave, 'aggiungi m.sito.it', { attuali: S });
    assert.deepEqual(add.elenco.voci, ['sito.it'], chiave);
    const seg = percorso.split('.');
    const metti = (v) => { seg.slice(0, -1).reduce((o, k) => (o[k] = o[k] || {}), S)[seg[seg.length - 1]] = v; };
    const leggi = (p) => seg.reduce((o, k) => o && o[k], p);
    // Dal tasto destro su m.sito.it la voce è sito.it: «togli m.sito.it» la trova.
    metti(['sito.it', 'altro.test']);
    const via = P.applicaElenco(P.buildPreferencePartial(chiave, 'togli m.sito.it', { attuali: S }).elenco, S);
    assert.deepEqual(leggi(via.partial), ['altro.test'], chiave);
    // Una voce salvata dalla chat prima, col nome intero, si toglie lo stesso.
    metti(['m.sito.it']);
    const vecchia = P.applicaElenco(P.buildPreferencePartial(chiave, 'togli www.sito.it', { attuali: S }).elenco, S);
    assert.deepEqual(leggi(vecchia.partial), [], chiave);
  }
});

test('menu della scheda: su un sito del web pubblicità e «Blocca questo sito», su una pagina di Filo niente', () => {
  const etichette = (v) => v.filter((x) => x.label).map((x) => x.label);
  assert.ok(!etichette(M.voci({ id: 1 }, { eccezioni: { web: false } })).includes('Blocca questo sito'));
  const web = etichette(M.voci({ id: 1 }, { eccezioni: { web: true, pubblicita: false, bloccato: false, bloccabile: true } }));
  assert.ok(web.includes('Consenti la pubblicità qui') && web.includes('Blocca questo sito'));
  // #1813.2: dove la lista non sa fermare il sito (127.0.0.1, localhost) la voce non compare.
  const numerico = etichette(M.voci({ id: 1 }, { eccezioni: { web: true, pubblicita: false, bloccato: false, bloccabile: false } }));
  assert.ok(numerico.includes('Consenti la pubblicità qui') && !numerico.includes('Blocca questo sito'));
  const gia = M.voci({ id: 1 }, { eccezioni: { web: true, pubblicita: true, bloccato: true, bloccabile: true } });
  assert.deepEqual(etichette(gia).filter((l) => /pubblicità|sito/.test(l)), ['Blocca la pubblicità qui']);
  assert.equal(gia.find((x) => x.label === 'Blocca la pubblicità qui').action, 'tab-pubblicita-no');
});

test('#1813.2: nella lista dei bloccati entra solo un sito che la lista sa fermare', () => {
  const E = require('../../src/main/services/eccezioniSiti.js');
  for (const u of ['http://127.0.0.1:8080/x', 'http://192.168.1.1/', 'http://localhost:3000/', 'http://[::1]/', 'http://router/']) {
    assert.equal(E.puoEntrare('bloccati', u), false, u);
  }
  for (const u of ['https://www.sito.it/a', 'http://m.sito.test/', 'https://münchen.de/']) assert.equal(E.puoEntrare('bloccati', u), true, u);
  assert.equal(E.puoEntrare('bloccati', 'filo://home/'), false);
  // Pubblicità e finestre valgono per sito, anche numerico.
  assert.equal(E.puoEntrare('pubblicita', 'http://127.0.0.1:8080/x'), true);
});
