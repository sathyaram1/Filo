// #1685.5 — riaperta, la chat ridisegna i bottoni che la risposta lasciava da cliccare con la stessa scelta della
// diretta (SN_RIGHE_ATTIVITA.bottoneSotto); un «Annulla» premuto non torna da premere; un no arriva al modello con la
// stessa frase dalla scheda e dalla conversazione salvata; conferma da dare e azione non riuscita hanno una riga sola.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { sorgenteHome } from '../helpers/home.mjs';
import { sorgenteDelleAttivita } from '../helpers/sorgenteAttivita.mjs';
import { homedir } from 'node:os';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['capabilities.js', 'constants.js', 'contenutoEsterno.js', 'preferences.js', 'themeTokens.js', 'cmdClassify.js',
  'zoomPagina.js', 'nomiFile.js', 'timeFormat.js', 'actionLevels.js', 'sistema.js', 'esitoAzione.js', 'righeAttivita.js',
  'chatArchive.js', 'filoContesto.js', 'filoEventi.js', 'azioniPerModello.js']) {
  require(join(ROOT, 'src', 'shared', f));
}
const E = globalThis.SN_ESITO;
const RA = globalThis.SN_RIGHE_ATTIVITA;
const FE = globalThis.SN_FILO_EVENTI;
const A = globalThis.SN_AZIONI_PER_MODELLO;

const PRIMA = join(homedir(), 'Documenti', 'scan_00231.txt');
const DOPO = join(homedir(), 'Documenti', 'Bolletta luce marzo.txt');
const rinomina = () => ({
  type: 'RINOMINA_FILE', percorsi: [PRIMA], nome: 'Bolletta luce marzo', _executed: true, _confirmed: true,
  _output: { rinominati: [{ da: PRIMA, a: DOPO, prima: 'scan_00231.txt', nome: 'Bolletta luce marzo.txt' }], falliti: [], saltati: [] },
});
// La voce come la rilegge la chat riaperta: scritta dal turno, passata dal disco.
const salvata = (a) => E.voceArchivio(JSON.parse(JSON.stringify(E.voceArchivio(a))));

// Quello che la diretta lascia da cliccare, e che il bottone usa per farlo.
const CON_BOTTONE = [
  ['«Annulla» della rinomina', rinomina(), (r) => r._output.rinominati[0].a === DOPO && r._output.rinominati[0].prima === 'scan_00231.txt'],
  ['il riquadro del colore', { type: 'IMPOSTA_ESTETICA', token: 'accent', valore: '#c0392b', _executed: true, _cambi: [{ id: 'k1', frase: 'Aspetto · colore' }] },
    (r) => r.token === 'accent' && r.valore === '#c0392b'],
  ['«Apri comunque»', { type: 'NAVIGA', url: 'https://bloccato.test/', _executed: false, _output: { blocked: 'site', host: 'bloccato.test', reason: '', url: 'https://bloccato.test/' } },
    (r) => r._output.url === 'https://bloccato.test/' && r._executed === false],
  ['il tasto del permesso', { type: 'BLUETOOTH', acceso: true, _executed: false, _output: { apri: 'bluetooth', frase: 'Serve il permesso del Bluetooth', dove: 'Impostazioni' } },
    (r) => r._output.apri === 'bluetooth'],
  ['il riordino ancora da chiedere', { type: 'PULISCI_TAB', _executed: false, _domanda: 'chiede' }, (r) => r._domanda === 'chiede'],
  ['l\'Annulla dello stile', { type: 'IMPOSTA_PREFERENZA', chiave: 'stile', valore: 'breve', _executed: true, _output: { stile: 'breve e diretto' }, _cambi: [{ id: 'c9' }] },
    (r) => r._output.stile === 'breve e diretto' && r._cambi[0].id === 'c9'],
  ['il riquadro del comando non partito', { type: 'ESEGUI_COMANDO', comando: 'ls', _executed: false, _output: { blocked: 'disabled', command: 'ls' } },
    (r) => r._output.blocked === 'disabled'],
  ['l\'appunto', { type: 'SALVA_APPUNTO', testo: 'latte', _executed: true }, () => true],
  // Un tipo che nessuno ha ancora nominato: la stessa regola lo porta, senza una riga di codice in più.
  ['un tipo nuovo', { type: 'AZIONE_NUOVA', cosa: 'x', _executed: false, _output: { proposta: true, quando: 'domani' } }, (r) => r._output.quando === 'domani'],
];

