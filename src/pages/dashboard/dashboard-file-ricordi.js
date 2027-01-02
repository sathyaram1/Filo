// Cosa ricorda l'app File (#4486) da una volta all'altra: l'ultima cartella e, per ognuna, ordine, vista e punto. Sta nella
// memoria della pagina: in incognito quella memoria è a parte e finisce con la finestra.
(function (global) {
  'use strict';

  const CHIAVE = 'filo-file';
  // Una cartella pesa un centinaio di caratteri: con 400 si resta lontani dal tetto della pagina, e cade la più vecchia.
  const CARTELLE = 400;
  let dati = null;

  function leggi() {
    if (dati) return dati;
    try { dati = JSON.parse(localStorage.getItem(CHIAVE) || '{}') || {}; } catch (_) { dati = {}; }
    if (!Array.isArray(dati.cartelle)) dati.cartelle = [];
    return dati;
  }
  function salva() { try { localStorage.setItem(CHIAVE, JSON.stringify(dati)); } catch (_) {} }

  global.SN_DASH_FILE_RICORDI = {
    // Due home aperte scrivono la stessa memoria: si rilegge prima di scrivere.
    init() { global.addEventListener('storage', (e) => { if (e.key === CHIAVE) dati = null; }); },
    di: (p) => (leggi().cartelle.find((x) => x[0] === p) || [])[1] || null,
    scrivi(p, cosa) {
      if (!p) return;
      const d = leggi();
      const i = d.cartelle.findIndex((x) => x[0] === p);
      const prima = i >= 0 ? d.cartelle.splice(i, 1)[0][1] : {};
      d.cartelle.push([p, { ...prima, ...cosa }]);
      if (d.cartelle.length > CARTELLE) d.cartelle.splice(0, d.cartelle.length - CARTELLE);
      salva();
    },
    ultima(p) { const d = leggi(); if (p !== undefined) { if (d.ultima !== p) { d.ultima = p; salva(); } } return d.ultima || ''; },
    lato(l) { const d = leggi(); if (l) { d.lato = l; salva(); } return d.lato || 150; },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
