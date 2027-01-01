// I riquadri di Filo su un sito si aprono nello strato sopra la scheda (#1509.1), mai nel documento del sito. Aperto ai
// siti: chi chiede è il content script della pagina; lo strato non apre riquadri per conto d'altri.
// Regole: patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md

module.exports = function register(on, ctx) {
  const { MSG } = ctx;

  // La scheda della pagina che chiede, o la finestrella di accesso dove sta: ognuna ha i suoi strati.
  const stratiDi = (sender) => {
    if (!sender || !sender.wc || sender.strato) return null;
    const tabs = sender.win && sender.win._filoTabs;
    if (tabs && tabs.riquadri && sender.tab) return tabs.riquadri;
    let propria = null;
    try { propria = require('electron').BrowserWindow.fromWebContents(sender.wc); } catch (_) { propria = null; }
    return propria && propria.webContents === sender.wc && propria._filoRiquadri ? propria._filoRiquadri : null;
  };

  // #2259 — Spiegazione e Aiuto aprono la chat della home accanto alla pagina. Da un sito solo dopo un gesto che il main
  // ha visto su Filo (il tasto, il menu nello strato): un clic sulla pagina, o la scheda aperta da Filo, non bastano.
  // Mandare la spiegazione spende, e vuole quel gesto appena fatto.
  on(MSG.CHAT_ACCANTO, async (msg, sender) => {
    const tabs = sender && sender.tab && sender.win && sender.win._filoTabs;
    const chat = tabs && tabs.chatAccanto;
    if (!chat) return { ok: false };
    // Sulla home e nell'Editor resta la chat della pagina: chi chiede apre la sua.
    if (!require('../../chatAccanto').alPostoDellAiuto(sender.tab.url)) return { ok: false, qui: false };
    const P = require('../permessiPagine');
    const diFilo = /^filo:/i.test(String(sender.tab.url || '')) && sender.interna === true;
    if (!(diFilo ? P.gestoPerFilo(sender.wc) : P.gestoSuFilo(sender.wc))) return { ok: false, error: 'gesto' };
    const op = msg && msg.op;
    if (op === 'chiudi') return chat.chiudi();
    if (op === 'alterna') return chat.alterna();
    const r = msg && msg.riferimento && typeof msg.riferimento === 'object' ? msg.riferimento : null;
    // Il passaggio di un audio vietato (#3492) non diventa una domanda: il riquadro che si apre al suo posto dice perché.
    if (r && require('../lettoreAudioDivieto').dellaPagina(sender.url)) return { ok: false, error: 'vietato' };
    const spiega = !!(msg && msg.spiega === true && r && P.gestoSuFilo(sender.wc, 5000));
    return chat.apri({ riferimento: r, spiega });
  });
  on(MSG.CHAT_ACCANTO_CHIUDI, async (msg, sender) => {
    const chat = sender && sender.accanto && sender.win && sender.win._filoTabs && sender.win._filoTabs.chatAccanto;
    return chat ? chat.chiudi() : { ok: false };
  });
  // #4303 — la barra di chi scrive fuori da una casella parla solo dalla sua pagina; «Annulla» arriva dall'avviso.
  on(MSG.CHAT_ACCANTO_BARRA, async (msg, sender) => {
    const tabs = sender && sender.accanto && sender.win && sender.win._filoTabs;
    if (!tabs || !tabs.scriviOvunque) return { ok: false };
    tabs.scriviOvunque.dice(msg);
    return { ok: true };
  });
  on(MSG.SCRIVI_OVUNQUE_SITO, async (msg, sender, origin) => {
    if (!require('./origine').daFilo(origin, sender)) return { ok: false, error: 'forbidden' };
    const voce = globalThis.SN_SCRIVI_OVUNQUE.daScritto(msg && msg.voce);
    if (!voce) return { ok: false };
    return require('../scriviOvunque').imposta({ voce, spenta: msg.spenta === true, win: ctx.winOf(sender) });
  });

  on(MSG.RIQUADRO_APRI, async (msg, sender) => {
    const r = stratiDi(sender);
    return r ? r.apri(sender, msg) : { ok: false };
  });
  on(MSG.RIQUADRI_PREPARA, async (msg, sender) => {
    const r = stratiDi(sender);
    return { ok: !!(r && r.prepara(sender.wc)) };
  });

  // L'Aiuto nello strato e la pagina sotto (#1509.3): lo strato chiede, la pagina risponde e gli manda i gesti.
  on(MSG.AIUTO_ALLA_PAGINA, async (msg, sender) => {
    if (!sender || !sender.strato) return { ok: false, error: 'forbidden' };
    return require('../../stratoDeiRiquadri').aiutoAllaPagina(sender.strato, msg && msg.op, msg && msg.args);
  });
  on(MSG.AIUTO_ESITO, async (msg, sender) => {
    const r = stratiDi(sender);
    return r ? r.esitoDallaPagina(sender, msg) : { ok: false };
  });
  on(MSG.AIUTO_ALLO_STRATO, async (msg, sender) => {
    const r = stratiDi(sender);
    return r ? r.comandoAiuto(sender, msg) : { ok: false };
  });
};
