// Unit test per src/shared/editorSummary.js e per il ponte main
// services/editorFiles.js — il RIASSUNTO per file che entra nel contesto di Filo
// (#379.5) e la lettura ON-DEMAND del contenuto completo di un file.
//
// Asserisce il SUCCESSO della feature, non l'assenza di errori:
//   - con PIÙ file, il contesto costruito per Filo contiene UN riassunto per
//     file e NON il testo integrale (il corpo lungo non compare);
//   - un file senza riassunto AI ripiega su un estratto (contesto mai vuoto);
//   - la lettura on-demand (readFile) ritorna il CONTENUTO del file richiesto;
//   - il riassunto si rigenera solo quando il file cambia in modo significativo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const SHARED = join(__dirname, '..', '..', 'src', 'shared');
require(join(SHARED, 'editorStore.js'));
require(join(SHARED, 'editorVersions.js'));
require(join(SHARED, 'editorNotes.js'));
require(join(SHARED, 'editorSummary.js'));
require(join(SHARED, 'constants.js'));
require(join(SHARED, 'filoContesto.js'));

const STORE = globalThis.SN_EDITOR_STORE;
const SUM = globalThis.SN_EDITOR_SUMMARY;
const PROMPTS = globalThis.SN_CONST.PROMPTS;

// Costruisce un content serializzato (albero PM-like) da righe di testo.
function contentFromLines(lines) {
  return {
    type: 'doc',
    content: lines.map((ln) => ({ type: 'paragraph', content: ln ? [{ type: 'text', text: ln }] : [] })),
  };
}

// Un file serializzato con testo e (opzionalmente) un riassunto AI già presente.
function fileWith({ id, title, lines, summary, sigWords }) {
  const meta = { title: title || 'Documento senza titolo', created: '2026-01-01T00:00:00.000Z', version: 1 };
  if (summary) meta.summary = summary;
  if (sigWords != null) meta.summarySig = { words: sigWords, at: Date.now() };
  return { id, meta, content: contentFromLines(lines || []), comments: [], modules: [] };
}

function longBody(marker) {
  // ~80 parole, tutte riconoscibili dal marker, così possiamo verificare che il
  // corpo NON finisca nel contesto (mentre il riassunto sì).
  const w = [];
  for (let i = 0; i < 80; i++) w.push(`${marker}${i}`);
  return w.join(' ');
}

test('plainText estrae il testo dal content serializzato', () => {
  const c = contentFromLines(['Prima riga', 'Seconda riga']);
  const t = SUM.plainText(c);
  assert.ok(t.includes('Prima riga'));
  assert.ok(t.includes('Seconda riga'));
});

test('con più file il contesto ha UN riassunto per file e NON il testo integrale', () => {
  const collection = {
    version: STORE.COLLECTION_VERSION,
    activeId: 'f1',
    files: [
      fileWith({ id: 'f1', title: 'Romanzo', lines: [longBody('ALFA')], summary: 'Un racconto di fantasia su un viaggio.' }),
      fileWith({ id: 'f2', title: 'Ricette', lines: [longBody('BETA')], summary: 'Elenco di ricette di cucina italiana.' }),
    ],
  };
  const ctx = SUM.buildContextFiles(collection);
  // Un elemento per file.
  assert.equal(ctx.length, 2);
  assert.deepEqual(ctx.map((f) => f.id).sort(), ['f1', 'f2']);
  // Ogni file porta il SUO riassunto AI (non l'estratto).
  const byId = Object.fromEntries(ctx.map((f) => [f.id, f]));
  assert.equal(byId.f1.source, 'ai');
  assert.equal(byId.f1.summary, 'Un racconto di fantasia su un viaggio.');
  assert.equal(byId.f2.summary, 'Elenco di ricette di cucina italiana.');

  // Il blocco per il prompt: una riga per file, con id e titolo, e SENZA il
  // corpo integrale dei documenti.
  const prompt = SUM.renderForPrompt(ctx);
  const { inizio, fine } = globalThis.SN_ESTERNO.marcature('TESTO_SALVATO');
  const lines = prompt.slice(prompt.indexOf(inizio) + inizio.length, prompt.indexOf(fine)).split('\n').filter(Boolean);
  assert.equal(lines.length, 2, 'una riga per file, dentro il recinto');
  assert.ok(prompt.includes('[f1] Romanzo:'));
  assert.ok(prompt.includes('[f2] Ricette:'));
  // Il testo integrale NON deve comparire: nessun token del corpo.
  assert.ok(!prompt.includes('ALFA0'), 'il corpo del file 1 non entra nel contesto');
  assert.ok(!prompt.includes('BETA0'), 'il corpo del file 2 non entra nel contesto');
});

