// Il profilo del cerca bonus (#3452) e i bonus che ne derivano: un file solo, cifrato col portachiavi di sistema. Fuori dal
// main escono solo verso la pagina Ricorrenti e la chiamata al modello che li usa: mai in log, filo, export o feedback.
// Regole: patterns/i-compiti-ricorrenti-tornano-solo-col-nuovo.md, prove in tests/unit/compitiRicorrentiServizio.test.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Disco = require('./scritturaAtomica');

const NOME_FILE = 'profilo-bonus.bin';
const C = () => globalThis.SN_COMPITI_RICORRENTI;
const vuoto = () => ({ profilo: {}, versione: 0, risultati: [] });

// L'unico punto legato a Electron: le prove lo sostituiscono.
const _dip = {
  cartella: () => require('electron').app.getPath('userData'),
  cifrario: () => {
    const { safeStorage } = require('electron');
    if (!require('./segretiLetti').portachiaviVero(safeStorage)) return null;
    return { cifra: (t) => safeStorage.encryptString(t), decifra: (b) => safeStorage.decryptString(b) };
  },
};
const file = () => path.join(_dip.cartella(), NOME_FILE);

let stato = null;
function leggi() {
  if (stato) return stato;
  stato = vuoto();
  const c = _dip.cifrario();
  if (!c || !fs.existsSync(file())) return stato;
  try {
    const s = JSON.parse(c.decifra(fs.readFileSync(file())));
    stato = { profilo: C().profiloCon({}, s.profilo).profilo, versione: Number(s.versione) || 0, risultati: Array.isArray(s.risultati) ? s.risultati : [] };
  } catch (_) {
    // Il motivo senza il messaggio: quello di un JSON rotto ripete un pezzo del testo.
    console.warn('[Filo] profilo dei bonus non leggibile');
  }
  return stato;
}
// Senza portachiavi vive in memoria finché Filo è aperto: in chiaro sul disco mai.
const custodito = () => !!_dip.cifrario();
function salva(nuovo) {
  const c = _dip.cifrario();
  if (c) Disco.scriviSync(file(), c.cifra(JSON.stringify(nuovo)), { mode: 0o600 });
  stato = nuovo;
  return nuovo;
}
// Sincrone di proposito: due modifiche insieme non si pestano.
const cambia = (fn) => { const s = leggi(); return salva({ ...s, ...fn(s) }); };

// Un dato cambiato scade ogni giudizio dato coi dati di prima.
function impostaCampi(campi) {
  const s = leggi();
  const { profilo, errori } = C().profiloCon(s.profilo, campi);
  if (JSON.stringify(profilo) !== JSON.stringify(s.profilo)) salva({ ...s, profilo, versione: s.versione + 1 });
  return { profilo, errori };
}
const certezzaDi = (r, s = leggi()) => C().certezza(r, r.versione === s.versione ? r.verdetti : [], s.profilo);

function cancella() {
  stato = vuoto();
  fs.rmSync(file(), { force: true });
  Disco.togliTemporanei(file()).catch(() => {});
}

module.exports = { leggi, custodito, cambia, impostaCampi, certezzaDi, cancella, NOME_FILE, _dip, _dimentica: () => { stato = null; } };
