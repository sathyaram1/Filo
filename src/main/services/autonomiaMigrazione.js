// Una volta sola, con la tabella unica (#4501): dalle impostazioni restano solo i livelli di adesso, e a chi era su
// Automatico la home dice cosa fa in più. Un backup di prima lo converte SN_AUTONOMIA.piuStretto.
// Prove: tests/unit/autonomiaMigrazione.test.mjs.
'use strict';

const SEGNO = 'sn_autonomia_livelli_migrated';
const TESTO = 'Automatico ora manda e pubblica da solo quello che gli chiedi.';

async function migra({ storage = require('../shim/storage'), registro = require('./registroCambi'), avvisa = null } = {}) {
  const A = globalThis.SN_AUTONOMIA;
  const K = globalThis.SN_CONST.STORAGE_KEYS.SETTINGS;
  const dati = await storage.get([K, SEGNO]);
  if (dati[SEGNO]) return false;
  const s = dati[K] && typeof dati[K] === 'object' ? dati[K] : null;
  const prima = s && s.autonomia && typeof s.autonomia === 'object' ? s.autonomia : null;
  const livello = prima ? A.livelloAttivo(prima.livello) : '';
  await registro.con({ via: 'migrazione' }, () => storage.set({
    [SEGNO]: true, ...(prima ? { [K]: { ...s, autonomia: { livello } } } : {}),
  }));
  if (livello === 'automatico') await (avvisa || avviso)();
  return Boolean(prima);
}

function avviso() {
  return globalThis.SN_FILO_MEMORY.addNotification({
    kind: 'info', text: TESTO,
    action: { tipo: 'automatico-cambiato', titolo: 'Autonomia di Filo', apri: require('./consiglioAutonomia').URL_SELETTORE, etichetta: 'Scegli il livello' },
  });
}

module.exports = { SEGNO, TESTO, migra };