test('il prompt di chat di Filo inietta i riassunti dei file, non il testo integrale', () => {
  const collection = {
    version: STORE.COLLECTION_VERSION,
    activeId: 'f1',
    files: [
      fileWith({ id: 'f1', title: 'Romanzo', lines: [longBody('ALFA')], summary: 'Un racconto di fantasia su un viaggio.' }),
      fileWith({ id: 'f2', title: 'Ricette', lines: [longBody('BETA')], summary: 'Elenco di ricette di cucina italiana.' }),
    ],
  };
  const files = SUM.renderForPrompt(SUM.buildContextFiles(collection));
  const prompt = PROMPTS.filoChat({ profilo: '', preferenze: '', stato: '', files });
  // Il prompt annuncia la sezione FILE e contiene i riassunti dei due file…
  assert.ok(prompt.includes("FILE DELL'EDITOR"));
  assert.ok(prompt.includes('Un racconto di fantasia su un viaggio.'));
  assert.ok(prompt.includes('Elenco di ricette di cucina italiana.'));
  // …e dice con quale strumento si legge un file per intero on-demand.
  assert.ok(prompt.includes('file(leggi_editor)'));
  // Ma NON il testo integrale dei documenti.
  assert.ok(!prompt.includes('ALFA0'));
  assert.ok(!prompt.includes('BETA0'));
});

test('un file senza riassunto AI ripiega su un estratto (contesto mai vuoto)', () => {
  const collection = {
    version: STORE.COLLECTION_VERSION,
    activeId: 'f1',
    files: [fileWith({ id: 'f1', title: 'Note veloci', lines: ['Comprare il latte e chiamare Marco'] })],
  };
  const ctx = SUM.buildContextFiles(collection);
  assert.equal(ctx.length, 1);
  assert.equal(ctx[0].source, 'excerpt');
  assert.ok(ctx[0].summary.includes('Comprare il latte'));
});

test('needsSummary: rigenera solo su cambiamento significativo', () => {
  // Sopra la soglia minima di parole, senza riassunto → serve.
  const noSummary = fileWith({ id: 'a', lines: [longBody('X')] });
  assert.equal(SUM.needsSummary(noSummary), true);

  // Sotto la soglia minima → non serve (il testo È la sintesi).
  const tiny = fileWith({ id: 'b', lines: ['Ciao mondo'] });
  assert.equal(SUM.needsSummary(tiny), false);

  // Riassunto fresco (firma = parole attuali) → non serve.
  const words = SUM.fileWords(noSummary);
  const fresh = fileWith({ id: 'c', lines: [longBody('X')], summary: 'Un riassunto.', sigWords: words });
  assert.equal(SUM.needsSummary(fresh), false);

  // Riassunto stantìo (il file è cresciuto molto dalla firma) → serve.
  const stale = fileWith({ id: 'd', lines: [longBody('X')], summary: 'Un riassunto.', sigWords: 1 });
  assert.equal(SUM.needsSummary(stale), true);
});

test('needsSummary: un riassunto fermato dal tetto non si richiede sullo stesso testo, sì dopo un cambio vero (#1302)', () => {
  const f = fileWith({ id: 'e', lines: [longBody('X')] });
  const words = SUM.fileWords(f);
  f.meta = { ...(f.meta || {}), summaryFailSig: { words, at: 1 } };
  assert.equal(SUM.needsSummary(f), false, 'qualche parola in più non basta a riprovare');
  f.meta.summaryFailSig = { words: 1, at: 1 };
  assert.equal(SUM.needsSummary(f), true, 'il testo è cambiato quanto basta per un riassunto nuovo');
});

