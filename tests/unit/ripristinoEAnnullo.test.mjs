// #1619.1, #1619.3, #1619.5 — il ripristino delle impostazioni tiene i segreti, quello dell'aspetto rimette anche il
// colore delle schede, ogni ripristino della pagina Preferenze ha il suo gesto solo in chat, e il bottone di una
// conferma è una frase intera: quello dell'annullo dice il cambio.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
globalThis.window = globalThis;
for (const m of ['capabilities', 'constants', 'contenutoEsterno', 'nomiFile', 'timeFormat', 'tabColor', 'ttsVoices', 'autonomia',
  'themeTokens', 'preferences', 'cmdClassify', 'zoomPagina', 'cambi', 'pulsantiPreferenze', 'actionLevels', 'actionTools',
  'sistema', 'restanoAperte', 'disposizioneIcone', 'carteHome', 'barraSiti', 'pannelliApp', 'allegatiSegnalazione',
  'esitoAzione', 'tasti']) {
  require(join(ROOT, 'src', 'shared', `${m}.js`));
}
const P = globalThis.SN_PULSANTI_PREFERENZE;
const AL = globalThis.SN_ACTION_LEVELS;
const E = globalThis.SN_ESITO;
const K = globalThis.SN_CAMBI;
const C = globalThis.SN_CONST;
const T = globalThis.SN_TAB_COLOR;
const diSerie = () => JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS));

test('#1619.1 il ripristino di tutte le impostazioni lascia i proxy, credenziali comprese, e la chiave dei siti pericolosi', () => {
  const correnti = diSerie();
  correnti.theme = 'dark';
  correnti.proxy.datacenter = 'http://mario:segreta@gate.esempio.it:8080';
  correnti.proxy.residential = 'res.esempio.it:7000';
  correnti.security.safeBrowse.safeBrowsingKey = 'AIza-chiave-di-prova';
  correnti.apiKeys = { openrouter: 'sk-or-prova' };
  const dopo = P.impostazioniDiSerie(correnti);
  assert.equal(dopo.theme, C.DEFAULT_SETTINGS.theme);
  assert.equal(dopo.proxy.datacenter, 'http://mario:segreta@gate.esempio.it:8080');
  assert.equal(dopo.proxy.residential, 'res.esempio.it:7000');
  assert.equal(dopo.security.safeBrowse.safeBrowsingKey, 'AIza-chiave-di-prova');
  assert.equal(dopo.apiKeys.openrouter, 'sk-or-prova');
  // Il resto del proxy e della sicurezza torna di serie.
  assert.equal(dopo.proxy.defaultCountry, C.DEFAULT_SETTINGS.proxy.defaultCountry);
  // Nessuno dei due cambia: il ripristino non ha niente da dire su di loro, e l'annullo niente da rimettere.
  const chiavi = K.cambiImpostazioni(correnti, dopo, (x) => x).map((c) => c.chiave);
  assert.ok(chiavi.includes('theme'), chiavi.join(', '));
  assert.ok(!chiavi.some((k) => k.startsWith('proxy.') || k.includes('safeBrowsingKey')), chiavi.join(', '));
  // Ogni posto dei segreti, anche uno nuovo, resta: la regola è percorsiSegreti, non un elenco qui.
  for (const p of C.percorsiSegreti(correnti)) {
    assert.deepEqual(p.reduce((o, k) => o[k], dopo), p.reduce((o, k) => o[k], correnti), p.join('.'));
  }
  // Senza proxy né chiave restano vuoti, come di serie.
  const vuoto = P.impostazioniDiSerie({ ...diSerie(), theme: 'dark' });
  assert.deepEqual(vuoto.proxy, C.DEFAULT_SETTINGS.proxy);
  assert.equal(vuoto.security.safeBrowse.safeBrowsingKey, '');
});

test('#1619.1 il riquadro del ripristino, in chat e nella pagina, dice che proxy e chiave dei siti pericolosi restano', () => {
  const testo = AL.describe({ type: 'PULSANTE_PREFERENZE', pulsante: 'ripristina_tutto', _ripristino: { frasi: ['tema: scuro → chiaro'], livello: 2 } });
  assert.match(testo, /proxy/);
  assert.match(testo, /siti pericolosi/);
  const pagina = readFileSync(join(ROOT, 'src', 'pages', 'preferences', 'preferences.js'), 'utf8');
  const riquadro = pagina.slice(pagina.indexOf('async function resetAllSettings'), pagina.indexOf('Ui.confirm', pagina.indexOf('async function resetAllSettings')));
  assert.match(riquadro, /proxy/);
  assert.match(riquadro, /siti pericolosi/);
});

test('#1619.3 il ripristino dell\'aspetto rimette anche i sei valori del colore delle schede, e li conta', () => {
  const s = diSerie();
  assert.equal(P.aspettoDiSerie(s).cambiati, 0, 'tutto di serie: niente da rimettere');
  s.tabColor = { ...s.tabColor, saturazione_tab: 0.2 };
  const r = P.aspettoDiSerie(s);
  assert.equal(r.cambiati, 1);
  assert.deepEqual(r.partial.tabColor, T.defaultParams());
  assert.deepEqual(r.partial.themeTokens, {});
  s.themeTokens = { accent: '#ff0000' };
  assert.equal(P.aspettoDiSerie(s).cambiati, 2);
  // Il cambio che ne esce lo rimette l'annullo: c'è nel registro come foglia.
  const dopo = { ...s, themeTokens: {}, tabColor: T.defaultParams() };
  const chiavi = K.cambiImpostazioni(s, dopo, (x) => x).map((c) => c.chiave);
  assert.ok(chiavi.includes('tabColor.saturazione_tab'), chiavi.join(', '));
  assert.match(AL.describe({ type: 'PULSANTE_PREFERENZE', pulsante: 'ripristina_aspetto' }), /schede/);
});

