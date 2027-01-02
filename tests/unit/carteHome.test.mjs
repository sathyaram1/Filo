// #870 — le carte della home: catalogo, disposizione salvata e mosse (src/shared/carteHome.js), la fila delle
// scritture nel main (src/main/services/carteHome.js) e i canali che le portano. Senza Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'azioniScaricamento.js'));
require(join(ROOT, 'src', 'shared', 'carteHome.js'));
require(join(ROOT, 'src', 'shared', 'actionTools.js'));
require(join(ROOT, 'src', 'shared', 'actionLevels.js'));

const C = globalThis.SN_CARTE_HOME;
const ordine = (l) => l.destra.join(',');
// Chi aveva già la home prima della griglia unica (#4310): le carte sotto, le app piccole e i posti liberi in coda.
const diPrima = () => C.predefinitaDiPrima();
// La home di un computer che dice tutte le voci, dopo la prima lettura.
const conTutte = (l = diPrima()) => C.applica(l, { tipo: 'colloca', voci: C.ID_SISTEMA }).layout;

// #4310 — la griglia unica: di partenza è piena, le app hanno più misure, e chi l'aveva già sistemata non la perde.
const copre = (l) => C.posti(l).reduce((n, p) => n + p.w * p.h, 0);
test('#4310 la griglia di partenza riempie tutti i posti su ogni computer, e resta di Filo finché nessuno la tocca', () => {
  const l = C.normalizza(null);
  assert.deepEqual(C.normalizza('rotta'), l);
  assert.deepEqual(l.destra, [], 'sotto la griglia non c\'è niente');
  assert.deepEqual(C.posti(l).find((p) => p.id === 'ora'), { id: 'ora', c: 0, w: 2, h: 2 });
  const dati = ['rete', 'bluetooth', 'volume', 'batteria'];
  for (let n = 0; n < 2 ** dati.length; n += 1) {
    const assenti = dati.filter((_, i) => n & (1 << i));
    const qui = C.applica(l, { tipo: 'colloca', voci: C.ID_SISTEMA.filter((x) => !assenti.includes(x)), assenti }).layout;
    assert.equal(copre(qui), C.CELLE, `posti pieni senza ${assenti.join(', ') || 'niente'}`);
    assert.equal(qui.partenza, true);
  }
  // I collegamenti che c'erano restano in vista.
  const conSito = C.applica(l, { tipo: 'collegamenti', ids: ['sito:yt'] }).layout;
  assert.ok(conSito.griglia.includes('sito:yt'));
  assert.equal(copre(conSito), C.CELLE);
  // Toccata, è dell'utente: un posto lasciato vuoto resta vuoto anche quando il computer cambia.
  const sua = C.applica(l, { tipo: 'togli', carta: 'perDopo' }).layout;
  assert.equal(sua.partenza, undefined);
  const dopo = C.applica(sua, { tipo: 'colloca', voci: C.ID_SISTEMA, assenti: [] }).layout;
  assert.equal(dopo.griglia[18], null);
});

test('#4310 ingrandire e rimpicciolire: chi è coperto va nel primo posto che lo tiene, se non c\'è la misura non cambia', () => {
  const l = C.normalizza(null);
  const dove = (x, id) => C.posti(x).find((p) => p.id === id);
  // Piena: l'ora più grande non ci sta, e lo dice.
  const pieno = C.applica(l, { tipo: 'misura', carta: 'ora', passo: 1 });
  assert.match(pieno.errore, /non ci sta/);
  assert.deepEqual(pieno.layout, l);
  const piccola = C.applica(l, { tipo: 'misura', carta: 'ora', misura: [1, 1] }).layout;
  assert.deepEqual(dove(piccola, 'ora'), { id: 'ora', c: 0, w: 1, h: 1 });
  assert.deepEqual(C.vista(piccola).slice(0, 5), ['ora', null, 'batteria', null, null], 'lo spazio liberato resta vuoto');
  // Di nuovo grande, poi a tutta larghezza: la batteria e la rete trovano un altro posto.
  const grande = C.applica(piccola, { tipo: 'misura', carta: 'ora', misura: [2, 2] }).layout;
  assert.deepEqual(C.posti(grande), C.posti(l));
  const conPosto = ['perDopo', 'scaricamenti'].reduce((x, id) => C.applica(x, { tipo: 'togli', carta: id }).layout, l);
  const larga = C.applica(conPosto, { tipo: 'misura', carta: 'ora', passo: 1 }).layout;
  assert.deepEqual(dove(larga, 'ora'), { id: 'ora', c: 0, w: 3, h: 2 });
  assert.deepEqual(['batteria', 'rete'].map((id) => dove(larga, id).c).sort(), [18, 19]);
  // La misura si salva, e una che l'app non ha si rifiuta.
  assert.deepEqual(C.posti(JSON.parse(JSON.stringify(larga))), C.posti(larga));
  assert.ok(C.applica(l, { tipo: 'misura', carta: 'cerca', passo: 1 }).errore);
  assert.ok(C.applica(l, { tipo: 'misura', carta: 'ora', misura: [3, 3] }).errore);
  // In fondo un'app grande sale quanto basta, anche chiesta a parole con un posto: dall'elenco e già in griglia.
  const quasiVuota = C.normalizza({ versione: 3, unica: true, griglia: ['ora'], riposti: ['editor'] });
  const inFondo = C.applica(quasiVuota, { tipo: 'sposta', carta: 'editor', cella: 15 });
  assert.equal(inFondo.errore, undefined);
  assert.deepEqual(dove(inFondo.layout, 'editor'), { id: 'editor', c: 12, w: 3, h: 2 });
  const inAlto = C.applica(inFondo.layout, { tipo: 'sposta', carta: 'editor', cella: 3 }).layout;
  assert.equal(dove(C.applica(inAlto, { tipo: 'sposta', carta: 'editor', cella: 18 }).layout, 'editor').c, 12);
});

test('#4310 chi non aveva toccato niente riceve la partenza nuova e può tornare indietro; chi l\'aveva toccata la ritrova identica', () => {
  const rinnova = (l, spente = []) => C.applica(l, { tipo: 'rinnova', spente });
  for (const assenti of [[], ['bluetooth', 'batteria']]) {
    const mai = C.applica(diPrima(), { tipo: 'colloca', voci: C.ID_SISTEMA.filter((x) => !assenti.includes(x)), assenti }).layout;
    const r = rinnova(JSON.parse(JSON.stringify(mai)));
    assert.equal(copre(r.layout), C.CELLE);
    assert.equal(C.applica(r.layout, { tipo: 'rinnova' }).cambiato, false, 'una volta sola');
    const torna = C.applica(r.layout, { tipo: 'riprendi' }).layout;
    assert.deepEqual([C.vista(torna), torna.destra], [C.vista(mai), mai.destra]);
  }
  const tutte = conTutte();
  const toccate = [{ tipo: 'sposta', carta: 'ora', cella: 19 }, { tipo: 'togli', carta: 'mazzi' }, { tipo: 'togli', carta: 'cerca' },
    { tipo: 'sposta', carta: 'rapide', verso: 'cima' }, { tipo: 'collegamenti', ids: ['sito:yt'] }].map((m) => C.applica(tutte, m).layout);
  for (const l of toccate) {
    const r = rinnova(l).layout;
    assert.deepEqual([C.vista(r), r.destra, r.riposti, C.posti(r)], [C.vista(l), l.destra, l.riposti, C.posti(l)]);
  }
  assert.deepEqual(C.vista(rinnova(tutte, ['batteria']).layout), C.vista(tutte), 'una voce nascosta è una cosa toccata');
});

test('una carta nuova del catalogo compare in fondo a chi aveva già salvato; tolte restano solo le sue', () => {
  const l = C.normalizza({ destra: ['rapide', 'editor', 'sconosciuta'], tolte: ['mazzi', 'boh'] });
  assert.equal(ordine(l), 'rapide,editor,suggerimenti,chatPura,scacchissimi');
  assert.deepEqual(l.tolte, ['mazzi']);
  const doppia = C.normalizza({ destra: ['editor', 'editor'], tolte: ['editor'] });
  assert.ok(!doppia.destra.includes('editor'), 'una carta tolta non resta anche a destra');
});

test('le parole del verso dette come le dice l’utente: «all’inizio», «alla fine», «in cima», «primo»', () => {
  for (const [parole, verso] of [['all\'inizio', 'cima'], ['all’inizio', 'cima'], ['Primo', 'cima'], ['in cima', 'cima'], ['alla fine', 'fondo'],
    ['in fondo', 'fondo'], ['l\'ultimo', 'fondo'], ['giù', 'giu'], ['su', 'su'], ['', undefined], [null, undefined]]) {
    assert.equal(C.versoDi(parole), verso, String(parole));
  }
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'rapide', verso: 'all\'inizio' }).layout), 'rapide,editor,mazzi,suggerimenti,chatPura,scacchissimi');
});

test('«per prima», «la prima», «per ultima»: una carta è femminile, e il «per» davanti non la ferma (#2914.1)', () => {
  for (const [parole, verso] of [['per prima', 'cima'], ['Per Prima', 'cima'], ['la prima', 'cima'], ['per primo', 'cima'], ['il primo', 'cima'],
    ['al primo posto', 'cima'], ['prima di tutte', 'cima'], ['in testa', 'cima'], ['per ultima', 'fondo'], ['per ultimo', 'fondo'],
    ['l’ultima', 'fondo'], ['all\'ultimo posto', 'fondo'], ['in coda', 'fondo'], ['per  ultime', 'fondo'],
    // Da sola «prima» resta il passo di un posto della griglia, quello del menu «Sposta prima».
    ['prima', 'prima'], ['dopo', 'dopo'], ['cima', 'cima'], ['fondo', 'fondo']]) {
    assert.equal(C.versoDi(parole), verso, String(parole));
  }
  // A destra: la carta va davvero in cima o in fondo.
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'rapide', verso: 'per prima' }).layout), 'rapide,editor,mazzi,suggerimenti,chatPura,scacchissimi');
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'editor', verso: 'per ultima' }).layout), 'mazzi,suggerimenti,rapide,chatPura,scacchissimi,editor');
  // Nella griglia: «per prima» è il primo posto, «per ultima» l'ultimo, «prima» da sola un posto indietro.
  const p = conTutte();
  const id = p.griglia[4];
  assert.equal(C.applica(p, { tipo: 'sposta', carta: id, verso: 'per prima' }).layout.griglia[0], id);
  assert.equal(C.applica(p, { tipo: 'sposta', carta: id, verso: 'per ultima' }).layout.griglia[C.CELLE - 1], id);
  assert.equal(C.applica(p, { tipo: 'sposta', carta: id, verso: 'prima' }).layout.griglia[3], id);
  // Una parola che non è un verso: il rifiuto dice quelle buone.
  assert.match(C.applica(diPrima(), { tipo: 'sposta', carta: 'rapide', verso: 'di traverso' }).errore, /su, giu, prima, dopo, cima o fondo/);
});

