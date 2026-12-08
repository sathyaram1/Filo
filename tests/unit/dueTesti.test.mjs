// I DUE TESTI: il report per l'owner e la frase per chi ha segnalato.
//
// PERCHÉ QUESTO FILE ESISTE
//   Finché il testo era uno solo, non poteva essere protetto: la stessa nota
//   veniva mostrata a chi aveva mandato il feedback, quindi doveva restare
//   leggibile da chiunque — e il report dell'owner, con le scelte della
//   lavorazione, viaggiava in chiaro dentro un database pubblico.
//
//   Separarli funziona solo se REGGONO TRE COSE INSIEME:
//     a) chi consegna riesce davvero a mandare due testi (non uno che ne
//        sovrascrive un altro, e non uno che il canale scarta in silenzio);
//     b) a chi ha segnalato arriva la frase, MAI il report;
//     c) se la frase non c'è e il report è cifrato, non gli si mostra il blob:
//        si tace.
//
//   (a) si prova lanciando gli strumenti VERI contro un server finto e
//   guardando cosa arriva sul filo — un controllo sulle sole funzioni non
//   vedrebbe un campo scartato dalla riga di comando, che è esattamente il modo
//   in cui il report era già sparito una volta.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

import '../../src/shared/feedbackThread.js';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { argomentiConsegna } from '../helpers/consegnaDiProva.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const THREAD = globalThis.SN_FEEDBACK_THREAD;

/** Server finto: accetta tutto e tiene da parte i corpi ricevuti. */
function fintoServer() {
  const ricevuti = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let j = {};
      try { j = body ? JSON.parse(body) : {}; } catch (_) {}
      ricevuti.push({ url: req.url, body: j });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, ricevuti, port: srv.address().port })));
}

