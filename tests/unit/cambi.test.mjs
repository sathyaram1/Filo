// I cambi di stato come eventi del filo (#867): src/shared/cambi.js.
// La sentinella che conta: ogni impostazione che si può scrivere (default, chat, pagina Preferenze)
// ha una frase in parole per il suo evento, oppure un'esclusione col suo motivo. Una chiave nuova
// senza nessuna delle due fa diventare rosso questo file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sorgentePagina } from '../helpers/sorgentePreferenze.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/constants.js');
require('../../src/shared/contenutoEsterno.js');
require('../../src/shared/timeFormat.js');
require('../../src/shared/storage.js');
require('../../src/shared/themeTokens.js');
require('../../src/shared/tabColor.js');
require('../../src/shared/ttsVoices.js');
require('../../src/shared/filoMemory.js');
require('../../src/shared/preferences.js');
require('../../src/shared/cambi.js');
const K = globalThis.SN_CAMBI;
const C = globalThis.SN_CONST;
const S = globalThis.SN_STORAGE;
const P = globalThis.SN_PREF;
const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Le chiavi di un oggetto di impostazioni come le vede il registro: le mappe con la voce «.*»
// (token, modelli, chiavi) hanno per foglia la voce intera.
function foglie(o, base = '', out = []) {
  for (const k of Object.keys(o || {})) {
    const p = base ? `${base}.${k}` : k;
    const v = o[k];
    const jolly = K.VOCI[`${p}.*`] || K.ESCLUSIONI[`${p}.*`];
    if (jolly) { out.push(`${p}.qualcosa`); continue; }
    if (v && typeof v === 'object' && !Array.isArray(v)) foglie(v, p, out);
    else out.push(p);
  }
  return out;
}

function leggibile(frase, chiave) {
  assert.ok(frase && typeof frase === 'string', `${chiave}: nessuna frase`);
  assert.ok(!/\s=\s|=$/.test(frase), `${chiave}: la frase ha il segno di uguale: «${frase}»`);
  const fuori = frase.replace(/«[^»]*»/g, '');
  assert.ok(!fuori.includes(chiave), `${chiave}: la frase mostra la chiave interna: «${frase}»`);
  assert.ok(!/\b[a-z]+[A-Z][a-zA-Z]*\b|\w_\w/.test(fuori), `${chiave}: c'è un nome da programmatore: «${frase}»`);
}

test('sentinella: ogni impostazione dei default ha una frase in parole, o un\'esclusione col motivo', () => {
  const senza = [];
  for (const chiave of foglie(C.DEFAULT_SETTINGS)) {
    if (K.esclusa(chiave)) continue;
    const v = K.voce(chiave);
    if (!v) { senza.push(chiave); continue; }
    if (v.segreto) {
      leggibile(K.fraseCambio({ chiave, segreto: true, vuotoPrima: true, vuotoDopo: false }), chiave);
      continue;
    }
    const def = chiave.split('.').reduce((o, k) => (o ? o[k] : undefined), C.DEFAULT_SETTINGS);
    const altro = typeof def === 'boolean' ? !def : (typeof def === 'number' ? def + 1 : (Array.isArray(def) ? ['esempio.it'] : 'altro'));
    leggibile(K.fraseCambio({ chiave, prima: def, dopo: altro }), chiave);
  }
  assert.deepEqual(senza, [], `impostazioni senza frase per il loro evento: ${senza.join(', ')} — aggiungile a VOCI (o a ESCLUSIONI col perché) in src/shared/cambi.js`);
});

test('sentinella: quello che la chat sa impostare ha una frase (e non è escluso)', () => {
  const campioni = ['scuro', 'grande', 'sì', 'no', 'attiva', '12', '1.5', 'privacy', 'automatico', 'off', 'openrouter',
    'sk-or-v1-abcdefgh1234', '20 euro', 'più vivaci', 'delicata', 'media', 'powershell', 'Rispondi breve.', 'nessuno'];
  const percorsi = new Set();
  for (const setter of P.PREF_SETTERS) {
    for (const v of campioni) {
      let r = null;
      try { r = setter.build(v); } catch (_) { r = null; }
      if (r && r.partial) for (const p of foglie(r.partial)) percorsi.add(p);
    }
  }
  assert.ok(percorsi.size > 20, 'troppo poche preferenze trovate: la sentinella non sta guardando');
  for (const chiave of percorsi) {
    assert.ok(!K.esclusa(chiave), `${chiave} si imposta dalla chat ma è esclusa dal registro dei cambi`);
    assert.ok(K.voce(chiave), `${chiave} si imposta dalla chat ma non ha una frase in src/shared/cambi.js`);
  }
});

