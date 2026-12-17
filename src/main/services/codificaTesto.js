// Il riconoscimento della CODIFICA di un file di testo e la sua lettura come testo (#551, #1317). PURO: niente disco.
// Lo chiamano la lettura dei documenti (documentRead.js, che lo riesporta), l'indice e il nome dalla testa del file.
// Le prove stanno in tests/unit/documentRead.test.mjs e tests/unit/letturaDocumentiSviste.test.mjs.

'use strict';

// I caratteri di controllo che in un testo vero sono CONTENUTO: tab, a capo, ritorno a capo, avanzamento pagina,
// escape, e quelli di servizio dei programmi di una volta (ritorno indietro delle barre di avanzamento, tabulazione
// verticale, marca di fine file, separatori di campo e di record dei gestionali). `interpretaServizio` li scioglie (#1317).
const SERVIZIO_BYTE = new Set([8, 9, 10, 11, 12, 13, 26, 27, 28, 29, 30, 31]);

// Per i file senza estensione nota (.eml, .bak) si guarda dentro invece di rifiutarli. PURA.
// Criterio: nessun byte NUL e pochissimi byte di controllo nel primo tratto.
function looksLikeText(buf) {
  if (!buf || !buf.length) return true; // un file vuoto è testo vuoto, non binario
  // Un file a due byte per carattere è pieno di byte nulli per costruzione: il
  // conteggio qui sotto lo scarterebbe come binario. Lo riconosciamo dalla
  // firma in testa o dalla sua forma, e decodeText sa leggerlo.
  if (bomDueByte(buf) || pareDueByte(buf)) return true;
  const n = Math.min(buf.length, 8192);
  let controls = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === 0) return false;
    if (b < 32 && !SERVIZIO_BYTE.has(b)) controls++;
  }
  return controls / n < 0.02;
}

/**
 * La firma in testa a un file scritto A DUE BYTE per carattere, se c'è. PURA.
 * → 'le' | 'be' | ''
 *
 * #551, terzo giro di verifica. È la codifica che su Windows sta dappertutto:
 * Windows PowerShell 5.1 la usa per OGNI file prodotto mandando l'uscita di un
 * comando in un file — cioè per i file che Filo stesso crea col terminale — e
 * il Blocco note la offre come «Unicode». Letto come UTF-8, un file così
 * diventa una fila di byte nulli alternati alle lettere: Filo dichiarava di
 * averlo letto e rispondeva sul nulla.
 */
function bomDueByte(buf) {
  if (!buf || buf.length < 2) return '';
  // FF FE 00 00 è la firma a QUATTRO byte per carattere: non è questa.
  if (buf[0] === 0xff && buf[1] === 0xfe) {
    if (buf.length >= 4 && buf[2] === 0x00 && buf[3] === 0x00) return '';
    return 'le';
  }
  if (buf[0] === 0xfe && buf[1] === 0xff) return 'be';
  return '';
}

// Quanta parte di un testo NON è testo: byte nulli e caratteri di controllo non
// stampabili. PURA. Tabulazione, a capo, ritorno a capo, avanzamento pagina ed
// escape restano fuori dal conto: in un registro o in un testo formattato sono
// contenuto vero. È la stessa domanda che `looksLikeText` fa sui byte, e qui
// serve sul testo già decodificato.
//
// I ROMBI NON SI CONTANO, di proposito. Un documento può contenerne di suoi:
// gli appunti in cui l'utente ha ricopiato i nomi storpiati che il terminale
// gli mostrava ne hanno uno ogni poche parole, e sono il suo contenuto. Quanti
// byte del file fossero rotti lo dice `bilancioUtf8`, che è un'altra domanda.
const QUOTA_NON_TESTO = 0.02;

function quotaNonTesto(s) {
  const n = Math.min(s.length, 8192);
  if (!n) return 1;
  let rumore = 0;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c >= 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 27) continue;
    rumore++;
  }
  return rumore / n;
}

// Quanti caratteri non-testo tollerare in un documento prima di rifiutarlo.
// Abbondante di proposito (CLAUDE.md § Limiti): un file scritto in una codifica
// che Filo non riconosce ne ha centinaia o migliaia, non otto. Otto coprono il
// registro chiuso male, il salvataggio interrotto, il file recuperato dalla
// chiavetta staccata: file sani con qualche byte perso per strada.
const RUMORE_TOLLERATO = 8;

