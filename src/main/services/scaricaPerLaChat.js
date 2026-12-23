// Lo scaricamento che chiede la chat (#426): parte come un clic sul link (wc.downloadURL) e lo segue downloads.js, con la
// stessa voce, gli stessi avvisi e la stessa domanda sui programmi. Qui si aspetta soltanto di sapere se è partito, e
// con che nome: niente di suo sul disco.

const chiesti = new Map();
const ATTESA_CHAT_MS = 20000;
function chiaveChiesta(url) {
  try { return new URL(String(url || '')).href; } catch (_) { return String(url || ''); }
}
// Un pulsante che crea il file nella pagina (#1829) non ha un indirizzo da aspettare: si aspetta il primo file che parte
// da quella scheda. `premi` lo preme e dice se l'ha trovato; `dopo`, se il file non parte, cosa c'è ora da premere
// (un'esportazione apre spesso un riquadro col suo «Scarica»).
const chiaveScheda = (wc) => `scheda:${wc.id}`;
const ATTESA_PULSANTE_MS = 8000;
function scaricaPerLaChat(wc, url, { premi = null, dopo = null } = {}) {
  const k = premi ? chiaveScheda(wc) : chiaveChiesta(url);
  const attesa = premi ? ATTESA_PULSANTE_MS : ATTESA_CHAT_MS;
  let premuto = null;
  return new Promise((ok) => {
    const prima = chiesti.get(k);
    if (prima) prima.risolvi({ avviato: false, causa: 'ripetuto' });
    const timer = setTimeout(async () => {
      let ora = {};
      try { ora = (premuto && dopo) ? (await dopo()) || {} : {}; } catch (_) {}
      voce.risolvi({ avviato: false, causa: 'nessuna_risposta', secondi: Math.round(attesa / 1000), ...(premuto ? { premuto: premuto.testo || true, simili: ora.simili || [], colSi: ora.colSi || [] } : {}) });
    }, attesa);
    const voce = {
      preso: () => { clearTimeout(timer); if (chiesti.get(k) === voce) chiesti.delete(k); },
      risolvi: (r) => {
        voce.preso();
        ok(r);
      },
    };
    chiesti.set(k, voce);
    if (!premi) {
      try { wc.downloadURL(k); } catch (_) { voce.risolvi({ avviato: false, causa: 'non_partito' }); }
      return;
    }
    Promise.resolve().then(premi).then((r) => {
      if (r && r.premuto) premuto = r;
      else voce.risolvi(nonPremuto(r));
    })
      .catch(() => voce.risolvi(nonPremuto(null)));
  });
}

/** Perché la ricerca del pulsante (Motore.esporta) non ha premuto niente, come esito dell'azione. */
function nonPremuto(r) {
  if (!r || !r.ok) return { avviato: false, causa: 'pagina_muta' };
  return { avviato: false, causa: 'pulsante', simili: r.simili || [], colSi: r.colSi || [] };
}

/** Chi in chat aspetta il file che sta nascendo, o null. `perIndirizzo`: l'aveva chiesto per indirizzo, non da un pulsante. */
function chiestoPer(primo, webContents) {
  const perIndirizzo = chiesti.get(chiaveChiesta(primo));
  if (perIndirizzo) return { voce: perIndirizzo, perIndirizzo: true };
  const daScheda = webContents && !webContents.isDestroyed?.() ? chiesti.get(chiaveScheda(webContents)) : null;
  return daScheda ? { voce: daScheda, perIndirizzo: false } : null;
}

// Una voce nasce anche per un file che il sito rifiuta (non trovato, link scaduto) e si interrompe subito: alla chat si
// risponde quando il file scende davvero (#1829, giro 3). Un server lento che non ha ancora detto di no conta per partito.
const ATTESA_BYTE_MS = 4000;
function rispondiAllaChat(voce, item, dati) {
  voce.preso();
  let caduto = false;
  const partito = () => rispondi({ avviato: true, ...dati });
  const rifiutato = () => rispondi({ avviato: false, causa: 'rifiutato' });
  const timer = setTimeout(() => (caduto ? rifiutato() : partito()), ATTESA_BYTE_MS);
  const agg = (_e, state) => { caduto = state === 'interrupted'; if (!caduto && item.getReceivedBytes() > 0) partito(); };
  const fine = (_e, state) => (state === 'completed' ? partito() : state === 'cancelled' ? rispondi({ avviato: false, causa: 'annullato' }) : rifiutato());
  function rispondi(r) {
    clearTimeout(timer);
    try { item.removeListener('updated', agg); item.removeListener('done', fine); } catch (_) {}
    voce.risolvi(r);
  }
  item.on('updated', agg);
  item.once('done', fine);
}

module.exports = { scaricaPerLaChat, chiestoPer, rispondiAllaChat };
