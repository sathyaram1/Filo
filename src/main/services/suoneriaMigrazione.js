// La suoneria di serie nuova (#1267) anche a chi usava già Filo (#1877.2): ogni salvataggio scrive tutte le impostazioni,
// quindi la vecchia «Standard» sta nel file anche se nessuno l'ha scelta. È una scelta solo se il registro dei cambi dice
// che l'ultima volta qualcuno l'ha messa. Una volta sola, e per i backup di prima. Prove: tests/unit/suoneriaMigrazione.test.mjs.
'use strict';

const SEGNO = 'sn_suoneria_di_serie_migrated';
const PERCORSO = 'timerRingtone';
const VECCHIA = 'default';

function costanti() {
  if (!globalThis.SN_CONST) require('../../shared/constants.js');
  return globalThis.SN_CONST;
}
function ultimoValore(registro) {
  if (!globalThis.SN_CAMBI) require('../../shared/cambi.js');
  return globalThis.SN_CAMBI.ultimoValore(registro, PERCORSO);
}

// `dati`: lo storage intero, o un backup. Le impostazioni con la suoneria di serie di adesso, o null se non c'è niente
// da cambiare. PURA.
function convertite(dati) {
  const d = dati && typeof dati === 'object' ? dati : {};
  const C = costanti();
  const s = d[C.STORAGE_KEYS.SETTINGS];
  if (d[SEGNO] || !s || typeof s !== 'object' || s[PERCORSO] !== VECCHIA) return null;
  if (C.DEFAULT_SETTINGS[PERCORSO] === VECCHIA || ultimoValore(d[C.STORAGE_KEYS.FILO_CAMBI]) === VECCHIA) return null;
  const nuove = { ...s };
  delete nuove[PERCORSO];
  return nuove;
}

// All'avvio, prima di ogni finestra: poi il segno dice che ogni «Standard» salvata è una scelta.
async function migra({ storage = require('../shim/storage'), registro = require('./registroCambi') } = {}) {
  const K = costanti().STORAGE_KEYS;
  const dati = await storage.get([K.SETTINGS, K.FILO_CAMBI, SEGNO]);
  if (dati[SEGNO]) return false;
  if (!Array.isArray(dati[K.FILO_CAMBI]) && typeof registro.lista === 'function') {
    try { dati[K.FILO_CAMBI] = await registro.lista(); } catch (_) {}
  }
  const nuove = convertite(dati);
  const scrittura = { [SEGNO]: true };
  if (nuove) scrittura[K.SETTINGS] = { ...nuove, [PERCORSO]: costanti().DEFAULT_SETTINGS[PERCORSO] };
  await registro.con({ via: 'migrazione' }, () => storage.set(scrittura));
  return Boolean(nuove);
}

// Un backup di prima importato dopo: la sua «Standard» non era di nessuno, resta la suoneria di qui.
function perImportazione(dati) {
  const nuove = convertite(dati);
  return nuove ? { ...dati, [costanti().STORAGE_KEYS.SETTINGS]: nuove } : dati;
}

module.exports = { SEGNO, convertite, migra, perImportazione };