// Ogni «Ripristina» della pagina Preferenze e il gesto solo che lo chiede in chat: un bottone nuovo senza la sua riga qui
// fa rosso, e la riga prova che il gesto rimette quello che rimette il bottone.
const GESTI = {
  resetAllTokens: () => assert.deepEqual(P.aspettoDiSerie({ themeTokens: { accent: '#ff0000' } }).partial.themeTokens, {}),
  resetAllTabColor: () => assert.deepEqual(P.aspettoDiSerie({ tabColor: { opacita_tab: 0.1 } }).partial.tabColor, T.defaultParams()),
  resetAllSettings: () => assert.ok(P.PULSANTI.includes('ripristina_tutto')),
  scorciatoieRipristina: () => {
    const b = globalThis.SN_PREF.buildPreferencePartial('scorciatoie', 'di serie');
    assert.ok(b && b.partial && b.partial.scorciatoie, JSON.stringify(b));
    for (const a of globalThis.SN_TASTI.AZIONI_FILO) assert.equal(b.partial.scorciatoie[a.id], '', a.id);
  },
};
test('#1619.3 ogni pulsante di ripristino della pagina Preferenze ha il suo gesto solo in chat', () => {
  const html = readFileSync(join(ROOT, 'src', 'pages', 'preferences', 'preferences.html'), 'utf8');
  const bottoni = [...html.matchAll(/<button\b[^>]*\bid="([^"]+)"[^>]*>([^<]*)<\/button>/g)]
    .filter((m) => /^Ripristina/i.test(m[2].trim()) || /^reset/i.test(m[1]))
    .map((m) => m[1]);
  assert.ok(bottoni.length >= 4, bottoni.join(', '));
  for (const id of bottoni) {
    assert.ok(GESTI[id], `«${id}» della pagina Preferenze non ha un gesto solo in chat`);
    GESTI[id]();
  }
  const schema = JSON.stringify(globalThis.SN_ACTION_TOOLS.TOOLS.PULSANTE_PREFERENZE.properties.pulsante);
  for (const p of ['ripristina_aspetto', 'ripristina_tutto']) assert.ok(schema.includes(p), p);
});

// Le parole che lasciano una frase a metà quando ci si ferma lì.
const SOSPESA = /(?:^|\s)(?:di|a|da|in|con|su|per|tra|fra|il|lo|la|i|gli|le|un|uno|una|del|della|dei|delle|al|alla|ai|alle|dal|dalla|nel|nella|sul|sulla|che|cui|e|o)$/i;
const etichetta = (a) => E.rigaDellaDomanda({ text: AL.describe(a), parti: AL.describeParts(a) }).riga;

test('#1619.5 il bottone dell\'annullo chiesto a parole dice il cambio che rimette', () => {
  const ev = { tipo: 'impostazioni', cambi: [{ chiave: 'theme', prima: 'light', dopo: 'dark' }] };
  for (const livello of [1, 2]) {
    const a = { type: 'ANNULLA_CAMBIO', _fraseCambio: K.frase(ev), _fraseCambioParti: K.fraseAPezzi(ev), _livelloCambio: livello };
    const b = etichetta(a);
    assert.ok(b.includes(K.frase(ev)), b);
    assert.doesNotMatch(b, /:$/);
  }
  // Una frase coi riquadri (un valore scritto dal modello) resta nel bottone, a pezzi.
  const lungo = { tipo: 'impostazioni', cambi: [{ chiave: 'agentStyle', prima: '', dopo: 'scrivi corto e senza giri di parole' }] };
  const a = { type: 'ANNULLA_CAMBIO', _fraseCambio: K.frase(lungo), _fraseCambioParti: K.fraseAPezzi(lungo), _livelloCambio: 1 };
  const d = E.rigaDellaDomanda({ text: AL.describe(a), parti: AL.describeParts(a) });
  assert.ok(d.riga.includes('scrivi corto'), d.riga);
  assert.ok(Array.isArray(d.parti) && d.parti.some((p) => p && p.citazione && p.citazione.includes('scrivi corto')), JSON.stringify(d));
  // Senza cambio noto, la frase dice comunque cosa.
  assert.doesNotMatch(etichetta({ type: 'ANNULLA_CAMBIO' }), SOSPESA);
});

test('#1619.5 nessuna azione che chiede un OK ha un bottone che finisce coi due punti o a metà frase', () => {
  const campioni = (type) => [
    { type },
    { type, url: 'https://esempio.it/pagina', titolo: 'Titolo', testo: 'Un testo', id: 'x1', nome: 'cosa', query: 'gatti', cerca: 'gatti',
      _fraseCambio: 'tema: chiaro → scuro', _livelloCambio: 2 },
  ];
  const rotte = [];
  let viste = 0;
  for (const type of Object.keys(AL.REGISTRY)) {
    for (const a of campioni(type)) {
      let b = '';
      try { b = etichetta(a); } catch (_) { continue; }
      if (!b) continue;
      viste += 1;
      if (/:\s*$/.test(b) || SOSPESA.test(b.trim())) rotte.push(`${type}: «${b}»`);
    }
  }
  assert.deepEqual(rotte, []);
  assert.ok(viste > 100, `solo ${viste} bottoni letti: il registro non si è caricato`);
});
