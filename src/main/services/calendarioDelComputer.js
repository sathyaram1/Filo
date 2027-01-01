// Filo non ha un calendario suo: scrive l'evento in un .ics e lo passa al programma dell'utente, la porta che ogni
// calendario sa aprire. Se il sistema non lo apre torna il percorso, così il bottone non finisce nel nulla.
// Lo usano il bottone della chat e le proposte nate da una mail.

'use strict';

const path = require('node:path');
const fs = require('node:fs');

async function aggiungi(evento) {
  const C = globalThis.SN_CALENDAR;
  const ev = C && C.normalize(evento);
  if (!ev) return { ok: false, error: 'evento incompleto' };
  const { app, shell } = require('electron');
  let file = '';
  try {
    const dir = path.join(app.getPath('temp'), 'filo-eventi');
    await fs.promises.mkdir(dir, { recursive: true });
    // Un evento consegnato al calendario di ieri non serve più: senza questa ripulita la cartella cresce a ogni uso.
    const limite = Date.now() - 24 * 60 * 60 * 1000;
    for (const nome of await fs.promises.readdir(dir)) {
      if (!nome.endsWith('.ics')) continue;
      const vecchio = path.join(dir, nome);
      try {
        const st = await fs.promises.stat(vecchio);
        if (st.mtimeMs < limite) await fs.promises.unlink(vecchio);
      } catch (_) {}
    }
    file = path.join(dir, `${Date.now().toString(36)}-${C.fileName(ev)}`);
    await fs.promises.writeFile(file, C.buildIcs(ev, { uid: `${C.uidPer(ev)}@filo` }), 'utf8');
  } catch (e) {
    return { ok: false, error: e?.message || 'file non scritto' };
  }
  let apertura = '';
  try { apertura = await shell.openPath(file); } catch (e) { apertura = e?.message || 'apertura non riuscita'; }
  return { ok: true, file, aperto: !apertura, error: apertura || '', quando: ev.quando, titolo: ev.titolo };
}

module.exports = { aggiungi };
