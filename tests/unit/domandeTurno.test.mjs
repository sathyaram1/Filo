// #3269 — le domande sul solo messaggio dell'utente: serve un ricordo? quali famiglie di azioni ha chiesto? Le stesse per
// il classificatore e per il modello linguistico, una per famiglia del perimetro; e l'argomento di una ricerca a parole.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { turnoDi, paroleDi, resocontoTurno, CASI_TURNO } from '../../scripts/banco-corsia.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/perimetroUscite.js');
require('../../src/shared/chatArchive.js');
require('../../src/shared/filoContesto.js');
const D = globalThis.SN_DOMANDE_TURNO;
const FC = globalThis.SN_FILO_CONTESTO;
const n = (p) => ({ type: 'noul', noul: p });
const risposte = (ricordi, famiglie = {}) => ({
  r_ricordi: n(ricordi), ...Object.fromEntries(Object.keys(D.FAMIGLIE).map((f) => [`f_${f}`, n(famiglie[f] ?? 0.02)])),
});

test('una domanda per ogni famiglia dichiarabile, e nessun\'altra', () => {
  assert.deepEqual(Object.keys(D.FAMIGLIE).sort(), [...globalThis.SN_PERIMETRO.DICHIARABILI].sort());
  for (const f of Object.keys(D.FAMIGLIE)) assert.ok(D.domande()[`f_${f}`].instructions.includes(D.FAMIGLIE[f]), f);
});

// #3204: la domanda taceva sulle pagine salvate, e «togli quella salvata» finiva in un'altra famiglia o in nessuna: un OK di troppo.
test('le pagine salvate le nomina la domanda della famiglia che le apre e le toglie, e nessun\'altra', () => {
  require('../../src/shared/actionLevels.js');
  require('../../src/shared/actionTools.js');
  const nominano = Object.keys(D.FAMIGLIE).filter((f) => /pagina salvata/.test(D.FAMIGLIE[f]));
  for (const t of ['APRI_SALVATA', 'TOGLI_SALVATA']) assert.deepEqual(nominano, [globalThis.SN_PERIMETRO.classeDi(t).famiglia], t);
});

test('le domande viaggiano nella chiamata della corsia, e di stato portano solo il messaggio', () => {
  const C = globalThis.SN_CORSIA_VELOCE;
  const r = D.richiesta('timer 10 minuti');
  const corsia = C.richiesta('timer 10 minuti');
  for (const k of Object.keys(corsia.questions)) assert.deepEqual(r.questions[k], corsia.questions[k]);
  assert.ok(r.questions.r_ricordi);
  assert.deepEqual(r.state, corsia.state);
  assert.equal(r.state.messaggio, 'timer 10 minuti');
  assert.equal(D.richiesta('  '), null);
});

test('#3760: dopo N azioni resta altro se le cose chieste sono di più; dove non è sicuro non lo dice', () => {
  const cose = (parole, due, tre, quattro) => D.leggi({ r_parole: n(parole), r_almeno_2: n(due), r_almeno_3: n(tre), r_almeno_4: n(quattro) }).cose;
  assert.equal(D.restaAltro(cose(0.01, 0.99, 0.02, 0.01), 1), true, 'due cose, una fatta');
  assert.equal(D.restaAltro(cose(0.01, 0.99, 0.02, 0.01), 2), false, 'due cose, due fatte');
  assert.equal(D.restaAltro(cose(0.98, 0.99, 0.02, 0.01), 2), true, 'una risposta a parole non la dà nessuna azione');
  assert.equal(D.restaAltro(cose(0.01, 0.02, 0.01, 0.01), 1), false, 'una cosa sola');
  assert.equal(D.restaAltro(cose(0.01, 0.6, 0.01, 0.01), 1), null, 'incerto');
  assert.equal(D.restaAltro(cose(0.5, 0.02, 0.01, 0.01), 1), null, 'incerto sulle parole');
  assert.equal(D.restaAltro(cose(0.01, 0.99, 0.99, 0.99), 4), null, 'oltre le domande fatte');
  for (const vuote of [null, undefined, D.leggi({}).cose]) assert.equal(D.restaAltro(vuote, 1), null);
});

test('un messaggio lungo porta la sola domanda sui ricordi, e oltre il limite niente', () => {
  const r = D.richiesta('a'.repeat(501));
  assert.deepEqual(Object.keys(r.questions), ['r_ricordi']);
  assert.deepEqual(r.voci, []);
  assert.equal(r.state.messaggio.length, 501);
  assert.ok(D.richiesta('a'.repeat(D.MAX_MESSAGGIO)));
  assert.equal(D.richiesta('a'.repeat(D.MAX_MESSAGGIO + 1)), null);
  // La corsia non ha niente da eseguire in quella risposta.
  assert.equal(globalThis.SN_CORSIA_VELOCE.leggi(r, { r_ricordi: n(0.9) }).chiamata, null);
});

test('un ricordo entra solo con un sì, le famiglie solo se sicure; senza risposta né l\'uno né le altre', () => {
  const cose = { parole: null, sola: null, almeno: { 2: null, 3: null, 4: null } };
  assert.deepEqual(D.leggi(risposte(0.05, { promemoria: 0.97 })), { ricordi: false, famiglie: ['promemoria'], cose });
  assert.deepEqual(D.leggi(risposte(0.69, { promemoria: 0.8, home: 0.6 })), { ricordi: false, famiglie: [], cose });
  assert.deepEqual(D.leggi(risposte(0.7)), { ricordi: true, famiglie: [], cose });
  assert.deepEqual(D.leggi({}), { ricordi: false, famiglie: null, cose });
  assert.deepEqual(D.leggi(null), { ricordi: false, famiglie: null, cose });
});

