// Unit test per la rete di sicurezza del "buco muto" (#419) — logica pura in
// src/shared/autoFeedback.js.
//
// Il caso: l'assistente NON ammette niente. La funzione esiste nel manifesto
// delle capacità, l'utente chiede di farla, e lui — che non ha un'azione per
// comandarla — spiega a parole dove cliccare. Quella risposta è indistinguibile
// da una riuscita, quindi finché la segnalazione dipendeva solo dal fatto che
// il modello si ricordasse di emetterla, il buco poteva restare invisibile.
//
// Senza il rilevamento deterministico questi test sono rossi: analyzeReply
// ritorna { kind: null } e nessuna proposta viene composta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/capabilities.js');
require('../../src/shared/autoFeedback.js');
const AF = globalThis.SN_AUTO_FEEDBACK;
// Il manifesto VERO: la rete deve reggere sulle capacità reali di Filo, non su
// un elenco finto costruito attorno al test.
const CAPS = globalThis.SN_CAPABILITIES.all();

// Una voce che nessuno strumento della chat comanda (capabilities.js, STRUMENTO: SOLO_A_MANO).
const CHIESTO = 'apri una finestra in incognito';
const SPIEGAZIONE_MANUALE =
  'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
  + 'incognito nella barra laterale: lì quello che visiti non resta.';

test('spiegazione manuale di una capacità esistente = buco muto riconosciuto', () => {
  const a = AF.analyzeReply(SPIEGAZIONE_MANUALE, [], CHIESTO, CAPS);
  assert.equal(a.kind, 'capability-uncommandable');
  assert.equal(a.capabilityId, 'incognito');
  assert.equal(a.capabilityTitle, 'Finestra in incognito');
});

// #2371: le voci che hanno uno strumento non sono «non sa azionare» (lì è il modello che doveva usarlo).
test('una voce con lo strumento della chat non diventa mai «non sa azionare»', () => {
  const casi = [
    ['metti Filo a schermo intero', 'Per andare a schermo intero clicca l\'icona con le due frecce in alto a destra '
      + 'nella barra di Filo, oppure premi F11: la finestra occupa tutto lo schermo e la barra si riduce.'],
    ['ingrandisci la pagina', 'Per tradurre la pagina premi Ctrl e + sulla tastiera, oppure tieni premuto Ctrl '
      + 'e usa la rotella del mouse: la pagina si ingrandisce di un passo alla volta.'],
    // #504: la traduzione della pagina ha scheda(traduci).
    ['traduci questa pagina in italiano', 'Per tradurre la pagina apri il menu del tasto destro e scegli "Traduci pagina": '
      + 'la traduzione prende il posto del testo originale e puoi tornare indietro quando vuoi.'],
  ];
  for (const [u, r] of casi) assert.equal(AF.analyzeReply(r, [], u, CAPS).kind, null, u);
});

test('vale anche per altre capacità del manifesto', () => {
  const casi = [
    {
      user: 'mostrami il qr code della pagina',
      reply: 'Il QR code della pagina lo trovi nella barra laterale: clicca l\'icona "QR code" '
        + 'e compare il codice da inquadrare col telefono per aprire la stessa pagina.',
      cap: 'qr-code',
    },
  ];
  for (const c of casi) {
    const a = AF.analyzeReply(c.reply, [], c.user, CAPS);
    assert.equal(a.kind, 'capability-uncommandable', c.user);
    assert.equal(a.capabilityId, c.cap, c.user);
  }
});

test('se nel turno l\'assistente ha AGITO non c\'è nessun buco', () => {
  const a = AF.analyzeReply(SPIEGAZIONE_MANUALE, [{ type: 'APRI_URL' }], CHIESTO, CAPS);
  assert.equal(a.kind, null);
});

test('a chi chiede istruzioni le istruzioni si danno: nessuna segnalazione', () => {
  const domande = [
    'come faccio ad aprire una finestra in incognito?',
    'dove si trova il pulsante per aprire una finestra in incognito?',
    'si può aprire una finestra in incognito?',
    'cosa sai fare?',
  ];
  for (const q of domande) {
    assert.equal(AF.analyzeReply(SPIEGAZIONE_MANUALE, [], q, CAPS).kind, null, q);
  }
});

