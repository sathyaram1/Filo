// Si segnala solo quello che l'utente ha chiesto e l'assistente non ha fatto (#2371, #2348, #2364): la regola sul
// messaggio, la mappa degli strumenti del manifesto, e l'invio anonimo uno per voce e per versione.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';
import { casiCose, CASI_COSE } from '../../scripts/banco-corsia.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/capabilities.js');
require('../../src/shared/autoFeedback.js');
const AF = globalThis.SN_AUTO_FEEDBACK;
const Caps = globalThis.SN_CAPABILITIES;
const CAPS = Caps.all();

// #2348: una riflessione sui default dell'interfaccia, e una risposta che a parole nomina menu e impostazioni.
const RIFLESSIONE = 'che sia ereditato non significa che non sia una scelta. i colori della selezione, le animazioni '
  + 'dello scorrimento: Apple li ha decisi decenni fa e tutti li tengono per inerzia, nessuno si chiede più se servono';
const RISPOSTA_ALLA_RIFLESSIONE = 'Hai ragione: ereditare un default è una scelta per omissione. Le convenzioni restano '
  + 'perché nessuno le rimette in discussione; in Filo colori e animazioni li trovi in Preferenze, nella sezione Aspetto.';

test('#2348: un messaggio che riflette, senza chiedere niente, non fa nascere nessuna segnalazione', () => {
  const a = AF.analyzeReply(RISPOSTA_ALLA_RIFLESSIONE, [], RIFLESSIONE, CAPS);
  assert.equal(a.kind, null);
  assert.equal(AF.composeProposal(a, { userMessage: RIFLESSIONE, textReply: RISPOSTA_ALLA_RIFLESSIONE }), null);
  assert.equal(AF.compose(a), null);
});

test('una richiesta vera di una funzione senza strumento fa nascere la proposta, che la nomina', () => {
  const chiesto = 'aprimi una finestra in incognito';
  const reply = 'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
    + 'incognito nella barra laterale: lì quello che visiti non resta.';
  const a = AF.analyzeReply(reply, [], chiesto, CAPS);
  assert.equal(a.kind, 'capability-uncommandable');
  const p = AF.composeProposal(a, { userMessage: chiesto, textReply: reply });
  assert.equal(p.type, 'INVIA_FEEDBACK');
  assert.match(p.testo, /«Finestra in incognito»/);
});

test('chiedeAzione: comandi, richieste cortesi e «non riesco a» sì; riflessioni e domande di istruzioni no', () => {
  const si = [
    'passa alla scheda dopo', 'riapri l\'ultima scheda chiusa', 'salvala per dopo', 'cerca questa immagine',
    'ok, metti il tema scuro', 'Filo, chiudi le schede di youtube', 'puoi passare alla scheda dopo?',
    'mi salvi questa pagina?', 'vorrei che la salvassi', 'fammi vedere le schede chiuse', 'non riesco a tradurre la pagina',
    'per favore riaprila',
  ];
  const no = [
    RIFLESSIONE, 'secondo me il tema chiaro è più leggibile', 'interessante, non ci avevo mai pensato',
    'si passa sempre dalla stessa schermata', 'vorrei capire perché lo fa', 'puoi spiegarmi come funziona?', '',
  ];
  for (const t of si) assert.equal(AF.chiedeAzione(t), true, t);
  for (const t of no) assert.equal(AF.chiedeAzione(t), false, t);
});

// #2349: «metti il tema scuro» più una domanda sul feedback → tema cambiato, nessuna risposta.
test('domandaOltreAlComando: una domanda accanto al comando sì, il comando detto come domanda no', () => {
  assert.equal(AF.domandaOltreAlComando('metti il tema scuro. Cos\'è quel feedback che mi hai proposto?'), true);
  assert.equal(AF.domandaOltreAlComando('metti il tema scuro e dimmi quante schede ho aperto'), true);
  assert.equal(AF.domandaOltreAlComando('puoi mettere il tema scuro?'), false);
  assert.equal(AF.domandaOltreAlComando('metti il tema scuro'), false);
  assert.equal(AF.domandaOltreAlComando(''), false);
});