test('riaperta, ogni bottone della diretta torna dalla voce salvata, con la stessa scelta', () => {
  for (const [nome, a, usa] of CON_BOTTONE) {
    assert.ok(RA.bottoneSotto(a), `${nome}: in diretta c'è il bottone`);
    const r = E.azioneRiaperta(salvata(a));
    assert.ok(r, `${nome}: la voce salvata sa ricomporre l'azione`);
    assert.ok(RA.bottoneSotto(r), `${nome}: riaperta, la stessa scelta dà il bottone`);
    assert.ok(usa(r), `${nome}: il bottone ha quello che gli serve`);
  }
});

test('quello che in diretta non è un bottone non lo diventa riaperto', () => {
  for (const a of [
    { type: 'TIMER', secondi: 60, _executed: true },
    { type: 'NAVIGA', url: 'javascript:alert(1)', _executed: false, _output: { blocked: 'scheme' } },
    { type: 'ESEGUI_COMANDO', comando: 'ls', _executed: true, _output: { stdout: 'a', code: 0 } },
    { type: 'CANCELLA_ARCHIVIO', tutto: true, _executed: false, _domanda: 'conferma' },
  ]) {
    const v = salvata(a);
    assert.equal(v.ridisegno, undefined, a.type);
    const r = E.azioneRiaperta(v);
    assert.ok(!r || !RA.bottoneSotto(r), a.type);
  }
});

test('le voci di prima del ridisegno ridanno i loro bottoni come allora', () => {
  const vecchie = [
    { type: 'APRI_FILE', esito: 'fatto', riga: 'File mostrato', file: { percorso: DOPO } },
    { type: 'NAVIGA', esito: 'fatto', riga: 'Aperta', link: { url: 'https://posta.test/' } },
    { type: 'SALVA_APPUNTO', esito: 'fatto', riga: 'Appunto salvato' },
    { type: 'EVENTO_CALENDARIO', esito: 'proposto', riga: 'Proposto', evento: { data: '2026-12-01', titolo: 'Cena' } },
    { type: 'ESEGUI_COMANDO', esito: 'chiesto', riga: 'Creo la cartella', azione: { comando: 'mkdir x', _cwd: '~' }, conferma: { livello: 2, testo: 'Creo la cartella' } },
  ];
  for (const v of vecchie) {
    const r = E.azioneRiaperta(E.voceArchivio(v));
    assert.ok(r && RA.bottoneSotto(r), v.type);
  }
  // Un comando salvato senza la cartella (#3783): il sì non saprebbe dove farlo girare.
  const { _cwd, ...azione } = vecchie.at(-1).azione;
  assert.equal(_cwd, '~');
  assert.equal(E.azioneRiaperta(E.voceArchivio({ ...vecchie.at(-1), azione })), null);
});

test('una voce scritta altrove non apre più di quanto apriva il bottone', () => {
  const finta = E.voceArchivio({
    type: 'RINOMINA_FILE', esito: 'fatto', riga: 'Rinominato un file',
    ridisegno: { azione: {}, eseguita: true, output: { rinominati: [{ a: '\\\\server\\cartella\\f.txt', prima: 'p.txt' }, { a: DOPO, prima: '../altro.txt' }, { a: DOPO, prima: 'scan.txt', extra: 'x' }] } },
  });
  assert.deepEqual(finta.ridisegno.output.rinominati, [{ a: DOPO, prima: 'scan.txt' }]);
  const link = E.voceArchivio({ type: 'NAVIGA', esito: 'fatto', riga: 'Aperta', ridisegno: { azione: { url: 'javascript:alert(1)' }, eseguita: true } });
  assert.equal(E.azioneRiaperta(link), null);
});

function chatDa(messaggi) {
  const stato = FE.nuovoStato();
  let t = Date.parse('2026-11-04T10:00:00Z');
  FE.applica(stato, FE.crea(FE.TIPI.CHAT_APERTA, { chat: 'c1' }, { autore: 'utente', dispositivo: 'pc', ts: new Date(t).toISOString() }));
  for (const msg of messaggi) {
    t += 1000;
    FE.applica(stato, FE.crea(FE.TIPI.MESSAGGIO, { chat: 'c1', msg }, { autore: msg.role === 'user' ? 'utente' : 'filo', dispositivo: 'pc', ts: new Date(t).toISOString() }));
  }
  return stato.chat.get('c1');
}
// Come la scrive la pagina dopo il clic, passata dal main (FILO_CHAT_NOTE).
const nota = (voce) => ({ role: 'filo', text: '', actions: [voce.type], esiti: [E.voceArchivio(voce)], confermaDopo: true });

