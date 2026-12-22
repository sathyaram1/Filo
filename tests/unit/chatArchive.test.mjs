// Unit test della logica pura dell'archivio delle chat (#525,
// src/shared/chatArchive.js).
//
// Il feedback: una chat con Filo viveva solo nella pagina aperta e tornando
// alla home spariva. La regola scelta è «salva tutto, classifica, nascondi» —
// mai «decidi cosa buttare»: un errore di classificazione così costa un clic
// in più, nell'altro verso costa una chat persa per sempre. Quasi tutti gli
// assert qui sotto difendono quel verso.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/chatArchive.js';

const CA = globalThis.SN_CHAT_ARCHIVE;

const chat = (over = {}) => ({
  id: 'c1',
  title: '',
  kind: null,
  closedAt: '2026-09-03T10:00:00.000Z',
  messages: [
    { role: 'user', text: 'Secondo te la coscienza è emergente?' },
    { role: 'filo', text: 'Dipende da cosa intendi per emergente.' },
  ],
  ...over,
});

// ── Il verso in cui si sbaglia ───────────────────────────────────────────────

test('tutto ciò che non è riconoscibile come "comando" resta una conversazione', () => {
  assert.equal(CA.normalizeKind('comando'), 'comando');
  assert.equal(CA.normalizeKind('COMANDO'), 'comando');
  assert.equal(CA.normalizeKind('conversazione'), 'conversazione');
  // Il modello ha risposto una cosa sua, o non ha risposto: si vede.
  assert.equal(CA.normalizeKind('boh'), 'conversazione');
  assert.equal(CA.normalizeKind(''), 'conversazione');
  assert.equal(CA.normalizeKind(null), 'conversazione');
  assert.equal(CA.normalizeKind(undefined), 'conversazione');
});

test('senza tipo la chat si vede: nascondere è una decisione, mostrarla è il default', () => {
  assert.equal(CA.isVisibleByDefault(chat({ kind: null })), true);
  assert.equal(CA.isVisibleByDefault(chat({ kind: 'conversazione' })), true);
  assert.equal(CA.isVisibleByDefault(chat({ kind: 'comando' })), false);
  // Un tipo scritto male non è «comando»: nel dubbio si vede.
  assert.equal(CA.isVisibleByDefault(chat({ kind: 'qualcosa' })), true);
});

// ── Titolo ───────────────────────────────────────────────────────────────────

test('senza modello il titolo è il primo messaggio dell’utente, non una riga vuota', () => {
  const t = CA.fallbackTitle(chat().messages);
  assert.equal(t, 'Secondo te la coscienza è emergente?');
});

test('il ripiego salta i messaggi vuoti e quelli di Filo', () => {
  const t = CA.fallbackTitle([
    { role: 'filo', text: 'Ciao!' },
    { role: 'user', text: '   ' },
    { role: 'user', text: 'Metti una sveglia alle 7' },
  ]);
  assert.equal(t, 'Metti una sveglia alle 7');
});

test('una chat senza testo non resta senza nome', () => {
  assert.equal(CA.fallbackTitle([]), 'Chat senza testo');
  assert.equal(CA.fallbackTitle(null), 'Chat senza testo');
});

test('una chat in cui ha parlato solo Filo prende comunque il nome da quello che c’è', () => {
  // Succede con un comando con lo slash: l'utente scrive «/help», a schermo
  // compare solo la risposta di Filo. «Chat senza testo» su una chat piena di
  // testo è una bugia in elenco.
  const t = CA.fallbackTitle([{ role: 'filo', text: '/home, /clear — ricarica la dashboard' }]);
  assert.equal(t, '/home, /clear — ricarica la dashboard');
});