test('«in prima posizione», «in cima a tutte», «prima di tutte le altre» e «prima» da sola su una lista (#2914.2)', () => {
  for (const [parole, verso] of [['in prima posizione', 'cima'], ['in ultima posizione', 'fondo'], ['in prima fila', 'cima'],
    ['in ultima fila', 'fondo'], ['in cima a tutte', 'cima'], ['in fondo a tutte', 'fondo'], ['prima di tutte le altre', 'cima'],
    ['dopo tutte le altre', 'fondo'], ['in testa a tutti', 'cima'], ['al primo posto di tutte', 'cima'], ['prima', 'prima'], ['dopo', 'dopo']]) {
    assert.equal(C.versoDi(parole), verso, String(parole));
  }
  // A destra (Editor, Mazzi, Suggerimenti, Rapide): «prima» è un posto più su, «dopo» uno più giù, come nella griglia.
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'mazzi', verso: 'prima' }).layout), 'mazzi,editor,suggerimenti,rapide,chatPura,scacchissimi');
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'mazzi', verso: 'dopo' }).layout), 'editor,suggerimenti,mazzi,rapide,chatPura,scacchissimi');
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'editor', verso: 'prima' }).layout), 'editor,mazzi,suggerimenti,rapide,chatPura,scacchissimi');
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'editor', verso: 'in ultima posizione' }).layout), 'mazzi,suggerimenti,rapide,chatPura,scacchissimi,editor');
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'rapide', verso: 'in prima posizione' }).layout), 'rapide,editor,mazzi,suggerimenti,chatPura,scacchissimi');
  // Il conto delle liste, lo stesso per le carte di sinistra: al bordo resta al bordo.
  assert.equal(C.postoInLista(['a', 'b', 'c'], 'b', 'prima'), 0);
  assert.equal(C.postoInLista(['a', 'b', 'c'], 'b', 'dopo'), 2);
  assert.equal(C.postoInLista(['a', 'b', 'c'], 'a', 'su'), 0);
  assert.equal(C.postoInLista(['a', 'b', 'c'], 'c', 'giu'), 2);
  assert.equal(C.postoInLista(['a', 'b', 'c'], 'b', 'sinistra'), undefined);
});

test('le parole che il rifiuto suggerisce funzionano tutte, e quelle dello strumento valgono ovunque (#2914.2)', () => {
  const suggerite = (errore) => errore.replace(/^verso sconosciuto: /, '').split(/, | o /);
  const lista = suggerite(C.applica(diPrima(), { tipo: 'sposta', carta: 'mazzi', verso: 'di traverso' }).errore);
  for (const v of lista) assert.equal(C.applica(diPrima(), { tipo: 'sposta', carta: 'mazzi', verso: v }).errore, undefined, v);
  const p = conTutte();
  const id = p.griglia[4];
  const griglia = suggerite(C.applica(p, { tipo: 'sposta', carta: id, verso: 'di traverso' }).errore);
  assert.ok(griglia.includes('sinistra') && griglia.includes('destra'), griglia.join());
  for (const v of griglia) assert.equal(C.applica(p, { tipo: 'sposta', carta: id, verso: v }).errore, undefined, v);
  for (const v of C.VERSI) {
    assert.ok(lista.includes(v) && griglia.includes(v), v);
    assert.equal(C.postoInLista(['a', 'b', 'c'], 'b', v) === undefined, false, v);
  }
});

test('la parola di testa porta il verso qualunque sia il resto: «nella prima posizione», «in fondo alla lista», «prima delle altre» (#2914.3)', () => {
  for (const [parole, verso] of [['nella prima posizione', 'cima'], ['nell’ultima posizione', 'fondo'], ['nel primo posto', 'cima'],
    ['nell\'ultimo posto', 'fondo'], ['sulla prima riga', 'cima'], ['prima delle altre', 'cima'], ['dopo le altre', 'fondo'],
    ['dopo gli altri', 'fondo'], ['prima di ogni altra', 'cima'], ['in cima alla lista', 'cima'], ['in fondo alla lista', 'fondo'],
    ['in cima alla colonna', 'cima'], ['in fondo alla colonna di destra', 'fondo'], ['tutto in fondo', 'fondo'],
    ['in cima alla mia lista', 'cima'], ['in fondo, sotto tutte', 'fondo'], ['il primo della fila', 'cima'], ['giù di un posto', 'giu'],
    // Da sole restano il passo di un posto.
    ['prima', 'prima'], ['dopo', 'dopo'], ['su', 'su'], ['a destra', 'destra']]) {
    assert.equal(C.versoDi(parole), verso, String(parole));
  }
  // Ogni parola è letta una volta sola: il verso già letto si rilegge uguale (la chat lo legge, poi la mossa).
  for (const parole of ['nella prima posizione', 'prima delle altre', 'prima della pasta']) assert.equal(C.versoDi(C.versoDi(parole)), C.versoDi(parole));
  // Le carte di destra (Editor, Mazzi, Suggerimenti, Rapide) si spostano davvero.
  const ord = (verso, carta) => ordine(C.applica(diPrima(), { tipo: 'sposta', carta, verso }).layout);
  assert.equal(ord('in fondo alla lista', 'editor'), 'mazzi,suggerimenti,rapide,chatPura,scacchissimi,editor');
  assert.equal(ord('nella prima posizione', 'rapide'), 'rapide,editor,mazzi,suggerimenti,chatPura,scacchissimi');
  assert.equal(ord('prima delle altre', 'suggerimenti'), 'suggerimenti,editor,mazzi,rapide,chatPura,scacchissimi');
  assert.equal(ord('dopo le altre', 'mazzi'), 'editor,suggerimenti,rapide,chatPura,scacchissimi,mazzi');
  // E nella griglia delle app.
  const p = conTutte();
  const id = p.griglia[4];
  assert.equal(C.applica(p, { tipo: 'sposta', carta: id, verso: 'nella prima posizione' }).layout.griglia[0], id);
  assert.equal(C.applica(p, { tipo: 'sposta', carta: id, verso: 'in fondo alla lista' }).layout.griglia[C.CELLE - 1], id);
});

test('quando il resto nomina un’altra carta il posto resta preciso: non diventa la cima, e il rifiuto dice come chiederlo (#2914.3)', () => {
  for (const parole of ['prima della pasta', 'dopo il forno', 'prima dell’editor', 'in fondo dopo la pasta', 'la prima dopo il forno',
    'sopra la pasta', 'prima della carta della pasta']) {
    const r = C.applica(diPrima(), { tipo: 'sposta', carta: 'mazzi', verso: parole });
    assert.equal(r.cambiato, false, parole);
    assert.match(r.errore, /nomina un'altra carta.*prima_di/, parole);
    assert.match(C.rifiutoVerso(C.versoDi(parole)), /prima_di/, parole);
  }
  // Una parola qualunque resta il rifiuto con le parole buone.
  assert.match(C.rifiutoVerso(C.versoDi('di traverso')), /su, giu, prima, dopo, cima o fondo/);
  const p = conTutte();
  assert.match(C.applica(p, { tipo: 'sposta', carta: p.griglia[4], verso: 'prima della pasta' }).errore, /prima_di/);
  // Con la carta di riferimento il posto è quello, anche se il verso c'è: a destra come nella griglia e a sinistra.
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'rapide', verso: 'prima dell\'editor', prima: 'editor' }).layout),
    'rapide,editor,mazzi,suggerimenti,chatPura,scacchissimi');
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'sposta', carta: 'rapide', verso: 'prima', prima: 'mazzi' }).layout),
    'editor,rapide,mazzi,suggerimenti,chatPura,scacchissimi');
});

test('trascinare i Mazzi sopra l’Editor li scambia', () => {
  const r = C.applica(diPrima(), { tipo: 'sposta', carta: 'mazzi', prima: 'editor' });
  assert.equal(r.cambiato, true);
  assert.equal(ordine(r.layout), 'mazzi,editor,suggerimenti,rapide,chatPura,scacchissimi');
});

test('sposta su, giù, in cima e in fondo; ai bordi non si muove', () => {
  const p = diPrima();
  assert.equal(ordine(C.applica(p, { tipo: 'sposta', carta: 'suggerimenti', verso: 'su' }).layout), 'editor,suggerimenti,mazzi,rapide,chatPura,scacchissimi');
  assert.equal(ordine(C.applica(p, { tipo: 'sposta', carta: 'editor', verso: 'giu' }).layout), 'mazzi,editor,suggerimenti,rapide,chatPura,scacchissimi');
  assert.equal(ordine(C.applica(p, { tipo: 'sposta', carta: 'rapide', verso: 'cima' }).layout), 'rapide,editor,mazzi,suggerimenti,chatPura,scacchissimi');
  assert.equal(ordine(C.applica(p, { tipo: 'sposta', carta: 'editor', verso: 'fondo' }).layout), 'mazzi,suggerimenti,rapide,chatPura,scacchissimi,editor');
  const fermo = C.applica(p, { tipo: 'sposta', carta: 'editor', verso: 'su' });
  assert.equal(fermo.cambiato, false);
  assert.equal(C.applica(p, { tipo: 'sposta', carta: 'scacchissimi', verso: 'giu' }).cambiato, false);
});