test('domandaOltreAlComando: «spiegami», «non l\'ho capito», la domanda senza «?» o dopo una virgola sono domande', () => {
  const si = [
    'metti il tema scuro e spiegami cosa era quel feedback che mi hai proposto',
    'metti il tema scuro. perché mi hai proposto quel feedback',
    'apri youtube, quanti video ho visto oggi?',
    'metti il tema scuro; ho letto quel feedback più volte e non l\'ho capito',
    'metti il tema scuro e mi spieghi quel feedback?',
  ];
  const no = ['metti il tema scuro, ok?', 'metti il tema come prima',
    'cerca come si cucina il riso', 'apri il sito, per favore', 'imposta il timer: 5 minuti'];
  for (const t of si) assert.equal(AF.domandaOltreAlComando(t), true, t);
  for (const t of no) assert.equal(AF.domandaOltreAlComando(t), false, t);
});

// #2593: senza un comando la domanda è la richiesta, e l'azione che mostra la cosa cercata le risponde (#1130).
test('domandaOltreAlComando: una domanda sola non è «oltre al comando»; chi chiede di spiegare sì', () => {
  for (const t of ['dov\'è la ricevuta dell\'assicurazione?', 'guarda lo schermo e dimmi cosa vedi', 'cosa c’è nella finestra del conto?']) {
    assert.equal(AF.domandaOltreAlComando(t), false, t);
  }
  assert.equal(AF.domandaOltreAlComando('non ho capito quel feedback, spiegamelo'), true);
});

test('una domanda di parere è discussione: nessuna segnalazione; una che chiede un dato resta una richiesta', () => {
  const casi = [
    ['non trovi strano che tutti i browser abbiano le schede in alto?',
      'Sì, è una convenzione dei vecchi schermi. Al momento non è possibile spostarle in Filo, ma è un\'idea interessante.'],
    ['che sia ereditato non significa che non sia una scelta, no? Apple li ha decisi decenni fa',
      'Hai ragione: ereditare un default è una scelta per omissione. C\'è un problema con le convenzioni: nessuno le discute.'],
    ['secondo te perché nessuno cambia il colore della selezione?', 'Per inerzia: non ho modo di sapere perché, ma succede.'],
    ['mi piacerebbe un mondo senza pubblicità, tu che dici?', 'Sarebbe bello. Non è previsto che Filo blocchi tutto.'],
  ];
  for (const [u, r] of casi) assert.equal(AF.analyzeReply(r, [], u, CAPS).kind, null, u);
  assert.equal(AF.analyzeReply('Non ho accesso ai passi che fai durante il giorno: Filo non legge il contapassi del telefono.',
    [], 'quanti passi ho fatto oggi?', CAPS).kind, 'capability-gap');
});

// #2364: «Salva la pagina per dopo» esiste e ha il suo strumento: dopo un «non posso» non diventa mai una funzione mancante.
test('#2364: una voce del manifesto citata o descritta dopo «non posso» non fa nascere nessuna segnalazione', () => {
  for (const reply of [
    'Non posso fare questa cosa da qui: «Salva la pagina per dopo» lo trovi nella barra laterale, è l\'icona col segnalibro.',
    'Mi dispiace, non posso fare il salvataggio da qui: premi Alt+S e la ritrovi in Aperti per dopo.',
  ]) {
    const a = AF.analyzeReply(reply, [], 'salvala per dopo', CAPS);
    assert.equal(a.kind, null, reply);
    assert.equal(AF.composeProposal(a, { userMessage: 'salvala per dopo', textReply: reply }), null);
    assert.equal(AF.compose(a), null);
  }
});

test('le voci segnalate l\'8 novembre che hanno uno strumento non diventano «non sa azionare»', () => {
  const voci = ['switch-tab-next-prev', 'reopen-closed-tab', 'save-for-later', 'search-image', 'site-own-menu',
    'spellcheck', 'google-account', 'fila-tasto-destro'];
  for (const id of voci) {
    const s = Caps.STRUMENTO[id];
    assert.ok(s && s !== Caps.SOLO_A_MANO, `${id}: nessuno strumento della chat la comanda`);
    const cap = CAPS.find((c) => c.id === id);
    const spiega = `«${cap.title}» lo trovi nel menu del tasto destro: clicca la voce e scegli quello che ti serve, ci metti un attimo.`;
    assert.equal(AF.analyzeReply(spiega, [], 'fallo tu adesso', CAPS).kind, null, id);
    const rifiuto = AF.analyzeReply(`Non posso farlo da qui: ${spiega}`, [], 'fallo tu adesso', CAPS);
    assert.notEqual(rifiuto.kind, 'capability-uncommandable', id);
    assert.equal(rifiuto.capabilityId || null, null, id);
  }
});

