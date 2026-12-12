// Integrità del ramo nelle routine — spec: docs/ROUTINE-BRANCH-INTEGRITY.md
//
// Ogni test corrisponde a un punto della spec (A/B/C/D/E) e alla sezione
// "Verifica". Girano su repo git temporanei con un finto `origin` (un bare
// repo): niente rete, niente Electron, millisecondi.
//
// Perché questi assert e non altri (CLAUDE.md § "Test che servono davvero"):
// devono diventare ROSSI se si torna al comportamento del 24 luglio 2026 —
// un'istanza che giudica un albero diverso da quello assegnato, un lavoro
// interrotto che riparte da zero, una coda illeggibile scambiata per vuota.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { sorgenteDispatch } from '../helpers/sorgenteDispatch.mjs';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

import {
  attemptStamp, newWorkBranch, identityVerdict,
  withCheckpoint, lastCheckpoint, CHECKPOINT_CAP,
  bumpRejects, clearRejects, IDENTITY_REJECT_LIMIT,
  discardedBranchName, prepareBranch, checkDelivery, guardTransition, isProtectedBranch,
  escalationNote, currentBranch, headSha,
  readBranchState, writeBranchState,
  writeExpectation, readExpectation, clearExpectation, expectationFile,
  ensureSessionExcludes, SESSION_MARKERS,
  sealCurrentWork, findStateIdByBranch, rigaDiErrore,
} from '../../scripts/lib/branch-integrity.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ─── helper: repo temporaneo con finto origin ────────────────────────────────