// ── Ponte main: services/editorFiles.js (lettura on-demand + elenco riassunti) ──
// Simuliamo l'archivio (chrome.storage.local) con la collezione dell'editor e
// verifichiamo che readFile ritorni il CONTENUTO del file richiesto e
// listFileSummaries un riassunto per file.
test('editorFiles.readFile ritorna il contenuto del file richiesto; listFileSummaries un riassunto per file', async () => {
  const collection = {
    version: STORE.COLLECTION_VERSION,
    activeId: 'f1',
    files: [
      fileWith({ id: 'f1', title: 'Diario', lines: ['Oggi ho iniziato un nuovo progetto.'], summary: 'Un diario personale.' }),
      fileWith({ id: 'f2', title: 'Spesa', lines: ['Latte, pane, uova.'], summary: 'Lista della spesa.' }),
    ],
  };
  const backing = { 'filo.editor.collection': collection };
  // Shim chrome.storage.local minimale (get/set su un oggetto in memoria).
  globalThis.chrome = {
    storage: {
      local: {
        async get(key) { return { [key]: backing[key] }; },
        async set(obj) { Object.assign(backing, obj); },
      },
    },
  };
  const EF = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'editorFiles.js'));

  const read = await EF.readFile('f1');
  assert.equal(read.ok, true);
  assert.equal(read.id, 'f1');
  assert.equal(read.title, 'Diario');
  assert.ok(read.text.includes('nuovo progetto'), 'il contenuto del file richiesto torna nella lettura on-demand');

  const readMissing = await EF.readFile('nope');
  assert.equal(readMissing.ok, false);

  const list = await EF.listFileSummaries();
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((f) => f.id).sort(), ['f1', 'f2']);
  assert.ok(list.every((f) => f.summary && f.summary.length), 'ogni file ha un riassunto nel contesto');
});

// #1475 — chat, titolo e riassunto dell'Editor leggono il documento intero: il vecchio tetto di 6000 caratteri tagliava
// in silenzio, e una domanda sulla fine di un documento lungo non trovava risposta.
test('un documento lungo arriva intero al modello, fino in fondo', () => {
  const fondo = 'La chiave del magazzino sta sotto il vaso di gerani.';
  const lungo = `${'Paragrafo di riempimento sul bilancio. '.repeat(3000)}\n${fondo}`;
  assert.ok(lungo.length > 100000);
  const r = SUM.testoAlModello(lungo);
  assert.equal(r.tagliato, false);
  assert.ok(r.testo.endsWith(fondo), 'la frase in fondo arriva al modello');
  assert.equal(SUM.notaTaglio(r), '', 'senza taglio niente nota per chi scrive');
  assert.equal(SUM.avvisoTaglio(r), '', 'senza taglio niente avviso per il modello');
});

test('il tetto è largo quanto il contesto di serie della chat di Filo, e oltre il taglio si dice', () => {
  globalThis.SN_FILO_CONTESTO || require(join(SHARED, 'filoContesto.js'));
  const FC = globalThis.SN_FILO_CONTESTO;
  assert.ok(SUM.TESTO_AL_MODELLO_MAX >= FC.TETTI_DI_SERIE.token * FC.CARATTERI_PER_TOKEN,
    'il documento non legge meno di quanto la chat di Filo legge di serie');
  const totale = SUM.TESTO_AL_MODELLO_MAX + 12345;
  const r = SUM.testoAlModello('a'.repeat(totale));
  assert.equal(r.tagliato, true);
  assert.equal(r.testo.length, SUM.TESTO_AL_MODELLO_MAX);
  assert.equal(r.totale, totale);
  assert.equal(SUM.notaTaglio(r), `Il documento è lungo: ho letto i primi 350.000 caratteri su ${totale.toLocaleString('it-IT')}.`);
  assert.match(SUM.notaTaglio(r, 'per il titolo'), /^Il documento è lungo: per il titolo ho letto i primi 350\.000 caratteri su /);
  assert.match(SUM.avvisoTaglio(r), /primi 350\.000 caratteri su .*Il resto non lo vedi/);
});