test('l’anteprima non ripete il titolo: quando il titolo È il primo messaggio, mostra il pezzo dopo', () => {
  const messages = [
    { role: 'user', text: 'Discutiamo di Epicuro e del piacere' },
    { role: 'filo', text: 'Volentieri: Epicuro distingue i piaceri…' },
  ];
  // Titolo di ripiego (nessun modello): è il primo messaggio.
  const senzaModello = CA.toIndexEntry({ id: 'c1', messages });
  assert.equal(senzaModello.title, 'Discutiamo di Epicuro e del piacere');
  assert.notEqual(senzaModello.excerpt, senzaModello.title);
  assert.ok(senzaModello.excerpt.startsWith('Volentieri'), senzaModello.excerpt);

  // Titolo generato: l'anteprima torna a essere quello che ha scritto l'utente.
  const conModello = CA.toIndexEntry({ id: 'c1', title: 'Epicuro e il piacere', messages });
  assert.equal(conModello.excerpt, 'Discutiamo di Epicuro e del piacere');

  // Nient'altro da mostrare: meglio niente che un'eco del titolo.
  const sola = CA.toIndexEntry({ id: 'c2', messages: [messages[0]] });
  assert.equal(sola.excerpt, '');
});

test('un titolo lunghissimo si accorcia sulla parola, e lo dichiara', () => {
  const t = CA.clampTitle('parola '.repeat(60));
  assert.ok(t.length <= CA.TITLE_MAX + 1, `titolo troppo lungo: ${t.length}`);
  assert.ok(t.endsWith('…'), 'un titolo tagliato deve dirlo');
  assert.ok(!t.includes('  '), 'niente spazi doppi');
});

test('un titolo che finisce su un’emoji non lascia mezzo carattere', () => {
  // 100 emoji: oltre il tetto, e ognuna è una coppia surrogata. Tagliando per
  // unità UTF-16 resterebbe un surrogato solitario (glifo rotto).
  const t = CA.clampTitle('🙂'.repeat(100));
  for (const ch of t) assert.ok(ch.codePointAt(0) !== 0xfffd, 'carattere spezzato nel titolo');
  assert.ok(!/[\uD800-\uDBFF]$/.test(t.replace(/…$/, '')), 'surrogato solitario in coda');
});

// ── Lettura della risposta del classificatore ────────────────────────────────

test('il JSON del classificatore si legge nudo, dentro un blocco markdown e sporco di testo', () => {
  const m = chat().messages;
  assert.deepEqual(
    CA.parseTriage('{"tipo":"comando","titolo":"Sveglia alle 7"}', m),
    { title: 'Sveglia alle 7', kind: 'comando' },
  );
  assert.deepEqual(
    CA.parseTriage('```json\n{"tipo":"conversazione","titolo":"Coscienza"}\n```', m),
    { title: 'Coscienza', kind: 'conversazione' },
  );
  assert.deepEqual(
    CA.parseTriage('Ecco: {"tipo":"comando","titolo":"Tema scuro"} spero vada bene', m),
    { title: 'Tema scuro', kind: 'comando' },
  );
});

test('una risposta illeggibile non costa il titolo, e lascia la chat in vista', () => {
  const m = chat().messages;
  const r = CA.parseTriage('...non ho capito...', m);
  assert.equal(r.kind, 'conversazione');
  assert.equal(r.title, 'Secondo te la coscienza è emergente?');
});

test('una risposta a una parola vale come tipo', () => {
  assert.equal(CA.parseTriage('comando', chat().messages).kind, 'comando');
});

test('un JSON senza titolo prende comunque quello di ripiego', () => {
  const r = CA.parseTriage('{"tipo":"comando"}', chat().messages);
  assert.equal(r.kind, 'comando');
  assert.equal(r.title, 'Secondo te la coscienza è emergente?');
});

// ── Trascrizione mandata al classificatore ───────────────────────────────────

test('una chat corta va al classificatore intera, con chi ha detto cosa', () => {
  const t = CA.transcriptForTriage(chat().messages, 4000);
  assert.match(t, /^Utente: Secondo te la coscienza/);
  assert.match(t, /Filo: Dipende da cosa intendi/);
});

