// Wrapper su chrome.storage.local con merge di default per le impostazioni.

(function (global) {
  'use strict';

  const { STORAGE_KEYS, DEFAULT_SETTINGS } = global.SN_CONST;

  // Chiavi da SOSTITUIRE invece di fondere: il loro contratto è «questa è la lista completa,
  // chi manca è stato rimosso»: togliere un nickname dalla UI deve cancellarlo davvero.
  // `categorieElenchi` (#984): il riconoscimento di una categoria tolto per riprovarlo deve sparire davvero.
<<<<<<< b9d4839d74:src/shared/storage.js
  // `bluetoothNomi` (#2395), `wifiNomi` (#2400): un nome dato e poi tolto torna quello scelto da Filo.
  const REPLACE_KEYS = new Set(['modelRegistry', 'themeTokens', 'categorieElenchi', 'bluetoothNomi', 'wifiNomi']);
=======
  // `bluetoothNomi` (#2395): un nome dato a un dispositivo e poi tolto torna quello scelto da Filo; così la scelta di
  // un dispositivo all'accensione (`bluetoothAccesiPer`, #2398) tolta torna quella per tutti.
  const REPLACE_KEYS = new Set(['modelRegistry', 'themeTokens', 'categorieElenchi', 'bluetoothNomi', 'bluetoothAccesiPer']);
>>>>>>> origin/main:src/shared/storage.js

  function deepMerge(target, source, path = '') {
    if (typeof target !== 'object' || target === null) return source;
    if (typeof source !== 'object' || source === null) return target;
    const out = Array.isArray(target) ? [...target] : { ...target };
    for (const k of Object.keys(source)) {
      const sv = source[k];
      const tv = out[k];
      if (REPLACE_KEYS.has(k)) {
        out[k] = sv;
      } else if (sv && typeof sv === 'object' && !Array.isArray(sv) && typeof tv === 'object' && tv !== null) {
        out[k] = deepMerge(tv, sv, path ? `${path}.${k}` : k);
      } else {
        out[k] = sv;
      }
    }
    return out;
  }

  // Il valore salvato come lo legge chi lo usa (default fusi, registro seminato): chi confronta due
  // scritture (src/main/services/registroCambi.js) deve vedere lo stesso oggetto di getSettings.
  function normalizza(salvato) {
    const stored = { ...(salvato && typeof salvato === 'object' ? salvato : {}) };
    // Seed di prima esecuzione: se non c'è proprio una chiave modelRegistry
    // nello storage (utente pre-refactor), partiamo dai default. Un oggetto
    // vuoto salvato esplicitamente dall'utente viene rispettato (registry vuoto).
    if (!stored.modelRegistry) {
      // Il registro di build è vuoto (nessun modello scritto nel codice); nei
      // test c'è un registro di prova.
      const seed = (global.SN_TEST_MODELS && global.SN_TEST_MODELS.registry) || global.SN_CONST.DEFAULT_MODEL_REGISTRY;
      stored.modelRegistry = { ...seed };
    }
    // Stesso seme per le catene delle funzioni: vuote nell'app (una funzione senza
    // modello si ferma e lo dice), dal registro di prova nei test.
    if (!stored.models && global.SN_TEST_MODELS && global.SN_TEST_MODELS.models) {
      stored.models = { ...global.SN_TEST_MODELS.models };
    }
    return regole(deepMerge(DEFAULT_SETTINGS, stored));
  }

  function regole(settings) { return attesaAnteprima(siti(settings)); }

  // L'attesa della prima carta d'anteprima (#430.1) arriva a chi la usa già nei limiti, da qualunque strada sia
  // stata scritta (un backup a mano, un file vecchio): la barra non tiene una regola sua.
  function attesaAnteprima(settings) {
    const tp = settings && settings.tabPreview;
    if (!tp || typeof tp !== 'object' || typeof global.SN_CONST.ritardoAnteprimaSchede !== 'function') return settings;
    const ms = global.SN_CONST.ritardoAnteprimaSchede(tp);
    return tp.ritardoMs === ms ? settings : { ...settings, tabPreview: { ...tp, ritardoMs: ms } };
  }

  // I siti dove Filo è spento si confrontano per nome: un indirizzo incollato prima di #843 («https://sito.it/x»)
  // non escludeva niente. Ogni lettura e ogni scrittura li vede ridotti, chiunque li abbia scritti.
  function siti(settings) {
    const N = global.SN_NOMI_SITO;
    if (!N || !settings || !Array.isArray(settings.blocklist)) return settings;
    const ridotti = N.ripulisciElenco(settings.blocklist);
    const uguale = ridotti.length === settings.blocklist.length && ridotti.every((x, i) => x === settings.blocklist[i]);
    return uguale ? settings : { ...settings, blocklist: ridotti };
  }

  async function getSettings() {
    const res = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    return normalizza(res[STORAGE_KEYS.SETTINGS]);
  }

  async function setSettings(settings) {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
  }

  async function updateSettings(partial) {
    const current = await getSettings();
    const merged = regole(deepMerge(current, partial));
    await setSettings(merged);
    return merged;
  }

  async function getRaw(key, fallback) {
    const res = await chrome.storage.local.get(key);
    return res[key] === undefined ? fallback : res[key];
  }
  async function setRaw(key, value) {
    await chrome.storage.local.set({ [key]: value });
  }

  global.SN_STORAGE = {
    getSettings,
    setSettings,
    updateSettings,
    getRaw,
    setRaw,
    deepMerge,
    normalizza,
    REPLACE_KEYS,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
