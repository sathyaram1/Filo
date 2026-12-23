// Il riquadro di un cambio che toglie un freno (#1908): titolo e parole dicono cosa si concede, i fatti dicono chi e
// quando ha messo il valore di adesso. Nessun setter che allenta resta senza la sua voce.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js', 'urlNav.js',
  'autonomia.js', 'riquadroConferma.js', 'preferences.js', 'livelliPrivacy.js', 'riquadroPreferenze.js', 'riquadriAzioni.js', 'actionLevels.js']) {
  require(`../../src/shared/${f}`);
}
const { SN_ACTION_LEVELS: AL, SN_AUTONOMIA: A, SN_LIVELLI_PRIVACY: LP, SN_PREF: P, SN_RIQUADRO: R, SN_RIQUADRO_PREFERENZE: RP } = globalThis;
const titolo = (r) => r.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join('');
const cambio = (chiave, valore, at = {}, storia) => AL.riquadroFor({ type: 'IMPOSTA_PREFERENZA', chiave, valore, ...(storia ? { _storia: storia } : {}) }, { impostazioni: at });

test('ogni impostazione che toglie un freno ha titolo e parole suoi, mai «allenta» più la prima parola del nome', () => {
  const senza = [];
  for (const s of P.PREF_SETTERS) {
    if (typeof s.allenta !== 'function') continue;
    const p = String((s.scrive || [])[0] || '');
    const suo = RP.PROTEZIONI[p] || RP.ELENCHI[p] || /^(?:monthlyLimitEur|acquistiPagina\.tettoPerAcquisto|autonomia\.livello|altreApp\.applicazioni\.\*)$/.test(p)
      || /^security\.(?:privacy|pagineDelicate)\./.test(p) || p === 'security.siteBlock.categorie';
    if (!suo) senza.push(`${s.keys[0]} (${p})`);
  }
  assert.deepEqual(senza, [], 'questi cambi farebbero scrivere «allenta» e una parola del loro nome');
});

test('il dato di ogni protezione sta nelle parole da scrivere, e il titolo è una domanda senza parentesi', () => {
  for (const p of Object.keys(RP.PROTEZIONI)) {
    const r = RP.protezione({ percorso: p, rischio: 'x' });
    const dato = r.titolo.find((x) => typeof x !== 'string').dato;
    assert.ok(R.normalizza(r.parole).includes(R.normalizza(dato)), `${p}: «${r.parole}» non contiene «${dato}»`);
    assert.match(titolo(r), /^[A-Z][^()]*\?$/, p);
  }
});

test('fidarsi di un sito si scrive «fidati di», e una pagina visitata si conta', () => {
  const r = cambio('siti_di_cui_ti_fidi', 'aggiungi amazon.it', {}, { visite: { 'amazon.it': 7 } });
  assert.equal(titolo(r), 'Fidarsi di amazon.it?');
  assert.equal(r.parole, 'fidati di amazon.it');
  assert.ok(r.fatti.includes('7 pagine visitate nel filo'), r.fatti.join('\n'));
  assert.ok(cambio('siti_di_cui_ti_fidi', 'aggiungi amazon.it', {}, { visite: { 'amazon.it': 0 } }).fatti.includes('Nessuna pagina visitata nel filo'));
  assert.ok(!cambio('siti_di_cui_ti_fidi', 'aggiungi amazon.it').fatti.some((f) => /visitat/.test(f)), 'quello che non si sa non si dice');
});

test('tanti siti insieme si leggono tutti', () => {
  const siti = Array.from({ length: 12 }, (_, i) => `sito${i}.it`);
  const r = RP.elenco({ percorso: 'security.safeBrowse.trustedSites', nome: 'Siti di cui ti fidi', voci: siti });
  for (const s of siti) assert.ok(r.fatti.includes(s), s);
  assert.equal(r.parole, 'fidati di 12 siti');
});

