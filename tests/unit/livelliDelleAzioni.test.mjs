// Il livello di ogni azione di Filo, com'era prima che il registro fosse diviso (#3521): un livello che si abbassa toglie
// una domanda all'utente senza che si veda. Chi ne cambia uno apposta cambia la riga qui; un'azione nuova ne aggiunge una.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['capabilities', 'constants', 'contenutoEsterno', 'preferences', 'themeTokens', 'cmdClassify', 'zoomPagina', 'autonomia',
  'traduzioneDellaPagina', 'agirePagina', 'riquadroAltraApp', 'actionLevels']) require(`../../src/shared/${f}.js`);
const L = globalThis.SN_ACTION_LEVELS;

// Gli argomenti che spostano un livello, tutti dati a ogni azione.
const CASI = [
  {},
  { per_sempre: true, tutte: true, _righe: ['a'], _tutto: true },
  { url: 'https://e.example', query: 'x', operazione: 'aggiungi', indirizzo: 'https://e.example', _exfil: true, _exfilReason: 'porta dati' },
  { url: 'file:///x', _fileNonScritto: true, _fileDelComputer: '/x' },
  { testo: 'mi chiamo Anna', chiave: 'stile', valore: 'breve', _accoglienza: true },
  { chiave: 'safebrowsing', valore: 'false' },
  { chiave: 'autonomia', valore: 'spinta' },
  { token: 'text', valore: '#ffffff', _illegible: true },
  { _livelloCambio: 2, _allentaCambio: true, _fraseCambio: 'x' },
  { pulsante: 'ripristina_tutto', _ripristino: { frasi: ['a', 'b'], livello: 2 } },
  { cosa: 'esci', comando: 'quit' },
  { comando: 'ls' },
  { comando: 'mkdir nuova' },
  { comando: 'sudo rm -rf /' },
  { _bersaglio: { costo: 3, genere: 'acquisto', etichetta: 'Paga', sito: 'e.example' }, testo: 'ciao' },
  { _richiestaSistema: { acceso: false } },
  { _richiestaSistema: { nome: 'Cuffie', dimentica: true } },
  { _finestra: { nome: 'Banca', filo: true, delicata: true } },
  { _gestione: { nome: 'n', dopo: '1', prima: '2', allenta: true } },
  { operazione: 'crea' },
  { operazione: 'elimina' },
  { operazione: 'sistema' },
  { operazione: 'guarda' },
  { operazione: 'elenco' },
  { operazione: 'quando' },
  { operazione: 'perche' },
  { _daSola: true },
  { cosa: 'fotogramma' },
];

// I costi visti sui casi: le azioni.
const ATTESI = {
  0: 'APRI_CARTELLA APRI_FILE CAPACITA_DETTAGLIO CERCA_CHAT CERCA_DOCUMENTI CERCA_SALVATE ELEMENTI_PAGINA ELENCA_FIDATI ESPANDI_FILO LEGGI_COMPUTER '
    + 'LEGGI_DOCUMENTO LEGGI_ESITO LEGGI_FILE LEGGI_GESTIONE LEGGI_IMPOSTAZIONI LEGGI_MEMORIA LEGGI_TRASPARENZA POSTA_CERCA POSTA_ELENCO '
    + 'POSTA_LEGGI POSTA_MEMORIA RITIRA_FEEDBACK SCHEDE_CHIUSE VAI_ALLA_CHAT VEDI_SCHERMO',
  '0,1': 'APP_GESTIONE COMANDA_VIDEO',
  '0,1,2': 'SALUTE_COMPUTER RIAVVIO_PC',
  '0,2': 'CERCA_WEB IMMAGINI_WEB LEGGI_PAGINA RITAGLIA_VIDEO TRASCRIVI_MEDIA',
  '0,2,3,4': 'ESEGUI_COMANDO',
  '0,3': 'CLICCA',
  1: 'APRI_SALVATA BLOCCA_PC BLOCCA_SCHEDA CAROSELLO CARTA_HOME CORREGGI_MEMORIA CREA_CARTELLA DIMENTICA_SITO EVENTO_CALENDARIO GENERA_IMMAGINE '
    + 'INSTALLA_AGGIORNAMENTO MODIFICA_SVEGLIA MOSTRA_SCHEDA NON_TENERE_APERTA ONBOARDING ORDINA_DESKTOP PANNELLO_APP PAUSA_AUDIO POSTA_BOZZA '
    + 'POSTA_VECCHIE PROGRAMMA_PREDEFINITO PROXY_TAB PULSANTE_PREFERENZE REGISTRA_SCHERMO REGOLA_PROXY_DOMINIO RIAPRI_SCHEDA RIMETTI_APPUNTI '
    + 'RIMETTI_CHAT RIMETTI_FILE RIMUOVI_PROXY RIMUOVI_PROXY_TUTTE RIMUOVI_REGOLA_PROXY RIPRENDI_AUDIO RIPRISTINA_STILE_PAGINA SALVA_APPUNTO '
    + 'SBLOCCA_SCHEDA SEGNA_FIDATO SPOSTA_ICONA STILE_PAGINA SVEGLIA TIENI_APERTA TIMER TOGLI_FIDATO TOGLI_PERMESSO_SITO TOGLI_SALVATA '
    + 'TRADUCI_PAGINA VOLUME ZOOM_PAGINA',
  '1,2': 'ACCOUNT BARRA_SITI BATTERIA CANCELLA_SVEGLIA CERCA_FOTO COMANDO_FINESTRA IMPOSTA_ESTETICA NAVIGA SALVA_LEZIONE SALVA_PER_DOPO',
  '1,2,4': 'COMPITO_RICORRENTE',
  '1,4': 'DIMENTICA IMPOSTA_PREFERENZA TOGLI_APPUNTI TOGLI_CHAT',
  2: 'ANNULLA_CAMBIO CERCA_IMMAGINE CHIUDI_SCHEDE INVIA_FEEDBACK OSSERVA_SCHEDA PULISCI_TAB RINOMINA_FILE SPOSTA_FILE SVUOTA_CACHE',
  '2,3': 'BLUETOOTH SCRIVI_NELLA_PAGINA WIFI',
  '2,4': 'ELIMINA_FILE',
  3: 'IMPOSTA_GESTIONE PARTENZA_PER_TUTTI USA_COMPUTER',
  4: 'CANCELLA_ARCHIVIO CANCELLA_MEMORIA CANCELLA_PAGINE',
};

test('il costo di ogni azione è quello scritto qui', () => {
  const attesi = Object.fromEntries(Object.entries(ATTESI).flatMap(([k, tipi]) => tipi.split(' ').map((t) => [t, k])));
  const veri = Object.fromEntries(Object.keys(L.REGISTRY).map((type) => [type, [...new Set(CASI.map((c) => L.costoFor({ type, ...c })))].sort().join(',')]));
  assert.deepEqual(veri, attesi);
});