test('una chat lunghissima manda testa e coda, e dichiara il buco in mezzo', () => {
  const messages = [];
  for (let i = 0; i < 400; i++) {
    messages.push({ role: 'user', text: `domanda numero ${i} con del testo attorno` });
    messages.push({ role: 'filo', text: `risposta numero ${i} con del testo attorno` });
  }
  messages[0].text = 'PRIMA RIGA RICONOSCIBILE';
  messages[messages.length - 1].text = 'ULTIMA RIGA RICONOSCIBILE';
  const t = CA.transcriptForTriage(messages, 4000);
  assert.ok(t.length < 4500, `trascrizione fuori misura: ${t.length}`);
  assert.match(t, /PRIMA RIGA RICONOSCIBILE/);
  assert.match(t, /ULTIMA RIGA RICONOSCIBILE/);
  // Il taglio non è muto: senza questa riga «continua» sembra la fine.
  assert.match(t, /parte centrale della conversazione omessa/);
});

test('rilette con l\'id, la parte omessa di una chat lunghissima si legge davvero, a pezzi, coi numeri che la trascrizione stessa dà', () => {
  const lungo = 'a'.repeat(100000) + ' SEGNO-DEL-MEZZO-77 ' + 'b'.repeat(100000);
  const messages = [{ role: 'user', text: lungo }, { role: 'filo', text: 'Letto.' }];
  const prima = CA.transcriptForReading(messages);
  assert.doesNotMatch(prima, /SEGNO-DEL-MEZZO-77/);
  const da = Number(prima.match(/da = (\d+)/)[1]);
  let letto = '';
  let pos = da;
  for (let giri = 0; giri < 20 && pos != null; giri++) {
    const pezzo = CA.transcriptForReading(messages, { da: pos });
    letto += pezzo;
    const m = pezzo.match(/il seguito con da = (\d+)/);
    pos = m ? Number(m[1]) : null;
  }
  assert.match(letto, /SEGNO-DEL-MEZZO-77/);
  assert.match(letto, /Filo: Letto\./, 'a pezzi si arriva fino in fondo');
  assert.match(CA.transcriptForReading(messages, { da: 999999999 }), /qui finisce la conversazione/);
  assert.equal(CA.transcriptForReading(chat().messages), CA.transcriptForTriage(chat().messages, 8000), 'una chat corta torna intera come prima');
});

// ── Ricerca ──────────────────────────────────────────────────────────────────

test('la ricerca guarda dentro la conversazione, non solo nel titolo', () => {
  const c = chat({ title: 'Due chiacchiere' });
  assert.equal(CA.matches(c, 'coscienza'), true, 'la parola sta in un messaggio, non nel titolo');
  assert.equal(CA.matches(c, 'Due chiacchiere'), true);
  assert.equal(CA.matches(c, 'astronomia'), false);
});

test('la ricerca ignora maiuscole e accenti: si cerca come si scrive di fretta', () => {
  const c = chat({ messages: [{ role: 'user', text: 'Perché è così?' }] });
  assert.equal(CA.matches(c, 'perche'), true);
  assert.equal(CA.matches(c, 'PERCHÉ'), true);
  assert.equal(CA.matches(c, 'cosi'), true);
});

test('più parole = tutte devono esserci, in qualsiasi ordine', () => {
  const c = chat();
  assert.equal(CA.matches(c, 'coscienza emergente'), true);
  assert.equal(CA.matches(c, 'emergente coscienza'), true);
  assert.equal(CA.matches(c, 'coscienza astronomia'), false);
});

test('una ricerca vuota non nasconde niente', () => {
  assert.equal(CA.matches(chat(), ''), true);
  assert.equal(CA.matches(chat(), '   '), true);
});

