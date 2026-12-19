// Le chiamate che partono da sole (l'anticipo alla selezione, le sezioni che il tasto destro apre) dopo un rifiuto che
// non passa da solo restano ferme, per funzione, fino al riavvio o alla prima risposta riuscita (#3444): rifarle a ogni
// selezione pagherebbe e conterebbe lo stesso errore cento volte. Prove: tests/unit/anticipiSospesi.test.mjs.
'use strict';

const CODICE = 'ANTICIPO_SOSPESO';
// Passeggeri: tempo scaduto e troppe richieste. Legati al contenuto: un'altra selezione può andare.
const PASSEGGERI = new Set([408, 429]);
const LEGATI_AL_CONTENUTO = new Set(['INGRESSO_NON_LETTO', 'RISPOSTA_TAGLIATA', 'CONTESTO_PIENO', 'CHIEDI_PRIMA']);
const SENZA_STATUS = new Set(['CREDITO_FORNITORE', 'PARAMETRO_RIFIUTATO']);

function durevole(err) {
  if (!err || err.name === 'AbortError' || err.code === 'ABORT_ERR' || LEGATI_AL_CONTENUTO.has(err.code)) return false;
  const st = Number(err.status) || 0;
  if (st >= 400 && st < 500) return !PASSEGGERI.has(st);
  return SENZA_STATUS.has(err.code);
}

function crea() {
  const sospese = new Set();
  return {
    sospesa: (action) => sospese.has(String(action || '')),
    // Torna vero se da qui la funzione resta ferma.
    fallita(action, err) {
      if (!action || !durevole(err)) return false;
      sospese.add(String(action));
      return true;
    },
    riuscita() { sospese.clear(); },
    risposta: () => ({ ok: false, code: CODICE }),
  };
}

const condivisa = crea();
// Il cuore delle chiamate la sveglia a ogni risposta riuscita, senza dipendere da questo file.
globalThis.SN_ANTICIPI_SOSPESI = condivisa;

module.exports = { crea, durevole, condivisa, CODICE };
