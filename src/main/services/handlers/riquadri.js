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

  // #2259 — Spiegazione e Aiuto aprono la chat della home accanto alla pagina. Da un sito solo dopo un gesto vero: aprire
  // non spende, mandare la spiegazione sì, e quello lo fa solo un gesto visto dal main su Filo (il tasto, il menu).
  on(MSG.CHAT_ACCANTO, async (msg, sender) => {
    const tabs = sender && sender.tab && sender.win && sender.win._filoTabs;
    const chat = tabs && tabs.chatAccanto;
    console.log('[DEBUG accanto]', JSON.stringify({ tab: !!(sender && sender.tab), win: !!(sender && sender.win), chat: !!chat, url: sender && sender.tab && sender.tab.url, g: sender && sender.wc && sender.wc._filoGestoUiAlle, op: msg && msg.op }));
    if (!chat) return { ok: false };
    // Sulla home e nell'Editor resta la chat della pagina: chi chiede apre la sua.
    if (!require('../../chatAccanto').alPostoDellAiuto(sender.tab.url)) return { ok: false, qui: false };
    const P = require('../permessiPagine');
    if (!P.gestoPerFilo(sender.wc)) return { ok: false, error: 'gesto' };
    const op = msg && msg.op;
    if (op === 'chiudi') return chat.chiudi();
    if (op === 'alterna') return chat.alterna();
    const r = msg && msg.riferimento && typeof msg.riferimento === 'object' ? msg.riferimento : null;
    const spiega = !!(msg && msg.spiega === true && r && P.gestoSuFilo(sender.wc, 5000));
    return chat.apri({ riferimento: r, spiega });
  });
  on(MSG.CHAT_ACCANTO_CHIUDI, async (msg, sender) => {
    const chat = sender && sender.accanto && sender.win && sender.win._filoTabs && sender.win._filoTabs.chatAccanto;
    return chat ? chat.chiudi() : { ok: false };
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