/**
 * I caratteri che non sono testo, contati e tolti. PURA. → { text, persi, nulli }
 * I byte nulli si contano a parte: dove la lettura a 8 bit ha vinto il confronto sono il danno di un testo sano, non
 * il segno di una tabella sbagliata (#1317).
 */
function senzaRumore(s) {
  let persi = 0;
  let nulli = 0;
  const text = s.replace(/[\u0000-\u0008\u000B\u000E-\u001A\u001C-\u001F]/g, (c) => {
    persi++;
    if (c === '\u0000') nulli++;
    return '';
  });
  return { text, persi, nulli };
}

/** Una riga col ritorno indietro come la mostrava il terminale: il carattere dopo scrive sopra, non cancella. PURA. */
function rigaRiscritta(riga) {
  const fine = riga.endsWith('\r') ? '\r' : '';
  const corpo = fine ? riga.slice(0, -1) : riga;
  const out = [];
  let cursore = 0;
  for (const ch of corpo) {
    if (ch === '\b') { cursore = Math.max(0, cursore - 1); continue; }
    if (ch === '\r') { cursore = 0; continue; }
    out[cursore++] = ch;
  }
  return out.join('') + fine;
}

/**
 * I caratteri di servizio che sono CONTENUTO, sciolti nella forma che il modello legge. PURA. → { text, separatori }
 * #1317: un registro con la barra di avanzamento e l'esportazione di un gestionale che separa i campi coi separatori
 * di una volta erano file sani rifiutati dando la colpa alla codifica. La marca di fine file non è testo e non è un danno.
 */
function interpretaServizio(s) {
  let t = String(s).replace(/\u001A+$/, '').replace(/\u000B/g, '\n');
  if (t.includes('\b')) t = t.split('\n').map((r) => (r.includes('\b') ? rigaRiscritta(r) : r)).join('\n');
  const separatori = /[\u001C-\u001F]/.test(t);
  if (separatori) {
    // Quello di record è sempre una riga nuova, anche in un file che ha già degli a capo (in fondo, dopo l'intestazione):
    // un a capo che lo segue è la stessa fine di riga (#1317 giro 2). Quello di unità divide sempre i campi.
    const record = t.includes('\u001E');
    t = t.replace(/\u001E(?:\r?\n)?/g, '\n');
    // Gruppo e file: sopra il record dove c'è; in un file a righe senza record sono campi (i codici a barre GS1).
    const aCapo = !record && t.includes('\n');
    t = t.replace(/[\u001C\u001D\u001F]/g, (c) => (aCapo || c === '\u001F' ? '\t' : '\n'));
  }
  return { text: t, separatori };
}

/** Legge il buffer come testo a due byte nel verso dato. PURA. */
function leggiDueByte(buf, verso, conFirma) {
  let corpo = conFirma ? buf.subarray(2) : buf;
  // Un byte spaiato in fondo (file troncato) non deve far morire la lettura:
  // si scarta, come si scarta mezza coppia in coda.
  if (corpo.length % 2) corpo = corpo.subarray(0, corpo.length - 1);
  if (verso === 'be') {
    // Node sa leggere solo il verso piccolo: si scambiano i byte a coppie.
    const girato = Buffer.from(corpo);
    try { girato.swap16(); } catch (_) { return corpo.toString('utf8'); }
    corpo = girato;
  }
  return corpo.toString('utf16le');
}

/**
 * Il file è scritto a due byte per carattere senza la firma in testa? PURA. → 'le' | 'be' | ''
 *
 * Si confrontano le letture (a 8 bit, e a due byte nei due versi) e vince quella che somiglia di più a un testo vero:
 * meno anomalie (`anomalieLettura`), e per quella a due byte le coppie che sono testo anche a 8 bit pesano come
 * coincidenze. Nessuna soglia sui byte nulli: dal settimo giro di #551 ogni soglia ha lasciato fuori o un testo a 8 bit
 * con qualche byte guasto (riletto in ideogrammi) o un testo cinese senza firma (rifiutato); #1317.
 */
