// Una modifica alla foto chiesta in una chat di Filo (#3489): la passa alla scheda che ha la foto, che ci lavora con gli
// strumenti dell'utente (src/shared/fotoAgente.js). Qui non si sa cosa c'è nella foto: risponde la pagina.

const crypto = require('node:crypto');

const ATTESA_MS = 5000;
const attese = new Map();

function domanda(barra, tab, richiesta) {
  return new Promise((ok) => {
    const gettone = crypto.randomBytes(8).toString('hex');
    const fine = (esito) => { clearTimeout(t); attese.delete(gettone); ok(esito); };
    const t = setTimeout(() => fine('niente'), ATTESA_MS);
    attese.set(gettone, { fine, wc: tab.view.webContents });
    barra.destro.chiedi(tab, { richiesta, gettone });
  });
}

// La pagina di Filo dice se la foto c'è: `si`, `quale` (più d'una e nessuna scelta), `niente`.
function risposta(gettone, esito, wc) {
  const a = attese.get(String(gettone || ''));
  if (!a || a.wc !== wc) return false;
  a.fine(esito === 'si' || esito === 'quale' ? esito : 'niente');
  return true;
}

// Prima la scheda da cui si chiede, poi quella davanti, poi una foto già aperta in un'altra scheda.
async function chiedi({ tabs, daChi, davanti, richiesta }) {
  const di = (t) => { try { return /^filo:\/\//.test(t.view.webContents.getURL()); } catch (_) { return false; } };
  const lettori = (tabs.tabs || []).filter((t) => t.pannelloApp && t.pannelloApp.app === 'foto');
  let esito = 'niente';
  for (const t of new Set([daChi, davanti, ...lettori].filter((x) => x && x.view && di(x)))) {
    const r = await domanda(tabs.barra, t, richiesta);
    if (r === 'si') {
      if (t.id !== tabs.activeId) tabs.activate(t.id);
      return r;
    }
    if (r === 'quale') esito = r;
  }
  return esito;
}

module.exports = { chiedi, risposta };