test('il filtro per tipo e quello del "solo visibili" fanno cose diverse', () => {
  const list = [
    chat({ id: 'a', kind: 'conversazione' }),
    chat({ id: 'b', kind: 'comando' }),
    chat({ id: 'c', kind: null }),
  ];
  assert.deepEqual(CA.search(list, '').map((c) => c.id), ['a', 'b', 'c']);
  assert.deepEqual(CA.search(list, '', { kind: 'comando' }).map((c) => c.id), ['b']);
  // «Solo quelle in vista» tiene anche le non classificate: nel dubbio si vede.
  assert.deepEqual(CA.search(list, '', { onlyVisible: true }).map((c) => c.id), ['a', 'c']);
});

test('il frammento mostra il pezzo che combacia, non sempre l’inizio', () => {
  const c = chat({
    messages: [
      { role: 'user', text: 'Ciao' },
      { role: 'filo', text: `${'x '.repeat(200)}la coscienza fenomenica${' y'.repeat(200)}` },
    ],
  });
  const s = CA.snippetFor(c, 'fenomenica');
  assert.match(s, /coscienza fenomenica/);
  assert.ok(s.length < 250, `frammento troppo lungo: ${s.length}`);
  assert.ok(s.startsWith('…'), 'un frammento che comincia a metà lo dice');
});

test('senza query il frammento è l’inizio della chat', () => {
  assert.match(CA.snippetFor(chat(), ''), /^Secondo te la coscienza/);
});

// ── Voce d’elenco ────────────────────────────────────────────────────────────

test('la voce d’elenco non porta con sé i messaggi', () => {
  const e = CA.toIndexEntry(chat({ title: 'Coscienza', kind: 'conversazione' }));
  assert.equal(e.title, 'Coscienza');
  assert.equal(e.kind, 'conversazione');
  assert.equal(e.messageCount, 2);
  assert.equal('messages' in e, false, 'la lista non deve spedire le conversazioni intere');
  assert.match(e.excerpt, /coscienza/i);
});

test('una chat senza titolo mostra comunque qualcosa in elenco', () => {
  assert.equal(CA.toIndexEntry(chat()).title, 'Secondo te la coscienza è emergente?');
});

// ── Turni da salvare ─────────────────────────────────────────────────────────

test('le immagini incollate NON entrano nell’archivio, il loro numero sì', () => {
  const m = CA.toStoredMessage({ role: 'user', text: 'guarda', images: 2 });
  assert.equal(m.images, 2);
  assert.equal(m.role, 'user');
  // Un data URL da centinaia di KB per messaggio renderebbe l'archivio
  // illeggibile nel giro di poche settimane.
  assert.equal(JSON.stringify(m).length < 200, true);
});

test('di un’azione resta il tipo: serve a raccontare cosa Filo aveva fatto', () => {
  const m = CA.toStoredMessage({
    role: 'filo',
    text: 'Fatto.',
    actions: [{ type: 'SVEGLIA', ora: '07:00', _output: { enorme: 'x'.repeat(5000) } }],
  });
  assert.deepEqual(m.actions, ['SVEGLIA']);
  assert.ok(!JSON.stringify(m).includes('xxxxx'), 'l’esito di un’azione non va in archivio');
});

test('un turno senza azioni non porta un campo azioni vuoto', () => {
  const m = CA.toStoredMessage({ role: 'filo', text: 'Ciao' });
  assert.equal('actions' in m, false);
});

// ── Cercare con le parole con cui l'utente l'ha chiesto ──────────────────────
//
// «Riprendi la discussione di ieri sulla coscienza» è la frase che il feedback
// #525 usa per descrivere la richiesta, ed è quella che arriva alla ricerca
// quando Filo cerca con le parole dell'utente. Pretendendo che compaiano TUTTE,
// quella frase non trovava la chat sulla coscienza e Filo rispondeva che la
// discussione non esisteva.