test('togliere fa della carta un\'app della griglia, rimetterla la riporta (in fondo, in cima o davanti a una)', () => {
  const tolta = C.applica(conTutte(), { tipo: 'togli', carta: 'mazzi' }).layout;
  assert.equal(ordine(tolta), 'editor,suggerimenti,rapide,chatPura,scacchissimi');
  assert.deepEqual(tolta.tolte, ['mazzi']);
  const d = C.descrivi(tolta);
  assert.deepEqual(d.destra, ['Editor', 'Filo ti suggerisce', 'Impostazioni rapide', 'Chat pura', 'Scacchissimi']);
  assert.deepEqual(d.griglia.filter(Boolean), ['Cerca nel filo', 'Aperti per dopo', 'Download', 'Memorie', 'Bacheca', 'Ricorrenti', 'Impostazioni',
    'Profilo', 'File', 'Ora', 'Rete', 'Bluetooth', 'Volume', 'Batteria', 'Mazzi']);
  assert.equal(d.griglia.length, C.CELLE);
  assert.deepEqual(d.altro, []);
  // Tolta nel posto dove la si lascia: chi c'era va nel primo posto libero.
  const nelPosto = C.applica(conTutte(), { tipo: 'togli', carta: 'mazzi', cella: 0 }).layout;
  assert.equal(nelPosto.griglia[0], 'mazzi');
  assert.equal(nelPosto.griglia[14], 'cerca');
  const nelPiu = C.applica(diPrima(), { tipo: 'togli', carta: 'mazzi', nelPiu: true }).layout;
  assert.deepEqual(nelPiu.riposti, ['mazzi']);
  assert.ok(!nelPiu.griglia.includes('mazzi'));
  assert.equal(ordine(C.applica(tolta, { tipo: 'aggiungi', carta: 'mazzi' }).layout), 'editor,suggerimenti,rapide,chatPura,scacchissimi,mazzi');
  assert.equal(ordine(C.applica(tolta, { tipo: 'aggiungi', carta: 'mazzi', verso: 'cima' }).layout), 'mazzi,editor,suggerimenti,rapide,chatPura,scacchissimi');
  const davanti = C.applica(tolta, { tipo: 'aggiungi', carta: 'mazzi', prima: 'rapide' }).layout;
  assert.equal(ordine(davanti), 'editor,suggerimenti,mazzi,rapide,chatPura,scacchissimi');
  assert.deepEqual(davanti.tolte, []);
});

test('una mossa impossibile lo dice e non cambia niente', () => {
  const p = diPrima();
  for (const m of [{ tipo: 'togli', carta: 'posta' }, { tipo: 'sposta' }, { tipo: 'vola', carta: 'editor' }, null,
    { tipo: 'sposta', carta: 'editor', verso: 'a destra' }, { tipo: 'nascondi' }, { tipo: 'ordina-sinistra', ordine: [] }]) {
    const r = C.applica(p, m);
    assert.ok(r.errore, JSON.stringify(m));
    assert.equal(r.cambiato, false);
    assert.deepEqual(r.layout, p);
  }
  const tolta = C.applica(p, { tipo: 'togli', carta: 'mazzi', nelPiu: true }).layout;
  assert.match(C.applica(tolta, { tipo: 'sposta', carta: 'mazzi', verso: 'su' }).errore, /rimessa/);
  assert.equal(C.applica(tolta, { tipo: 'togli', carta: 'mazzi' }).cambiato, false);
});

// #2781 — la griglia delle app: venti posti fissi, il ventunesimo è del «+». Un posto vuoto resta vuoto.
test('nella griglia un\'app va nel posto dove la si lascia, anche vuoto; chi c\'era prende il posto lasciato', () => {
  const p = conTutte();
  assert.equal(C.CELLE, 20);
  assert.equal(C.COLONNE, 3);
  const lontano = C.applica(p, { tipo: 'sposta', carta: 'ora', cella: 19 }).layout;
  assert.equal(lontano.griglia[19], 'ora');
  assert.equal(lontano.griglia[9], null, 'il posto lasciato resta un buco');
  assert.deepEqual(lontano.griglia.slice(10, 14), p.griglia.slice(10, 14), 'nient\'altro si muove');
  const scambio = C.applica(p, { tipo: 'sposta', carta: 'impostazioni', cella: 0 }).layout;
  assert.equal(scambio.griglia[0], 'impostazioni');
  assert.equal(scambio.griglia[6], 'cerca');
  // Il buco sopravvive al salvataggio e alla rilettura.
  assert.deepEqual(C.normalizza(JSON.parse(JSON.stringify(lontano))).griglia, lontano.griglia);
  // Su e giù sono una riga, prima e dopo un posto; al bordo non si va oltre.
  assert.equal(C.applica(p, { tipo: 'sposta', carta: 'cronologia', verso: 'su' }).layout.griglia[0], 'cronologia');
  assert.equal(C.applica(p, { tipo: 'sposta', carta: 'cerca', verso: 'dopo' }).layout.griglia[1], 'cerca');
  assert.match(C.applica(p, { tipo: 'sposta', carta: 'cerca', verso: 'su' }).errore, /bordo/);
  assert.equal(C.applica(p, { tipo: 'sposta', carta: 'perDopo', prima: 'batteria' }).layout.griglia[13], 'perDopo');
  for (const cella of [-1, 20, 1.5, '3']) assert.ok(C.applica(p, { tipo: 'sposta', carta: 'cerca', cella }).errore, String(cella));
});

test('le voci del computer sono app della griglia: si spostano, ma non vanno nel «+»', () => {
  const p = conTutte();
  assert.deepEqual(p.griglia.slice(8, 14), ['file', 'ora', 'rete', 'bluetooth', 'volume', 'batteria']);
  assert.match(C.applica(p, { tipo: 'togli', carta: 'batteria' }).errore, /nascond/);
  assert.equal(C.risolvi('la batteria', { esatto: true }), 'batteria');
  assert.equal(C.risolvi('il wifi', { esatto: true }), 'rete');
  assert.equal(C.risolvi("l'ora", { esatto: true }), 'ora');
  // A parole una voce vale solo per nome intero: «lavora» o «ancora» non sono l'ora.
  assert.equal(C.risolvi('la carta che lavora ancora'), null);
});

// #2781.1 — una voce che il computer non dice non tiene un posto: le altre stanno una dopo l'altra.
test('alla prima apertura le voci che il computer dice stanno una dopo l\'altra, senza buchi', () => {
  const p = diPrima();
  assert.deepEqual(p.griglia.slice(9, 11), ['ora', null], 'prima della lettura c\'è solo l\'ora');
  const fisso = C.applica(p, { tipo: 'colloca', voci: ['ora', 'rete', 'volume'] }).layout;
  assert.deepEqual(fisso.griglia.slice(9, 13), ['ora', 'rete', 'volume', null]);
  const portatile = C.applica(p, { tipo: 'colloca', voci: ['ora', 'rete', 'bluetooth', 'batteria'] }).layout;
  assert.deepEqual(portatile.griglia.slice(9, 14),['ora', 'rete', 'bluetooth', 'batteria', null]);
  // Una voce che arriva dopo prende il primo posto libero; chi ha già un posto non si muove, e la mossa si ripete senza effetto.
  const dopo = C.applica(C.applica(fisso, { tipo: 'sposta', carta: 'rete', cella: 15 }).layout, { tipo: 'colloca', voci: C.ID_SISTEMA });
  assert.deepEqual(dopo.layout.griglia.slice(9, 14), ['ora', 'bluetooth', 'volume', 'batteria', null]);
  assert.equal(dopo.layout.griglia[15], 'rete');
  assert.equal(C.applica(dopo.layout, { tipo: 'colloca', voci: C.ID_SISTEMA }).cambiato, false);
  // Solo voci del computer: un nome qualunque non entra.
  assert.equal(C.applica(p, { tipo: 'colloca', voci: ['boh', 'editor'] }).cambiato, false);
});

test('la disposizione di prima ritrova tutto nella griglia: i tasti in vista, poi quelli che stavano nel «+»', () => {
  const vecchia = C.normalizza({ versione: 1, destra: ['editor'], tolte: ['mazzi', 'suggerimenti', 'rapide'],
    tasti: ['impostazioni', 'cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca'], riposti: ['profilo'] });
  assert.deepEqual(vecchia.griglia.filter(Boolean), ['impostazioni', 'cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca',
    'profilo', 'ricorrenti', 'file', 'mazzi', 'suggerimenti', 'rapide', 'ora']);
  assert.deepEqual(vecchia.riposti, []);
});

test('tutte le app del catalogo, carte tolte comprese, stanno nei venti posti senza passare dal «+»', () => {
  let l = conTutte();
  for (const c of C.IDS) l = C.applica(l, { tipo: 'togli', carta: c }).layout;
  assert.equal(l.griglia.filter(Boolean).length, C.ID_TASTI.length + C.IDS.length + C.ID_SISTEMA.length);
  assert.ok(l.griglia.filter(Boolean).length <= C.CELLE);
  assert.deepEqual(l.riposti, []);
  // Una griglia salvata più lunga o con nomi sconosciuti torna di venti posti, coi soli nomi del catalogo.
  const lunga = C.normalizza({ ...l, griglia: [...l.griglia, 'cerca', 'x'] });
  assert.equal(lunga.griglia.length, C.CELLE);
  assert.ok(!lunga.griglia.includes('x'));
});

test('il nome come lo dice l’utente porta alla carta giusta', () => {
  assert.equal(C.risolvi('la carta dei mazzi'), 'mazzi');
  assert.equal(C.risolvi('carta dell’editor'.replace('’', "'")), 'editor');
  assert.equal(C.risolvi('Filo ti suggerisce'), 'suggerimenti');
  assert.equal(C.risolvi('Impostazioni rapide'), 'rapide');
  assert.equal(C.risolvi('DECK'), 'mazzi');
  assert.equal(C.risolvi('la posta'), null);
  assert.equal(C.risolvi(''), null);
  assert.equal(ordine(C.applica(diPrima(), { tipo: 'togli', carta: 'i suggerimenti' }).layout), 'editor,mazzi,rapide,chatPura,scacchissimi');
  assert.equal(C.risolvi('la chat pura'), 'chatPura');
  assert.equal(C.risolvi('il gioco degli scacchi'), 'scacchissimi');
});

