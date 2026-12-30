// scripts/domanda.mjs, #1790: il compito «Gestisci la domanda» parla col canale con `smista`, il registro si consulta
// prima di chiedere, `elenco` dice quante sono in smistamento e quante automatiche, `chiedi` dice il campo rifiutato.
// I/O finto: nessuna rete.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  leggiArgomenti, esegui, conteggiDi, formattaConteggi, formattaElenco, formattaFascicoloSmistamento, formattaDomanda, MAX_PAROLE_REGISTRO,
  esitoRisposta,
} from '../../scripts/domanda.mjs';

const OPZ = (testo, tipo) => ({ testo, pro: 'Un pro.', contro: 'Un contro.', azione: { tipo, feedbackId: 'f1' } });
const RISCRITTA = {
  titolo: 'Bordo caldo o freddo?', priorita: 'importante', contesto: 'Il riquadro nuovo ha il bordo grigio.',
  problema: 'Se sbagliamo, il riquadro stona col resto.', opzioni: [OPZ('Caldo', 'riprendi'), OPZ('Tenere com\'è', 'archivia')],
  consiglio: { opzione: 0, perche: 'Filo usa colori caldi.' }, notePerAgenti: 'Il token sta in themeTokens.',
};

function finto(risposte = {}) {
  const chiamate = [];
  const canale = [];
  const out = [];
  const err = [];
  const sporcate = [];
  const io = {
    chiama: async (data) => { chiamate.push(data); return risposte[data.op] || { ok: true }; },
    consegna: async (t, domanda) => { canale.push({ intento: 'domanda', t, domanda }); return risposte.consegna || { outcome: 'ok', num: 'D-7', reply: { stato: 'in_smistamento' } }; },
    smistamento: async (t, data) => { canale.push({ intento: 'smistamento', t, data }); return risposte.smistamento || { outcome: 'ok', reply: {} }; },
    registroCanale: async (t, data) => { canale.push({ intento: 'registro', t, data }); return risposte.registro || { outcome: 'ok', reply: { voci: [] } }; },
    biglietto: async () => (risposte.biglietto === undefined ? 'biglietto-del-compito' : risposte.biglietto),
    credenziale: async () => risposte.credenziale || { tipo: 'admin' },
    bigliettoLocale: async () => '',
    sporca: async (cosa, motivi) => { sporcate.push({ cosa, motivi }); return 'Biglietto della sessione sporcato.'; },
    leggiFile: (p) => { if (!(p in (risposte.file || {}))) throw Object.assign(new Error('no'), { code: 'ENOENT' }); return risposte.file[p]; },
    stdin: async () => risposte.stdin || '',
    scrivi: (s) => out.push(String(s)),
    errore: (s) => err.push(String(s)),
  };
  return { io, chiamate, canale, out, err, sporcate };
}