test('il taglio non spezza una emoji a metà', () => {
  const max = 10;
  const r = SUM.testoAlModello(`${'a'.repeat(max - 1)}😀 e poi altro`, max);
  assert.equal(r.tagliato, true);
  assert.equal(r.testo, 'a'.repeat(max - 1), 'la coppia surrogata resta fuori intera');
  assert.equal(r.letti, max - 1);
});

// #1475.1 — la chat di Filo legge un file dell'Editor con lo stesso tetto della chat dell'Editor, e il resto a pezzi.
test('la chat di Filo legge un file di 40.000 caratteri intero, e oltre il tetto dice quanto ha letto e come avere il resto', () => {
  const corto = `${'Capitolo della tesi sul bilancio. '.repeat(1200)}FINE_TESI`;
  assert.ok(corto.length > 40000);
  const intero = SUM.pezzoAlModello(corto);
  assert.equal(intero.testo, corto.trim());
  assert.equal(SUM.notaPezzo(intero), '', 'letto tutto: nessuna riga per chi scrive');

  const totale = SUM.TESTO_AL_MODELLO_MAX + 50000;
  const lungo = 'b'.repeat(totale);
  const primo = SUM.pezzoAlModello(lungo);
  assert.equal(primo.testo.length, SUM.TESTO_AL_MODELLO_MAX, 'lo stesso tetto della chat dell\'Editor');
  assert.equal(primo.fino, SUM.TESTO_AL_MODELLO_MAX);
  assert.equal(SUM.notaPezzo(primo), `Il documento è lungo: ho letto i primi 350.000 caratteri su ${totale.toLocaleString('it-IT')}. `
    + 'Se ti serve il resto, chiedimi di leggere il seguito.');
  const seguito = SUM.pezzoAlModello(lungo, primo.fino);
  assert.equal(seguito.da, primo.fino);
  assert.equal(seguito.fino, totale);
  assert.equal(seguito.testo.length, 50000);
  assert.equal(SUM.notaPezzo(seguito), '', 'il seguito arriva fino in fondo');
  const mezzo = SUM.pezzoAlModello('c'.repeat(totale * 2), 1000);
  assert.match(SUM.notaPezzo(mezzo), /^Il documento è lungo: ho letto i caratteri da 1\.000 a 351\.000 su /);
  // Oltre la fine o con un `da` senza senso non si rompe niente.
  assert.equal(SUM.pezzoAlModello('abc', 99).testo, '');
  assert.equal(SUM.pezzoAlModello('abc', 'x').testo, 'abc');
  assert.equal(SUM.pezzoAlModello(`a😀b`, 2).testo, '😀b', 'il seguito non parte a metà di una emoji');
});

test('vuoto o soli spazi: niente da mandare', () => {
  for (const t of ['', '   \n\t ', null, undefined]) {
    const r = SUM.testoAlModello(t);
    assert.equal(r.testo, '');
    assert.equal(r.tagliato, false);
  }
});

// Un modello dalla finestra stretta rifiuta il documento intero: si rimanda più corto, dentro la finestra che il
// rifiuto dice, e il taglio si dice come oltre il tetto.
test('dopo un rifiuto per finestra il documento si rilegge dentro la finestra detta', () => {
  const testo = 'parola '.repeat(30000);
  const letto = SUM.testoAlModello(testo);
  const caratteri = letto.letti + 3000;
  const rifiuto = { ok: false, error: "OpenRouter 400: {\"error\":{\"message\":\"This endpoint's maximum context length is 32768 tokens. However, you requested about 61000 tokens (60000 of text input, 1000 in the output).\"}}" };
  const corto = SUM.rilettoDopoRifiuto(testo, letto, rifiuto, caratteri);
  assert.ok(corto && corto.tagliato);
  assert.ok(corto.letti < letto.letti * (32768 / 61000), `letti ${corto.letti}`);
  assert.ok(corto.letti > letto.letti * 0.3, `letti ${corto.letti}`);
  assert.equal(corto.totale, letto.totale);
  assert.match(SUM.notaTaglio(corto), /ho letto i primi/);
});

