// #2378 — il testo scritto nei campi dei siti che non si perde: la pagina, la firma dei campi e il loro abbinamento al
// ritorno, scadenza e tetti, e il magazzino del main con chi è ammesso (incognito, Privacy, delicate, sito spento).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const R = require('../../src/shared/testoDeiCampi.js');

const firma = (x = {}) => R.firmaPulita({ tag: 'textarea', ordine: 0, ...x });
const DAY = 24 * 60 * 60 * 1000;

test('la pagina si ritrova senza ancora; fuori dal web non c\'è pagina', () => {
  assert.equal(R.chiavePagina('https://esempio.it/post/12?x=1#commenti'), 'https://esempio.it/post/12?x=1');
  assert.equal(R.chiavePagina('http://esempio.it'), 'http://esempio.it/');
  for (const u of ['filo://newtab/', 'file:///c/a.html', 'about:blank', '', null, 'non un indirizzo']) assert.equal(R.chiavePagina(u), '');
});

test('la firma descrive solo i campi di testo libero', () => {
  assert.deepEqual(R.firmaPulita({ tag: 'INPUT', id: 'a', nome: 'n', etichetta: 'Nome', ordine: 2 }),
    { tag: 'input', tipo: 'text', id: 'a', nome: 'n', etichetta: 'Nome', ordine: 2, contesto: '' });
  // Il contesto perde cifre, maiuscole e spazi doppi, e tiene la parte più vicina alla casella.
  assert.equal(R.firmaPulita({ tag: 'textarea', contesto: 'Carla  · 3 min fa\nIo porto il DOLCE' }).contesto, 'carla · min fa io porto il dolce');
  assert.equal(R.firmaPulita({ tag: 'textarea', contesto: `${'a'.repeat(500)}fine` }).contesto.slice(-4), 'fine');
  assert.equal(R.firmaPulita({ tag: 'textarea', tipo: 'qualunque' }).tipo, '');
  for (const tipo of ['password', 'date', 'checkbox', 'hidden', 'file', 'color']) assert.equal(R.firmaPulita({ tag: 'input', tipo }), null, tipo);
  assert.equal(R.firmaPulita({ tag: 'div' }), null);
  assert.equal(R.firmaPulita(null), null);
  assert.equal(R.firmaPulita({ tag: 'input', id: 'x'.repeat(5000) }).id.length, 200);
});