// #474 — sulla risposta vera (una funzione spiegata a parole) la proposta c'è solo se l'utente voleva che la cosa si
// facesse, non se chiedeva. Lo zoom e la traduzione di allora oggi hanno il loro strumento: il caso usa il QR code.
const QR_A_PAROLE = 'Il QR code della pagina lo trovi nella barra laterale: clicca l\'icona "QR code" '
  + 'e compare il codice da inquadrare col telefono per aprire la stessa pagina.';

test('#474: le domande comuni, con ogni grafia, non fanno partire la proposta', () => {
  const domande = [
    'è possibile vedere il qr code della pagina?',
    'c\'è un modo per vedere il qr code della pagina?',
    'qual è il modo per vedere il qr code della pagina?',
    'sai vedere il qr code della pagina?',
    'puoi dirmi come vedere il qr code della pagina?',
    'dimmi come vedere il qr code della pagina',
    // le tre già riconosciute e la variante con l'apostrofo
    'come faccio a vedere il qr code della pagina?',
    'dove si trova il qr code della pagina?',
    'cosa sai fare?',
    'e\' possibile vedere il qr code della pagina?',
    // grafie equivalenti: apostrofo tipografico, maiuscole, «qual'è», accento acuto
    'C’è un modo per vedere il qr code della pagina?',
    'E’ POSSIBILE vedere il qr code della pagina?',
    'qual\'è il modo per vedere il qr code della pagina?',
    'é possibile vedere il qr code della pagina?',
    'c\'e\' un modo per vedere il qr code della pagina?',
  ];
  for (const q of domande) {
    assert.equal(AF.analyzeReply(QR_A_PAROLE, [], q, CAPS).kind, null, q);
  }
});

test('#474: chi vuole la cosa fatta, anche dicendo che non ci riesce, riceve ancora la proposta', () => {
  const guasti = [
    'non riesco a vedere il qr code della pagina',
    'non è possibile vedere il qr code della pagina',
    'non si può vedere il qr code della pagina',
    'non sai vedere il qr code della pagina',
    'mostrami il qr code della pagina',
  ];
  for (const u of guasti) {
    const a = AF.analyzeReply(QR_A_PAROLE, [], u, CAPS);
    assert.equal(a.kind, 'capability-uncommandable', u);
    assert.equal(a.capabilityId, 'qr-code', u);
  }
});

// #1830.1 — le stesse domande con altre parole, anche accanto a una richiesta («vorrei vederlo: c'è una scorciatoia?»).
test('#1830.1: «una scorciatoia», «un\'opzione», «esiste un modo», «sai farlo» sono domande di istruzioni', () => {
  const domande = [
    'c\'è una scorciatoia per vedere il qr code della pagina?', 'c\'è un\'opzione per vedere il qr code della pagina?',
    'C’è un’altra opzione per vedere il qr code della pagina?', 'c\'è una funzione per vedere il qr code della pagina?',
    'cè una scorciatoia per vedere il qr code della pagina?', 'ci sono scorciatoie per vedere il qr code della pagina?',
    'esiste un modo per vedere il qr code della pagina?', 'qual è l\'opzione per vedere il qr code della pagina?',
    'sai ingrandirla?', 'sai farlo?', 'sai farmelo?', 'sai ingrandirmela?',
  ];
  for (const q of domande) {
    assert.equal(AF._isHowtoQuestion(q), true, q);
    assert.equal(AF.analyzeReply(QR_A_PAROLE, [], q, CAPS).kind, null, q);
  }
  for (const coda of ['c\'è una scorciatoia?', 'c\'è un\'opzione?', 'esiste un modo?', 'sai ingrandirlo?']) {
    const q = `vorrei vedere il qr code della pagina, ${coda}`;
    assert.equal(AF.analyzeReply(QR_A_PAROLE, [], q, CAPS).kind, null, q);
  }
  assert.equal(AF._isHowtoQuestion('c\'è una funzione che non va'), false);
});