function pareDueByte(buf) {
  if (!buf || buf.length < 8) return '';
  // La firma di UTF-8 dichiara la tabella: non c'è niente da indovinare.
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return '';
  const b = buf.subarray(0, Math.min(buf.length - (buf.length % 2), 8192));
  const otto = leggiOttoBit(b);
  const a8 = anomalieLettura(otto.text);
  let meglio = '';
  const coppie = coppieCoincidenti(b, otto.codifica !== 'windows');
  // La stessa misura pesa sulle due letture: una coppia che a 8 bit non fa due caratteri buoni è un indizio contro
  // quella lettura, come una che li fa lo è contro quella a due byte. Pesata da una parte sola, un testo cinese breve
  // (un carattere su tre o quattro è una coincidenza) perdeva contro la sua lettura a 8 bit (#1317 giro 1).
  let costoMeglio = a8.strani + a8.fuori + (Math.floor(b.length / 2) - coppie) * PESO_COINCIDENZA;
  const coincidenze = coppie * PESO_COINCIDENZA;
  for (const verso of ['le', 'be']) {
    const a = anomalieLettura(leggiDueByte(b, verso, false));
    // Il binario letto a coppie è pieno di caratteri che non esistono, o di lettere di dieci alfabeti: un testo vero ha
    // una scrittura che vale almeno metà delle sue lettere.
    if (a.strani / (b.length / 2) >= QUOTA_NON_TESTO || a.dominante * 2 < a.lettere) continue;
    const costo = a.strani + a.fuori + coincidenze;
    if (costo < costoMeglio) { meglio = verso; costoMeglio = costo; }
  }
  return meglio;
}

// Le anomalie di una lettura: caratteri che in un testo non stanno (controlli, nulli, formati invisibili, punti di
// codice vuoti o privati, rombi; una fila conta una volta, come un punto guasto) e lettere fuori dalla scrittura che
// domina (ideogrammi con una lettera latina in mezzo, coreano dentro il cinese). PURA. → { strani, fuori, lettere, dominante }
const STRANO = /[\p{Cc}\p{Cf}\p{Cn}\p{Co}\p{Cs}�]/u;
// Formati invisibili che un testo vero porta davvero: trattino morbido, spazio a larghezza zero e unione delle emoji,
// marche del verso di lettura dell'arabo e dell'ebraico, la firma.
const INVISIBILI_VERI = /[­​-‏‪-‮⁠⁦-⁩﻿]/;
const LETTERA = /\p{L}/u;
const SCRITTURE = [
  ['cjk', /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Bopomofo}]/u],
  ['latino', /\p{sc=Latin}/u],
  ['cirillico', /\p{sc=Cyrillic}/u],
  ['greco', /\p{sc=Greek}/u],
];
function scritturaDi(ch) {
  for (const [nome, re] of SCRITTURE) if (re.test(ch)) return nome;
  return `blocco-${ch.codePointAt(0) >> 8}`;
}
function anomalieLettura(s) {
  let strani = 0;
  let inFila = false;
  let lettere = 0;
  let incollate = 0;
  // 0: niente; 1: dopo una lettera; 2: un solo zero subito dopo una lettera.
  let dopo = 0;
  const perScrittura = new Map();
  for (const ch of s) {
    const codice = ch.codePointAt(0);
    if (STRANO.test(ch) && !(codice < 32 && SERVIZIO_BYTE.has(codice)) && !INVISIBILI_VERI.test(ch)) {
      if (!inFila) strani++;
      inFila = true;
      dopo = 0;
      continue;
    }
    inFila = false;
    if (ch === '0') { dopo = dopo === 1 ? 2 : 0; continue; }
    if (!LETTERA.test(ch)) { dopo = 0; continue; }
    // Uno zero solo fra due lettere, una volta sì e una no («K0g0Y0»): è il byte alto delle sillabe giapponesi a due
    // byte letto a 8 bit. Le altre cifre no: codici, chiavi esadecimali e numeri di serie le hanno fra le lettere.
    if (dopo === 2) incollate++;
    dopo = 1;
    lettere++;
    const sc = scritturaDi(ch);
    perScrittura.set(sc, (perScrittura.get(sc) || 0) + 1);
  }
  const dominante = Math.max(0, ...perScrittura.values());
  return { strani, fuori: lettere - dominante + incollate, lettere, dominante };
}

// Una coppia di byte che letta a 8 bit sono due caratteri buoni (lettere, cifre, spazi, sequenze UTF-8 scritte bene)
// letta a due byte fa un carattere vero solo per coincidenza: in un testo davvero a due byte capita a un carattere su
// cinque in cinese e fino a tre su quattro nel giapponese delle sillabe, in un testo a 8 bit a tutti. Pesa mezza
// anomalia: misurato, ogni peso fra un quinto e tre quinti separa i due casi fino a un terzo di coppie guaste, e mezzo sta
// nel mezzo (la prova a caso è in tests/unit/documentRead.test.mjs).
const PESO_COINCIDENZA = 0.5;
function coppieCoincidenti(b, conUtf8) {
  const buono = new Uint8Array(b.length);
  let i = 0;
  while (i < b.length) {
    const x = b[i];
    if (x < 0x80) { buono[i] = (x >= 0x20 && x < 0x7f) || x === 9 || x === 10 || x === 13 ? 1 : 0; i++; continue; }
    const lung = conUtf8 ? lunghezzaUtf8Valida(b, i) : 0;
    if (!lung) { i++; continue; }
    buono.fill(1, i, i + lung);
    i += lung;
  }
  let n = 0;
  for (let k = 0; k + 1 < b.length; k += 2) if (buono[k] && buono[k + 1]) n++;
  return n;
}