// #2372, #2781 — i tasti della griglia: la ricerca, le app, le impostazioni e il profilo si spostano e vanno nel «+».
test('di serie nella griglia c\'è tutto, profilo compreso, e il «+» è vuoto', () => {
  const l = diPrima();
  assert.deepEqual(l.griglia.slice(0, 8), ['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'ricorrenti', 'impostazioni', 'profilo']);
  assert.deepEqual(l.riposti, []);
  // Un'app che il catalogo non conosce sparisce; una che c'è in tutte e due le liste resta dove l'utente l'ha messa via.
  const strana = C.normalizza({ griglia: ['impostazioni', 'boh', 'cerca'], riposti: ['cerca'] });
  assert.equal(strana.griglia[0], 'impostazioni');
  assert.equal(strana.griglia[1], 'perDopo', 'il posto di un\'app sconosciuta è libero per le nuove');
  assert.ok(strana.riposti.includes('cerca') && !strana.griglia.includes('cerca'));
});

test('un tasto si mette nel «+», si rimette nel primo posto libero o dove lo si lascia; il «+» non è un tasto', () => {
  const via = C.applica(diPrima(), { tipo: 'togli', carta: 'impostazioni' });
  assert.equal(via.cambiato, true);
  assert.ok(!via.layout.griglia.includes('impostazioni'));
  assert.equal(via.layout.griglia[6], null);
  assert.deepEqual(via.layout.riposti, ['impostazioni']);
  const torna = C.applica(via.layout, { tipo: 'aggiungi', carta: 'impostazioni' }).layout;
  assert.equal(torna.griglia[6], 'impostazioni');
  assert.deepEqual(torna.riposti, []);
  const davanti = C.applica(via.layout, { tipo: 'aggiungi', carta: 'impostazioni', prima: 'cerca' }).layout;
  assert.equal(davanti.griglia[0], 'impostazioni');
  const dalPiu = C.applica(via.layout, { tipo: 'sposta', carta: 'impostazioni', cella: 17 }).layout;
  assert.equal(dalPiu.griglia[17], 'impostazioni');
  assert.deepEqual(dalPiu.riposti, []);
  assert.equal(C.applica(diPrima(), { tipo: 'sposta', carta: 'impostazioni', verso: 'cima' }).layout.griglia[0], 'impostazioni');
  assert.match(C.applica(via.layout, { tipo: 'sposta', carta: 'impostazioni', verso: 'su' }).errore, /rimess/);
  for (const nome of ['+', 'piu', 'altro']) assert.ok(C.applica(diPrima(), { tipo: 'togli', carta: nome }).errore, nome);
  // Le carte restano dove sono: un tasto non le scavalca e una carta rimessa lascia la griglia com'era.
  assert.equal(ordine(via.layout), 'editor,mazzi,suggerimenti,rapide,chatPura,scacchissimi');
  assert.deepEqual(C.applica(diPrima(), { tipo: 'aggiungi', carta: 'mazzi', prima: 'cerca' }).layout.griglia, diPrima().griglia);
  // «Come all'inizio» rimette anche la griglia.
  assert.deepEqual(C.applica(dalPiu, { tipo: 'ripristina' }).layout, { ...C.predefinita(), daParte: dalPiu });
});

test('i tasti si nominano a parole; «impostazioni» è il tasto, le rapide sono la carta, «download» resta a sinistra', () => {
  assert.equal(C.risolvi('le impostazioni'), 'impostazioni');
  assert.equal(C.risolvi('impostazioni', { esatto: true }), 'impostazioni', 'la «i» iniziale non è un articolo');
  assert.equal(C.risolvi('Impostazioni rapide', { esatto: true }), 'rapide');
  assert.equal(C.risolvi('il tasto delle impostazioni'), 'impostazioni');
  assert.equal(C.risolvi('impostazioni rapide'), 'rapide');
  assert.equal(C.risolvi('la ricerca', { esatto: true }), 'cerca');
  assert.equal(C.risolvi('il profilo', { esatto: true }), 'profilo');
  assert.equal(C.risolvi('le memorie', { esatto: true }), 'cronologia');
  assert.equal(C.risolvi('download', { esatto: true }), null);
  assert.equal(C.risolvi('scaricamenti', { esatto: true }), null);
  assert.equal(C.risolvi('il tasto dei download', { esatto: true }), 'scaricamenti');
  assert.ok(!C.applica(diPrima(), { tipo: 'togli', carta: 'le memorie' }).layout.griglia.includes('cronologia'));
});

test('a sinistra: le carte nuove vengono prima, quelle già disposte tengono il posto che ha dato l’utente', () => {
  const l = C.applica(diPrima(), { tipo: 'ordina-sinistra', ordine: ['download:1', 'timer:a'] }).layout;
  assert.deepEqual(C.ordinaSinistra(['timer:a', 'avviso:x', 'download:1'], l), ['avviso:x', 'download:1', 'timer:a']);
  assert.deepEqual(C.ordinaSinistra(['timer:a'], diPrima()), ['timer:a']);
});

test('nascondere e ripristinare: «come all’inizio» rimette anche le carte di sinistra nascoste', () => {
  let l = C.applica(diPrima(), { tipo: 'nascondi', chiave: 'download:7' }).layout;
  l = C.applica(l, { tipo: 'nascondi', chiave: 'crediti' }).layout;
  l = C.applica(l, { tipo: 'togli', carta: 'editor' }).layout;
  assert.deepEqual(l.nascoste, ['download:7', 'crediti']);
  const r = C.applica(l, { tipo: 'ripristina' });
  assert.deepEqual(r.layout, { ...C.predefinita(), daParte: l });
});

// #2556.1 — chi torna alla disposizione di partenza non perde la sua.
test('la disposizione di partenza mette da parte quella dell\'utente, che torna intera anche dopo un riavvio', () => {
  const [A, B, N] = ['a', 'b', 'n'].map((x) => `${C.PREFISSO_COLLEGAMENTO}${x}`);
  let mia = C.applica(C.applica(conTutte(), { tipo: 'collegamenti', ids: [A, B] }).layout, { tipo: 'rinnova' }).layout;
  for (const m of [{ tipo: 'togli', carta: 'mazzi' }, { tipo: 'sposta', carta: 'cerca', cella: 17 }, { tipo: 'togli', carta: 'profilo' }, { tipo: 'nascondi', chiave: 'crediti' }]) mia = C.applica(mia, m).layout;
  assert.equal(C.diPartenza(mia), false);
  const parte = C.normalizza(JSON.parse(JSON.stringify(C.applica(mia, { tipo: 'ripristina' }).layout)));
  assert.equal(C.diPartenza(parte), true);
  assert.deepEqual(C.applica(parte, { tipo: 'riprendi', layout: mia }).layout, mia, '«Annulla»');
  // Ripetuta su quella di partenza non butta via la disposizione messa da parte.
  assert.deepEqual(C.applica(parte, { tipo: 'ripristina' }).layout.daParte, mia);
  // Un collegamento eliminato nel frattempo non torna, uno nuovo resta.
  const intanto = C.applica(parte, { tipo: 'collegamenti', ids: [A, N] }).layout;
  const tornata = C.applica(intanto, { tipo: 'riprendi' }).layout;
  assert.deepEqual([tornata.destra, tornata.tolte, tornata.nascoste, tornata.griglia[17]], [mia.destra, mia.tolte, mia.nascoste, 'cerca']);
  const app = [...tornata.griglia, ...tornata.riposti];
  assert.ok(app.includes(A) && app.includes(N) && !app.includes(B));
  assert.equal(tornata.daParte, undefined, 'niente da rimettere: c\'era quella di partenza');
  assert.match(C.applica(diPrima(), { tipo: 'riprendi' }).errore, /messa da parte/);
});

test('una carta di sinistra tolta si rimette da sola: la destra dell’utente non cambia', () => {
  let l = C.applica(diPrima(), { tipo: 'togli', carta: 'mazzi' }).layout;
  l = C.applica(l, { tipo: 'nascondi', chiave: 'crediti' }).layout;
  l = C.applica(l, { tipo: 'nascondi', chiave: 'download:7' }).layout;
  const dati = { crediti: true, downloads: [{ id: '7', filename: 'tetto.pdf', state: 'completed', endedAt: new Date().toISOString() }] };
  assert.deepEqual(C.sinistra(dati, l).map((v) => v.chiave), []);
  assert.deepEqual(C.nascosteSinistra(dati, l).map((v) => v.chiave), ['crediti', 'download:7']);
  const r = C.applica(l, { tipo: 'mostra', chiave: 'crediti' });
  assert.equal(r.cambiato, true);
  assert.deepEqual(r.layout.nascoste, ['download:7']);
  assert.deepEqual(r.layout.destra, l.destra);
  assert.deepEqual(r.layout.tolte, ['mazzi']);
  assert.deepEqual(C.sinistra(dati, r.layout).map((v) => v.chiave), ['crediti']);
  assert.equal(C.applica(r.layout, { tipo: 'mostra' }).errore, 'chiave della carta mancante');
});

test('i promemoria di sinistra hanno un tetto e cade il più vecchio', () => {
  const tante = Array.from({ length: C.TETTO_NASCOSTE + 20 }, (_, i) => `download:${i}`);
  const l = C.normalizza({ nascoste: tante });
  assert.equal(l.nascoste.length, C.TETTO_NASCOSTE);
  assert.equal(l.nascoste[l.nascoste.length - 1], `download:${C.TETTO_NASCOSTE + 19}`);
  assert.ok(!l.nascoste.includes('download:0'));
});

test('lo strumento della chat nomina ogni carta di destra e accetta anche quelle di sinistra', () => {
  const def = globalThis.SN_ACTION_TOOLS.definitions().find((d) => d.function.name === 'home');
  assert.ok(def, 'manca lo strumento home');
  const p = def.function.parameters.properties;
  const riga = def.function.description.split('\n').find((r) => r.startsWith('- carta('));
  // #1592 — la carta dei Mazzi il Deck builder in pausa non la fa nominare: la chat la passa col nome che usa l'utente.
  for (const id of C.IDS.filter((x) => x !== 'mazzi')) assert.match(riga, new RegExp(`\\b${id}\\b`), `la chat non conosce la carta ${id}`);
  assert.doesNotMatch(def.function.description, /mazz|deck/i, 'lo strumento nomina il Deck builder anche a chi non lo vede');
  assert.equal(C.risolvi('la carta dei mazzi'), 'mazzi');
  // Un elenco chiuso rifiuterebbe «l'avviso del backup» prima ancora di arrivare al main.
  assert.equal(p.carta.enum, undefined);
  assert.equal(p.prima_di.enum, undefined);
  assert.match(riga, /sinistra/);
});

test('la colonna di sinistra ha lo stesso ordine per la home e per la chat', () => {
  const ora = Date.parse('2026-10-03T12:00:00Z');
  const iso = (ms) => new Date(ora + ms).toISOString();
  const dati = {
    timers: [
      { id: 't2', label: 'Forno', endsAt: iso(600e3) },
      { id: 't1', label: 'Pasta', endsAt: iso(60e3) },
      { id: 's1', kind: 'alarm', label: 'palestra', endsAt: iso(-1e3), ringing: true },
    ],
    notifiche: [{ id: 'n1', text: 'Il backup delle foto è finito.' }],
    downloads: [
      { id: 'd1', state: 'completed', filename: 'preventivo.pdf', endedAt: iso(-60e3) },
      { id: 'd2', state: 'progressing', filename: 'video.mp4' },
      { id: 'd3', state: 'completed', filename: 'vecchio.zip', endedAt: iso(-2 * 864e5) },
    ],
    lavori: [{ id: 'risposta-1', tipo: 'risposta', chat: 'c1', testo: 'confronta i preventivi', iniziato: ora - 5000 }],
    crediti: true,
  };
  const chiavi = (l) => C.sinistra(dati, l, ora).map((v) => v.chiave);
  assert.deepEqual(chiavi(null), [
    'crediti', 'timer:s1', 'lavoro:risposta-1', 'download:d2', 'timer:t1', 'timer:t2', 'avviso:n1', 'download:d1',
  ]);
  // L'ordine scelto dall'utente vale sotto quello che suona; una carta nascosta non c'è.
  const l = C.applica(C.applica(null, { tipo: 'ordina-sinistra', ordine: ['avviso:n1', 'timer:t2'] }).layout, { tipo: 'nascondi', chiave: 'download:d1' }).layout;
  assert.deepEqual(chiavi(l).slice(0, 4), ['crediti', 'timer:s1', 'lavoro:risposta-1', 'download:d2']);
  assert.ok(chiavi(l).indexOf('avviso:n1') < chiavi(l).indexOf('timer:t2'));
  assert.ok(!chiavi(l).includes('download:d1'));
});

test('una carta di sinistra si trova dalle parole dell’utente, senza confondersi con quelle di destra', () => {
  const sx = C.sinistra({
    timers: [{ id: 't1', label: 'Pasta', endsAt: new Date(Date.now() + 6e4).toISOString() }],
    notifiche: [{ id: 'n1', text: 'Il backup delle foto è finito.' }, { id: 'n2', text: 'Aggiornamento pronto' }],
    downloads: [{ id: 'd1', state: 'completed', filename: 'preventivo.pdf', endedAt: new Date().toISOString() }],
  }, null);
  const trova = (q) => C.trovaSinistra(q, sx);
  assert.deepEqual(trova('avviso:n2').voci.map((v) => v.chiave), ['avviso:n2']);
  assert.deepEqual(trova('l’avviso del backup').voci.map((v) => v.chiave), ['avviso:n1']);
  assert.deepEqual(trova("l'avviso del backup").voci.map((v) => v.chiave), ['avviso:n1']);
  assert.deepEqual(trova('gli avvisi').voci.map((v) => v.chiave), ['avviso:n1', 'avviso:n2']);
  assert.equal(trova('gli avvisi').perTipo, true);
  assert.deepEqual(trova('lo scaricamento del file').voci.map((v) => v.chiave), ['download:d1']);
  assert.deepEqual(trova('preventivo').voci.map((v) => v.chiave), ['download:d1']);
  assert.deepEqual(trova('il timer della pasta').voci.map((v) => v.chiave), ['timer:t1']);
  assert.deepEqual(trova('mazzi').voci, []);
  // «lo scaricamento del file»: fra i nomi dell'Editor c'è «file», ma esatto non lo è.
  assert.equal(C.risolvi('lo scaricamento del file', { esatto: true }), null);
  assert.equal(C.risolvi('la carta dei mazzi', { esatto: true }), 'mazzi');
});

test('la richiesta in corso non è una carta fra cui scegliere: «il backup» trova solo l’avviso', () => {
  const ora = Date.now();
  const lavori = [
    { id: 'mio', tipo: 'risposta', chat: 'c1', testo: 'togli il backup dalla home', iniziato: ora - 20e3 },
    { id: 'altro', tipo: 'risposta', chat: 'c2', testo: 'confronta i preventivi', iniziato: ora - 20e3 },
    { id: 'appena', tipo: 'comando', chat: 'c3', testo: 'npm install', iniziato: ora - 500 },
  ];
  const sx = C.sinistra({ notifiche: [{ id: 'n1', text: 'Il backup delle foto è finito.' }], lavori, chat: 'c1' }, null, ora);
  assert.deepEqual(sx.map((v) => v.chiave), ['lavoro:altro', 'avviso:n1']);
  assert.deepEqual(C.trovaSinistra('backup', sx).voci.map((v) => v.chiave), ['avviso:n1']);
  // Chi guarda da un'altra conversazione vede anche quel lavoro, quando dura.
  assert.deepEqual(C.lavoriAltrove(lavori, 'c9', ora).map((l) => l.id), ['mio', 'altro']);
});

test('l’azione è di livello 1 e la descrizione usa il nome che l’utente vede', () => {
  const L = globalThis.SN_ACTION_LEVELS;
  assert.equal(L.costoFor({ type: 'CARTA_HOME', operazione: 'togli', carta: 'mazzi' }), 1);
  assert.equal(L.describe({ type: 'CARTA_HOME', operazione: 'togli', carta: 'mazzi' }), 'Togliere la carta «Mazzi» dalla home');
  assert.match(L.describeDone({ type: 'CARTA_HOME', operazione: 'togli', carta: 'mazzi' }), /«Mazzi» tolta.*fra le app/);
  assert.equal(L.describeDone({ type: 'CARTA_HOME', operazione: 'togli', carta: 'batteria' }), 'Voce «Batteria» nascosta dalla home');
  require(join(ROOT, 'src', 'shared', 'righeAttivita.js'));
  const riga = globalThis.SN_RIGHE_ATTIVITA.riga({ type: 'CARTA_HOME', operazione: 'togli', carta: 'batteria', _output: { destra: [], voce: 'Batteria' } });
  assert.equal(riga.text, 'Voce nascosta · Batteria');
  assert.match(L.describeDone({ type: 'CARTA_HOME', operazione: 'rimetti', carta: 'suggerimenti' }), /«Filo ti suggerisce» rimessa/);
  // Con la chiave di una carta di sinistra la frase resta senza nome, non «Carta una carta».
  assert.equal(L.describeDone({ type: 'CARTA_HOME', operazione: 'togli', carta: 'avviso:n1' }), 'Carta tolta dalla home');
  assert.equal(L.describe({ type: 'CARTA_HOME', operazione: 'sposta', carta: 'il timer della pasta' }), 'Spostare la carta «il timer della pasta» nella home');
});

test('due mosse quasi insieme non si cancellano: il main le mette in fila', async () => {
  let salvato = diPrima();
  const attesa = () => new Promise((r) => setTimeout(r, 5));
  globalThis.chrome = {
    storage: {
      local: {
        async get(k) { await attesa(); return { [k]: salvato ? JSON.parse(JSON.stringify(salvato)) : undefined }; },
        async set(o) { await attesa(); salvato = Object.values(o)[0]; },
      },
    },
  };
  const S = require(join(ROOT, 'src', 'main', 'services', 'carteHome.js'));
  const [a, b] = await Promise.all([
    S.modifica({ tipo: 'togli', carta: 'mazzi' }),
    S.modifica({ tipo: 'sposta', carta: 'rapide', verso: 'cima' }),
  ]);
  assert.equal(a.cambiato && b.cambiato, true);
  const finale = await S.leggi();
  assert.equal(ordine(finale), 'rapide,editor,suggerimenti,chatPura,scacchissimi');
  assert.deepEqual(finale.tolte, ['mazzi']);
  const fallita = await S.modifica({ tipo: 'togli', carta: 'posta' });
  assert.ok(fallita.errore);
  assert.deepEqual(await S.leggi(), finale);
});

test('i canali delle carte rispondono solo alle pagine di Filo', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'filo.js'), 'utf8');
  for (const tipo of ['CARTE_HOME_GET', 'CARTE_HOME_MODIFICA', 'EDITOR_RECENTI', 'LAVORI_IN_CORSO']) {
    assert.match(src, new RegExp(`on\\(MSG\\.${tipo}, soloFilo\\(`), `${tipo} risponde anche a un sito`);
  }
});

