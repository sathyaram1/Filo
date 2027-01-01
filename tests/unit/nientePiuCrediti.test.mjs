// #3148, #3239 — Filo non ha più crediti: nessuna scritta che si vede ne parla. Restano fuori le novità già uscite e i
// crediti dell'account Claude delle routine, che vede solo l'owner in Gestione.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CREDITI = /(?<![\w\-="'.#[/])crediti(?![\w\-])/i;

const FUORI = new Set([
  'src/shared/patchNotes.js',
  'src/shared/routineSessioni.js',
  'src/shared/routineCrediti.js',
  'src/pages/manage/manageCrediti.js',
]);
const DELLE_ROUTINE = [
  'Il server dice che questo account non può toccare i crediti: serve quello del proprietario.',
  'Crediti', // la linguetta della Gestione
];
// I nomi con cui chi gestisce Filo può ancora chiedere il tetto tolto, e la risposta che gli dice cosa vale adesso.
const DEL_TETTO_TOLTO = [
  'tetto elargibile dei crediti', 'tetto dei crediti', 'crediti elargibili', 'quota crediti',
  'Il tetto elargibile dei crediti non c\'è più: i crediti non si regalano, ogni posto ha questo limite a settimana. Chi resta fuori perché Filo è pieno dipende da «Posti massimi».',
];
const ECCEZIONI = {
  'src/main/services/erroriChiamate.js': DELLE_ROUTINE,
  'src/shared/impostazioniGestione.js': [...DELLE_ROUTINE, ...DEL_TETTO_TOLTO],
  'src/pages/manage/manage.html': DELLE_ROUTINE,
};

// Il vecchio conto detto con altre parole. Restano il conto in banca dell'utente e quello della sua chiave OpenRouter.
const CONTO = /(?<![\w\-="'.#[/])(?:sald[oi]|portafogli[oa]?)(?![\w\-])/i;
const ALTRI_CONTI = /saldo contabile|nomi, codici, saldi, salute|il saldo della chiave|come il saldo o il testo di una mail/gi;

/** Parla dei crediti tolti: quelli «delle routine» esistono ancora, e si nominano così. PURA. */
function parlaDiCrediti(testo, nome) {
  const t = testo.replace(/crediti delle routine/gi, '').replace(ALTRI_CONTI, '');
  return (CREDITI.test(t) || CONTO.test(t)) && !(ECCEZIONI[nome] || []).includes(testo);
}

function* file(dir) {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) { if (nome !== 'node_modules' && nome !== 'engines') yield* file(p); continue; }
    if (/\.(js|mjs|html)$/.test(nome)) yield p;
  }
}

/** I pezzi di testo scritti nelle stringhe di un sorgente: i nomi interni di una parola minuscola non si vedono. PURA. */
function scritteJs(testo) {
  const out = [];
  const visita = (n) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) {
      if (/\s/.test(n.text) || /^[A-Z]/.test(n.text)) out.push(n.text);
    }
    ts.forEachChild(n, visita);
  };
  visita(ts.createSourceFile('x.js', testo, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS));
  return out;
}

function scritteHtml(testo) {
  const senza = testo.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const out = [];
  const corpo = senza.replace(/<script[^>]*>([\s\S]*?)<\/script>/gi, (_t, js) => { out.push(...scritteJs(js)); return ' '; });
  for (const m of corpo.matchAll(/\b(?:title|placeholder|alt|aria-label|data-hint)="([^"]*)"/g)) out.push(m[1]);
  out.push(...corpo.split(/<[^>]*>/));
  return out.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

test('il controllo vede una scritta coi crediti e lascia stare i nomi interni', () => {
  const vede = (js) => scritteJs(js).filter((t) => CREDITI.test(t)).length;
  assert.equal(vede("f('Hai finito i crediti.')"), 1);
  assert.equal(vede('f(`Ti restano ${n} crediti`)'), 1);
  assert.equal(vede("f('Crediti')"), 1);
  assert.equal(vede("f('crediti', 'mg-crediti'); // i crediti di Filo"), 0);
  assert.equal(vede("q('.mg-tab[data-tab=\"crediti\"] span')"), 0);
  assert.equal(scritteHtml('<!-- i crediti --><p title="I tuoi crediti">Uso</p>').filter((t) => CREDITI.test(t)).length, 1);
});

test('le eccezioni valgono per la loro scritta e nel loro file, non per tutto il file', () => {
  const gestione = 'src/shared/impostazioniGestione.js';
  assert.equal(parlaDiCrediti('tetto dei crediti', gestione), false);
  assert.equal(parlaDiCrediti('tetto dei crediti', 'src/shared/onboarding.js'), true);
  assert.equal(parlaDiCrediti('Hai finito i crediti.', gestione), true);
  assert.equal(parlaDiCrediti('i giudici, i crediti delle routine, le pause', 'src/shared/capabilities.js'), false);
  assert.equal(parlaDiCrediti('i crediti delle routine e i tuoi crediti', 'src/shared/capabilities.js'), true);
});

test('il vecchio conto si riconosce anche come saldo o portafoglio, non quello della banca', () => {
  const nome = 'src/shared/i18n.js';
  assert.equal(parlaDiCrediti('di cui stato del computer %s e saldo %s.', nome), true);
  assert.equal(parlaDiCrediti('la chiave del tuo portafoglio', nome), true);
  assert.equal(parlaDiCrediti('ha letto 0 portafogli invece di ', nome), true);
  assert.equal(parlaDiCrediti('non il resto, come il saldo o il testo di una mail', nome), false);
  assert.equal(parlaDiCrediti('guardi il saldo della chiave', nome), false);
});

test('nessuna scritta dell’app, dei giochi o dei testi allegati parla di crediti né del vecchio conto', () => {
  const trovate = [];
  for (const radice of ['src', 'giochi']) {
    for (const p of file(join(ROOT, radice))) {
      const nome = relative(ROOT, p).split(sep).join('/');
      if (FUORI.has(nome)) continue;
      const testo = readFileSync(p, 'utf8');
      if (!/crediti|sald[oi]|portafogli/i.test(testo)) continue;
      for (const t of p.endsWith('.html') ? scritteHtml(testo) : scritteJs(testo)) {
        if (parlaDiCrediti(t, nome)) trovate.push(`${nome}: ${t.slice(0, 160)}`);
      }
    }
  }
  for (const p of readdirSync(join(ROOT, 'build')).filter((n) => n.endsWith('.txt')).map((n) => join('build', n))
    .concat(readdirSync(join(ROOT, 'transparency')).filter((n) => n.endsWith('.md')).map((n) => join('transparency', n)), 'README.md')) {
    readFileSync(join(ROOT, p), 'utf8').split('\n').forEach((r, i) => { if (parlaDiCrediti(r, p)) trovate.push(`${p}:${i + 1}: ${r.slice(0, 160)}`); });
  }
  assert.deepEqual(trovate, []);
});
