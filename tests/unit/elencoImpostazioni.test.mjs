// #3072 — l'elenco delle impostazioni: ogni partenza del codice ha la sua voce, e niente che protegge l'utente è aperto
// al canale dell'owner. Una voce nuova senza riga nell'elenco, o una difesa senza `protetta`, è rossa qui.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, caricaCondivisi } from '../helpers/condivisi.mjs';

caricaCondivisi();
const E = globalThis.SN_ELENCO_IMPOSTAZIONI;
const { DEFAULT_SETTINGS } = globalThis.SN_CONST;
const PREF = globalThis.SN_PREF;
const V = globalThis.SN_VOCI_IMPOSTAZIONI;

const semplice = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const foglie = (o, sopra = '') => Object.entries(o).flatMap(([k, v]) => {
  const p = sopra ? `${sopra}.${k}` : k;
  return semplice(v) && Object.keys(v).length ? foglie(v, p) : [p];
});
// `a.*` e i rami valgono per ogni percorso che contengono.
const tocca = (dichiarato, percorso) => {
  const d = dichiarato.replace(/\.\*$/, '');
  return d === percorso || percorso.startsWith(`${d}.`) || d.startsWith(`${percorso}.`);
};

test('ogni impostazione di partenza ha la sua voce, con nome e spiegazione', () => {
  const senza = foglie(DEFAULT_SETTINGS).filter((p) => !E.voce(p));
  assert.deepEqual(senza, [], 'mancano in src/shared/elencoImpostazioni.js');
  for (const v of Object.values(E.VOCI)) {
    assert.ok(v.spiega && v.spiega.length <= 110 && !v.spiega.includes('\n'), `${v.percorso}: una riga di spiegazione`);
    assert.notEqual(E.nome(v.percorso), v.percorso, `${v.percorso}: manca il nome (in cambi.js o nell'elenco)`);
  }
});

test('ogni voce o si cambia da remoto o dice perché no', () => {
  for (const v of Object.values(E.VOCI)) {
    const chiusa = v.protetta || v.fuori || v.seguito;
    assert.equal(E.aperta(v.percorso), !chiusa, v.percorso);
    if (!chiusa) assert.ok(v.tipo, `${v.percorso}: manca il tipo`);
  }
});

test('ogni partenza si legge in parole, anche quella di una voce chiusa', () => {
  for (const p of Object.keys(E.VOCI)) {
    const detto = E.leggibile(p, E.partenzaDelCodice(p));
    assert.ok(detto.trim() && !/[[\]{}"]|undefined|null/.test(detto), `${p}: «${detto}»`);
  }
  assert.equal(E.leggibile('autonomia.livello', 'default'), 'Normale');
  assert.equal(E.leggibile('documenti.cartelle', ['documenti', 'download']), 'documenti, download');
  assert.equal(E.leggibile('contestoFilo', { giorni: null }), 'come i predefiniti');
});

test('la partenza del codice è un valore che il canale accetterebbe', () => {
  for (const p of E.APERTE) {
    const r = E.valida(p, E.partenzaDelCodice(p));
    assert.ok(r.ok, `${p}: ${r.perche}`);
  }
});

test('una voce di sicurezza non è mai aperta, e porta la marca', () => {
  const pagina = Object.values(V.PAGINE.security.campi);
  const diSicurezza = foglie(DEFAULT_SETTINGS).filter((p) => /^(security|autonomia|consiglioAutonomia|apiKeys|proxy|altreApp|terminal|schermo)\./.test(p)
    || pagina.some((c) => tocca(c, p)));
  assert.ok(diSicurezza.length > 50);
  for (const p of diSicurezza) {
    assert.equal(E.aperta(p), false, `${p}: è di sicurezza, ma la partenza si cambia da remoto`);
    assert.ok(E.voce(p).protetta || E.voce(p).fuori, `${p}: manca la marca`);
  }
  for (const p of diSicurezza.filter((x) => /^(security|autonomia)\./.test(x))) assert.ok(E.voce(p).protetta, `${p}: manca «protetta»`);
});

test('ciò che la chat cambia solo con una conferma non è aperto', () => {
  for (const p of E.APERTE) {
    const c = globalThis.SN_CAMBI.voce(p);
    assert.ok(!c || !(c.livello >= 2), `${p}: rimetterla chiede una conferma (cambi.js), quindi protegge qualcosa`);
    for (const s of PREF.PREF_SETTERS.filter((x) => typeof x.allenta === 'function' && Array.isArray(x.scrive))) {
      assert.ok(!s.scrive.some((d) => tocca(d, p)), `${p}: «${s.keys[0]}» abbassa una difesa (preferences.js)`);
    }
  }
});

test('un valore che non va si rifiuta col perché, e una difesa anche col valore giusto', () => {
  for (const [p, v] of [['tts.rate', 9], ['tts.rate', '1'], ['tts.rate', NaN], ['theme', 'viola'], ['tabPreview.enabled', 'sì'],
    ['autoArchive.idleHours', 2.5], ['notifications.durationSec', null], ['blocklist', 'x.it'], ['blocklist', ['non un sito']],
    ['tts.modelVoice', 'nessuna-voce'], ['inventata', 1], ['tts', {}], ['__proto__.x', 1], ['constructor', 1],
    ['security.blockPopups', true], ['autonomia.livello', 'attento'], ['terminal.enabled', false], ['themeTokens.x', 'red'], ['models.chat', 'x']]) {
    const r = E.valida(p, v);
    assert.equal(r.ok, false, `${p} = ${JSON.stringify(v)}`);
    assert.ok(r.perche.length > 5, p);
  }
  assert.match(E.valida('security.blockPopups', true).perche, /versione nuova/);
  assert.deepEqual(E.valida('notifications.breviSec', null), { ok: true, valore: null });
});

test('valori e limiti sono gli stessi dei controlli delle pagine', () => {
  const html = ['src/pages/preferences/preferences.html', 'src/pages/options/altro.html']
    .map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');
  let menu = 0;
  let numeri = 0;
  for (const pagina of Object.values(V.PAGINE)) for (const [id, p] of Object.entries(pagina.campi || {})) {
    if (!E.aperta(p)) continue;
    const voce = E.voce(p);
    const sel = html.match(new RegExp(`<select id="${id}"[^>]*>([\\s\\S]*?)</select>`));
    const opzioni = sel ? [...sel[1].matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]) : [];
    if (opzioni.length && voce.tipo === 'scelta') {
      menu += 1;
      assert.deepEqual([...opzioni].sort(), voce.valori.map(String).sort(), `${p}: il menu della pagina offre altri valori`);
    }
    const campo = html.match(new RegExp(`<input type="(?:number|range)" id="${id}"([^>]*)>`));
    const lim = campo && ['min', 'max'].map((k) => (campo[1].match(new RegExp(`\\b${k}="([^"]+)"`)) || [])[1]);
    if (lim && lim[0] !== undefined && lim[1] !== undefined && voce.tipo === 'numero') {
      numeri += 1;
      assert.deepEqual(lim.map(Number), [voce.min, voce.max], `${p}: la pagina ha altri limiti`);
    }
  }
  assert.ok(menu >= 8 && numeri >= 20, `confrontati ${menu} menu e ${numeri} numeri`);
});
