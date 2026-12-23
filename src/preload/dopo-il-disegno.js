// I content script delle pagine filo:// a pezzi, dopo il primo disegno: tutti insieme lo tenevano fermo 150-200 ms su
// ogni pagina. Chi ne tocca uno prima (un gesto, una scorciatoia) li trova: il primo accesso carica subito quello che manca.
// Prova: tests/unit/dopoIlDisegno.test.mjs

// I nomi che nascono solo coi content script e che le pagine usano.
const NATI_COI_CONTENT = Object.freeze(['SN_POPUP', 'SN_MENU', 'SN_MENU_ICONS', 'SN_ACTIONS', 'SN_SIDEBAR', 'SN_SPELLCHECK',
  'SN_FEEDBACK_UI', 'SN_REDTEAM_ATTACK_UI', 'SN_VOCI_PAGINA']);
// Un pezzo sta dentro un frame; fra uno e l'altro passano clic, tasti e le risposte che riempiono la pagina.
const PEZZO_MS = 6;
// Una pagina nascosta può non disegnare mai.
const SENZA_DISEGNO_MS = 250;

// `prepara`: fa arrivare il codice dei pezzi (preloadPacchetto.js) senza fermare la pagina.
module.exports = function dopoIlDisegno(finestra, { ora = () => performance.now(), prepara = null } = {}) {
  const coda = [];
  const chiusi = new Set();
  let inCorso = false;

  const esegui = (fino) => {
    if (inCorso) return;
    inCorso = true;
    try { while (coda.length && ora() < fino) coda.shift()(); } finally { inCorso = false; }
    if (!coda.length) for (const togli of chiusi) togli();
  };
  const finisci = () => esegui(Infinity);

  const prometti = (nome) => {
    if (nome in finestra) return;
    const togli = () => { chiusi.delete(togli); delete finestra[nome]; };
    chiusi.add(togli);
    Object.defineProperty(finestra, nome, {
      configurable: true,
      enumerable: false,
      get() {
        // Letto da uno dei content script mentre si caricano: vale l'ordine dell'elenco, come sempre.
        if (inCorso) return undefined;
        finisci();
        return finestra[nome];
      },
      set(v) {
        chiusi.delete(togli);
        Object.defineProperty(finestra, nome, { value: v, configurable: true, enumerable: true, writable: true });
      },
    });
  };
  for (const nome of NATI_COI_CONTENT) prometti(nome);

  const cede = () => new Promise((r) => {
    if (finestra.scheduler && typeof finestra.scheduler.postTask === 'function') finestra.scheduler.postTask(r, { priority: 'background' });
    else setTimeout(r, 0);
  });
  const aPezzi = async () => {
    if (prepara) { try { await prepara(); } catch (_) {} }
    while (coda.length) { await cede(); esegui(ora() + PEZZO_MS); }
  };

  return {
    // `nome`: il globale che il passo registra, promesso da subito.
    passo: (fn, nome) => { coda.push(fn); if (nome) prometti(nome); },
    finisci,
    parti() {
      let partito = false;
      const via = () => { if (partito) return; partito = true; aPezzi(); };
      finestra.requestAnimationFrame(() => setTimeout(via, 0));
      setTimeout(via, SENZA_DISEGNO_MS);
    },
  };
};
module.exports.NATI_COI_CONTENT = NATI_COI_CONTENT;