const CHAT_COSCIENZA = {
  id: 'c1',
  title: 'La coscienza e il libero arbitrio',
  kind: 'conversazione',
  closedAt: '2026-09-19T10:00:00.000Z',
  messages: [
    { role: 'user', text: 'Parliamo della coscienza: è un fenomeno emergente?' },
    { role: 'filo', text: 'Dipende da cosa intendi per emergente.' },
  ],
};
const CHAT_SVEGLIA = {
  id: 'c2', title: 'Sveglia alle sette', kind: 'comando',
  closedAt: '2026-09-19T11:00:00.000Z',
  messages: [{ role: 'user', text: 'Metti una sveglia alle 7' }],
};

test('una frase intera trova la chat, e dice con quali parole l’ha trovata', () => {
  const r = CA.searchWide([CHAT_COSCIENZA, CHAT_SVEGLIA], 'la discussione di ieri sulla coscienza');
  assert.deepEqual(r.results.map((c) => c.id), ['c1']);
  assert.equal(r.allargata, true, 'chi chiama deve sapere che la ricerca si è allargata');
  assert.deepEqual(r.termini, ['coscienza']);
});

test('la ricerca stretta vince quando basta: non si allarga per niente', () => {
  const r = CA.searchWide([CHAT_COSCIENZA, CHAT_SVEGLIA], 'coscienza emergente');
  assert.deepEqual(r.results.map((c) => c.id), ['c1']);
  assert.equal(r.allargata, false);
  assert.deepEqual(r.termini, ['coscienza', 'emergente']);
});

test('con più parole che distinguono, in cima sta la chat che ne contiene di più', () => {
  const altra = {
    id: 'c3', title: 'Spinoza', kind: 'conversazione', closedAt: '2026-09-18T09:00:00.000Z',
    messages: [{ role: 'user', text: 'Parliamo di Spinoza e della sostanza' }],
  };
  const r = CA.searchWide([altra, CHAT_COSCIENZA], 'coscienza arbitrio spinoza');
  assert.equal(r.results[0].id, 'c1', 'due parole su tre battono una su tre');
  assert.equal(r.allargata, true);
});

test('una parola che non c’è da nessuna parte non tira fuori risultati a caso', () => {
  const r = CA.searchWide([CHAT_COSCIENZA, CHAT_SVEGLIA], 'zabaione');
  assert.deepEqual(r.results, []);
});

test('una richiesta fatta di sole parole che non distinguono resta stretta', () => {
  // «di ieri» non deve diventare «tutte le chat»: senza una parola che
  // restringa, la ricerca non si inventa un risultato.
  const r = CA.searchWide([CHAT_COSCIENZA, CHAT_SVEGLIA], 'di ieri');
  assert.deepEqual(r.results, []);
});

// #1295 — un argomento che si chiama con una parola corta (Zen, SQL, IVA) conta come gli altri.
const CHAT_ZEN = {
  id: 'cz', title: 'Meditazione', kind: 'conversazione', closedAt: '2026-09-20T10:00:00.000Z',
  messages: [{ role: 'user', text: 'Parliamo di Zen: come si imposta la meditazione sul respiro?' }],
};
const CHAT_SQL = {
  id: 'cs', title: 'Indici', kind: 'conversazione', closedAt: '2026-09-20T11:00:00.000Z',
  messages: [{ role: 'user', text: 'Spiegami gli indici SQL e quando conviene metterli' }],
};
const CHAT_ARRIVI = {
  id: 'ca', title: 'Pacchi', kind: 'conversazione', closedAt: '2026-09-20T12:00:00.000Z',
  messages: [{ role: 'user', text: 'Quando arrivano i pacchi? Motivazione del ritardo' }],
};

test('una parola corta che non è vuota distingue: la frase intera trova la chat sullo Zen e su SQL', () => {
  const tutte = [CHAT_COSCIENZA, CHAT_ZEN, CHAT_SQL, CHAT_ARRIVI];
  for (const [q, atteso] of [
    ['riprendi la discussione di ieri sullo Zen', 'cz'],
    ['la chat sullo Zen', 'cz'],
    ['la chat su SQL', 'cs'],
    ['riprendi la discussione sugli indici SQL', 'cs'],
  ]) {
    const r = CA.searchWide(tutte, q);
    assert.deepEqual(r.results.map((c) => c.id), [atteso], `query: ${q}`);
    assert.equal(r.allargata, true);
  }
  assert.deepEqual(CA.searchWide(tutte, 'la chat su SQL').termini, ['sql']);
});

