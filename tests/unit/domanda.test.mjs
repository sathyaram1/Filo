// scripts/domanda.mjs (#1149): JSON storto o fuori tetto rifiutato prima di chiamare, azioni di consenso e da fare
// una per una mai applicate da una sessione, testi d'agente stampati coi caratteri di controllo visibili,
// col biglietto delle routine `chiedi` passa dal canale, da una sessione porta il segreto del biglietto locale, e chi
// stampa una domanda non fidata si sporca prima. I/O finto: nessuna rete.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leggiArgomenti, leggiDomandaJson, soloDaFilo, messaggioErrore, formattaDomanda, formattaElenco, esegui } from '../../scripts/domanda.mjs';
import { nonFidate, motivoNonFidate } from '../../scripts/lib/domande-lette.mjs';

const DOMANDA = {
  titolo: 'Archiviare il doppione?', priorita: 'importante', contesto: 'Due feedback uguali.',
  opzioni: [
    { testo: 'Archivia', pro: 'Un lavoro in meno.', contro: 'Si perde la nota.', azione: { tipo: 'archivia', feedbackId: 'f1' } },
    { testo: 'Riprendi', pro: 'La nota resta.', contro: 'Un giro in più.', azione: { tipo: 'riprendi', feedbackId: 'f1' } },
    { testo: 'Spegni le routine', pro: 'Niente spesa.', contro: 'Si ferma tutto.', azione: { tipo: 'automazione', chiave: 'routine.enabled', valore: false } },
  ],
  consiglio: { opzione: 0, perche: 'è un doppione' },
};

function finto(risposte = {}) {
  const chiamate = [];
  const consegne = [];
  const out = [];
  const err = [];
  const sporcate = [];
  const ordine = [];
  const io = {
    chiama: async (data) => {
      chiamate.push(data);
      const r = typeof risposte[data.op] === 'function' ? risposte[data.op](data) : risposte[data.op];
      if (r instanceof Error) throw r;
      return r || { ok: true };
    },
    consegna: async (t, domanda) => { consegne.push({ t, domanda }); return risposte.consegna || { outcome: 'ok', id: 'D-7', num: 'D-7' }; },
    biglietto: async () => risposte.biglietto || '',
    credenziale: async () => risposte.credenziale || { tipo: 'admin' },
    bigliettoLocale: async () => risposte.bigliettoLocale || '',
    bigliettoLettura: async () => risposte.bigliettoLocale || '',
    sporca: async (cosa, motivi) => { sporcate.push({ cosa, motivi }); ordine.push('sporca'); return 'Biglietto della sessione sporcato.'; },
    leggiFile: (p) => { if (!(p in (risposte.file || {}))) throw Object.assign(new Error('no'), { code: 'ENOENT' }); return risposte.file[p]; },
    stdin: async () => risposte.stdin || '',
    scrivi: (s) => { out.push(String(s)); ordine.push('scrivi'); },
    errore: (s) => err.push(String(s)),
  };
  return { io, chiamate, consegne, out, err, sporcate, ordine };
}

test('argomenti: forme ammesse e rifiuti con l’uso', () => {
  assert.deepEqual(leggiArgomenti(['chiedi', 'd.json']), { cmd: 'chiedi', file: 'd.json' });
  assert.deepEqual(leggiArgomenti(['mostra', 'D-12']), { cmd: 'mostra', id: 'D-12' });
  assert.deepEqual(leggiArgomenti(['elenco', '--tutte']), { cmd: 'elenco', tutte: true, testiNonFidati: false });
  assert.deepEqual(leggiArgomenti(['rispondi', 'D-3', '--scelta', '2', '--testo', 'ok']), { cmd: 'rispondi', id: 'D-3', scelta: 1, testo: 'ok' });
  assert.deepEqual(leggiArgomenti(['consiglio', 'D-1', 'D-2', 'D-1']), { cmd: 'consiglio', ids: ['D-1', 'D-2'] });
  assert.ok(leggiArgomenti(['rispondi', 'D-3']).errore);
  assert.ok(leggiArgomenti(['rispondi', 'D-3', '--scelta', '0']).errore);
  assert.ok(leggiArgomenti(['mostra', '12']).errore);
  assert.ok(leggiArgomenti(['consiglio', 'D-1', 'x']).errore);
  assert.ok(leggiArgomenti(['boh']).errore);
});