/**
 * Questi byte sono UTF-8 valido? PURA.
 *
 * #551, quinto giro di verifica. Prima la domanda era «quanti rombi vengono fuori leggendoli come UTF-8?», e una
 * percentuale sbagliava in tutte e due le direzioni: un estratto conto salvato in ANSI con pochi segni speciali restava
 * letto come UTF-8 (euro e accenti diventavano rombi), e degli appunti in UTF-8 con qualche rombo vero venivano riletti
 * con la tabella di Windows. «Sono UTF-8 valido?» è una domanda con una risposta esatta, senza soglie da tarare.
 */
function eUtf8Valido(buf) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Quante sequenze a più byte sono scritte BENE e quanti byte sono rotti. PURA.
 *
 * #551, sesto giro di verifica. «Sono UTF-8 valido?» è tutto o niente: un byte guasto in mezzo a cinquantamila faceva
 * rileggere l'INTERO documento con la tabella di Windows, e tutti gli accenti giusti arrivavano storpiati («città» →
 * «cittÃ »). La domanda giusta è «di che tipo è questo file?»: un documento UTF-8 ha tante sequenze a più byte scritte
 * bene e, se danneggiato, qualche byte rotto; uno nella tabella di Windows non ne ha NESSUNA scritta bene. Vince la
 * maggioranza fra due conteggi che misurano la stessa cosa.
 */
function bilancioUtf8(buf) {
  let valide = 0;
  let rotte = 0;
  let i = 0;
  while (i < buf.length) {
    if (buf[i] < 0x80) { i++; continue; }
    const lung = lunghezzaUtf8Valida(buf, i);
    if (lung) { valide++; i += lung; } else { rotte++; i++; }
  }
  return { valide, rotte };
}

/** Quanti byte è lunga la sequenza UTF-8 scritta bene che comincia in `i`, 0 se è rotta. PURA. */
function lunghezzaUtf8Valida(buf, i) {
  const b = buf[i];
  // C0 e C1 sarebbero sempre scritture sovralunghe, F5 e oltre sono fuori dall'intervallo dei caratteri.
  let lung = 0;
  if (b >= 0xC2 && b <= 0xDF) lung = 2;
  else if (b >= 0xE0 && b <= 0xEF) lung = 3;
  else if (b >= 0xF0 && b <= 0xF4) lung = 4;
  if (!lung || i + lung > buf.length) return 0;
  for (let k = 1; k < lung; k++) {
    const c = buf[i + k];
    if (c < 0x80 || c > 0xBF) return 0;
  }
  // Le scritture sovralunghe e i mezzi caratteri di coppia: rotte anche se la forma della sequenza tornerebbe.
  if (lung === 3 && b === 0xE0 && buf[i + 1] < 0xA0) return 0;
  if (lung === 3 && b === 0xED && buf[i + 1] > 0x9F) return 0;
  if (lung === 4 && b === 0xF0 && buf[i + 1] < 0x90) return 0;
  if (lung === 4 && b === 0xF4 && buf[i + 1] > 0x8F) return 0;
  return lung;
}

// I 32 caratteri in cui la tabella di Windows si discosta da latin1 (da 0x80 a 0x9F): proprio i SEGNI TIPOGRAFICI
// (trattini, virgolette curve, euro, puntini). Letta come latin1 quella fascia diventava controlli invisibili, e il
// modello leggeva «12 » al posto di «12 €» (#551, quarto giro di verifica). È come Excel esporta un CSV su Windows.
const CP1252_ALTI = [
  '€', '\u0081', '‚', 'ƒ', '„', '…', '†', '‡',
  'ˆ', '‰', 'Š', '‹', 'Œ', '\u008D', 'Ž', '\u008F',
  '\u0090', '‘', '’', '“', '”', '•', '–', '—',
  '˜', '™', 'š', '›', 'œ', '\u009D', 'ž', 'Ÿ',
];