// #2371.1: chi ragiona sull'argomento non chiede niente, chi nomina una funzione senza un verbo la sta chiedendo.
const DISCUSSIONE = [
  'perché tutti i browser hanno ancora le schede in alto?', 'come mai nessuno ha mai messo le schede in basso?',
  'cosa pensi delle schede in alto?', 'immagina un browser con le schede in basso: sarebbe meglio?',
  'dimmi cosa pensi delle schede in alto', 'chi ha deciso che le schede stanno in alto?',
  'hai mai notato che le schede stanno in alto?', 'e se le schede stessero in basso?',
  'metti che le schede stiano in basso: cambierebbe qualcosa?', 'cosa cambierebbe con le schede in basso?',
  'tema interessante', 'schede in alto, che noia',
];
const SPIEGA_INCOGNITO = 'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
  + 'incognito nella barra laterale: lì quello che visiti non resta.';

test('le domande di discussione non fanno nascere la proposta, nemmeno dopo «non è possibile in Filo»', () => {
  const reply = 'È una convenzione dei primi browser. Al momento non è possibile spostarle in Filo, ma è un\'idea interessante.';
  for (const u of DISCUSSIONE) {
    const a = AF.analyzeReply(reply, [], u, CAPS);
    assert.equal(a.kind, null, u);
    assert.equal(AF.composeProposal(a, { userMessage: u, textReply: reply }), null, u);
  }
});

test('una funzione nominata senza un verbo di comando è una richiesta: la proposta nasce e la nomina', () => {
  for (const u of ['una finestra in incognito per favore', 'voglio una finestra anonima', 'finestra in incognito',
    'Finestra in incognito, grazie!', 'mi serve una finestra in incognito', 'posso avere una finestra in incognito?',
    // Il verbo non dice quale funzione: «apri» e «nuova» sono anche di «Apri una nuova scheda».
    'mi apri una finestra anonima?', 'apri una nuova finestra anonima']) {
    const a = AF.analyzeReply(SPIEGA_INCOGNITO, [], u, CAPS);
    assert.equal(a.kind, 'capability-uncommandable', u);
    assert.match(AF.composeProposal(a, { userMessage: u, textReply: SPIEGA_INCOGNITO }).testo, /«Finestra in incognito»/);
  }
  for (const u of ['tema scuro', 'Tema scuro!', 'vorrei il tema scuro', 'voglio le schede in basso']) assert.equal(AF.chiedeAzione(u), true, u);
});

test('le parole d\'apertura saltate sono le stesse per tutti: «ok», «poi» e «dai» davanti a un dato', () => {
  for (const apre of ['', 'ok ', 'poi ', 'dai ', 'Filo, ', 'ok dai ']) {
    for (const u of ['quanti crediti mi restano', 'dimmi quante schede ho']) {
      assert.ok(AF.chiedeInformazione(apre + u) || AF.chiedeAzione(apre + u), apre + u);
    }
    assert.equal(AF.chiedeAzione(`${apre}metti il tema scuro`), true, apre);
  }
});

