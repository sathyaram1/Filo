// Handler del precarico dei link (#1985): se i link a schermo possono partire adesso, e quali fanno un'azione. Aperti ai
// siti di proposito: li chiede il content script della pagina. Il giudizio spende, e il main lo nega in incognito, dove i
// livelli di privacy tengono la pagina a casa e oltre il tetto per scheda. Regole: src/shared/precarico.js.

const Giudizio = require('../precaricoGiudizio');
const PaginaPrecostruita = require('../../tabs/paginaPrecostruita');
const PrecaricoScaduto = require('../../tabs/precaricoScaduto');

// La spina la sa il lettore dello stato del sistema, che su Linux la legge dai file.
function sullaBatteria() {
  if (!globalThis.SN_SISTEMA_MAIN) require('../statoSistema');
  return !!globalThis.SN_SISTEMA_MAIN.sullaBatteria();
}

module.exports = function register(on, ctx) {
  const { MSG, winOf } = ctx;
  const Storage = globalThis.SN_STORAGE;
  const A = globalThis.SN_CONST.ACTIONS;
  const P = () => globalThis.SN_PRECARICO;

  Giudizio.usaModello((messages, signal) => ctx.modelGate.text({ action: A.PRECARICO_LINK, messages, signal }));
  const tetto = require('../tettoAutomatiche').crea();

  const paginaDi = (sender) => String((sender && sender.tab && sender.tab.url) || (sender && sender.url) || '');
  function schedaDi(sender) {
    const win = winOf(sender);
    const tm = win && win._filoTabs;
    let dietro = false;
    try {
      const davanti = tm && Array.isArray(tm.tabs) ? tm.tabs.find((t) => t && t.id === tm.activeId) : null;
      dietro = !!(sender && sender.wc) && (!davanti || !davanti.view || davanti.view.webContents !== sender.wc || win.isMinimized());
    } catch (_) {}
    return { incognito: !!(tm && tm.incognito), dietro };
  }
  async function impostazioni() {
    try { return await Storage.getSettings(); } catch (_) { return null; }
  }

  async function condizioni(sender) {
    let scaricando = false;
    try { scaricando = require('../downloads').scaricaInCorso(); } catch (_) {}
    let aBatteria = false;
    try { aBatteria = sullaBatteria(); } catch (_) {}
    return { impostazioni: await impostazioni(), scaricando, aBatteria, ...schedaDi(sender) };
  }
  const fermoPagina = async (sender) => (PaginaPrecostruita.accesa() ? P().motivoFermoPagina(await condizioni(sender)) : 'spento');

  on(MSG.PRECARICO_STATO, async (msg, sender) => {
    const c = await condizioni(sender);
    const motivo = P().motivoFermoVisibili(c);
    const pagina = PaginaPrecostruita.accesa() && !P().motivoFermoPagina(c) ? P().modoPagina(c.impostazioni) : '';
    if (pagina) PaginaPrecostruita.segnaInUso();
    const out = { ok: true, visibili: !motivo, giudizio: P().giudizioPermesso(c), motivo, pagina };
    if (msg && msg.azioni === true) {
      const pagina = paginaDi(sender);
      try { out.azioni = await Giudizio.azioniNote((u) => P().stessoSitoDi(u, pagina)); } catch (_) { out.azioni = []; }
    }
    return out;
  });

  // La pagina intera del link sotto il mouse (#1986). Le regole fisse si riguardano qui: l'indirizzo lo manda una pagina.
  on(MSG.PRECARICO_PAGINA, async (msg, sender) => {
    const wc = sender && sender.wc;
    const win = winOf(sender);
    const tm = win && win._filoTabs;
    const tab = tm && Array.isArray(tm.tabs) ? tm.tabs.find((t) => t && t.view && t.view.webContents === wc) : null;
    if (!tab || (sender.frame && sender.frame.frameTreeNodeId !== wc.mainFrame.frameTreeNodeId)) return { ok: false, motivo: 'scheda' };
    const url = msg && typeof msg.url === 'string' ? msg.url : '';
    // Prima di ogni attesa: la navigazione del clic arriva subito dietro.
    if (msg && typeof msg.clic === 'boolean') { PaginaPrecostruita.cliccata(wc, url, msg.clic); return { ok: true, motivo: '' }; }
    if (!url) { PaginaPrecostruita.lascia(wc); return { ok: true, motivo: '' }; }
    const no = P().motivoEscluso({ href: url }, wc.getURL()) || await fermoPagina(sender);
    if (no) return { ok: false, motivo: no };
    const motivo = await PaginaPrecostruita.chiedi(tm, tab, wc, url, { fermo: () => fermoPagina(sender) });
    return { ok: !motivo, motivo };
  });

  on(MSG.PRECARICO_AZIONE, async (_msg, sender) => { PrecaricoScaduto.azione(sender && sender.wc); return { ok: true }; });

  on(MSG.PRECARICO_GIUDICA, async (msg, sender) => {
    const s = await impostazioni();
    const { incognito, dietro } = schedaDi(sender);
    if (!P().giudizioPermesso({ impostazioni: s, incognito, dietro })) return { ok: false, motivo: 'fermo' };
    const pagina = paginaDi(sender);
    let privacy = null;
    try {
      privacy = await globalThis.SN_DELICATE.chiede(pagina, { incognito, tipo: 'testo', wc: sender && sender.wc });
    } catch (_) { privacy = 'campi'; }
    if (privacy) return { ok: false, motivo: 'privacy' };
    // Solo i link che il precarico prenderebbe: una pagina non fa giudicare al modello indirizzi di altri siti.
    const links = (Array.isArray(msg && msg.links) ? msg.links : []).slice(0, Giudizio.LIMITI.PER_CHIAMATA).map((l) => ({
      url: l && typeof l.url === 'string' ? l.url : '',
      testo: l && typeof l.testo === 'string' ? l.testo : '',
    })).map((l) => (P().motivoEscluso({ href: l.url, testo: l.testo }, pagina) ? { url: '', testo: '' } : l));
    // Il tetto conta le chiamate al modello, non i giudizi ricordati.
    const puoChiedere = () => !tetto.ferma({ action: A.PRECARICO_LINK }, sender && sender.wc);
    const r = await Giudizio.giudica(links, { puoChiedere });
    return { ok: true, giudizi: r.giudizi, motivo: r.motivo };
  });
};
