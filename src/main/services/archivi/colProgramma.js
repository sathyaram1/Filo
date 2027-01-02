// Un file che Filo mostra, dato a un altro programma (#3496). Quello uscito da un archivio è una copia che Filo butta, con
// le modifiche fatte lì: al programma ne va una accanto all'originale.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const R = require('./registro');

const senzaProgramma = 'Il computer non ha un programma per aprire questo file.';
const nonScrive = 'Il computer non lascia scrivere accanto a questo file, e per aprirlo serve una copia.';

/**
 * → { ok, copia?, detto? } | { ok: false, motivo, frase }. `copia`: { nome } di quella uscita, `detto` la frase che lo
 * dice. `nome`: come deve chiamarsi, se non come adesso. `accanto`: la cartella dove metterla, se chi chiama la sa.
 * Nel filo lo segna chi chiama, che sa la strada e l'incognito: `require('./accaduti').fileAperto(…)`.
 */
async function apri(percorso, frase = senzaProgramma, { nome = '', accanto = '' } = {}) {
  let m = null;
  if (nome || R.eCopia(percorso)) {
    const o = R.origineDi(percorso);
    // Dopo un riavvio non si sa più da dove viene: va nei Documenti, dove si ritrova.
    const dir = accanto || (o ? path.dirname(o.file) : require('electron').app.getPath('documents'));
    try { m = await require('./estrazione').copiaAccanto(percorso, nome || path.basename(percorso), dir); } catch (_) { return { ok: false, motivo: 'permessi', frase: nonScrive }; }
  }
  let errore;
  try { errore = await require('../doppioClic').apriFuori(m ? m.a : percorso); } catch (e) { errore = String((e && e.message) || e); }
  if (!errore) return { ok: true, ...(m ? { copia: { nome: m.nome }, detto: `Ne ho messo una copia nella cartella «${path.basename(path.dirname(m.a))}»: «${m.nome}».` } : {}) };
  if (m) await fs.promises.rm(m.a, { force: true }).catch(() => {});
  return { ok: false, motivo: 'senza_programma', frase };
}

/** Dov'è per l'utente un file che Filo mostra: di una copia, l'archivio da cui è uscita. */
const doveSta = (percorso) => (R.eCopia(percorso) && (R.origineDi(percorso) || {}).file) || percorso;

module.exports = { apri, doveSta };