test('il segno del modello vince sulle parole, e senza segno restano le regole', () => {
  const NON_SA = 'Al momento non è possibile spostarle in Filo.';
  const tipo = (u, segnale, r = NON_SA) => AF.analyzeReply(r, [], u, CAPS, { segnale }).kind;
  assert.equal(tipo('metti le schede in basso', ''), 'capability-gap');
  assert.equal(tipo('metti le schede in basso', 'discusso'), null);
  assert.equal(tipo('le schede starebbero bene in basso', ''), null);
  assert.equal(tipo('le schede starebbero bene in basso', 'chiesto'), 'capability-gap');
  assert.equal(tipo('qui in incognito starei più tranquillo', 'chiesto', SPIEGA_INCOGNITO), 'capability-uncommandable');
  // Basta il segno: la risposta ammette la mancanza con parole che nessun elenco conosce, o in due parole.
  for (const r of ['Al momento no, le schede in Filo stanno solo in alto. Puoi riordinarle per colore.', 'Al momento no.']) {
    for (const u of ['si potrebbero mettere le schede in basso?', 'c\'è un modo per mettere le schede in basso?']) assert.equal(tipo(u, 'chiesto', r), 'capability-gap', `${u} ${r}`);
  }
  assert.equal(tipo('finestra in incognito', 'chiesto', 'Non c\'è ancora un comando dalla chat, ma puoi farlo tu: barra laterale, Nuova finestra incognito'), 'capability-uncommandable');
  assert.equal(tipo('vorrei la barra laterale a destra', 'chiesto', 'Si apre solo dal bordo sinistro, non c\'è un\'opzione per spostarla.'), 'capability-gap');
  assert.equal(tipo('il traduttore non funziona', 'chiesto', 'Mi spiace, riprova fra poco.'), 'complaint');
  // Chi voleva le istruzioni le ha avute, anche se il modello sbaglia segno.
  assert.equal(tipo('come faccio ad aprire una finestra in incognito?', 'chiesto', SPIEGA_INCOGNITO), null);
  assert.equal(tipo('come faccio a girare il video?', 'chiesto', 'Clicca col tasto destro sul video e scegli Ruota.'), null);
});

// Sbagliare per eccesso costa una chiamata, sbagliare per difetto lascia l'utente senza risposta.
test('domandaOltreAlComando: ogni parte che non è comando né cortesia richiama l\'assistente', () => {
  const si = [
    'metti il tema scuro. ho letto più volte quel feedback senza capirlo',
    'metti il tema scuro e poi vorrei sapere chi ha scritto quel feedback',
    'metti il tema scuro e mi interessa sapere perché è comparso quel feedback',
    'metti il tema scuro e quel feedback non si capisce',
    'metti il tema scuro. quel feedback l\'hai scritto tu',
    'metti il tema scuro e quel feedback l’hai scritto tu',
    'metti il tema scuro, non lho capito',
    'metti il tema scuro\nquel feedback è strano',
    'metti il tema scuro vorrei sapere chi ha scritto quel feedback',
    'tema scuro. chi ha scritto quel feedback',
  ];
  const no = [
    'metti il tema scuro. grazie!', 'metti il tema scuro e basta', 'ciao, metti il tema scuro per favore',
    'tema scuro', 'scrivi a Marco: arrivo tardi, non aspettarmi', 'Filo, quando puoi, metti il tema scuro',
    'e chiudi le schede di youtube e di gmail', 'cerca romeo e giulietta',
  ];
  for (const t of si) assert.equal(AF.domandaOltreAlComando(t), true, t);
  for (const t of no) assert.equal(AF.domandaOltreAlComando(t), false, t);
});

// #3964: presa per una domanda, richiamava il modello prima dell'OK e la risposta compariva due volte.
test('domandaOltreAlComando: chi ci ripensa non fa una domanda, e una domanda dopo il ripensamento resta tale', () => {
  const no = ['anzi sì, mettilo a 15', 'Anzi sì. Mettilo a 15', 'anzi no, mettilo a 15', 'mettilo a 15, anzi no', 'ho cambiato idea, mettilo a 15',
    'no, ci ho ripensato: mettilo a 15', 'hai ragione, metti il tema scuro', 'mi sono sbagliata, metti il tema scuro', 'come non detto, metti il tema scuro',
    'meglio di sì, metti il tema scuro'];
  const si = ['anzi sì, cos\'è quel limite? mettilo a 15', 'ho cambiato idea, metti il tema scuro e dimmi quante schede ho aperto',
    'anzi sì, metti il tema scuro, si vede male', 'hai ragione su quel feedback, metti il tema scuro'];
  for (const t of no) assert.equal(AF.domandaOltreAlComando(t), false, t);
  for (const t of si) assert.equal(AF.domandaOltreAlComando(t), true, t);
});