test('sentinella: ogni campo della pagina Preferenze ha la sua frase', () => {
  const src = sorgentePagina();
  const campi = new Set([...src.matchAll(/case '([a-zA-Z.]+)': return \$\(/g)].map((m) => m[1]));
  assert.ok(campi.size >= 10, 'la pagina Preferenze non ha più i suoi campi dove la sentinella li cerca');
  for (const chiave of campi) assert.ok(K.voce(chiave), `il campo ${chiave} delle Preferenze non ha una frase`);
});

test('ogni token estetico ha il suo nome nella frase', () => {
  const T = globalThis.SN_THEME_TOKENS;
  for (const nome of T.names()) {
    const f = K.fraseCambio({ chiave: `themeTokens.${nome}`, prima: undefined, dopo: '#123456' });
    assert.ok(!f.includes('un dettaglio'), `il token ${nome} non ha un'etichetta`);
    leggibile(f, `themeTokens.${nome}`);
  }
});

test('ogni esclusione dice perché', () => {
  for (const [k, motivo] of Object.entries(K.ESCLUSIONI)) {
    assert.ok(typeof motivo === 'string' && motivo.trim().length > 20, `${k}: l'esclusione non dice perché`);
  }
});

test('criterio 1: «tema: chiaro → scuro», col nome della pagina Preferenze', () => {
  const cambi = K.cambiImpostazioni({ theme: 'light' }, { theme: 'dark' }, S.normalizza);
  assert.deepEqual(cambi, [{ chiave: 'theme', prima: 'light', dopo: 'dark' }]);
  assert.equal(K.frase({ cambi }), 'tema: chiaro → scuro');
  assert.equal(K.provenienza({ via: 'interfaccia', dove: 'preferences' }), 'dalle Preferenze');
  assert.equal(K.provenienza({ via: 'chat' }), 'dalla chat');
});

test('una chiave che manca nel salvato non sembra cambiata (i default si fondono prima del confronto)', () => {
  assert.deepEqual(K.cambiImpostazioni(undefined, { theme: 'system' }, S.normalizza), []);
  assert.deepEqual(K.cambiImpostazioni({}, { ...C.DEFAULT_SETTINGS }, S.normalizza), []);
});

test('i segreti non entrano nel registro: né il valore di prima né quello di dopo', () => {
  const cambi = K.cambiImpostazioni({ apiKeys: { openrouter: 'sk-vecchia' } }, { apiKeys: { openrouter: 'sk-nuova-123' } }, S.normalizza);
  assert.equal(cambi.length, 1);
  assert.ok(!JSON.stringify(cambi).includes('sk-'), 'una chiave è finita nel registro');
  assert.equal(K.fraseCambio(cambi[0]), 'chiave OpenRouter: cambiata');
  assert.equal(K.annullabile({ cambi }), false);
  for (const [k, prima, dopo] of [['proxy', { datacenter: 'http://u:p@a' }, { datacenter: 'http://u:q@b' }],
    ['security', { safeBrowse: { safeBrowsingKey: 'AIza1' } }, { safeBrowse: { safeBrowsingKey: 'AIza2' } }]]) {
    const c = K.cambiImpostazioni({ [k]: prima }, { [k]: dopo }, S.normalizza);
    assert.ok(c.length === 1 && c[0].segreto, `${k}: il valore non è trattato da segreto`);
  }
});

test('le scritture escluse non diventano un evento', () => {
  const cambi = K.cambiImpostazioni(
    { proxy: { lastCountry: 'us' }, security: { cookies: { bozza: 'a' } } },
    { proxy: { lastCountry: 'fr' }, security: { cookies: { bozza: 'ab' } } },
    S.normalizza,
  );
  assert.deepEqual(cambi, []);
});

test('criterio 4: i passi di un cursore si fondono in UN evento, e tornare all\'inizio non lascia niente', () => {
  const t0 = Date.parse('2026-10-01T10:00:00Z');
  const ev = (i, prima, dopo) => ({
    id: `c${i}`, ts: new Date(t0 + i * 300).toISOString(), tipo: 'impostazioni', via: 'interfaccia', dove: 'preferences',
    cambi: [{ chiave: 'textScale', prima, dopo }],
  });
  let ultimo = ev(0, 1, 1.1);
  for (let i = 1; i < 6; i++) {
    const n = ev(i, 1 + i * 0.1, 1 + (i + 1) * 0.1);
    assert.ok(K.fondibile(ultimo, n), `il passo ${i} non si fonde`);
    ultimo = K.fondi(ultimo, n);
  }
  assert.equal(ultimo.id, 'c0');
  assert.equal(K.frase(ultimo), 'dimensione del testo: 100% → 160%');
  assert.equal(K.fondi(ultimo, ev(9, 1.6, 1)), null);
  // La chat non si fonde mai: due richieste sono due eventi.
  assert.equal(K.fondibile({ ...ev(0, 1, 2), via: 'chat' }, { ...ev(1, 2, 3), via: 'chat' }), false);
  // Dopo una pausa lunga è un cambio nuovo.
  assert.equal(K.fondibile(ev(0, 1, 2), { ...ev(1, 2, 3), ts: new Date(t0 + K.FINESTRA_FUSIONE_MS + 1000).toISOString() }), false);
});

test('#1490: lo zoom ritoccato tre volte a secondi di distanza è UN cambio, «125% → 100%», e si annulla fino a 125%', () => {
  const t0 = Date.parse('2026-10-21T09:50:00Z');
  const zoom = (s, prima, dopo, extra = {}) => ({
    id: `z${s}`, ts: new Date(t0 + s * 1000).toISOString(), tipo: 'zoom', via: 'interfaccia', dove: 'zoom',
    cambi: [{ chiave: 'zoom:youtube.com', prima, dopo }], ...extra,
  });
  let ultimo = zoom(0, 125, 114);
  for (const [s, prima, dopo] of [[12, 114, 87], [40, 87, 100]]) {
    const n = zoom(s, prima, dopo);
    assert.ok(K.fondibile(ultimo, n), `il ritocco dopo ${s} s non si fonde`);
    ultimo = K.fondi(ultimo, n);
  }
  assert.equal(ultimo.id, 'z0');
  assert.equal(ultimo.ts, zoom(0, 0, 0).ts, 'la riga resta all’ora del primo ritocco');
  assert.equal(ultimo.agg, zoom(40, 0, 0).ts);
  assert.equal(K.frase(ultimo), 'zoom di youtube.com: 125% → 100%');
  assert.deepEqual(ultimo.cambi, [{ chiave: 'zoom:youtube.com', prima: 125, dopo: 100 }]);
  // Un altro sito, un'altra strada o un annullo in mezzo sono un cambio a parte.
  assert.equal(K.fondibile(ultimo, { ...zoom(50, 100, 90), cambi: [{ chiave: 'zoom:example.org', prima: 100, dopo: 90 }] }), false);
  assert.equal(K.fondibile(ultimo, zoom(50, 100, 90, { via: 'chat' })), false);
  assert.equal(K.fondibile(ultimo, zoom(50, 100, 125, { annulla: 'z0' })), false);
  assert.equal(K.fondibile(ultimo, zoom(40 + K.FINESTRA_FUSIONE_MS / 1000 + 1, 100, 90)), false, 'dopo una pausa lunga è un cambio nuovo');
});

test('annullare rimette i valori di prima, anche dentro le mappe sostituite intere', () => {
  const evento = { cambi: [
    { chiave: 'theme', prima: 'light', dopo: 'dark' },
    { chiave: 'themeTokens.button.bg', prima: undefined, dopo: '#ff0000' },
    { chiave: 'security.cookies.mode', prima: 'default', dopo: 'privacy' },
  ] };
  const parziale = K.annulloImpostazioni(evento, { themeTokens: { 'button.bg': '#ff0000', accent: '#111111' } }, S.REPLACE_KEYS);
  assert.deepEqual(parziale, { theme: 'light', themeTokens: { accent: '#111111' }, security: { cookies: { mode: 'default' } } });
  assert.equal(K.livello(evento), 2, 'rimettere la gestione dei cookie chiede la conferma che chiede cambiarla');
  assert.equal(K.livello({ cambi: [evento.cambi[0]] }), 1);
  const timer = (id) => ({ chiave: `timer:${id}`, prima: null, dopo: { id } });
  assert.equal(K.livello({ cambi: [timer('a')] }), 1);
  assert.equal(K.livello({ cambi: [timer('a'), timer('b')] }), 2, 'togliere più timer insieme chiede conferma, come CANCELLA_SVEGLIA');
});

test('annullare un cambio a un elenco di siti tocca solo i siti di quel cambio, non quelli cambiati dopo', () => {
  const blocca = { cambi: [{ chiave: 'security.siteBlock.blacklist', prima: ['x.it'], dopo: ['x.it', 'a.it'] }] };
  const adesso = { security: { siteBlock: { blacklist: ['x.it', 'a.it', 'b.it'] } } };
  assert.deepEqual(K.annulloImpostazioni(blocca, adesso, S.REPLACE_KEYS).security.siteBlock.blacklist, ['x.it', 'b.it']);
  // Al rovescio: un «togli» annullato rimette il sito tolto al suo posto, e non riporta quelli tolti dopo.
  const togli = { cambi: [{ chiave: 'blocklist', prima: ['a.it', 'b.it', 'c.it'], dopo: ['a.it', 'c.it'] }] };
  assert.deepEqual(K.annulloImpostazioni(togli, { blocklist: ['a.it', 'd.it'] }, S.REPLACE_KEYS).blocklist, ['a.it', 'b.it', 'd.it']);
  // Un elenco che prima non c'era.
  const primo = { cambi: [{ chiave: 'security.cookies.trustedSites', prima: undefined, dopo: ['a.it'] }] };
  assert.deepEqual(K.annulloImpostazioni(primo, { security: { cookies: { trustedSites: ['a.it', 'b.it'] } } }, S.REPLACE_KEYS)
    .security.cookies.trustedSites, ['b.it']);
});

test('un annullo annullato rimette in piedi il cambio di prima', () => {
  const lista = [{ id: 'c1' }, { id: 'c2', annulla: 'c1' }];
  assert.equal(K.annullati(lista).get('c1'), 'c2');
  const ancora = [...lista, { id: 'c3', annulla: 'c2' }];
  assert.equal(K.annullati(ancora).has('c1'), false);
  assert.equal(K.annullati(ancora).get('c2'), 'c3');
});

test('timer e sveglie: crearli, toglierli e spostarli sono cambi; suonare, fermarli e la pausa no', () => {
  const adesso = Date.parse('2026-10-01T10:00:00Z');
  const t = { id: 'a', label: 'pasta', startedAt: new Date(adesso).toISOString(), endsAt: new Date(adesso + 600000).toISOString(), paused: false };
  const nuovo = K.cambiTimer([], [t], adesso);
  assert.equal(K.fraseCambio(nuovo[0]), 'nuovo timer «pasta», 10 min');
  assert.equal(K.fraseCambio(K.cambiTimer([t], [], adesso)[0]), 'tolto il timer «pasta»');
  assert.deepEqual(K.cambiTimer([t], [{ ...t, ringing: true }], adesso), []);
  assert.deepEqual(K.cambiTimer([{ ...t, ringing: true }], [], adesso), []);
  assert.deepEqual(K.cambiTimer([t], [{ ...t, paused: true, remainingMs: 1000 }], adesso), []);
  const sv = { id: 's', kind: 'alarm', label: 'palestra', startedAt: '', endsAt: '2026-10-02T05:00:00Z', atTime: '07:00', repeat: ['lun'] };
  const spostata = K.cambiTimer([sv], [{ ...sv, atTime: '07:30', endsAt: '2026-10-02T05:30:00Z' }], adesso);
  assert.match(K.fraseCambio(spostata[0]), /sveglia «palestra» delle 07:00 .*→ 07:30/);
  // Annullare un timer creato lo toglie; annullare un timer tolto lo rimette, se non sarebbe già scaduto.
  assert.deepEqual(K.annulloTimer({ cambi: nuovo }, [t], adesso).lista, []);
  const tolto = K.cambiTimer([t], [], adesso);
  assert.equal(K.annulloTimer({ cambi: tolto }, [], adesso).lista[0].id, 'a');
  const tardi = K.annulloTimer({ cambi: tolto }, [], adesso + 3600000);
  assert.equal(tardi.lista.length, 0);
  assert.equal(tardi.saltati.length, 1);
});

test('regole del proxy: aggiunta, tolta, annullata', () => {
  const c = K.cambiRegoleProxy({}, { 'netflix.com': { country: 'us', tier: null, ts: 'x' } });
  assert.equal(K.fraseCambio(c[0]), 'netflix.com sempre da Stati Uniti');
  assert.deepEqual(K.cambiRegoleProxy({ 'a.it': { country: 'us', ts: '1' } }, { 'a.it': { country: 'us', ts: '2' } }), []);
  assert.deepEqual(K.annulloRegoleProxy({ cambi: c }, { 'netflix.com': { country: 'us' } }), {});
});

test('per il modello: righe con id, provenienza e stato, e il conto di quelle lasciate fuori', () => {
  const adesso = Date.parse('2026-10-01T10:00:00Z');
  const lista = [
    { id: 'c1', ts: new Date(adesso - 600000).toISOString(), tipo: 'impostazioni', via: 'interfaccia', dove: 'preferences', cambi: [{ chiave: 'theme', prima: 'light', dopo: 'dark' }] },
    { id: 'c2', ts: new Date(adesso - 60000).toISOString(), tipo: 'impostazioni', via: 'chat', annulla: 'c1', cambi: [{ chiave: 'theme', prima: 'dark', dopo: 'light' }] },
  ];
  const { righe, tolti } = K.righePerModello(lista, { adesso, max: 40 });
  assert.equal(tolti, 0);
  assert.match(righe[0], /c1: tema: chiaro → scuro \(annullato da c2\)/);
  assert.match(righe[0], /dalle Preferenze/);
  assert.match(righe[1], /annulla c1/);
  assert.equal(K.righePerModello(lista, { adesso, max: 1 }).tolti, 1);
});

test('#867.3: lo zoom di una pagina di Filo si dice col nome della pagina, quello di un sito col dominio', () => {
  const z = (host) => K.fraseCambio({ chiave: `zoom:${host}`, prima: 100, dopo: 125 });
  assert.equal(z('filo://newtab'), 'zoom della home: 100% → 125%');
  assert.equal(z('newtab'), 'zoom della home: 100% → 125%');
  assert.equal(z('filo://preferences'), 'zoom delle Preferenze: 100% → 125%');
  assert.equal(z('filo://downloads'), 'zoom dei Download: 100% → 125%');
  assert.equal(z('filo://editor'), 'zoom dell\'Editor: 100% → 125%');
  assert.equal(z('example.com'), 'zoom di example.com: 100% → 125%');
  assert.equal(z('filo://una-pagina-nuova'), 'zoom di una pagina di Filo: 100% → 125%');
  // Un sito di rete interna col nome di una proprietà di ogni oggetto non è una pagina di Filo, e la frase regge.
  assert.equal(z('constructor'), 'zoom di constructor: 100% → 125%');
  assert.equal(z('filo://constructor'), 'zoom di una pagina di Filo: 100% → 125%');
  // Ogni pagina che il protocollo serve ha il suo nome: nessuna frase porta l'indirizzo interno.
  for (const dir of fs.readdirSync(path.join(radice, 'src', 'pages'))) {
    const host = dir === 'dashboard' ? 'newtab' : dir;
    const f = z(`filo://${host}`);
    assert.ok(!f.includes('filo:') && !f.includes('una pagina di Filo'), `${host}: «${f}»`);
  }
  // La provenienza dice le stesse pagine con la stessa parola.
  assert.equal(K.provenienza({ via: 'interfaccia', dove: 'newtab' }), 'dalla home');
  assert.equal(K.provenienza({ via: 'interfaccia', dove: 'preferences' }), 'dalle Preferenze');
});

test('#1638: al modello va un solo zoom per pagina, l\'ultimo, e solo se recente; gli altri cambi restano', () => {
  const adesso = Date.parse('2026-10-01T10:00:00Z');
  const lista = [];
  const pagine = ['filo://newtab', 'example.com', 'youtube.com'];
  for (let i = 0; i < 30; i++) {
    const ts = new Date(adesso - (60 - i) * 60000).toISOString();
    lista.push({ id: `z${i}`, ts, tipo: 'zoom', via: 'interfaccia', dove: 'zoom', cambi: [{ chiave: `zoom:${pagine[i % 3]}`, prima: 100 + i, dopo: 101 + i }] });
  }
  lista.push({ id: 'zvecchio', ts: new Date(adesso - K.ZOOM_PER_MODELLO_MS - 60000).toISOString(), tipo: 'zoom', via: 'interfaccia', dove: 'zoom', cambi: [{ chiave: 'zoom:vecchio.org', prima: 100, dopo: 150 }] });
  lista.push({ id: 'zannoso', ts: new Date(adesso - 16 * 24 * 3600000).toISOString(), tipo: 'zoom', via: 'interfaccia', dove: 'zoom', cambi: [{ chiave: 'zoom:example.com', prima: 90, dopo: 80 }] });
  lista.push({ id: 'ctema', ts: new Date(adesso - 30 * 60000).toISOString(), tipo: 'impostazioni', via: 'chat', cambi: [{ chiave: 'theme', prima: 'light', dopo: 'dark' }] });
  const { righe, tolti } = K.righePerModello(lista, { adesso, max: 40 });
  const zoom = righe.filter((r) => r.includes('zoom'));
  assert.equal(zoom.length, 3, righe.join('\n'));
  assert.ok(zoom.some((r) => /z27: zoom della home: 127% → 128% \(l'ultimo di 10 cambi di zoom/.test(r)), zoom.join('\n'));
  assert.ok(zoom.some((r) => /z28: zoom di example\.com: 128% → 129%/.test(r)));
  assert.ok(zoom.some((r) => /z29: zoom di youtube\.com: 129% → 130%/.test(r)));
  assert.ok(!righe.some((r) => r.includes('vecchio.org') || r.includes('zannoso')), 'uno zoom scaduto non compare');
  assert.ok(righe.some((r) => r.includes('ctema: tema: chiaro → scuro')), 'il tema dello stesso periodo compare');
  assert.equal(tolti, 0, 'gli zoom raggruppati non contano fra i cambi lasciati fuori');
});

test('la ricerca della chat fra i cambi si allarga come quella fra le conversazioni: una parola in più non fa sparire il cambio (#868.1)', () => {
  require('../../src/shared/chatArchive.js');
  const adesso = Date.parse('2026-10-01T10:00:00Z');
  const lista = [
    { id: 'c1', ts: new Date(adesso - 86400000).toISOString(), tipo: 'impostazioni', via: 'chat', cambi: [{ chiave: 'theme', prima: 'light', dopo: 'dark' }] },
    { id: 'c2', ts: new Date(adesso - 3600000).toISOString(), tipo: 'impostazioni', via: 'chat', cambi: [{ chiave: 'cursorBlinkMs', prima: 500, dopo: 900 }] },
  ];
  const stretta = K.cercaPerChat(lista, 'tema scuro');
  assert.deepEqual(stretta.cambi.map((c) => c.id), ['c1']);
  assert.equal(stretta.allargata, false);
  for (const q of ['cambio tema scuro', 'rimetti il tema scuro di ieri?', 'il «tema» scuro!']) {
    const r = K.cercaPerChat(lista, q);
    assert.deepEqual(r.cambi.map((c) => c.id), ['c1'], q);
    assert.equal(r.cambi[0].frase, 'tema: chiaro → scuro');
  }
  assert.equal(K.cercaPerChat(lista, 'cambio tema scuro').allargata, true, 'il modello deve sapere che ha trovato con meno parole');
  // Senza una parola che distingue non si tira fuori mezzo registro.
  assert.deepEqual(K.cercaPerChat(lista, 'di ieri').cambi, []);
  assert.deepEqual(K.cercaPerChat(lista, 'sveglia').cambi, []);
});
