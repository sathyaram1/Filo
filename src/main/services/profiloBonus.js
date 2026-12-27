// Il profilo del cerca bonus (#3452) e i bonus che ne derivano: un file solo, cifrato col portachiavi di sistema. Fuori dal
// main escono solo verso la pagina Ricorrenti e la chiamata al modello che li usa: mai in log, filo, export o feedback.
// Regole: patterns/i-compiti-ricorrenti-tornano-solo-col-nuovo.md, prove in tests/unit/compitiRicorrentiServizio.test.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const Disco = require('./scritturaAtomica');

const NOME_FILE = 'profilo-bonus.bin';
const C = () => globalThis.SN_COMPITI_RICORRENTI;
const impronta = (v) => createHash('sha256').update(String(v)).digest('base64url').slice(0, 22);
// `versione` è l'impronta dei dati: gli stessi dati, tolti e rimessi, sono la stessa versione.
const conVersione = (s) => ({ ...s, versione: impronta(JSON.stringify(s.profilo)) });
const vuoto = () => conVersione({ profilo: {}, risultati: [] });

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
// Un file che c'è e non si legge (il portachiavi che per un momento non risponde) non è un profilo vuoto: non si ricorda,
// così la lettura dopo riprova, e finché dura niente ci scrive sopra. Lo toglie solo l'utente, con `cancella`.
let chiuso = false;
const ILLEGGIBILE = 'i dati del cerca bonus adesso non si leggono: il portachiavi del computer non risponde. Riprova fra poco, o cancellali per ricominciare';
function leggi() {
  if (stato) return stato;
  chiuso = false;
  if (!fs.existsSync(file())) return (stato = vuoto());
  try {
    const s = JSON.parse(_dip.cifrario().decifra(fs.readFileSync(file())));
    stato = conVersione({ profilo: C().profiloCon({}, s.profilo).profilo, risultati: Array.isArray(s.risultati) ? s.risultati : [] });
    return stato;
  } catch (_) {
    // Il motivo senza il messaggio: quello di un JSON rotto ripete un pezzo del testo.
    console.warn('[Filo] profilo dei bonus non leggibile');
    chiuso = true;
    return vuoto();
  }
}
const illeggibile = () => { leggi(); return chiuso ? ILLEGGIBILE : ''; };
// Senza portachiavi vive in memoria finché Filo è aperto: in chiaro sul disco mai.
const custodito = () => !!_dip.cifrario();
function salva(nuovo) {
  const c = _dip.cifrario();
  if (c) Disco.scriviSync(file(), c.cifra(JSON.stringify(nuovo)), { mode: 0o600 });
  stato = nuovo;
  return nuovo;
}
// Sincrone di proposito: due modifiche insieme non si pestano.
const cambia = (fn) => { const s = leggi(); return chiuso ? s : salva({ ...s, ...fn(s) }); };

function impostaCampi(campi) {
  const s = leggi();
  if (chiuso) return { profilo: s.profilo, errori: [ILLEGGIBILE] };
  const { profilo, errori } = C().profiloCon(s.profilo, campi);
  if (JSON.stringify(profilo) !== JSON.stringify(s.profilo)) salva(conVersione({ ...s, profilo }));
  return { profilo, errori };
}
// Un giudizio vale finché il dato che lo prova è lo stesso: cambiare il lavoro non tocca quello sui figli, e un dato tolto e
// rimesso lo riporta. Accanto resta l'impronta del dato, non il dato: uno tolto non sopravvive nei giudizi.
const conProve = (verdetti, profilo) => verdetti.map((v) => ({ ...v, su: v && profilo[v.campo] ? impronta(profilo[v.campo]) : '' }));
const validi = (verdetti, profilo) => (Array.isArray(verdetti) ? verdetti : []).filter((v) => v && v.su && profilo[v.campo] && v.su === impronta(profilo[v.campo]));
const certezzaDi = (r, s = leggi(), oggi = '') => C().certezza(r, validi(r.verdetti, s.profilo), s.profilo, oggi);

function cancella() {
  stato = vuoto();
  chiuso = false;
  fs.rmSync(file(), { force: true });
  Disco.togliTemporanei(file()).catch(() => {});
}

module.exports = { leggi, illeggibile, custodito, cambia, impostaCampi, conProve, certezzaDi, cancella, NOME_FILE, _dip, _dimentica: () => { stato = null; } };