test('il tetto e le protezioni dicono da quando e da chi; il tetto anche quante volte ha fermato Filo', () => {
  const ts = Date.UTC(2026, 9, 12, 12);
  const storia = { cambio: { ts, via: 'interfaccia' }, fermate: 4 };
  const t = cambio('limite_spesa', '800', { monthlyLimitEur: 3 }, storia);
  assert.ok(t.fatti.includes('Oggi: 3 € al mese') && t.fatti.some((f) => /^È così dal 12 ottobre.*dalle impostazioni$/.test(f)), t.fatti.join('\n'));
  assert.ok(t.fatti.includes('Questo mese ha fermato 4 richieste ai modelli'));
  assert.ok(!cambio('limite_spesa', '800', { monthlyLimitEur: 3 }).fatti.some((f) => /dal |fermato/.test(f)));
  const p = cambio('solo_pesi_aperti', 'no', { openWeightsOnly: true }, storia);
  assert.ok(p.fatti.some((f) => /dal 12 ottobre.*dalle impostazioni$/.test(f)), p.fatti.join('\n'));
});

test('«Diventa: spento» sotto «Spegnere …?» non si scrive; un valore fra tanti sì', () => {
  for (const s of P.PREF_SETTERS) {
    if (typeof s.allenta !== 'function') continue;
    for (const v of ['no', 'si', 'off', 'disattivata', 'con accessi']) {
      let r = null;
      try { r = cambio(s.keys[0], v); } catch (_) {}
      if (r) assert.ok(!r.fatti.some((f) => /^Diventa: (?:disattiv|attiv|spent|acces|no$|s[iì]$)/i.test(f)), `${s.keys[0]}=${v}: ${r.fatti}`);
    }
  }
  assert.ok(RP.protezione({ percorso: 'security.cookies.mode', valore: 'tieni tutto' }).fatti.includes('Diventa: tieni tutto'));
});

test('alzare il livello di autonomia: da quando vale quello di oggi, e tre cose che Filo farà da solo davvero', () => {
  const ts = Date.UTC(2026, 9, 12, 12);
  const r = cambio('autonomia', 'automatico', { autonomia: { livello: 'conservativo' } }, { cambio: { ts, via: 'interfaccia' } });
  assert.ok(r.fatti.some((f) => /^Oggi: Conservativo, dal 12 ottobre/.test(f)), r.fatti.join('\n'));
  assert.ok(r.fatti.some((f) => f.includes(R.ESEMPI_LIVELLO)));
  assert.equal(R.ESEMPI_LIVELLO.split(', ').length, 3);
  // Gli esempi li mantiene la tabella: a ogni livello più alto partono da soli, anche dopo una lettura.
  const esempi = [{ type: 'SVEGLIA', ora: '10:30' }, { type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: 'scuro' }, { type: 'SALVA_APPUNTO', testo: 'x' }];
  for (const livello of ['default', 'automatico']) {
    for (const a of esempi) {
      const ing = AL.ingressi(a, { impostazioni: {} });
      assert.equal(A.decide({ costo: ing.costo, difesa: ing.difesa, campo: ing.campo, livello, stato: 'contaminato' }), 'si', `${livello} ${a.type}`);
    }
  }
});

test('una categoria di privacy tolta ha lo stesso riquadro in chat e in Sicurezza, e nomina la categoria', () => {
  const at = { security: { privacy: { livello: 'anticipo', chiedi: ['sanita', 'posta'], sitiAnticipo: [] } } };
  const pagina = LP.confermaAlzata({ chiedi: ['sanita'] }, at.security.privacy).riquadro;
  assert.equal(titolo(pagina), `Smettere di chiedere prima su ${LP.nomeCategoria('posta')}?`);
  assert.equal(pagina.parole, `smetti su ${LP.nomeCategoria('posta')}`);
  assert.doesNotMatch(titolo(pagina), /Tutto in anticipo/);
  const chat = cambio('privacy_categorie', `togli ${LP.nomeCategoria('posta')}`, at);
  assert.ok(chat, 'in chat la stessa scelta ha il suo riquadro');
  assert.deepEqual([titolo(chat), chat.parole], [titolo(pagina), pagina.parole]);
});

test('togliere un sito delicato fa scrivere le stesse parole in chat e in Sicurezza', () => {
  const at = { security: { pagineDelicate: { siti: ['posta.it', 'banca.it'], nonDelicati: [] } } };
  const chat = cambio('siti_delicati', 'togli posta.it', at);
  const pagina = LP.confermaSitiTolti(['posta.it']).riquadro;
  assert.deepEqual([titolo(chat), chat.parole], [titolo(pagina), pagina.parole]);
});
