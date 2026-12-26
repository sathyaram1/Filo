// Sentinella delle icone delle azioni dell'agente (src/shared/actionIcons.js):
// ogni azione registrata in actionLevels.js ha un'icona, ogni icona nominata
// esiste davvero nella libreria, e ogni SVG rispetta la famiglia di Filo
// (24×24, outline, tratto 1.75, niente testo, niente riempimenti).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const src = join(__dirname, '..', '..', 'src');
const shared = join(src, 'shared');
require(join(shared, 'icons.js'));
require(join(shared, 'preferences.js'));
require(join(shared, 'themeTokens.js'));
require(join(shared, 'cmdClassify.js'));
require(join(shared, 'actionLevels.js'));
require(join(shared, 'actionIcons.js'));
require(join(shared, 'esitoAzione.js'));
require(join(shared, 'righeAttivita.js'));

const AI = globalThis.SN_ACTION_ICONS;
const ICONS = globalThis.SN_ICONS;
const REGISTRY = globalThis.SN_ACTION_LEVELS.REGISTRY;

test('ogni azione registrata ha un\'icona sua (non il ripiego)', () => {
  const senza = Object.keys(REGISTRY).filter((t) => !AI.AZIONI[t]);
  assert.deepEqual(senza, [], `azioni senza icona in actionIcons.js: ${senza.join(', ')}`);
});

test('ogni azione in AZIONI esiste nel registro dei livelli (niente voci morte)', () => {
  const morte = Object.keys(AI.AZIONI).filter((t) => !REGISTRY[t]);
  assert.deepEqual(morte, [], `voci di AZIONI che non sono più azioni: ${morte.join(', ')}`);
});

test('ogni nome di icona citato esiste nella libreria', () => {
  const tutti = { ...AI.AZIONI, ...AI.PREVISTE, ...AI.STATI, ...AI.MAZZI, _ripiego: AI.RIPIEGO };
  const mancanti = Object.entries(tutti)
    .filter(([, n]) => typeof ICONS[n] !== 'function')
    .map(([t, n]) => `${t}→${n}`);
  assert.deepEqual(mancanti, []);
});

// #1103 — la tabella c'era e nessuna pagina la caricava: il blocco di attività disegnava le emoji di una seconda tabella.
test('chi disegna il blocco di attività carica la libreria e la tabella delle icone, prima di usarle', () => {
  const pagine = readdirSync(join(src, 'pages'), { recursive: true }).map(String).filter((p) => p.endsWith('.html'))
    .map((p) => [p, readFileSync(join(src, 'pages', p), 'utf8')]).filter(([, html]) => html.includes('dashboard-attivita.js"'));
  assert.ok(pagine.length >= 2, 'home e Mazzi');
  for (const [p, html] of pagine) {
    const posto = ['shared/icons.js"', 'shared/actionIcons.js"', 'dashboard-attivita.js"'].map((s) => html.indexOf(s));
    assert.ok(posto[0] > 0 && posto[0] < posto[1] && posto[1] < posto[2], `${p}: ordine ${posto}`);
  }
});

