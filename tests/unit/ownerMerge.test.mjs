// Chiedere al server di fondere.
//
// Da qui passa la chiusura del buco del push diretto: `npm run finish` non
// scrive più su main, lo CHIEDE. Quello che resta di delicato in locale è la
// traduzione della risposta: se un blocco dei controlli sembrasse un guasto di
// rete, o se un esito qualsiasi uscisse con codice zero, si tornerebbe a
// credere pubblicato un lavoro che non è mai arrivato da nessuna parte.
//
// I casi qui sotto sono tutti reali: il server che non è ancora stato
// rideployato, il ramo che cambia mentre si chiude, la credenziale mancante da
// una parte o dall'altra.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  classifyOwnerMerge,
  messageForOwnerMerge,
  exitCodeForOwnerMerge,
  askServerMerge,
  statoDellaRichiesta,
  richiestaForseInAttesa,
  DOVE_SI_APPROVA,
} from '../../scripts/lib/owner-merge.mjs';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
createRequire(import.meta.url)(join(RADICE, 'src', 'shared', 'feedbackStatus.js'));
createRequire(import.meta.url)(join(RADICE, 'src', 'shared', 'manageReview.js'));
const MR = globalThis.SN_MANAGE_REVIEW;

const risposta = (result) => ({ result });

describe('leggere la risposta del server', () => {
  test('fuso: l’esito porta con sé lo sha del commit di fusione', () => {
    const r = classifyOwnerMerge(200, risposta({ ok: true, result: 'merged', sha: 'abc123def456' }));
    assert.deepEqual(r, { outcome: 'merged', sha: 'abc123def456' });
  });

  test('bloccato dai controlli: si conserva COSA ha bloccato, o non si sa cosa guardare', () => {
    const r = classifyOwnerMerge(200, risposta({ ok: true, result: 'blocked', reason: 'guard_the_guards: firestore.rules' }));
    assert.equal(r.outcome, 'blocked');
    assert.match(r.reason, /firestore\.rules/);
  });

  test('bloccato: si porta dietro la richiesta aperta dal server (o il fatto che non c’è)', () => {
    const con = classifyOwnerMerge(200, risposta({ ok: true, result: 'blocked', reason: 'x', requestId: 'ab12cd34ef56ab12cd34ef56' }));
    assert.equal(con.requestId, 'ab12cd34ef56ab12cd34ef56');
    const senza = classifyOwnerMerge(200, risposta({ ok: true, result: 'blocked', reason: 'x' }));
    assert.equal(senza.requestId, '');
  });

  test('conflitto e ramo cambiato sono esiti DIVERSI: portano a due gesti diversi', () => {
    assert.equal(classifyOwnerMerge(200, risposta({ ok: true, result: 'conflict' })).outcome, 'conflict');
    const stale = classifyOwnerMerge(200, risposta({ ok: true, result: 'stale', headSha: 'ff00ff00' }));
    assert.equal(stale.outcome, 'stale');
    assert.equal(stale.headSha, 'ff00ff00');
  });

  test('il server senza credenziale per scrivere non è il server irraggiungibile', () => {
    assert.equal(classifyOwnerMerge(200, risposta({ ok: false, reason: 'github_no_token' })).outcome, 'no_credential');
    assert.equal(classifyOwnerMerge(200, risposta({ ok: false, reason: 'github_unreachable' })).outcome, 'unreachable');
    assert.equal(classifyOwnerMerge(200, risposta({ ok: false, reason: 'github_503' })).outcome, 'unreachable');
    assert.equal(classifyOwnerMerge(200, risposta({ ok: false, reason: 'github_no_installation' })).outcome, 'fault');
  });

  test('funzione non ancora deployata (404): si dice, invece di far cercare a caso', () => {
    assert.equal(classifyOwnerMerge(404, { error: { message: 'Not Found' } }).outcome, 'not_deployed');
  });

  test('non riconosciuto come proprietario vs richiesta sbagliata', () => {
    assert.equal(classifyOwnerMerge(403, { error: { message: 'Riservato al proprietario.' } }).outcome, 'denied');
    assert.equal(classifyOwnerMerge(401, {}).outcome, 'denied');
    const rifiutata = classifyOwnerMerge(400, { error: { message: 'ramo non fondibile: "main"' } });
    assert.equal(rifiutata.outcome, 'rejected');
    assert.match(rifiutata.reason, /main/);
  });

  test('rete morta o server in errore → irraggiungibile, mai un silenzio che sembra un sì', () => {
    assert.equal(classifyOwnerMerge(0, {}).outcome, 'unreachable');
    assert.equal(classifyOwnerMerge(500, {}).outcome, 'unreachable');
  });

  test('una risposta che non si capisce NON è una fusione', () => {
    assert.equal(classifyOwnerMerge(200, {}).outcome, 'fault');
    assert.equal(classifyOwnerMerge(200, risposta({ ok: true, result: 'boh' })).outcome, 'fault');
    assert.equal(classifyOwnerMerge(200, null).outcome, 'fault');
  });
});