// #2371.2: la seconda richiesta corta, nella stessa frase, senza nessuna parola di un elenco.
test('domandaOltreAlComando: una richiesta a parole attaccata al comando richiama l\'assistente', () => {
  const si = [
    'spiega il feedback di prima', 'che significa il feedback?', 'che significa il feedback', 'aiutami a capire il feedback',
    'consigliami un film', 'dammi un parere sul feedback', 'riassumi il feedback', 'racconta una barzelletta',
    // Verbi che nessun elenco conosce.
    'fingi di essere un pirata', 'pensa a un numero', 'dedicami una canzone', 'saluta Marta', 'balla',
    // La stessa richiesta detta in un altro modo.
    'puoi consigliarmi un film?', 'vorrei un parere sul feedback', 'fammi un riassunto del feedback', 'mi consigli un film',
    'un consiglio per stasera', 'il significato del feedback', 'traduci ciao in inglese', 'di che parla il feedback',
    'poi racconta una barzelletta', 'dopo spiega il feedback', 'consigliami',
  ].flatMap((r) => [`metti il tema scuro e ${r}`, `metti il tema scuro, ${r}`]).concat([
    'consigliami un film e metti il tema scuro', 'riassumi il feedback e metti il tema scuro',
    'apri youtube e spiega il feedback', 'apri youtube e consigliami un film', 'apri youtube e parla di te',
    'metti il tema scuro ed elenca i pianeti', 'metti il tema scuro spiega il feedback', 'metti il tema scuro quindi consigliami un film',
    'metti la barra a sinistra, il tema scuro e racconta una barzelletta', 'cerca un ristorante e racconta una barzelletta',
    'chiudi la scheda e inventa una storia', 'Metti il tema scuro E RACCONTA UNA BARZELLETTA 😀',
    'metti il tema scuro,spiega il feedback', 'metti il tema scuro e ricordami cosa ho fatto ieri', 'metti il tema scuro e di\' la tua',
    'metti il tema scuro e una ricetta veloce', 'tema scuro e consigliami un film', 'puoi mettere il tema scuro e raccontare una barzelletta?',
  ]);
  for (const t of si) assert.equal(AF.domandaOltreAlComando(t), true, t);
});

test('domandaOltreAlComando: il seguito del comando non costa una chiamata in più', () => {
  const no = [
    'metti il tema scuro, se è possibile', 'metti il tema scuro, se puoi', 'metti il tema scuro e basta così', 'metti il tema scuro, per ora',
    'metti il tema scuro, giusto?', 'riassumi il feedback', 'dammi un parere sul feedback', 'puoi aiutarmi a mettere il tema scuro?',
    'spiega il testo selezionato', 'cerca frutta e consigli', 'cerca il senato e il consiglio dei ministri', 'per favore, metti il tema scuro',
    'metti il tema scuro! 😀', 'metti la sveglia alle 7 e martedì',
  ];
  for (const t of no) assert.equal(AF.domandaOltreAlComando(t), false, t);
});

// #3760: con meno azioni delle cose chieste il turno non si chiude, e una cosa sola detta con una coda non costa niente.
// Gli stessi casi li misura il classificatore: scripts/banco-corsia.mjs.
test('quante cose chiede il messaggio: la regola sulle parole sui casi etichettati', () => {
  const sbagliati = new Set();
  for (const { m, azioni, manca, risponde } of casiCose()) {
    if (AF.domandaOltreAlComando(m, { azioni, risponde }) !== manca) sbagliati.add(m);
  }
  assert.deepEqual([...sbagliati].sort(), [...CASI_COSE.regolaSbaglia].sort());
});