test('smista: operazioni e campi controllati prima del canale', () => {
  assert.deepEqual(leggiArgomenti(['smista', 'mostra']), { cmd: 'smista', op: 'mostra' });
  assert.deepEqual(leggiArgomenti(['smista', 'pubblica', '-']), { cmd: 'smista', op: 'pubblica', file: '-' });
  assert.deepEqual(
    leggiArgomenti(['smista', 'guasto', '--chiave', 'git-server: 403', '--titolo', 'Il clone del server è respinto', '--testo', '-', '--resoconto=Riprende da solo.']),
    { cmd: 'smista', op: 'guasto', chiave: 'git-server: 403', titolo: 'Il clone del server è respinto', testo: '-', resoconto: 'Riprende da solo.' },
  );
  assert.deepEqual(leggiArgomenti(['smista', 'automatica', '--scelta', '2', '--principio', 'D-41', '--testo', 'x']), { cmd: 'smista', op: 'automatica', scelta: 1, principio: 'D-41', testo: 'x' });
  assert.deepEqual(leggiArgomenti(['smista', 'ricevuti', '--richiesta', 'fiducia', '--testo', 'x']), { cmd: 'smista', op: 'ricevuti', richiesta: 'fiducia', testo: 'x' });
  assert.match(leggiArgomenti(['smista']).errore, /un'operazione fra mostra, guasto, doppione, ricevuti, automatica, consiglio, manutentore, pubblica/);
  assert.match(leggiArgomenti(['smista', 'guasto', '--chiave', 'x']).errore, /--titolo, --testo, --resoconto/);
  assert.match(leggiArgomenti(['smista', 'guasto', '--chiave', '  ', '--titolo', 't', '--testo', 't', '--resoconto', 'r']).errore, /--chiave/, 'un campo di soli spazi manca');
  assert.match(leggiArgomenti(['smista', 'ricevuti', '--richiesta', 'soldi', '--testo', 'x']).errore, /fiducia o permesso/);
  assert.match(leggiArgomenti(['smista', 'automatica', '--scelta', '0', '--principio', 'D-4', '--testo', 'x']).errore, /numero dell'opzione/);
  assert.match(leggiArgomenti(['smista', 'automatica', '--scelta', '1', '--principio', '41', '--testo', 'x']).errore, /forma D-12/);
  assert.match(leggiArgomenti(['smista', 'guasto', '--chiave', '-', '--titolo', 't', '--testo', 't', '--resoconto', 'r']).errore, /da stdin arriva solo --testo/);
  assert.match(leggiArgomenti(['smista', 'mostra', '--testo', 'x']).errore, /non vuole altro/);
  assert.match(leggiArgomenti(['smista', 'guasto', '--chiave', 'k'.repeat(301), '--titolo', 't', '--testo', 't', '--resoconto', 'r']).errore, /301 caratteri, il massimo è 300/);
  assert.match(leggiArgomenti(['smista', 'pubblica']).errore, /file JSON della domanda riscritta/);
  assert.deepEqual(leggiArgomenti(['smista', 'doppione', '--di', ' D-244 ', '--testo', '-']), { cmd: 'smista', op: 'doppione', di: 'D-244', testo: '-' });
  assert.match(leggiArgomenti(['smista', 'doppione', '--di', '244', '--testo', 'x']).errore, /--di vuole la domanda ancora viva.*forma D-12/);
  assert.match(leggiArgomenti(['smista', 'doppione', '--testo', 'x']).errore, /smista doppione vuole --di/);
  assert.match(leggiArgomenti(['smista', 'doppione', '--di', 'D-2']).errore, /smista doppione vuole --testo/);
});

// #3412: fuori dall'elenco chiuso risponde il consiglio, con una riga per l'owner.
test('smista consiglio: una riga sola, la scelta solo se serve, e la risposta dice dove la trova l\'owner', async () => {
  assert.deepEqual(leggiArgomenti(['smista', 'consiglio', '--testo', 'Il bordo caldo, come il resto.']), { cmd: 'smista', op: 'consiglio', testo: 'Il bordo caldo, come il resto.' });
  assert.deepEqual(leggiArgomenti(['smista', 'consiglio', '--scelta', '2', '--testo', 'x']), { cmd: 'smista', op: 'consiglio', scelta: 1, testo: 'x' });
  assert.match(leggiArgomenti(['smista', 'consiglio']).errore, /smista consiglio vuole --testo/);
  assert.match(leggiArgomenti(['smista', 'consiglio', '--scelta', '0', '--testo', 'x']).errore, /numero dell'opzione/);
  assert.match(leggiArgomenti(['smista', 'consiglio', '--principio', 'D-4', '--testo', 'x']).errore, /non vale con smista consiglio/);
  assert.equal(leggiArgomenti(['smista', 'consiglio', '--testo', 'x'.repeat(140)]).errore, undefined);
  assert.match(leggiArgomenti(['smista', 'consiglio', '--testo', 'x'.repeat(141)]).errore, /141 caratteri, il massimo è 140/);
  assert.match(leggiArgomenti(['smista', 'consiglio', '--testo', 'una\ndue']).errore, /una riga sola/);
  for (const stdin of ['una\ndue', 'x'.repeat(141), ' \n']) {
    const f = finto({ stdin });
    assert.equal(await esegui(['smista', 'consiglio', '--testo', '-'], f.io), 1);
    assert.equal(f.canale.length, 0, 'non parte');
  }
  const ok = finto({ stdin: 'Il bordo caldo, come il resto.\n', smistamento: { outcome: 'ok', reply: { scelta: 1, etichetta: 'Riprendi #813' } } });
  assert.equal(await esegui(['smista', 'consiglio', '--testo', '-'], ok.io), 0);
  assert.equal(ok.canale[0].data.op, 'consiglio');
  assert.equal('scelta' in ok.canale[0].data, false, 'senza --scelta vale il consiglio');
  assert.match(ok.out.join('\n'), /opzione 2, applicata: Riprendi #813\. È fuori dall'elenco chiuso: l'owner la vede fra le risposte automatiche/);
  assert.match(formattaDomanda({ id: 'D-1', stato: 'chiusa', esito: { ok: true, automatica: true, fuoriElenco: true } }, {}, { quando: () => 'ora' }), /risposta automatica fuori dall'elenco chiuso/);
});

test('smista: il testo che finisce nel turno della domanda ha il tetto del server, quello del guasto no (#2783.2)', async () => {
  const D = globalThis.SN_DOMANDE;
  const nelTurno = D.TETTI.paroleNelTurno;
  assert.ok(nelTurno < D.TETTI.testoTurno, 'alla cornice del server resta posto nel turno');
  const argomenti = {
    ricevuti: ['--richiesta', 'permesso'], doppione: ['--di', 'D-2'], automatica: ['--scelta', '1', '--principio', 'D-4'], manutentore: [],
  };
  for (const [op, resto] of Object.entries(argomenti)) {
    assert.equal(leggiArgomenti(['smista', op, ...resto, '--testo', 'x'.repeat(nelTurno)]).errore, undefined, `${op}: il tetto vale`);
    assert.match(leggiArgomenti(['smista', op, ...resto, '--testo', 'x'.repeat(nelTurno + 1)]).errore, new RegExp(`il massimo è ${nelTurno}`), op);
    const f = finto({ stdin: 'x'.repeat(nelTurno + 1) });
    assert.equal(await esegui(['smista', op, ...resto, '--testo', '-'], f.io), 1, `${op} da stdin`);
    assert.equal(f.canale.length, 0, `${op}: non parte`);
    assert.match(f.err.join('\n'), new RegExp(`il massimo è ${nelTurno}\\.`));
  }
  const guasto = ['smista', 'guasto', '--chiave', 'k', '--titolo', 't', '--resoconto', 'r', '--testo'];
  assert.equal(leggiArgomenti([...guasto, 'x'.repeat(D.TETTI_SMISTAMENTO.testo)]).errore, undefined, 'il testo del guasto apre un feedback, non un turno');
  assert.match(leggiArgomenti([...guasto, 'x'.repeat(D.TETTI_SMISTAMENTO.testo + 1)]).errore, /il massimo è 20000/);
});

test('smista pubblica: la riscrittura passa la forma comune e quella corta per l\'owner, o non parte', async () => {
  const ok = finto({ file: { 'r.json': JSON.stringify(RISCRITTA) }, smistamento: { outcome: 'ok', reply: { id: 'D-12' } } });
  assert.equal(await esegui(['smista', 'pubblica', 'r.json'], ok.io), 0);
  assert.equal(ok.canale[0].intento, 'smistamento');
  assert.equal(ok.canale[0].data.op, 'pubblica');
  assert.equal(ok.canale[0].data.domanda.titolo, RISCRITTA.titolo);
  assert.match(ok.out.join('\n'), /D-12 è aperta all'owner, riscritta/);

  const cinque = { ...RISCRITTA, opzioni: [...RISCRITTA.opzioni, ...RISCRITTA.opzioni, RISCRITTA.opzioni[0]] };
  const lunga = { ...RISCRITTA, contesto: 'Una riga.\n'.repeat(6) };
  const sola = { ...RISCRITTA, opzioni: [RISCRITTA.opzioni[0]] };
  for (const [nome, d, campo] of [['cinque opzioni', cinque, 'opzioni'], ['contesto lungo', lunga, 'contesto'], ['un\'opzione', sola, 'opzioni']]) {
    const f = finto({ stdin: JSON.stringify(d) });
    assert.equal(await esegui(['smista', 'pubblica', '-'], f.io), 1, nome);
    assert.equal(f.canale.length, 0, `${nome}: non parte`);
    assert.match(f.err.join('\n'), new RegExp(`campo «${campo.replace(/[[\]]/g, '\\$&')}»`), nome);
  }
});

test('smista pubblica: «provvisoria» (l\'opzione già fatta su una che non ferma) arriva al server, fuori dalla domanda', async () => {
  const ok = finto({ file: { 'r.json': JSON.stringify({ ...RISCRITTA, provvisoria: 1 }) }, smistamento: { outcome: 'ok', reply: { id: 'D-12' } } });
  assert.equal(await esegui(['smista', 'pubblica', 'r.json'], ok.io), 0);
  assert.equal(ok.canale[0].data.provvisoria, 1);
  assert.equal(ok.canale[0].data.domanda.provvisoria, undefined);
  const senza = finto({ file: { 'r.json': JSON.stringify(RISCRITTA) }, smistamento: { outcome: 'ok', reply: { id: 'D-12' } } });
  assert.equal(await esegui(['smista', 'pubblica', 'r.json'], senza.io), 0);
  assert.equal('provvisoria' in senza.canale[0].data, false);
  const fuori = finto({ stdin: JSON.stringify({ ...RISCRITTA, provvisoria: 9 }) });
  assert.equal(await esegui(['smista', 'pubblica', '-'], fuori.io), 1);
  assert.equal(fuori.canale.length, 0);
  assert.match(fuori.err.join('\n'), /«provvisoria» è l'indice/);
});

test('smista pubblica: «stesseScelte» arriva al server fuori dalla domanda, e la risposta dice se chi lavora riceve il testo di chi chiedeva (#2783)', async () => {
  const ok = finto({ file: { 'r.json': JSON.stringify({ ...RISCRITTA, stesseScelte: true }) }, smistamento: { outcome: 'ok', reply: { id: 'D-12', allineata: true } } });
  assert.equal(await esegui(['smista', 'pubblica', 'r.json'], ok.io), 0);
  assert.equal(ok.canale[0].data.stesseScelte, true);
  assert.equal(ok.canale[0].data.domanda.stesseScelte, undefined, 'la domanda passa la validazione comune senza il segno');
  assert.match(ok.out.join('\n'), /allineata\): chi lavora riceve il suo testo/);
  const no = finto({ file: { 'r.json': JSON.stringify(RISCRITTA) }, smistamento: { outcome: 'ok', reply: { id: 'D-12', allineata: false } } });
  assert.equal(await esegui(['smista', 'pubblica', 'r.json'], no.io), 0);
  assert.equal('stesseScelte' in no.canale[0].data, false);
  assert.match(no.out.join('\n'), /chi lavora riceve la tua riscrittura, con la fiducia del tuo biglietto/);
  const strano = finto({ stdin: JSON.stringify({ ...RISCRITTA, stesseScelte: 'sì' }) });
  assert.equal(await esegui(['smista', 'pubblica', '-'], strano.io), 1);
  assert.equal(strano.canale.length, 0);
  assert.match(strano.err.join('\n'), /«stesseScelte» è true o false/);
});

// #3478: con un principio sul tema, o su un rilievo, la domanda va al manutentore; all'owner solo dichiarando cosa tocca.
test('smista manutentore, e «--tocca» su smista pubblica: controllati prima del canale, mandati al server', async () => {
  assert.deepEqual(leggiArgomenti(['smista', 'manutentore', '--testo', 'x']), { cmd: 'smista', op: 'manutentore', testo: 'x' });
  assert.match(leggiArgomenti(['smista', 'manutentore']).errore, /smista manutentore vuole --testo/);
  assert.match(leggiArgomenti(['smista', 'manutentore', '--testo', 'x', '--principio', 'crediti']).errore, /--principio vuole la domanda chiusa.*D-12/);
  const nominato = finto({ smistamento: { outcome: 'ok', reply: { fermo: '' } } });
  assert.equal(await esegui(['smista', 'manutentore', '--testo', 'x', '--principio', ' D-339 '], nominato.io), 0);
  assert.deepEqual(nominato.canale[0].data, { op: 'manutentore', principio: 'D-339', testo: 'x' });
  for (const forma of [['r.json', '--tocca', 'dati, gusto'], ['--tocca=dati,gusto,dati', 'r.json']]) {
    assert.deepEqual(leggiArgomenti(['smista', 'pubblica', ...forma]), { cmd: 'smista', op: 'pubblica', tocca: ['dati', 'gusto'], file: 'r.json' });
  }
  for (const storta of [['r.json', '--tocca'], ['r.json', '--tocca', 'dati,noia'], ['r.json', '--tocca=toString']]) {
    assert.match(leggiArgomenti(['smista', 'pubblica', ...storta]).errore, /--tocca vuole una o più voci.*dati \(dati degli utenti\)/);
  }
  assert.match(leggiArgomenti(['smista', 'pubblica', '--tocca', 'dati']).errore, /file JSON/);

  const m = finto({ smistamento: { outcome: 'ok', reply: { fermo: '#1398' } } });
  assert.equal(await esegui(['smista', 'manutentore', '--testo', 'D-41 è vicino.'], m.io), 0);
  assert.deepEqual(m.canale[0].data, { op: 'manutentore', testo: 'D-41 è vicino.' });
  assert.match(m.out.join('\n'), /passata al manutentore, #1398 è in coda ma fermo, e riparte con la sua nota.*all'owner non arriva/);
  const senzaFermo = finto({ smistamento: { outcome: 'ok', reply: { fermo: '' } } });
  assert.equal(await esegui(['smista', 'manutentore', '--testo', 'x'], senzaFermo.io), 0);
  assert.match(senzaFermo.out.join('\n'), /va avanti con l'opzione consigliata/);

  const p = finto({ file: { 'r.json': JSON.stringify(RISCRITTA) }, smistamento: { outcome: 'ok', reply: { id: 'D-12' } } });
  assert.equal(await esegui(['smista', 'pubblica', 'r.json', '--tocca', 'dati'], p.io), 0);
  assert.deepEqual(p.canale[0].data.tocca, ['dati']);
  const senza = finto({ file: { 'r.json': JSON.stringify(RISCRITTA) }, smistamento: { outcome: 'ok', reply: { id: 'D-12' } } });
  assert.equal(await esegui(['smista', 'pubblica', 'r.json'], senza.io), 0);
  assert.equal('tocca' in senza.canale[0].data, false);
});

test('smista mostra: a chi spetta la domanda, prima di riscriverla; un server di prima non lo dice (#3478)', () => {
  const con = (primaIlManutentore) => formattaFascicoloSmistamento({ domanda: { id: 'D-1' }, primaIlManutentore });
  assert.match(con({ perche: 'principio', principi: ['D-41', 'D-9'], vietata: '' }), /A chi spetta: sul tema c'è già un principio \(D-41, D-9\): non va all'owner, a meno che tocchi una scelta sua \(--tocca\)/);
  assert.match(con({ perche: 'rilievo', principi: [], vietata: '' }), /è un rilievo della verifica: non va all'owner/);
  assert.match(con({ perche: 'principio', principi: ['D-41'], vietata: 'non_fidata' }), /il manutentore non può riceverla: il testo o il lavoro non sono fidati/);
  assert.match(con({ perche: '', principi: [], vietata: '' }), /nessun principio trovato sul tema e non è un rilievo, può andare all'owner\. Se un principio la riguarda.*\(--principio D-k\)\.$/);
  assert.match(con({ perche: '', principi: [], vietata: 'spento' }), /può andare all'owner\. Il manutentore non può riceverla: il manutentore è spento\.$/);
  assert.doesNotMatch(con(undefined), /A chi spetta/);
});

test('smista guasto, ricevuti, automatica: il testo da stdin, le uscite del canale', async () => {
  const g = finto({ stdin: 'Il clone viene respinto con 403.\n', smistamento: { outcome: 'ok', reply: { difetto: '#1801', riusato: true, fermo: '#1790' } } });
  assert.equal(await esegui(['smista', 'guasto', '--chiave', 'git-server: 403', '--titolo', 'Clone respinto', '--testo', '-', '--resoconto', 'Aspetta #1801.'], g.io), 0);
  assert.deepEqual(g.canale[0].data, { op: 'guasto', chiave: 'git-server: 403', titolo: 'Clone respinto', resoconto: 'Aspetta #1801.', testo: 'Il clone viene respinto con 403.\n' });
  assert.match(g.out.join('\n'), /#1801 \(riusato\); #1790 lo aspetta e riparte da solo/);
  assert.match(g.out.join('\n'), /all'owner non arriva/);

  const vuoto = finto({ stdin: '  \n' });
  assert.equal(await esegui(['smista', 'ricevuti', '--richiesta', 'permesso', '--testo', '-'], vuoto.io), 1);
  assert.equal(vuoto.canale.length, 0);

  const auto = finto({ smistamento: { outcome: 'ok', reply: { principio: 'D-41', etichetta: 'Archivia #1640' } } });
  assert.equal(await esegui(['smista', 'automatica', '--scelta', '2', '--principio', 'D-41', '--testo', 'Il principio di D-41 lo copre.'], auto.io), 0);
  assert.deepEqual(auto.canale[0].data, { op: 'automatica', scelta: 1, principio: 'D-41', testo: 'Il principio di D-41 lo copre.' });
  assert.match(auto.out.join('\n'), /col principio di D-41, applicata: Archivia #1640/);

  const no = finto({ smistamento: { outcome: 'refused', reason: 'principio_contestato', detail: 'l\'owner l\'ha riaperto' } });
  assert.equal(await esegui(['smista', 'automatica', '--scelta', '1', '--principio', 'D-41', '--testo', 'x'], no.io), 1);
  assert.match(no.err.join('\n'), /RIFIUTATO dal server: principio_contestato: l'owner l'ha riaperto/);
  const giu = finto({ smistamento: { outcome: 'down', reason: 'timeout' } });
  assert.equal(await esegui(['smista', 'mostra'], giu.io), 3);

  // #1928: il doppione arriva al server con la domanda viva e il perché, e chi lo chiude legge dove risponde l'owner.
  const dop = finto({ stdin: 'Stessa scelta: Haiku o Kimi K3.', smistamento: { outcome: 'ok', reply: { di: 'D-244', fermo: '#1398' } } });
  assert.equal(await esegui(['smista', 'doppione', '--di', 'D-244', '--testo', '-'], dop.io), 0);
  assert.deepEqual(dop.canale[0].data, { op: 'doppione', di: 'D-244', testo: 'Stessa scelta: Haiku o Kimi K3.' });
  assert.match(dop.out.join('\n'), /chiusa come doppione di D-244: l'owner risponde lì.*#1398 ora aspetta la risposta a D-244\. Hai finito/);
  const nonViva = finto({ smistamento: { outcome: 'refused', reason: 'doppione_non_vivo', detail: 'D-244 è chiusa' } });
  assert.equal(await esegui(['smista', 'doppione', '--di', 'D-244', '--testo', 'x'], nonViva.io), 1);
  assert.match(nonViva.err.join('\n'), /RIFIUTATO dal server: doppione_non_vivo: D-244 è chiusa/);

  const senza = finto({ biglietto: '' });
  assert.equal(await esegui(['smista', 'mostra'], senza.io), 1);
  assert.match(senza.err.join('\n'), /col biglietto del compito che gestisce una domanda appena nata/);
});

// #3737: due smistamenti della stessa causa, con parole diverse, aprivano due feedback.
test('smista guasto: i feedback recenti si guardano prima di aprirne uno, e si rilancia con --di o --visti', async () => {
  const guasto = ['smista', 'guasto', '--chiave', 'k', '--titolo', 't', '--resoconto', 'r', '--testo', 'x'];
  const recenti = [
    { num: '#3699', titolo: 'Oltre 50 in attesa\u001b[2J', testo: 'La lettura\nsi ferma a 50.', tagliato: true },
    { num: '#3700.2', riservato: true },
    { num: '#3701', nonFidato: true },
  ];
  const f = finto({ smistamento: { outcome: 'ok', reply: { outcome: 'da_confrontare', recenti } } });
  assert.equal(await esegui(guasto, f.io), 0);
  const testo = f.out.join('\n');
  assert.match(testo, /^NON ANCORA SMISTATO/);
  assert.match(testo, /#3699 Oltre 50 in attesa.*\n {2}La lettura\n {2}si ferma a 50\. \[…tagliato\]/);
  assert.match(testo, /#3700\.2 riservato/);
  assert.match(testo, /smista guasto --di <numero> --resoconto/);
  assert.match(testo, /#3701 non fidato/);
  assert.match(testo, /--visti 3699,3700\.2,3701$/);
  assert.doesNotMatch(testo, /Hai finito/, 'il compito resta aperto');
  assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(testo));

  const di = finto({ smistamento: { outcome: 'ok', reply: { difetto: '#3699', riusato: true, fermo: '#1790' } } });
  assert.equal(await esegui(['smista', 'guasto', '--di', '#3699', '--resoconto', 'Stessa causa.'], di.io), 0);
  assert.deepEqual(di.canale[0].data, { op: 'guasto', di: '3699', resoconto: 'Stessa causa.' });
  assert.match(di.out.join('\n'), /#3699 \(riusato\); #1790 lo aspetta/);

  const visti = finto({ smistamento: { outcome: 'ok', reply: { difetto: '#3701', fermo: '#1790' } } });
  assert.equal(await esegui([...guasto, '--visti', '#3699, 3700.2'], visti.io), 0);
  assert.deepEqual(visti.canale[0].data.visti, ['3699', '3700.2']);

  assert.match(leggiArgomenti(['smista', 'guasto', '--di', '3699']).errore, /smista guasto vuole --resoconto/);
  assert.match(leggiArgomenti(['smista', 'guasto', '--di', 'D-12', '--resoconto', 'r']).errore, /numero di uno dei feedback recenti/);
  assert.match(leggiArgomenti([...guasto, '--visti', 'tutti']).errore, /separati da virgole/);
  assert.match(leggiArgomenti([...guasto, '--di', '1', '--visti', '1']).errore, /non vanno insieme/);
});

test('smista mostra: domanda, feedback d\'origine e registro, coi caratteri di controllo resi visibili', async () => {
  const fascicolo = {
    domanda: { id: 'D-9', stato: 'in_smistamento', titolo: 'Guasto\u001b[2J', priorita: 'bloccante', opzioni: [], notePerAgenti: 'git: 403' },
    feedback: { num: '#1790', stato: 'design', motivo: 'guasto', nome: 'Domande', testo: 'Testo\u0007', conversazione: [{ ora: 1, chi: 'routine:new-work', testo: 'fermo' }] },
    registro: { voci: [{ id: 'D-41', titolo: 'Lavori server', principio: 'Un lavoro fidato va alla corsia server.', contestato: true }] },
  };
  const f = finto({ smistamento: { outcome: 'ok', reply: fascicolo } });
  assert.equal(await esegui(['smista', 'mostra'], f.io), 0);
  const testo = f.out.join('\n');
  assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(testo));
  assert.match(testo, /la sta smistando un agente/);
  assert.match(testo, /Feedback d'origine: #1790 · design \(guasto\)/);
  assert.match(testo, /D-41 Lavori server {2}\[contestato: non riusarlo\]/);
  assert.match(formattaFascicoloSmistamento({ affidata: false, motivo: 'superata' }), /non è più affidata a te \(superata\)/);
  assert.match(formattaFascicoloSmistamento({ domanda: { id: 'D-1' } }), /nessuno \(la domanda non viene da un lavoro\)/);
  assert.doesNotMatch(formattaFascicoloSmistamento({ domanda: { id: 'D-1' } }), /domande vive/, 'senza feedback non ci sono domande sullo stesso feedback');
});

// #1928: D-245 era la stessa scelta di D-244, provvisoria e ancora aperta, e lo smistamento non la vedeva.
test('smista mostra: le altre domande vive sullo stesso feedback, provvisorie comprese; senza il campo lo dice', async () => {
  const base = {
    domanda: { id: 'D-245', stato: 'in_smistamento', titolo: 'Chat: Haiku o Kimi K3?', opzioni: [] },
    feedback: { num: '#1398', stato: 'revision_capability' },
    registro: { voci: [] },
  };
  const viva = {
    id: 'D-244', stato: 'aperta', titolo: 'Chat: tenere Haiku o passare a Kimi K3?', blocca: false, provvisoria: 0,
    contesto: 'Misurate cento chat: Kimi costa un terzo.', proposta: 'Un modello solo per chat e riassunti.',
    problema: 'Se scegliamo male\u001b[2J la chat costa il doppio.', notePerAgenti: 'SEGRETO-DELLE-NOTE',
    opzioni: [{ testo: 'Tenere Haiku' }, { testo: 'Passare a Kimi K3' }], consiglio: { opzione: 1, perche: 'x' },
  };
  const rotta = { id: 'D-243', stato: 'aperta', fiducia: 'fidato', illeggibile: true };
  const f = finto({ smistamento: { outcome: 'ok', reply: { ...base, vive: [viva, rotta], viveAltre: 2 } } });
  assert.equal(await esegui(['smista', 'mostra'], f.io), 0);
  const testo = f.out.join('\n');
  assert.match(testo, /Contesto: Misurate cento chat: Kimi costa un terzo\./, 'chi smista legge il contesto della viva');
  assert.match(testo, /Proposta per tutti i casi: Un modello solo per chat e riassunti\.\n\s+Contesto:/, 'la viva copre anche i casi che ha assorbito (#2542.1)');
  assert.match(testo, /D-243 \[aperta · illeggibile: il server non l'ha potuta aprire/, 'una illeggibile lo dice');
  assert.ok(!testo.includes('D-243 (senza titolo)'));
  assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(testo));
  assert.match(testo, /Altre domande vive sullo stesso feedback \(4, qui le 2 più recenti\)/);
  assert.match(testo, /D-244 Chat: tenere Haiku o passare a Kimi K3\? {2}\[aperta · non ferma il lavoro · provvisoria: opzione 1\]/);
  assert.match(testo, /1\. Tenere Haiku\n {4}2\. Passare a Kimi K3 {2}\[consigliata\]/);
  assert.ok(!testo.includes('SEGRETO-DELLE-NOTE'), 'le note per gli agenti di un\'altra domanda non si stampano');
  assert.ok(testo.indexOf('Feedback d\'origine') < testo.indexOf('Altre domande vive') && testo.indexOf('Altre domande vive') < testo.indexOf('Registro'));

  assert.match(formattaFascicoloSmistamento({ ...base, vive: [] }), /Altre domande vive sullo stesso feedback \(0\)\n {2}nessuna/);
  assert.match(formattaFascicoloSmistamento(base), /il server non le ha mandate, non sai se ce ne sono/);
});

// #1928.2: fuori dall'ambiente dei riservati il server manda di una viva riservata solo i dati strutturati.
test('smista mostra: una viva riservata senza testo dice perché, non «senza titolo»', () => {
  const coperta = { id: 'D-250', stato: 'aperta', titolo: null, contesto: null, problema: null, opzioni: null, consiglio: null, blocca: true, provvisoria: null, riservata: true };
  const testo = formattaFascicoloSmistamento({ domanda: { id: 'D-251', opzioni: [] }, feedback: { num: '#1398' }, registro: { voci: [] }, vive: [coperta], viveAltre: 0 });
  assert.match(testo, /D-250 \[aperta · ferma il lavoro · riservata: il testo arriva solo a chi gira nei riservati, non sai che scelta chiede\]/);
  assert.ok(!testo.includes('D-250 (senza titolo)'));
  assert.ok(!testo.includes('non ferma il lavoro'));
});

test('smista mostra: una viva di una sorella da decidere dice su quale figlio sta e cosa fa il doppione (#2814.2)', () => {
  const sorella = { id: 'D-300', stato: 'aperta', titolo: 'Riepilogo sopra o sotto?', blocca: true, provvisoria: null, opzioni: [], sorella: '#2814.2' };
  const testo = formattaFascicoloSmistamento({ domanda: { id: 'D-301', opzioni: [] }, feedback: { num: '#2814.3' }, registro: { voci: [] }, vive: [sorella], viveAltre: 0 });
  assert.match(testo, /D-300 Riepilogo sopra o sotto\? {2}\[aperta · ferma il lavoro · sulla sorella #2814\.2: un doppione archivia il figlio di questa\]/);
});

// #1928.5: fuori dai riservati il feedback d'origine riservato arriva senza testo, e chi smista deve saperlo.
test('smista mostra: il feedback d\'origine riservato dice che il testo non è arrivato', () => {
  const fascicolo = { domanda: { id: 'D-9', opzioni: [] }, feedback: { num: '#1928', stato: 'todo', riservato: true, nome: '', testo: '', note: '' }, registro: { voci: [] } };
  const testo = formattaFascicoloSmistamento(fascicolo);
  assert.match(testo, /Feedback d'origine: #1928 · todo\n {2}Riservato: testo e note arrivano solo a chi gira nei riservati/);
  assert.doesNotMatch(formattaFascicoloSmistamento({ ...fascicolo, feedback: { num: '#1928', stato: 'todo', testo: 'Testo.' } }), /Riservato/);
});

test('registro: col biglietto passa dal canale, da una sessione da ownerDomande e chi stampa un principio non fidato si sporca', async () => {
  assert.deepEqual(leggiArgomenti(['registro', 'crediti', 'dichiarati']), { cmd: 'registro', parole: 'crediti dichiarati', testiNonFidati: false });
  assert.deepEqual(leggiArgomenti(['registro', 'crediti', '--titoli-non-fidati']), { cmd: 'registro', parole: 'crediti', testiNonFidati: true });
  assert.match(leggiArgomenti(['registro']).errore, /le parole da cercare/);
  assert.match(leggiArgomenti(['registro', 'x'.repeat(MAX_PAROLE_REGISTRO + 1)]).errore, new RegExp(`${MAX_PAROLE_REGISTRO + 1} caratteri, il massimo è ${MAX_PAROLE_REGISTRO}`));

  const routine = finto({ registro: { outcome: 'ok', reply: { voci: [], assente: 'il registro è riservato: il tuo biglietto non lo legge' } } });
  assert.equal(await esegui(['registro', 'crediti'], routine.io), 0);
  assert.deepEqual(routine.canale[0], { intento: 'registro', t: 'biglietto-del-compito', data: { parole: 'crediti' } });
  assert.match(routine.out.join('\n'), /il registro è riservato/);

  const sessione = finto({ biglietto: '', registro: { ok: true, voci: [
    { id: 'D-3', titolo: 'Crediti', principio: 'Zero fiducia nei crediti dichiarati dal client.', fiducia: 'fidato' },
    { id: 'D-8', titolo: 'Altro', principio: 'x', fiducia: 'non_fidato' },
  ] } });
  // I testi non fidati li chiede l'opzione (#2983); senza, vedi domandaElencoPulito.test.mjs.
  assert.equal(await esegui(['registro', 'crediti', '--titoli-non-fidati'], sessione.io), 0);
  assert.deepEqual(sessione.chiamate[0], { op: 'registro', parole: 'crediti' });
  assert.equal(sessione.sporcate.length, 1);
  assert.match(sessione.out.join('\n'), /Principi per «crediti» \(2\)/);
  assert.match(sessione.out.join('\n'), /Zero fiducia nei crediti dichiarati dal client\./);

  const niente = finto({ biglietto: '', registro: { ok: true, voci: [] } });
  await esegui(['registro', 'colori'], niente.io);
  assert.match(niente.out.join('\n'), /nessun principio copre queste parole/);
});

test('elenco: i conteggi dal server, o contati sull\'elenco; le non riscritte e le automatiche si vedono', async () => {
  assert.equal(formattaConteggi(conteggiDi([], { da_rispondere: 3, in_smistamento: 2, in_lavorazione: 1, risposte_automatiche: 4, non_riscritte: 0 })),
    '3 da rispondere · 2 in smistamento · 1 in lavorazione · 4 risposte automatiche');
  const lista = [
    { id: 'D-1', titolo: 'a', priorita: 'bloccante', stato: 'aperta', smistamento: 'fallito' },
    { id: 'D-2', titolo: 'b', priorita: 'importante', stato: 'in_smistamento' },
    { id: 'D-3', titolo: 'c', priorita: 'importante', stato: 'chiusa', esito: { automatica: true } },
  ];
  const contati = conteggiDi(lista);
  assert.deepEqual(contati, { da_rispondere: 1, in_smistamento: 1, in_lavorazione: 0, risposte_automatiche: 1, non_riscritte: 1 });
  assert.match(formattaConteggi(contati), /1 non riscritte/);
  assert.equal(conteggiDi(lista.slice(0, 2)).risposte_automatiche, null, 'senza le chiuse il numero delle automatiche non si sa');
  assert.match(formattaConteggi(conteggiDi(lista.slice(0, 2))), /\? risposte automatiche/);
  const e = formattaElenco(lista);
  assert.match(e, /D-1 {2}a {2}\[aperta · non fidata · non riscritta\]/);
  assert.match(e, /D-3 {2}c {2}\[chiusa · non fidata · automatica\]/);

  const f = finto({ biglietto: '', elenco: { ok: true, domande: lista.slice(0, 2), conteggi: { da_rispondere: 5, in_smistamento: 2, in_lavorazione: 0, risposte_automatiche: 7, non_riscritte: 1 } } });
  assert.equal(await esegui(['elenco'], f.io), 0);
  assert.match(f.out[0], /^5 da rispondere · 2 in smistamento · 0 in lavorazione · 7 risposte automatiche · 1 non riscritte/);
});

test('chiedi: la domanda storta si ferma col campo; quella buona dice che prima la smista un agente', async () => {
  const sola = finto({ file: { 'd.json': JSON.stringify({ ...RISCRITTA, opzioni: [RISCRITTA.opzioni[0]] }) } });
  assert.equal(await esegui(['chiedi', 'd.json'], sola.io), 1);
  assert.equal(sola.canale.length, 0);
  assert.match(sola.err.join('\n'), /opzioni_insufficienti \(campo «opzioni»\): un'opzione sola, ne servono almeno 2/);
  const titolo = finto({ file: { 'd.json': JSON.stringify({ ...RISCRITTA, titolo: 'Il bordo del riquadro nuovo deve essere caldo come il resto oppure no?' }) } });
  assert.equal(await esegui(['chiedi', 'd.json'], titolo.io), 1);
  assert.match(titolo.err.join('\n'), /titolo_troppo_lungo \(campo «titolo»\): il titolo ha 13 parole, il massimo è 10/);

  const buona = finto({ file: { 'd.json': JSON.stringify({ ...RISCRITTA, blocca: true }) } });
  assert.equal(await esegui(['chiedi', 'd.json'], buona.io), 0);
  assert.match(buona.out.join('\n'), /OK: domanda D-7 aperta: prima di arrivare all'owner la smista un agente\./);
  assert.match(formattaDomanda({ id: 'D-1', stato: 'aperta', smistamento: 'fallito' }, {}, { quando: () => 'ora' }), /non riscritta/);
});

test('il ruolo «smistamento»: testo intero, e una busta senza compito o senza domanda non parte', async () => {
  const { readRoleInstructions, checkEnvelope, buildPayload } = await import('../../scripts/dispatch.mjs');
  const t = readRoleInstructions('smistamento');
  assert.ok(!/<!--\s*includi:/i.test(t), 'nessun richiamo rimasto dentro');
  assert.match(t, /Contratto comune dei worker/);

  assert.equal(checkEnvelope({ role: 'smistamento', payload: { compito: 'C-4', domanda: { id: 'D-9' } } }), null);
  assert.match(checkEnvelope({ role: 'smistamento', payload: { domanda: { id: 'D-9' } } }), /senza il compito/);
  assert.match(checkEnvelope({ role: 'smistamento', payload: { compito: 'C-4' } }), /con la domanda vuota/);
  assert.equal(checkEnvelope({ role: 'smistamento', payload: { compito: 'C-4', affidata: false } }), null, 'non più affidata: si rilascia e basta');
  const p = buildPayload({ role: 'smistamento', num: '' }, { smistamento: { role: 'x', compito: 'C-4', domanda: { id: 'D-9' }, feedback: { num: '#1790' } } });
  assert.deepEqual(p, { compito: 'C-4', domanda: { id: 'D-9' }, feedback: { num: '#1790' }, case: 'smistamento', num: '' });
  const { normalizeRole } = await import('../../scripts/lib/routine-role.mjs');
  assert.equal(normalizeRole('smistamento'), 'smistamento', 'il marcatore locale riconosce il ruolo');
});

// #1482: «Riprendi» su un lavoro che non è fermo non lo sposta: la decisione si accoda, e chi risponde lo legge.
test('rispondi: una ripresa accodata su un lavoro non fermo lo dice, con lo stato', () => {
  const rif = { f1: { num: '#1482' } };
  const e = esitoRisposta({ ok: true, accodata: true, statoLavoro: 'revision_capability', azione: { tipo: 'riprendi', feedbackId: 'f1' } }, rif, { conScelta: true });
  assert.equal(e.riga, 'accodata: Riprendi #1482 con questa scelta (#1482 non era fermo: è revision_capability, la decisione resta accodata per il giro dopo)');
  assert.equal(e.avviso, '');
  const f = esitoRisposta({ ok: true, accodata: true, chiedeFiducia: true, statoLavoro: 'design', azione: { tipo: 'riprendi', feedbackId: 'f1' } }, rif, { conScelta: true });
  assert.match(f.riga, /#1482 è nei Ricevuti, e parte quando l'owner lo segna fidato/, 'non promette il giro dopo (#3917)');
  assert.equal(esitoRisposta({ ok: true, azione: { tipo: 'riprendi', feedbackId: 'f1' } }, rif, { conScelta: true }).riga, 'applicata: Riprendi #1482 con questa scelta');
});