test('a sinistra i Crediti e ciò che suona sono fissi in cima; il resto no', () => {
  const ora = Date.now();
  const sx = C.sinistra({
    crediti: true,
    timers: [{ id: 't1', label: 'Pasta', endsAt: new Date(ora + 6e5).toISOString() }, { id: 't2', label: 'Forno', ringing: true }],
    notifiche: [{ id: 'n1', text: 'La lavatrice ha finito.' }],
  }, null, ora);
  assert.deepEqual(sx.map((v) => [v.chiave, !!v.fissa]), [['crediti', true], ['timer:t2', true], ['timer:t1', false], ['avviso:n1', false]]);
});

// #2390.1 — gli avvisi volati nella colonna sono carte dell'elenco unico: la home e la chat li vedono uguali.
test('gli avvisi volati stanno in cima all\'elenco unico, fissi; quello di una cosa che ha già la carta non c\'è', () => {
  const sx = C.sinistra({
    timers: [{ id: 't2', label: 'Forno', ringing: true }],
    cornice: [
      { id: '7', testo: 'Errore: la pagina non si apre', azioni: ['Riprova'] },
      { id: '6', testo: 'Timer «Forno» scaduto', carta: C.chiaveTimer('t2') },
      { id: '5', testo: 'Scaricato: relazione.pdf', carta: C.chiaveDownload('nonCe') },
    ],
  }, null);
  assert.deepEqual(sx.map((v) => [v.chiave, v.tipo, !!v.fissa]), [
    ['cornice:7', 'cornice', true], ['cornice:5', 'cornice', true], ['timer:t2', 'timer', true],
  ]);
  assert.equal(sx[0].titolo, 'Errore: la pagina non si apre');
  // «chiudi quell'avviso»: lo trova la chat col nome che usa l'utente.
  assert.deepEqual(C.trovaSinistra('avvisi', sx).voci.map((v) => v.chiave), ['cornice:7', 'cornice:5']);
  assert.deepEqual(C.trovaSinistra('l\'avviso della pagina che non si apre', sx).voci.map((v) => v.chiave), ['cornice:7']);
  // Nascoste: un avviso volato non si nasconde, si chiude.
  assert.deepEqual(C.nascosteSinistra({ cornice: [{ id: '7', testo: 'x' }] }, { nascoste: ['cornice:7'] }), []);
});