test('le righe del diario danno una chiave della tabella, mai un disegno loro', () => {
  for (const f of ['shared/righeAttivita.js', 'shared/esitoAzione.js', 'pages/decks/decks-attesa.js']) {
    const codice = readFileSync(join(src, f), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(codice, /\bicone?\s*:/i, `${f}: niente tabelle di icone`);
    assert.doesNotMatch(codice, /\p{Extended_Pictographic}/u, `${f}: niente emoji`);
  }
  const RA = globalThis.SN_RIGHE_ATTIVITA;
  const icona = (a) => AI.nome(RA.rigaArchivio(a).icona);
  assert.equal(icona({ type: 'TIMER', secondi: 300, _executed: true }), 'timer');
  assert.equal(icona({ type: 'TIMER', _executed: false, _output: { error: 'x' } }), 'warning');
  assert.equal(icona({ type: 'INVIA_FEEDBACK', testo: 'x', _executed: false, _confirm: { text: 'Inviare?' } }), 'question');
  assert.equal(icona({ type: 'NAVIGA', _executed: false, _output: { blocked: 'segreto', frase: 'fermato' } }), 'blocked');
  assert.equal(icona({ type: 'CERCA_CHAT', _auto: true, _executed: true }), 'history');
  assert.equal(icona({ type: 'NAVIGA', url: 'https://a.example', _executed: true }), 'openTab');
  assert.equal(icona({ type: 'LEZIONE_IMPARATA', _executed: true, _output: { imparato: { text: 'x' } } }), 'memory');
});

test('ogni azione del registro che ha una riga prende la sua icona e dice una frase', () => {
  const RA = globalThis.SN_RIGHE_ATTIVITA;
  for (const type of Object.keys(REGISTRY)) {
    const r = RA.rigaArchivio({ type, _executed: true, _output: {} });
    if (!r) continue;
    assert.equal(AI.nome(r.icona), AI.AZIONI[type], type);
    // Un segno passato ad aPezzi al posto dei pezzi si mangiava la frase, e in chat restava solo lui.
    assert.match(r.text, /\p{L}{3}/u, `${type}: la riga dice «${r.text}»`);
    assert.deepEqual(Object.keys(r).filter((k) => /^\d+$/.test(k) || k === 'icon'), [], `${type}: riga con la firma vecchia`);
  }
  const cambiata = RA.rigaArchivio({ type: 'IMPOSTA_GESTIONE', _executed: true, _cambi: [{ frase: 'Limite: 11 → 15' }], _output: {} });
  assert.equal(cambiata.text, 'Cambiato · Limite: 11 → 15');
});

test('ogni strumento della chat dei Mazzi ha la sua icona', () => {
  const codice = readFileSync(join(src, 'main/services/chatDeiMazziStrumenti.js'), 'utf8');
  const tipi = [...codice.match(/const TIPI = \{([\s\S]*?)\};/)[1].matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(Object.keys(AI.MAZZI).sort(), tipi.sort());
  for (const t of tipi) assert.notEqual(AI.nome(t), AI.RIPIEGO, t);
});

test('nome() è insensibile alle maiuscole e ripiega sul logo per i tipi ignoti', () => {
  assert.equal(AI.nome('cerca_web'), 'searchWeb');
  assert.equal(AI.nome('CERCA_WEB'), 'searchWeb');
  assert.equal(AI.nome('BOH'), 'filoLogo');
  assert.equal(AI.nome(''), 'filoLogo');
  assert.equal(AI.nome(null), 'filoLogo');
});

test('APRI_APP mostra l\x27icona dell\x27app aperta, la griglia solo per un\x27app ignota', () => {
  assert.equal(AI.nome('APRI_APP', { app: 'Mazzi' }), 'decks');
  assert.equal(AI.nome('APRI_APP', { id: 'editor' }), 'editor');
  assert.equal(AI.nome('APRI_APP', { app: 'boh' }), 'apps');
  assert.equal(AI.nome('APRI_APP'), 'apps');
  assert.equal(AI.nome('APRI_APP', { app: '__proto__' }), 'apps');
  for (const n of Object.values(AI.APP)) assert.equal(typeof ICONS[n], 'function', n);
  assert.equal(AI.svg('APRI_APP', 14, { app: 'mazzi' }), ICONS.decks(14));
});

test('svg() restituisce un SVG della taglia chiesta (14 di default)', () => {
  const s = AI.svg('TIMER', 16);
  assert.ok(s.startsWith('<svg'));
  assert.match(s, /width="16" height="16"/);
  assert.match(AI.svg('TIMER'), /width="14" height="14"/);
  assert.equal(AI.svg('BOH', 12), ICONS.filoLogo(12));
});

test('le icone delle azioni rispettano la famiglia (24×24, outline, 1.75, dentro il margine)', () => {
  const nomi = new Set([...Object.values(AI.AZIONI), ...Object.values(AI.PREVISTE), ...Object.values(AI.STATI), ...Object.values(AI.MAZZI)]);
  // `translate` è un'icona storica (glifi 文/A disegnati come path) e sfora
  // il margine di 1px: la regola vale per quelle disegnate per le azioni.
  const storiche = new Set(['translate']);
  for (const n of nomi) {
    const s = ICONS[n](20);
    assert.match(s, /viewBox="0 0 24 24"/, n);
    assert.match(s, /stroke-width="1.75"/, n);
    assert.match(s, /fill="none"/, n);
    assert.doesNotMatch(s, /<text/, `${n}: niente <text>`);
    assert.doesNotMatch(s, /fill="(?!none)/, `${n}: niente riempimenti`);
    // Coordinate assolute (x/y/cx/cy e i comandi M/L/H/V maiuscoli) entro
    // il quadro 24×24 con il margine di 2px: un tratto che sfora si taglia.
    const nums = [];
    for (const m of s.matchAll(/\b(?:x|y|cx|cy)="(-?[\d.]+)"/g)) nums.push(Number(m[1]));
    for (const m of s.matchAll(/[MLHV]\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?/g)) {
      nums.push(Number(m[1]));
      if (m[2] !== undefined) nums.push(Number(m[2]));
    }
    const fuori = storiche.has(n) ? [] : nums.filter((v) => v < 2 || v > 22);
    assert.deepEqual(fuori, [], `${n}: coordinate fuori dal margine: ${fuori.join(', ')}`);
  }
});