test('un «Annulla» premuto prende il posto della sua voce: riaperta, il bottone dice che è già fatto', () => {
  const a = rinomina();
  const voce = E.voceArchivio(a);
  const prima = E.firmaRidisegno(voce.ridisegno);
  a._output.rimessi = true;
  const c = chatDa([
    { role: 'user', text: 'chiama quel file bolletta luce marzo' },
    { role: 'filo', text: 'Fatto.', esiti: [voce] },
    nota({ ...E.voceArchivio(a), alPostoDi: prima }),
  ]);
  assert.equal(c.messages.length, 2, 'nessuna riga in più nella conversazione');
  assert.equal(c.messages[1].esiti.length, 1);
  assert.equal(E.azioneRiaperta(c.messages[1].esiti[0])._output.rimessi, true, 'riaperta, l\'Annulla non si ripreme');
  // Un nuovo stato che non ritrova la sua voce (cancellata, o di un'altra chat) non scrive niente da solo.
  const senza = chatDa([
    { role: 'user', text: 'chiama quel file bolletta luce marzo' },
    { role: 'filo', text: 'Fatto.', esiti: [voce] },
    nota({ ...E.voceArchivio(a), alPostoDi: '00000000' }),
  ]);
  assert.equal(senza.messages.length, 2);
  assert.equal(E.azioneRiaperta(senza.messages[1].esiti[0])._output.rimessi, undefined);
});

const PREFISSO_NO = '- NON fatta, l\'utente ha detto NO alla conferma (non riproporla da te: se ne riparla solo se lo chiede lui): ';

test('un no arriva al modello con la stessa frase dalla scheda e dalla conversazione salvata, anche dai pannelli', () => {
  for (const a of [
    { type: 'PULISCI_TAB', _executed: false, _domanda: 'chiede', _rifiutata: true },
    { type: 'IMPOSTA_PREFERENZA', chiave: 'modalita_terminale', valore: true, _confirm: { level: 3, text: 'Filo vuole impostare: Modalità terminale → attiva' }, _rifiutata: true },
  ]) {
    const scheda = A.rifiutate([a]);
    assert.ok(scheda.includes(PREFISSO_NO), `${a.type}, dalla scheda: ${scheda}`);
    const voce = salvata(a);
    assert.equal(voce.motivo, E.MOTIVO_NO, a.type);
    assert.ok(E.perModello([voce]).includes(PREFISSO_NO), `${a.type}, dalla conversazione salvata`);
    assert.ok(E.perTrascrizione([voce]).includes(PREFISSO_NO), `${a.type}, da un'altra conversazione`);
  }
  assert.equal(A.rifiutate([{ type: 'PULISCI_TAB', _executed: false, _domanda: 'chiede' }]), '', 'un pannello senza risposta non è un no');
});

test('la riga di una conferma da dare e di un\'azione non riuscita è la stessa in diretta e riaperta', () => {
  const lunga = 'Filo vuole impostare la cartella dei documenti su una strada molto lunga che non sta in una riga del diario';
  const chiesta = { type: 'IMPOSTA_PREFERENZA', chiave: 'x', valore: 'y', _executed: false, _confirm: { level: 2, text: `${lunga}:\naltro` } };
  const diretta = RA.riga(chiesta);
  const riaperta = E.rigaDellaVoce(salvata(chiesta));
  assert.equal(riaperta.testo, diretta.text);
  // Intera e a capo, prima del sì (#2935): l'hover serve solo oltre una riga d'archivio (tests/unit/comandoIntero.test.mjs).
  assert.equal(diretta.text, `Conferma chiesta · ${lunga}`);
  assert.equal(diretta.title, undefined);
  assert.equal(riaperta.title, undefined);
  for (const fallita of [
    { type: 'IMPOSTA_PREFERENZA', chiave: 'x', valore: 'y', _executed: false, _output: { error: 'valore non ammesso' } },
    { type: 'AZIONE_NUOVA', _executed: false, _output: { error: 'non si può' } },
    { type: 'SVEGLIA', orario: '07:30', _executed: false, _output: {} },
  ]) {
    assert.equal(E.rigaDellaVoce(salvata(fallita)).testo, RA.riga(fallita).text, fallita.type);
  }
});

