// Unit test per src/shared/mergeApprovals.js — l'avviso delle fusioni in
// attesa del via libera dell'owner.
//
// Qui sta la parte PURA: cosa legge l'owner. È il pezzo delicato, perché una
// frase sbagliata su questa superficie fa approvare (o buttare) una fusione
// senza sapere cosa contiene. Il disegno vero lo verificano gli spec Playwright
// (tests/merge-approvals.spec.mjs), sulla dashboard di gestione.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

require(join(ROOT, 'src', 'shared', 'mergeApprovals.js'));
const UI = globalThis.SN_MERGE_APPROVALS;

const MIN = 60 * 1000;
const ORE = 60 * MIN;
const ORA = 1_700_000_000_000; // "adesso" nei test (l'istante, non la durata)

test('si registra su globalThis con la sua API', () => {
  assert.ok(UI, 'SN_MERGE_APPROVALS assente');
  for (const f of ['render', 'renderRecent', 'headline', 'expiresIn', 'timeAgo', 'outcomeMessage', 'requestedBy']) {
    assert.equal(typeof UI[f], 'function', `manca ${f}`);
  }
});

describe('le fuse senza chiedere: quando, e quante mancano', () => {
  test('la data della fusione si legge per esteso, non solo «N giorni fa»', () => {
    const at = ORA - 7 * 24 * ORE;
    const d = new Date(at);
    const p = (n) => String(n).padStart(2, '0');
    const attesa = `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} alle ${p(d.getHours())}:${p(d.getMinutes())}`;
    assert.equal(UI.dateTimeText(at), attesa);
    assert.equal(UI.mergedWhenText(at, ORA), `fusa il ${attesa} (7 giorni fa)`);
    assert.equal(UI.dateTimeText(0), '');
    assert.equal(UI.dateTimeText('boh'), '');
    assert.equal(UI.mergedWhenText(0, ORA), 'fusa in un momento non registrato');
  });

  test('il momento del segno (in hover) si legge come data locale, non come timestamp grezzo', () => {
    const at = ORA - 3 * ORE;
    const iso = new Date(at).toISOString();
    assert.equal(UI.preapprovedWhenText(iso), `Segno messo il ${UI.dateTimeText(at)}`);
    assert.doesNotMatch(UI.preapprovedWhenText(iso), /T\d\d:\d\d:\d\d/);
    assert.equal(UI.preapprovedWhenText(''), '');
    assert.equal(UI.preapprovedWhenText(undefined), '');
    // Un testo che non è una data non sparisce: si mostra com'è.
    assert.equal(UI.preapprovedWhenText('boh'), 'Segno messo il boh');
  });

  test('se il server ne ha lasciate fuori, si dice quante; se ci sono tutte, niente', () => {
    assert.equal(UI.preapprovedMoreText(8, 8), '');
    assert.equal(UI.preapprovedMoreText(8, undefined), '');
    assert.equal(UI.preapprovedMoreText(0, 0), '');
    assert.equal(UI.preapprovedMoreText(8, 9), 'Ce n’è un’altra, più vecchia, che qui non entra.');
    assert.equal(UI.preapprovedMoreText(200, 212), 'Ce ne sono altre 12, più vecchie, che qui non entrano.');
    // Un totale più piccolo dell'elenco è un dato incoerente: non si inventa.
    assert.equal(UI.preapprovedMoreText(8, 3), '');
  });
});

describe('il titolo', () => {
  test('zero richieste = nessun titolo: chi non ne ha non deve vedere niente', () => {
    assert.equal(UI.headline(0), '');
    assert.equal(UI.headline(undefined), '');
    assert.equal(UI.headline(-3), '');
  });

  test('una o molte: il numero si legge subito', () => {
    assert.match(UI.headline(1), /^Una fusione/);
    assert.match(UI.headline(3), /^3 fusioni/);
  });

  test('una richiesta già mandata a fondere non aspetta il via libera di nessuno (#702)', () => {
    assert.equal(UI.headline(0, 1), 'Una fusione in corso');
    assert.equal(UI.headline(0, 2), '2 fusioni in corso');
    assert.equal(UI.headline(1, 1), 'Una fusione aspetta il tuo via libera');
    assert.equal(UI.headline(0, 0), '');
    // Fusa, scartata o sostituita, in attesa della rilettura: non aspetta più, e non è in corso (#702).
    assert.equal(UI.headline(0, 0, 1), 'Una fusione decisa');
    assert.equal(UI.headline(0, 1, 1), 'Una fusione in corso');
    assert.match(UI.introText(1, 1), /Aspettano il tuo sì/);
    assert.doesNotMatch(UI.introText(0, 1), /Aspettano il tuo sì|via libera/);
    assert.equal(UI.introText(0, 0), '');
    // Decisa: la frase resta (sparendo spostava i tasti) e non chiede più il sì.
    assert.match(UI.introText(0, 0, 1), /Hai già deciso/);
    assert.doesNotMatch(UI.introText(0, 0, 1), /Aspettano il tuo sì|via libera|sta fondendo/);
  });
});