test('un altro errore, o un documento già minimo, non si rilegge', () => {
  const testo = 'parola '.repeat(30000);
  const letto = SUM.testoAlModello(testo);
  assert.equal(SUM.rilettoDopoRifiuto(testo, letto, { ok: false, error: 'OpenRouter 402: insufficient credits' }, letto.letti), null);
  const corto = SUM.testoAlModello('ciao '.repeat(300));
  const rifiuto = { ok: false, error: 'maximum context length is 1000 tokens. However, you requested about 5000 tokens' };
  assert.equal(SUM.rilettoDopoRifiuto('ciao '.repeat(300), corto, rifiuto, corto.letti + 20000), null);
});

// #1570: il titolo non scritto a mano segue il contenuto, con la soglia del riassunto.
test('titoloDaRifare: segue il testo cambiato, mai un titolo scritto a mano', () => {
  const f = fileWith({ id: 't', title: 'Il giardino', lines: [longBody('w')] });
  const parole = SUM.fileWords(f);
  f.meta.titleAuto = true;
  f.meta.titleSig = { words: parole, at: 1 };
  assert.equal(SUM.titoloDaRifare(f), false, 'testo uguale: il titolo resta');
  f.meta.titleSig = { words: parole + 60, at: 1 };
  assert.equal(SUM.titoloDaRifare(f), true, 'testo cambiato quanto il riassunto: si rifà');
  delete f.meta.titleSig;
  assert.equal(SUM.titoloDaRifare(f), true, 'un titolo automatico di prima della firma si rifà');
  f.meta.titleManual = true;
  assert.equal(SUM.titoloDaRifare(f), false, 'scritto a mano: mai');
  const nuovo = fileWith({ id: 'n', lines: [longBody('w')] });
  assert.equal(SUM.titoloDaRifare(nuovo), false, 'il primo titolo lo dà il tiro a 100 parole');
});

// #1697: riscritto su un altro argomento con le stesse parole di numero, il titolo si rifà; ritoccato, no.
test('titoloDaRifare: un altro argomento a parità di parole si accorge, un ritocco no', () => {
  const testo = (v, n) => Array.from({ length: n }, (_, i) => v[i % v.length]).join(' ');
  const mare = ['il', 'mare', 'onde', 'spiaggia', 'sabbia', 'barca', 'scogli', 'gabbiani', 'conchiglie', 'marea'];
  const monti = ['la', 'montagna', 'neve', 'vetta', 'sentiero', 'rifugio', 'bosco', 'ghiacciaio', 'valle', 'cresta'];
  const f = fileWith({ id: 'a', title: 'Il mare', lines: [testo(mare, 150)] });
  f.meta.titleAuto = true;
  f.meta.titleSig = SUM.makeSig(f);
  assert.equal(SUM.titoloDaRifare(f), false, 'stesso testo: resta');
  const ritoccato = fileWith({ id: 'a', lines: [testo(mare, 140) + ' ' + testo(monti, 10)] });
  ritoccato.meta = { ...ritoccato.meta, titleAuto: true, titleSig: f.meta.titleSig };
  assert.equal(SUM.titoloDaRifare(ritoccato), false, 'qualche parola nuova: resta');
  const riscritto = fileWith({ id: 'a', lines: [testo(monti, 150)] });
  riscritto.meta = { ...riscritto.meta, titleAuto: true, titleSig: f.meta.titleSig };
  assert.equal(SUM.titoloDaRifare(riscritto), true, 'altro argomento, stesse parole: si rifà');
  riscritto.meta.titleManual = true;
  assert.equal(SUM.titoloDaRifare(riscritto), false, 'scritto a mano: mai');
});

// #1697.2: una risposta senza il titolo (tagliata, o senza la sua riga) non fa richiamare il modello a ogni pausa.
const tema = (v, n) => Array.from({ length: n }, (_, i) => v[i % v.length]).join(' ');
const MARE = ['il', 'mare', 'onde', 'spiaggia', 'sabbia', 'barca', 'scogli', 'gabbiani', 'conchiglie', 'marea'];
const MONTI = ['la', 'montagna', 'neve', 'vetta', 'sentiero', 'rifugio', 'bosco', 'ghiacciaio', 'valle', 'cresta'];
const LAGO = ['il', 'lago', 'canneto', 'pontile', 'anatre', 'remi', 'riva', 'pescatore', 'nebbia', 'salici'];