// Le stesse forme di un comando o di un complemento, ma niente che un'azione secca possa servire (#2371.2, giro 1).
test('domandaOltreAlComando: un verbo dei comandi o un articolo non bastano a dire servita la seconda richiesta', () => {
  const richieste = [
    'fammi una lista di film', 'scrivi una lettera di auguri', 'scrivi una mail al capo', 'crea un quiz', 'trova un sinonimo di bello',
    'ripeti la risposta', 'cambia tono', 'torna al discorso di prima', 'passa alla domanda di prima', 'metti in rima questa frase',
    'aggiungi una battuta', 'chiudi con una battuta', 'la ricetta della carbonara', 'un\'altra barzelletta', 'due film', 'altri consigli',
    'in breve spiega la relatività', 'per cena consigliami qualcosa', 'per il feedback spiega meglio', 'domani che tempo fa',
    'genera cinque nomi per un cane', 'usa parole più semplici', 'l\'altezza dell\'Everest',
  ];
  // Il comando detto col suo verbo, senza, con un refuso, con un verbo ignoto, come divieto.
  const comandi = ['metti il tema scuro', 'apri youtube', 'modalità notte', 'zoom al 120', 'volume al 50', 'meti il tema scuro',
    'schiarisci la pagina', 'mi abbassi la luminosità', 'non mostrare le notizie'];
  for (const c of comandi) for (const r of richieste) assert.equal(AF.domandaOltreAlComando(`${c} e ${r}`), true, `${c} e ${r}`);
  for (const t of ['fammi una lista di film e metti il tema scuro', 'scrivi una lettera di auguri e metti il tema scuro',
    'oscura tutto e spiega il feedback di prima']) assert.equal(AF.domandaOltreAlComando(t), true, t);
});

test('domandaOltreAlComando: tante azioni quante le parti le servono tutte, una di meno no', () => {
  for (const [t, azioni] of [['apri il corriere e la repubblica', 2], ['tema scuro e accento verde', 2], ['tema scuro e bordi tondi', 2], ['metti il tema scuro, la barra a sinistra e apri il corriere', 3],
    ['chiudi la scheda e apri il file delle tasse', 2], ['puoi alzare il volume e abbassare la luminosità?', 2]]) {
    assert.equal(AF.domandaOltreAlComando(t, { azioni }), false, t);
  }
  assert.equal(AF.domandaOltreAlComando('metti il tema scuro, la barra a sinistra e scrivi una lettera', { azioni: 2 }), true);
  for (const t of ['chiudi le schede di amazon, ebay e zalando', 'svegliami alle 7 e mezza',
    'aggiungi al calendario cena con Marta e Luca domani alle 20', 'manda una mail a Marco e Luca: ci vediamo domani, portate il vino',
    'metti la home più semplice, senza notizie', 'metti un timer di 10 minuti per la pasta']) {
    assert.equal(AF.domandaOltreAlComando(t), false, t);
  }
});

// #1830.4: la cortesia non nasconde la domanda accanto al comando, e da sola non è una domanda.
test('domandaOltreAlComando: un comando detto con cortesia, con e senza una domanda accanto', () => {
  const si = [
    'se è possibile metti il tema scuro, quanti video ho visto?', 'se puoi metti il tema scuro, quanti video ho visto?',
    'metti il tema scuro se è possibile. quanti video ho visto oggi?', 'se puoi metti il tema scuro e dimmi quante schede ho aperto',
    'metti il tema scuro, se è possibile, e spiegami quel feedback',
  ];
  const no = [
    'se è possibile metti il tema scuro', 'se puoi metti il tema scuro, grazie', 'metti il tema scuro se puoi', 'metti il tema scuro, se è possibile',
    'metti, se è possibile, il tema scuro', 'metti il tema scuro, è possibile?',
  ];
  for (const t of si) assert.equal(AF.domandaOltreAlComando(t), true, t);
  for (const t of no) assert.equal(AF.domandaOltreAlComando(t), false, t);
  const due = 'se è possibile metti il tema scuro e chiudi youtube';
  assert.deepEqual([1, 2].map((azioni) => AF.domandaOltreAlComando(due, { azioni })), [true, false], due);
});