describe('la scadenza, detta prima', () => {
  test('la finestra è di una settimana: appena aperta lo dice in giorni, sotto il giorno in ore', () => {
    // La difesa vera è lo sha registrato + l'uso singolo, non l'orologio: una
    // finestra corta obbligava l'owner a passare da Filo ogni giorno (decisione
    // owner 2026-08-28). Se il valore torna corto questo diventa rosso.
    assert.equal(UI.expiresIn(ORA + 7 * 24 * ORE, ORA), 'scade fra 7 giorni');
    assert.equal(UI.expiresIn(ORA + 24 * ORE, ORA), 'scade fra 1 giorno');
    assert.equal(UI.expiresIn(ORA + 2 * ORE, ORA), 'scade fra 2 ore');
    assert.equal(UI.expiresIn(ORA + 61 * MIN, ORA), 'scade fra 1 ora');
  });

  test('le ore si arrotondano per DIFETTO: mai promettere più tempo di quanto ce n’è', () => {
    // 2h59 → "2 ore" (vero), non "3 ore" (una promessa che non si mantiene).
    assert.equal(UI.expiresIn(ORA + 2 * ORE + 59 * MIN, ORA), 'scade fra 2 ore');
    assert.equal(UI.expiresIn(ORA + 24 * ORE - MIN, ORA), 'scade fra 23 ore');
  });

  test('sotto l’ora si passa ai minuti, sotto il minuto non si finge precisione', () => {
    assert.equal(UI.expiresIn(ORA + 28 * MIN, ORA), 'scade fra 28 minuti');
    assert.equal(UI.expiresIn(ORA + 1 * MIN, ORA), 'scade fra 1 minuto');
    assert.equal(UI.expiresIn(ORA + 20 * 1000, ORA), 'scade fra meno di un minuto');
  });

  test('scaduta si dice scaduta, e una scadenza illeggibile pure (mai "manca tanto")', () => {
    assert.equal(UI.expiresIn(ORA, ORA), 'scaduta');
    assert.equal(UI.expiresIn(ORA - 1, ORA), 'scaduta');
    for (const v of [undefined, null, 0, NaN, 'domani']) {
      assert.equal(UI.expiresIn(v, ORA), 'scaduta', `expiresAtMs=${String(v)}`);
    }
  });
});

describe('da quanto aspetta', () => {
  test('minuti e ore: una richiesta può aspettare tutto il giorno', () => {
    assert.equal(UI.timeAgo(ORA - 10 * 1000, ORA), 'adesso');
    assert.equal(UI.timeAgo(ORA - 2 * MIN, ORA), '2 minuti fa');
    assert.equal(UI.timeAgo(ORA - 60 * MIN, ORA), '1 ora fa');
    assert.equal(UI.timeAgo(ORA - 5 * ORE, ORA), '5 ore fa');
  });

  test('un istante che non c’è non diventa una data inventata', () => {
    assert.equal(UI.timeAgo(0, ORA), '');
    assert.equal(UI.timeAgo(undefined, ORA), '');
  });
});

describe('chi ha chiesto la fusione', () => {
  test('l’email si legge: è il dato che separa chi chiede da chi approva', () => {
    // Questa superficie esiste per tenere separate le due parti. Tacere chi ha
    // chiesto le toglie metà del senso — e il server il dato lo manda già.
    assert.equal(UI.requestedBy('owner@esempio.it'), 'chiesta da owner@esempio.it');
  });

  test('un identificativo tecnico non si stampa: si dice cosa significa', () => {
    // Una stringa opaca a chi legge non dice niente e sembra rumore.
    const t = UI.requestedBy('K3nD9xQw1aZ7mB2pL0rT');
    assert.doesNotMatch(t, /K3nD9xQw1aZ7mB2pL0rT/);
    assert.match(t, /senza email/i);
  });

  test('se non risulta nessuno lo si dice, non si finge un mittente', () => {
    for (const v of ['', '   ', null, undefined]) {
      assert.match(UI.requestedBy(v), /non risulta/i, `who=${String(v)}`);
    }
  });
});

describe('i motivi del blocco', () => {
  test('la frase la manda il server, e si mostra quella', () => {
    assert.equal(
      UI.blockLabel({ gate: 'guard_the_guards', label: 'Tocca aree protette' }),
      'Tocca aree protette'
    );
  });

  test('un blocco senza frase si NOMINA lo stesso: mai un blocco muto', () => {
    // Se un giorno il server aggiunge un controllo e non ne manda la frase,
    // l'owner deve comunque vedere che qualcosa è scattato — nascondere una
    // voce dell'elenco è il modo per fargli approvare più di quel che crede.
    assert.match(UI.blockLabel({ gate: 'gate_nuovo' }), /gate_nuovo/);
    assert.match(UI.blockLabel({}), /Controllo di sicurezza/);
  });

  // #1404: ogni riga dice dove sta, e i blocchi si leggono divisi per tipo.
  test('dove sta una voce: file e riga, o il solo file', () => {
    assert.equal(UI.doveVoce({ file: 'src/a.js', riga: 12 }), 'src/a.js:12');
    assert.equal(UI.doveVoce({ file: 'firestore.rules' }), 'firestore.rules');
    assert.equal(UI.doveVoce({ file: 'x.js', riga: 'dodici' }), 'x.js');
    assert.equal(UI.doveVoce({ testo: 'eval(x)' }), '');
  });

  test('si apre solo un collegamento a GitHub in https', () => {
    assert.equal(UI.linkGitHub('https://github.com/o/r/compare/a...b#diff-1R2'), 'https://github.com/o/r/compare/a...b#diff-1R2');
    for (const no of ['javascript:alert(1)', 'http://github.com/o/r', 'https://github.com.sito.com/x', 'https://sito.com/?u=https://github.com/', 'https://github.com/a"onmouseover="x', '']) {
      assert.equal(UI.linkGitHub(no), '', no);
    }
  });

  test('i blocchi si dividono in guardie, capacità e diff, in quest’ordine; un gruppo ignoto non sparisce', () => {
    const g = UI.gruppiDiBlocchi([
      { gate: 'eval', gruppo: 'capacita' }, { gate: 'nuovo', gruppo: 'futuro' }, { gate: 'guard', gruppo: 'guardie' }, { gate: 'int', gruppo: 'contenuto' },
    ]);
    assert.deepEqual(g.map((x) => [x.gruppo, x.titolo, x.blocchi.map((b) => b.gate)]), [
      ['guardie', 'Guardie toccate', ['guard']], ['capacita', 'Capacità nuove', ['eval']], ['contenuto', 'Diff da guardare a mano', ['int']], ['altro', 'Altri controlli', ['nuovo']],
    ]);
    // Un server di prima non manda i gruppi: un elenco solo, come allora.
    assert.deepEqual(UI.gruppiDiBlocchi([{ gate: 'a' }, { gate: 'b' }]).map((x) => [x.titolo, x.blocchi.length]), [['', 2]]);
    assert.deepEqual(UI.gruppiDiBlocchi([]), []);
  });

  test('le voci di un blocco: quelle del server nuovo, nessuna da uno di prima', () => {
    assert.deepEqual(UI.blockVoci({ voci: [{ file: 'a.js', riga: 1, testo: 'x' }, null, {}] }), [{ file: 'a.js', riga: 1, testo: 'x' }]);
    assert.deepEqual(UI.blockVoci({ items: ['a.js'] }), []);
  });
});