// #1685.8 — all'OK il main agisce sull'elenco che il popup ha mostrato: riaperta, la conferma lo porta ancora.
const RINOMINA_IN_SOSPESO = {
  type: 'RINOMINA_FILE', percorsi: [PRIMA], nome: 'Bolletta luce marzo', _executed: false,
  _proposte: [{ da: PRIMA, nome: 'Bolletta luce marzo.txt' }], _saltati: [],
  _confirm: { level: 2, text: 'Rinominare questo file:\n• scan_00231.txt → Bolletta luce marzo.txt' },
};
test('una conferma rimasta da dare porta con sé l\'elenco mostrato dal popup, e il main lo legge da lì', () => {
  const casi = [
    [RINOMINA_IN_SOSPESO, '_proposte'],
    [{ type: 'ELIMINA_FILE', percorsi: [PRIMA], _executed: false, _file: [{ percorso: PRIMA }], _confirm: { level: 2, text: 'Spostare nel cestino questo file:' } }, '_file'],
    [{ type: 'CHIUDI_SCHEDE', tutte: true, _executed: false, _targetIds: ['t1', 't2'], _restano: [], _confirm: { level: 2, text: 'Chiudere 2 schede:' } }, '_targetIds'],
    [{ type: 'DIMENTICA', testo: 'caffè', _executed: false, _righe: ['Non beve caffè'], _confirm: { level: 2, text: 'Dimenticare:' } }, '_righe'],
  ];
  for (const [a, campo] of casi) {
    const r = E.azioneRiaperta(salvata(a));
    assert.ok(r && r._confirm, `${a.type}: riaperta, il bottone torna`);
    assert.deepEqual(r[campo], a[campo], `${a.type}: con l'elenco del popup`);
    assert.deepEqual(E.mostratiDi(r), E.mostratiDi(a), `${a.type}: il main legge lo stesso elenco`);
  }
  // Salvata prima che l'elenco restasse: l'OK non farebbe niente, quindi resta la riga e il bottone non torna.
  const vecchia = salvata(RINOMINA_IN_SOSPESO);
  delete vecchia.azione._proposte;
  assert.equal(E.azioneRiaperta(vecchia), null);
  assert.match(E.rigaDellaVoce(vecchia).testo, /^Conferma chiesta · Rinominare/);
  const porte = readFileSync(join(ROOT, 'src', 'main', 'services', 'porteUscita.js'), 'utf8');
  assert.equal((porte.match(/SN_ESITO\.mostratiDi\(action\)/g) || []).length, 2, 'bersagliMostrati e la conferma registrata usano lo stesso elenco');
  assert.doesNotMatch(porte, /action\._proposte/, 'l\'elenco dei campi vive in esitoAzione.js');
});

// #1762 — gli appunti mostrati prima dell'OK possono essere una password appena copiata: su disco non ci vanno.
test('un incolla da confermare si salva senza il testo degli appunti, e riaperto non ridà il bottone', () => {
  const incolla = (appunti) => ({
    type: 'USA_COMPUTER', gesto: 'tasto', tasto: 'v', modificatori: ['ctrl'], _executed: false,
    _altraApp: { gesto: 'tasto', controllo: 'e1', ruolo: 'campo', nome: 'Chiave', applicazione: 'Gioco', livello: 3, motivo: 'tasto:incolla', appunti },
    _confirm: { level: 3, text: `Incollare nel campo Chiave questo testo:\n${appunti || ''}`, parts: ['Incollare nel campo Chiave questo testo:\n', { citazione: appunti || '', nuda: true }] },
  });
  for (const a of [incolla('gattonero'), { ...incolla('gattonero'), _rifiutata: true }]) {
    const v = salvata(a);
    assert.doesNotMatch(JSON.stringify(v), /gattonero/);
    assert.equal(E.azioneRiaperta(v), null);
    assert.match(v.riga, /Incollare nel campo Chiave/, 'resta la riga');
  }
  assert.ok(E.azioneRiaperta(salvata(incolla(null))), 'senza un testo da nascondere il bottone torna');
});