// #1830.3 — conta la forma della domanda, non il verbo: anche accanto a un desiderio, e anche se il modello segna [[chiesto]].
test('#1830.3: «come lo ingrandisco», «posso», «si riesce a», «sapresti» sono domande con qualunque verbo', () => {
  for (const q of ['come inquadro il qr code della pagina?', 'come lo inquadro il qr code della pagina', 'posso inquadrare il qr code della pagina?',
    'si riesce a inquadrare il qr code della pagina?', 'sapresti inquadrare il qr code della pagina?',
    'sai dirmi come inquadrare il qr code della pagina?', 'è  possibile inquadrare il qr code della pagina?',
    'vorrei sapere come inquadrare il qr code della pagina', 'puoi spiegarmi come inquadro il qr code della pagina?',
    'vorrei vedere il qr code della pagina, come lo inquadro?', 'vorrei vedere il qr code della pagina: si riesce a inquadrarlo?']) {
    for (const segnale of ['', 'chiesto']) assert.equal(AF.analyzeReply(QR_A_PAROLE, [], q, CAPS, { segnale }).kind, null, `${q} ${segnale}`);
  }
  for (const u of ['mostrami il qr code della pagina, sapresti farlo?', 'mostrami il qr code della pagina, si riesce a farlo?',
    'non posso vedere il qr code della pagina', 'la pagina è lunga, non la posso leggere: mostrami il qr code della pagina',
    'vorrei vedere il qr code della pagina, come dico io', 'come detto, mostrami il qr code della pagina',
    'puoi mostrarmi il qr code della pagina?']) {
    assert.equal(AF.analyzeReply(QR_A_PAROLE, [], u, CAPS).capabilityId, 'qr-code', u);
  }
  assert.equal(AF.analyzeReply(QR_A_PAROLE, [], 'posso chiederti di mostrarmi il qr code della pagina?', CAPS, { segnale: 'chiesto' }).capabilityId, 'qr-code');
});

test('#1830.1: la cortesia attorno a una richiesta non la fa diventare una domanda', () => {
  const richieste = [
    'mostrami il qr code della pagina, se è possibile', 'mostrami il qr code della pagina se è possibile',
    'mostrami il qr code della pagina se e\' possibile, grazie', 'mostrami, se è possibile, il qr code della pagina',
    'se è possibile mostrami il qr code della pagina', 'Se puoi mostrami il qr code della pagina',
    'mostrami il qr code della pagina, è possibile?', 'mostrami il qr code della pagina, sai farlo?',
    'mostrami il qr code della pagina se si può fare', 'mostrami il qr code della pagina, se c\'è un modo',
    'mostrami il qr code della pagina, se c\'è una maniera', 'mostrami il qr code della pagina, se esiste un modo',
    'mostrami il qr code della pagina, se c\'è la possibilità', 'mostrami il qr code della pagina, se c\'è una scorciatoia',
    'se è possibile potresti mostrare il qr code della pagina?', 'se è possibile mi mostri il qr code della pagina?',
    'mostrami se è possibile il qr code della pagina', 'mostrami il qr code della pagina se è possibile adesso',
    'mostrami il qr code della pagina, è possibile per te?', 'è possibile? mostrami il qr code della pagina',
    // Accanto a un comando un pulsante nominato racconta, non chiede.
    'mostrami il qr code della pagina, c\'è un pulsante ma non lo trovo', 'mostrami il qr code della pagina, c\'è una funzione apposta',
    'mostrami il qr code della pagina. so che esiste un tasto ma non risponde',
    // Un elenco solo di pronomi: riconosciuti in «sai …» come in «puoi …» e «vorrei …».
    'puoi mostrarmene il qr code della pagina?', 'puoi mostrarglielo, il qr code della pagina?', 'vorrei mandarglieli, i qr code della pagina',
  ];
  for (const u of richieste) {
    const a = AF.analyzeReply(QR_A_PAROLE, [], u, CAPS);
    assert.equal(a.kind, 'capability-uncommandable', u);
    assert.equal(a.capabilityId, 'qr-code', u);
  }
  // Chi chiede davvero se si può, anche con un comando davanti, le istruzioni le vuole.
  for (const q of ['controlla se è possibile vedere il qr code della pagina', 'dimmi se è possibile vedere il qr code della pagina',
    'è possibile vedere il qr code della pagina?', 'è possibile che Filo mostri il qr code della pagina?',
    'mostrami se è possibile vedere il qr code della pagina', 'se è possibile vedere il qr code della pagina dimmi come',
    'mostrami il qr code della pagina, c\'è un pulsante?', 'apri la pagina, e se c\'è un modo per vedere il qr code dimmelo']) {
    assert.equal(AF.analyzeReply(QR_A_PAROLE, [], q, CAPS).kind, null, q);
  }
});