test('l’apostrofo divide: «sull’IVA» cerca «iva»', () => {
  const iva = { ...CHAT_SQL, id: 'ci', messages: [{ role: 'user', text: 'Quanto è l’IVA sui libri?' }] };
  const r = CA.searchWide([iva, CHAT_ARRIVI], 'la chat sull’IVA');
  assert.deepEqual(r.results.map((c) => c.id), ['ci']);
  assert.deepEqual(CA.terminiCheDistinguono(["sull'iva", 'dell’orca']), ['iva', 'orca']);
});

test('nei passi allargati una parola corta vale da inizio parola: «iva» non trova «arrivano» né «motivazione»', () => {
  const r = CA.searchWide([CHAT_ARRIVI], 'la chat sulla IVA');
  assert.deepEqual(r.results, []);
  assert.equal(CA.contieneTermine('quando arrivano i pacchi', 'iva'), false);
  assert.equal(CA.contieneTermine('l’iva sui libri', 'iva'), true);
  assert.equal(CA.contieneTermine('sqlite e postgres', 'sql'), true);
  assert.equal(CA.contieneTermine('la coscienza emergente', 'coscienz'), true, 'una parola lunga resta un pezzo qualunque');
});

test('le parole vuote corte restano fuori, anche quelle che prima toglieva solo la lunghezza', () => {
  assert.deepEqual(CA.terminiCheDistinguono(['la', 'chat', 'di', 'ieri', 'col', 'dai', 'poi', 'un', 'po', 'zen']), ['zen']);
  // Una frase di sole parole vuote non tira fuori mezzo archivio.
  assert.deepEqual(CA.searchWide([CHAT_ZEN, CHAT_SQL], 'poi dai un po di ieri').results, []);
  // Le lettere sole non distinguono niente.
  assert.deepEqual(CA.terminiCheDistinguono(['l', 'd', 'c']), []);
});

test('una sigla scritta in maiuscolo conta anche se si scrive come una parola vuota: l’AI non è «ai»', () => {
  const CHAT_AI = { ...CHAT_ZEN, id: 'cai', title: '', messages: [{ role: 'user', text: 'Cosa pensi dell’AI generativa nelle scuole?' }] };
  assert.deepEqual(CA.searchWide([CHAT_ZEN, CHAT_AI], 'riprendi la chat sull’AI').results.map((c) => c.id), ['cai']);
  assert.deepEqual(CA.terminiCheDistinguono(['la', 'chat', 'sull', 'ai'], 'la chat sull’AI'), ['AI']);
  // Scritta minuscola resta la preposizione; tutta la frase in maiuscolo è il tasto bloccato, non una fila di sigle.
  assert.deepEqual(CA.terminiCheDistinguono(['ai', 'zen'], 'ai zen'), ['zen']);
  assert.deepEqual(CA.terminiCheDistinguono(['la', 'chat', 'sullo', 'zen'], 'LA CHAT SULLO ZEN'), ['zen']);
});

