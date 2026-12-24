// Quello che i giudizi chiesti a un modello hanno in comune (link preparati #1985, schede aperte #3254, categorie #985):
// quando un guasto rende inutile riprovare, e la memoria su disco che carica una volta, salva a gruppi e si sfoltisce.
// Cosa si giudica e con quali parole lo sa ogni servizio. Prove: tests/unit/giudiziRicordati.test.mjs.

// Nessun modello, nessun fornitore ammesso, nessuna chiave: la chiamata dopo fallirebbe uguale.
const GUASTI_DI_CONFIGURAZIONE = new Set(['NO_MODEL_FOR_ACTION', 'NO_OPEN_WEIGHTS_MODEL', 'NO_ALLOWED_HOST', 'NO_API_KEY']);
const PAUSA_GUASTO_MS = 10 * 60 * 1000;

// Anche la chiave rifiutata, i crediti finiti e il modello che non c'è più.
const inutileRiprovare = (e) => GUASTI_DI_CONFIGURAZIONE.has(String((e && e.code) || ''))
  || [401, 402, 403, 404].includes(Number(e && e.status));

// `voci` è una Map in ordine d'inserimento, null finché non è caricata: oltre `massimo` escono le più vecchie.
function memoria({ chiave, campo, massimo, attesaMs = 1000, valida = () => true }) {
  let voci = null;
  let caricamento = null;
  let timer = null;
  const scrivi = () => globalThis.SN_STORAGE.setRaw(chiave, { [campo]: Object.fromEntries(voci) });

  function carica() {
    if (voci) return Promise.resolve(voci);
    if (!caricamento) {
      caricamento = (async () => {
        let r = null;
        try { r = await globalThis.SN_STORAGE.getRaw(chiave, null); } catch (_) {}
        const c = r && typeof r === 'object' && r[campo] && typeof r[campo] === 'object' ? r[campo] : {};
        voci = new Map(Object.entries(c).filter(([, v]) => valida(v)));
        return voci;
      })();
    }
    return caricamento;
  }

  function salva() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      while (voci.size > massimo) voci.delete(voci.keys().next().value);
      Promise.resolve().then(scrivi).catch(() => {});
    }, attesaMs);
    if (timer.unref) timer.unref();
  }

  return {
    carica,
    salva,
    get voci() { return voci; },
    metti(k, v) { voci.delete(k); voci.set(k, v); },
    // Senza `quale` le toglie tutte.
    async togli(quale = null) {
      await carica();
      if (quale) { for (const k of [...voci.keys()]) if (quale(k)) voci.delete(k); } else voci.clear();
      try { await scrivi(); } catch (_) {}
    },
    azzera() { voci = null; caricamento = null; clearTimeout(timer); timer = null; },
  };
}

module.exports = { GUASTI_DI_CONFIGURAZIONE, PAUSA_GUASTO_MS, inutileRiprovare, memoria };