test('#1830.1: «è possibile che … non funzioni mai?» è una lamentela, e la proposta la riporta', () => {
  const zoom = 'Per ingrandire la pagina premi Ctrl e + sulla tastiera, oppure tieni premuto Ctrl e usa la rotella del '
    + 'mouse: la pagina si ingrandisce di un passo alla volta.';
  for (const [u, r, id] of [
    ['è possibile che lo zoom non funzioni mai?', zoom, 'page-zoom'],
    ['possibile che lo zoom della pagina non vada?', zoom, 'page-zoom'],
    ['è possibile che il qr code della pagina non si apra mai?', QR_A_PAROLE, 'qr-code'],
    // Il modo più comune di lamentarsi, e la risposta che nomina altre funzioni.
    ['lo zoom della pagina non funziona mai', zoom, 'page-zoom'],
    ['lo zoom non va più', 'Lo zoom si regola dal menu del tasto destro. Prova a ricaricare la pagina.', 'page-zoom'],
    ['non mi funziona lo zoom', zoom, 'page-zoom'],
    ['la finestra in incognito non funziona', zoom, 'incognito'],
    ['è possibile che la finestra in incognito sia sempre rotta?', zoom, 'incognito'],
  ]) {
    const a = AF.analyzeReply(r, [], u, CAPS);
    assert.equal(a.kind, 'complaint', u);
    assert.equal(a.capabilityId, id, u);
    const p = AF.composeProposal(a, { userMessage: u, textReply: r });
    assert.ok(p.testo.includes(`Ho scritto a Filo: "${u}"`), p.testo);
    assert.ok(p.testo.includes(a.capabilityTitle), p.testo);
    assert.match(p.titolo, /^Non va: /);
    // L'invio anonimo nomina la funzione e non porta le parole dell'utente.
    assert.ok(AF.compose(a).text.includes(id));
    assert.ok(!AF.compose(a).text.includes(u));
  }
  // Un parere, un turno in cui Filo ha agito, una risposta che non rimanda a niente: nessuna proposta.
  assert.equal(AF.analyzeReply(zoom, [], 'secondo te è possibile che lo zoom non funzioni mai?', CAPS).kind, null);
  assert.equal(AF.analyzeReply(zoom, [{ type: 'ZOOM' }], 'è possibile che lo zoom non funzioni mai?', CAPS).kind, null);
  assert.equal(AF.analyzeReply('Strano, di solito va. Che cosa succede quando ci provi?', [], 'è possibile che lo zoom non funzioni mai?', CAPS).kind, null);
});

test('#1830.1: la proposta nomina solo la funzione detta dall\'utente; se non è certa porta la sua frase e basta', () => {
  const r = 'Apri il menu del tasto destro, e se il sito è bloccato vai in Preferenze. Prova a ricaricare la pagina e premi di nuovo il pulsante.';
  for (const u of ['è possibile che i download non partano mai?', 'è possibile che la traduzione non funzioni mai?',
    'il tasto destro non funziona', 'la modalità lettura non funziona', 'filo non funziona più']) {
    const a = AF.analyzeReply(r, [], u, CAPS);
    assert.equal(a.kind, 'complaint', u);
    assert.equal(a.capabilityId || null, null, u);
    const p = AF.composeProposal(a, { userMessage: u, textReply: r });
    assert.doesNotMatch(p.titolo, /Non va/, p.titolo);
    assert.ok(p.testo.includes(`Ho scritto a Filo: "${u}"`), p.testo);
    assert.doesNotMatch(p.testo + p.titolo, /undefined|«»/);
    assert.ok(!AF.compose(a).text.includes(u));
  }
  // Quello che non è di Filo non è una segnalazione, nemmeno se un titolo lo cita di passaggio.
  for (const u of ['la lavatrice non funziona', 'il mio telefono non funziona', 'il mio codice non funziona', 'il mouse non funziona',
    'il filo della lavatrice non funziona', 'è possibile che mio figlio non mi risponda mai?', 'è possibile che il wifi non funzioni mai?']) {
    assert.equal(AF.analyzeReply(r, [], u, CAPS).kind, null, u);
  }
});