test('il pannello ancora da confermare ha la stessa riga in diretta e riaperta', () => {
  for (const a of [
    { type: 'CANCELLA_ARCHIVIO', query: 'vecchie ricette', _executed: false, _domanda: 'chiede' },
    { type: 'PULISCI_TAB', _executed: false, _domanda: 'chiede' },
  ]) {
    const diretta = RA.riga(a);
    const riaperta = E.rigaDellaVoce(salvata(a));
    assert.equal(riaperta.testo, diretta.text, a.type);
    assert.match(diretta.text, /^Conferma chiesta · /);
    assert.equal(salvata(a).esito, E.CHIESTO);
  }
  assert.match(RA.riga({ type: 'CANCELLA_ARCHIVIO', query: 'vecchie ricette', _executed: false, _domanda: 'chiede' }).title || RA.riga({ type: 'CANCELLA_ARCHIVIO', query: 'vecchie ricette', _executed: false, _domanda: 'chiede' }).text, /vecchie ricette/);
});

test('un no viaggia con la ripresa ma da solo non la fa partire', () => {
  const no = salvata({ type: 'ESEGUI_COMANDO', comando: 'mkdir otto', _confirm: { level: 2, text: 'Creo la cartella otto' }, _rifiutata: true });
  assert.equal(E.soloNo(no), true);
  assert.ok(E.perModello(E.vociArchivio([no])).includes(PREFISSO_NO), 'nella ripresa, le parole della conversazione salvata');
  assert.equal(E.soloNo(salvata({ type: 'ESEGUI_COMANDO', comando: 'ls', _executed: true, _output: {} })), false);
  assert.equal(E.soloNo(salvata({ type: 'ESEGUI_COMANDO', comando: 'ls', _executed: false, _output: { blocked: 'disabled' } })), false);
});

// #2794.1 — la home non ha le parole delle azioni (SN_ACTION_LEVELS sta nel main): il no al pannello si scrive con la
// domanda del popup che il main ha preparato, la stessa che la conversazione salvata tiene.
test('un no al pannello del riordino dice la domanda anche nella home, come la conversazione salvata', () => {
  const pannello = () => ({
    type: 'PULISCI_TAB', _executed: false, _domanda: 'chiede',
    _confirm: { level: 2, text: 'Riordinare le schede e archiviare quelle non più utili.\nLe schede archiviate restano nel filo della home.' },
  });
  const nelMain = salvata(pannello());
  const L = globalThis.SN_ACTION_LEVELS;
  delete globalThis.SN_ACTION_LEVELS;
  let noNellaHome;
  try { noNellaHome = E.voceArchivio({ ...pannello(), _rifiutata: true }); } finally { globalThis.SN_ACTION_LEVELS = L; }
  assert.equal(noNellaHome.riga, nelMain.riga);
  assert.match(noNellaHome.riga, /^Riordinare le schede/);
  const perModello = E.perModello([noNellaHome]);
  assert.ok(perModello.includes(E.rigaDelNo(nelMain.riga)), 'la ripresa ha la domanda, non il nome interno');
  assert.doesNotMatch(perModello, /PULISCI_TAB/);
  const src = sorgenteDelleAttivita();
  const corpo = src.slice(src.indexOf('function pannelloSenzaEsito('), src.indexOf('\n  }\n', src.indexOf('function pannelloSenzaEsito(')));
  assert.match(corpo, /E\.domandaDi\(a\)/, 'il corpo che si guarda è quello del pannello');
  assert.doesNotMatch(corpo, /_confirm: null/, 'senza la domanda del popup la home non sa dire cosa chiedeva');
});