describe('l’esito di un’approvazione', () => {
  test('fuso: lo dice, con il commit che è atterrato', () => {
    const m = UI.outcomeMessage({ ok: true, result: 'merged', sha: 'abcdef1234567890' });
    assert.equal(m.kind, 'ok');
    assert.match(m.text, /su main/);
    assert.match(m.text, /abcdef12/);
  });

  test('sì a un ramo del server: approvata, la fusione la porta il server (#1497)', () => {
    const m = UI.outcomeMessage({ ok: true, result: 'server', esito: 'server:attesa_suite' });
    assert.equal(m.kind, 'ok');
    assert.match(m.text, /^Approvata/);
    assert.doesNotMatch(m.text, /nessuna fusione|inatteso/i);
    // Il blocco l'ha messo la fusione dal PC: lì torna il lavoro.
    const pc = UI.outcomeMessage({ ok: true, result: 'server', esito: 'al_pc' });
    assert.equal(pc.kind, 'ok');
    assert.match(pc.text, /^Approvata: .*tuo PC/);
    // #2199.2: il server non si fonde adesso, e l'app non entra da sola.
    for (const esito of ['rimandato', 'all_owner']) {
      const m2 = UI.outcomeMessage({ ok: true, result: 'server', esito });
      assert.equal(m2.kind, 'warn', esito);
      assert.match(m2.text, /^Approvata, ma .*l’app non entra da sola/, esito);
    }
    assert.match(UI.outcomeMessage({ ok: true, result: 'server', esito: 'rimandato' }).text, /torna alle routine/);
    assert.match(UI.outcomeMessage({ ok: true, result: 'server', esito: 'all_owner' }).text, /torna a te/);
    assert.equal(UI.branchLabel({ branch: 'worker/x', repo: 'server' }), 'server · worker/x');
    assert.equal(UI.branchLabel({ branch: 'worker/x' }), 'worker/x');
  });

  test('conflitto e ramo cambiato portano a due gesti diversi', () => {
    const c = UI.outcomeMessage({ ok: true, result: 'conflict' });
    const s = UI.outcomeMessage({ ok: true, result: 'stale' });
    assert.notEqual(c.text, s.text);
    assert.match(c.text, /npm run finish/);
    assert.match(s.text, /npm run finish/);
  });

  test('scaduta, già usata, scartata: tre situazioni, tre frasi', () => {
    const testi = ['questa richiesta è scaduta', 'already_used', 'discarded']
      .map((error) => UI.outcomeMessage({ ok: false, error }).text);
    assert.equal(new Set(testi).size, 3);
    assert.match(testi[0], /scadut/i);
  });

  test('nessun esito diverso da "fuso" si legge come una pubblicazione riuscita', () => {
    const casi = [
      { ok: true, result: 'conflict' },
      { ok: true, result: 'stale' },
      { ok: true, result: 'boh' },
      { ok: false, error: 'github_unreachable' },
      { ok: false, error: 'github_no_token' },
      { ok: false, error: 'qualunque cosa' },
      null,
    ];
    for (const c of casi) {
      const m = UI.outcomeMessage(c);
      assert.notEqual(m.kind, 'ok', `${JSON.stringify(c)} non è una fusione riuscita`);
      assert.doesNotMatch(m.text, /^Fatto/, `${JSON.stringify(c)} non deve dire "Fatto"`);
    }
  });

  test('un guasto di rete non si confonde con un rifiuto', () => {
    assert.equal(UI.outcomeMessage({ ok: false, error: 'github_unreachable' }).kind, 'err');
    assert.equal(UI.outcomeMessage({ ok: false, error: 'la richiesta è scaduta' }).kind, 'warn');
  });
});

test('lo sha si accorcia a quanto basta per riconoscerlo', () => {
  assert.equal(UI.shortSha('abcdef1234567890'), 'abcdef12');
  assert.equal(UI.shortSha(null), '');
});

