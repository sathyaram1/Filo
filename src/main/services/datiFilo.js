// La cartella dati di Filo (chiavi, impostazioni, accessi) e i suoi altri nomi: comandi e letture chiesti da un modello
// non la toccano mai, a nessun livello e nemmeno dopo un OK (#810.14, decisione D-26). Le regole sui percorsi stanno nel
// classificatore (src/shared/cmdDatiFilo.js); qui cosa dargli e il fermo. Prove: tests/unit/datiFiloConfine.test.mjs.

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FRASE = 'tocca i file interni di Filo, dove stanno le tue chiavi, che dalla chat non leggo; per le impostazioni chiedimi di cambiarle';

let cartellaDiProva = null;

function cartella() {
  if (cartellaDiProva) return cartellaDiProva;
  try {
    const { app } = require('electron');
    if (app && typeof app.getPath === 'function') return app.getPath('userData');
  } catch (_) { /* fuori da Electron */ }
  return require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA');
}

// I nomi della stessa cartella: dove porta davvero, e su Windows le giunzioni che il sistema tiene per i programmi vecchi
// (`Application Data` per AppData\Roaming, `Documents and Settings` per Users).
function cartelle() {
  const c = cartella();
  if (!c) return [];
  const out = new Set([path.resolve(c)]);
  try { out.add(fs.realpathSync.native(c)); } catch (_) { /* non c'è ancora */ }
  if (process.platform === 'win32') {
    const casa = os.homedir();
    for (const x of [...out]) {
      const giunzioni = new Set([x]);
      const roaming = path.join(casa, 'AppData', 'Roaming');
      if (require('./dentroCartella').dentro(roaming, x, { path: path.win32, stretto: true })) {
        giunzioni.add(path.join(casa, 'Application Data', path.win32.relative(roaming, x)));
      }
      for (const g of [...giunzioni]) {
        const m = /^([A-Za-z]:)\\Users\\(.*)$/i.exec(g);
        if (m) giunzioni.add(`${m[1]}\\Documents and Settings\\${m[2]}`);
      }
      for (const g of giunzioni) out.add(g);
    }
  }
  return [...out];
}

// Le variabili d'ambiente che portano alla cartella dati o sopra di lei, coi loro valori: il classificatore le sostituisce.
const NOMI_VARIABILI = ['APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HOME', 'HOMEPATH', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME'];
function variabili() {
  const out = {};
  for (const n of NOMI_VARIABILI) if (process.env[n]) out[n] = process.env[n];
  out.HOME = out.HOME || os.homedir();
  return out;
}

// Le cartelle dell'utente che possono stare lì dentro e restano sue: quella degli scaricamenti (nelle prove è lì).
function aperte() {
  let d = '';
  try { d = require('./downloads').downloadsDir() || ''; } catch (_) { d = ''; }
  if (!d) return [];
  const out = new Set([path.resolve(d)]);
  try { out.add(fs.realpathSync.native(d)); } catch (_) { /* non c'è ancora */ }
  return [...out];
}

// Quello che il perimetro dei comandi porta in più. Si tiene qualche secondo: il giro dell'indice lo chiede per ogni
// cartella che attraversa, e ogni volta sarebbero due realpath.
const TIENI_MS = 10_000;
let tenuto = null;
function perIlPerimetro() {
  const ora = Date.now();
  if (tenuto && ora - tenuto.il < TIENI_MS && tenuto.cartella === cartella()) return tenuto.valore;
  const valore = { datiFilo: cartelle(), datiFiloAperte: aperte(), variabili: variabili() };
  tenuto = { il: ora, cartella: cartella(), valore };
  return valore;
}

function contestoDi(percorso, reale) {
  const win = process.platform === 'win32';
  // La sonda del disco solo per un percorso di questo computer: anche chiedere dove porta un percorso di rete lo contatta.
  let locale = reale;
  if (locale) { try { locale = !require('./documentRead').percorsoDiRete(percorso); } catch (_) { locale = false; } }
  return {
    home: os.homedir(), win, maiuscole: win || process.platform === 'darwin', ...perIlPerimetro(),
    ...(locale ? { esiste: () => 'ignoto' } : {}),
  };
}

function classificatore() {
  return globalThis.SN_CMD_CLASSIFY || (require('../../shared/cmdClassify.js'), globalThis.SN_CMD_CLASSIFY);
}

// 'dentro', 'antenato' (la contiene) o '' per un percorso assoluto (o con ~, o con una variabile d'ambiente). `reale`:
// anche dove porta sul disco (collegamenti, giunzioni, nomi corti); chi percorre un albero già senza collegamenti ne fa a meno.
function relazione(percorso, { reale = true } = {}) {
  if (typeof percorso !== 'string' || !percorso.trim()) return '';
  try { return classificatore().datiFiloNel(percorso, contestoDi(percorso, reale)); } catch (_) { return ''; }
}

const dentro = (percorso, opzioni) => relazione(percorso, opzioni) === 'dentro';

// Come il comando tocca la cartella dati ('' se no), nel contesto del suo perimetro (cartella di lavoro, shell, sonda del
// disco): i valori di comeToccaDatiFilo.
function comeComandoLaTocca(comando, perimetro) {
  try {
    return classificatore().comeToccaDatiFilo(String(comando || ''), { ...(perimetro || {}), ...perIlPerimetro() });
  } catch (_) {
    // Senza la regola non si sa: il comando non parte.
    return 'percorso';
  }
}
const comandoLaTocca = (comando, perimetro) => comeComandoLaTocca(comando, perimetro) !== '';

// Quando a fermare è la cartella in cui lavora il terminale, e non ciò che il comando scrive, la frase dice quella (#3599).
const FRASI_CARTELLA = {
  dentro: 'il terminale sta lavorando nella cartella dei file interni di Filo, dove stanno le tue chiavi, e da lì non eseguo niente: prima va spostato in un\'altra cartella',
  sotto: 'cerca in tutta la cartella in cui lavora il terminale, che contiene anche i file interni di Filo, dove stanno le tue chiavi: va indicata una cartella più precisa',
};

// L'esito con cui l'azione si ferma: lo stesso blocco fisso della porta delle uscite, con la sua frase.
function fermo(tipo, extra = {}, come = '') {
  let verbo = '';
  try { verbo = globalThis.SN_URL_EXFIL.verboUscita(tipo); } catch (_) { verbo = ''; }
  const perCartella = FRASI_CARTELLA[come];
  const frase = `${verbo || 'non l\'ho fatto'}: ${perCartella || FRASE}`;
  return { executed: false, kept: false, output: { blocked: 'segreto', datiFilo: true, ...(perCartella ? { perCartella: come } : {}), frase, ...extra } };
}

module.exports = {
  FRASE, cartella, cartelle, variabili, perIlPerimetro, relazione, dentro, comandoLaTocca, comeComandoLaTocca, fermo,
  _perLeProve: { cartella: (c) => { cartellaDiProva = c || null; } },
};