test('titoloDaRifare: mancato su questo testo non si richiede, su un altro sì', () => {
  const mare = fileWith({ id: 'a', lines: [tema(MARE, 150)] });
  const monti = fileWith({ id: 'a', lines: [tema(MONTI, 150)] });
  monti.meta = { ...monti.meta, titleAuto: true, titleSig: SUM.makeSig(mare) };
  assert.equal(SUM.titoloDaRifare(monti), true, 'cambio di argomento: si rifà');
  monti.meta.titleFailSig = SUM.makeSig(monti);
  assert.equal(SUM.titoloDaRifare(monti), false, 'la risposta non l\'ha portato: sullo stesso testo non si richiede');
  const ritoccato = fileWith({ id: 'a', lines: [`${tema(MONTI, 150)} neve neve neve`] });
  ritoccato.meta = { ...monti.meta };
  assert.equal(SUM.titoloDaRifare(ritoccato), false, 'tre parole in più: ancora lo stesso testo');
  const lago = fileWith({ id: 'a', lines: [tema(LAGO, 150)] });
  lago.meta = { ...monti.meta };
  assert.equal(SUM.titoloDaRifare(lago), true, 'un altro argomento ancora: si riprova');
  const cresciuto = fileWith({ id: 'a', lines: [tema(MONTI, 300)] });
  cresciuto.meta = { ...monti.meta };
  assert.equal(SUM.titoloDaRifare(cresciuto), true, 'il testo è raddoppiato: si riprova');
});

test('needsSummary: riscritto su un altro argomento con le stesse parole, il riassunto si rifà', () => {
  const mare = fileWith({ id: 'a', lines: [tema(MARE, 150)], summary: 'Il mare.' });
  mare.meta.summarySig = SUM.makeSig(mare);
  assert.equal(SUM.needsSummary(mare), false, 'stesso testo: il riassunto resta');
  const monti = fileWith({ id: 'a', lines: [tema(MONTI, 150)], summary: 'Il mare.' });
  monti.meta.summarySig = mare.meta.summarySig;
  assert.equal(SUM.needsSummary(monti), true, 'altro argomento: il riassunto del mare non vale più');
  monti.meta.summaryFailSig = SUM.makeSig(monti);
  assert.equal(SUM.needsSummary(monti), false, 'fermato dal tetto su questo testo: non si richiede');
  const lago = fileWith({ id: 'a', lines: [tema(LAGO, 150)], summary: 'Il mare.' });
  lago.meta = { ...monti.meta };
  assert.equal(SUM.needsSummary(lago), true, 'fermato su un altro argomento: su questo si riprova');
});

test('titoloERiassunto legge le due righe, e senza etichette tiene tutto come riassunto', () => {
  assert.deepEqual(SUM.titoloERiassunto('TITOLO: Ricetta della torta\nRIASSUNTO: Come si fa la torta di mele.'),
    { titolo: 'Ricetta della torta', riassunto: 'Come si fa la torta di mele.' });
  assert.deepEqual(SUM.titoloERiassunto('**Titolo:** Viaggio a Lisbona\n\n**Riassunto:** Appunti di viaggio\nsu due righe.'),
    { titolo: 'Viaggio a Lisbona', riassunto: 'Appunti di viaggio\nsu due righe.' });
  assert.deepEqual(SUM.titoloERiassunto('Ecco:\nRiassunto - Note sparse.\nTitolo — Note'),
    { titolo: 'Note', riassunto: 'Note sparse.' });
  assert.deepEqual(SUM.titoloERiassunto('Solo un riassunto senza etichette.'),
    { titolo: '', riassunto: 'Solo un riassunto senza etichette.' });
});