function esegui(script, argv, env) {
  return new Promise((r) => {
    execFile(process.execPath, [resolve(REPO, 'scripts', script), ...argv], { env: { ...process.env, ...env } },
      (err, so, se) => r({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
  });
}

/**
 * Un deposito git usa-e-getta, pulito e POSIZIONATO sul ramo del lavoro: le
 * consegne valgono per un commit e guardano la directory. Sul repo vero una
 * modifica non committata di chi lancia gli unit faceva rosso questo file.
 */
function depositoSulRamo() {
  const casa = cartellaTemporanea('filo-due-testi-');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: casa });
  execFileSync('git', ['config', 'user.email', 't@t'], { cwd: casa });
  execFileSync('git', ['config', 'user.name', 't'], { cwd: casa });
  writeFileSync(resolve(casa, 'segnaposto.txt'), 'x', 'utf8');
  // Lo stato del giro sta fuori da git, come nel repo vero
  // (`.claude/routine-state/` è ignorato).
  writeFileSync(resolve(casa, '.gitignore'), 'stato/\n', 'utf8');
  execFileSync('git', ['add', '-A'], { cwd: casa });
  execFileSync('git', ['commit', '-qm', 'init'], { cwd: casa });
  execFileSync('git', ['checkout', '-q', '-b', 'worker/900'], { cwd: casa });
  return casa;
}

// Il deposito nasce prima del server finto: se git fallisce (#2990) il server non resta in ascolto ad appendere il file.
test('il canale manda DUE testi distinti: il report e la frase', async () => {
  const casa = depositoSulRamo();
  const { srv, ricevuti, port } = await fintoServer();
  try {
    const r = await esegui('routine-channel.mjs', [
      'deliver', 'biglietto-di-prova', 'status',
      '--status', 'revision_capability',
      '--notes', 'Report per l’owner: ho scartato la strada A perché costava una chiamata a pagamento in più.',
      '--frase', 'Ora puoi rimuovere un modello dalle impostazioni.',
      '--branch', 'worker/900', ...argomentiConsegna(casa),
    ], { FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_NO_BEAT: '1' });
    assert.equal(r.code, 0, `la consegna doveva essere accettata (stderr: ${r.se})`);

    const consegna = ricevuti.find((x) => x.url.includes('routineDeliver'));
    assert.ok(consegna, 'la consegna deve arrivare al server');
    const d = consegna.body.data || {};
    assert.match(String(d.notes), /scartato la strada A/, 'il report per l’owner deve arrivare');
    assert.equal(d.userNote, 'Ora puoi rimuovere un modello dalle impostazioni.',
      'la frase per chi ha segnalato deve arrivare col nome che il server legge');
    assert.equal(d.frase, undefined,
      'un campo che il server non conosce verrebbe scartato in silenzio: la frase sarebbe persa');
    assert.notEqual(d.notes, d.userNote, 'sono due testi, non lo stesso testo due volte');
  } finally { srv.close(); togliCartella(casa); }
});

test('la correzione consegna il report E la frase (non solo il report)', async () => {
  const { srv, ricevuti, port } = await fintoServer();
  // `--record-fixed` passa dallo stato locale del giro: gli si dà una cartella
  // usa-e-getta, così non tocca niente di reale; la guardia sull'identità
  // rifiuta le consegne fatte da un'altra versione del codice.
  const casa = depositoSulRamo();
  try {
    mkdirSync(resolve(casa, 'stato'), { recursive: true });
    writeFileSync(resolve(casa, 'stato', 'fid-900.json'), JSON.stringify({
      id: 'fid-900', branch: 'worker/900', loopCount: 1, verifierVerdict: 'fail',
    }), 'utf8');

    const r = await esegui('dispatch.mjs', [
      '--record-fixed', 'fid-900',
      'Report per l’owner: la causa era altrove, il pulsante non veniva mai agganciato.',
      '--frase', 'Il pulsante per rimuovere un modello ora funziona.',
      '--motivo', 'ripresa',
    ], {
      FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
      FILO_REPO_ROOT: casa,
      FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'),
      FILO_ROUTINES_ENABLED: '1',
      FILO_ROUTINE_TICKET: 'biglietto-di-prova',
      // Come negli altri test che spawnano il CLI: senza, il riarmo del battito
      // (#507) lascerebbe un processo staccato con questa cartella come cwd, e
      // il cleanup fallirebbe con EBUSY su Windows.
      FILO_NO_BEAT: '1',
    });

    const consegna = ricevuti.find((x) => x.url.includes('routineDeliver'));
    assert.ok(consegna, `la correzione deve consegnare al server (uscita ${r.code}, stderr: ${r.se})`);
    const d = consegna.body.data || {};
    assert.match(String(d.report), /la causa era altrove/,
      'il report per l’owner non deve essere mangiato dalla riga di comando');
    assert.equal(d.userNote, 'Il pulsante per rimuovere un modello ora funziona.',
      'senza questa, a chi ha segnalato arriva "risolto" e basta');
    assert.equal(String(d.report).includes('--frase'), false,
      'la frase non deve finire dentro il report: sarebbero due testi impastati in uno');
  } finally { srv.close(); togliCartella(casa); }
});

test('un report a elenco puntato arriva intero anche dalla correzione, come dal canale', async () => {
  const PUNTI = '- Corretto il pulsante che non salvava col titolo vuoto.\n- Lasciato stare il resto, che era già a posto.';
  const { srv, ricevuti, port } = await fintoServer();
  const casa = depositoSulRamo();
  try {
    mkdirSync(resolve(casa, 'stato'), { recursive: true });
    writeFileSync(resolve(casa, 'stato', 'fid-900.json'), JSON.stringify({
      id: 'fid-900', branch: 'worker/900', loopCount: 1, verifierVerdict: 'fail',
    }), 'utf8');
    const r = await esegui('dispatch.mjs', ['--record-fixed', 'fid-900', PUNTI, '--frase', 'Ora il pulsante salva.', '--motivo', 'ripresa'], {
      FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
      FILO_REPO_ROOT: casa,
      FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'),
      FILO_ROUTINES_ENABLED: '1',
      FILO_ROUTINE_TICKET: 'biglietto-di-prova',
      FILO_NO_BEAT: '1',
    });
    assert.doesNotMatch(r.se, /Argomento non capito/, 'un elenco puntato non è un\'opzione');
    const consegna = ricevuti.find((x) => x.url.includes('routineDeliver'));
    assert.ok(consegna, `la correzione deve arrivare al server (uscita ${r.code}, stderr: ${r.se})`);
    assert.equal(consegna.body.data?.report, PUNTI);
    assert.equal(consegna.body.data?.userNote, 'Ora il pulsante salva.');
  } finally { srv.close(); togliCartella(casa); }
});

test('a chi ha segnalato arriva la frase, mai il report cifrato', () => {
  const letto = THREAD.explanationForReporter({
    userNote: 'Ora puoi incollare un’immagine direttamente nella chat.',
    notes: 'FENC1:blob-illeggibile-che-non-deve-uscire-di-qui',
  });
  assert.equal(letto, 'Ora puoi incollare un’immagine direttamente nella chat.');
  assert.equal(letto.includes('FENC'), false);
});

test('report cifrato e nessuna frase → non si mostra il blob, si tace', () => {
  assert.equal(THREAD.explanationForReporter({ notes: 'FENC1:blob' }), '',
    'un ciphertext mostrato a chi ha segnalato è peggio del silenzio');
});

test('report illeggibile: si riconoscono ENTRAMBE le forme', () => {
  // Due forme, e riconoscerne una sola è come non averne nessuna: il testo
  // cifrato così com'è, e il SEGNAPOSTO che l'app mette quando ha provato a
  // decifrare e non ci è riuscita. Su quest'ultimo la casella di modifica
  // restava aperta, e il primo salvataggio cancellava il report vero.
  assert.equal(THREAD.reportUnreadable('FENC1:blob'), true);
  assert.equal(THREAD.reportUnreadable('[cifrato — chiave privata non configurata]'), true);
  assert.equal(THREAD.reportUnreadable('Risolto: ora il pulsante compare.'), false);
  assert.equal(THREAD.reportUnreadable(''), false);
});

test('col segnaposto al posto del report, a chi legge non si mostra il segnaposto', () => {
  assert.equal(THREAD.explanationForReporter({ notes: '[cifrato — chiave privata non configurata]' }), '');
  assert.equal(
    THREAD.explanationForReporter({ notes: '[cifrato — chiave privata non configurata]', userNote: 'Ora la scheda si chiude.' }),
    'Ora la scheda si chiude.');
});

test('feedback storici: un solo testo in chiaro → si continua a leggerlo', () => {
  // Prima della separazione il report stava tutto in `notes`, in chiaro. Chi
  // torna su un feedback vecchio deve continuare a vedere qualcosa.
  const vecchio = { notes: 'Risolto: il pulsante ora compare nelle impostazioni.' };
  assert.match(THREAD.explanationForReporter(vecchio), /il pulsante ora compare/);
});