// #3727 — riscritto a mano, chi lo allunga in un posto lascia una casella tenuta che la ricerca del pulsante non vede.
test('i tipi di casella in cui si scrive stanno solo fra le regole comuni', () => {
  for (const f of ['testoDeiCampi', 'firmaDeiCampi', 'editorDelSito']) {
    const codice = readFileSync(new URL(`../../src/content/${f}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(codice, /\b(email|tel)\b/, f);
  }
});

// #2378.2 — gli editor dei siti.
test('un editor ha una firma sua, che non si abbina mai a una casella con la stessa etichetta', () => {
  assert.deepEqual(R.firmaPulita({ tag: 'EDITOR', tipo: 'text', etichetta: 'Scrivi un messaggio', ordine: 1 }),
    { tag: 'editor', tipo: '', id: '', nome: '', etichetta: 'Scrivi un messaggio', ordine: 1, contesto: '' });
  const salvati = [{ firma: firma({ tag: 'editor', etichetta: 'Messaggio' }), valore: 'dall\'editor' }];
  assert.deepEqual(R.abbina(salvati, [{ indice: 0, firma: firma({ etichetta: 'Messaggio' }) }]), []);
  assert.deepEqual(R.abbina(salvati, [{ indice: 3, firma: firma({ tag: 'editor', etichetta: 'Messaggio', ordine: 2 }) }]).map((f) => f.indice), [3]);
});

test('un editor si tiene fuori dai documenti, dalle chat senza conversazione nell\'indirizzo e dalle app che aprono i loro posti nell\'ancora', () => {
  // Il nome di un punto della pagina non è un posto dell'app.
  for (const a of ['#commenti', '#comment-123', '#Più_letti', '#_top']) assert.equal(R.editorAmmesso(`https://blog.esempio.it/post${a}`), true, a);
  for (const a of ['#/chat', '#!/stanza', '#@mario', '#-100123', '#123', '#a=1&b=2', '#inbox/FMfcg', '#stanza:server', '#%E0%A4%A']) {
    assert.equal(R.editorAmmesso(`https://chat.esempio.it/${a}`), false, a);
  }
  for (const u of ['https://chatgpt.com/c/123', 'https://www.youtube.com/watch?v=abc', 'https://discord.com/channels/1/2',
    'https://www.reddit.com/r/italy/comments/x/titolo/', 'https://forum.esempio.it/discussione/7#']) assert.equal(R.editorAmmesso(u), true, u);
  for (const u of ['https://docs.google.com/document/d/1/edit', 'https://www.notion.so/pagina', 'https://acme.atlassian.net/wiki/x',
    'https://web.whatsapp.com/', 'https://web.telegram.org/k/', 'https://esempio.it/wp-admin/post.php', 'https://app.esempio.it/#/chat/3',
    'https://web.telegram.org.esempio.it/#@mario', 'filo://newtab/', 'non un indirizzo', '']) assert.equal(R.editorAmmesso(u), false, u);
  // Un dominio che finisce allo stesso modo non è quel sito.
  assert.equal(R.editorAmmesso('https://mynotion.so/x'), true);
});

test('la bozza del sito vince su quella di Filo: la lascia, la toglie accanto alla sua, o la rimette se il sito svuota', () => {
  assert.deepEqual(R.dopoIlSito('mio', 'mio'), { esito: 'resta' });
  assert.deepEqual(R.dopoIlSito('mio', ' \n'), { esito: 'ritenta' });
  assert.deepEqual(R.dopoIlSito('mio', 'del sito'), { esito: 'lascia' });
  assert.deepEqual(R.dopoIlSito('mio testo', 'mio testo\nbozza'), { esito: 'togli', da: 0, a: 10 });
  assert.deepEqual(R.dopoIlSito('mio testo', 'bozza\nmio testo'), { esito: 'togli', da: 5, a: 15 });
  // Dentro una riga più lunga è la bozza del sito che la continua (il messaggio finito dal telefono): resta intera.
  assert.deepEqual(R.dopoIlSito('Ciao Marta', 'Ciao Marta, ci vediamo alle otto'), { esito: 'lascia' });
  assert.deepEqual(R.dopoIlSito('mio', 'bozzamio'), { esito: 'lascia' });
  assert.deepEqual(R.dopoIlSito('mio', 'mio caro\nmio'), { esito: 'togli', da: 8, a: 12 });
  // Il sito ha aggiunto solo un a capo: niente da ritirare.
  assert.deepEqual(R.dopoIlSito('mio', 'mio\n\n'), { esito: 'resta' });
});

test('a un editor il nome non basta: quello che aveva sopra si deve ritrovare, magari più su', () => {
  const sopraAnna = 'allora stasera vieni a cena da noi oppure rimandiamo a domani';
  const ed = (x) => firma({ tag: 'editor', etichetta: 'Scrivi un messaggio', sola: 'e', ...x });
  const salvati = [{ firma: ed({ contesto: sopraAnna }), valore: 'arrivo alle otto' }];
  const qui = (contesto, sopra) => R.abbina(salvati, [{ indice: 0, firma: { ...ed({ contesto }), sopra } }]).length;
  assert.equal(qui(sopraAnna, ''), 1);
  // Un'altra conversazione aperta allo stesso indirizzo, con qualche parola in comune.
  const ufficio = 'buongiorno, il preventivo per la caldaia da noi è pronto, lo mando domani al vostro ufficio';
  assert.equal(qui(ufficio, ufficio), 0);
  // La stessa con altri messaggi arrivati nel frattempo.
  const nuovi = 'porta anche il pane se passi dal forno e poi chiama la zia che ti cerca';
  assert.equal(qui(nuovi, `ciao ${sopraAnna} 12:31 ${nuovi}`), 1);
  // Un testo tenuto senza niente sopra vale come prima.
  assert.equal(R.abbina([{ firma: ed({}), valore: 'x' }], [{ indice: 0, firma: ed({ contesto: nuovi }) }]).length, 1);
  assert.equal(R.ritrova('due parole', 'solo una parola'), false);
  assert.equal(R.ritrova('due parole', 'qui ci sono due parole'), true);
});

// #2378.4 — conversazioni corte, con la stessa lista delle altre a fianco: la lista non dice quale è aperta, decide il nome
// in cima.
const scritte = (...x) => x.join(` ${R.STACCO} `);
test('un editor non torna nella conversazione di un altro, anche con messaggi corti e la stessa lista a fianco', () => {
  const lista = scritte('Conversazioni', 'Anna Rossi', 'Ufficio tecnico', 'Mamma', 'Palestra', 'Condominio via Verdi', 'Gruppo calcetto');
  const chat = (nome, messaggi) => {
    const livelli = [messaggi, nome, lista];
    return firma({ tag: 'editor', etichetta: 'Scrivi', sola: 'e', contesto: [...livelli].reverse().join(' '), livelli });
  };
  const torna = (da, a) => R.abbina([{ firma: da, valore: 'x' }], [{ indice: 0, firma: { ...a, sopra: a.contesto } }]).length === 1;
  const anna = chat('Anna Rossi', 'ciao');
  assert.equal(torna(anna, chat('Anna Rossi', 'ciao')), true);
  assert.equal(torna(anna, chat('Ufficio tecnico', 'ok')), false);
  assert.equal(torna(anna, chat('Ufficio tecnico', 'ciao')), false);
  assert.equal(R.stessaFirma(anna, chat('Ufficio tecnico', 'ok')), false, 'sul disco restano due testi');
  assert.equal(R.stessaFirma(anna, chat('Anna Rossi', 'ciao')), true);
  // Arrivati altri messaggi è ancora la stessa; l'ora che passa anche.
  assert.equal(R.stessoPosto(anna, chat('Anna Rossi', 'ciao come stai ci vediamo dopo')), true);
  assert.equal(R.stessoPosto({ livelli: ['3 min fa', 'La torta di mele'] }, { livelli: ['un min fa', 'La torta di mele'] }), true);
  // Una firma tenuta da una versione di prima non li ha, e vale come allora.
  assert.equal(R.stessoPosto({}, chat('Anna Rossi', 'ciao')), true);
});

// #3727 — la forma vera del testo sopra: un pezzo per riquadro dal più interno, le scritte separate.
test('una scritta del sito che cambia vicino all\'editor non è un altro posto; un nome in cima che cambia sì', () => {
  const posto = (a, b) => R.stessoPosto(firma({ tag: 'editor', livelli: a }), { livelli: b });
  const ricetta = scritte('La torta di mele della nonna', 'Si sbucciano le mele, si tagliano a fette sottili e si mescolano con lo zucchero.');
  const stessi = [
    ['«Nessun commento» diventa «1 commento»', ['Nessun commento', ricetta], [scritte('1 commento', 'Luca: buonissima, la rifaccio'), ricetta]],
    ['«Sii il primo a commentare» sparisce', ['Sii il primo a commentare', ricetta], ['Luca: buonissima, la rifaccio', ricetta]],
    ['«sta scrivendo» sparisce', ['Anna sta scrivendo', scritte('Anna Bianchi', 'Vieni a cena da noi stasera?')], [scritte('Anna Bianchi', 'Vieni a cena da noi stasera?')]],
    ['un avviso compare', [scritte('Anna Bianchi', 'Vieni a cena?')], ['Sei di nuovo in linea', scritte('Anna Bianchi', 'Vieni a cena?')]],
    ['una testata del sito cambiata, sopra un post intero', [ricetta, `${R.TESTATA}3 notifiche nuove`], [ricetta, `${R.TESTATA}Benvenuto`]],
  ];
  for (const [cosa, a, b] of stessi) assert.equal(posto(a, b), true, cosa);
  const chat = (nome) => [scritte('Oggi', 'ciao', 'Visualizzato'), scritte(nome, 'Attivo ora')];
  const altri = [
    ['stesse scritte e stesso «ciao»', chat('Anna Bianchi'), chat('Marco Rossi')],
    ['nessun messaggio ancora', [scritte('Anna Bianchi', 'Scrivi il primo messaggio')], [scritte('Luca Rossi', 'Scrivi il primo messaggio')]],
    ['il nome nella testata', [scritte('Oggi', 'ciao'), `${R.TESTATA}Messaggi ${R.STACCO} ${R.TESTATA}Anna Bianchi`], [scritte('Oggi', 'ciao'), `${R.TESTATA}Messaggi ${R.STACCO} ${R.TESTATA}Marco Rossi`]],
    ['niente sopra', chat('Anna Bianchi'), []],
    ['il titolo del sito in cima, e messaggi diversi', [scritte('Vieni a cena da noi stasera?'), scritte('La mia posta', 'Anna')], [scritte('Il preventivo è pronto'), scritte('La mia posta', 'Ufficio')]],
  ];
  for (const [cosa, a, b] of altri) assert.equal(posto(a, b), false, cosa);
});

// #3874 — una casella semplice sta anche nei moduli, dove cambia un saluto o un avviso.
test('una casella semplice resta la stessa se cambia una scritta fra altre rimaste, non se cambia la conversazione', () => {
  const posto = (a, b) => R.stessoPosto(firma({ nome: 'm', livelli: a }), { livelli: b });
  assert.equal(posto([scritte('Buongiorno Mario', 'Apri una segnalazione', 'Descrivi il problema')], [scritte('Buonasera Mario', 'Apri una segnalazione', 'Descrivi il problema')]), true);
  assert.equal(posto([scritte('La sessione sta per scadere, salva il lavoro', 'Contattaci', 'Il tuo messaggio')], [scritte('Contattaci', 'Il tuo messaggio')]), true);
  const lunghe = scritte('Posta', ...['Anna', 'Ufficio', 'Palestra', 'Mamma'].map((n) => `${n}: un'anteprima lunga del messaggio che è arrivato per ultimo`));
  assert.equal(posto([scritte('Anna', 'Vieni a cena da noi stasera oppure rimandiamo?'), lunghe], [scritte('Ufficio', 'Buongiorno, il preventivo per la caldaia è pronto'), lunghe]), false);
  // I comandi del pannello, uguali per tutti, non bastano.
  const pannello = (...chi) => [scritte(chi[0], 'Cerca nella chat', 'Silenzia', 'Archivia', ...chi.slice(1), 'Scrivi un messaggio'), 'Messaggi'];
  for (const tag of ['textarea', 'editor']) assert.equal(R.stessoPosto(firma({ tag, livelli: pannello('Anna', 'Vieni a cena stasera?', 'Fammi sapere') }), { livelli: pannello('Ufficio', 'Il preventivo è pronto', 'Lo mandiamo domani') }), false, tag);
  // Un elenco più lungo di quello che si tiene non resta a metà.
  const elenco = scritte('Posta', 'Anna Bianchi', ...Array.from('abcdefghilmnopqrstuvz'.repeat(5), (l, i) => `Persona ${l.repeat(8 + (i % 5))}`));
  const pagina = [scritte('Anna Bianchi', 'Vieni a cena?'), elenco];
  for (const tag of ['textarea', 'editor']) assert.equal(R.stessoPosto(firma({ tag, livelli: R.postoDaTenere(pagina) }), { livelli: pagina }), true, tag);
});

test('una riga comparsa sotto il messaggio non lo cambia; il messaggio di un altro lì sotto sì', () => {
  const T = R.TASTO;
  const r = (pagina, sopra) => ({ righe: pagina.slice(0, sopra).filter((x) => x !== T), blocco: [], unico: 4, fra: 0, tratto: R.trattoDi(pagina.slice(0, sopra), pagina) });
  const torna = (a, b) => R.stessaFirma(firma({ nome: 'r', sola: '', risposta: a }), firma({ nome: 'r', sola: '', risposta: b }));
  const p = ['festa', 'anna', 'auguri', T, 'carla', 'auguri', T];
  const dopo = ['festa', 'anna', 'auguri', T, 'luca', 'grazie', T, 'carla', 'auguri', 'piace a gianni', T];
  assert.equal(torna(r(p, 7), r(dopo, 11)), true);
  assert.equal(torna(r(p, 4), r(dopo, 7)), false, 'la risposta annidata sotto Anna');
  assert.equal(torna(r(p, 4), r(dopo, 11)), false);
});

// #3377.1 — a quale messaggio risponde una casella: `pagina` tutte le scritte, `sopra` quante ne ha sopra la casella,
// `nate` quante di quelle sono comparse con lei.
const risposta = (pagina, sopra, nate = 0) => {
  const r = pagina.map(R.riga).filter(Boolean);
  const qui = pagina.slice(0, sopra).map(R.riga).filter(Boolean);
  const righe = qui.slice(0, qui.length - nate);
  const blocco = qui.slice(qui.length - nate);
  return { righe, blocco, testa: blocco[0] || '', unico: R.quanteUniche(righe, r), fra: 0 };
};
test('una risposta torna sotto il suo messaggio, anche coi messaggi uguali e corti; una conversazione appena aperta coi messaggi nuovi', () => {
  const f = (r, x = {}) => firma({ nome: 'risposta', sola: '', risposta: r, ...x });
  const torna = (da, a, x) => R.abbina([{ firma: f(da), valore: 'x' }], [{ indice: 0, firma: f(a, x) }]).length === 1;
  const barra = ['Mi piace', 'Rispondi', 'Condividi', 'Segnala'];
  const p = (ora) => ['La torta', ...['Anna', 'Bruno', 'Carla'].flatMap((chi) => [chi, ora, 'Auguri!', ...barra])];
  const [aAnna, aCarla] = [risposta(p('adesso'), 8), risposta(p('adesso'), 22)];
  assert.equal(torna(aCarla, risposta(p('3 minuti fa'), 22)), true, 'l\'ora che passa non conta');
  assert.equal(torna(aCarla, risposta(p('adesso'), 8)), false);
  assert.equal(torna(aAnna, risposta(['La torta', 'Dario', 'Che bella', ...barra, ...p('adesso').slice(1)], 14)), true, 'un messaggio nuovo in cima');
  // Lo stesso messaggio è lo stesso testo tenuto, dovunque stia la casella.
  assert.equal(R.stessaFirma(f(aCarla, { ordine: 0 }), f(risposta(p('ieri'), 22), { ordine: 1, contesto: 'altro' })), true);
  assert.equal(R.stessaFirma(f(aCarla), f(aAnna)), false);
  // L'intestazione del modulo, uguale per tutti, nasce con la casella: decide il messaggio che c'era già.
  const conTitolo = (chi) => ['La torta', 'Anna', 'Ciao', 'Carla', 'Auguri'].toSpliced(chi, 0, 'La tua risposta');
  assert.equal(torna(risposta(conTitolo(5), 6, 1), risposta(conTitolo(3), 4, 1)), false);
  assert.equal(torna(risposta(conTitolo(5), 6, 1), risposta(conTitolo(5), 6, 1)), true);
  // La conversazione è nata tutta con la casella, col nome in cima.
  const chat = (chi, ...msg) => ['Posta', chi, ...msg];
  const anna = risposta(chat('Anna Bianchi', 'Vieni a cena stasera?', 'Fammi sapere'), 4, 3);
  assert.equal(torna(anna, risposta(chat('Anna Bianchi', 'Vieni a cena stasera?', 'Fammi sapere', 'Ci sei?'), 5, 4)), true);
  assert.equal(torna(anna, risposta(chat('Anna Bianchi', 'Vieni a cena stasera?', 'Fammi sapere', 'Ci sei?'), 5), { sola: 'n' }), true, 'aperta con la pagina');
  assert.equal(torna(anna, risposta(chat('Ufficio', 'Il preventivo è pronto'), 3, 2)), false);
});

test('un testo lungo si taglia in pezzi corti, in mezzo a una parola e mai dentro un\'emoji, senza perdere niente', () => {
  require('../../src/shared/testoScritto.js');
  require('../../src/content/editorDelSito.js');
  const { aPezzi } = globalThis.SN_EDITOR_SITO;
  assert.deepEqual(aPezzi('corto'), ['corto']);
  for (const t of ['una frase lunga del messaggio\n'.repeat(300), '😀'.repeat(2000), `a${'😀'.repeat(2000)}`, ' '.repeat(3000), 'parola'.repeat(900)]) {
    const p = aPezzi(t);
    assert.equal(p.join(''), t);
    assert.ok(p.length > 1 && p.every((x) => x && x.length <= 1000));
    assert.ok(p.every((x) => x.isWellFormed?.() ?? true));
  }
  // Uno spazio o un a capo in cima a un incolla molti editor lo buttano.
  assert.ok(aPezzi('una frase lunga del messaggio\n'.repeat(300)).every((x) => /^\p{L}/u.test(x)));
});

test('due editor sono gemelli solo se nome e contesto sono gli stessi, e il contesto si legge per ultimo', () => {
  const ed = (x) => firma({ tag: 'editor', etichetta: 'Commenta', contesto: 'la torta di mele', ...x });
  assert.equal(R.gemelli(ed({ ordine: 1 }), ed({ ordine: 4 })), true);
  assert.equal(R.gemelli(ed({}), ed({ contesto: 'il treno per bologna' })), false);
  assert.equal(R.gemelli(ed({}), ed({ id: 'altro' })), false);
  assert.equal(R.gemelli(ed({}), firma({ etichetta: 'Commenta', contesto: 'la torta di mele' })), false);
  // Un nome lunghissimo si accorcia da tutte e due le parti.
  assert.equal(R.gemelli(ed({ nome: 'x'.repeat(300) }), ed({ nome: 'x'.repeat(400) })), true);
  let letti = 0;
  const pigro = ed({ id: 'uno' });
  Object.defineProperty(pigro, 'contesto', { get: () => { letti++; return ''; } });
  assert.equal(R.gemelli(pigro, ed({ id: 'due' })), false);
  assert.equal(letti, 0);
  assert.equal(R.stesseParole('Il post 12 · ieri', 'il post, 13 ieri'), true);
  assert.equal(R.stesseParole('la torta', 'il treno'), false);
});

test('al ritorno ogni testo va nel suo campo: per id, per nome nell\'ordine della pagina, per etichetta', () => {
  const salvati = [
    { firma: firma({ tag: 'input', id: 'oggetto', ordine: 0 }), valore: 'Oggetto' },
    { firma: firma({ nome: 'commento', ordine: 1 }), valore: 'secondo commento' },
    { firma: firma({ nome: 'commento', ordine: 0 }), valore: 'primo commento' },
    { firma: firma({ etichetta: 'Scrivi un messaggio', ordine: 2 }), valore: 'messaggio' },
  ];
  // La pagina rinata: altri ordini e un campo in più, ma gli stessi nomi.
  const presenti = [
    { indice: 0, firma: firma({ tag: 'input', id: 'oggetto', ordine: 3 }) },
    { indice: 1, firma: firma({ nome: 'commento', ordine: 5 }) },
    { indice: 2, firma: firma({ nome: 'commento', ordine: 7 }) },
    { indice: 3, firma: firma({ etichetta: 'Scrivi un messaggio', ordine: 9 }) },
    { indice: 4, firma: firma({ nome: 'altro', ordine: 10 }) },
  ];
  const fatti = R.abbina(salvati, presenti).sort((a, b) => a.indice - b.indice);
  assert.deepEqual(fatti.map((f) => [f.indice, f.valore, f.da]), [
    [0, 'Oggetto', 0], [1, 'primo commento', 2], [2, 'secondo commento', 1], [3, 'messaggio', 3],
  ]);
});

test('un campo senza id, nome ed etichetta torna solo se di quel tipo ce n\'è uno solo, prima e adesso', () => {
  const uno = [{ firma: firma({ ordine: 0 }), valore: 'testo' }];
  assert.deepEqual(R.abbina(uno, [{ indice: 7, firma: firma({ ordine: 3 }) }]).map((f) => f.indice), [7]);
  // Due aree anonime adesso: il testo potrebbe finire in quella sbagliata, e resta da parte.
  assert.deepEqual(R.abbina(uno, [{ indice: 1, firma: firma({ ordine: 0 }) }, { indice: 2, firma: firma({ ordine: 1 }) }]), []);
  // Un tipo diverso non si scambia.
  assert.deepEqual(R.abbina(uno, [{ indice: 1, firma: firma({ tag: 'input', ordine: 0 }) }]), []);
  assert.deepEqual(R.abbina(null, null), []);
});

// #2378.1 — tre caselle «rispondi» uguali, una per messaggio: il testo torna in quella del messaggio a cui rispondeva.
test('fra caselle con lo stesso nome il testo torna in quella del suo messaggio, o al suo posto; mai in un\'altra', () => {
  const risposta = (ordine, contesto) => firma({ nome: 'risposta', ordine, contesto });
  const presenti = [
    { indice: 0, firma: risposta(0, 'Anna: ci vediamo alle otto davanti al cinema?') },
    { indice: 1, firma: risposta(1, 'Bruno: io arrivo un po\' dopo, ho la riunione') },
    { indice: 2, firma: risposta(2, 'Carla: porto io il dolce, qualcuno è allergico?') },
  ];
  const aCarla = [{ firma: risposta(2, 'Carla: porto io il dolce, qualcuno è allergico?'), valore: 'nessuno, grazie!' }];
  assert.deepEqual(R.abbina(aCarla, presenti).map((f) => f.indice), [2]);
  // Un messaggio nuovo in cima sposta tutti: vince il contesto, non il posto.
  const spostati = [{ indice: 9, firma: risposta(0, 'Dario: novità per stasera') }, ...presenti.map((p) => ({ ...p, firma: { ...p.firma, ordine: p.firma.ordine + 1 } }))];
  assert.deepEqual(R.abbina(aCarla, spostati).map((f) => f.indice), [2]);
  // Le cifre cambiate («3 minuti fa» → «5 minuti fa») non contano.
  const conOra = [{ firma: risposta(2, 'Carla · 3 minuti fa · porto io il dolce'), valore: 'x' }];
  assert.deepEqual(R.abbina(conOra, [{ indice: 4, firma: risposta(0, 'Anna · 5 minuti fa · ci vediamo?') }, { indice: 5, firma: risposta(1, 'Carla · 5 minuti fa · porto io il dolce') }])
    .map((f) => f.indice), [5]);
  // Senza contesto (un testo tenuto prima) vale il posto.
  assert.deepEqual(R.abbina([{ firma: risposta(1, ''), valore: 'x' }], presenti).map((f) => f.indice), [1]);
  // La casella di Carla non c'è più, le altre sì: il testo aspetta invece di finire ad Anna.
  assert.deepEqual(R.abbina(aCarla, presenti.slice(0, 2)), []);
  // Nemmeno se in quel momento la casella è una sola: nasce al clic su «Rispondi», una alla volta (#3377).
  assert.deepEqual(R.abbina(aCarla, presenti.slice(0, 1)), []);
  assert.deepEqual(R.abbina(aCarla, [{ indice: 0, firma: risposta(0, '') }]), []);
  // Il nome che basta da solo, prima e adesso (la chat con un messaggio nuovo sopra la casella): torna lo stesso.
  const chat = (contesto, sola) => firma({ nome: 'msg', contesto, sola });
  const ieri = [{ firma: chat('ultimo messaggio di ieri sera', 'n'), valore: 'x' }];
  assert.deepEqual(R.abbina(ieri, [{ indice: 3, firma: chat('tutt\'altro arrivato adesso nella chat', 'n') }]).map((f) => f.indice), [3]);
  assert.deepEqual(R.abbina(ieri, [{ indice: 3, firma: chat('tutt\'altro arrivato adesso nella chat', '') }]), []);
});

test('fra due testi per lo stesso posto torna l\'ultimo scritto, e il contesto uguale vince su quello simile', () => {
  const f = (contesto) => firma({ nome: 'risposta', contesto, sola: '' });
  const prima = { firma: f('carla adesso porto io il dolce va bene'), valore: 'prima', t: 1 };
  const seconda = { firma: f('carla un minuto fa porto io il dolce va bene'), valore: 'seconda', t: 2 };
  for (const salvati of [[prima, seconda], [seconda, prima]]) {
    assert.deepEqual(R.abbina(salvati, [{ indice: 0, firma: seconda.firma }]).map((x) => x.valore), ['seconda']);
    assert.deepEqual(R.abbina(salvati, [{ indice: 0, firma: f('carla poco fa porto io il dolce va bene') }]).map((x) => x.valore), ['seconda']);
  }
  // Il campo che si riconosce da solo resta uno: il testo nuovo prende il posto del vecchio anche se intorno è cambiato.
  const chat = (contesto, ordine) => firma({ nome: 'msg', contesto, ordine, sola: 'n' });
  const p = R.aggiorna(R.aggiorna(null, chat('ieri', 0), 'uno', 1), chat('tutt\'altro', 1), 'due', 2);
  assert.deepEqual(p.campi.map((c) => c.valore), ['due']);
});

test('il nome basta da solo se nessun\'altra casella ce l\'ha, nemmeno con un altro numero, e se non è nata a un clic', () => {
  const c = (x) => ({ tag: 'textarea', tipo: '', id: '', nome: '', etichetta: '', ...x });
  assert.equal(R.solaFra(c({ id: 'msg', nome: 'messaggio' }), [c({ nome: 'altro' })], false), 'in');
  assert.equal(R.solaFra(c({ id: 'risposta-2', nome: 'risposta' }), [c({ id: 'risposta-0', nome: 'risposta' })], false), '');
  assert.equal(R.solaFra(c({ id: 'risposta-83921', nome: 'risposta' }), [c({ id: 'risposta-83920', nome: 'risposta' })], false), 'i');
  // Nata a un clic: vale solo un numero che è di quel messaggio.
  assert.equal(R.solaFra(c({ id: 'casella', nome: 'risposta', etichetta: 'Rispondi' }), [], true), '');
  assert.equal(R.solaFra(c({ id: 'risposta-83921', nome: 'risposta' }), [], true), 'i');
  // Senza nomi: da sola è riconoscibile, con una gemella o aperta da un clic no.
  assert.equal(R.solaFra(c({}), [c({ tag: 'input', tipo: 'text' })], false), 'a');
  assert.equal(R.solaFra(c({}), [c({})], false), '');
  assert.equal(R.solaFra(c({}), [], true), '');
});

test('il contesto si calcola solo se l\'abbinamento lo chiede', () => {
  let letti = 0;
  const pigro = (x) => {
    const f = firma(x);
    Object.defineProperty(f, 'contesto', { enumerable: true, get: () => { letti++; return ''; } });
    return f;
  };
  R.abbina([{ firma: firma({ id: 'unico' }), valore: 'x' }], [{ indice: 0, firma: pigro({ id: 'unico' }) }, { indice: 1, firma: pigro({ nome: 'altro' }) }]);
  assert.equal(letti, 0);
});

test('scaduto, vuoto o oltre il tetto non resta; il resto sì, per quanto sia', () => {
  const ora = 1_800_000_000_000;
  const pagina = (t, valore) => ({ t, campi: [{ firma: firma(), valore, t }] });
  const dati = {
    'https://a.it/': pagina(ora - 8 * DAY, 'vecchio'),
    'https://b.it/': pagina(ora - DAY, 'recente'),
    'https://c.it/': pagina(ora, ''),
    'https://d.it/': pagina(ora, 'x'.repeat(R.VALORE_MAX + 1)),
    'filo://newtab/': pagina(ora, 'di Filo'),
  };
  assert.deepEqual(Object.keys(R.pota(dati, ora, 7)), ['https://b.it/']);
  assert.deepEqual(Object.keys(R.pota(dati, ora, 30)).sort(), ['https://a.it/', 'https://b.it/']);
  assert.deepEqual(Object.keys(R.pota(dati, ora, 1)), []);
  assert.equal(R.pesoTotale(R.pota(dati, ora, 30)), 'vecchio'.length + 'recente'.length);
});

test('un campo si aggiorna al suo posto e se ne va col valore vuoto', () => {
  let p = R.aggiorna(null, firma({ nome: 'a' }), 'uno', 1);
  p = R.aggiorna(p, firma({ nome: 'b' }), 'due', 2);
  p = R.aggiorna(p, firma({ nome: 'a' }), 'uno bis', 3);
  assert.deepEqual(p.campi.map((c) => c.valore), ['due', 'uno bis']);
  p = R.aggiorna(p, firma({ nome: 'a' }), '', 4);
  p = R.aggiorna(p, firma({ nome: 'b' }), '', 5);
  assert.equal(p, null);
});

test('di serie acceso, una settimana; una durata fuori elenco torna quella di serie', () => {
  assert.deepEqual(R.opzioni({}), { attivo: true, giorni: 7 });
  assert.deepEqual(R.opzioni({ testoDeiCampi: { attivo: false, giorni: 30 } }), { attivo: false, giorni: 30 });
  assert.equal(R.opzioni({ testoDeiCampi: { giorni: 365 } }).giorni, 7);
  const C = require('../../src/shared/constants.js');
  assert.deepEqual(R.opzioni((C.DEFAULT_SETTINGS || globalThis.SN_CONST.DEFAULT_SETTINGS)), { attivo: true, giorni: R.GIORNI_DI_SERIE });
});

test('dalla chat si accende, si spegne e si sceglie la durata; una durata che non c\'è è un rifiuto con quelle che ci sono', () => {
  require('../../src/shared/preferences.js');
  const P = globalThis.SN_PREF;
  assert.deepEqual(P.buildPreferencePartial('testo dei campi', 'no').partial, { testoDeiCampi: { attivo: false } });
  assert.deepEqual(P.buildPreferencePartial('conserva il testo', 'sì').partial, { testoDeiCampi: { attivo: true } });
  assert.deepEqual(P.buildPreferencePartial('durata testo dei campi', '30 giorni').partial, { testoDeiCampi: { giorni: 30 } });
  assert.match(P.buildPreferencePartial('durata testo dei campi', '365').rifiuto, /1, 7, 30 giorni/);
});

// ── Il magazzino del main ────────────────────────────────────────────────────────────────────────────────────────────
let impostazioni = {};
globalThis.SN_STORAGE = { getSettings: async () => impostazioni };
const Testo = require('../../src/main/services/testoDeiCampi.js');
const cartella = cartellaTemporanea('filo-testo-campi-');
const FILE = join(cartella, 'testo-dei-campi.json');
test.after(() => togliCartella(cartella));

let ultimoWc = 0;
const mittente = (url, { persistente = true, incognito = false, wc = null } = {}) => ({
  url, isIncognito: incognito, frame: { url },
  wc: wc || { id: ++ultimoWc, session: { isPersistent: () => persistente } },
});
const scrivi = (s, campi) => Testo.daContenuto({ fase: 'scrivi', campi }, s);
const leggi = (s) => Testo.daContenuto({ fase: 'leggi' }, s);
const campo = (valore, x = {}) => ({ firma: { tag: 'textarea', nome: 'messaggio', ordine: 0, ...x }, valore });

test('il testo scritto torna alla pagina, anche dopo un riavvio, e la pagina con l\'ancora è la stessa', async () => {
  impostazioni = {};
  Testo._test.usaFile(FILE);
  const url = 'https://forum.esempio.it/discussione/7';
  assert.deepEqual(await scrivi(mittente(url), [campo('Ciao a tutti, volevo chiedere…')]), { ok: true, segui: true, troppo: 0 });
  Testo.scriviSubito();
  assert.ok(existsSync(FILE));
  assert.match(readFileSync(FILE, 'utf8'), /volevo chiedere/);
  // Riavvio: memoria vuota, si rilegge dal file.
  Testo._test.usaFile(FILE);
  const r = await leggi(mittente(`${url}#risposte`));
  assert.equal(r.segui, true);
  assert.deepEqual(r.campi.map((c) => c.valore), ['Ciao a tutti, volevo chiedere…']);
  assert.deepEqual(await Testo.stato(), { ok: true, pagine: 1, campi: 1 });
});

test('svuotato (anche solo spazi) il campo se ne va; oltre il tetto non si tiene e la pagina lo sa', async () => {
  impostazioni = {};
  Testo._test.usaFile(join(cartella, 'svuota.json'));
  const s = mittente('https://esempio.it/modulo');
  await scrivi(s, [campo('qualcosa'), campo('altro', { nome: 'oggetto' })]);
  await scrivi(s, [campo('   \n ')]);
  assert.deepEqual((await leggi(s)).campi.map((c) => c.valore), ['altro']);
  const r = await scrivi(s, [campo('z'.repeat(R.VALORE_MAX + 1), { nome: 'oggetto' })]);
  assert.deepEqual([r.troppo, r.motivo], [1, 'campo']);
  assert.deepEqual((await leggi(s)).campi, []);
});

test('pieno il magazzino, il testo nuovo si rifiuta col motivo e quello vecchio resta; così una pagina piena di campi', async () => {
  impostazioni = {};
  Testo._test.usaFile(join(cartella, 'pieno.json'));
  const grosso = 'y'.repeat(R.VALORE_MAX);
  const quante = Math.floor(R.TOTALE_MAX / R.VALORE_MAX);
  for (let i = 0; i < quante; i++) assert.equal((await scrivi(mittente(`https://p${i}.it/`), [campo(grosso)])).troppo, 0);
  const r = await scrivi(mittente('https://nuova.it/'), [campo('anche poco')]);
  assert.deepEqual([r.troppo, r.motivo], [1, 'totale']);
  assert.deepEqual(await Testo.stato(), { ok: true, pagine: quante, campi: quante });
  // Lo stesso campo che si accorcia ci sta: conta il suo peso nuovo, non la somma col vecchio.
  assert.equal((await scrivi(mittente('https://p0.it/'), [campo('corto')])).troppo, 0);
  assert.equal((await scrivi(mittente('https://nuova.it/'), [campo('anche poco')])).troppo, 0);

  await Testo.cancellaTutto();
  const s = mittente('https://modulo-lungo.it/');
  const tanti = Array.from({ length: R.CAMPI_PER_PAGINA }, (_, i) => campo(`v${i}`, { nome: `c${i}` }));
  assert.equal((await scrivi(s, tanti)).troppo, 0);
  const oltre = await scrivi(s, [campo('uno di troppo', { nome: 'nuovo' }), campo('cambiato', { nome: 'c0' })]);
  assert.deepEqual([oltre.troppo, oltre.motivo], [1, 'pagina']);
  const tornati = (await leggi(s)).campi;
  assert.equal(tornati.length, R.CAMPI_PER_PAGINA);
  assert.ok(tornati.some((c) => c.valore === 'cambiato') && !tornati.some((c) => c.valore === 'uno di troppo'));
});

test('niente da incognito, sessioni che non restano, pagine delicate, siti dove Filo è spento, Filo stesso, o spento', async () => {
  Testo._test.usaFile(join(cartella, 'esclusi.json'));
  const casi = [
    [{}, mittente('https://esempio.it/a', { incognito: true })],
    [{}, mittente('https://esempio.it/a', { persistente: false })],
    [{}, mittente('https://mail.google.com/mail/u/0/')],
    [{}, mittente('https://www.intesasanpaolo.com/')],
    [{}, mittente('https://www.inps.it/servizi')],
    [{ security: { pagineDelicate: { siti: ['mio-sito.it'] } } }, mittente('https://mio-sito.it/')],
    [{ blocklist: ['esempio.it'] }, mittente('https://www.esempio.it/a')],
    [{ testoDeiCampi: { attivo: false } }, mittente('https://esempio.it/a')],
    [{}, { ...mittente('filo://newtab/'), url: 'filo://newtab/' }],
    [{}, mittente('file:///tmp/pagina.html')],
  ];
  for (const [s, m] of casi) {
    impostazioni = s;
    assert.deepEqual(await scrivi(m, [campo('segreto')]), { ok: true, segui: false }, JSON.stringify([s, m.frame.url, m.isIncognito]));
    assert.equal((await leggi(m)).segui, false);
  }
  impostazioni = {};
  assert.deepEqual(await Testo.stato(), { ok: true, pagine: 0, campi: 0 });
  // L'interruttore vecchio delle delicate non c'è più (#1589): scritto a mano non apre la posta.
  impostazioni = { security: { pagineDelicate: { enabled: false } } };
  assert.equal((await scrivi(mittente('https://mail.google.com/'), [campo('x')])).segui, false);
  // Un sito delicato dove l'utente manda tutto in anticipo ai modelli tiene il testo; uno suo «chiedi sempre» no.
  impostazioni = { security: { privacy: { sitiAnticipo: ['google.com'] } } };
  assert.equal((await scrivi(mittente('https://mail.google.com/'), [campo('x')])).segui, true);
  impostazioni = { security: { privacy: { sitiAnticipo: ['mio-sito.it'] }, pagineDelicate: { siti: ['mio-sito.it'] } } };
  assert.equal((await scrivi(mittente('https://mio-sito.it/'), [campo('x')])).segui, false);
});

// #2378.1 — un riquadro incorporato da un altro sito (una chat d'assistenza) vale quanto la pagina che lo ospita.
test('il riquadro di un altro sito dentro una pagina delicata o un sito spento non tiene niente; dentro una pagina qualunque sì', async () => {
  Testo._test.usaFile(join(cartella, 'riquadri.json'));
  const nelRiquadro = (sopra, dentro) => ({ ...mittente(sopra), frame: { url: dentro } });
  const chat = 'https://assistenza-chat.example/widget';
  const casi = [
    [{}, 'https://www.intesasanpaolo.com/conto'],
    [{}, 'https://mail.google.com/mail/u/0/'],
    [{ security: { pagineDelicate: { siti: ['mio-negozio.it'] } } }, 'https://mio-negozio.it/ordini'],
    [{ blocklist: ['mio-negozio.it'] }, 'https://www.mio-negozio.it/ordini'],
  ];
  for (const [s, sopra] of casi) {
    impostazioni = s;
    assert.deepEqual(await scrivi(nelRiquadro(sopra, chat), [campo('il mio numero di conto è…')]), { ok: true, segui: false }, sopra);
    assert.equal((await leggi(nelRiquadro(sopra, chat))).segui, false);
  }
  impostazioni = {};
  assert.deepEqual(await Testo.stato(), { ok: true, pagine: 0, campi: 0 });
  assert.equal((await scrivi(nelRiquadro('https://blog.esempio.it/post', chat), [campo('domanda')])).segui, true);
  assert.deepEqual(await Testo.stato(), { ok: true, pagine: 1, campi: 1 });
});

test('l\'elenco mostra ogni testo con la sua pagina; se ne toglie uno, e il suo annullo lo rimette', async () => {
  impostazioni = {};
  const f = join(cartella, 'elenco.json');
  Testo._test.usaFile(f);
  await scrivi(mittente('https://uno.it/a'), [campo('primo')]);
  await new Promise((r) => setTimeout(r, 5));
  await scrivi(mittente('https://due.it/b'), [campo('secondo'), campo('terzo', { nome: 'oggetto' })]);
  const e = await Testo.elenco();
  assert.equal(e.ok, true);
  assert.deepEqual(e.testi.map((c) => [c.pagina, c.valore]).sort(), [['https://due.it/b', 'secondo'], ['https://due.it/b', 'terzo'], ['https://uno.it/a', 'primo']]);
  assert.equal(e.testi[e.testi.length - 1].valore, 'primo', 'dal più recente');
  const via = e.testi.find((c) => c.valore === 'secondo');
  assert.deepEqual(await Testo.togli(via.pagina, via.firma), { ok: true, tolto: true, pagine: 2, campi: 2 });
  assert.equal((await Testo.togli(via.pagina, via.firma)).tolto, false);
  Testo.scriviSubito();
  assert.doesNotMatch(readFileSync(f, 'utf8'), /secondo/);
  assert.deepEqual((await leggi(mittente('https://due.it/b'))).campi.map((c) => c.valore), ['terzo']);
  // L'annullo: torna com'era, ma non sopra un testo scritto dopo nello stesso campo.
  assert.equal((await Testo.rimetti(via.pagina, via.firma, via.valore)).rimesso, true);
  assert.deepEqual((await leggi(mittente('https://due.it/b'))).campi.map((c) => c.valore).sort(), ['secondo', 'terzo']);
  assert.equal((await Testo.rimetti(via.pagina, via.firma, 'vecchio')).rimesso, false);
  // Non rimette dove il testo non si tiene più, né con la voce spenta.
  impostazioni = { blocklist: ['uno.it'] };
  const primo = e.testi.find((c) => c.valore === 'primo');
  await Testo.togli(primo.pagina, primo.firma);
  assert.equal((await Testo.rimetti(primo.pagina, primo.firma, primo.valore)).ok, false);
  impostazioni = { testoDeiCampi: { attivo: false } };
  assert.equal((await Testo.rimetti(primo.pagina, primo.firma, primo.valore)).ok, false);
  impostazioni = {};
  assert.equal((await Testo.rimetti('https://uno.it/a#x', primo.firma, primo.valore)).ok, false);
});

test('cancellare li toglie tutti, dal disco; spegnere la voce li toglie già', async () => {
  impostazioni = {};
  const f = join(cartella, 'cancella.json');
  Testo._test.usaFile(f);
  await scrivi(mittente('https://uno.it/'), [campo('uno')]);
  await scrivi(mittente('https://due.it/'), [campo('due'), campo('tre', { nome: 'x' })]);
  assert.deepEqual(await Testo.stato(), { ok: true, pagine: 2, campi: 3 });
  assert.deepEqual(await Testo.cancellaTutto(), { ok: true, pagine: 0, campi: 0 });
  assert.doesNotMatch(readFileSync(f, 'utf8'), /uno|due|tre/);
  await scrivi(mittente('https://uno.it/'), [campo('di nuovo')]);
  Testo.impostazioni({ testoDeiCampi: { attivo: false } });
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(await Testo.stato(), { ok: true, pagine: 0, campi: 0 });
  assert.doesNotMatch(readFileSync(f, 'utf8'), /di nuovo/);
});

test('un file che non si capisce si mette da parte intatto; lo scaduto lascia il disco alla prima lettura', async () => {
  impostazioni = {};
  const f = join(cartella, 'rovinato.json');
  writeFileSync(f, '{ non è json');
  Testo._test.usaFile(f);
  assert.deepEqual((await leggi(mittente('https://esempio.it/'))).campi, []);
  assert.ok(readdirSync(cartella).some((n) => n.startsWith('rovinato.json.rovinato-')));

  const g = join(cartella, 'scaduto.json');
  const vecchio = Date.now() - 8 * DAY;
  writeFileSync(g, JSON.stringify({ v: 1, pagine: { 'https://esempio.it/': { t: vecchio, campi: [{ firma: firma(), valore: 'scaduto da un giorno', t: vecchio }] } } }));
  Testo._test.usaFile(g);
  assert.deepEqual((await leggi(mittente('https://esempio.it/'))).campi, []);
  Testo.scriviSubito();
  assert.doesNotMatch(readFileSync(g, 'utf8'), /scaduto da un giorno/);
});

test('una durata accorciata toglie subito il testo che è già oltre', async () => {
  impostazioni = { testoDeiCampi: { giorni: 30 } };
  Testo._test.usaFile(join(cartella, 'durata.json'));
  const s = mittente('https://esempio.it/vecchio');
  const vero = Date.now;
  try {
    Date.now = () => vero() - 3 * DAY;
    await scrivi(s, [campo('di tre giorni fa')]);
  } finally { Date.now = vero; }
  assert.equal((await Testo.stato()).campi, 1);
  impostazioni = { testoDeiCampi: { giorni: 1 } };
  Testo.impostazioni(impostazioni);
  assert.deepEqual((await leggi(s)).campi, []);
});

test('il main non tiene né restituisce un editor dove la regola non lo ammette, e le caselle lì restano', async () => {
  impostazioni = {};
  Testo._test.usaFile(join(cartella, 'editor.json'));
  const editor = (valore) => ({ firma: { tag: 'editor', etichetta: 'Messaggio', ordine: 0 }, valore });
  const chat = mittente('https://chat.esempio.it/stanza/4');
  await scrivi(chat, [editor('dall\'editor'), campo('dalla casella')]);
  assert.deepEqual((await leggi(chat)).campi.map((c) => c.valore).sort(), ['dall\'editor', 'dalla casella']);
  // La stessa pagina con un'ancora da app: l'editor non torna, la casella sì.
  assert.deepEqual((await leggi(mittente('https://chat.esempio.it/stanza/4#/altra'))).campi.map((c) => c.valore), ['dalla casella']);
  const wa = mittente('https://web.whatsapp.com/');
  await scrivi(wa, [editor('a Marco'), campo('casella')]);
  assert.deepEqual((await leggi(wa)).campi.map((c) => c.valore), ['casella']);
});

test('un messaggio inviato mentre l\'indirizzo cambiava lascia la pagina di partenza; un altro sito non toglie niente', async () => {
  impostazioni = {};
  Testo._test.usaFile(join(cartella, 'partito.json'));
  const firmaEd = { tag: 'editor', etichetta: 'Messaggio', ordine: 0 };
  const nuova = mittente('https://chat.esempio.it/nuova');
  await scrivi(nuova, [{ firma: firmaEd, valore: 'prima domanda' }]);
  const parte = (da) => Testo.daContenuto({ fase: 'partito', pagina: 'https://chat.esempio.it/nuova', firme: [firmaEd] }, mittente(da));
  await parte('https://altro.esempio.it/');
  assert.equal((await leggi(nuova)).campi.length, 1);
  await parte('https://chat.esempio.it/c/12');
  assert.equal((await leggi(nuova)).campi.length, 0);
});

test('la prova dell\'invio arrivata tardi toglie solo quel testo, non quello scritto intanto al suo posto', async () => {
  impostazioni = {};
  Testo._test.usaFile(join(cartella, 'partito-tardi.json'));
  const s = mittente('https://blog.esempio.it/post/3');
  const parte = (valore) => Testo.daContenuto({ fase: 'partito', pagina: 'https://blog.esempio.it/post/3', firme: [campo('').firma], valore }, s);
  await scrivi(s, [campo('il secondo commento')]);
  await parte('il primo commento');
  assert.deepEqual((await leggi(s)).campi.map((c) => c.valore), ['il secondo commento']);
  await parte('il secondo commento');
  assert.deepEqual((await leggi(s)).campi, []);
});

// #3727 — la richiesta decide quando il campo o la pagina non ci sono più.
function inAttesa(nome, { url = 'https://blog.esempio.it/post/9', firma = campo('').firma, ospite = url } = {}) {
  impostazioni = {};
  Testo._test.usaFile(join(cartella, nome));
  const Partito = require('../../src/main/services/testoPartito.js');
  const s = { ...mittente(url), url: ospite };
  const giro = () => new Promise((r) => setTimeout(r, 20));
  const attende = (valore, attesa) => Testo.daContenuto({ fase: 'partito', pagina: url, firme: [firma], valore,
    attesa: { da: Date.now(), testo: valore, mandato: true, tolto: false, ...attesa } }, s);
  const richiesta = (testo, x) => Partito.richiesta(s.wc.id, { partita: Date.now(), testo: globalThis.SN_TESTO_SCRITTO.essenziale(testo), ...x });
  return {
    s, firma, giro, attende, richiesta,
    tenuti: async () => (await Testo.elenco()).testi.map((c) => c.valore),
    // Scritto, e svuotato dal sito sul gesto d'invio.
    mandato: async (valore) => {
      await scrivi(s, [{ firma, valore }]);
      await scrivi(s, [{ firma, valore: '' }]);
      await attende(valore, { tolto: true });
    },
    respinge: async (valore) => { richiesta(valore, { respinto: true }); await giro(); },
  };
}

test('un testo in attesa della prova lascia il disco quando la richiesta riesce, e ci torna se il sito la respinge', async () => {
  const { s, giro, attende, richiesta, tenuti, mandato, respinge } = inAttesa('attesa.json');
  await scrivi(s, [campo('la torta della nonna')]);
  assert.equal(Testo.tiene(s.wc.id), true);
  await attende('la torta della nonna');
  await giro();
  assert.deepEqual(await tenuti(), ['la torta della nonna'], 'senza prova resta');
  richiesta('la torta della nonna', { respinto: true });
  await giro();
  assert.deepEqual(await tenuti(), ['la torta della nonna'], 'respinto resta');
  richiesta('{"corpo":"la torta della nonna"}');
  await giro();
  assert.deepEqual(await tenuti(), []);

  // Tolto sulla parola del gesto, e il sito dice di no: torna.
  await mandato('con la cannella e le mele');
  assert.deepEqual(await tenuti(), []);
  assert.equal(Testo.tiene(s.wc.id), true, 'la richiesta che può dire di no si guarda ancora');
  await respinge('con la cannella e le mele');
  assert.deepEqual(await tenuti(), ['con la cannella e le mele']);
});

test('un no del sito rimette solo un testo che era conservato, mai uno che la pagina aveva taciuto', async () => {
  const { s, firma, attende, tenuti, respinge } = inAttesa('taciuto.json');
  await scrivi(s, [{ firma, valore: 'il numero è' }]);
  await scrivi(s, [{ firma, valore: '' }]);
  await attende('4111 1111 1111 1111', { tolto: true });
  await respinge('4111 1111 1111 1111');
  assert.deepEqual(await tenuti(), []);
});

test('il no del sito arrivato dopo non riporta un testo cancellato, né dove adesso non si conserva', async () => {
  const T = 'la torta della nonna';
  const casi = {
    'cancellati tutti': () => Testo.cancellaTutto(),
    'cancellato dall\'elenco': (a) => Testo.togli('https://blog.esempio.it/post/9', a.firma),
    'funzione spenta': () => { impostazioni = { testoDeiCampi: { attivo: false } }; Testo.impostazioni(impostazioni); },
    'spenta e riaccesa': () => { Testo.impostazioni({ testoDeiCampi: { attivo: false } }); Testo.impostazioni({}); },
    'sito spento': () => { impostazioni = { blocklist: ['blog.esempio.it'] }; },
  };
  for (const [nome, fai] of Object.entries(casi)) {
    const a = inAttesa('annullato.json');
    await a.mandato(T);
    await fai(a);
    await a.respinge(T);
    impostazioni = {};
    assert.deepEqual(await a.tenuti(), [], nome);
  }
  // Un riquadro vale quanto la pagina che lo ospita, spenta nel frattempo.
  const r = inAttesa('ospite.json', { ospite: 'https://negozio.esempio.it/' });
  await r.mandato(T);
  impostazioni = { blocklist: ['negozio.esempio.it'] };
  await r.respinge(T);
  impostazioni = {};
  assert.deepEqual(await r.tenuti(), []);
});
