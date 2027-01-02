// Da dove viene un file scaricato, e se può andare al modello dei nomi senza una richiesta per lui (#1274.1, #1589.9).
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Conta la pagina della scheda, quella che l'ha aperta e il primo indirizzo, non solo quello del file.
const pagineDelFile = (rec) => [rec._pagina, rec._apertaDa, rec._primo, rec.url];

// I siti restano con la voce: le pagine se ne vanno al riavvio, e il nome del file seguirebbe il solo indirizzo da cui è
// sceso. `racconta`: il nome da dire alla home, se l'utente non era davanti.
function ricorda(rec, racconta, salva) {
  const H = require('./homeRiservata');
  H.provenienza(pagineDelFile(rec)).then((da) => { rec.da = da; salva(); return da; }, () => null)
    .then((da) => { if (racconta) H.raccontaIlFile(racconta, da); });
}

// Un file coi nomi che ha avuto e da dove viene, per ciò che Filo manda da solo.
const perLaHome = (r) => ({
  nomi: [r.filename, r.nomeOriginale, r.savePath && path.basename(r.savePath)], percorso: r.savePath || '', da: r.da, pagine: pagineDelFile(r),
});

// Un'immagine anche dalla sua impronta, che uno screenshot si porta dietro (immaginiDelicate.js). Nel dubbio resta fuori.
async function restaFuoriDalModello(rec, percorso, tipo) {
  const D = globalThis.SN_DELICATE;
  if (!D) return true;
  try {
    if (await D.versoIlModello(pagineDelFile(rec))) return true;
    if (tipo !== 'immagine') return false;
    return await require('./immaginiDelicate').perFilo().restaFuori(await fs.promises.readFile(percorso), await D.filtroSicuro());
  } catch (_) { return true; }
}

module.exports = { ricorda, perLaHome, restaFuoriDalModello };
