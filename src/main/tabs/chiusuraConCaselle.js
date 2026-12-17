// Chiude la WebContents di una scheda. Chiudere non dà alla pagina nessun evento: una pagina con qualcosa ancora da
// spedire (le caselle di Filo, SN_CASELLE; quello che l'utente ha appena scritto, #810.29) viene avvisata e si chiude
// quando ha spedito, con un tetto (#666). Regole: patterns/un-testo-scritto-in-una-casella-si-salva-da-solo-o-lo-perdi.md.

// La vista è già tolta dalla finestra: una pagina che non risponde resta viva al più questo, senza che nessuno aspetti.
const TETTO_MS = 2000;

// wc → Map(motivo → come chiederlo alla pagina): ogni motivo resta finché chi l'ha messo non dice «niente più».
const inSospeso = new WeakMap();
// wc → funzioni da chiamare quando la pagina ha spedito (o al tetto), nell'ordine in cui sono arrivate.
const attese = new WeakMap();

function distrutta(wc) {
  try { return typeof wc.isDestroyed === 'function' && wc.isDestroyed(); } catch (_) { return true; }
}

// Le caselle sentono l'uscita come «esci di vista».
const avvisaCaselle = (wc) => { wc.send('filo:broadcast', { type: 'tab_in_vista', inVista: false }); };

// `chiedi(wc)` dice alla pagina di spedire subito quello che il motivo aspetta.
function segna(wc, si, motivo = 'caselle', chiedi = avvisaCaselle) {
  if (!wc) return;
  let m = inSospeso.get(wc);
  if (si) {
    if (!m) inSospeso.set(wc, m = new Map());
    m.set(motivo, chiedi);
    return;
  }
  if (m) { m.delete(motivo); if (m.size) return; }
  inSospeso.delete(wc);
  const a = attese.get(wc);
  if (a) a.fine();
}

// Avvisa la pagina che esce; `dopo` gira quando ogni motivo dice «niente più», o al tetto. Una seconda richiesta per la
// stessa pagina si accoda alla prima: un secondo avviso farebbe ripartire le spedizioni.
function attendi(wc, dopo) {
  const gia = attese.get(wc);
  if (gia) { gia.dopo.push(dopo); return; }
  let timer = null;
  const a = {
    dopo: [dopo],
    fine() {
      clearTimeout(timer);
      attese.delete(wc);
      inSospeso.delete(wc);
      for (const fn of a.dopo) { try { fn(); } catch (_) {} }
    },
  };
  attese.set(wc, a);
  timer = setTimeout(a.fine, TETTO_MS);
  try { wc.setAudioMuted(true); } catch (_) {}
  // Chi non si può più chiedere (la pagina o il riquadro andati via) non spedirà: non si aspetta.
  const chiesti = new Set();
  for (const [motivo, chiedi] of [...(inSospeso.get(wc) || new Map())]) {
    if (chiesti.has(chiedi)) continue;
    chiesti.add(chiedi);
    try { chiedi(wc); } catch (_) { segna(wc, false, motivo); }
  }
}

function chiudi(wc) {
  if (!wc || distrutta(wc)) return;
  const chiudiOra = () => { try { if (!distrutta(wc)) wc.close(); } catch (_) {} };
  if (!inSospeso.has(wc) && !attese.has(wc)) { chiudiOra(); return; }
  attendi(wc, chiudiOra);
}

// Chiudere la finestra e uscire da Filo distruggono le schede senza passare da `chiudi`: chi le distrugge aspetta qui
// le pagine in sospeso, con lo stesso tetto. Null = nessuna da aspettare, si chiude subito.
function congedaSchede(tabManager) {
  let wcs = [];
  try { wcs = ((tabManager && tabManager.tabs) || []).map((t) => t && t.view && t.view.webContents); } catch (_) { return null; }
  const daAspettare = wcs.filter((wc) => wc && !distrutta(wc) && (inSospeso.has(wc) || attese.has(wc)));
  if (!daAspettare.length) return null;
  return Promise.all(daAspettare.map((wc) => new Promise((risolvi) => attendi(wc, risolvi))));
}

module.exports = { segna, chiudi, congedaSchede, TETTO_MS };