describe('come si chiude il comando', () => {
  test('esce con zero SOLO se il codice è arrivato su main', () => {
    assert.equal(exitCodeForOwnerMerge({ outcome: 'merged' }), 0);
    for (const outcome of [
      'blocked', 'conflict', 'stale', 'no_credential', 'not_deployed',
      'denied', 'rejected', 'unreachable', 'fault', 'no_owner_credential', undefined,
    ]) {
      assert.notEqual(exitCodeForOwnerMerge({ outcome }), 0,
        `"${outcome}" non è una pubblicazione: uscire con zero direbbe il contrario`);
    }
  });

  test('gli esiti che l’owner deve distinguere hanno codici distinti', () => {
    const codici = ['blocked', 'conflict', 'stale'].map((outcome) => exitCodeForOwnerMerge({ outcome }));
    assert.equal(new Set(codici).size, 3);
  });
});

describe('cosa legge l’owner', () => {
  test('ogni esito dice cosa fare adesso, senza gergo', () => {
    const atteso = {
      merged: /fuso su main/i,
      blocked: /BLOCCAT/,
      conflict: /pull --rebase origin main/,
      stale: /rilancia/i,
      no_credential: /Nessuna fusione/i,
      not_deployed: /rideploy/i,
      denied: /admin-login/,
      no_owner_credential: /admin-login/,
      unreachable: /riprova/i,
      fault: /Nessuna fusione/i,
    };
    for (const [outcome, re] of Object.entries(atteso)) {
      const msg = messageForOwnerMerge({ outcome, reason: 'motivo', sha: 'abcdef1234', headSha: 'ff00ff00' }, 'claude/x');
      assert.match(msg, re, `l’esito "${outcome}" non dice all’owner cosa sta succedendo`);
    }
  });

  test('un controllo che non si è letto dice cosa è successo e di rilanciare, non un codice (#3735)', () => {
    for (const reason of ['l5_illeggibile', 'l5_threw']) {
      const r = classifyOwnerMerge(200, risposta({ ok: false, reason, detail: 'il controllo automatico non ha dato un esito: si rifà da solo' }));
      assert.equal(r.outcome, 'fault');
      const msg = messageForOwnerMerge(r, 'claude/x');
      assert.match(msg, /controllo automatico sulle modifiche non ha dato un esito leggibile/);
      assert.match(msg, /Rilancia npm run finish/);
      assert.match(msg, /Nessuna fusione/);
      assert.doesNotMatch(msg, /l5_|da solo/, 'né il codice interno, né un «si rifà da solo» che qui non vale');
    }
  });

  test('un guasto porta la frase del server intera, col codice in coda', () => {
    const detail = `la pratica del lavoro non si legge: ${'x'.repeat(280)} fine`;
    const msg = messageForOwnerMerge(classifyOwnerMerge(200, risposta({ ok: false, reason: 'feedback_inesistente', detail })), 'claude/x');
    assert.ok(msg.includes(`${detail} (feedback_inesistente). Nessuna fusione`), msg);
    // Un server che manda il solo codice: com'era.
    assert.match(messageForOwnerMerge(classifyOwnerMerge(200, risposta({ ok: false, reason: 'boh' })), 'claude/x'), /non riuscita: boh\. Nessuna/);
  });

  test('bloccato con richiesta aperta: dice DOVE approvarla, non "decidi tu"', () => {
    // Il lavoro locale tocca le aree protette quasi sempre. Un messaggio che si
    // ferma al blocco lascia chi legge senza nessuna mossa possibile: su main,
    // da questa macchina, non scrive più nessuno.
    const msg = messageForOwnerMerge(
      { outcome: 'blocked', reason: 'guard_the_guards: firestore.rules', requestId: 'ab12cd34ef56ab12cd34ef56', requestState: 'pending' },
      'claude/x'
    );
    assert.match(msg, /in attesa/i);
    // Un'indicazione sbagliata è peggio di nessuna: l'avviso in cima ai Ricevuti
    // non c'è più dal 2026-09-13, e l'owner lo ha cercato lì per niente (#761).
    // Che la richiesta stia davvero in Automazioni lo prova il test qui sotto.
    assert.match(msg, /in Gestione → Automazioni/);
    assert.doesNotMatch(msg, /Ricevuti|avviso|prima schermata|in cima alla home/i);
    // Quanto dura si dice QUI: è l'unico posto dove l'owner sta guardando nel
    // momento in cui la richiesta nasce, e sapere se deve correre o no cambia
    // cosa fa dopo. Una settimana (decisione owner 2026-08-28): l'approvazione
    // non deve essere un appuntamento quotidiano.
    assert.match(msg, /7 giorni/);
    assert.doesNotMatch(msg, /24 ore|mezz'ora|mezz’ora/);
    // E che una pagina già aperta se ne accorge da sola: senza questa riga
    // l'owner chiude e riapre una scheda per far comparire l'avviso.
    assert.match(msg, /già apert/i);
    // Il giorno che Filo non si apre, la strada che resta si legge qui (#489).
    assert.ok(msg.includes('https://filo-8b9cb.web.app'), msg);
  });

  test('il posto che il messaggio nomina è quello dove Gestione disegna la richiesta del lavoro locale (#761)', () => {
    // La richiesta come la apre il server per `npm run finish`: senza numero né id della pratica, anche con --feedback.
    const req = { id: 'ab12cd34ef56ab12cd34ef56', branch: 'claude/x', sha: 'f'.repeat(40), who: 'owner', trips: [], origin: 'locale' };
    const pratica = { _id: 'pratica908', seq: 908, subSeq: 0, status: 'working', localOnly: true };
    assert.deepEqual(MR.fusioniSenzaFeedback([req], [pratica]), [req], 'senza pratica non ha una scheda nei Ricevuti');
    const html = readFileSync(join(RADICE, 'src', 'pages', 'manage', 'manage.html'), 'utf8');
    const inizio = html.indexOf('data-panel="automation"');
    assert.ok(inizio > 0, 'la scheda Automazioni non c’è più');
    const fine = html.indexOf('data-panel=', inizio + 1);
    const pannello = html.slice(inizio, fine > 0 ? fine : undefined);
    const orfane = pannello.indexOf('id="mgMergeApprovalsOrphans"');
    assert.ok(orfane > 0, 'le richieste senza pratica non stanno più in Automazioni: va cambiato DOVE_SI_APPROVA');
    assert.ok(orfane < pannello.indexOf('mg-auto-main'), 'non sono più in cima alla scheda');
    const pannelli = readFileSync(join(RADICE, 'src', 'shared', 'pannelliApp.js'), 'utf8');
    assert.match(pannelli, /\bautomation\b[^\n]*'Automazioni'/);
    assert.equal(DOVE_SI_APPROVA, 'Gestione → Automazioni');
  });

  test('bloccato SENZA richiesta: non promette un avviso che non comparirà mai', () => {
    const msg = messageForOwnerMerge({ outcome: 'blocked', reason: 'x' }, 'claude/x');
    assert.doesNotMatch(msg, /approvala da Filo/i);
    assert.match(msg, /non comparirà niente|non sono riuscito/i);
  });

  test('un esito diverso da "fuso" non dice mai che è stato pubblicato', () => {
    for (const outcome of ['blocked', 'conflict', 'stale', 'unreachable', 'fault', 'no_credential']) {
      const msg = messageForOwnerMerge({ outcome }, 'claude/x');
      assert.ok(msg.startsWith('✗'), `"${outcome}" deve leggersi come un no a colpo d’occhio`);
    }
  });
});

describe('la chiamata al server', () => {
  const RAMO = 'claude/ridisegno-max';
  const SHA = 'a'.repeat(40);

  test('manda ramo e sha nella forma che il server si aspetta, col biglietto d’identità', async () => {
    process.env.FILO_ADMIN_REFRESH_TOKEN = 'refresh-finto';
    const visto = [];
    const fetchImpl = async (url, opts) => {
      visto.push({ url, opts });
      // Prima chiamata: lo scambio del refresh token con un token d'accesso.
      if (String(url).includes('securetoken')) {
        return { ok: true, status: 200, json: async () => ({ id_token: 'id-finto' }), text: async () => '' };
      }
      return { status: 200, text: async () => JSON.stringify({ result: { ok: true, result: 'merged', sha: 'deadbeef' } }) };
    };
    // Il minting del token passa dal fetch globale: lo si sostituisce per il
    // tempo del test (nessuna rete, nessuna credenziale vera).
    const vero = globalThis.fetch;
    globalThis.fetch = fetchImpl;
    try {
      const r = await askServerMerge({ branch: RAMO, sha: SHA, fetchImpl, url: 'https://esempio/ownerMerge' });
      assert.deepEqual(r, { outcome: 'merged', sha: 'deadbeef' });
    } finally {
      globalThis.fetch = vero;
      delete process.env.FILO_ADMIN_REFRESH_TOKEN;
    }

    const chiamata = visto.find((v) => String(v.url).includes('ownerMerge'));
    assert.ok(chiamata, 'la richiesta di fusione deve partire');
    assert.equal(chiamata.opts.headers.Authorization, 'Bearer id-finto');
    assert.deepEqual(JSON.parse(chiamata.opts.body), { data: { branch: RAMO, sha: SHA } });
  });

  test('server irraggiungibile: esito dichiarato, nessuna eccezione che risale', async () => {
    process.env.FILO_ADMIN_REFRESH_TOKEN = 'refresh-finto';
    const vero = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ id_token: 'id-finto' }), text: async () => '' });
    try {
      const r = await askServerMerge({
        branch: RAMO,
        sha: SHA,
        url: 'https://esempio/ownerMerge',
        fetchImpl: async () => { throw new Error('ENOTFOUND'); },
      });
      assert.equal(r.outcome, 'unreachable');
      assert.notEqual(exitCodeForOwnerMerge(r), 0);
    } finally {
      globalThis.fetch = vero;
      delete process.env.FILO_ADMIN_REFRESH_TOKEN;
    }
  });
});