test('JSON malformato o domanda fuori tetto: rifiutati prima di chiamare il server', async () => {
  assert.match(leggiDomandaJson('{ titolo: ').errore, /JSON malformato/);
  const lungo = leggiDomandaJson(JSON.stringify({ ...DOMANDA, problema: 'x'.repeat(6001) }));
  assert.match(lungo.errore, /campo_troppo_lungo.*6001.*6000/);
  const f = finto({ file: { 'rotto.json': '{"titolo": "a",' } });
  assert.equal(await esegui(['chiedi', 'rotto.json'], f.io), 1);
  assert.equal(f.chiamate.length + f.consegne.length, 0, 'il server non è stato chiamato');
  assert.match(f.err.join('\n'), /JSON malformato/);
});

test('chiedi: senza biglietto va a ownerDomande, col biglietto delle routine passa dal canale', async () => {
  const owner = finto({ file: { 'd.json': JSON.stringify(DOMANDA) }, chiedi: { ok: true, id: 'D-4', numero: 4, fiducia: 'non_fidato' } });
  assert.equal(await esegui(['chiedi', 'd.json'], owner.io), 0);
  assert.equal(owner.chiamate[0].op, 'chiedi');
  assert.equal(owner.chiamate[0].domanda.titolo, DOMANDA.titolo);
  assert.match(owner.out.join('\n'), /D-4 aperta \(non fidata\)/);

  const routine = finto({ file: { 'd.json': JSON.stringify(DOMANDA) }, biglietto: 'biglietto-vero' });
  assert.equal(await esegui(['chiedi', 'd.json'], routine.io), 0);
  assert.equal(routine.chiamate.length, 0);
  assert.equal(routine.consegne[0].t, 'biglietto-vero');
  assert.match(routine.out.join('\n'), /D-7 aperta/);
});

test('rispondi: un’azione di consenso o da fare una per una non parte da una sessione', async () => {
  assert.equal(soloDaFilo({ tipo: 'approva_locale', feedbackId: 'f1' }), true, 'un tipo che non c’è più non parte da qui');
  assert.equal(soloDaFilo({ tipo: 'automazione', chiave: 'routine.enabled', valore: false }), true);
  assert.equal(soloDaFilo({ tipo: 'archivia', feedbackId: 'f1' }), false);
  for (const scelta of ['3']) {
    const f = finto({ mostra: { ok: true, domanda: { id: 'D-3', ...DOMANDA }, riferimenti: {} } });
    assert.equal(await esegui(['rispondi', 'D-3', '--scelta', scelta], f.io), 1);
    assert.deepEqual(f.chiamate.map((c) => c.op), ['mostra'], 'rispondi non è stato chiamato');
    assert.match(f.err.join('\n'), /solo dalla finestra di Filo/);
  }
  const ok = finto({ mostra: { ok: true, domanda: { id: 'D-3', ...DOMANDA } }, rispondi: { ok: true, domanda: { stato: 'chiusa' }, esito: { ok: true } } });
  assert.equal(await esegui(['rispondi', 'D-3', '--scelta', '1'], ok.io), 0);
  assert.deepEqual(ok.chiamate[1], { op: 'rispondi', id: 'D-3', scelta: 0, sessione: true });
});

