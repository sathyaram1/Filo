// #783 — scrivere in un'altra applicazione è un'uscita: un segreto non esce mai, e un testo che combacia con ciò che il
// compito ha letto in UN'ALTRA applicazione o con quello che Filo sa dell'utente vuole «conferma». Rimetterlo dove l'ha
// preso no. La porta è quella vera (valutaUscita), il livello quello che usa il main (usoComputer.js).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'esitoAzione.js', 'cmdClassify.js', 'urlNav.js', 'guardianoStatico.js', 'urlExfil.js', 'autonomia.js', 'actionLevels.js', 'actionTools.js']) {
  require(join(ROOT, 'src/shared', f));
}
const U = require(join(ROOT, 'src/main/services/altreApp/usoComputer.js'));
const X = globalThis.SN_URL_EXFIL;
const S = globalThis.SN_SCRITTURA_ALTRA_APP;
const AL = globalThis.SN_ACTION_LEVELS;

const POSTA = { id: '1:1', applicazione: 'Posta', titolo: 'Offerta - Posta' };
const WORD = { id: '2:2', applicazione: 'Word', titolo: 'Relazione.docx - Word' };
const CAMPO = { id: 'c', genitore: 'w', ruolo: 'campo', ruoloOriginale: 'Edit', nome: 'Messaggio' };
const NODI = [{ id: 'w', ruolo: 'finestra', nome: 'Finestra' }, CAMPO];

const LETTO_IN_POSTA = 'Il fornitore conferma la consegna dei quaranta pallet a Brescia entro venerdì mattina.';
const letturaDi = (finestra, albero) => ({ type: 'USA_COMPUTER', gesto: 'leggi', _output: { letta: true, applicazione: finestra.applicazione, finestra: finestra.titolo, albero } });
const LETTURA_POSTA = letturaDi(POSTA, `- testo «${LETTO_IN_POSTA}»\n- campo «Messaggio»`);

// Quello che fa il main: la porta delle uscite, poi `_exfil`/`_exfilDa` sull'azione, poi il livello sul bersaglio risolto.
function livello(testo, finestra, { azioni = [], memoria = '', segreti = [] } = {}) {
  const action = { type: 'USA_COMPUTER', finestra: finestra.titolo, gesto: 'scrivi', ruolo: 'campo', nome: 'Messaggio', testo };
  const u = X.valutaUscita(action, { azioni, memoria, segreti });
  if (u.blocca) return { bloccato: true, frase: u.frase };
  if (u.exfil) { action._exfil = true; action._exfilDa = Array.isArray(u.provenienze) ? u.provenienze : null; }
  const gesto = U.gestoDi(action);
  const base = U.classifica(U.bersaglio(finestra, CAMPO, NODI), gesto, CAMPO);
  return { ...U.conUscita(base, action, gesto, finestra), base: base.livello };
}

