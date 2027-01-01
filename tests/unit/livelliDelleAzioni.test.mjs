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
  { _daSola: true },
  { cosa: 'fotogramma' },
];

// «campo|costi visti sui casi»: le azioni.
const ATTESI = {
  'file|0': 'APRI_FILE CERCA_DOCUMENTI LEGGI_DOCUMENTO LEGGI_FILE',
  'file|1': 'RIMETTI_FILE SALVA_APPUNTO',
  'file|1,2': 'CERCA_FOTO',
  'file|2': 'RINOMINA_FILE',
  'file|2,4': 'ELIMINA_FILE',
  'null|1,2,3': 'COMPITO_RICORRENTE',
  'null|0': 'CAPACITA_DETTAGLIO CERCA_CHAT CERCA_SALVATE DICHIARA_USCITE ELENCA_FIDATI ESPANDI_FILO LEGGI_COMPUTER LEGGI_ESITO LEGGI_GESTIONE '
    + 'LEGGI_IMPOSTAZIONI LEGGI_MEMORIA LEGGI_TRASPARENZA RITIRA_FEEDBACK SCHEDE_CHIUSE VAI_ALLA_CHAT VEDI_SCHERMO',
  'null|0,1': 'COMANDA_VIDEO',
  'null|0,1,2': 'SALUTE_COMPUTER',
  'null|1': 'BLOCCA_PC BLOCCA_SCHEDA CAROSELLO CARTA_HOME CORREGGI_MEMORIA EVENTO_CALENDARIO GENERA_IMMAGINE INSTALLA_AGGIORNAMENTO '
    + 'MODIFICA_SVEGLIA MOSTRA_SCHEDA ONBOARDING ORDINA_DESKTOP PANNELLO_APP PAUSA_AUDIO PROGRAMMA_PREDEFINITO '
    + 'PULSANTE_PREFERENZE REGISTRA_SCHERMO RIMETTI_APPUNTI RIMETTI_CHAT RIPRENDI_AUDIO SBLOCCA_SCHEDA SEGNA_FIDATO SPOSTA_ICONA SVEGLIA '
    + 'TIMER TOGLI_FIDATO TOGLI_PERMESSO_SITO TOGLI_SALVATA TRADUCI_PAGINA VOLUME ZOOM_PAGINA',
  'null|1,2': 'ACCOUNT BARRA_SITI BATTERIA CANCELLA_SVEGLIA COMANDO_FINESTRA IMPOSTA_ESTETICA SALVA_LEZIONE SALVA_PER_DOPO',
  'null|1,4': 'DIMENTICA IMPOSTA_PREFERENZA TOGLI_APPUNTI TOGLI_CHAT',
  'null|2': 'ANNULLA_CAMBIO CHIUDI_SCHEDE INVIA_FEEDBACK OSSERVA_SCHEDA PULISCI_TAB SVUOTA_CACHE',
  'null|2,3': 'BLUETOOTH WIFI',
  'null|3': 'IMPOSTA_GESTIONE PARTENZA_PER_TUTTI USA_COMPUTER',
  'null|4': 'CANCELLA_ARCHIVIO CANCELLA_MEMORIA CANCELLA_PAGINE',
  'posta|0': 'POSTA_CERCA POSTA_ELENCO POSTA_LEGGI POSTA_MEMORIA',
  'posta|1': 'POSTA_BOZZA POSTA_VECCHIE',
  'terminale|0,2,3,4': 'ESEGUI_COMANDO',
  'web|0': 'ELEMENTI_PAGINA',
  'web|0,2': 'CERCA_WEB IMMAGINI_WEB LEGGI_PAGINA RITAGLIA_VIDEO SCRIVI_NELLA_PAGINA TRASCRIVI_MEDIA',
  'web|0,3': 'CLICCA',
  'web|1': 'APRI_SALVATA DIMENTICA_SITO NON_TENERE_APERTA PROXY_TAB REGOLA_PROXY_DOMINIO RIAPRI_SCHEDA RIMUOVI_PROXY '
    + 'RIMUOVI_PROXY_TUTTE RIMUOVI_REGOLA_PROXY RIPRISTINA_STILE_PAGINA STILE_PAGINA TIENI_APERTA',
  'web|1,2': 'NAVIGA SCARICA_FILE',
  'web|2': 'CERCA_IMMAGINE',
};

test('il livello e il campo di ogni azione sono quelli scritti qui', () => {
  const attesi = Object.fromEntries(Object.entries(ATTESI).flatMap(([k, tipi]) => tipi.split(' ').map((t) => [t, k])));
  const veri = Object.fromEntries(Object.keys(L.REGISTRY).map((type) => {
    const costi = [...new Set(CASI.map((c) => L.costoFor({ type, ...c })))].sort();
    return [type, `${L.campoFor({ type })}|${costi.join(',')}`];
  }));
  assert.deepEqual(veri, attesi);
});