/** Da byte di Windows-1252 a testo. PURA. */
function daCp1252(buf) {
  return buf.toString('latin1')
    .replace(/[\u0080-\u009F]/g, (c) => CP1252_ALTI[c.charCodeAt(0) - 0x80]);
}

/**
 * Decodifica un buffer di testo. PURA.
 *
 * L'ordine è per certezze, dalla più solida alla più debole:
 *   1. il file DICHIARA in testa di essere a due byte per carattere;
 *   2. non lo dichiara ma ne ha la forma (vince il confronto di `pareDueByte`);
 *   3. le sequenze a più byte sono scritte bene → è UTF-8. Se qualche byte è
 *      rotto, è un documento UTF-8 DANNEGGIATO: si tiene la sua tabella e si
 *      perde il byte guasto, invece di storpiare tutto il resto (#551, sesto
 *      giro di verifica);
 *   4. di sequenze scritte bene non ce n'è nemmeno una → la tabella di Windows,
 *      che è come Windows ha sempre salvato i testi e come il foglio di calcolo
 *      esporta un CSV.
 *
 * Torna { text, codifica, bytesPersi, indovinata }: chi legge deve poter DIRE con quale tabella ha letto e quanti byte
 * non ha saputo ricostruire, invece di consegnare un testo bucato senza dirlo a nessuno.
 */
function decodeTextDettaglio(buf) {
  const dichiarato = bomDueByte(buf);
  const due = dichiarato || pareDueByte(buf);
  if (due) {
    // Senza firma il verso e la tabella sono il vincitore di un confronto, non una dichiarazione: va detto (#1317).
    return { text: leggiDueByte(buf, due, !!dichiarato), codifica: 'due-byte', bytesPersi: 0, indovinata: !dichiarato };
  }
  return leggiOttoBit(buf);
}

/** La lettura a 8 bit: UTF-8, UTF-8 con qualche byte rotto, o la tabella di Windows. PURA. */
function leggiOttoBit(buf) {
  let b = buf;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  const { valide, rotte } = bilancioUtf8(b);
  if (!rotte) return { text: b.toString('utf8'), codifica: 'utf8', bytesPersi: 0, indovinata: false };
  if (valide > rotte) {
    // UTF-8 danneggiato: al posto dei byte rotti resta un rombo, e tutto il
    // resto del documento arriva com'è scritto.
    return { text: b.toString('utf8'), codifica: 'utf8-danneggiato', bytesPersi: rotte, indovinata: false };
  }
  return { text: daCp1252(b), codifica: 'windows', bytesPersi: 0, indovinata: true };
}

/** Solo il testo, per chi la tabella non gliene importa. PURA. */
function decodeText(buf) {
  return decodeTextDettaglio(buf).text;
}

/**
 * Il testo di un file di testo, come lo legge chiunque in Filo (la lettura dei documenti, il nome dalla testa del file).
 * PURA. → { ok, text, codifica, codificaIndovinata, bytesPersi, caratteriTolti, separatori }
 *
 * Ultima rete: se quello che viene fuori non è testo (caratteri di controllo a raffica) non lo si dichiara letto
 * (#551, sesto giro). Un pugno di caratteri così è un documento sano con qualche byte perso: si tolgono e si contano
 * (#551, ottavo giro). I caratteri di servizio che sono contenuto si sciolgono prima, e i byte nulli di una lettura che ha
 * vinto il confronto con quella a due byte sono danno, non il segno di una tabella sbagliata (#1317).
 */
function testoDiUnFile(buf) {
  const letto = decodeTextDettaglio(buf);
  const servizio = interpretaServizio(letto.text);
  const pulito = senzaRumore(servizio.text);
  const ok = !(pulito.persi - pulito.nulli > RUMORE_TOLLERATO
    && quotaNonTesto(servizio.text.replace(/\u0000/g, '')) >= QUOTA_NON_TESTO);
  return {
    ok,
    text: ok ? pulito.text : '',
    codifica: letto.codifica,
    codificaIndovinata: !!letto.indovinata,
    bytesPersi: letto.bytesPersi,
    caratteriTolti: pulito.persi,
    separatori: servizio.separatori,
  };
}

module.exports = {
  looksLikeText,
  decodeText,
  decodeTextDettaglio,
  bomDueByte,
  pareDueByte,
  eUtf8Valido,
  bilancioUtf8,
  quotaNonTesto,
  senzaRumore,
  interpretaServizio,
  testoDiUnFile,
  anomalieLettura,
  leggiOttoBit,
  RUMORE_TOLLERATO,
  QUOTA_NON_TESTO,
};