// #1295.1 — una parola corta premiava la chat con una parola che comincia così. La chat sul Mac è più vecchia: senza
// il punteggio la carbonara, più recente, usciva prima per ognuna delle tre parole.
const CHAT_CARBONARA = {
  id: 'carb', title: 'Carbonara', kind: 'conversazione', closedAt: '2026-10-02T10:00:00.000Z',
  messages: [
    { role: 'user', text: 'Aiutami con la carbonara: dopo il lavoro prendo la macchina e passo al mercato' },
    { role: 'filo', text: 'Ti servono guanciale, pecorino e uova. Se vuoi una variante compro lo zenzero?' },
  ],
};
const CHAT_MAC = {
  id: 'mac', title: 'Il mio Mac non si accende', kind: 'conversazione', closedAt: '2026-09-01T10:00:00.000Z',
  messages: [{ role: 'user', text: 'Il mio Mac non si accende più' }, { role: 'filo', text: 'Prova a tenere premuto il tasto di accensione per dieci secondi.' }],
};
const CHAT_AI_ = {
  id: 'ai', title: 'Intelligenza artificiale a scuola', kind: 'conversazione', closedAt: '2026-09-02T10:00:00.000Z',
  messages: [{ role: 'user', text: 'Cosa pensi dell’AI generativa nelle scuole?' }],
};
const CHAT_ZEN_ = {
  id: 'zen', title: 'Meditazione', kind: 'conversazione', closedAt: '2026-09-03T10:00:00.000Z',
  messages: [{ role: 'user', text: 'Parliamo di Zen: come si imposta la meditazione sul respiro?' }],
};

test('una parola corta intera batte la parola più lunga che comincia così: Mac, AI, Zen (#1295.1)', () => {
  // L'archivio arriva dal più recente: la carbonara in testa.
  const archivio = [CHAT_CARBONARA, CHAT_ZEN_, CHAT_AI_, CHAT_MAC];
  for (const [q, atteso] of [
    ['riprendi la chat sul Mac', 'mac'], ['la chat sul Mac', 'mac'], ['Mac', 'mac'],
    ['riprendi la chat sull’AI', 'ai'], ['la chat sull\'AI', 'ai'],
    ['riprendi la chat sullo Zen', 'zen'], ['zen', 'zen'],
  ]) {
    assert.equal(CA.searchWide(archivio, q).results[0].id, atteso, q);
  }
  // La forza della parola: intera vale più dell'inizio di una parola più lunga, e il pezzo di una parola corta poco.
  const p = CA.pagliaio('prendo la macchina, il mio Mac');
  assert.equal(CA.trovaTermine(p, 'mac').forza, 1);
  assert.ok(CA.trovaTermine(CA.pagliaio('prendo la macchina'), 'mac').forza < 0.5);
  assert.equal(CA.trovaTermine(CA.pagliaio('quando arrivano'), 'iva').forza, 0);
  // Il frammento sta dove la parola è intera, non sulla «macchina».
  assert.match(CA.snippetFor(CHAT_MAC, ['mac']), /Mac non si accende/);
});

// #1295.1 — una lettera sola o un nome corto scritti con la maiuscola sono l'argomento, non parole vuote.
const CHAT_C = { id: 'c', title: '', kind: 'conversazione', closedAt: '2026-09-04T10:00:00.000Z', messages: [{ role: 'user', text: 'Come funzionano i puntatori in C?' }] };
const CHAT_R = { id: 'r', title: '', kind: 'conversazione', closedAt: '2026-09-05T10:00:00.000Z', messages: [{ role: 'user', text: 'Come faccio un grafico a barre in R?' }] };
const CHAT_BEN = { id: 'ben', title: '', kind: 'conversazione', closedAt: '2026-09-06T10:00:00.000Z', messages: [{ role: 'user', text: 'Stasera esco a cena con Ben, dove lo porto?' }] };
const CHAT_PO = { id: 'po', title: '', kind: 'conversazione', closedAt: '2026-09-07T10:00:00.000Z', messages: [{ role: 'user', text: 'Il Po è in piena a Torino?' }] };
// Più recente di tutte: «ben» avverbio, «un po'», tante «c» e «r».
const CHAT_AVVERBI = {
  id: 'avv', title: '', kind: 'conversazione', closedAt: '2026-10-01T10:00:00.000Z',
  messages: [{ role: 'user', text: 'Ho dormito ben poco, un po\' stanco: cerca come recuperare, ricorda caffè e cornetto' }],
};