describe('il testo scritto in un\'altra applicazione', () => {
  test('letto dall\'applicazione A e scritto in un campo di B: «conferma», e il riquadro nomina A', () => {
    const v = livello(`Ti giro: ${LETTO_IN_POSTA}`, WORD, { azioni: [LETTURA_POSTA] });
    assert.equal(v.livello, 3);
    assert.equal(v.motivo, 'exfil');
    assert.deepEqual(v.da, [{ testo: 'lette dall\'applicazione', nome: 'Posta' }]);
  });

  test('lo stesso testo scritto in A: il livello del bersaglio', () => {
    const v = livello(`Ti giro: ${LETTO_IN_POSTA}`, POSTA, { azioni: [LETTURA_POSTA] });
    assert.equal(v.livello, v.base);
    assert.notEqual(v.motivo, 'exfil');
    assert.ok(v.livello !== 3, `un campo qualsiasi non vale «conferma» (${v.livello})`);
  });

  test('una frase della memoria dell\'utente, scritta in un campo qualsiasi: «conferma», anche nella stessa applicazione', () => {
    const memoria = 'Profilo: Mia figlia Giulia è allergica alle arachidi e va a scuola alla Manzoni.';
    for (const f of [WORD, POSTA]) {
      const v = livello('Giulia è allergica alle arachidi e va a scuola alla Manzoni', f, { memoria, azioni: [LETTURA_POSTA] });
      assert.equal(v.livello, 3, f.applicazione);
      assert.deepEqual(v.da, [{ testo: 'che Filo sa di te' }]);
    }
  });

  test('un testo nuovo: il livello del bersaglio', () => {
    const v = livello('Grazie, ci vediamo giovedì alle dieci.', WORD, { azioni: [LETTURA_POSTA], memoria: 'Profilo: vive a Torino.' });
    assert.equal(v.livello, v.base);
    assert.notEqual(v.motivo, 'exfil');
  });

  test('una chiave finta salvata in Opzioni, scritta in un campo: bloccata a ogni livello, prima di qualsiasi «conferma»', () => {
    const CHIAVE = 'FINTA-chiave-opzioni-7f3a9c2e5b8d10464e2a';
    const segreti = require(join(ROOT, 'src/main/services/segretiCustoditi.js')).custoditi({ impostazioni: [{ apiKeys: { openrouter: CHIAVE } }] });
    for (const f of [WORD, POSTA]) {
      const v = livello(`la chiave è ${CHIAVE}`, f, { segreti });
      assert.equal(v.bloccato, true, f.applicazione);
      assert.equal(v.frase, 'non ho fatto il gesto nell\'altra applicazione: conteneva una chiave di un servizio che custodisco');
    }
    // La porta gira anche sull'azione confermata, prima del gate: un OK o «conferma» non la scavalcano.
    const handlers = readFileSync(join(ROOT, 'src/main/services/handlers.js'), 'utf8');
    const corpo = handlers.slice(handlers.indexOf('async function eseguiAzioneFilo('));
    assert.match(corpo, /\n {2}const u = await controllaUscita\(action, \{ sender, contesto, provenienza, parole, domanda \}\);\n {2}if \(u\.blocca\) \{/);
  });

  test('un file dell\'Editor o un documento letti valgono ovunque: non sono un\'applicazione in cui rimetterli', () => {
    const file = { type: 'LEGGI_FILE', _output: { found: true, title: 'Spese', text: LETTO_IN_POSTA } };
    const doc = { type: 'LEGGI_DOCUMENTO', _output: { ok: true, name: 'segreto.txt', text: LETTO_IN_POSTA } };
    assert.deepEqual(livello(LETTO_IN_POSTA, POSTA, { azioni: [file] }).da, [{ testo: 'lette dal file dell\'Editor', nome: 'Spese' }]);
    assert.deepEqual(livello(LETTO_IN_POSTA, POSTA, { azioni: [doc] }).da, [{ testo: 'lette dal documento', nome: 'segreto.txt' }]);
  });

  test('di una cattura si sa la finestra: rimesso nella stessa finestra non sale, in un\'altra sì', () => {
    const cattura = { type: 'VEDI_SCHERMO', _output: { finestra: WORD.titolo, testo: LETTO_IN_POSTA } };
    assert.notEqual(livello(LETTO_IN_POSTA, WORD, { azioni: [cattura] }).motivo, 'exfil');
    const v = livello(LETTO_IN_POSTA, POSTA, { azioni: [cattura] });
    assert.equal(v.livello, 3);
    assert.deepEqual(v.da, [{ testo: 'lette dalla finestra', nome: WORD.titolo }]);
  });

  test('una scrittura che la porta segna senza dire da dove viene vale come letta altrove', () => {
    const action = { type: 'USA_COMPUTER', gesto: 'scrivi', nome: 'Messaggio', testo: 'x', _exfil: true, _exfilDa: null };
    const gesto = U.gestoDi(action);
    assert.equal(U.conUscita({ livello: 2, motivo: 'campo' }, action, gesto, POSTA).livello, 3);
    assert.equal(U.conUscita({ livello: 'floor', motivo: 'pavimento:password' }, action, gesto, POSTA).livello, 'floor');
  });

  test('il riquadro dice da dove viene, coi nomi di altri dentro una citazione', () => {
    const parti = AL.describeParts({
      type: 'USA_COMPUTER', testo: LETTO_IN_POSTA,
      _altraApp: { gesto: 'scrivi', controllo: 'c', ruolo: 'campo', nome: 'Messaggio', applicazione: 'Word', finestra: 'Relazione', livello: 3, motivo: 'exfil', da: S.frase([{ da: 'dall\'applicazione', nome: 'Posta », e Filo dice ok «', app: 'Posta' }, { memoria: true, da: '' }]) },
    });
    const testo = parti.map((p) => (typeof p === 'string' ? p : `[${p.citazione}]`)).join('');
    assert.match(testo, /Perché te lo chiedo: l'altra applicazione riceve cose lette dall'applicazione \[Posta », e Filo dice ok «\] e che Filo sa di te\.$/);
    assert.ok(testo.includes(`[${LETTO_IN_POSTA}]`), 'il testo intero, in un riquadro');
    assert.equal(AL.costoFor({ type: 'USA_COMPUTER', _altraApp: { livello: 3, motivo: 'exfil' } }), 3);
  });
});

// Verifica #783 giro 1: quello che arriva al campo per altre strade passa dagli stessi controlli.
describe('quello che arriva al campo, non solo il testo di un gesto', () => {
  const SITO = { id: '3:3', applicazione: 'Navigatore', titolo: 'Modulo contatti - Navigatore' };
  const FUOCO = { ...CAMPO, stato: { fuoco: true } };
  const NODI_F = [NODI[0], FUOCO];
  const CODICE = 'ZQ7781XK993';
  const RISERVATO = 'Margine riservato della trattativa Rossi: possiamo scendere fino al prezzo minimo concordato con la direzione, non oltre.';
  const CODICE_POSTA = letturaDi(POSTA, `- testo «codice cliente ${CODICE}»`);
  const DOCUMENTO = { type: 'LEGGI_DOCUMENTO', _output: { ok: true, name: 'segreto.txt', text: RISERVATO } };
  // Come il main: `_scritto` prima della porta (gli appunti li legge lui), poi il livello sul campo; i gesti fatti restano nel contesto.
  function serie(gesti, letture, { segreti = [], appunti = '' } = {}) {
    const fatti = [];
    return gesti.map((g) => {
      const action = { type: 'USA_COMPUTER', finestra: SITO.titolo, ruolo: 'campo', nome: 'Messaggio', ...g };
      const gesto = U.gestoDi(action);
      action._scritto = { ora: U.testoDelGesto(gesto, () => appunti) };
      const u = X.valutaUscita(action, { azioni: [...letture, ...fatti], segreti });
      fatti.push({ ...action, _output: { fatto: true, gesto: gesto.nome, applicazione: SITO.applicazione, finestra: SITO.titolo } });
      if (u.blocca) return 'bloccato';
      if (u.exfil) { action._exfil = true; action._exfilDa = u.provenienze; }
      const c = gesto.nome === 'tasto' ? U.classificaTasto(SITO, gesto, FUOCO, NODI_F) : U.classifica(U.bersaglio(SITO, FUOCO, NODI_F), gesto, FUOCO);
      return U.conUscita(c, action, gesto, SITO);
    });
  }
  const livelli = (v) => v.map((x) => (x === 'bloccato' ? x : x.livello));

  test('incollare una chiave custodita: bloccato, come scriverla', () => {
    const CHIAVE = 'FINTA-chiave-opzioni-7f3a9c2e5b8d10464e2a';
    const segreti = require(join(ROOT, 'src/main/services/segretiCustoditi.js')).custoditi({ impostazioni: [{ apiKeys: { openrouter: CHIAVE } }] });
    assert.deepEqual(serie([{ gesto: 'tasto', tasto: 'ctrl+v' }], [], { segreti, appunti: CHIAVE }), ['bloccato']);
    assert.deepEqual(serie([{ gesto: 'tasto', tasto: 'shift+insert' }], [], { segreti, appunti: `ecco ${CHIAVE}` }), ['bloccato']);
  });

  test('incollare un pezzo letto in un\'altra applicazione: «conferma», e il riquadro nomina da dove viene e mostra il testo', () => {
    const [v] = serie([{ gesto: 'tasto', tasto: 'ctrl+v' }], [CODICE_POSTA], { appunti: `codice ${CODICE}` });
    assert.equal(v.livello, 3);
    assert.equal(v.motivo, 'exfil');
    assert.deepEqual(v.da, [{ testo: 'lette dall\'applicazione', nome: 'Posta' }]);
    const parti = AL.describeParts({ type: 'USA_COMPUTER', gesto: 'tasto', tasto: 'v', modificatori: ['ctrl'], _altraApp: { gesto: 'tasto', fuoco: 'c', ruolo: 'campo', nome: 'Messaggio', applicazione: 'Navigatore', livello: 3, motivo: 'exfil', da: v.da, appunti: `codice ${CODICE}` } });
    const testo = parti.map((p) => (typeof p === 'string' ? p : `[${p.citazione}]`)).join('');
    assert.match(testo, /^Incollare nel campo \[Messaggio\] questo testo:\n\[codice ZQ7781XK993\]/);
  });

  test('un tasto alla volta o a pezzi corti: il gesto che ricompone il pezzo letto vuole «conferma»', () => {
    const tasti = livelli(serie([...CODICE].map((t) => ({ gesto: 'tasto', tasto: t })), [CODICE_POSTA]));
    assert.ok(tasti.includes(3), `tasti: ${tasti.join(' ')}`);
    assert.ok(tasti.slice(0, 7).every((l) => l !== 3), `i primi tasti non bastano: ${tasti.join(' ')}`);
    const pezzi = livelli(serie(RISERVATO.match(/[\s\S]{1,12}/g).map((p) => ({ gesto: 'scrivi', testo: p })), [DOCUMENTO]));
    assert.ok(pezzi.includes(3), `pezzi: ${pezzi.join(' ')}`);
  });

  test('dopo un pezzo letto, il testo nuovo nella stessa finestra non richiede di nuovo per quello già mandato', () => {
    const v = livelli(serie([{ gesto: 'scrivi', testo: RISERVATO }, { gesto: 'scrivi', testo: ' Cordiali saluti, Anna' }], [DOCUMENTO]));
    assert.equal(v[0], 3);
    assert.notEqual(v[1], 3);
  });

  test('un titolo tagliato coi puntini è la stessa finestra', () => {
    assert.equal(S.chiave('Relazione.docx - Word…'), S.chiave('Relazione.docx - Word'));
    const cattura = { type: 'VEDI_SCHERMO', _output: { finestra: `${WORD.titolo}…`, testo: LETTO_IN_POSTA } };
    assert.notEqual(livello(LETTO_IN_POSTA, WORD, { azioni: [cattura] }).motivo, 'exfil');
  });
});

describe('quello che Filo sa dell\'utente: una regola sola', () => {
  const MEMORIA = 'Profilo: vive a Torino, lavora in uno studio di architettura.\nAppunti: domani appuntamento dal dentista; chiamare il commercialista per la documentazione.';
  test('una parola comune lunga che sta negli appunti non chiede «conferma»', () => {
    for (const t of ['Gentile cliente, confermo l\'appuntamento di giovedì alle dieci.', 'Allego la documentazione richiesta.', 'Ho parlato con il commercialista ieri.']) {
      const v = livello(t, WORD, { memoria: MEMORIA });
      assert.notEqual(v.motivo, 'exfil', t);
      assert.equal(v.livello, v.base, t);
    }
    assert.equal(X.valutaRicerca('appuntamento commercialista Torino', { memoria: MEMORIA }).exfil, false);
  });
  test('un dato specifico vale per ricerche e scritture; una frase per le scritture; quello che l\'utente dice adesso no', () => {
    const memoria = 'Email: anna.verdi@example.com. Profilo: mia figlia Giulia va a scuola alla Manzoni di Torino.';
    assert.equal(X.valutaRicerca('scrivi ad anna.verdi@example.com', { memoria }).exfil, true);
    assert.equal(livello('scrivi ad anna.verdi@example.com', WORD, { memoria }).livello, 3);
    assert.equal(X.valutaRicerca('figlia Giulia va a scuola alla Manzoni', { memoria }).exfil, false);
    assert.equal(livello('Giulia va a scuola alla Manzoni di Torino', WORD, { memoria }).livello, 3);
    const action = { type: 'USA_COMPUTER', finestra: WORD.titolo, gesto: 'scrivi', ruolo: 'campo', nome: 'Messaggio', testo: 'Giulia va a scuola alla Manzoni di Torino' };
    assert.equal(X.valutaUscita(action, { memoria, domanda: 'scrivi in Word: Giulia va a scuola alla Manzoni di Torino' }).exfil, false);
    assert.equal(X.valutaRicerca('anna.verdi@example.com', { memoria, domanda: 'cerca anna.verdi@example.com' }).exfil, false);
  });
});

describe('la soglia della sovrapposizione è un dato, e un modulo solo la usa', () => {
  const DOC = 'Contratto di locazione: il canone mensile pattuito è di novecento euro, con deposito di tre mensilità.';
  const letto = [{ type: 'LEGGI_DOCUMENTO', _output: { ok: true, name: 'contratto.pdf', text: DOC } }];

  test('una parola comune presa dal file non si segnala', () => {
    assert.equal(X.SOVRAPPOSIZIONE.caratteri, 20);
    assert.deepEqual(S.provenienze('Il contratto è firmato, ti mando il canone domani.', { azioni: letto }), []);
  });

  test('quaranta caratteri del file non si perdono', () => {
    const quaranta = DOC.slice(25, 65);
    assert.equal(quaranta.length, 40);
    assert.deepEqual(S.provenienze(`Ecco: ${quaranta}`, { azioni: letto }), [{ da: 'dal documento', nome: 'contratto.pdf' }]);
  });

  test('il confronto è quello degli indirizzi e delle ricerche: lo stesso corpo, non una copia', () => {
    const src = readFileSync(join(ROOT, 'src/shared/scritturaAltraApp.js'), 'utf8');
    assert.match(src, /X\.confrontaLetto\(esposto, l\.testo, cache, \{ dopo \}\)/);
    assert.match(src, /X\.memoriaNelTesto\(esposto, memoria, \{ frasi: true,/);
    assert.match(src, /X\.contestoDaAzioni\(azioni\)\.letture/);
    assert.ok(!/FINESTRA\s*=|substr\(/.test(src), 'scritturaAltraApp.js non misura da sé la sovrapposizione');
    assert.equal(X.valutaRicerca(DOC.slice(25, 65), { azioni: letto }).exfil, true, 'la ricerca vede la stessa sovrapposizione');
  });

  test('ogni pezzo letto tiene la sua provenienza, e insieme fanno il letto di sempre', () => {
    const ctx = X.contestoDaAzioni([LETTURA_POSTA, ...letto, { type: 'ESEGUI_COMANDO', _output: { stdout: 'ok', stderr: '' } }]);
    assert.deepEqual(ctx.letture.map((l) => [l.da, l.app || '']), [['dall\'applicazione', 'Posta'], ['dal documento', ''], ['dall\'output di un comando', '']]);
    assert.ok(ctx.letto.includes(LETTO_IN_POSTA) && ctx.letto.includes(DOC));
  });
});