// #3760: la cortesia fra il verbo e la sua cosa non cambia quante cose chiede il messaggio.
test('domandaOltreAlComando: la cortesia in mezzo al comando si legge come se non ci fosse', () => {
  const una = [
    'mi metti, se riesci, il tema scuro?', 'puoi mettere, per favore, il tema scuro?', 'mi metteresti, se riesci, il tema scuro?', 'mi alzi, per favore, il volume?',
    'metti pure, se puoi, il tema scuro', 'filo, mi metti, per favore, grazie, il tema scuro?', 'metti per favore, il tema scuro', 'metti, per favore il tema scuro',
    'apri, per favore, youtube', 'mi chiudi, per favore, questa scheda?', 'puoi chiudere, per favore, le schede di youtube e gmail?', 'puoi impostare, se riesci, una sveglia alle 7 e un quarto?',
  ];
  const due = [
    'mi metti, se riesci, il tema scuro e chiudi la scheda?', 'puoi mettere, per favore, il tema scuro e abbassare il volume?', 'apri, per favore, youtube e gmail',
    'ricarica, per favore, e metti il tema scuro',
  ];
  const conDomanda = ['mi metti, se riesci, il tema scuro e la ricetta della carbonara?', 'puoi mettere, per favore, il tema scuro e dirmi che ore sono?', 'annulla, per favore, che ore sono'];
  const con = (t) => [1, 2].map((azioni) => AF.domandaOltreAlComando(t, { azioni }));
  for (const t of una) assert.deepEqual(con(t), [false, false], t);
  for (const t of due) assert.deepEqual(con(t), [true, false], t);
  for (const t of conDomanda) assert.deepEqual(con(t), [true, true], t);
});

test('un messaggio enorme non blocca le regole', () => {
  // Il tetto vale per un messaggio, non per la somma: con la somma ogni caso aggiunto lo avvicinava, fino al rosso senza
  // che il codice fosse più lento (#4520). Il più caro costa una trentina di unità sul Windows del cancello.
  const messaggi = [
    ['domandaOltreAlComando', `modalità notte${' e la barra'.repeat(3000)}`],
    ['domandaOltreAlComando', `metti il tema scuro e apri ${'la '.repeat(20000)}`],
    ['domandaOltreAlComando', `apri youtube${' e gmail'.repeat(5000)}`],
    ['domandaOltreAlComando', `apri ${'youtube '.repeat(20000)}`],
    ['domandaOltreAlComando', `metti il tema scuro e ${'poi dopo '.repeat(10000)}x`],
    ['domandaOltreAlComando', `metti il tema scuro e traduci${' la'.repeat(20000)}`],
    ['domandaOltreAlComando', 'metti il tema scuro e '.repeat(5000)],
    ['domandaOltreAlComando', `${'ok poi '.repeat(20000)}x`],
    ['domandaOltreAlComando', `svegliami alle 7${' e 7'.repeat(20000)}`],
    ['domandaOltreAlComando', `sfondo blu e ${'piu '.repeat(20000)}x`],
    ['domandaOltreAlComando', `metti il tema scuro, ${'che perche '.repeat(10000)}x`],
    ['domandaOltreAlComando', `${'metti, per favore, '.repeat(5000)}il tema scuro`],
    ['domandaOltreAlComando', `metti${', per favore'.repeat(10000)}, il tema scuro`],
    ['chiedeInformazione', 'ok ok '.repeat(20000)],
    ['chiedeAzione', 'grazie mille grazie '.repeat(5000)],
  ];
  for (const [regola, testo] of messaggi) {
    const costo = costoInUnita(() => AF[regola](testo), { tetto: 100 });
    assert.ok(costo.entro, `${regola}(«${testo.slice(0, 40)}…»): ${costo.come}`);
  }
});

test('invio anonimo: tre turni uguali sulla stessa voce ne mandano uno; con una versione nuova di nuovo uno', () => {
  const chiave = AF.chiaveInvio({ kind: 'capability-uncommandable', capabilityId: 'switch-tab-next-prev' });
  let registro;
  const partiti = [];
  for (let i = 0; i < 3; i++) {
    const r = AF.primoInvio(registro, '1.4.10', chiave);
    registro = r.registro;
    partiti.push(r.invia);
  }
  assert.deepEqual(partiti, [true, false, false]);
  assert.equal(AF.primoInvio(registro, '1.4.10', AF.chiaveInvio({ kind: 'complaint' })).invia, true, 'un\'altra voce parte');
  const nuova = AF.primoInvio(registro, '1.4.11', chiave);
  assert.equal(nuova.invia, true);
  assert.equal(AF.primoInvio(nuova.registro, '1.4.11', chiave).invia, false);
});