test('una lettera sola o un nome corto con la maiuscola trova la sua chat, non quella con «ben» avverbio (#1295.1)', () => {
  const archivio = [CHAT_AVVERBI, CHAT_C, CHAT_R, CHAT_BEN, CHAT_PO, CHAT_MAC];
  for (const [q, atteso] of [
    ['riprendi la chat sul linguaggio C', 'c'], ['la chat su R', 'r'], ['riprendi la chat su Ben', 'ben'],
    ['la chat sul Po', 'po'], ['Ben', 'ben'],
  ]) {
    const r = CA.searchWide(archivio, q);
    assert.deepEqual(r.results.map((c) => c.id), [atteso], q);
  }
  assert.deepEqual(CA.terminiCheDistinguono(CA.paroleDi('riprendi la chat su Ben'), 'riprendi la chat su Ben'), ['Ben']);
  // A inizio frase la maiuscola non fa il nome: «Ben fatto» resta l'avverbio.
  assert.deepEqual(CA.terminiCheDistinguono(CA.paroleDi('Ben fatto'), 'Ben fatto'), ['fatto']);
  // Con tutte le iniziali maiuscole la maiuscola non dice niente: «La» e «Su» restano parole vuote.
  assert.deepEqual(CA.terminiCheDistinguono(CA.paroleDi('La Chat Su Kant'), 'La Chat Su Kant'), ['kant']);
  assert.equal(CA.trovaTermine(CA.pagliaio('ho dormito ben poco'), 'Ben').forza, 0);
  assert.equal(CA.trovaTermine(CA.pagliaio('esco con Ben'), 'Ben').forza, 1);
});

test('chi chiede delle conversazioni nascoste o tolte le vuole tutte', () => {
  for (const q of ['quali chat ho nascosto?', 'la conversazione che avevo tolto', 'le chat nascoste', 'la chat che avevo cancellato']) {
    assert.equal(CA.chiedeLeNascoste(q), true, q);
  }
  for (const q of ['la chat sullo Zen', 'riprendi la discussione di ieri', '']) assert.equal(CA.chiedeLeNascoste(q), false, q);
});

test('il frammento attorno a una parola corta parte dalla parola, non da dentro un’altra', () => {
  const c = { ...CHAT_ZEN, messages: [{ role: 'user', text: `Senza fretta, ${'x '.repeat(80)}parliamo di Zen e respiro` }] };
  assert.match(CA.snippetFor(c, 'zen'), /Zen e respiro/);
});

test('il frammento si costruisce attorno alla parola che c’è davvero', () => {
  const s = CA.snippetFor(CHAT_COSCIENZA, 'la coscienza');
  assert.ok(s.includes('coscienza'), `frammento: ${s}`);
});

// ── L'esito di un comando di terminale ──────────────────────────────────────

test('un esito corto si conserva com’è', () => {
  assert.equal(CA.clampOutput('ciao'), 'ciao');
});

test('un esito enorme si accorcia, ma dicendolo, e tiene anche la fine', () => {
  const testo = `${'a'.repeat(30000)}ERRORE IN FONDO`;
  const out = CA.clampOutput(testo, 1000);
  assert.ok(out.length < 1400, `troppo lungo: ${out.length}`);
  assert.ok(out.includes('non conservati'), 'un taglio muto toglie proprio la riga che conta');
  assert.ok(out.endsWith('ERRORE IN FONDO'), 'la fine di un comando è la parte che si va a leggere');
});

test('searchWide cerca anche dove si dice con `testo`: le pagine del filo si allargano come le chat (#868)', () => {
  const pagine = [{ id: 'p1', t: 'Orche - Wikipedia https://it.wikipedia.org/wiki/Orca' }, { id: 'p2', t: 'Meteo Roma' }];
  const r = CA.searchWide(pagine, 'pagina sulle orche chiusa ieri', { testo: (p) => p.t });
  assert.deepEqual(r.results.map((p) => p.id), ['p1']);
  assert.equal(r.allargata, true);
});
