// Quali file del repo escono con regole:pubblica (regole e indici di Firestore, regole di Storage, pagina delle
// approvazioni, più firebase.json e .firebaserc) e se un elenco di percorsi cambiati ne tocca uno. Fonte unica: il server
// la incorpora al deploy (filo-security tools/bake-shared.js) per avviare regole.yml dopo una fusione. Prove: tests/unit/regolePubblicate.test.mjs.

(function (global) {
  'use strict';

  // Pubblicati anche loro: le intestazioni della pagina (CSP) stanno in firebase.json, il progetto in .firebaserc.
  const CONFIGURAZIONE = Object.freeze(['firebase.json', '.firebaserc']);

  const pulito = (p) => String(p == null ? '' : p).trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/\/+$/, '');

  /** I file (o le cartelle) che regole:pubblica pubblica, letti da firebase.json. PURA. */
  function fileDaPubblicare(firebaseJson) {
    const fs = (firebaseJson && firebaseJson.firestore) || {};
    const st = firebaseJson && firebaseJson.storage;
    const storage = (Array.isArray(st) ? st : [st]).map((x) => x && x.rules);
    const ho = firebaseJson && firebaseJson.hosting;
    const pagine = (Array.isArray(ho) ? ho : [ho]).map((x) => x && x.public);
    return [fs.rules, fs.indexes, ...storage, ...pagine].filter((f) => typeof f === 'string' && f.trim()).map((f) => f.trim());
  }

  /** Configurazione più i file di firebase.json: tutto ciò che una pubblicazione porta in produzione. PURA. */
  function vociPubblicate(firebaseJson) {
    return [...CONFIGURAZIONE, ...fileDaPubblicare(firebaseJson)];
  }

  /**
   * Uno dei `percorsi` (relativi alla radice) è una delle `voci` o sta sotto una voce cartella? I nascosti sotto una
   * cartella no: la pagina pubblicata li ignora. PURA.
   */
  function toccaIPubblicati(percorsi, voci) {
    const v = (Array.isArray(voci) ? voci : []).map(pulito).filter(Boolean);
    return (Array.isArray(percorsi) ? percorsi : []).map(pulito).filter(Boolean).some((p) => v.some((x) => {
      if (p === x) return true;
      if (!p.startsWith(`${x}/`)) return false;
      return !p.slice(x.length + 1).split('/').some((s) => s.startsWith('.'));
    }));
  }

  global.SN_REGOLE_PUBBLICATE = { CONFIGURAZIONE, fileDaPubblicare, vociPubblicate, toccaIPubblicati };
})(typeof globalThis !== 'undefined' ? globalThis : self);
