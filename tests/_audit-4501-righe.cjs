const { join } = require('node:path');
const SRC = join(__dirname, '..', 'src');
globalThis.self = globalThis;
for (const f of ['capabilities', 'constants', 'contenutoEsterno', 'nomiFile', 'timeFormat', 'preferences', 'themeTokens', 'cmdClassify', 'urlNav', 'urlExfil', 'autonomia', 'destinatari',
  'zoomPagina', 'actionLevels', 'sistema', 'restanoAperte', 'disposizioneIcone', 'carteHome', 'barraSiti', 'pannelliApp', 'allegatiSegnalazione', 'esitoAzione', 'righeAttivita']) {
  try { require(join(SRC, 'shared', `${f}.js`)); } catch (e) { console.log('manca', f, e.message.split('\n')[0]); }
}
const AL = globalThis.SN_ACTION_LEVELS; const RA = globalThis.SN_RIGHE_ATTIVITA; const E = globalThis.SN_ESITO;
const b = (etichetta, genere, costo, x = {}) => ({ sito: 'esempio.it', etichetta, genere, costo, incerto: genere === 'ignoto', ...x });
const casi = [
  { type: 'ELIMINA_FILE', _file: [{ nome: 'contratto.pdf', cartella: '~/Download' }] },
  { type: 'ELIMINA_FILE', _file: [{ nome: 'Foto', tipo: 'cartella', dentro: 12 }] },
  { type: 'ELIMINA_FILE', _file: [{ nome: 'Vuota', tipo: 'cartella', dentro: 0 }] },
  { type: 'ELIMINA_FILE', _file: [{ nome: 'a.pdf', percorso: '/home/m/a.pdf' }, { nome: 'Foto', percorso: '/home/m/Foto', tipo: 'cartella', dentro: 3 }] },
  { type: 'RINOMINA_FILE', _proposte: [{ prima: 'scan1.pdf', nome: 'Bolletta.pdf' }] },
  { type: 'RINOMINA_FILE', _proposte: [{ prima: 'scan1.pdf', nome: 'Bolletta.pdf' }, { prima: 's2.pdf', nome: 'B2.pdf' }] },
  { type: 'ESEGUI_COMANDO', comando: 'mkdir nuova' },
  { type: 'INVIA_FEEDBACK', titolo: 'Schermo', testo: 'La barra resta' },
  { type: 'RITIRA_FEEDBACK', id: 'x', _titolo: 'Schermo' },
  { type: 'LEGGI_DOCUMENTO', percorso: '/etc/passwd', _perimetro: { cwd: '/home/m', home: '/home/m' } },
  { type: 'CERCA_DOCUMENTI', cosa: 'bolletta', cartella: '/etc', _perimetro: { cwd: '/home/m', home: '/home/m' } },
  { type: 'CERCA_IMMAGINE', immagine: 1 },
  { type: 'CANCELLA_SVEGLIA', tutte: true, _targets: ['a', 'b'] },
  { type: 'MODIFICA_SVEGLIA', orario: '8:00', _targets: ['a', 'b'] },
  { type: 'COMPITO_RICORRENTE', titolo: 'Notizie', testo: 'dimmi le notizie', quando: 'ogni giorno alle 8' },
  { type: 'DIMENTICA', testo: 'vegano', _larga: true },
  { type: 'IMPOSTA_PREFERENZA', chiave: 'modello', valore: 'x' },
  { type: 'IMPOSTA_PREFERENZA', chiave: 'cookie', valore: 'accetta' },
  { type: 'ACCOUNT', cosa: 'esci' },
  { type: 'ANNULLA_CAMBIO', _livelloCambio: 2, _allentaCambio: false },
  { type: 'PULSANTE_PREFERENZE', pulsante: 'ripristina_tutto' },
  { type: 'INSTALLA_AGGIORNAMENTO', _riavvio: true },
  { type: 'PULISCI_TAB' },
  { type: 'CHIUDI_SCHEDE', _targets: ['Gmail', 'Repubblica'] },
  { type: 'SVUOTA_CACHE' },
  { type: 'OSSERVA_SCHEDA', scheda: 'Chat di Anna' },
  { type: 'SALVA_PER_DOPO', url: 'https://x.it/a', _nonCompare: true },
  { type: 'COMANDO_FINESTRA', comando: 'close' },
  { type: 'COMANDO_FINESTRA', comando: 'quit' },
  { type: 'BARRA_SITI', azione: 'aggiungi', sito: 'x.it', _nonCompare: true },
  { type: 'CAROSELLO', cartella: '/media/x' },
  { type: 'BLUETOOTH', azione: 'dimentica', dispositivo: 'Cuffie' },
  { type: 'BLUETOOTH', azione: 'abbina', dispositivo: 'Cuffie' },
  { type: 'WIFI', azione: 'dimentica', rete: 'Casa' },
  { type: 'BATTERIA', risparmio: true },
  { type: 'USA_COMPUTER', azione: 'clic', elemento: 'Salva', app: 'Word', _bersaglio: {} },
  { type: 'CLICCA', _bersaglio: b('Continua', 'ignoto', 3) },
  { type: 'CLICCA', _bersaglio: b('', 'ignoto', 3) },
  { type: 'CLICCA', _bersaglio: b('Invia', 'invio', 3) },
  { type: 'CLICCA', _bersaglio: b('Pubblica', 'invio', 3, { verbo: 'Pubblicare' }) },
  { type: 'CLICCA', _bersaglio: b('Aggiungi', 'carrello', 2) },
  { type: 'CLICCA', _bersaglio: b('Accedi', 'accesso', 3) },
  { type: 'SCRIVI_NELLA_PAGINA', testo: 'ciao Anna', _bersaglio: b('Messaggio', '', 2) },
  { type: 'SCRIVI_NELLA_PAGINA', testo: '2 adulti', _bersaglio: b('Passeggeri', '', 2, { scelta: true }) },
  { type: 'CERCA_WEB', query: 'mario rossi via po', _exfil: true, _exfilReason: 'contiene il tuo nome' },
  { type: 'PARTENZA_PER_TUTTI', chiave: 'tema', valore: 'scuro' },
];
for (const c of casi) {
  const a = { ...c, _executed: false, _output: { blocked: 'guardiano', motivo: 'Non me l\'avevi chiesto.' } };
  let t = ''; let r2 = '';
  try { t = RA.riga(a).text; } catch (e) { t = `ERRORE ${e.message}`; }
  try { const v = E.voceArchivio(JSON.parse(JSON.stringify(a))); const az = E.azioneDaVoce ? E.azioneDaVoce(v) : null; r2 = v ? (v.riga || '') : 'NULL'; } catch (e) { r2 = `ERR ${e.message}`; }
  console.log(`${c.type.padEnd(22)} ${t}${r2 && r2 !== t ? `   [archivio: ${r2}]` : ''}`);
}