// ── Da dove viene il lavoro fermato ─────────────────────────────────────────
//
// Le fusioni bloccate arrivano da due strade — il lavoro locale dell'owner e
// quello di un'automazione — e finiscono nello STESSO elenco: un blocco che non
// si vede è un ramo fermo per sempre. Ma non sono la stessa cosa da approvare,
// quindi la scheda deve dire quale delle due si sta guardando.
describe('la provenienza della richiesta', () => {
  test('automazione e lavoro locale non si leggono uguale', () => {
    assert.equal(UI.originOf({ origin: 'routine' }), 'routine');
    assert.notEqual(UI.originLabel({ origin: 'routine' }), UI.originLabel({ origin: 'locale' }));
    assert.match(UI.originLabel({ origin: 'routine' }), /automazione/i);
  });

  test('col numero della segnalazione si risale a cosa era stato chiesto', () => {
    assert.match(UI.originLabel({ origin: 'routine', num: '#412' }), /#412/);
    // Senza numero non si inventa niente e non si stampa un cancelletto vuoto.
    assert.doesNotMatch(UI.originLabel({ origin: 'routine' }), /#/);
  });

  test('il cancelletto è uno solo, comunque il server mandi il numero', () => {
    // Il server manda il numero a volte nudo ("444") e a volte già col
    // cancelletto ("#444"): la richiesta vera del 2026-08-26 stampava
    // "feedback ##444". La normalizzazione sta in un punto solo (feedbackNum),
    // così anche chi confronta col numero della lista confronta la stessa cosa.
    assert.equal(UI.feedbackNum({ num: '#444' }), '444');
    assert.equal(UI.feedbackNum({ num: '444' }), '444');
    assert.equal(UI.feedbackNum({}), '');
    assert.doesNotMatch(UI.originLabel({ origin: 'routine', num: '#444' }), /##/);
    assert.match(UI.originLabel({ origin: 'routine', num: '444' }), /feedback #444/);
  });

  test('origine assente = lavoro locale: è il caso storico, non un "non si sa"', () => {
    for (const req of [{}, null, undefined, { origin: '' }, { origin: 'qualunque cosa' }]) {
      assert.equal(UI.originOf(req), 'locale', JSON.stringify(req));
    }
  });

  test('la spiegazione sotto il puntatore avverte di cosa si sta approvando', () => {
    assert.match(UI.originHint({ origin: 'routine' }), /automazione/i);
    assert.notEqual(UI.originHint({ origin: 'routine' }), UI.originHint({}));
  });

  test('una richiesta decaduta si rifà in due modi diversi, e non si confondono', () => {
    // Mandare l'owner a lanciare il comando di pubblicazione locale per un
    // lavoro che ha fatto un'automazione è un consiglio che non porta a niente.
    const locale = UI.outcomeMessage({ ok: true, result: 'stale' }, { origin: 'locale' });
    const routine = UI.outcomeMessage({ ok: true, result: 'stale' }, { origin: 'routine' });
    assert.match(locale.text, /npm run finish/);
    assert.doesNotMatch(routine.text, /npm run finish/);

    const scadutaLocale = UI.outcomeMessage({ ok: false, error: 'la richiesta è scaduta' }, { origin: 'locale' });
    const scadutaRoutine = UI.outcomeMessage({ ok: false, error: 'la richiesta è scaduta' }, { origin: 'routine' });
    assert.match(scadutaLocale.text, /npm run finish/);
    assert.doesNotMatch(scadutaRoutine.text, /npm run finish/);

    const conflitto = UI.outcomeMessage({ ok: true, result: 'conflict' }, { origin: 'routine' });
    assert.doesNotMatch(conflitto.text, /npm run finish/);
  });

  test('senza sapere la provenienza si parla come si è sempre parlato', () => {
    // Il comportamento storico non deve cambiare da solo per chi chiama la
    // funzione con la sola risposta del server.
    assert.match(UI.outcomeMessage({ ok: true, result: 'stale' }).text, /npm run finish/);
  });
});

test('di un’automazione si dice il ruolo che lavorava, non "un accesso senza email"', () => {
  // Un'automazione un'email non ce l'ha: la frase pensata per una sessione
  // umana senza indirizzo, qui, è vera e inutile.
  // Il ruolo detto come nel Log di Gestione (#555), non l'id grezzo.
  assert.equal(UI.requestedBy('secaudit · notturna', { origin: 'routine' }), 'chiesta da Audit sicurezza · notturna');
  assert.equal(UI.requestedBy('new-work', { origin: 'routine' }), 'chiesta da Nuovo lavoro');
  assert.equal(UI.requestedBy('ruolo-nuovo · x', { origin: 'routine' }), 'chiesta da ruolo-nuovo · x');
  assert.match(UI.requestedBy('K3nD9xQw1aZ7mB2pL0rT', { origin: 'locale' }), /senza email/);
  assert.equal(UI.requestedBy('sathya@esempio.it', { origin: 'routine' }), 'chiesta da sathya@esempio.it');
});

// ── Il riallineamento fatto dal server ──────────────────────────────────────
//
// Quando l'owner approva e main è andato avanti, il server fonde main dentro il
// ramo, rifà i controlli e: fonde (`merged` + `realigned`), oppure chiude la
// richiesta `stale` e ne apre una NUOVA per la punta riallineata coi soli
// blocchi nuovi (`supersedes`), oppure fallisce (`conflict` + `realignReason`).
// L'avviso deve raccontare QUESTO, non la storia di prima ("la richiesta
// decade, rifai i controlli"), che con `realigned` è falsa.

describe('il riallineamento fatto dal server', () => {
  const RIA = { from: 'a'.repeat(40), to: 'e'.repeat(40), mainSha: 'd'.repeat(40) };

  test('fusa dopo il riallineamento: si dice che il ramo è stato spostato, con lo sha', () => {
    const m = UI.outcomeMessage({ ok: true, result: 'merged', sha: 'c'.repeat(40), realigned: RIA }, { origin: 'routine' });
    assert.equal(m.kind, 'ok');
    assert.match(m.text, /riallineato/);
    assert.match(m.text, /rifatto i controlli/);
    assert.match(m.text, /cccccccc/);
    // Senza riallineamento la frase resta quella di sempre.
    assert.doesNotMatch(UI.outcomeMessage({ ok: true, result: 'merged', sha: 'c'.repeat(40) }).text, /riallineat/);
  });

  test('stale + realigned: NON dice che la richiesta decade né di rifare i controlli, dice della richiesta nuova', () => {
    const m = UI.outcomeMessage({ ok: true, result: 'stale', headSha: RIA.to, realigned: RIA, newRequest: 'x'.repeat(24) }, { origin: 'routine' });
    assert.equal(m.kind, 'warn');
    assert.doesNotMatch(m.text, /decade/);
    assert.doesNotMatch(m.text, /rifà i controlli|rifai/);
    assert.match(m.text, /riallineato/);
    assert.match(m.text, /richiesta nuova/);
    assert.match(m.text, /solo quella differenza/);
    // L'elenco va ricaricato: la richiesta nuova è già lì.
    assert.equal(m.reload, true);
    // Vale anche per il lavoro locale, se mai il server lo riallineasse.
    assert.doesNotMatch(UI.outcomeMessage({ ok: true, result: 'stale', realigned: RIA }, { origin: 'locale' }).text, /npm run finish/);
    // Stale SENZA riallineamento: la storia di prima, invariata.
    const vecchia = UI.outcomeMessage({ ok: true, result: 'stale' }, { origin: 'routine' });
    assert.match(vecchia.text, /decade/);
    assert.notEqual(vecchia.reload, true);
  });

  test('conflict + realignReason: aggiunge che il server ci ha provato, col motivo in italiano', () => {
    const req = { origin: 'routine', feedbackId: 'fb1' };
    const m = UI.outcomeMessage({ ok: true, result: 'conflict', realignReason: 'riallineamento automatico non riuscito: realign_branch_moved (genitori: abc)' }, req);
    assert.equal(m.kind, 'warn');
    // Il giro parte da solo (#1328): la frase lo dice, come la scheda delle fusioni approvate e non avvenute.
    assert.match(m.text, /torna da solo alla routine, che riallinea il ramo/);
    assert.doesNotMatch(m.text, /serve un giro nuovo/);
    assert.match(m.text, /Il server ha provato a riallineare da sé, senza riuscirci: /);
    assert.match(m.text, /si era mosso/);
    assert.doesNotMatch(m.text, /realign_branch_moved/);
    assert.match(m.text, /\(genitori: abc\)/, 'il dettaglio del server resta');
    // Senza motivo la frase è quella di sempre.
    assert.doesNotMatch(UI.outcomeMessage({ ok: true, result: 'conflict' }, { origin: 'routine' }).text, /ha provato/);
  });

  test('i motivi del server hanno una frase ciascuno; uno sconosciuto si mostra com’è, non si nasconde', () => {
    for (const slug of ['realign_branch_moved', 'realign_unavailable', 'realign_threw', 'realign_nothing_to_do', 'realign_malformed', 'realign_request_failed', 'gates_unavailable']) {
      const t = UI.realignReasonText(slug);
      assert.ok(t && t !== slug, `${slug} senza frase`);
      assert.doesNotMatch(t, /_/, `${slug} stampato grezzo`);
    }
    assert.equal(UI.realignReasonText('motivo_mai_visto_prima'), 'motivo_mai_visto_prima');
    assert.equal(UI.realignReasonText('main è andato avanti di nuovo durante il riallineamento'), 'main è andato avanti di nuovo durante il riallineamento');
    assert.equal(UI.realignReasonText(''), '');
    assert.equal(UI.realignReasonText(undefined), '');
    assert.equal(UI.realignFailureText(''), '');
    assert.match(UI.realignFailureText('x_y'), /^Il server ha provato a riallineare da sé, senza riuscirci: x_y\.$/);
  });

  test('#3536 il limite di GitHub è una frase con l’ora di qui, e dice che la richiesta resta aperta', () => {
    const riparte = new Date(2026, 11, 22, 17, 19, 30);
    const detail = `GitHub ha finito le richieste concesse al server, il lavoro non c’entra: ripartono alle ${riparte.toISOString()}`;
    const no = { ok: false, reason: 'github_limite', detail, riparteAlle: riparte.toISOString() };
    const tecnico = /github_|\d{4}-\d\d-\d\dT|UTC/;
    // La stessa frase con la risposta del server com'è e dopo il passaggio dal processo principale.
    for (const r of [no, UI.rispostaPerCard(no, 'Fusione non riuscita.')]) {
      const m = UI.outcomeMessage(r, { origin: 'routine' });
      assert.deepEqual(m, { kind: 'warn', text: 'Nessuna fusione è avvenuta e la richiesta resta aperta. GitHub ha finito le richieste concesse al server: riprova dopo le 17:20.' });
      assert.equal(UI.richiestaChiusa(m), false, 'il tasto resta');
    }
    const senzaOra = UI.outcomeMessage({ ok: false, reason: 'github_limite', detail }, {}).text;
    assert.match(senzaOra, /riprova fra qualche minuto\.$/);
    assert.doesNotMatch(senzaOra, tecnico);
    // Col ramo già riallineato il lavoro torna alla routine: la frase dice la causa, senza l'ora in formato tecnico.
    for (const motivo of [`riallineamento automatico non riuscito: github_limite (${detail})`, 'fusione dopo il riallineamento non riuscita: github_limite']) {
      const c = UI.outcomeMessage({ ok: true, result: 'conflict', realignReason: motivo }, { origin: 'routine', feedbackId: 'f1' }).text;
      assert.match(c, /GitHub aveva finito le richieste concesse al server\./);
      assert.doesNotMatch(c, tecnico);
    }
    assert.equal(UI.fraseDelLimite({ ok: false, reason: 'github_unreachable' }), '');
  });

  test('#3850 una pausa per richieste ravvicinate non si racconta come conto finito', () => {
    const riparte = new Date(2026, 11, 22, 17, 19, 30);
    const detail = `GitHub ha chiesto al server una pausa per troppe richieste ravvicinate, il lavoro non c’entra: ripartono alle ${riparte.toISOString()}`;
    const no = { ok: false, reason: 'github_limite', detail, riparteAlle: riparte.toISOString(), limiteTipo: 'secondario' };
    for (const r of [no, UI.rispostaPerCard(no, 'Fusione non riuscita.')]) {
      assert.deepEqual(UI.outcomeMessage(r, { origin: 'routine' }), { kind: 'warn', text: 'Nessuna fusione è avvenuta e la richiesta resta aperta. GitHub ha chiesto al server una pausa per troppe richieste ravvicinate: riprova dopo le 17:20.' });
    }
    assert.match(UI.fraseDelLimite({ ...no, limiteTipo: 'conto' }), /^GitHub ha finito le richieste concesse al server: /);
    for (const motivo of ['riallineamento automatico non riuscito', 'fusione dopo il riallineamento non riuscita']) {
      const c = UI.outcomeMessage({ ok: true, result: 'conflict', realignReason: `${motivo}: github_limite (${detail})` }, { origin: 'routine', feedbackId: 'f1' }).text;
      assert.match(c, /GitHub aveva chiesto al server una pausa per troppe richieste ravvicinate\./);
      assert.doesNotMatch(c, /finito le richieste|github_|\d{4}-\d\d-\d\dT/);
    }
  });

  test('«Decise di recente»: una stale consumata NON è «approvata»', () => {
    // Il caso che ha fatto nascere il test: used:true + outcome:stale cadeva
    // nel ramo "approvata" e mostrava come approvata una richiesta che non ha
    // fuso niente.
    assert.equal(UI.recentOutcome({ used: true, outcome: 'stale', realigned: RIA, newRequestId: 'y'.repeat(24) }), 'riallineata, chiede di nuovo');
    assert.equal(UI.recentOutcome({ used: true, outcome: 'stale' }), 'decaduta');
    assert.equal(UI.recentOutcome({ used: true, outcome: 'merged', realigned: RIA }), 'approvata, riallineata e fusa');
    assert.equal(UI.recentOutcome({ used: true, outcome: 'merged' }), 'approvata e fusa');
    assert.equal(UI.recentOutcome({ used: true, outcome: 'conflict', realigned: RIA }), 'approvata, ma in conflitto');
    assert.equal(UI.recentOutcome({ discarded: true }), 'scartata');
    assert.equal(UI.recentOutcome({ used: true }), 'approvata');
    // #3173: il sì dato insieme al salto del controllo, in una richiesta sola.
    assert.equal(UI.recentOutcome({ used: true, outcome: 'col_salto' }), 'approvata col salto del controllo');
    assert.equal(UI.recentOutcome({ expired: true }), 'scaduta senza risposta');
    for (const r of [{ used: true, outcome: 'stale' }, { used: true, outcome: 'stale', realigned: RIA }]) {
      assert.doesNotMatch(UI.recentOutcome(r), /^approvata/, JSON.stringify(r));
    }
  });

  test('la scheda nuova dice che è la punta riallineata, da quale sha, e che sotto c’è solo il nuovo', () => {
    const nota = UI.realignedNote({ supersedes: 'z'.repeat(24), realigned: RIA });
    assert.match(nota, /^Punta riallineata su main dal server \(era aaaaaaaa\): qui solo ciò che non avevi ancora visto\.$/);
    // Senza lo sha di partenza la riga c'è lo stesso: è il `supersedes` che la fa nascere.
    assert.match(UI.realignedNote({ supersedes: 'z'.repeat(24) }), /^Punta riallineata su main dal server: qui solo/);
    // Una richiesta normale non ha la riga.
    assert.equal(UI.realignedNote({ realigned: RIA }), '');
    assert.equal(UI.realignedNote({}), '');
    assert.equal(UI.realignedNote(null), '');
  });
});

describe('i lavori locali (#908)', () => {
  test('la provenienza locale porta la sua pratica, quando c’è', () => {
    assert.equal(UI.originLabel({ origin: 'locale', num: '#908' }), 'lavoro locale · feedback #908');
    assert.equal(UI.originLabel({ origin: 'locale' }), 'lavoro tuo, in locale');
    assert.equal(UI.originLabel({}), 'lavoro tuo, in locale');
  });

  test('una fusione che ha saltato L5 si legge come tale nella traccia', () => {
    assert.equal(UI.isSkippedL5({ skippedL5: true }), true);
    assert.equal(UI.isSkippedL5({ skippedL5: 'true' }), false);
    assert.equal(UI.isSkippedL5(null), false);
    assert.equal(UI.recentOutcome({ skippedL5: true, outcome: 'merged' }), 'fusa senza chiedere (lavoro locale)');
    // Le altre restano come prima.
    assert.equal(UI.recentOutcome({ used: true, outcome: 'merged' }), 'approvata e fusa');
  });

  test('nessuna frase dell’avviso parla del terminale come di un muro', () => {
    const src = require('node:fs').readFileSync(join(ROOT, 'src', 'shared', 'mergeApprovals.js'), 'utf8');
    assert.doesNotMatch(src, /il terminale, da solo, non può/);
  });

  test('la regola del cancello in FEEDBACK-STATES dice regola, non muro, e che il lavoro fidato non aspetta (#908, #1148)', () => {
    const riga = require('node:fs').readFileSync(join(ROOT, 'FEEDBACK-STATES.md'), 'utf8').split('\n').find((l) => l.includes('**Un cancello automatico che blocca'));
    assert.match(riga, /regola del server, non un muro/i);
    assert.match(riga, /lavoro fidato/);
    assert.doesNotMatch(riga, /lavoro locale provato/);
  });
});

// #1328 e #1425: dopo un sì finito in conflitto la frase dice chi riallinea, e se tocca all'owner cosa fare.
test('dopoIlConflitto: il lavoro di una routine si riallinea da solo, il resto dice cosa fare', () => {
  assert.equal(UI.siRiallineaDaSola({ origin: 'routine', feedbackId: 'x' }), true);
  assert.equal(UI.siRiallineaDaSola({ origin: 'routine' }), false, 'senza pratica il server non la riallinea');
  assert.equal(UI.siRiallineaDaSola({ origin: 'locale', feedbackId: 'x' }), false);
  assert.match(UI.dopoIlConflitto({ origin: 'routine', feedbackId: 'x' }), /da solo/);
  assert.match(UI.dopoIlConflitto({ origin: 'locale' }), /npm run finish/);
  assert.match(UI.dopoIlConflitto({ origin: 'routine' }), /nella Fila/);
  // L'esito al clic e la scheda delle fusioni non avvenute dicono la stessa cosa.
  const m = UI.outcomeMessage({ ok: true, result: 'conflict' }, { origin: 'routine', feedbackId: 'x' });
  assert.ok(m.text.includes(UI.RIALLINEA_DA_SOLA));
});

// Chi non conosce la pratica (pagina da browser) non promette il riallineamento: Gestione potrebbe dirla ferma.
test('testoRiallineamento: in corso, non andato, e non si sa; la Gestione e il browser leggono la stessa frase', () => {
  const ria = { origin: 'routine', feedbackId: 'x' };
  assert.equal(UI.testoRiallineamento(ria, true), UI.RIALLINEA_DA_SOLA);
  // #2193: In coda riallinea il ramo approvato, non rifà il lavoro da zero.
  assert.match(UI.testoRiallineamento(ria, false), /pratica nella Fila la routine riallinea il ramo che avevi approvato/);
  assert.doesNotMatch(UI.testoRiallineamento(ria, false), /giro nuovo/);
  const ignoto = UI.testoRiallineamento(ria, null);
  assert.notEqual(ignoto, UI.RIALLINEA_DA_SOLA);
  assert.match(ignoto, /se in Gestione è ferma, rimettila nella Fila e la routine riallinea il ramo che avevi approvato/);
  // Chi non si riallinea da solo dice cosa fare, qualunque cosa si sappia della pratica.
  // #2193: ferma su una domanda dice quale, e il fermo scritto dal server dice il suo motivo.
  assert.match(UI.testoRiallineamento(ria, false, { domanda: 'D-7' }), /^Si riallinea da sola dopo la tua risposta a D-7/);
  assert.doesNotMatch(UI.testoRiallineamento(ria, false, { domanda: '<b>x</b>' }), /<b>/);
  assert.match(UI.testoRiallineamento({ ...ria, realignBlocked: { motivo: 'tetto' } }, false, { domanda: 'D-7' }), /si è fermato: si era già riallineato/);
  assert.match(UI.testoRiallineamento({ ...ria, realignBlocked: { motivo: 'nuovo_motivo' } }, false), /si è fermato: nuovo_motivo\./);
  // I fermi passeggeri del server (#2193) non si stampano come codice: dicono che la pratica è ferma.
  for (const motivo of ['stato', 'domanda']) {
    const t = UI.testoRiallineamento({ ...ria, realignBlocked: { motivo } }, false);
    assert.doesNotMatch(t, new RegExp(`fermato: ${motivo}`), motivo);
    assert.match(t, /^La sua pratica non è in lavorazione/, motivo);
  }
  for (const s of [false, null]) assert.match(UI.testoRiallineamento({ origin: 'locale' }, s), /npm run finish/);
  assert.match(UI.testoRiallineamento({ origin: 'routine' }, false), /non si riallinea da solo/);
  // Il quadrato di Gestione prende le stesse parole.
  require(join(__dirname, '..', '..', 'src', 'shared', 'feedbackStatus.js'));
  require(join(__dirname, '..', '..', 'src', 'shared', 'domande.js'));
  require(join(__dirname, '..', '..', 'src', 'shared', 'manageReview.js'));
  const MR = globalThis.SN_MANAGE_REVIEW;
  const opts = { fusioni: { failed: [{ id: 'f', ...ria, used: true }] }, fusioniLette: true };
  assert.ok(MR.livelloL5({ _id: 'x', status: 'revision_capability' }, opts).pannello.testo.includes(UI.RIALLINEA_DA_SOLA));
  assert.ok(MR.livelloL5({ _id: 'x', status: 'design', statusReason: 'arenato' }, opts).pannello.testo.includes(UI.testoRiallineamento(ria, false)));
  const senzaPratica = { fusioni: { failed: [{ id: 'g', origin: 'routine', feedbackId: 'y', num: '#5', used: true }] }, fusioniLette: true };
  assert.ok(MR.livelloL5({ _id: 'y', seq: 5, status: 'todo' }, senzaPratica).pannello.testo.includes(UI.RIALLINEA_DA_SOLA));
});

test('etichettaRuolo: i ruoli delle routine in italiano, uno sconosciuto com’è', () => {
  assert.equal(UI.etichettaRuolo('secaudit'), 'Audit sicurezza');
  assert.equal(UI.etichettaRuolo('verifier'), 'Verifica');
  assert.equal(UI.etichettaRuolo('nuovo'), 'nuovo');
  assert.equal(UI.etichettaRuolo(''), '');
});

// «Salta il controllo»: le frasi sono le stesse nella scheda di Filo e nella pagina da browser (#489), e sul blocco
// del cancello dicono lo stato vero della richiesta (#486).
describe('esito di «Salta il controllo»', () => {
  test('in attesa: il via libera, dove sta sulla superficie che chiama', () => {
    const r = { ok: true, esito: 'bloccato', requestId: 'r1', requestState: 'pending' };
    assert.deepEqual(UI.skipOutcomeMessage(r), { kind: 'ok', text: 'Saltato. Il cancello di fusione ha fermato il ramo: ora aspetta il tuo via libera sul quadrato.' });
    assert.match(UI.skipOutcomeMessage(r, { doveSiApprova: 'qui, fra le fusioni da approvare' }).text, /via libera qui, fra le fusioni da approvare\.$/);
    // Un server che non dice lo stato: come prima, in attesa.
    assert.match(UI.skipOutcomeMessage({ esito: 'bloccato', requestId: 'r1' }).text, /aspetta il tuo via libera/);
  });

  test('già decisa o non registrata: niente via libera promesso', () => {
    const casi = [
      [{ requestId: 'r1', requestState: 'discarded' }, 'warn', /già stata scartata: una richiesta decisa non si riapre, non c’è niente da approvare/],
      [{ requestId: 'r1', requestState: 'used', requestOutcome: 'conflict' }, 'warn', /già stata approvata, ma la fusione era finita in conflitto: un’approvazione vale una volta sola/],
      [{ requestId: 'r1', requestState: 'used', requestOutcome: 'merged' }, 'warn', /già stata approvata e fusa su main/],
      [{ requestId: '' }, 'err', /non si è registrata/],
    ];
    for (const [r, kind, re] of casi) {
      const m = UI.skipOutcomeMessage({ ok: true, esito: 'bloccato', ...r });
      assert.equal(m.kind, kind);
      assert.match(m.text, re);
      assert.doesNotMatch(m.text, /via libera/);
    }
  });

  test('gli altri esiti: una frase ciascuno, e uno sconosciuto si scrive grezzo, mai come un fatto', () => {
    assert.equal(UI.skipOutcomeMessage({ esito: 'fuso' }).kind, 'ok');
    for (const e of ['conflitto', 'ramo_assente', 'feedback_assente', 'non_saltabile', 'non_owner', 'guasto']) {
      assert.equal(UI.skipOutcomeMessage({ esito: e }).kind, 'err', e);
    }
    assert.deepEqual(UI.skipOutcomeMessage({ esito: 'boh' }), { kind: 'err', text: 'Il server ha risposto: boh.' });
    assert.deepEqual(UI.skipOutcomeMessage(null), { kind: 'err', text: 'Il server ha risposto: niente.' });
  });

  test('elenco delle bocciature: titolo, e cosa si dice quando la spiegazione non c’è per intero', () => {
    assert.equal(UI.skipsHeadline(0), '');
    assert.equal(UI.skipsHeadline(1), 'Un lavoro bocciato dal controllo di sicurezza');
    assert.equal(UI.skipsHeadline(3), '3 lavori bocciati dal controllo di sicurezza');
    assert.equal(UI.skipReasonNote({ motivo: 'tutto qui' }), '');
    assert.match(UI.skipReasonNote({ motivo: 'x', motivoTagliato: true }), /continua/);
    assert.match(UI.skipReasonNote({ motivo: '', motivoIlleggibile: true }), /non si apre/);
    assert.match(UI.skipReasonNote({ motivo: '   ' }), /non ha lasciato una spiegazione/);
  });
});

describe('voci che si vedono davvero (#1502)', () => {
  test('i caratteri di controllo e di formato si scrivono per esteso, tabulazione e a capo restano', () => {
    assert.equal(UI.caratteriVisibili('if (ok)‮ { evil() }⁦'), 'if (ok)⟨U+202E⟩ { evil() }⟨U+2066⟩');
    assert.equal(UI.caratteriVisibili('a\u0000b​c­d'), 'a⟨U+0000⟩b⟨U+200B⟩c⟨U+00AD⟩d');
    assert.equal(UI.caratteriVisibili('tag\u{E0041}'), 'tag⟨U+E0041⟩');
    assert.equal(UI.caratteriVisibili('\triga\nseconda\r'), '\triga\nseconda\r');
    assert.equal(UI.caratteriVisibili('שלום ok'), 'שלום ok', 'le lettere da destra a sinistra sono testo, non invisibili');
    assert.equal(UI.caratteriVisibili(null), '');
    assert.equal(UI.doveVoce({ file: 'src/‮sj.txt', riga: 3 }), 'src/⟨U+202E⟩sj.txt:3');
  });

  // #3793: ciò che a schermo non si disegna non è solo controllo e formato.
  test('riempitivi, selettori fuori posto e separatori si scrivono per esteso; emoji, tasti e testo normale restano', () => {
    const scritto = (cp) => `⟨U+${cp.toString(16).toUpperCase().padStart(4, '0')}⟩`;
    const due = (s) => UI.caratteriVisibili(UI.caratteriVisibili(s));
    for (const cp of [0x034F, 0x115F, 0x1160, 0x17B4, 0x17B5, 0x180B, 0x180C, 0x180D, 0x180F, 0x2800, 0x3164, 0xFFA0,
      0x2028, 0x2029, 0xFE00, 0xFE0E, 0xFE0F, 0xE0100, 0xE01EF]) {
      for (const prima of ['a', '1']) {
        const s = `${prima}${String.fromCodePoint(cp)}b`;
        assert.equal(UI.caratteriVisibili(s), `${prima}${scritto(cp)}b`);
        assert.equal(due(s), UI.caratteriVisibili(s), 'due volte come una');
      }
    }
    assert.equal(due('❤\uFE0F\uFE0F'), '❤⟨U+FE0F⟩⟨U+FE0F⟩', 'dopo un’emoji ne serve uno solo');
    assert.equal(due('❤\uFE01'), '❤⟨U+FE01⟩');
    for (const s of ['❤\uFE0F ok', '☎\uFE0E', '✌🏽\uFE0F', '1\uFE0F\u20E3 #\uFE0F\u20E3', '👍🏽 🇮🇹', 'a\u00A0= 1;', 'perché città', 'שָׁלוֹם']) {
      assert.equal(UI.caratteriVisibili(s), s);
    }
    assert.equal(UI.doveVoce({ file: 'src/a\u00A0b c.js', riga: 3 }), 'src/a⟨U+00A0⟩b c.js:3');
  });

  test('si contano le voci oltre le prime dodici e quelle che il server non ha mandato', () => {
    const voci = (n) => Array.from({ length: n }, (_, i) => ({ file: `f${i}.js`, testo: 'x' }));
    assert.equal(UI.vociNascoste({ voci: voci(12) }), 0);
    assert.equal(UI.vociNascoste({ voci: voci(14) }), 2);
    assert.equal(UI.vociNascoste({ voci: voci(12), more: 5 }), 5);
    assert.equal(UI.vociNascoste({ items: Array.from({ length: 13 }, String) }), 1, 'anche le righe di un server di prima');
    assert.equal(UI.vociNascoste(null), 0);
  });

  // #2250: il tasto dice cosa fa il clic, e la fusione in volo conta il tempo dal sì.
  test('l’etichetta del tasto a voci chiuse e il tempo trascorso dal sì', () => {
    assert.equal(UI.apriVociText(8), 'Apri le 8 voci');
    assert.equal(UI.apriVociText(1), 'Apri l’altra voce');
    const T = 1_000_000_000;
    assert.equal(UI.trascorsoText(T, T), 'da 0 s');
    assert.equal(UI.trascorsoText(T, T + 42_400), 'da 42 s');
    assert.equal(UI.trascorsoText(T, T + 245_000), 'da 4 min 05 s');
    assert.equal(UI.trascorsoText(T, T + (2 * 60 + 3) * 60_000), 'da 2 h 3 min');
    assert.equal(UI.trascorsoText(T, T - 5000), 'da 0 s', 'un orologio indietro non dà tempi negativi');
    assert.equal(UI.trascorsoText(0, T), '');
  });
});