// #2885.1 — file dell'Editor e documenti dal disco ricevevano due copie quasi uguali delle stesse frasi: chi ne correggeva
// una lasciava indietro l'altra, e il modello riceveva indicazioni diverse per i due.
test('righePezzo: da dove a dove, dove riprendere e come, uguali per file dell\'Editor e documenti', () => {
  const file = (p) => SUM.righePezzo({ soggetto: 'File dell\'Editor t1', cosa: 'file', chiamata: 'file(leggi_editor) col fileId t1', ...p });
  const doc = (p) => SUM.righePezzo({ soggetto: 'Documento "a.pdf"', cosa: 'documento', chiamata: 'file(leggi) e il percorso "a.pdf"', ...p });
  const comune = (s) => String(s || '').replace(/file\(leggi_editor\) col fileId t1|file\(leggi\) e il percorso "a\.pdf"/g, 'Z')
    .replace(/File dell'Editor t1|Documento "a\.pdf"/g, 'X').replace(/\bfile\b|\bdocumento\b/g, 'Y');

  // Intero: nessun intervallo, nessun avviso.
  assert.deepEqual(file({ da: 0, totale: 500, letti: 500 }), { intervallo: '', avviso: '', fino: 500 });
  // Oltre il tetto: il seguito riprende da dove finisce il pezzo.
  const primo = doc({ da: 0, totale: 400000, letti: 350000 });
  assert.equal(primo.intervallo, 'caratteri da 0 a 350000 su 400000');
  assert.match(primo.avviso, /^\[Il documento continua oltre quello che Filo legge in una volta: il seguito con file\(leggi\) e il percorso "a\.pdf" e da: 350000\./);
  // Accorciato dalla ripartizione del turno: si riprende da dove il modello ha smesso di leggere, non dalla fine del pezzo.
  const corto = file({ da: 1000, totale: 400000, letti: 2000, parziale: true });
  assert.equal(corto.fino, 3000);
  assert.match(corto.avviso, /^\[Letto fino al carattere 3000 su 400000: il resto non stava[\s\S]*il seguito lo leggi da solo con file\(leggi_editor\) col fileId t1 e da: 3000\.\]$/);
  // Lasciato fuori: si rilegge dal suo inizio, e da 0 la chiamata non porta `da`.
  assert.match(file({ da: 0, totale: 9, fuori: true }).fuori, /lo rileggi da solo con file\(leggi_editor\) col fileId t1\.\]$/);
  assert.match(doc({ da: 700, totale: 900, fuori: true }).fuori, /lo rileggi da solo con file\(leggi\) e il percorso "a\.pdf" e da: 700\.\]$/);
  // Oltre la fine: il modello sa che non c'è altro, invece di ricevere un pezzo vuoto.
  assert.equal(doc({ da: 900, totale: 900, letti: 0 }).finito,
    '[Documento "a.pdf": è lungo 900 caratteri, e dal carattere 900 non c\'è altro da leggere: il documento finisce prima.]');
  // Lo stesso caso dà la stessa frase ai due, a meno del nome.
  for (const p of [{ da: 0, totale: 400000, letti: 350000 }, { da: 5, totale: 400000, letti: 10, parziale: true },
    { da: 5, totale: 9, fuori: true }, { da: 9, totale: 9 }, { da: 350000, totale: 400000, letti: 50000 }]) {
    const a = file(p); const b = doc(p);
    for (const k of ['intervallo', 'avviso', 'fuori', 'finito', 'fino']) assert.equal(comune(a[k]), comune(b[k]), `${k} per ${JSON.stringify(p)}`);
  }
});