test('#1830.1: «è possibile che … non …?» detto come desiderio è una domanda', () => {
  const si = 'Sì: vai in Preferenze, sezione Aspetto, e scegli la voce che ti serve. La trovi in alto a destra.';
  for (const u of ['è possibile che la barra delle schede non si veda?', 'è possibile che Filo non apra la home all\'avvio?',
    'è possibile che i video non partano da soli?', 'è possibile che il menu del tasto destro non compaia sui siti?',
    'è possibile che le notifiche dei siti non appaiano?', 'è possibile che la finestra in incognito non salvi mai la cronologia?',
    'è possibile che lo zoom non funzioni sui siti che scelgo?', 'è possibile che i video non partano mai?',
    'se lo zoom non funziona cosa faccio?', 'perché lo zoom non funziona?']) {
    assert.equal(AF.analyzeReply(si, [], u, CAPS).kind, null, u);
  }
});

test('una risposta senza indicazioni manuali non diventa un buco', () => {
  const risposte = [
    'Lo schermo intero di Filo nasconde la barra delle schede e lascia solo la pagina: '
      + 'è comodo quando guardi un video o leggi un articolo lungo senza distrazioni.',
    'Ci sono tre schede aperte in questo momento: due su Wikipedia e una su GitHub, '
      + 'e nessuna di queste sta riproducendo audio adesso.',
  ];
  for (const r of risposte) {
    assert.equal(AF.analyzeReply(r, [], CHIESTO, CAPS).kind, null, r);
  }
});

test('l\'ammissione esplicita resta il caso di prima (non viene scavalcata)', () => {
  const reply = 'Non sono in grado di esportare le schede in un file da qui: puoi copiarle tu '
    + 'cliccando una per una.';
  assert.equal(AF.analyzeReply(reply, [], 'esporta le schede in un file', CAPS).kind, 'capability-gap');
});

test('composeProposal → segnalazione già scritta che dice "esiste ma non l\'ha fatta"', () => {
  const a = AF.analyzeReply(SPIEGAZIONE_MANUALE, [], CHIESTO, CAPS);
  const p = AF.composeProposal(a, { userMessage: CHIESTO, textReply: SPIEGAZIONE_MANUALE });
  assert.ok(p, 'nessuna proposta composta');
  assert.equal(p.type, 'INVIA_FEEDBACK');
  // Cita la richiesta dell'utente: senza, la segnalazione non è azionabile.
  assert.match(p.testo, /apri una finestra in incognito/i);
  // Dice il punto, per nome (#2348): la funzione c'è, è l'assistente che non la sa azionare.
  assert.match(p.testo, /sa fare «Finestra in incognito», ma l'assistente non ha uno strumento/);
  assert.ok(p.titolo && p.titolo.length <= 60, `titolo strano: ${p.titolo}`);
});

test('la segnalazione anonima resta generica e distinta dai buchi "non esiste"', () => {
  const a = AF.analyzeReply(SPIEGAZIONE_MANUALE, [], CHIESTO, CAPS);
  const auto = AF.compose(a);
  assert.ok(auto, 'nessun auto-feedback composto');
  // Nessun testo dell'utente nella segnalazione che parte senza chiedere.
  assert.doesNotMatch(auto.text, /apri una finestra/i);
  assert.match(auto.clientId, /^auto:capability-gap:uncommandable-incognito$/);
  assert.equal(auto.capabilityGapId, 'uncommandable-incognito');
  // #2371: il titolo e la categoria della voce dal manifesto, così chi la legge capisce di cosa parla.
  assert.match(auto.text, /«Finestra in incognito» \(incognito, Navigazione e schede\)/);
});

test('una parola sola in comune non basta a dire "è questa capacità"', () => {
  // "pagina" compare, ma non identifica nessuna capacità: nessun falso positivo.
  const reply = 'Questa pagina parla di alberi da frutto; se vuoi te la riassumo, '
    + 'oppure dimmi tu quale parte ti interessa e la guardiamo insieme adesso.';
  assert.equal(AF.analyzeReply(reply, [], 'di cosa parla?', CAPS).kind, null);
});
