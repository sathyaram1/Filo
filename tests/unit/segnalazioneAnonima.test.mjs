// #1669 — chi è l'utente non entra nelle segnalazioni scritte da Filo: la regola nel prompt e la rete prima del riquadro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/actionLevels.js');
require('../../src/shared/actionTools.js');
require('../../src/shared/segnalazioneAnonima.js');
require('../../src/shared/autoFeedback.js');
const C = globalThis.SN_CONST;
const A = globalThis.SN_SEGNALAZIONE_ANONIMA;
const AF = globalThis.SN_AUTO_FEEDBACK;

const ID = { nomi: ['Giulia Ferraris'], email: ['giulia.ferraris@example.com'] };

// Nella chat la regola sta nella parte fissa: le descrizioni degli strumenti hanno un tetto di token più stretto.
test('la regola sta nel prompt della chat e in quello dell\'Aiuto', () => {
  const regola = C.SEGNALAZIONE_SENZA_PERSONA;
  assert.match(regola, /terza persona/);
  assert.match(regola, /«utente»/);
  for (const parola of ['nome', 'email', 'città', 'persone', 'dispositivi', 'percorsi', 'note']) assert.ok(regola.includes(parola), parola);
  // #1627: col tono da agente i giudici all'ingresso bloccano la segnalazione.
  assert.match(regola, /niente nomi di strumenti, azioni o funzioni interne.*nessun ordine a chi legge/);
  assert.ok(C.PROMPTS.filoChatStatic().includes(regola), 'chat');
  assert.ok(C.PROMPTS.helpStatic().includes(regola), 'Aiuto sopra una pagina');
  assert.match(C.PROMPTS.filoChatStatic(), /nome dell'utente con parsimonia, e mai in una segnalazione/);
});

test('il caso di #1664: «L\'utente (nome) sta cercando di…» diventa «L\'utente sta cercando di…»', () => {
  assert.equal(A.ripulisci('L\'utente (Giulia) sta cercando di aprire un PDF.', ID), 'L\'utente sta cercando di aprire un PDF.');
  assert.equal(A.ripulisci('L’utente, Giulia Ferraris, vuole il tema scuro.', ID), 'L’utente vuole il tema scuro.');
});

test('nome intero e pezzi del nome diventano «l\'utente», con preposizioni e maiuscole a posto', () => {
  assert.equal(
    A.ripulisci('Giulia vorrebbe aprire i PDF. Ho detto a Giulia di riprovare; il profilo di Giulia Ferraris non si carica, e Ferraris lo ha notato.', ID),
    'L\'utente vorrebbe aprire i PDF. Ho detto all\'utente di riprovare; il profilo dell\'utente non si carica, e l\'utente lo ha notato.',
  );
  assert.equal(A.ripulisci('GIULIA FERRARIS non riesce ad accedere', ID), 'L\'utente non riesce ad accedere');
});

test('un pezzo del nome scritto minuscolo è una parola qualunque e resta', () => {
  const id = { nomi: ['Rosa Bianchi'], email: [] };
  assert.equal(A.ripulisci('Il bottone rosa non si vede. Rosa lo ha chiesto.', id), 'Il bottone rosa non si vede. L\'utente lo ha chiesto.');
});

test('chi si presenta col nome in minuscolo lo perde; «sono» in mezzo alla frase resta un verbo', () => {
  const id = { nomi: ['Luca Moretti'], email: [] };
  assert.equal(A.ripulisci('ciao sono luca, quanti crediti ho?', id), 'ciao sono l\'utente, quanti crediti ho?');
  assert.equal(A.ripulisci('mi chiamo luca e non vedo i crediti', id), 'mi chiamo l\'utente e non vedo i crediti');
  assert.equal(A.ripulisci('Ciao, sono luca! Il tema non va.', id), 'Ciao, sono l\'utente! Il tema non va.');
  assert.equal(A.ripulisci('L\'utente ha scritto «sono luca, aiuto»', id), 'L\'utente ha scritto «sono l\'utente, aiuto»');
  const rosa = { nomi: ['Rosa Bianchi'], email: [] };
  assert.equal(A.ripulisci('le icone sono rosa', rosa), 'le icone sono rosa');
  assert.equal(A.ripulisci('ciao sono rosa, le icone sono rosa', rosa), 'ciao sono l\'utente, le icone sono rosa');
});

test('un nome corto o di una parola sola non mangia le parole comuni', () => {
  assert.equal(A.ripulisci('Al momento il tema va al contrario.', { nomi: ['Al'], email: [] }), 'Al momento il tema va al contrario.');
  assert.equal(A.ripulisci('La luce resta accesa, Luce lo ha notato.', { nomi: ['Luce'], email: [] }), 'La luce resta accesa, l\'utente lo ha notato.');
});

test('dentro un percorso il nome esce anche in minuscolo, e la cartella diventa «utente»', () => {
  assert.equal(A.ripulisci('Il file C:\\Users\\giulia\\Documents\\fattura.pdf non si apre.', ID), 'Il file C:\\Users\\utente\\Documents\\fattura.pdf non si apre.');
  assert.equal(A.ripulisci('Non trova /Users/Giulia/Desktop/foto.png', ID), 'Non trova /Users/utente/Desktop/foto.png');
  assert.equal(A.ripulisci('La cartella /home/ferraris/progetti resta vuota.', ID), 'La cartella /home/utente/progetti resta vuota.');
  assert.equal(A.ripulisci('Il bottone rosa non si vede in /tmp/x', { nomi: ['Rosa Bianchi'], email: [] }), 'Il bottone rosa non si vede in /tmp/x');
});

const prova = (id, casi) => { for (const [prima, dopo] of casi) assert.equal(A.ripulisci(prima, id), dopo); };

test('nome e cognome attaccati o legati escono dai percorsi, dai nomi di file e dal testo', () => {
  prova(ID, [
    ['Non trova /Users/giuliaferraris/Desktop/foto.png', 'Non trova /Users/utente/Desktop/foto.png'],
    ['«C:\\Users\\GiuliaFerraris\\Desktop\\nota.txt» non si apre', '«C:\\Users\\utente\\Desktop\\nota.txt» non si apre'],
    ['La cartella /home/giulia.ferraris/progetti resta vuota.', 'La cartella /home/utente/progetti resta vuota.'],
    ['Il file cv-giulia-ferraris.pdf non si apre.', 'Il file cv-utente.pdf non si apre.'],
    ['CV_Ferraris_Giulia_2026.docx, cvGiuliaFerrarisNuovo.pdf', 'CV_utente_2026.docx, cvutenteNuovo.pdf'],
    ['file:///Users/Giulia%20Ferraris/a.html', 'file:///Users/utente/a.html'],
    ['/Users/giuliaferraris2/x e https://github.com/giulia-ferraris/filo', '/Users/utente2/x e https://github.com/utente/filo'],
    ['L\'utente giuliaferraris non riesce ad accedere. Ho scritto a giulia.ferraris.', 'L\'utente non riesce ad accedere. Ho scritto all\'utente.'],
  ]);
  prova({ nomi: ['Anna Maria De Luca'] }, [
    ['/Users/annadeluca/a /Users/deluca.anna/b /Users/annamariadeluca/c /Users/deluca/d', '/Users/utente/a /Users/utente/b /Users/utente/c /Users/utente/d'],
  ]);
});

test('accenti e apostrofi persi o scritti staccati, come nelle cartelle del Mac', () => {
  prova({ nomi: ['José D\'Angelo'] }, [
    ['/Users/josedangelo/a.txt', '/Users/utente/a.txt'],
    ['/Users/Jose\u0301 D\u2019Angelo/a.txt', '/Users/utente/a.txt'],
    ['/Volumes/disco/foto-jose.png', '/Volumes/disco/foto-utente.png'],
  ]);
});

test('in un nome di file basta un pezzo del nome, in minuscolo; un sito e il testo comune restano', () => {
  prova(ID, [
    ['cv-giulia.pdf e /tmp/foto_ferraris/a', 'cv-utente.pdf e /tmp/foto_utente/a'],
    ['Il documento «cv Giulia Ferraris.pdf» è vuoto', 'Il documento «cv utente.pdf» è vuoto'],
    ['giuliana.pdf e Ferrarista.pdf', 'giuliana.pdf e Ferrarista.pdf'],
    ['La cartella /tmp/a Giulia non piace', 'La cartella /tmp/a l\'utente non piace'],
  ]);
  prova({ nomi: ['Luce Bianchi'] }, [['enel-luce.it non carica, bianchi-luce.it sì', 'enel-luce.it non carica, utente.it sì']]);
  prova({ nomi: ['Rosa Rio'] }, [
    ['il rosario e la barra rosa/verde', 'il rosario e la barra rosa/verde'],
    ['/Users/rosario/a', '/Users/utente/a'],
  ]);
  prova({ nomi: ['Sara Neri'] }, [['Sarà possibile? La barra è rossa.', 'Sarà possibile? La barra è rossa.']]);
  prova({ nomi: ['Luca Moretti'] }, [['Lo dice Luca. Luca riprova.', 'Lo dice l\'utente. L\'utente riprova.']]);
});

test('la cartella personale esce anche col nome diverso da quello dell\'account, e senza account', () => {
  prova({ cartella: 'C:\\Users\\gferra82' }, [
    ['C:\\Users\\gferra82\\Desktop\\nota.txt', 'C:\\Users\\utente\\Desktop\\nota.txt'],
    ['"c:\\\\users\\\\GFERRA82\\\\a" e /mnt/c/Users/gferra82', '"c:\\\\users\\\\utente\\\\a" e /mnt/c/Users/utente'],
    ['C:\\Users\\GFERRA~1\\AppData\\Local\\Temp\\x', 'C:\\Users\\utente\\AppData\\Local\\Temp\\x'],
    ['C:\\Users\\gferra821\\a', 'C:\\Users\\gferra821\\a'],
  ]);
  prova({ cartella: 'C:\\Users\\agenti AI' }, [
    ['C:\\Users\\agenti AI\\Desktop e file:///C:/Users/agenti%20AI/a', 'C:\\Users\\utente\\Desktop e file:///C:/Users/utente/a'],
    ['gli agenti AI non rispondono', 'gli agenti AI non rispondono'],
  ]);
  prova({ cartella: '/home/dev/' }, [['/home/dev/x non legge /dev/null', '/home/utente/x non legge /dev/null']]);
  for (const cartella of ['/root', '', '/', null, undefined]) prova({ cartella }, [['/root/x e /home/y', '/root/x e /home/y']]);
});

test('ripulire due volte i percorsi e i nomi legati dà lo stesso testo', () => {
  const id = { ...ID, cartella: '/Users/gferra82' };
  const una = A.ripulisci('L\'utente giulia.ferraris apre /Users/gferra82/cv-giulia-ferraris.pdf e giuliaferraris2.txt', id);
  assert.doesNotMatch(una, /giulia|ferra/i);
  assert.equal(A.ripulisci(una, id), una);
});

test('un testo lungo si ripulisce in fretta', () => {
  const testo = `${'annamaria'.repeat(20000)} ${'/anna.de.'.repeat(5000)}`;
  const c = costoInUnita(() => A.ripulisci(testo, { nomi: ['Anna Maria De Luca'], cartella: '/Users/annina' }), { tetto: 30, giri: 2 });
  assert.ok(c.entro, c.come);
});

test('un cognome col trattino esce intero e a metà', () => {
  const id = { nomi: ['José Núñez-García'], email: [] };
  assert.equal(A.ripulisci('Núñez dice che il tema scuro non si applica.', id), 'L\'utente dice che il tema scuro non si applica.');
  assert.equal(A.ripulisci('Ho scritto a Núñez-García e a García.', id), 'Ho scritto all\'utente e all\'utente.');
});

test('l\'email dell\'account diventa «l\'utente», le altre si tolgono', () => {
  const t = A.ripulisci('Scrivere a Giulia.Ferraris@example.com o a marco@posta.it per i dettagli.', ID);
  assert.equal(t, 'Scrivere all\'utente o a [email] per i dettagli.');
  assert.ok(!/@/.test(A.ripulisci('contatto: chiunque.sia@dominio.co.uk', { nomi: [], email: [] })));
});

test('Filo non è mai un nome, e la rete senza identità lascia il testo com\'è', () => {
  assert.equal(A.ripulisci('Filo non apre i PDF', { nomi: ['Filo'], email: [] }), 'Filo non apre i PDF');
  assert.equal(A.ripulisci('Filo non apre i PDF', null), 'Filo non apre i PDF');
  assert.equal(A.ripulisci('', ID), '');
});

test('ripulire due volte dà lo stesso testo: richiesta e conferma firmano uguale', () => {
  const una = A.ripulisci('L\'utente (Giulia) ha scritto da giulia.ferraris@example.com a Giulia Ferraris.', ID);
  assert.equal(A.ripulisci(una, ID), una);
});

test('il nome che la memoria ricorda: con l\'utente come soggetto, non quello del cane', () => {
  const ricordo = [
    '- L\'utente si chiama Luca Moretti e lavora come grafico.',
    'Il suo cane si chiama Rex.',
    'Preferisce essere chiamato Max.',
    'Nome: Anna',
    '- Si chiama Paolo.',
    'L\'utente vuole che l\'assistente si chiami Filo.',
  ].join('\n');
  const nomi = A.nomiDalRicordo(ricordo);
  assert.deepEqual(nomi.sort(), ['Anna', 'Luca Moretti', 'Max', 'Paolo']);
  assert.equal(A.ripulisci('Luca non riesce a salvare.', { nomi, email: [] }), 'L\'utente non riesce a salvare.');
});

test('la proposta automatica passa dalla stessa rete prima di citare il messaggio', () => {
  const p = AF.composeProposal({ kind: 'capability-gap' }, {
    userMessage: 'Sono Giulia Ferraris, mandami il riepilogo a giulia.ferraris@example.com ogni sera',
    textReply: 'Non posso mandarti email da sola, Giulia. Puoi farlo dalla posta.',
    identita: ID,
  });
  assert.ok(!/Giulia|Ferraris|@/.test(p.testo), p.testo);
  assert.ok(!/Giulia|Ferraris|@/.test(p.titolo), p.titolo);
  assert.match(p.testo, /Sono l'utente, mandami il riepilogo all'utente ogni sera/);
  assert.match(p.titolo, /^Sono l'utente/);
});

test('l\'informativa sulla privacy lo dice, e non promette indirizzo e titolo della pagina dalla chat', () => {
  const md = readFileSync(new URL('../../transparency/privacy-completa.md', import.meta.url), 'utf8');
  const sezione = md.slice(md.indexOf('## I feedback'), md.indexOf('## I crediti'));
  assert.match(sezione, /accetti in chat porta meno cose/);
  assert.match(sezione, /Niente indirizzo o titolo della pagina/);
  assert.ok(!/accettando quello che Filo ti propone in chat/.test(sezione));
  assert.match(sezione, /senza il tuo nome né altri tuoi dati/);
  assert.ok(!/accettando quello che Filo ti propone in chat, parte un documento con il testo, l'indirizzo/.test(sezione));
});