test('le chiavi delle carte che un avviso nomina vengono dal modulo che fa le carte', () => {
  assert.equal(C.cartaDiAvviso(C.chiaveTimer('abc_1')), 'timer:abc_1');
  assert.equal(C.cartaDiAvviso(C.chiaveDownload('d-9')), 'download:d-9');
  for (const no of ['avviso:1', 'timer:', 'download:a b', `timer:${'x'.repeat(81)}`, 42, null, 'timer:<b>']) assert.equal(C.cartaDiAvviso(no), '', String(no));
  // Nessuno le riscrive a mano: chi avvisa e chi controlla le chiede qui.
  const SRC = (...p) => readFileSync(join(ROOT, 'src', ...p), 'utf8');
  for (const f of [['main', 'services', 'alarmWatcher.js'], ['main', 'services', 'downloads.js']]) {
    assert.doesNotMatch(SRC(...f), /carta: `(timer|download):/, f.join('/'));
  }
  for (const f of [['renderer', 'shell.js'], ['main', 'avvisiSopraPagina.js']]) {
    assert.doesNotMatch(SRC(...f), /\(timer\|download\)/, f.join('/'));
    assert.match(SRC(...f), /cartaDiAvviso\(/, f.join('/'));
  }
  assert.match(SRC('renderer', 'shell.html'), /filo:\/\/shared\/carteHome\.js/);
});

// #1661 — al primo incontro la home tiene solo la colonna di sinistra.
test('il primo incontro dura finché l’accoglienza non si chiude, e solo se la strada per cominciare è una', () => {
  assert.equal(C.primoIncontro({ done: false }, 'chiave'), true);
  assert.equal(C.primoIncontro({ done: false }, ''), true);
  assert.equal(C.primoIncontro(null, 'chiave'), true);
  assert.equal(C.primoIncontro({ done: true }, 'chiave'), false);
  // Rifatta o ripresa dalle Preferenze: l'utente è già stato accolto.
  assert.equal(C.primoIncontro({ done: false, rifatta: true }, ''), false);
  // Un modello da scegliere: la strada sta fra i suggerimenti, a destra.
  assert.equal(C.primoIncontro({ done: false }, 'modelli'), false);
  assert.equal(C.primoIncontro({ done: false }, 'pesi-aperti'), false);
});

test('tolta la carta dei Crediti la home torna intera; con l’intervista no', () => {
  assert.equal(C.homeRidotta(true, null, true), true);
  assert.equal(C.homeRidotta(false, null, true), false);
  const tolta = { nascoste: ['crediti'] };
  assert.equal(C.homeRidotta(true, tolta, true), false);
  // Coi crediti la carta non c'è: averla tolta prima non riapre la home durante l'intervista.
  assert.equal(C.homeRidotta(true, tolta, false), true);
});

// #2781.1 — le voci del computer e i loro nomi stanno in un elenco solo: Preferenze, griglia e pagina li prendono da lì.
test('una voce del computer si chiama con gli stessi nomi dalla griglia e dalle Preferenze', () => {
  require(join(ROOT, 'src', 'shared', 'preferences.js'));
  const P = globalThis.SN_PREF;
  const S = globalThis.SN_SISTEMA;
  assert.deepEqual(C.ID_SISTEMA, S.VOCI);
  for (const v of S.CATALOGO) {
    for (const nome of v.nomi) {
      assert.equal(C.risolvi(nome, { esatto: true }), v.id, `griglia: ${nome}`);
      assert.deepEqual(P.buildPreferencePartial(`${nome}_home`, false).partial, { homeSistema: { [v.id]: false } }, `Preferenze: ${nome}`);
    }
  }
  // «la connessione» e «internet» valgono da tutte e due le strade.
  assert.equal(C.risolvi('la connessione', { esatto: true }), 'rete');
  assert.deepEqual(P.buildPreferencePartial('internet_home', false).partial, { homeSistema: { rete: false } });
  // Chi aggiunge una voce la trova nella pagina delle Preferenze e fra quelle di serie; la pagina della home non ne
  // tiene una copia.
  const SRC = (...p) => readFileSync(join(ROOT, 'src', ...p), 'utf8');
  for (const id of S.VOCI) assert.match(SRC('shared', 'vociImpostazioni.js'), new RegExp(`'homeSistema\\.${id}'`), id);
  assert.deepEqual(Object.keys(globalThis.SN_CONST.DEFAULT_SETTINGS.homeSistema).sort(), [...S.VOCI].sort());
  assert.doesNotMatch(SRC('pages', 'dashboard', 'dashboard-sistema.js'), /\[\s*'ora',\s*'/);
  // Dove si carica la griglia si carica prima l'elenco delle voci.
  for (const f of [['renderer', 'shell.html'], ['pages', 'dashboard', 'dashboard.html'], ['pages', 'preferences', 'preferences.html']]) {
    const html = SRC(...f);
    const sis = html.indexOf('filo://shared/sistema.js');
    assert.ok(sis >= 0 && sis < html.indexOf('filo://shared/carteHome.js'), f.join('/'));
  }
});

test('per il modello una voce del computer nascosta sta nel «+», e il suo posto è vuoto', () => {
  const l = conTutte();
  const d = C.descrivi(l, { visibili: { batteria: false } });
  assert.equal(d.griglia[13], null);
  assert.ok(!d.griglia.includes('Batteria'));
  assert.deepEqual(d.altro, ['Batteria']);
  // Senza nascoste la descrizione è quella di sempre; un nome che non è una voce del computer non sparisce.
  assert.equal(C.descrivi(l).griglia[13], 'Batteria');
  assert.deepEqual(C.descrivi(l, { visibili: { cerca: false } }).altro, []);
});

// #2781.2 — la griglia salvata dalla versione che dava un posto a tutte e cinque le voci, su un computer fisso. L'app
// File sta nel «+»: senza, prenderebbe il primo posto libero.
const IERI = {
  versione: 2, destra: ['editor', 'mazzi', 'suggerimenti', 'rapide'], tolte: [], riposti: ['file'],sinistra: [], nascoste: [],
  griglia: ['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', 'ricorrenti', 'impostazioni', 'profilo', 'ora',
    'rete', 'bluetooth', 'volume', 'batteria', null, null, null, null, null, null, null],
};
const FISSO = { tipo: 'colloca', voci: ['ora', 'rete', 'volume'], assenti: ['bluetooth', 'batteria'] };
const piene = (g) => g.filter(Boolean);

test('una voce che ha un posto salvato e che il computer non dice non lascia un buco, e tornata riprende il suo posto', () => {
  const fisso = C.applica(IERI, FISSO);
  assert.equal(fisso.cambiato, true);
  const v = C.vista(fisso.layout);
  assert.deepEqual(v.slice(8, 12), ['ora', 'rete', 'volume', null]);
  assert.deepEqual(piene(v), v.slice(0, piene(v).length), 'le app stanno una dopo l\'altra');
  assert.deepEqual(fisso.layout.griglia, IERI.griglia, 'i posti salvati restano');
  // Per Filo la griglia è quella dello schermo.
  const d = C.descrivi(fisso.layout);
  assert.deepEqual(d.griglia.slice(8, 12), ['Ora', 'Rete', 'Volume', null]);
  assert.ok(!d.griglia.includes('Bluetooth') && !d.griglia.includes('Batteria'));
  // Lo stesso per una voce che il computer diceva e poi smette di dire: l'adattatore staccato e poi riattaccato.
  const pieno = conTutte();
  const staccato = C.applica(pieno, { tipo: 'colloca', voci: ['ora', 'rete', 'volume', 'batteria'], assenti: ['bluetooth'] }).layout;
  assert.deepEqual(C.vista(staccato).slice(9, 14),['ora', 'rete', 'volume', 'batteria', null]);
  const riattaccato = C.applica(staccato, { tipo: 'colloca', voci: C.ID_SISTEMA, assenti: [] }).layout;
  assert.deepEqual(C.vista(riattaccato), pieno.griglia);
  // Tornano in un ordine qualunque, ognuna al suo posto; la mossa ripetuta non cambia niente.
  const torna = C.applica(fisso.layout, { tipo: 'colloca', voci: [...FISSO.voci, 'batteria'], assenti: ['bluetooth'] }).layout;
  assert.deepEqual(C.vista(torna).slice(8, 13), ['ora', 'rete', 'volume', 'batteria', null]);
  assert.deepEqual(C.vista(C.applica(torna, { tipo: 'colloca', voci: C.ID_SISTEMA, assenti: [] }).layout), IERI.griglia);
  assert.equal(C.applica(fisso.layout, FISSO).cambiato, false);
  // Una mossa senza `assenti` (nessuna lettura) non tocca quello che si sa; «come all'inizio» nemmeno.
  assert.deepEqual(C.applica(fisso.layout, { tipo: 'colloca', voci: ['ora'] }).layout.assenti, ['bluetooth', 'batteria']);
  assert.deepEqual(C.applica(fisso.layout, { tipo: 'ripristina' }).layout.assenti, ['bluetooth', 'batteria']);
  // Solo voci lette dal computer: l'ora c'è sempre, un nome qualunque non entra.
  assert.deepEqual(C.normalizza({ assenti: ['ora', 'cerca', 'boh', 'rete', 'rete'] }).assenti, ['rete']);
});

test('con una voce assente i posti si contano su quelli che si vedono, e la voce tiene il suo', () => {
  const fisso = C.applica(IERI, FISSO).layout;
  // Il posto 11 (cella 10) sullo schermo è quello dopo la rete: ci va il profilo, e il volume prende il posto lasciato.
  const mossa = C.applica(fisso, { tipo: 'sposta', carta: 'profilo', cella: 10 });
  assert.equal(mossa.errore, undefined);
  const v = C.vista(mossa.layout);
  assert.equal(v[10], 'profilo');
  assert.equal(v[7], 'volume');
  // Tornato il Bluetooth, sta subito dopo la rete come prima.
  const tutte = C.vista(C.applica(mossa.layout, { tipo: 'colloca', voci: C.ID_SISTEMA, assenti: [] }).layout);
  assert.deepEqual(tutte.slice(8, 13), ['ora', 'rete', 'bluetooth', 'profilo', 'batteria']);
  // In fondo alla griglia vista si arriva: il posto 20 è il ventesimo che si vede.
  const fondo = C.applica(fisso, { tipo: 'sposta', carta: 'cerca', cella: C.CELLE - 1 }).layout;
  assert.equal(C.vista(fondo)[C.CELLE - 1], 'cerca');
  assert.equal(fondo.griglia.length, C.CELLE);
  // Il fondo non c'entra col buco delle voci assenti (#2781.3): tornate, riprendono il loro posto, e la Ricerca resta lì.
  const tornate = C.vista(C.applica(fondo, { tipo: 'colloca', voci: C.ID_SISTEMA, assenti: [] }).layout);
  assert.deepEqual(tornate.slice(8, 13), ['ora', 'rete', 'bluetooth', 'volume', 'batteria']);
  assert.equal(tornate[C.CELLE - 1], 'cerca');
  // Prima e dopo sono i vicini che si vedono.
  assert.equal(C.vista(C.applica(fisso, { tipo: 'sposta', carta: 'volume', verso: 'prima' }).layout)[9], 'volume');
  // Una voce che il computer non dice non si sposta: non c'è niente da mostrare.
  assert.match(C.applica(fisso, { tipo: 'sposta', carta: 'bluetooth', cella: 0 }).errore, /non la dice/);
  // Una carta tolta lasciata in un posto ci va, contato sullo schermo.
  assert.equal(C.vista(C.applica(fisso, { tipo: 'togli', carta: 'editor', cella: 9 }).layout)[9], 'editor');
});

// #2781.3 — l'utente ha messo le Impostazioni nell'ultimo posto prima del «+», con un vuoto prima.
const IN_FONDO = { ...IERI, griglia: IERI.griglia.map((id, i) => (i === 6 ? null : i === C.CELLE - 1 ? 'impostazioni' : id)) };
test('una voce assente fa scalare solo le app che la seguono fino al primo vuoto: un\'app messa dopo un vuoto resta lì', () => {
  const fisso = C.applica(IN_FONDO, FISSO).layout;
  const v = C.vista(fisso);
  assert.equal(v[C.CELLE - 1], 'impostazioni', 'l\'app in fondo non sale');
  assert.deepEqual(v.slice(8, 14), ['ora', 'rete', 'volume', null, null, null]);
  assert.equal(v[6], null,'il vuoto prima delle voci resta dov\'era');
  assert.equal(C.descrivi(fisso).griglia[C.CELLE - 1], 'Impostazioni');
  assert.deepEqual(fisso.griglia, IN_FONDO.griglia, 'i posti salvati restano');
  // L'adattatore staccato e riattaccato: le app in fondo non salgono e non scendono.
  const pieno = C.applica(IN_FONDO, { tipo: 'colloca', voci: C.ID_SISTEMA, assenti: [] }).layout;
  for (const assenti of [['bluetooth'], [], ['bluetooth'], []]) {
    const l = C.applica(pieno, { tipo: 'colloca', voci: C.ID_SISTEMA.filter((x) => !assenti.includes(x)), assenti }).layout;
    assert.equal(C.vista(l)[C.CELLE - 1], 'impostazioni');
    assert.deepEqual(l.griglia, pieno.griglia);
  }
  // Senza un vuoto dopo la voce scala tutto quello che la segue, come prima.
  const piena = { ...IERI, griglia: [...IERI.griglia.slice(0, 13), ...Array.from({ length: 7 }, (_, i) => `sito:s${i}`)] };
  const vp = C.vista(C.applica(piena, { tipo: 'colloca', voci: ['ora', 'rete', 'volume', 'batteria'], assenti: ['bluetooth'] }).layout);
  assert.deepEqual(vp.slice(9, 12), ['rete', 'volume', 'batteria']);
  assert.deepEqual(vp.slice(-2), ['sito:s6', null]);
});

test('dopo una mossa la griglia vista è quella che l\'utente ha lasciato, e la voce assente torna al suo posto', () => {
  const fisso = C.applica(IN_FONDO, FISSO).layout;
  // Ogni posto vuoto della vista riempito con un'app dal «+»: quello che si vede dopo è quello che si è lasciato.
  const via = C.applica(fisso, { tipo: 'togli', carta: 'cerca' }).layout;
  const vista0 = C.vista(via);
  for (let cella = 0; cella < C.CELLE; cella += 1) {
    if (vista0[cella] != null) continue;
    const dopo = C.applica(via, { tipo: 'sposta', carta: 'cerca', cella });
    const attesa = vista0.slice();
    attesa[cella] = 'cerca';
    assert.deepEqual(C.vista(dopo.layout), attesa, `posto ${cella + 1}`);
  }
  // Riempito il doppio vuoto lasciato dal Bluetooth, il Bluetooth perde il posto: le app lasciate non si spostano.
  const riempito = C.applica(via, { tipo: 'sposta', carta: 'cerca', cella: 12 }).layout;
  assert.ok(!riempito.griglia.includes('bluetooth'));
  assert.equal(C.vista(riempito)[12], 'cerca');
  // Altrove lo tiene: tornato, sta dopo la rete come prima.
  const altrove = C.applica(via, { tipo: 'sposta', carta: 'cerca', cella: 15 }).layout;
  assert.deepEqual(C.vista(C.applica(altrove, { tipo: 'colloca', voci: C.ID_SISTEMA, assenti: [] }).layout).slice(8, 13),
    ['ora', 'rete', 'bluetooth', 'volume', 'batteria']);
});

test('#2711.2 un\'app che fa posto a un\'altra in una griglia piena finisce nel «+», e la mossa lo dice', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `sito:v${i}`);
  const piena = C.applica(conTutte(), { tipo: 'collegamenti', ids }).layout;
  assert.ok(!piena.griglia.includes(null));
  // Un collegamento dal «+» lasciato su Memorie: Memorie va nel «+», e la mossa la nomina.
  const sopra = C.applica(piena, { tipo: 'sposta', carta: 'sito:v9', cella: piena.griglia.indexOf('cronologia') });
  assert.deepEqual(sopra.spinte, ['cronologia']);
  assert.ok(sopra.layout.riposti.includes('cronologia'));
  // Una carta di destra lasciata su un'app: lo stesso.
  const carta = C.applica(piena, { tipo: 'togli', carta: 'editor', cella: 0 });
  assert.deepEqual(carta.spinte, ['cerca']);
  // Chi va nel «+» per sua mossa non è spinto da nessuno; uno scambio dentro la griglia non spinge nessuno.
  assert.equal(C.applica(piena, { tipo: 'togli', carta: 'cerca' }).spinte, undefined);
  assert.equal(C.applica(piena, { tipo: 'togli', carta: 'mazzi', nelPiu: true }).spinte, undefined);
  assert.equal(C.applica(piena, { tipo: 'sposta', carta: 'cerca', cella: 5 }).spinte, undefined);
  assert.equal(C.applica(conTutte(), { tipo: 'sposta', carta: 'cerca', cella: 15 }).spinte, undefined);
  // La frase dell'avviso è una sola, per il nuovo e per chi gli ha fatto posto.
  assert.equal(C.fraseNelPiu(['Memorie']), 'Memorie è nel «+»: le app della home sono piene');
  assert.equal(C.fraseNelPiu(['Memorie', 'Bacheca', 'Download']), 'Memorie, Bacheca e Download sono nel «+»: le app della home sono piene');
  assert.equal(C.fraseNelPiu([]), '');
  const SRC = (...p) => readFileSync(join(ROOT, 'src', ...p), 'utf8');
  assert.match(SRC('pages', 'dashboard', 'dashboard-barra-siti.js'), /fraseNelPiu\(/);
  assert.doesNotMatch(SRC('pages', 'dashboard', 'dashboard-barra-siti.js'), /è nel «\+»: le app/);
});

test('#2887.1 a parole, l\'app finita nel «+» per far posto la nomina la riga della chat con la frase dell\'avviso, e la sa Filo', () => {
  require(join(ROOT, 'src', 'shared', 'righeAttivita.js'));
  require(join(ROOT, 'src', 'shared', 'contenutoEsterno.js'));
  require(join(ROOT, 'src', 'shared', 'azioniPerModello.js'));
  const R = globalThis.SN_RIGHE_ATTIVITA;
  // La frase a pezzi è la stessa dell'avviso, con un nome di sito nel suo riquadro.
  assert.deepEqual(C.partiNelPiu(['Memorie', { citazione: 'Ricette' }]), ['Memorie', ' e ', { citazione: 'Ricette' }, ' sono nel «+»: le app della home sono piene']);
  assert.deepEqual(C.partiNelPiu([]), []);
  // CARTA_HOME su un collegamento: la riga dice chi è finito nel «+», un'app di Filo come parola sua.
  const finite = [{ id: 'cerca', nome: 'Cerca nel filo' }];
  const riga = R.riga({ type: 'CARTA_HOME', operazione: 'sposta', carta: 'Pieno 18', _output: { collegamento: 'Pieno 18', destra: [], finiteNelPiu: finite } });
  assert.equal(riga.text, `Spostato fra le app della home · Pieno 18 · ${C.fraseNelPiu(['Cerca nel filo'])}`);
  // BARRA_SITI con un collegamento spinto: il suo nome resta nel riquadro, mai cucito nelle parole di Filo.
  const rigaB = R.riga({ type: 'BARRA_SITI', operazione: 'sposta', voce: 'Pieno 19', _output: { voce: 'Pieno 19', finiteNelPiu: [{ id: 'sito:x', nome: 'Ricette' }, { id: 'cronologia', nome: 'Memorie' }] } });
  assert.equal(rigaB.text, 'Spostato fra le app della home · Pieno 19 · Ricette e Memorie sono nel «+»: le app della home sono piene');
  assert.ok(rigaB.parti.some((p) => p && p.citazione === 'Ricette'));
  assert.ok(!rigaB.parti.some((p) => p && p.citazione === 'Memorie'));
  // Una carta di destra: la riga di sempre, più la coda.
  const rigaC = R.riga({ type: 'CARTA_HOME', operazione: 'togli', carta: 'editor', _output: { destra: [], tolte: [{ titolo: 'Editor' }], finiteNelPiu: finite } });
  assert.match(rigaC.text, /^Carta tolta · Editor · Cerca nel filo è nel «\+»/);
  // Senza spinte le righe restano quelle di prima.
  assert.equal(R.riga({ type: 'CARTA_HOME', operazione: 'sposta', carta: 'Pieno 18', _output: { collegamento: 'Pieno 18', destra: [] } }).text, 'Spostato fra le app della home · Pieno 18');
  // Filo legge la frase fatta col nome, che come testo salvato sta nel recinto.
  const M = globalThis.SN_AZIONI_PER_MODELLO;
  const perFilo = M.descrivi({ type: 'CARTA_HOME', operazione: 'sposta', carta: 'Pieno 18', _nelPiu: ['Cerca nel filo'] }, { fatto: true });
  assert.match(perFilo, /^Carta «Pieno 18» spostata nella home\. Per farle posto, voce 1 è nel «\+»: le app della home sono piene\n/);
  assert.match(perFilo, /voce 1: Cerca nel filo/);
  const perFiloB = M.descrivi({ type: 'BARRA_SITI', operazione: 'sposta', voce: 'Pieno 19', _nelPiu: ['Memorie'] }, { fatto: true });
  assert.match(perFiloB, /Per farle posto, voce 1 è nel «\+»/);
  assert.match(perFiloB, /voce 1: Memorie/);
  // Senza `_nelPiu` la frase è quella di sempre.
  assert.equal(globalThis.SN_ACTION_LEVELS.describeDone({ type: 'CARTA_HOME', operazione: 'sposta', carta: 'Pieno 18' }), 'Carta «Pieno 18» spostata nella home');
});

test('#3927 a griglia piena una voce che il computer comincia a dire sta nel «+», e una carta tolta che non ha posto la mossa la dice', () => {
  const ids = Array.from({ length: C.CELLE - 12 }, (_, i) => `sito:v${i}`);
  const fisso = C.applica(diPrima(), FISSO).layout;
  const piena = C.applica(fisso, { tipo: 'collegamenti', ids }).layout;
  assert.ok(!C.vista(piena).includes(null));
  const conBluetooth = { tipo: 'colloca', voci: [...FISSO.voci, 'bluetooth'], assenti: ['batteria'] };
  const attaccato = C.applica(piena, conBluetooth);
  assert.deepEqual(C.vista(attaccato.layout), C.vista(piena), 'nessuna app si sposta');
  assert.deepEqual(C.descrivi(attaccato.layout).altro, ['Bluetooth']);
  assert.equal(attaccato.spinte, undefined, 'nessun avviso: non l\'ha chiesto nessuno');
  assert.equal(C.applica(attaccato.layout, conBluetooth).cambiato, false);
  // Staccato non si vede; fatto un posto, dal «+» torna in vista.
  assert.deepEqual(C.descrivi(C.applica(attaccato.layout, FISSO).layout).altro, []);
  assert.match(C.applica(attaccato.layout, { tipo: 'sposta', carta: 'bluetooth' }).errore, /piena/);
  const posto = C.applica(attaccato.layout, { tipo: 'togli', carta: 'cerca' }).layout;
  assert.equal(C.vista(C.applica(posto, { tipo: 'sposta', carta: 'bluetooth' }).layout)[0], 'bluetooth');
  // Nascosta e rimostrata con un posto libero: lo prende.
  const nascosta = C.applica(posto, { tipo: 'colloca', voci: FISSO.voci, assenti: ['batteria'] }).layout;
  assert.equal(C.vista(C.applica(nascosta, conBluetooth).layout)[0], 'bluetooth');

  assert.deepEqual(C.applica(piena, { tipo: 'togli', carta: 'editor' }).spinte, ['editor']);
  require(join(ROOT, 'src', 'shared', 'righeAttivita.js'));
  for (const m of ['contenutoEsterno.js', 'azioniPerModello.js']) require(join(ROOT, 'src', 'shared', m));
  const tolta = { type: 'CARTA_HOME', operazione: 'togli', carta: 'editor', _output: { destra: [], finiteNelPiu: [{ id: 'editor', nome: 'Editor', mossa: true }] } };
  assert.equal(globalThis.SN_RIGHE_ATTIVITA.riga(tolta).text, 'Carta tolta · Editor è nel «+»: le app della home sono piene');
  const perFilo = globalThis.SN_AZIONI_PER_MODELLO.descrivi(tolta, { fatto: true });
  assert.match(perFilo, /è nel «\+»: le app della home sono piene/);
  assert.doesNotMatch(perFilo, /icona fra le app|farle posto/);
});

test('#2711.2 il segno di un collegamento sta in un posto solo, e il posto sotto il puntatore lo conta la griglia', () => {
  const SRC = (...p) => readFileSync(join(ROOT, 'src', ...p), 'utf8');
  const sorgente = SRC('shared', 'carteHome.js');
  assert.equal(sorgente.split(`'${C.PREFISSO_COLLEGAMENTO}'`).length - 1, 1, 'il prefisso è scritto una volta');
  assert.doesNotMatch(sorgente, /\/\^sito:/);
  assert.equal(C.collegamento(`${C.PREFISSO_COLLEGAMENTO}yt`), true);
  assert.equal(C.collegamento('sitoXyt'), false);
  // La griglia ha una sola regola per il posto sotto il puntatore: la usano i rilasci da dentro, da fuori e dalla fila.
  const griglia = SRC('pages', 'dashboard', 'dashboard-griglia.js');
  const barra = SRC('pages', 'dashboard', 'dashboard-barra-siti.js');
  assert.equal(griglia.split('.dash-altro-cella[data-cella]').length - 1, 1);
  assert.doesNotMatch(barra, /dash-altro-cella/);
  assert.match(barra, /Carte\(\)\.cellaSotto\(/);
});

test('quali voci nascoste stanno nel «+» lo decide una regola sola, anche prima di una lettura', () => {
  const fisso = C.applica(IERI, FISSO).layout;
  const nascoste = { batteria: false, rete: false };
  assert.deepEqual(C.vociNelPiu(fisso, nascoste), ['rete']);
  assert.deepEqual(C.descrivi(fisso, { visibili: nascoste }).altro.filter((n) => n !== 'File'), ['Rete']);
  // Una voce nascosta che il computer non dice non lascia nemmeno il suo buco.
  assert.deepEqual(C.descrivi(fisso, { visibili: nascoste }).griglia.slice(8, 11), ['Ora', null, 'Volume']);
  // La home e Filo la chiedono qui.
  const SRC = (...p) => readFileSync(join(ROOT, 'src', ...p), 'utf8');
  assert.match(SRC('pages', 'dashboard', 'dashboard-carte.js'), /C\.vociNelPiu\(/);
  assert.match(SRC('main', 'services', 'homeDashboard.js'), /CH\.descrivi\(layout, \{ visibili, nomi \}\)/);
  assert.doesNotMatch(SRC('main', 'services', 'homeDashboard.js'), /SN_SISTEMA_MAIN/);
  assert.doesNotMatch(SRC('pages', 'dashboard', 'dashboard-sistema.js'), /visibili\[\w+\] === false && d\[/);
});

// #2781.1 — le regole della griglia in un posto solo: colonne, posti, primo posto libero.
test('le colonne, i posti e il primo posto libero sono quelli di SN_CARTE_HOME, ovunque', () => {
  const SRC = (...p) => readFileSync(join(ROOT, 'src', ...p), 'utf8');
  const strumenti = globalThis.SN_ACTION_TOOLS.TOOLS.CARTA_HOME;
  const descr = typeof strumenti.description === 'function' ? strumenti.description({}) : strumenti.description;
  assert.match(descr, new RegExp(`posto 1-${C.CELLE}\\)`));
  assert.match(C.applica(conTutte(), { tipo: 'sposta', carta: 'cerca' }).errore, new RegExp(`da 1 a ${C.CELLE}`));
  const css = SRC('pages', 'dashboard', 'dashboard.css');
  assert.match(css, /\.dash-altro-griglia \{[^}]*repeat\(var\(--dash-colonne\)/);
  assert.match(SRC('pages', 'dashboard', 'dashboard-carte.js'), /setProperty\('--dash-colonne', String\(C\.COLONNE\)\)/);
  // Rimessa dal «+» senza dire dove, un'app va nel primo posto libero: la stessa mossa della chat.
  const nelPiu = C.applica(conTutte(), { tipo: 'togli', carta: 'cerca' }).layout;
  const rimessa = C.applica(nelPiu, { tipo: 'sposta', carta: 'cerca' }).layout;
  assert.equal(rimessa.griglia[0], 'cerca');
  const tolta = C.applica(conTutte(), { tipo: 'togli', carta: 'mazzi', nelPiu: true }).layout;
  const fraLeApp = C.applica(tolta, { tipo: 'sposta', carta: 'mazzi' }).layout;
  assert.equal(fraLeApp.griglia[14], 'mazzi');
  assert.ok(!fraLeApp.destra.includes('mazzi'), 'resta un\'app, non torna carta');
  // La pagina chiede la stessa mossa e mostra il suo rifiuto, senza un primo posto libero suo.
  const pagina = SRC('pages', 'dashboard', 'dashboard-carte.js');
  assert.match(pagina, /function rimettiInVista[\s\S]*?const mossa = \{ tipo: v\.sistema \? 'aggiungi' : 'sposta', carta: v\.id \};[\s\S]*?avviso\(errore/);
  assert.doesNotMatch(pagina, /griglia\.indexOf\(null\)/);
});

test('#2711 i collegamenti dell\'utente sono app della griglia: entrano nel primo posto libero, poi nel «+», ed escono quando non esistono più', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `sito:v${i}`);
  const l = C.applica(conTutte(), { tipo: 'collegamenti', ids }).layout;
  assert.deepEqual(l.griglia.slice(13), ids.slice(0, 7), 'i sette posti liberi, nell\'ordine dei collegamenti');
  assert.deepEqual(l.riposti, ids.slice(7),'quelli che non ci stanno sono nel «+», non persi');
  assert.equal(C.applica(l, { tipo: 'collegamenti', ids }).cambiato, false, 'gli stessi collegamenti non muovono niente');
  // Spostato dall'utente, resta dov'è al giro dopo.
  const spostato = C.applica(l, { tipo: 'sposta', carta: 'sito:v3', cella: 0 }).layout;
  assert.equal(spostato.griglia[0], 'sito:v3');
  assert.equal(C.applica(spostato, { tipo: 'collegamenti', ids }).cambiato, false);
  // Uno che non esiste più lascia il suo posto vuoto; quello nel «+» esce anche da lì.
  const meno = C.applica(spostato, { tipo: 'collegamenti', ids: ids.filter((id) => id !== 'sito:v3' && id !== 'sito:v9') }).layout;
  assert.equal(meno.griglia[0], null);
  assert.ok(!meno.riposti.includes('sito:v9'));
  // Messo nel «+» e rimesso, come ogni app.
  const via = C.applica(l, { tipo: 'togli', carta: 'sito:v0' }).layout;
  assert.ok(via.riposti.includes('sito:v0') && !via.griglia.includes('sito:v0'));
  assert.ok(C.applica(via, { tipo: 'sposta', carta: 'sito:v0' }).layout.griglia.includes('sito:v0'));
  // Un id che non ha la forma di un collegamento non entra.
  assert.equal(C.applica(conTutte(), { tipo: 'collegamenti', ids: ['javascript:x', 'sito:', 'sito:a b', `sito:${'x'.repeat(201)}`] }).cambiato, false);
});

test('#2711 «come all\'inizio» tiene i collegamenti; Filo li vede col loro nome e li riconosce per id', () => {
  const l = C.applica(conTutte(), { tipo: 'collegamenti', ids: ['sito:yt', 'sito:wiki'] }).layout;
  const nelPiu = C.applica(C.applica(l, { tipo: 'togli', carta: 'sito:wiki' }).layout, { tipo: 'togli', carta: 'cerca' }).layout;
  const r = C.applica(nelPiu, { tipo: 'ripristina' }).layout;
  assert.ok(r.griglia.includes('sito:yt') && r.griglia.includes('sito:wiki'), 'i collegamenti dell\'utente non spariscono');
  assert.ok(r.griglia.includes('cerca'));
  const dove = C.descrivi(l, { visibili: {}, nomi: { 'sito:yt': 'YouTube', 'sito:wiki': 'Wikipedia' } });
  assert.deepEqual(dove.griglia.slice(13, 15), ['YouTube', 'Wikipedia']);
  assert.equal(C.risolvi('sito:yt'), 'sito:yt');
  assert.equal(C.risolvi('YouTube'), null, 'per nome un collegamento lo trova il main, dalla sua voce');
});