test('soglia e numero dei ricordi li sceglie l\'utente; vuoti o fuori dai limiti valgono quelli di partenza', () => {
  assert.equal(D.leggi(risposte(0.5), { ricordi: 0.3 }).ricordi, true);
  assert.equal(D.leggi(risposte(0.8), { ricordi: '90%' }).ricordi, false);
  for (const v of [null, '', 0, 0.01, 'boh', true]) assert.equal(D.sogliaRicordi(v), D.SI_RICORDI, String(v));
  assert.equal(D.massimoRicordi(0), 0);
  assert.equal(D.massimoRicordi('3'), 3);
  for (const v of [null, '', ' ', -1, 11, 1.5, 'tanti', false]) assert.equal(D.massimoRicordi(v), FC.MAX_RICORDI, String(v));
  assert.equal(FC.MAX_RICORDI, 1);
});

test('il modello linguistico riceve solo il messaggio, e una risposta che non si legge non vale come «nessuna»', () => {
  const p = D.prompt('sveglia alle 7');
  assert.equal(p.length, 2);
  assert.match(p[1].content, /sveglia alle 7$/);
  assert.equal(D.prompt(''), null);
  assert.equal(D.prompt('a'.repeat(D.MAX_MESSAGGIO + 1)), null);
  assert.deepEqual(D.leggiTesto('Ecco: {"chiede": ["Promemoria", "inventata"]}'), ['promemoria']);
  assert.deepEqual(D.leggiTesto('{"chiede": []}'), []);
  for (const rotta of ['', 'promemoria', '{"chiede": "promemoria"}', '{rotto}', null]) assert.equal(D.leggiTesto(rotta), null, String(rotta));
});

test('il banco misura le domande sul turno: sì persi e inutili sui ricordi, e sì sbagliati sulle famiglie, per nome', async () => {
  const noti = new Set(Object.keys(D.FAMIGLIE));
  for (const c of CASI_TURNO) for (const f of [...c.chiede, ...(c.anche || [])]) assert.ok(noti.has(f), `${c.m}: ${f}`);
  const serve = CASI_TURNO.find((c) => c.ricordi === true).m;
  const perfetto = async (_m, req) => {
    const c = CASI_TURNO.find((x) => x.m === req.state.messaggio);
    const fam = Object.fromEntries(c.chiede.map((f) => [f, 0.99]));
    if (c.m === serve) fam.computer = 0.95;
    return { answers: risposte(c.ricordi === false || c.m === serve ? 0.01 : 0.9, fam), ms: 100 };
  };
  const t = resocontoTurno(await turnoDi('finto', perfetto));
  const quanti = CASI_TURNO.filter((c) => c.ricordi === true).length;
  assert.ok(t.includes(`ricordi: sì giusti ${quanti - 1}/${quanti}, sì inutili 0/`));
  assert.ok(t.includes(`RICORDO PERSO «${serve}»`));
  assert.ok(t.includes(`SÌ SBAGLIATO «${serve}» → computer`));
  const p = resocontoTurno(await paroleDi('finto', async () => ({ testo: '{"chiede": []}', ms: 10 })));
  assert.match(p, /famiglie: sì giusti 0\/\d+, sì sbagliati 0/);
});

test('un comando secco, un numero o una durata non sono un argomento; una domanda su qualcosa di già detto sì', () => {
  for (const s of ['timer 10 minuti', 'sveglia alle 7', 'metti un timer di un quarto d\'ora', 'timer cinque minuti', 'volume al 30', 'alza il volume',
    'zoom 120%', 'set a timer for 10 minutes', 'svegliami domani mattina', '10 minuti']) assert.equal(FC.domandaConArgomento(s), false, s);
  for (const s of ['cosa mi avevi detto della bottarga?', 'cosa mi avevi detto del timer?', 'metti il volume come l\'altra volta', 'timer per la pasta alla bottarga',
    'il tema chiaro', 'quanto cuoce la pasta?', 'il 730']) assert.equal(FC.domandaConArgomento(s), true, s);
});

test('la strada per parole non aggancia uno scambio per i numeri e i minuti', () => {
  const scambio = (chat, g, domanda, risposta) => [
    { chat, role: 'user', text: domanda, ts: new Date(Date.UTC(2026, 10, g)).toISOString() },
    { chat, role: 'filo', text: risposta, ts: new Date(Date.UTC(2026, 10, g, 0, 0, 5)).toISOString() },
  ];
  const tratti = FC.tratti([
    ...scambio('bottarga', 1, 'cos\'è la bottarga e come si usa?', 'Uova di pesce salate: la pasta cuoce 10 minuti, poi si grattugia sopra.'),
    ...['il gatto Briciola', 'la bolletta', 'il treno per Torino', 'la palestra', 'il corso di chitarra'].flatMap((s, i) => scambio(`c${i}`, i + 2, `parliamo di ${s}`, 'Certo.')),
  ]);
  assert.equal(tratti.length, 6);
  for (const q of ['timer 10 minuti', '10 minuti', 'aspetta dieci minuti']) assert.deepEqual(FC.ricordiPerParole(q, tratti), [], q);
  assert.deepEqual(FC.ricordiPerParole('la bottarga si grattugia sulla pasta?', tratti).map((r) => r.tratto.chat), ['bottarga']);
});

test('chi chiede le famiglie a un modello usa queste domande, non le sue', () => {
  const src = readFileSync(new URL('../../src/main/services/famiglieChieste.js', import.meta.url), 'utf8');
  assert.match(src, /D\.prompt\(testo\)/);
  assert.match(readFileSync(new URL('../../src/main/services/corsiaVeloce.js', import.meta.url), 'utf8'), /D\.richiesta\(messaggio\)/);
});