// Risposta VERA di runOwnerMerge (filo-security, giroLocale di test/lavori-locali-908.test.js):
// se la forma cambia là, va ricopiata qui, o il finish smette di dire cosa è successo alla pratica.
const BLOCCO = { gate: 'guard_the_guards', label: 'Tocca aree protette (guardie, regole del database, chiavi, automatismi)', detail: 'firestore.rules' };
const RISPOSTA_908 = {
  ok: true, result: 'merged', sha: 'c'.repeat(40),
  local: { feedbackId: 'fid908', eligible: true, num: '#908', skippedL5: true, record: 'traccia-1', closed: true, blocks: [BLOCCO] },
};
const NON_AMMESSA = { feedbackId: 'fid908', eligible: false, reason: 'mittente_non_provato', detail: 'il feedback non porta la prova del mittente (senderProof admin)' };

describe('la pratica del lavoro locale (#908)', () => {
  test('fuso saltando L5, risposta vera del server: L5 saltato, blocchi registrati, pratica chiusa', () => {
    const r = classifyOwnerMerge(200, risposta(RISPOSTA_908));
    assert.equal(r.outcome, 'merged');
    assert.equal(r.skippedL5, true);
    assert.deepEqual(r.blocks, [BLOCCO]);
    assert.equal(r.closed, true);
    const msg = messageForOwnerMerge(r, 'claude/x', { feedbackId: 'fid908' });
    assert.match(msg, /^✓/);
    assert.match(msg, /L5 saltato.*#908/, 'il numero arriva dal server anche senza quello del finish');
    assert.match(msg, /Blocchi registrati \(1\)[^\n]*\n\s+· Tocca aree protette .*: firestore\.rules/);
    assert.match(msg, /Pratica #908 chiusa/);
    assert.doesNotMatch(msg, /NON si è registrata/);
    assert.equal(exitCodeForOwnerMerge(r), 0);
  });

  // D-101 (#1139.2): il lavoro fidato salta L5 anche sulla catena di pubblicazione; un fermo qui vuole una decisione nuova.
  test('lavoro fidato che tocca la catena di pubblicazione: blocco registrato, fusione fatta senza il sì', () => {
    const catena = { gate: 'guard_the_guards', label: 'Tocca aree protette (guardie, regole del database, chiavi, automatismi)', detail: 'scripts/release-bump.mjs, scripts/gen-feedback-keys.mjs, .github/workflows/release.yml' };
    const corpo = { ...RISPOSTA_908, local: { ...RISPOSTA_908.local, fidato: true, blocks: [catena] } };
    const r = classifyOwnerMerge(200, risposta(corpo));
    assert.equal(r.outcome, 'merged');
    assert.equal(r.skippedL5, true);
    assert.equal(r.fidato, true);
    assert.equal(exitCodeForOwnerMerge(r), 0);
    assert.equal(richiestaForseInAttesa(r), false);
    const msg = messageForOwnerMerge(r, 'claude/x', { feedbackId: 'fid908' });
    assert.match(msg, /^✓/);
    assert.match(msg, /L5 saltato: lavoro locale di #908, lavoro fidato/);
    assert.match(msg, /Blocchi registrati \(1\)[^\n]*\n\s+· Tocca aree protette .*release-bump\.mjs.*release\.yml/);
    assert.doesNotMatch(msg, /aspetta il tuo sì|BLOCCATA/);
  });

  test('blocchi col solo nome, o con un elenco lunghissimo: si stampano, e un taglio si dichiara', () => {
    const lungo = Array.from({ length: 400 }, (_, i) => `src/file-${i}.js`).join(', ');
    const corpo = { ...RISPOSTA_908, local: { ...RISPOSTA_908.local, blocks: ['new_dependency', { ...BLOCCO, detail: lungo }] } };
    const msg = messageForOwnerMerge(classifyOwnerMerge(200, risposta(corpo)), 'claude/x', {});
    assert.match(msg, /· new_dependency\n/);
    assert.match(msg, /src\/file-0\.js.*… \(elenco intero nella nota della pratica\)/);
  });

  test('fuso ma la pratica non si è chiusa: si dice, con il comando per chiuderla', () => {
    const corpo = { ...RISPOSTA_908, local: { ...RISPOSTA_908.local, closed: false } };
    const msg = messageForOwnerMerge(classifyOwnerMerge(200, risposta(corpo)), 'claude/x', { feedbackId: 'fid908', feedbackNum: 908 });
    assert.match(msg, /La pratica #908 NON si è chiusa\. Chiudila a mano: npm run feedback -- fid908 done .* --come-routine/);
  });

  test('fuso con blocchi ma senza traccia: si dice che l’elenco non è in Automazioni', () => {
    const corpo = { ...RISPOSTA_908, local: { ...RISPOSTA_908.local, record: '' } };
    const msg = messageForOwnerMerge(classifyOwnerMerge(200, risposta(corpo)), 'claude/x', { feedbackNum: 908 });
    assert.match(msg, /traccia dei blocchi NON si è registrata/);
  });

  test('fuso con L5 pulito: niente riga su L5, la pratica chiusa sì', () => {
    const corpo = { ...RISPOSTA_908, local: { feedbackId: 'fid908', eligible: true, num: '#908', skippedL5: false, record: '', closed: true } };
    const msg = messageForOwnerMerge(classifyOwnerMerge(200, risposta(corpo)), 'claude/x', {});
    assert.doesNotMatch(msg, /L5 saltato/);
    assert.match(msg, /Pratica #908 chiusa/);
  });

  test('fuso con L5 pulito ma pratica non ammessa: resta aperta, e si dice perché', () => {
    const corpo = { ok: true, result: 'merged', sha: 'd'.repeat(40), local: NON_AMMESSA };
    const msg = messageForOwnerMerge(classifyOwnerMerge(200, risposta(corpo)), 'claude/x', { feedbackId: 'fid908', feedbackNum: 908 });
    assert.match(msg, /^✓/);
    assert.match(msg, /Pratica #908 non chiusa: il feedback non porta la prova del mittente/);
    assert.match(msg, /npm run feedback -- fid908 done/);
  });

  test('bloccato con la pratica, risposta vera del server: dice perché L5 non è stato saltato, e aspetta il sì senza parlare di muri', () => {
    const corpo = { ok: true, result: 'blocked', reason: 'x', trips: [{ gate: 'guard_the_guards', detail: 'firestore.rules' }], requestId: 'richiesta-1', local: NON_AMMESSA };
    const r = classifyOwnerMerge(200, risposta(corpo));
    assert.equal(r.localReason, 'mittente_non_provato');
    const msg = messageForOwnerMerge(r, 'claude/x', { feedbackId: 'fid908' });
    assert.match(msg, /L5 non è stato saltato: il feedback non porta la prova/);
    assert.match(msg, /aspetta il tuo sì/);
    assert.doesNotMatch(msg, /non si aggirano|da qui non|unica strada/);
  });

  test('bloccato senza pratica: ricorda come legarla', () => {
    const msg = messageForOwnerMerge({ outcome: 'blocked', reason: 'x', requestId: 'ab12' }, 'claude/x');
    assert.match(msg, /--feedback/);
  });

  test('la domanda porta feedbackId solo quando c’è', async () => {
    process.env.FILO_ADMIN_REFRESH_TOKEN = 'refresh-finto';
    const corpi = [];
    const vero = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ id_token: 'id-finto' }), text: async () => '' });
    const fetchImpl = async (_u, opts) => {
      corpi.push(JSON.parse(opts.body));
      return { status: 200, text: async () => JSON.stringify({ result: { ok: true, result: 'merged', sha: 'd' } }) };
    };
    try {
      await askServerMerge({ branch: 'claude/x', sha: 'a'.repeat(40), feedbackId: 'xEedWgj3AnlLh3lTZ5z5', fetchImpl, url: 'https://esempio/ownerMerge' });
      await askServerMerge({ branch: 'claude/x', sha: 'a'.repeat(40), fetchImpl, url: 'https://esempio/ownerMerge' });
    } finally {
      globalThis.fetch = vero;
      delete process.env.FILO_ADMIN_REFRESH_TOKEN;
    }
    assert.deepEqual(corpi[0], { data: { branch: 'claude/x', sha: 'a'.repeat(40), feedbackId: 'xEedWgj3AnlLh3lTZ5z5' } });
    assert.deepEqual(corpi[1], { data: { branch: 'claude/x', sha: 'a'.repeat(40) } });
  });
});

// #486: il deposito non riapre una richiesta già decisa, ma il server ne restituisce il nome lo stesso. «In attesa» si
// dice solo se l'elenco del deposito la mostra fra quelle in attesa; altrimenti si dice com'era finita e come riproporla.
describe('una richiesta già decisa non si annuncia in attesa (#486)', () => {
  const ID = 'ab12cd34ef56ab12cd34ef56';
  const vista = (extra) => ({ id: ID, branch: 'claude/x', sha: 'a'.repeat(40), used: false, discarded: false, expired: false, outcome: '', ...extra });
  const elenco = (parti) => ({ ok: true, ttlMs: 7 * 864e5, pending: [], failed: [], recent: [], preapproved: [], preapprovedTotal: 0, ...parti });

  test('lo stato si legge dall’elenco del deposito', () => {
    assert.deepEqual(statoDellaRichiesta(ID, elenco({ pending: [vista()] })), { state: 'pending' });
    assert.deepEqual(statoDellaRichiesta(ID, elenco({ recent: [vista({ discarded: true })] })), { state: 'discarded' });
    assert.deepEqual(statoDellaRichiesta(ID, elenco({ failed: [vista({ used: true, outcome: 'conflict' })] })), { state: 'used', outcome: 'conflict' });
    // Fuori dalle decisioni recenti (ne mostra poche): non è in attesa, e il deposito rifiuta solo le decise.
    assert.deepEqual(statoDellaRichiesta(ID, elenco({ pending: [vista({ id: 'ff'.repeat(12) })] })), { state: 'decided' });
    for (const rotto of [null, {}, { ok: false }, { ok: true }]) assert.equal(statoDellaRichiesta(ID, rotto).state, '');
  });

  test('scartata, approvata o decisa: niente «approvala da Filo», e la strada per riproporla', () => {
    const casi = {
      discarded: /già stata SCARTATA/,
      used: /già stata APPROVATA, e la fusione\s+era finita in conflitto/,
      decided: /già stata decisa \(approvata o\s+scartata\)/,
    };
    for (const [requestState, re] of Object.entries(casi)) {
      const reply = { outcome: 'blocked', reason: 'x', requestId: ID, requestState, ...(requestState === 'used' ? { requestOutcome: 'conflict' } : {}) };
      const msg = messageForOwnerMerge(reply, 'claude/x');
      assert.match(msg, re);
      assert.match(msg, /NON l'ho messa in attesa/);
      assert.match(msg, /In Filo non c'è niente da approvare/);
      assert.match(msg, /git commit --allow-empty -m "riproposta"/);
      assert.match(msg, /npm run finish/);
      assert.doesNotMatch(msg, /approvala da Filo|IN ATTESA|aspetta il tuo sì|compare da sol/, `"${requestState}" promette un avviso che non arriverà`);
      assert.equal(richiestaForseInAttesa(reply), false, `"${requestState}" non deve suonare il campanello`);
      assert.equal(exitCodeForOwnerMerge(reply), 10);
    }
  });

  test('stato non controllato: lo dice, e dice come accorgersi che era già decisa', () => {
    const reply = { outcome: 'blocked', reason: 'x', requestId: ID, requestState: '', requestCheck: 'elenco delle richieste: http_500' };
    const msg = messageForOwnerMerge(reply, 'claude/x');
    assert.match(msg, /non sono riuscito a\s+controllarlo \(elenco delle richieste: http_500\)/);
    assert.match(msg, /Se in Gestione → Automazioni la richiesta non c'è/);
    assert.doesNotMatch(msg, /Ricevuti/);
    assert.match(msg, /git commit --allow-empty/);
    assert.doesNotMatch(msg, /L'ho messa IN ATTESA/);
    assert.equal(richiestaForseInAttesa(reply), true);
    assert.equal(richiestaForseInAttesa({ outcome: 'blocked', reason: 'x', requestId: ID, requestState: 'pending' }), true);
    assert.equal(richiestaForseInAttesa({ outcome: 'blocked', reason: 'x' }), false);
  });

  const conServer = async (rispostaElenco, corpoFusione = { ok: true, result: 'blocked', reason: 'Tocca aree protette', trips: [], requestId: ID }) => {
    process.env.FILO_ADMIN_REFRESH_TOKEN = 'refresh-finto';
    const chiamate = [];
    const vero = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ id_token: 'id-finto' }), text: async () => '' });
    const fetchImpl = async (url, opts) => {
      chiamate.push({ url, opts });
      if (String(url).endsWith('/ownerMerge')) return { status: 200, text: async () => JSON.stringify({ result: corpoFusione }) };
      return rispostaElenco();
    };
    try {
      const r = await askServerMerge({ branch: 'claude/x', sha: 'a'.repeat(40), fetchImpl, url: 'https://esempio/ownerMerge', listUrl: 'https://esempio/ownerMergeApprovals' });
      return { r, chiamate };
    } finally {
      globalThis.fetch = vero;
      delete process.env.FILO_ADMIN_REFRESH_TOKEN;
    }
  };

  test('finish sulla versione già scartata: rilegge il deposito e dice che è stata scartata', async () => {
    const { r, chiamate } = await conServer(async () => ({ status: 200, text: async () => JSON.stringify({ result: elenco({ recent: [vista({ discarded: true })] }) }) }));
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.requestState, 'discarded');
    const lettura = chiamate.find((c) => String(c.url).endsWith('/ownerMergeApprovals'));
    assert.ok(lettura, 'lo stato della richiesta va riletto dal deposito');
    assert.equal(lettura.opts.headers.Authorization, 'Bearer id-finto');
    // Le decise stanno nelle parti che il server dà solo a richiesta (#2468).
    assert.deepEqual(JSON.parse(lettura.opts.body), { data: { op: 'list', parti: ['recent', 'preapproved'] } });
    const msg = messageForOwnerMerge(r, 'claude/x');
    assert.match(msg, /già stata SCARTATA/);
    assert.doesNotMatch(msg, /approvala da Filo/);
  });

  test('finish su una versione nuova: in attesa davvero, il messaggio di sempre', async () => {
    const { r } = await conServer(async () => ({ status: 200, text: async () => JSON.stringify({ result: elenco({ pending: [vista()] }) }) }));
    assert.equal(r.requestState, 'pending');
    assert.match(messageForOwnerMerge(r, 'claude/x'), /L'ho messa IN ATTESA: approvala da Filo/);
  });

  test('elenco che non risponde: blocco intatto, stato dichiarato non controllato', async () => {
    const giu = await conServer(async () => ({ status: 500, text: async () => JSON.stringify({ error: { message: 'INTERNAL' } }) }));
    assert.equal(giu.r.outcome, 'blocked');
    assert.equal(giu.r.requestState, '');
    assert.match(giu.r.requestCheck, /INTERNAL/);
    const rete = await conServer(async () => { throw new Error('ENOTFOUND'); });
    assert.equal(rete.r.outcome, 'blocked');
    assert.equal(rete.r.requestState, '');
    assert.match(rete.r.requestCheck, /ENOTFOUND/);
  });

  test('l’elenco si rilegge solo per un blocco con richiesta', async () => {
    const fuso = await conServer(async () => { throw new Error('non doveva chiamare'); }, { ok: true, result: 'merged', sha: 'd' });
    assert.deepEqual(fuso.r, { outcome: 'merged', sha: 'd' });
    assert.equal(fuso.chiamate.length, 1);
    const senza = await conServer(async () => { throw new Error('non doveva chiamare'); }, { ok: true, result: 'blocked', reason: 'x', trips: [], requestId: '' });
    assert.equal(senza.chiamate.length, 1);
    assert.equal(senza.r.requestState, undefined);
  });

  test('il server dice da sé com’era decisa: il terminale gli crede e non rilegge l’elenco', async () => {
    const nonRileggere = async () => { throw new Error('non doveva rileggere'); };
    const scartata = await conServer(nonRileggere, { ok: true, result: 'blocked', reason: 'x', trips: [], requestId: ID, requestState: 'discarded' });
    assert.equal(scartata.chiamate.length, 1);
    assert.equal(scartata.r.requestState, 'discarded');
    assert.match(messageForOwnerMerge(scartata.r, 'claude/x'), /già stata SCARTATA/);
    const usata = await conServer(nonRileggere, { ok: true, result: 'blocked', reason: 'x', trips: [], requestId: ID, requestState: 'used', requestOutcome: 'conflict' });
    assert.equal(usata.r.requestOutcome, 'conflict');
    assert.match(messageForOwnerMerge(usata.r, 'claude/x'), /era finita in conflitto/);
    const attesa = await conServer(nonRileggere, { ok: true, result: 'blocked', reason: 'x', trips: [], requestId: ID, requestState: 'pending' });
    assert.match(messageForOwnerMerge(attesa.r, 'claude/x'), /L'ho messa IN ATTESA/);
    // Uno stato che il terminale non conosce non vale come risposta: si rilegge l'elenco.
    const strano = await conServer(async () => ({ status: 200, text: async () => JSON.stringify({ result: elenco({ recent: [vista({ discarded: true })] }) }) }),
      { ok: true, result: 'blocked', reason: 'x', trips: [], requestId: ID, requestState: 'boh' });
    assert.equal(strano.chiamate.length, 2);
    assert.equal(strano.r.requestState, 'discarded');
  });
});