// #2794.2 — il no al bottone e quello al pannello passano dagli stessi passi (voce, conversazione salvata, diario,
// ripresa): corretto uno, è corretto anche l'altro.
test('sentinella: il no al bottone e il no al pannello si scrivono da una strada sola', () => {
  const src = sorgenteDelleAttivita();
  const corpo = (nome) => src.slice(src.indexOf(`function ${nome}(`), src.indexOf('\n  }\n', src.indexOf(`function ${nome}(`)));
  const conferma = corpo('runConfirm');
  const noAlBottone = conferma.slice(conferma.indexOf("if (risposta === 'no')"), conferma.indexOf('return;', conferma.indexOf("if (risposta === 'no')")));
  assert.match(noAlBottone, /scriviIlNo\(a, chat,/, 'il no al bottone');
  assert.match(corpo('pannelloSenzaEsito'), /if \(no\) \{ scriviIlNo\(a, chat,/, 'il no al pannello');
  assert.equal((src.match(/_rifiutata = true/g) || []).length, 1, 'il no si segna in un posto solo');
  assert.equal((src.match(/proposta: a\._rigaChiesta \|\| primaRigaConferma\(a\)/g) || []).length, 1, 'un no o un guasto si archivia in un posto solo');
  for (const passo of ['archiviaAzione(', 'rigaDellaRisposta(', 'proseguiQuandoLibero(']) {
    assert.ok(!noAlBottone.includes(passo) && !corpo('pannelloSenzaEsito').includes(passo), `${passo} sta solo in chiudiLaDomanda`);
    assert.ok(corpo('chiudiLaDomanda').includes(passo));
  }
});

// #1685.2 — in diretta il no lascia il bottone da premere: riaperta, la chat lo ridà accanto alla riga del no.
const comando = (id) => ({
  type: 'ESEGUI_COMANDO', comando: 'mkdir otto', _cwd: '~/Documenti', _executed: false,
  _confirm: { ...(id ? { id } : {}), level: 2, text: 'Creo la cartella otto' },
});
test('dopo un no la chat riaperta ridà il bottone con la stessa conferma, e resta un no', () => {
  const no = salvata({ ...comando('k-1'), _rifiutata: true });
  assert.equal(E.soloNo(no), true);
  const a = E.azioneRiaperta(no);
  assert.ok(a && RA.bottoneSotto(a));
  assert.equal(a.comando, 'mkdir otto');
  assert.deepEqual(a._confirm, { level: 2, text: 'Creo la cartella otto', id: 'k-1' });
  assert.equal(a._rifiutata, true, 'non tiene ferma la ripresa delle altre conferme');
  assert.equal(E.soloNo(salvata(a)), true, 'un altro no resta un no');
  // Il pannello del riordino chiede col suo `_domanda`, anche senza la domanda del popup.
  const riordino = E.azioneRiaperta(salvata({ type: 'PULISCI_TAB', _executed: false, _domanda: 'chiede', _rifiutata: true }));
  assert.ok(riordino && RA.bottoneSotto(riordino) && riordino._rifiutata);
  assert.equal(E.azioneRiaperta(salvata({ type: 'CANCELLA_ARCHIVIO', _executed: false, _domanda: 'conferma', _rifiutata: true })), null);
});

test('una risposta chiude la conferma col suo nome, anche fra due con la stessa domanda e dopo un no', () => {
  const filo = (...esiti) => ({ role: 'filo', text: 'Aspetto.', ts: '2026-12-23T10:00:00.000Z', esiti });
  const messaggi = [filo(salvata(comando('k-1')), salvata(comando('k-2')))];
  const fatta = (alla) => E.voceArchivio({ type: 'ESEGUI_COMANDO', esito: E.FATTO, riga: 'Comando eseguito', proposta: 'Creo la cartella otto', alla });
  assert.equal(fatta('k-1').alla, 'k-1', 'il nome sopravvive alla riscrittura della voce');
  assert.equal(E.voceArchivio({ ...fatta('k-1'), alla: 'non valido, con spazi' }).alla, undefined);
  let r = E.unisciDopo(messaggi, [fatta('k-1')]);
  assert.deepEqual(messaggi[0].esiti.map((v) => v.esito), [E.FATTO, E.CHIESTO]);
  assert.deepEqual(r.resto, []);
  assert.ok(!('alla' in messaggi[0].esiti[0]) && !('proposta' in messaggi[0].esiti[0]));
  // Già chiusa: la stessa risposta non chiude la conferma dell'altro bottone.
  r = E.unisciDopo(messaggi, [fatta('k-1')]);
  assert.equal(messaggi[0].esiti[1].esito, E.CHIESTO);
  assert.equal(r.resto.length, 1);
  E.unisciDopo(messaggi, [{ ...salvata({ ...comando('k-2'), _rifiutata: true }), alla: 'k-2' }]);
  assert.equal(E.soloNo(messaggi[0].esiti[1]), true);
  E.unisciDopo(messaggi, [fatta('k-2')]);
  assert.deepEqual(messaggi[0].esiti.map((v) => v.esito), [E.FATTO, E.FATTO], 'un sì dopo il no prende il suo posto');
  // Le conversazioni salvate prima non hanno nomi: si chiude per la riga, come allora.
  const vecchi = [filo(salvata(comando('')))];
  E.unisciDopo(vecchi, [fatta('k-9')]);
  assert.equal(vecchi[0].esiti[0].esito, E.FATTO);
});

test('la stessa conferma fa partire l\'azione una volta sola, e torna libera se non è cominciata', async () => {
  const annunci = [];
  const broadcast = require.resolve(join(ROOT, 'src', 'main', 'services', 'broadcast.js'));
  require.cache[broadcast] = {
    id: broadcast, filename: broadcast, loaded: true,
    exports: { ambitoDellaFinestra: () => 'normale', broadcastToFiloPages: (fn) => annunci.push([fn('normale'), fn('incognito')]) },
  };
  require(join(ROOT, 'src', 'shared', 'messages.js'));
  const C = require(join(ROOT, 'src', 'main', 'services', 'confermeDate.js'));
  let volte = 0;
  const una = (id, ...resto) => C.unaVolta({}, { id, pagina: 'pA' }, ...resto);
  const parte = async () => { volte += 1; await new Promise((r) => setImmediate(r)); return { executed: true }; };
  const id = C.nuovoId();
  const esiti = await Promise.all([una(id, parte), una(id, parte)]);
  assert.deepEqual(esiti, [{ executed: true }, { ok: true, giaRisposta: true }]);
  assert.deepEqual(await una(id, parte), { ok: true, giaRisposta: true });
  assert.equal(volte, 1);
  assert.deepEqual(annunci[0], [{ type: globalThis.SN_MSG.MSG.FILO_CONFERMA_RISPOSTA, alla: id, pagina: 'pA', inCorso: true }, null],
    'solo alle home dalla stessa parte, mai fra normale e incognito');
  // Non cominciata, o andata in errore: il bottone torna da premere, e le altre home lo sanno.
  const altra = C.nuovoId();
  await una(altra, async () => ({ rilettura: true }), (r) => !r.rilettura);
  await assert.rejects(una(altra, async () => { throw new Error('rete'); }), /rete/);
  assert.equal(annunci.at(-1)[0].inCorso, false);
  assert.deepEqual(await una(altra, parte), { executed: true });
  // Senza nome (le conversazioni salvate prima) non c'è niente da confrontare.
  volte = 0;
  await una('', parte);
  await una(undefined, parte);
  assert.equal(volte, 2);
});

test('un no dell\'utente si riconosce in un posto solo: ripresa, testo per il modello e riga riaperta dicono lo stesso', () => {
  const no = salvata({ type: 'DIMENTICA', testo: 'caffè', _righe: ['Non beve caffè'], _confirm: { level: 2, text: 'Dimenticare: Non beve caffè' }, _rifiutata: true });
  assert.equal(E.soloNo(no), true);
  assert.ok(E.perModello([no]).includes(E.rigaDelNo(no.riga)));
  assert.match(E.rigaDellaVoce(no).testo, new RegExp(`^${RA.NO_LABELS.DIMENTICA}`));
  // Il no della regola di autonomia ha la stessa etichetta, ma l'utente non ha detto niente.
  const regola = { type: 'DIMENTICA', esito: E.FALLITO, riga: 'Dimenticare: Non beve caffè', motivo: 'la regola non lo permette', no: true };
  assert.equal(E.soloNo(regola), false);
  assert.doesNotMatch(E.perModello([regola]), /NO alla conferma/);
  assert.match(E.rigaDellaVoce(regola).testo, new RegExp(`^${RA.NO_LABELS.DIMENTICA}`));
  const esito = readFileSync(join(ROOT, 'src', 'shared', 'esitoAzione.js'), 'utf8');
  assert.equal((esito.match(/=== MOTIVO_NO/g) || []).length, 1, 'il confronto col motivo del no sta solo in soloNo');
  for (const [f, testo] of [['dashboard-attivita*.js', sorgenteDelleAttivita()], ['dashboard.js', sorgenteHome()]]) {
    assert.doesNotMatch(testo, /=== E\.MOTIVO_NO|MOTIVO_NO\s*===/, `${f} chiede a SN_ESITO.soloNo`);
  }
});

// #2794.1 — riaperta, «Aggiungi al calendario» manda le note come le aveva la proposta: a capo compresi, senza taglio.
test('le note di un evento proposto restano intere nella conversazione salvata', () => {
  require(join(ROOT, 'src', 'shared', 'calendarEvent.js'));
  const coda = 'Fine delle note.';
  const dettagli = `Portare:\n- tessera sanitaria\n- impegnativa\n${'Arrivare dieci minuti prima. '.repeat(40)}${coda}`;
  const ev = globalThis.SN_CALENDAR.normalize({ data: '2026-12-10', ora: '10:00', titolo: 'Visita', dettagli });
  assert.ok(ev.dettagli.length > 1000);
  const voce = salvata({ type: 'EVENTO_CALENDARIO', _executed: false, _output: { proposta: true, evento: ev } });
  assert.equal(voce.evento.dettagli, ev.dettagli, 'le note della proposta');
  assert.ok(voce.evento.dettagli.startsWith('Portare:\n- tessera sanitaria\n- impegnativa\n'));
  assert.ok(voce.evento.dettagli.endsWith(coda));
  assert.equal(E.azioneRiaperta(voce)._output.evento.dettagli, ev.dettagli, 'il bottone riaperto le passa al calendario');
  const sporche = salvata({ type: 'EVENTO_CALENDARIO', _executed: false, _output: { proposta: true, evento: { ...ev, dettagli: 'a\u0000b\r\nc' } } });
  assert.equal(sporche.evento.dettagli, 'a b\nc');
});

// #2794.2 — non solo le note: la conversazione salvata tiene ogni campo come l'ha preparato il calendario, e il bottone
// riaperto gli ridà lo stesso evento della diretta (il luogo su più righe compreso).
test('riaperto, il bottone ridà al calendario lo stesso evento della proposta, luogo su più righe compreso', () => {
  require(join(ROOT, 'src', 'shared', 'calendarEvent.js'));
  const C = globalThis.SN_CALENDAR;
  const luogo = 'Ospedale San Paolo\nPadiglione B, secondo piano';
  for (const chiesto of [
    { data: '2026-12-10', ora: '10:00', titolo: 'Visita', luogo, dettagli: 'Portare:\n- tessera' },
    { data: '2026-12-10', titolo: 'Ferie', luogo, data_fine: '2026-12-12' },
  ]) {
    const ev = C.normalize(chiesto);
    assert.equal(ev.luogo, luogo, 'il calendario tiene il luogo su più righe');
    const voce = salvata({ type: 'EVENTO_CALENDARIO', _executed: false, _output: { proposta: true, evento: ev } });
    assert.equal(voce.evento.luogo, luogo, 'la conversazione salvata non lo appiattisce');
    assert.deepEqual(C.normalize(E.azioneRiaperta(voce)._output.evento), ev, 'riaperto, lo stesso evento della diretta');
    assert.equal(C.buildIcs(C.normalize(E.azioneRiaperta(voce)._output.evento), { now: 0, uid: 'x' }), C.buildIcs(ev, { now: 0, uid: 'x' }));
  }
});

test('sentinella: la home sceglie i bottoni in diretta e riaperti con le stesse regole', () => {
  const src = sorgenteDelleAttivita();
  const corpo = (nome) => src.slice(src.indexOf(`function ${nome}(`), src.indexOf('\n  }\n', src.indexOf(`function ${nome}(`)));
  assert.match(corpo('renderActions'), /RA\.rigaEBottoneInsieme\(a\)/);
  assert.match(corpo('renderActions'), /RA\.nienteDaCliccare\(a\)/);
  assert.match(corpo('esitiArchiviati'), /E\.azioneRiaperta\(v\)/);
  assert.match(corpo('esitiArchiviati'), /RA\.bottoneSotto\(a\)[^\n]*renderActionButton\(a/);
  for (const nome of ['apribileComunque', 'permessoDaConcedere', 'rigaEBottone', 'salvateDaMostrare', 'stileAccoglienza', 'lezioneAccoglienza']) {
    assert.doesNotMatch(src, new RegExp(`function ${nome}\\(`), `${nome} vive in righeAttivita.js`);
  }
  const esito = readFileSync(join(ROOT, 'src', 'shared', 'esitoAzione.js'), 'utf8');
  assert.doesNotMatch(esito, /'Non riuscita'|Conferma chiesta\$\{/, 'le righe della chat riaperta le compone righeAttivita.js');
});