const made = [];
function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
function commit(dir, name, body) {
  writeFileSync(resolve(dir, name), body, 'utf8');
  git(dir, ['add', '-A']);
  git(dir, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', `add ${name}`]);
  return git(dir, ['rev-parse', 'HEAD']);
}

/** Crea `origin` (bare) + un clone con un commit iniziale su main. */
function makeRepo() {
  const base = cartellaTemporanea('filo-bi-');
  made.push(base);
  const origin = resolve(base, 'origin.git');
  const work = resolve(base, 'work');
  mkdirSync(origin); mkdirSync(work);
  git(origin, ['init', '--bare', '-q', '--initial-branch=main']);
  git(work, ['init', '-q', '--initial-branch=main']);
  git(work, ['remote', 'add', 'origin', origin]);
  commit(work, 'README.md', 'base\n');
  git(work, ['push', '-q', 'origin', 'main']);
  return { base, origin, work };
}

test.after(() => {
  for (const d of made) { try { togliCartella(d); } catch (_) {} }
});

// ─────────────────────────────────────────────────────────────────────────────
describe('A — nomi di branch unici per tentativo', () => {
  test('due tentativi sullo stesso feedback producono nomi DIVERSI', () => {
    const id = 'abc123';
    const a = newWorkBranch(id, Date.parse('2026-08-07T10:00:00Z'));
    const b = newWorkBranch(id, Date.parse('2026-08-07T10:00:01Z'));
    assert.notEqual(a, b, 'due tentativi devono avere nomi diversi: è ciò che elimina "nome giusto, contenuto vecchio"');
    assert.match(a, /^worker\//);
    assert.ok(a.includes(id), 'il nome resta riconducibile al feedback');
  });

  test('lo stampo del tentativo è monotono nel tempo', () => {
    const t1 = attemptStamp(Date.parse('2026-08-07T10:00:00Z'));
    const t2 = attemptStamp(Date.parse('2026-08-07T11:00:00Z'));
    assert.ok(t2 > t1, 'i nomi devono ordinarsi come il tempo, per l’archeologia');
  });

  test('un lavoro nuovo nasce dalla linea principale, dal suo tentativo precedente o dal ramo legato (niente basi feature/N)', () => {
    // I sotto-feedback e il Modello B sono aboliti (docs/SPEC-RIDISEGNO-MAX.md §1):
    // se preferredBase o le basi feature/* riappaiono, questo diventa rosso.
    const src = readFileSync(resolve(ROOT, 'scripts', 'dispatch.mjs'), 'utf8');
    assert.ok(!src.includes('preferredBase'), 'dispatch non deve più calcolare basi dal numero del feedback');
    assert.match(src, /const sorgente = precedenti\.scelto \|\| \(legato\.stato === 'presente' \? \{ ramo: legato\.ramo, propri: legato\.propri \} : null\);/,
      'la base di un lavoro nuovo è il tentativo precedente dello stesso feedback (#2152), se no il ramo legato (#2516)');
    assert.match(src, /base: sorgente \? sorgente\.ramo : '',/, 'e senza nessuno dei due la linea principale');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('A — posizionarsi sul branch (prepareBranch)', () => {
  test('new-work: crea il branch e ci posiziona la directory', () => {
    const { work } = makeRepo();
    const branch = newWorkBranch('feed1');
    const r = prepareBranch({ root: work, branch, create: true });
    assert.equal(r.ok, true, r.message);
    assert.equal(currentBranch(work), branch, 'la directory DEVE finire sul branch assegnato');
  });

  test('new-work: parte da main anche se la directory era su un altro branch di lavoro', () => {
    const { work } = makeRepo();
    // Sporca la scena: un branch altrui con un commit che NON deve essere ereditato.
    git(work, ['checkout', '-q', '-b', 'worker/altrui']);
    commit(work, 'roba-altrui.txt', 'x\n');
    const branch = newWorkBranch('feed2');
    const r = prepareBranch({ root: work, branch, create: true });
    assert.equal(r.ok, true, r.message);
    assert.equal(existsSync(resolve(work, 'roba-altrui.txt')), false,
      'partire da HEAD erediterebbe il lavoro di un altro feedback');
  });

  test('branch esistente: lo recupera da origin quando in locale non c’è', () => {
    const { work, origin } = makeRepo();
    // Un "altro" clone pubblica un branch di lavoro.
    const other = resolve(dirname(work), 'other');
    mkdirSync(other);
    git(other, ['clone', '-q', origin, '.']);
    git(other, ['checkout', '-q', '-b', 'worker/remoto']);
    const sha = commit(other, 'lavoro.txt', 'fatto\n');
    git(other, ['push', '-q', 'origin', 'worker/remoto']);

    const r = prepareBranch({ root: work, branch: 'worker/remoto' });
    assert.equal(r.ok, true, r.message);
    assert.equal(currentBranch(work), 'worker/remoto');
    assert.equal(r.head, sha, 'deve atterrare sul contenuto pubblicato, non su una copia locale');
  });

  test('branch inesistente = guasto PERMANENTE (non si ritenta ogni 6h)', () => {
    const { work } = makeRepo();
    const r = prepareBranch({ root: work, branch: 'worker/mai-esistito' });
    assert.equal(r.ok, false);
    assert.equal(r.kind, 'permanent',
      'permanente ⇒ il feedback esce dal giro e va all’owner, invece di consumare un avvio ogni 6 ore');
  });

  test('nome già usato in creazione = rifiuto (il nome unico non va riciclato)', () => {
    const { work } = makeRepo();
    git(work, ['branch', 'worker/gia-usato']);
    const r = prepareBranch({ root: work, branch: 'worker/gia-usato', create: true });
    assert.equal(r.ok, false, 'riusare un nome riporterebbe il guasto che il nome unico elimina');
  });

  // Il ramo del biglietto (#1632): il nome è già deciso, si riprende se c'è e nasce solo se non c'è da nessuna parte.
  test('ramo del biglietto solo in locale: si riprende, non si rifà da main', () => {
    const { work } = makeRepo();
    git(work, ['checkout', '-q', '-b', 'worker/del-biglietto']);
    const sha = commit(work, 'locale.txt', 'non spinto\n');
    git(work, ['checkout', '-q', 'main']);
    const r = prepareBranch({ root: work, branch: 'worker/del-biglietto', createIfMissing: true, checkpoint: sha });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.ripreso, true);
    assert.equal(currentBranch(work), 'worker/del-biglietto');
    assert.equal(r.head, sha);
  });

  test('ramo del biglietto con origin che non risponde: guasto temporaneo, niente ramo nato da main', () => {
    const { work, base } = makeRepo();
    git(work, ['remote', 'set-url', 'origin', resolve(base, 'non-esiste.git')]);
    const r = prepareBranch({ root: work, branch: 'worker/del-biglietto', createIfMissing: true });
    assert.equal(r.ok, false);
    assert.equal(r.kind, 'transient', 'con la rete giù non si sa se il ramo c\'è: si riprova, non si rifà');
    assert.equal(currentBranch(work), 'main');
    assert.equal(git(work, ['branch', '--list', 'worker/*']), '');
  });

  // Con origin muto la base sarebbe la linea principale dell'ultimo scaricamento, magari di giorni prima (#1779.1).
  test('lavoro nuovo con origin che non risponde: guasto temporaneo, niente ramo nato da una main vecchia', () => {
    const { work, base } = makeRepo();
    git(work, ['remote', 'set-url', 'origin', resolve(base, 'non-esiste.git')]);
    const branch = newWorkBranch('feed-muto');
    const r = prepareBranch({ root: work, branch, create: true });
    assert.equal(r.ok, false);
    assert.equal(r.kind, 'transient');
    assert.match(r.message, /main/);
    assert.equal(currentBranch(work), 'main');
    assert.equal(git(work, ['branch', '--list', 'worker/*']), '');
  });

  test('rigaDiErrore: la riga del motivo, senza credenziali, ricopiabile dentro --guasto "…"', () => {
    const stderr = 'warning: redirecting\nfatal: unable to access \'https://x-access-token:segreto@github.com/o/r.git/\': Could not resolve host: github.com\n';
    const riga = rigaDiErrore(stderr);
    assert.match(riga, /^fatal: unable to access/);
    assert.ok(!riga.includes('segreto'), riga);
    assert.equal(rigaDiErrore('fatal: \'C:\\Users\\agenti AI\\o.git\' "x" `y` $z'), 'fatal: \'C:/Users/agenti AI/o.git\' \'x\' \'y\' \'z');
    assert.equal(rigaDiErrore('\n\n', 'fetch fallito'), 'fetch fallito');
  });

  test('lavoro nuovo da una base che su origin non c\'è: si ripiega sulla linea principale come prima', () => {
    const { work } = makeRepo();
    const branch = newWorkBranch('feed-base');
    const r = prepareBranch({ root: work, branch, create: true, base: 'feature/sparita' });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.base, 'origin/main');
  });

  // Gli endpoint di fusione del server rifiutano già `main`; qui il controllo
  // mancava, e la directory poteva essere posizionata sulla linea principale
  // per PRODURRE. Il lavoro fatto lì non ha modo di arrivare agli utenti (il
  // cancello fonde un ramo) e intanto sporca la copia locale.
  test('la linea principale NON è un ramo di lavoro: non ci si posiziona sopra', () => {
    const { work } = makeRepo();
    git(work, ['checkout', '-q', '-b', 'worker/dove-siamo-adesso']);
    for (const nome of ['main', 'master', 'refs/heads/main', 'origin/main', 'MAIN']) {
      const r = prepareBranch({ root: work, branch: nome });
      assert.equal(r.ok, false, `"${nome}" non deve essere accettato come ramo di lavoro`);
      assert.equal(r.kind, 'permanent', 'riprovare ogni 6 ore non aggiusta un ramo che non è un ramo di lavoro');
    }
    assert.equal(currentBranch(work), 'worker/dove-siamo-adesso',
      'e la directory non deve essere stata spostata mentre ci provava');
  });

  test('vale anche in creazione, e anche per la linea principale dichiarata dal chiamante', () => {
    const { work } = makeRepo();
    assert.equal(prepareBranch({ root: work, branch: 'main', create: true }).ok, false);
    assert.equal(prepareBranch({ root: work, branch: 'produzione', mainBranch: 'produzione' }).ok, false,
      'la linea principale è protetta comunque si chiami');
  });

  test('isProtectedBranch: i due nomi inchiodati non dipendono da cosa dichiara il chiamante', () => {
    assert.equal(isProtectedBranch('main'), true);
    assert.equal(isProtectedBranch('master'), true);
    assert.equal(isProtectedBranch('main', 'qualcosaltro'), true,
      'se qualcuno raccontasse una linea principale diversa, main resterebbe protetto');
    assert.equal(isProtectedBranch(''), true, 'nel dubbio è protetto');
    assert.equal(isProtectedBranch('worker/12-20260821T120000Z'), false);
    assert.equal(isProtectedBranch('claude/ridisegno-max'), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('C — identità e punti fermi', () => {
  test('identityVerdict boccia il branch sbagliato e la HEAD staccata', () => {
    assert.equal(identityVerdict('worker/x', 'worker/x').ok, true);
    assert.equal(identityVerdict('main', 'worker/x').ok, false,
      'è ESATTAMENTE il caso del 24 luglio: giudicare main invece del branch del lavoro');
    assert.equal(identityVerdict('HEAD', 'worker/x').ok, false);
    assert.equal(identityVerdict('', 'worker/x').ok, false);
    assert.equal(identityVerdict('qualsiasi', '').ok, true,
      'senza branch assegnato non c’è niente da confrontare (owner a mano, feedback fuori pipeline)');
  });

  test('checkDelivery guarda la directory VERA, non ciò che le viene detto', () => {
    const { work } = makeRepo();
    git(work, ['checkout', '-q', '-b', 'worker/vero']);
    assert.equal(checkDelivery(work, 'worker/vero').ok, true);
    assert.equal(checkDelivery(work, 'worker/altro').ok, false);
  });

  test('una transizione accettata lascia un punto fermo; identici non si duplicano', () => {
    let s = withCheckpoint({ id: 'x' }, 'aaa', 'new-work');
    assert.equal(lastCheckpoint(s), 'aaa');
    s = withCheckpoint(s, 'aaa', 'verifier');
    assert.equal(s.checkpoints.length, 1, 'verifier e secaudit non committano: nessun punto fermo nuovo');
    s = withCheckpoint(s, 'bbb', 'fixer');
    assert.equal(lastCheckpoint(s), 'bbb');
    assert.equal(s.checkpoints.length, 2);
  });

  test('i punti fermi sono cappati e conservano gli ULTIMI', () => {
    let s = {};
    for (let i = 0; i < CHECKPOINT_CAP + 5; i++) s = withCheckpoint(s, `sha${i}`, 'r');
    assert.equal(s.checkpoints.length, CHECKPOINT_CAP);
    assert.equal(lastCheckpoint(s), `sha${CHECKPOINT_CAP + 4}`);
  });

  test('il contatore dei rifiuti scala alla soglia e una transizione buona lo azzera', () => {
    let s = {};
    for (let i = 1; i < IDENTITY_REJECT_LIMIT; i++) {
      const b = bumpRejects(s); s = b.state;
      assert.equal(b.escalate, false, `sotto soglia (${i}) non si scala`);
    }
    const last = bumpRejects(s);
    assert.equal(last.escalate, true, 'alla soglia si smette di insistere e decide l’owner');
    assert.equal(clearRejects(last.state).identityRejects, undefined);
  });

  test('guardTransition RIFIUTA dal branch sbagliato e ACCETTA da quello giusto', () => {
    const { work } = makeRepo();
    const prev = process.env.FILO_DISPATCH_STATE_DIR;
    process.env.FILO_DISPATCH_STATE_DIR = resolve(work, '.state');
    try {
      writeBranchState(work, { id: 'f1', branch: 'worker/assegnato' });

      // La directory è su main: è il caso che ha prodotto il verdetto falso.
      const bad = guardTransition(work, 'f1');
      assert.equal(bad.ok, false, 'una consegna dall’albero sbagliato NON deve essere registrata');
      assert.equal(readBranchState(work, 'f1').identityRejects, 1, 'il rifiuto viene contato');

      git(work, ['checkout', '-q', '-b', 'worker/assegnato']);
      const good = guardTransition(work, 'f1');
      assert.equal(good.ok, true);
    } finally {
      if (prev === undefined) delete process.env.FILO_DISPATCH_STATE_DIR;
      else process.env.FILO_DISPATCH_STATE_DIR = prev;
    }
  });

  test('guardTransition scala all’owner al terzo rifiuto consecutivo', () => {
    const { work } = makeRepo();
    const prev = process.env.FILO_DISPATCH_STATE_DIR;
    process.env.FILO_DISPATCH_STATE_DIR = resolve(work, '.state');
    try {
      writeBranchState(work, { id: 'f2', branch: 'worker/assegnato' });
      let escalated = 0;
      let last;
      for (let i = 0; i < IDENTITY_REJECT_LIMIT; i++) {
        last = guardTransition(work, 'f2', { escalate: () => { escalated++; } });
      }
      assert.equal(escalated, 1, 'un ambiente disallineato deve smettere di girare a vuoto');
      assert.equal(last.escalated, true);
    } finally {
      if (prev === undefined) delete process.env.FILO_DISPATCH_STATE_DIR;
      else process.env.FILO_DISPATCH_STATE_DIR = prev;
    }
  });

  test('la nota di escalation è per l’owner: niente branch, SHA o nomi di file', () => {
    const n = escalationNote(3);
    assert.match(n, /decisione/i, 'deve dire chiaramente che serve una scelta sua');
    assert.doesNotMatch(n, /branch|checkout|SHA|commit|\.mjs|worker\//i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('D — l’interruzione torna all’ultimo punto fermo', () => {
  test('scarta SOLO il lavoro dell’istanza interrotta, non quello dei predecessori', () => {
    const { work } = makeRepo();
    const branch = 'worker/catena';
    git(work, ['checkout', '-q', '-b', branch]);

    // A consegna: questo è il punto fermo.
    commit(work, 'lavoro-di-A.txt', 'A\n');
    const checkpoint = git(work, ['rev-parse', 'HEAD']);
    git(work, ['push', '-q', 'origin', branch]);

    // C inizia a correggere e viene interrotto a metà.
    const monco = commit(work, 'meta-di-C.txt', 'C a metà\n');

    const r = prepareBranch({ root: work, branch, checkpoint });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, checkpoint, 'D riparte dal branch come l’aveva lasciato A');
    assert.equal(existsSync(resolve(work, 'lavoro-di-A.txt')), true, 'il lavoro di A NON si tocca');
    assert.equal(existsSync(resolve(work, 'meta-di-C.txt')), false, 'il frammento di C sparisce dalla scena');

    // Non distruggere: i commit scartati restano raggiungibili.
    assert.ok(r.discarded, 'i commit scartati vanno parcheggiati, non cancellati');
    assert.equal(git(work, ['rev-parse', r.discarded]), monco,
      'la traccia serve: questa spec esiste perché un branch del 24 luglio era ancora lì');
  });

  test('senza punti fermi il ripristino è totale (lavoro nuovo interrotto subito)', () => {
    const { work } = makeRepo();
    const branch = 'worker/nuovo';
    git(work, ['checkout', '-q', '-b', branch]);
    git(work, ['push', '-q', 'origin', branch]);
    const vuoto = git(work, ['rev-parse', 'HEAD']);
    commit(work, 'abbozzo.txt', 'niente di consegnato\n');

    const r = prepareBranch({ root: work, branch, checkpoint: null });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, vuoto, 'stessa regola, caso degenere: nessun punto fermo ⇒ da zero');
    assert.equal(existsSync(resolve(work, 'abbozzo.txt')), false);
  });

  test('ripulisce anche i file mai salvati (residui di script/build/test)', () => {
    const { work } = makeRepo();
    const branch = 'worker/residui';
    git(work, ['checkout', '-q', '-b', branch]);
    commit(work, 'consegnato.txt', 'ok\n');
    const checkpoint = git(work, ['rev-parse', 'HEAD']);
    git(work, ['push', '-q', 'origin', branch]);

    // L'auto-commit scatta sugli Edit/Write, non sui comandi: questo file resta
    // fuori da git e al checkout successivo verrebbe TRASPORTATO sul branch del
    // compito dopo, finendo nel diff che va al cancello di sicurezza.
    writeFileSync(resolve(work, 'residuo-di-uno-script.txt'), 'avanzo\n', 'utf8');

    const r = prepareBranch({ root: work, branch, checkpoint });
    assert.equal(r.ok, true, r.message);
    assert.equal(existsSync(resolve(work, 'residuo-di-uno-script.txt')), false,
      'gli avanzi di un feedback non devono diventare il diff di un altro');
    assert.equal(git(work, ['status', '--porcelain']), '', 'la directory resta pulita');
  });

  test('il nome del parcheggio è unico e riconducibile al branch', () => {
    const a = discardedBranchName('worker/x', Date.parse('2026-08-07T10:00:00Z'));
    const b = discardedBranchName('worker/x', Date.parse('2026-08-07T10:00:01Z'));
    assert.notEqual(a, b);
    assert.match(a, /^discarded\/worker\/x-/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('D — il sigillo di fine giro (#507): la consegna non è un moncone', () => {
  // Lo scenario dell'incidente, per intero: new-work si posiziona (punto fermo
  // = base), lavora, l'hook pusha, consegna via canale. Un punto fermo rimasto
  // alla base riportava il ramo lì e parcheggiava il lavoro su discarded/
  // (#502: 8 commit, 828 righe; #495).
  function scenaConsegna() {
    const { work, origin } = makeRepo();
    const id = 'feed507';
    const branch = 'worker/feed507-x';
    // Come nel repo vero: i marcatori di sessione sono esclusi da git (senza,
    // il `git add -A` del commit di prova li imbarcherebbe nel ramo).
    ensureSessionExcludes(work);
    git(work, ['checkout', '-q', '-b', branch]);
    const base = git(work, ['rev-parse', 'HEAD']);
    // Come positionOnBranch: punto fermo alla base, identità attesa scritta.
    writeBranchState(work, withCheckpoint({ id, branch }, base, 'new-work:checkout'));
    writeExpectation(work, { branch, id });
    // Il lavoro: commit + push (l'hook di salvataggio pusha sempre).
    const consegna = commit(work, 'lavoro.txt', 'fatto\n');
    git(work, ['push', '-q', 'origin', branch]);
    return { work, origin, id, branch, base, consegna };
  }

  test('anche senza sigillo la consegna spedita resta: un punto fermo più vecchio della punta è di un giro passato (D-207)', () => {
    const { work, id, branch, base, consegna } = scenaConsegna();
    const r = prepareBranch({ root: work, branch, checkpoint: lastCheckpoint(readBranchState(work, id)) });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, consegna, 'la punta pubblicata è l’ultima consegna: il guasto del #507 non torna');
    assert.equal(r.superato, base, 'il punto fermo lasciato si dice');
    assert.equal(r.discarded, null);
  });

  test('con il sigillo alla consegna il lavoro RESTA (la cura)', () => {
    const { work, id, branch, consegna } = scenaConsegna();
    const s = sealCurrentWork(work, { by: 'deliver:status' });
    assert.equal(s.sealed, true, s.why);
    assert.equal(s.id, id, 'l’id si ritrova da solo dall’identità attesa');
    assert.equal(s.sha, consegna);
    const r = prepareBranch({ root: work, branch, checkpoint: lastCheckpoint(readBranchState(work, id)) });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, consegna, 'il punto fermo sigillato È la consegna: niente da scartare');
    assert.equal(r.discarded, null);
  });

  test('il sigillo ritrova l’id anche senza identità attesa (dallo stato per branch)', () => {
    const { work, id, branch, consegna } = scenaConsegna();
    clearExpectation(work);
    assert.equal(findStateIdByBranch(work, branch), id);
    const s = sealCurrentWork(work, { by: 'release' });
    assert.equal(s.sealed, true, s.why);
    assert.equal(lastCheckpoint(readBranchState(work, id)), consegna);
  });

  test('il sigillo si rifiuta di scrivere dove non deve', () => {
    const { work, id } = scenaConsegna();
    // Stato che nomina un ALTRO branch: sigillare qui sposterebbe il punto
    // fermo di un lavoro diverso da quello che si sta consegnando.
    writeBranchState(work, { id, branch: 'worker/un-altro' });
    clearExpectation(work);
    assert.equal(sealCurrentWork(work, { id }).sealed, false);
    // Sulla linea principale non c'è niente da sigillare.
    git(work, ['checkout', '-q', 'main']);
    assert.equal(sealCurrentWork(work, {}).sealed, false);
  });

  test('la variante del 27/08: i commit fatti DOPO l’ultimo verdetto si salvano col sigillo al rilascio', () => {
    // Il verificatore sigilla il verdetto, poi fa un commit di pulizia: senza
    // il sigillo al rilascio, quel commit veniva scartato al giro dopo (e lo
    // scarto ripristinava pure i file che la pulizia toglieva).
    const { work, id, branch } = scenaConsegna();
    sealCurrentWork(work, { by: 'verifier:pass' });
    const pulizia = commit(work, 'pulizia.txt', 'tolto lo spec temporaneo\n');
    git(work, ['push', '-q', 'origin', branch]);
    const s = sealCurrentWork(work, { by: 'release' });
    assert.equal(s.sealed, true, s.why);
    const r = prepareBranch({ root: work, branch, checkpoint: lastCheckpoint(readBranchState(work, id)) });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, pulizia, 'la pulizia del verificatore non è un moncone da scartare');
    assert.equal(r.discarded, null);
  });

  test('un punto fermo antenato della punta pubblicata non riporta indietro né il ramo né origin', () => {
    const { work, origin, branch, base, consegna } = scenaConsegna();
    const r = prepareBranch({ root: work, branch, checkpoint: base });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.rewritten, null, 'una punta più avanti non è una riscrittura');
    assert.equal(r.head, consegna);
    assert.equal(git(origin, ['rev-parse', `refs/heads/${branch}`]), consegna, 'origin resta sull’ultima consegna');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('D — il ramo riscritto altrove (#1486): si riparte dalla punta pubblicata', () => {
  // Un riallineamento rifà il ramo su main e lo spinge forzando: il punto fermo di questa macchina è della storia
  // di prima. Ripartire da lì toglieva il riallineamento e i giri dopo, e la critica non si registrava più.
  function scenaRiscritta() {
    const { work, origin } = makeRepo();
    const branch = 'worker/riscritto';
    git(work, ['checkout', '-q', '-b', branch]);
    const vecchio = commit(work, 'lavoro.txt', 'giro 0\n');
    git(work, ['push', '-q', 'origin', branch]);
    const altrove = resolve(dirname(work), 'altrove');
    mkdirSync(altrove);
    git(altrove, ['clone', '-q', origin, '.']);
    commit(altrove, 'main-avanti.txt', 'main è andata avanti\n');
    git(altrove, ['push', '-q', 'origin', 'main']);
    git(altrove, ['checkout', '-q', '-b', branch, `origin/${branch}`]);
    git(altrove, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'rebase', '-q', 'main']);
    const nuovo = commit(altrove, 'giro1.txt', 'correzioni del giro 1\n');
    git(altrove, ['push', '-q', '--force', 'origin', branch]);
    assert.throws(() => git(work, ['merge-base', '--is-ancestor', vecchio, nuovo]), 'la scena deve essere una riscrittura');
    return { work, origin, branch, vecchio, nuovo };
  }

  test('ramo locale ancora sulla storia vecchia: si atterra sulla punta pubblicata', () => {
    const { work, origin, branch, vecchio, nuovo } = scenaRiscritta();
    const r = prepareBranch({ root: work, branch, checkpoint: vecchio });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, nuovo, 'il punto fermo locale è della storia di prima del riallineamento');
    assert.equal(r.rewritten, vecchio, 'la riscrittura si dice, con lo sha lasciato');
    assert.equal(existsSync(resolve(work, 'giro1.txt')), true, 'i commit dopo il riallineamento ci sono');
    assert.equal(existsSync(resolve(work, 'main-avanti.txt')), true, 'e c’è la base nuova');
    assert.equal(git(origin, ['rev-parse', `refs/heads/${branch}`]), nuovo, 'origin resta dov’era');
  });

  test('senza ramo locale (resta solo l’oggetto vecchio): origin NON viene riportato indietro', () => {
    const { work, origin, branch, vecchio, nuovo } = scenaRiscritta();
    git(work, ['checkout', '-q', 'main']);
    git(work, ['branch', '-q', '-D', branch]);
    assert.equal(git(work, ['cat-file', '-t', vecchio]), 'commit', 'l’oggetto vecchio deve esserci ancora');
    const r = prepareBranch({ root: work, branch, checkpoint: vecchio });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, nuovo);
    assert.equal(git(work, ['ls-remote', 'origin', `refs/heads/${branch}`]).split(/\s+/)[0], nuovo,
      'forzare origin al commit di prima del riallineamento annulla il lavoro di chi ha riallineato');
  });

  test('i commit locali sopra il punto vecchio non si perdono: restano parcheggiati', () => {
    const { work, branch, vecchio, nuovo } = scenaRiscritta();
    const monco = commit(work, 'meta.txt', 'lavoro a metà sulla storia vecchia\n');
    const r = prepareBranch({ root: work, branch, checkpoint: vecchio });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, nuovo);
    assert.ok(r.discarded, 'parcheggiati, non cancellati');
    assert.equal(git(work, ['rev-parse', r.discarded]), monco);
  });

  test('un punto fermo PIÙ AVANTI della punta pubblicata (spedizione fallita) resta il bersaglio', () => {
    const { work } = makeRepo();
    const branch = 'worker/non-spedito';
    git(work, ['checkout', '-q', '-b', branch]);
    commit(work, 'a.txt', 'spedito\n');
    git(work, ['push', '-q', 'origin', branch]);
    const sigillato = commit(work, 'b.txt', 'sigillato ma non spedito\n');
    const r = prepareBranch({ root: work, branch, checkpoint: sigillato });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.head, sigillato, 'origin indietro non è una riscrittura: il lavoro sigillato non si scarta');
    assert.equal(r.rewritten, null);
    assert.equal(r.discarded, null);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('B — l’identità attesa esposta alla guardia', () => {
  test('scritta alla consegna del lavoro, cancellata dopo', () => {
    const { work } = makeRepo();
    assert.equal(readExpectation(work), null, 'senza attesa la guardia è inerte (sessioni locali dell’owner)');
    writeExpectation(work, { branch: 'worker/atteso', id: 'f9' });
    assert.equal(readExpectation(work).branch, 'worker/atteso');
    clearExpectation(work);
    assert.equal(readExpectation(work), null,
      'dopo la consegna cambiare branch è legittimo: l’attesa va tolta');
  });

  test('la guardia ferma l’istanza sul branch sbagliato e la lascia passare su quello giusto', () => {
    const { work } = makeRepo();
    const hook = resolve(ROOT, '.claude', 'hooks', 'branch-guard.sh');
    const run = () => {
      try {
        execFileSync('bash', [hook], {
          cwd: work, encoding: 'utf8',
          env: { ...process.env, CLAUDE_PROJECT_DIR: work },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { code: 0, err: '' };
      } catch (e) { return { code: e.status, err: `${e.stderr || ''}` }; }
    };

    assert.equal(run().code, 0, 'senza file di attesa non deve bloccare NULLA');

    git(work, ['checkout', '-q', '-b', 'worker/atteso']);
    writeExpectation(work, { branch: 'worker/atteso', id: 'f9' });
    assert.equal(run().code, 0, 'sul branch giusto passa');

    git(work, ['checkout', '-q', 'main']);
    const bad = run();
    assert.equal(bad.code, 2, 'exit 2 = blocca e riporta il messaggio all’istanza');
    assert.match(bad.err, /worker\/atteso/, 'il messaggio deve dire dove tornare');
  });

  // Il ruolo che riallinea chiede il rebase, e durante un rebase la cartella è staccata per forza:
  // la guardia deve dire di finirlo, non intimare l'alt; registrare resta rifiutato fino alla fine.
  function rebaseInterrotto(ramo, { worktree = false } = {}) {
    const repo = makeRepo();
    git(repo.work, ['checkout', '-q', '-b', ramo]);
    commit(repo.work, 'c.txt', 'dal ramo\n');
    git(repo.work, ['checkout', '-q', 'main']);
    commit(repo.work, 'c.txt', 'da main\n');
    let work = repo.work;
    if (worktree) {
      // In un worktree `.git` è un file: la cartella del rebase la sa solo git.
      work = resolve(repo.base, 'wt');
      git(repo.work, ['worktree', 'add', '-q', work, ramo]);
    } else {
      git(work, ['checkout', '-q', ramo]);
    }
    try {
      execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'rebase', 'main'], {
        cwd: work, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_EDITOR: 'true' },
      });
      assert.fail('premessa: il rebase doveva fermarsi sul conflitto');
    } catch (e) { if (e.code === 'ERR_ASSERTION') throw e; }
    assert.equal(currentBranch(work), '', 'premessa: durante il rebase la cartella è staccata');
    return work;
  }
  const guardia = (work) => {
    try {
      const out = execFileSync('bash', [resolve(ROOT, '.claude', 'hooks', 'branch-guard.sh')], {
        cwd: work, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: work }, stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { code: 0, out, err: '' };
    } catch (e) { return { code: e.status, out: `${e.stdout || ''}`, err: `${e.stderr || ''}` }; }
  };

  test('rebase in corso del ramo assegnato: la guardia dice di finirlo, non di fermarsi', () => {
    const work = rebaseInterrotto('worker/atteso');
    writeExpectation(work, { branch: 'worker/atteso', id: 'f9' });
    const r = guardia(work);
    assert.equal(r.code, 0, `non è una deriva: ${r.err}`);
    assert.doesNotMatch(r.err + r.out, /FERMATI/);
    const ctx = JSON.parse(r.out).hookSpecificOutput;
    assert.equal(ctx.hookEventName, 'PostToolUse');
    assert.match(ctx.additionalContext, /Rebase del ramo 'worker\/atteso' in corso/);
    assert.match(ctx.additionalContext, /git rebase --continue/);
    assert.match(ctx.additionalContext, /PRIMA di registrare/);

    const v = checkDelivery(work, 'worker/atteso');
    assert.equal(v.ok, false, 'registrare durante il rebase resta vietato');
    assert.match(v.reason, /rebase in corso del ramo "worker\/atteso"/);
    assert.match(v.reason, /git rebase --continue/);
  });

  test('rebase in corso in un worktree: la guardia lo riconosce lo stesso', () => {
    const work = rebaseInterrotto('worker/atteso', { worktree: true });
    writeExpectation(work, { branch: 'worker/atteso', id: 'f9' });
    const r = guardia(work);
    assert.equal(r.code, 0, r.err);
    assert.match(JSON.parse(r.out).hookSpecificOutput.additionalContext, /in corso/);
    assert.match(checkDelivery(work, 'worker/atteso').reason, /rebase in corso/);
  });

  test('rebase in corso di un ALTRO ramo: resta una deriva, la guardia ferma', () => {
    const work = rebaseInterrotto('worker/altro');
    writeExpectation(work, { branch: 'worker/atteso', id: 'f9' });
    const r = guardia(work);
    assert.equal(r.code, 2);
    assert.match(r.err, /FERMATI/);
  });

  const conStato = (work, fn) => {
    const prev = process.env.FILO_DISPATCH_STATE_DIR;
    process.env.FILO_DISPATCH_STATE_DIR = resolve(work, '..', 'stato-rebase');
    try { return fn(process.env.FILO_DISPATCH_STATE_DIR); } finally {
      if (prev === undefined) delete process.env.FILO_DISPATCH_STATE_DIR;
      else process.env.FILO_DISPATCH_STATE_DIR = prev;
    }
  };

  test('registrare durante il rebase del ramo assegnato: rifiutato senza contarlo come deriva', () => {
    const work = rebaseInterrotto('worker/atteso');
    conStato(work, () => {
      writeBranchState(work, { id: 'f10', branch: 'worker/atteso' });
      let escalated = 0;
      for (let i = 0; i < IDENTITY_REJECT_LIMIT + 1; i++) {
        const g = guardTransition(work, 'f10', { escalate: () => { escalated++; } });
        assert.equal(g.ok, false, 'registrare durante il rebase resta vietato');
        assert.equal(g.rebase, true);
        assert.match(g.message, /git rebase --continue/);
      }
      assert.equal(escalated, 0, 'finire il rebase non è una deriva: il lavoro non va sospeso');
      assert.equal(readBranchState(work, 'f10').identityRejects, undefined);
    });
  });

  test('registrare durante il rebase di un ALTRO ramo: deriva, contata come le altre', () => {
    const work = rebaseInterrotto('worker/altro');
    conStato(work, () => {
      writeBranchState(work, { id: 'f11', branch: 'worker/atteso' });
      const g = guardTransition(work, 'f11');
      assert.equal(g.ok, false);
      assert.notEqual(g.rebase, true);
      assert.match(g.message, /un altro ramo \("worker\/altro"\)/);
      assert.equal(readBranchState(work, 'f11').identityRejects, 1);
    });
  });

  test('la riga di comando, durante il rebase del ramo assegnato, dà un invito solo: finisci e rilancia', () => {
    const work = rebaseInterrotto('worker/atteso');
    conStato(work, (stato) => {
      writeBranchState(work, { id: 'f12', branch: 'worker/atteso' });
      const env = { ...process.env, FILO_REPO_ROOT: work, FILO_DISPATCH_STATE_DIR: stato, FILO_NO_BEAT: '1' };
      delete env.FILO_ROUTINE_TICKET;
      let r;
      try {
        execFileSync(process.execPath, [resolve(ROOT, 'scripts', 'dispatch.mjs'), '--record-fixed', 'f12',
          'Riallineato il ramo sopra main, risolto il conflitto nel file c, nessun altro cambiamento in questo giro.', '--motivo', 'conflitto: c'],
        { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });
        assert.fail('durante il rebase la consegna deve essere rifiutata');
      } catch (e) {
        if (e.code === 'ERR_ASSERTION') throw e;
        r = { code: e.status, err: `${e.stderr || ''}` };
      }
      assert.equal(r.code, 1, 'non è il codice del canale giù (3) né del rifiuto del server (4)');
      assert.match(r.err, /rebase in corso del ramo "worker\/atteso"/);
      assert.match(r.err, /rilancia lo stesso comando/);
      assert.doesNotMatch(r.err, /fermati|non corrisponde al branch|guasto identit/i);
    });
  });

  test('l’attesa scritta per un’altra directory non blocca questa', () => {
    const { work } = makeRepo();
    const hook = resolve(ROOT, '.claude', 'hooks', 'branch-guard.sh');
    mkdirSync(resolve(work, '.claude'), { recursive: true });
    writeFileSync(expectationFile(work),
      JSON.stringify({ branch: 'worker/altrove', id: 'f', root: resolve(work, 'nope') }), 'utf8');
    try {
      execFileSync('bash', [hook], {
        cwd: work, encoding: 'utf8',
        env: { ...process.env, CLAUDE_PROJECT_DIR: work },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      assert.fail(`non deve bloccare un’altra directory (exit ${e.status})`);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('E — un guasto non si traveste da giornata tranquilla', () => {
  // La distinzione "coda vuota ≠ coda illeggibile" (incidente #310+) vive nel
  // SERVER dal ridisegno (docs/SPEC-RIDISEGNO-MAX.md §1): la coda si legge solo là,
  // functions/src/routine/queue.js + select.js. Qui resta il presidio locale.
  test('dispatch senza biglietto dichiara il guasto invece di scegliere da sé', () => {
    const src = readFileSync(resolve(ROOT, 'scripts', 'dispatch.mjs'), 'utf8');
    assert.match(src, /routineFault/, 'i guasti si dichiarano con la loro specie, non si inghiottono');
    assert.match(src, /nessun biglietto/, 'senza biglietto non si lavora: nessun cammino alternativo');
    assert.ok(!src.includes('next-feedback'),
      'la scelta locale del lavoro è smontata: se riappare, la chiave della coda torna su questa macchina');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('F — i marcatori di sessione sopravvivono ai rami vecchi (incidente #444)', () => {
  // Il 25 agosto il checkout di un ramo del 22 ha spazzato il marcatore del
  // battito, nato il 23: la lista di esclusione che viaggia col ramo è vecchia
  // quanto il ramo. La cura è `info/exclude`, che vale su ogni ramo e non
  // viaggia mai in un commit — così né la pulizia né il salvataggio automatico
  // vedono i marcatori, qualunque sia l'età del ramo checkoutato.

  test('ensureSessionExcludes: scrive le esclusioni una volta sola (idempotente)', () => {
    const { work } = makeRepo();
    assert.equal(ensureSessionExcludes(work), true);
    const f = resolve(work, '.git', 'info', 'exclude');
    const primo = readFileSync(f, 'utf8');
    for (const m of SESSION_MARKERS) {
      assert.ok(primo.includes(m), `info/exclude deve elencare ${m}`);
    }
    assert.equal(ensureSessionExcludes(work), true);
    assert.equal(readFileSync(f, 'utf8'), primo, 'una seconda chiamata non deve duplicare niente');
  });

  test('prepareBranch verso un ramo più vecchio dei marcatori NON li spazza e NON li consegna a git', () => {
    const { work } = makeRepo();
    // Il ramo "vecchio": la sua lista di esclusione conosce il promemoria del
    // biglietto ma NON il marcatore del battito (nato dopo) — è la scena del
    // 25 agosto, ricostruita.
    git(work, ['checkout', '-q', '-b', 'worker/vecchio']);
    writeFileSync(resolve(work, '.gitignore'), '.claude/routine-ticket.json\n', 'utf8');
    git(work, ['add', '-A']);
    git(work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'ramo vecchio']);
    git(work, ['push', '-q', 'origin', 'worker/vecchio']);
    git(work, ['checkout', '-q', 'main']);

    // I marcatori del giro in corso, scritti prima del cambio di ramo.
    mkdirSync(resolve(work, '.claude'), { recursive: true });
    writeFileSync(resolve(work, '.claude', 'routine-ticket.json'), '{"ticket":"vivo"}\n', 'utf8');
    writeFileSync(resolve(work, '.claude', 'routine-beat.json'), '{"pid":1,"ticket":"vivo"}\n', 'utf8');

    const r = prepareBranch({ root: work, branch: 'worker/vecchio' });
    assert.equal(r.ok, true, r.message);
    // Senza il fix qui il marcatore del battito è sparito (la pulizia lo vedeva
    // come file estraneo): questo assert era rosso.
    assert.ok(existsSync(resolve(work, '.claude', 'routine-beat.json')),
      'il marcatore del battito deve sopravvivere anche su un ramo che non lo conosce');
    assert.ok(existsSync(resolve(work, '.claude', 'routine-ticket.json')),
      'il promemoria del biglietto deve sopravvivere');
    // E il salvataggio automatico non deve vederli: un marcatore committato è
    // un biglietto pubblicato sul repo.
    const status = git(work, ['status', '--porcelain']);
    assert.ok(!status.includes('routine-beat.json') && !status.includes('routine-ticket.json'),
      `i marcatori non devono comparire a git status (visti: ${status || 'niente'})`);
  });
});
