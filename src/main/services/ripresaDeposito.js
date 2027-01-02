// Ciò che serve per riprendere uno scaricamento dopo un riavvio (#4307), in un file suo: pezzo, punto sicuro, versione,
// sessione. Lo scrive solo il main e non entra nei backup: in quelli un percorso altrui farebbe cancellare o attaccare file.

'use strict';

const fs = require('node:fs');
const path = require('node:path');

module.exports = function creaDeposito(cartella) {
  const file = () => path.join(cartella(), 'riprese.json');
  let inCorso = null;
  let prossimo = null;
  let ultimo = null;
  let chiuso = false;

  function leggi() {
    try {
      const d = JSON.parse(fs.readFileSync(file(), 'utf8'));
      return { voci: Array.isArray(d.voci) ? d.voci : [], daButtare: Array.isArray(d.daButtare) ? d.daButtare : [] };
    } catch (_) { return { voci: [], daButtare: [] }; }
  }

  // Scrittura e sincronia prima della rinomina: la corrente che manca lascia il file di prima, mai mezzo.
  async function suDisco(testo) {
    const tmp = `${file()}.tmp`;
    await fs.promises.mkdir(cartella(), { recursive: true });
    const fh = await fs.promises.open(tmp, 'w');
    try { await fh.writeFile(testo); await fh.sync(); } finally { await fh.close(); }
    if (!chiuso) await fs.promises.rename(tmp, file());
  }
  // Una riga può aspettare per giorni: se non è cambiato niente il disco non lavora.
  function scrivi(dati) {
    if (chiuso) return;
    const nuovo = JSON.stringify(dati);
    if (nuovo === (prossimo ?? ultimo)) return;
    prossimo = nuovo;
    if (inCorso) return;
    inCorso = (async () => {
      while (prossimo && !chiuso) {
        const testo = prossimo;
        prossimo = null;
        ultimo = testo;
        try { await suDisco(testo); } catch (e) { ultimo = null; console.warn('[Filo download] dati di ripresa non scritti:', e?.message || e); }
      }
      inCorso = null;
    })();
  }

  // All'uscita: l'ultima parola, e dopo nessuno scrive più.
  function chiudi(dati) {
    chiuso = true;
    try {
      fs.mkdirSync(cartella(), { recursive: true });
      fs.writeFileSync(`${file()}.fine`, JSON.stringify(dati));
      fs.renameSync(`${file()}.fine`, file());
    } catch (e) { console.warn('[Filo download] dati di ripresa non scritti:', e?.message || e); }
  }

  return { leggi, scrivi, chiudi, chiuso: () => chiuso };
};