test('le letture di file dell\'Editor e di documenti scrivono le loro righe al modello con righePezzo, senza copie', async () => {
  const { readFileSync } = await import('node:fs');
  const src = ['osservazioniPerModello.js', 'avvisiPagina.js']
    .map((f) => readFileSync(join(__dirname, '..', '..', 'src', 'main', 'services', f), 'utf8')).join('\n');
  const corpo = (nome) => src.slice(src.indexOf(`function ${nome}(`), src.indexOf('\n}\n', src.indexOf(`function ${nome}(`)));
  for (const nome of ['fileReadsForPrompt', 'documentReadsForPrompt']) {
    const c = corpo(nome);
    assert.match(c, /SN_EDITOR_SUMMARY\.righePezzo\(/, `${nome} usa righePezzo`);
    for (const frase of ['continua oltre quello che Filo legge', 'Letto fino al carattere', 'letto ma lasciato fuori', 'non c\'è altro da leggere', 'e da: ${']) {
      assert.ok(!c.includes(frase), `${nome} non riscrive «${frase}»`);
    }
  }
  // #1702.1 — le pagine erano la terza copia degli avvisi della ripartizione.
  const pagine = corpo('pageReadsForPrompt');
  assert.match(pagine, /SN_FILO_CONTESTO\.avvisoRipartizione\(/, 'pageReadsForPrompt usa avvisoRipartizione');
  for (const frase of ['non stava nella memoria', 'lasciata fuori', 'letta ma']) {
    assert.ok(!pagine.includes(frase), `pageReadsForPrompt non riscrive «${frase}»`);
  }
  // L'avviso della copia scaricata dice la prima parte vuota con l'avviso di sempre, non con una frase sua.
  const copia = corpo('avvisoCopiaScaricata');
  assert.match(copia, /avvisoLettaInParte\(/);
  assert.ok(!copia.includes('Filo ha solo la prima parte'), 'avvisoCopiaScaricata non riscrive la frase della prima parte');
});

// #1702.1 — un testo solo per pagine, documenti e file dell'Editor: cambia solo il soggetto, il genere e come rileggere.
test('avvisoRipartizione: lo stesso avviso per pagine, documenti e file dell\'Editor', () => {
  const FC = globalThis.SN_FILO_CONTESTO;
  const pagina = (p) => FC.avvisoRipartizione({ soggetto: 'Pagina web', femminile: true, rileggi: (n) => `web(leggi) con lo stesso url e da: ${n}`, ...p });
  const doc = (p) => FC.avvisoRipartizione({ soggetto: 'Documento "a.pdf"', rileggi: (n) => `file(leggi) e il percorso "a.pdf" e da: ${n}`, ...p });
  const comune = (s) => s.replace(/web\(leggi\) con lo stesso url|file\(leggi\) e il percorso "a\.pdf"/g, 'Z')
    .replace(/Pagina web|Documento "a\.pdf"/g, 'X').replace(/letta ma lasciata|letto ma lasciato/g, 'L')
    .replace(/rileggerla|rileggerlo/g, 'R').replace(/\b(la|lo) rileggi\b/g, 'P');
  for (const p of [{ da: 700, fuori: true }, { fino: 3000, totale: 9000 }]) assert.equal(comune(pagina(p)), comune(doc(p)), JSON.stringify(p));
  assert.match(pagina({ da: 0, fuori: true }), /^\[Pagina web letta ma lasciata fuori: [\s\S]*Non rileggerla in questo turno; [\s\S]*la rileggi da solo con web\(leggi\)/);
  assert.match(doc({ fino: 3000, totale: 9000 }), /^\[Letto fino al carattere 3000 su 9000: [\s\S]*non rileggerlo in questo turno[\s\S]*e da: 3000\.\]$/);
});

// #1702.1 — il taglio dell'inizio (chat dell'Editor, titolo, riassunto) e quello del seguito (chat di Filo) erano due
// copie della stessa cura per le emoji: ora il primo è il secondo da 0.
test('testoAlModello è il primo pezzo di pezzoAlModello, emoji al confine comprese', async () => {
  for (const [testo, max] of [['abc', 10], ['a'.repeat(9) + '😀' + 'b', 10], ['a'.repeat(10) + '😀', 10], ['  ciao  ', 2]]) {
    const t = SUM.testoAlModello(testo, max);
    const p = SUM.pezzoAlModello(testo, 0, max);
    assert.deepEqual(t, { testo: p.testo, letti: p.fino, totale: p.totale, tagliato: p.fino < p.totale }, JSON.stringify([testo, max]));
  }
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(join(SHARED, 'editorSummary.js'), 'utf8');
  const corpo = src.slice(src.indexOf('function testoAlModello('), src.indexOf('\n  }\n', src.indexOf('function testoAlModello(')));
  assert.match(corpo, /pezzoAlModello\(/, 'testoAlModello taglia con pezzoAlModello');
  assert.equal(src.split('0xD800').length - 1, 1, 'la cura delle emoji tagliate sta in un posto solo');
});