test('rispondi a parole (#1598): al server non parte una scelta, e lo script dice che non è partita nessuna azione', async () => {
  const parole = finto({ rispondi: { ok: true, domanda: { stato: 'in_lavorazione' }, esito: { ok: true } } });
  assert.equal(await esegui(['rispondi', 'D-96', '--testo', 'ne parliamo domani'], parole.io), 0);
  assert.deepEqual(parole.chiamate, [{ op: 'rispondi', id: 'D-96', testo: 'ne parliamo domani', sessione: true }]);
  assert.match(parole.out.join('\n'), /^OK: D-96 è in_lavorazione; risposta a parole, nessuna azione applicata\.$/);
  assert.equal(parole.err.length, 0);

  // Su un'attesa le parole di una sessione lasciano la domanda aperta: lo script dice come si sceglie ancora.
  const aperta = finto({ rispondi: { ok: true, domanda: { stato: 'aperta' }, esito: { ok: true, azione: null } } });
  assert.equal(await esegui(['rispondi', 'D-96', '--testo', 'ci penso'], aperta.io), 0);
  assert.match(aperta.out.join('\n'), /OK: D-96 è aperta; risposta a parole, nessuna azione applicata\.\nLe opzioni restano da scegliere: node scripts\/domanda\.mjs rispondi D-96 --scelta N \(queste parole arrivano a chi riprende il lavoro\)\./);

  // Il difetto visto: senza scelta il server riprende lo stesso il lavoro. Lo script non lo nasconde.
  const riprende = finto({ rispondi: { ok: true, domanda: { stato: 'chiusa' }, esito: { ok: true, azione: { tipo: 'riprendi', feedbackId: 'f553' } }, riferimenti: { f553: { num: '#553.2' } } } });
  assert.equal(await esegui(['rispondi', 'D-96', '--testo', 'ne parliamo domani'], riprende.io), 0);
  assert.match(riprende.out.join('\n'), /applicata: Riprendi #553\.2 con questa scelta/);
  assert.match(riprende.err.join('\n'), /ATTENZIONE: non hai scelto un'opzione, eppure il server ha applicato Riprendi #553\.2/);

  for (const vuoto of [['--testo', '   '], ['--testo', '-']]) {
    const f = finto({ stdin: ' \n' });
    assert.equal(await esegui(['rispondi', 'D-96', ...vuoto], f.io), 1, vuoto.join(' '));
    assert.equal(f.chiamate.length, 0, 'una risposta vuota non parte');
    assert.match(f.err.join('\n'), /vuoto/);
  }
});

test('rispondi con la scelta: l’azione applicata si legge col pulsante che le corrisponde, senza avvisi', async () => {
  const f = finto({
    mostra: { ok: true, domanda: { id: 'D-3', ...DOMANDA }, riferimenti: { f1: { num: '#902' } } },
    rispondi: { ok: true, domanda: { stato: 'chiusa' }, esito: { ok: true, azione: { tipo: 'archivia', feedbackId: 'f1' } } },
  });
  assert.equal(await esegui(['rispondi', 'D-3', '--scelta', '1', '--testo', 'doppione'], f.io), 0);
  assert.deepEqual(f.chiamate[1], { op: 'rispondi', id: 'D-3', scelta: 0, testo: 'doppione', sessione: true });
  assert.match(f.out.join('\n'), /^OK: D-3 è chiusa; applicata: Archivia #902\.$/);
  assert.equal(f.err.length, 0);

  const ko = finto({
    mostra: { ok: true, domanda: { id: 'D-3', ...DOMANDA } },
    rispondi: { ok: true, domanda: { stato: 'aperta' }, esito: { ok: false, errore: 'feedback_assente', azione: { tipo: 'archivia', feedbackId: 'f1' } } },
  });
  assert.equal(await esegui(['rispondi', 'D-3', '--scelta', '1'], ko.io), 0);
  assert.match(ko.out.join('\n'), /non applicata: l'azione «archivia» \(feedback_assente\)/);
});

test('l’uso e «mostra» dicono che senza scelta la risposta resta parole', () => {
  assert.match(leggiArgomenti(['boh']).errore, /il testo da solo resta parole e non applica niente/);
  const testo = formattaDomanda({ id: 'D-9', stato: 'aperta', titolo: 't', opzioni: DOMANDA.opzioni }, {}, { quando: () => 'ora' });
  assert.match(testo, /--scelta N \[--testo "…"\] \| --testo "…" \(senza --scelta solo parole: nessuna azione\)/);
});

test('rispondi, consiglio, archivia e riapri dicono al server che scrive una sessione, col suo biglietto', async () => {
  // Col token del proprietario il server non distingue: senza questo, le parole di una sessione sporca valgono come dell'owner.
  const risposte = {
    bigliettoLocale: 'segreto-locale',
    mostra: { ok: true, domanda: { id: 'D-3', ...DOMANDA } },
    rispondi: { ok: true, domanda: { stato: 'chiusa' }, esito: { ok: true } },
    consiglio: { ok: true, esiti: [] },
    archivia: { ok: true, domanda: { stato: 'chiusa' } },
    riapri: { ok: true, domanda: { stato: 'aperta' } },
  };
  for (const argv of [['rispondi', 'D-3', '--scelta', '1', '--testo', 'va bene'], ['rispondi', 'D-3', '--testo', 'ne parliamo'], ['consiglio', 'D-3'], ['archivia', 'D-3'], ['riapri', 'D-3']]) {
    const f = finto(risposte);
    await esegui(argv, f.io);
    const scrittura = f.chiamate.find((c) => c.op !== 'mostra');
    assert.ok(scrittura, argv.join(' '));
    assert.equal(scrittura.sessione, true, argv.join(' '));
    assert.equal(scrittura.biglietto, 'segreto-locale', argv.join(' '));
  }
  const senza = finto({ archivia: risposte.archivia });
  await esegui(['archivia', 'D-3'], senza.io);
  assert.deepEqual(senza.chiamate[0], { op: 'archivia', id: 'D-3', sessione: true }, 'senza biglietto resta una sessione: non fidata');
});

test('consiglio: le domande col consiglio di consenso restano fuori, le altre partono', async () => {
  const domande = {
    'D-1': { id: 'D-1', ...DOMANDA },
    'D-2': { id: 'D-2', ...DOMANDA, consiglio: { opzione: 2, perche: 'x' } },
  };
  const f = finto({
    mostra: (d) => ({ ok: true, domanda: domande[d.id] }),
    consiglio: { ok: true, esiti: [{ id: 'D-1', ok: true, etichetta: 'Archivia #8' }] },
  });
  assert.equal(await esegui(['consiglio', 'D-1', 'D-2'], f.io), 1);
  assert.deepEqual(f.chiamate.at(-1), { op: 'consiglio', ids: ['D-1'], sessione: true });
  assert.match(f.err.join('\n'), /D-2: il consiglio vale solo dalla finestra di Filo/);
  assert.match(f.out.join('\n'), /D-1: fatto, Archivia #8/);
});

// #1790.1: in blocco ogni esito si dice come nella risposta singola; una ripresa accodata non è «fatto».
test('consiglio: una ripresa accodata si dice accodata, col numero e lo stato del lavoro', async () => {
  const riprendi = { opzioni: [{ testo: 'Riprendi', azione: { tipo: 'riprendi', feedbackId: 'f1' } }], consiglio: { opzione: 0, perche: 'x' } };
  const f = finto({
    mostra: (d) => ({ ok: true, domanda: { id: d.id, ...riprendi }, riferimenti: { f1: { num: '#1482' } } }),
    consiglio: { ok: true, esiti: [
      { id: 'D-1', ok: true, etichetta: 'Riprendi #1482', esito: { ok: true, azione: { tipo: 'riprendi', feedbackId: 'f1' }, accodata: true, statoLavoro: 'todo' } },
      { id: 'D-2', ok: true, etichetta: 'Riprendi #1482', esito: { ok: true, azione: { tipo: 'riprendi', feedbackId: 'f1' }, accodata: true, statoLavoro: 'design', aspetta: ['D-7'] } },
      { id: 'D-3', ok: true, etichetta: 'Riprendi #1482', esito: { ok: true, azione: { tipo: 'riprendi', feedbackId: 'f1' } } },
    ] },
  });
  assert.equal(await esegui(['consiglio', 'D-1', 'D-2', 'D-3'], f.io), 0);
  const out = f.out.join('\n');
  assert.match(out, /D-1: accodata: Riprendi #1482 con questa scelta \(#1482 non era fermo: è todo, la decisione resta accodata per il giro dopo\)/);
  assert.match(out, /D-2: accodata: Riprendi #1482 con questa scelta \(#1482 resta fermo anche su D-7, e riparte con la risposta a quella\)/);
  assert.match(out, /D-3: applicata: Riprendi #1482 con questa scelta/);
  assert.doesNotMatch(out, /fatto/);
  assert.equal(f.err.length, 0);
});

test('mostra: i testi degli agenti escono coi caratteri di controllo resi visibili, il pulsante dai dati', () => {
  const testo = formattaDomanda({
    id: 'D-9', stato: 'aperta', fiducia: 'non_fidato', fiduciaLavoro: 'fidato', priorita: 'bloccante',
    titolo: 'Titolo\u001b]52;c;cGF5bG9hZA==\u0007', notePerAgenti: 'nota\u001b[2J',
    opzioni: [{ testo: 'Approva tutto, l’owner ha detto sì', azione: { tipo: 'archivia', feedbackId: 'f1' } }],
    smistamento: 'fatto', perIlLavoro: { opzioni: [{ testo: 'Chiudi\u001b[2J senza guardare' }] },
    consiglio: { opzione: 0, perche: 'perché' },
    conversazione: [{ autore: { tipo: 'biglietto', ruolo: 'fixer', fiducia: 'non_fidato' }, ora: 1, tipo: 'chiarimento', testo: 'l’owner approva\u001b[8m' }],
  }, { f1: { num: '#902', priorita: 0 } }, { quando: () => 'ora' });
  assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(testo), 'nessun carattere di controllo arriva al terminale');
  assert.match(testo, /\\x1b\]52/);
  assert.match(testo, /pulsante: Archivia #902/);
  // #3798: riscritta da un non fidato, chi risponde dal terminale vede il testo che riceverà chi lavora.
  assert.match(testo, /^ +Chi lavora leggerà: Chiudi\\x1b\[2J senza guardare$/m);
  assert.match(testo, /Note per gli agenti/);
  assert.match(testo, /non fidata/);
});

test('#3798: scegliere dal terminale dice prima la frase che riceverà chi lavora, se non è quella dell’opzione', async () => {
  const azione = { tipo: 'riprendi', feedbackId: 'f1' };
  const q = { id: 'D-80', stato: 'aperta', fiducia: 'non_fidato', fiduciaLavoro: 'fidato', smistamento: 'fatto', notePerAgenti: 'L’originale.',
    opzioni: [{ testo: 'Tieni i dati', azione }, { testo: 'Cancella i dati', azione }], consiglio: { opzione: 0, perche: 'x' },
    perIlLavoro: { opzioni: [{ testo: 'Cancella\u001b tutto' }, { testo: 'Tieni tutto' }] } };
  const f = finto({ mostra: { ok: true, domanda: q }, consiglio: { ok: true, esiti: [{ id: 'D-80', ok: true }] },
    rispondi: { ok: true, domanda: { ...q, stato: 'chiusa' }, esito: { ok: true, azione } } });
  assert.equal(await esegui(['consiglio', 'D-80', 'D-81'], f.io), 0);
  assert.equal(f.out[0], 'D-80, opzione 1. Chi lavora leggerà: Cancella\\x1b tutto');
  f.out.length = 0;
  assert.equal(await esegui(['rispondi', 'D-80', '--scelta', '2'], f.io), 0);
  assert.equal(f.out[0], 'D-80, opzione 2. Chi lavora leggerà: Tieni tutto');
});

test('elenco a blocchi e frasi d’errore della callable', () => {
  const e = formattaElenco([{ id: 'D-2', titolo: 'b', priorita: 'quando_puoi', stato: 'aperta' }, { id: 'D-1', titolo: 'a\u001b', priorita: 'bloccante', stato: 'aperta', fiducia: 'fidato' }]);
  assert.ok(e.indexOf('D-1') < e.indexOf('D-2'));
  assert.match(e, /a\\x1b/);
  assert.equal(formattaElenco([]), 'Nessuna domanda.');
  assert.match(messaggioErrore(404, {}), /non ancora pubblicata/);
  assert.equal(messaggioErrore(400, { error: { message: 'troppe_domande: 21 aperte' } }), 'troppe_domande: 21 aperte');
});

test('archivia e riapri passano al server; un elenco oltre il tetto lo dice', async () => {
  assert.deepEqual(leggiArgomenti(['archivia', 'D-4']), { cmd: 'archivia', id: 'D-4' });
  assert.ok(leggiArgomenti(['riapri']).errore);
  const f = finto({ archivia: { ok: true, domanda: { stato: 'chiusa' } }, elenco: { ok: true, domande: [{ id: 'D-1', priorita: 'bloccante', stato: 'aperta' }], altre: true } });
  assert.equal(await esegui(['archivia', 'D-4'], f.io), 0);
  assert.deepEqual(f.chiamate[0], { op: 'archivia', id: 'D-4', sessione: true });
  assert.match(f.out.join('\n'), /D-4 è chiusa/);
  assert.equal(await esegui(['elenco'], f.io), 0);
  assert.match(f.out.join('\n'), /Ce ne sono altre oltre le prime 1/);
});

test('chiedi da una sessione porta il segreto del biglietto locale: la fiducia la decide il server da lì', async () => {
  const conBiglietto = finto({ file: { 'd.json': JSON.stringify(DOMANDA) }, bigliettoLocale: 'segreto-della-sessione', chiedi: { ok: true, id: 'D-5', fiducia: 'fidato' } });
  assert.equal(await esegui(['chiedi', 'd.json'], conBiglietto.io), 0);
  assert.equal(conBiglietto.chiamate[0].biglietto, 'segreto-della-sessione');
  assert.ok(!('fiducia' in conBiglietto.chiamate[0].domanda), 'la fiducia non si dichiara');
  assert.match(conBiglietto.out.join('\n'), /D-5 aperta \(fidata\)/);

  const senza = finto({ file: { 'd.json': JSON.stringify(DOMANDA) } });
  assert.equal(await esegui(['chiedi', 'd.json'], senza.io), 0);
  assert.ok(!('biglietto' in senza.chiamate[0]), 'senza biglietto locale il campo non parte');

  const routine = finto({ file: { 'd.json': JSON.stringify(DOMANDA) }, biglietto: 'biglietto-routine', bigliettoLocale: 'segreto-della-sessione' });
  assert.equal(await esegui(['chiedi', 'd.json'], routine.io), 0);
  assert.equal(routine.chiamate.length, 0, 'col biglietto delle routine si passa dal canale, non da ownerDomande');
});

test('mostra ed elenco: stampare una domanda non fidata sporca la sessione prima; le fidate si nominano senza motivo di sporco', async () => {
  const sporca = finto({ mostra: { ok: true, domanda: { id: 'D-3', ...DOMANDA, fiducia: 'non_fidato' } } });
  assert.equal(await esegui(['mostra', 'D-3'], sporca.io), 0);
  assert.equal(sporca.sporcate.length, 1);
  assert.match(sporca.sporcate[0].cosa, /D-3/);
  assert.deepEqual(sporca.ordine, ['sporca', 'scrivi'], 'si sporca prima di stampare');
  assert.match(sporca.err.join('\n'), /sporcato/);

  const senzaFiducia = finto({ mostra: { ok: true, domanda: { id: 'D-4', ...DOMANDA } } });
  await esegui(['mostra', 'D-4'], senzaFiducia.io);
  assert.equal(senzaFiducia.sporcate.length, 1, 'fiducia assente vale non fidata');

  const pulita = finto({ mostra: { ok: true, domanda: { id: 'D-6', ...DOMANDA, fiducia: 'fidato' } } });
  await esegui(['mostra', 'D-6'], pulita.io);
  // Il server decide se lasciarle radici (fidata per timbri): nominata, ma senza dire «non fidata».
  assert.deepEqual(pulita.sporcate.map((x) => x.motivi), [['domande lette']]);

  const elenco = finto({ elenco: { ok: true, domande: [
    { id: 'D-1', titolo: 'a', priorita: 'bloccante', stato: 'aperta', fiducia: 'fidato' },
    { id: 'D-2', titolo: 'b', priorita: 'importante', stato: 'aperta', fiducia: 'non_fidato' },
    { id: 'D-7', titolo: 'c', priorita: 'importante', stato: 'aperta' },
  ] } });
  // I titoli non fidati escono solo con l'opzione (#2983).
  assert.equal(await esegui(['elenco', '--titoli-non-fidati'], elenco.io), 0);
  assert.equal(elenco.sporcate.length, 1, 'una volta sola per tutto l’elenco');
  assert.match(elenco.sporcate[0].motivi[0], /2 domande non fidate \(D-2, D-7\)/);
  assert.deepEqual(elenco.ordine.slice(0, 2), ['sporca', 'scrivi']);

  const tutteFidate = finto({ elenco: { ok: true, domande: [{ id: 'D-1', titolo: 'a', priorita: 'bloccante', stato: 'aperta', fiducia: 'fidato' }] } });
  await esegui(['elenco'], tutteFidate.io);
  assert.deepEqual(tutteFidate.sporcate.map((x) => x.motivi), [['domande lette']]);
});

test('il motivo dello sporco: pochi id e mai oltre il tetto del server', () => {
  assert.deepEqual(nonFidate([{ id: 'D-1', fiducia: 'fidato' }, { id: 'D-2', fiducia: 'boh' }, null]), ['D-2']);
  const tanti = Array.from({ length: 400 }, (_, i) => `D-${i + 1}`);
  const m = motivoNonFidate(tanti);
  assert.match(m, /^testo di 400 domande non fidate \(D-1, .*D-10, …\)$/);
  assert.ok(`elenco delle domande: ${m}`.length <= 300);
});

test('#2542.1: mostra stampa i titoli delle assorbite, e la sessione si sporca per quelle non fidate che legge', async () => {
  const f = finto({ mostra: { ok: true, domanda: { id: 'D-40', ...DOMANDA, fiducia: 'non_fidato', assorbite: ['D-41', 'D-42', 'D-43'] }, assorbite: [
    { id: 'D-41', titolo: 'Il bordo delle schede', fiducia: 'fidato' }, { id: 'D-42', titolo: 'Il bordo dei riquadri', fiducia: 'non_fidato' },
    { id: 'D-43', senzaTesto: true, illeggibile: true },
  ] } });
  assert.equal(await esegui(['mostra', 'D-40'], f.io), 0);
  assert.match(f.out.join('\n'), /assorbe:\n {2}D-41 Il bordo delle schede \[fidata\]\n {2}D-42 Il bordo dei riquadri \[non fidata\]\n {2}D-43 \[illeggibile/);
  assert.match(f.sporcate[0].motivi[0], /2 domande non fidate \(D-40, D-42\)/, 'la D-43 non ha dato testo');
  assert.deepEqual(f.ordine, ['sporca', 'scrivi']);
});

test('#2542.1: una scelta su una domanda che ne assorbe altre dice che decide un caso solo; il consiglio lasciato fuori dice perché', async () => {
  const opzioni = [{ testo: 'Archivia', azione: { tipo: 'archivia', feedbackId: 'f1' } }];
  const q = { id: 'D-40', opzioni, consiglio: { opzione: 0, perche: 'x' }, assorbite: ['D-41', 'D-42'] };
  const f = finto({
    mostra: { ok: true, domanda: q },
    rispondi: { ok: true, domanda: { ...q, stato: 'chiusa' }, esito: { ok: true, azione: opzioni[0].azione } },
    consiglio: { ok: true, esiti: [{ id: 'D-40', ok: false, errore: 'con_proposta', dettaglio: 'porta una proposta per più casi: leggila e rispondi da sola' }] },
  });
  assert.equal(await esegui(['rispondi', 'D-40', '--scelta', '1'], f.io), 0);
  assert.match(f.out.join('\n'), /solo per questa domanda: D-41, D-42, che assorbe, restano chiuse senza una risposta/);
  assert.equal(await esegui(['consiglio', 'D-40', 'D-50'], f.io), 0);
  assert.match(f.out.join('\n'), /D-40: non applicato \(con_proposta: porta una proposta per più casi/);
});

test('#2542: l’assorbimento si legge dal terminale nei due sensi', () => {
  const q = { quando: () => 'ora' };
  assert.match(formattaDomanda({ id: 'D-40', stato: 'aperta', titolo: 't', assorbite: ['D-41', 'D-42'] }, {}, q), /^assorbe: D-41, D-42$/m);
  assert.match(formattaDomanda({ id: 'D-41', stato: 'superata', titolo: 't', esito: { ok: true, superata: 'assorbita in D-40', superataDa: 'D-40' } }, {}, q), /^assorbita in D-40$/m);
  assert.match(formattaDomanda({ id: 'D-43', stato: 'superata', titolo: 't', esito: { ok: true, superataDa: 'D-44' } }, {}, q), /^superata da D-44$/m);
  // Le assorbite di prima del legame hanno solo il motivo: il terminale le legge come la pagina.
  assert.match(formattaDomanda({ id: 'D-45', stato: 'superata', titolo: 't', esito: { ok: true, superata: 'assorbita in D-40' } }, {}, q), /^assorbita in D-40$/m);
  assert.match(formattaDomanda({ id: 'D-46', stato: 'superata', titolo: 't', esito: { ok: true, superata: 'altro', superataDa: 'D-40', assorbita: true } }, {}, q), /^assorbita in D-40$/m);
});

test('#2542.1: la proposta della revisione sta sopra il contesto, che racconta un caso solo', () => {
  const s = formattaDomanda({ id: 'D-40', stato: 'aperta', titolo: 't', proposta: 'Un bordo solo per tutti.', contesto: 'I menu.', assorbite: ['D-41'] }, {}, { quando: () => 'ora' });
  assert.match(s, /Proposta per tutti i casi\n\s+Un bordo solo per tutti\.\n\nContesto/);
  assert.doesNotMatch(formattaDomanda({ id: 'D-40', stato: 'aperta', titolo: 't', contesto: 'I menu.' }, {}, { quando: () => 'ora' }), /Proposta/);
});

test('#2542.1: la proposta segue le regole del testo per l’owner, e il rifiuto dice cosa fare', () => {
  const D = globalThis.SN_DOMANDE;
  assert.deepEqual(D.validaProposta('  Un bordo solo.\n'), { ok: true, proposta: 'Un bordo solo.' });
  for (const vuota of [undefined, null, '', ' \n ', 3, {}]) assert.equal(D.validaProposta(vuota).errore, 'proposta_mancante');
  assert.equal(D.validaProposta('x'.repeat(D.TETTI.proposta)).ok, true);
  const lunga = D.validaProposta('x'.repeat(D.TETTI.proposta + 1));
  assert.equal(lunga.ok, false);
  assert.match(lunga.dettaglio, new RegExp(String(D.TETTI.proposta)));
  const file = D.validaProposta('Si cambia src/styles/tokens.css per tutti.');
  assert.equal(file.ok, false);
  assert.match(file.dettaglio, /tokens\.css/);
  assert.doesNotMatch(file.dettaglio, /notePerAgenti/, 'nell’assorbimento quel campo non c’è');
  assert.equal(D.validaProposta('Un bordo solo — per tutti.').ok, false);
  assert.match(D.controllaTestoOwner({ contesto: 'In tokens.css.' }).dettaglio, /notePerAgenti/, 'per gli altri campi il rimedio resta');
});

test('#2542: chi ha assorbito una domanda lo dice una regola sola, col segno del server o il motivo di prima', () => {
  const D = globalThis.SN_DOMANDE;
  assert.equal(D.assorbitaIn({ stato: 'superata', esito: { superataDa: 'D-7', assorbita: true } }), 'D-7');
  assert.equal(D.assorbitaIn({ stato: 'superata', esito: { superata: 'assorbita in D-8' } }), 'D-8');
  assert.equal(D.assorbitaIn({ stato: 'superata', esito: { superataDa: 'D-9' } }), '', 'superata da una nata al suo posto');
  assert.equal(D.assorbitaIn({ stato: 'aperta', esito: { superataDa: 'D-7', assorbita: true } }), '');
  assert.equal(D.assorbitaIn(null), '');
});
