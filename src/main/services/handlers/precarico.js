// Handler del precarico dei link (#1985): se i link a schermo possono partire adesso, e quali fanno un'azione. Aperti ai
// siti di proposito: li chiede il content script della pagina. Il giudizio spende, e il main lo nega in incognito, dove i
// livelli di privacy tengono la pagina a casa e oltre il tetto per scheda. Regole: src/shared/precarico.js.

const Giudizio = require('../precaricoGiudizio');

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
  const { spingiAllaScheda } = require('../impostazioniPerOrigine');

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

  on(MSG.PRECARICO_STATO, async (msg, sender) => {
    const s = await impostazioni();
    let scaricando = false;
    try { scaricando = require('../downloads').scaricaInCorso(); } catch (_) {}
    let aBatteria = false;
    try { aBatteria = sullaBatteria(); } catch (_) {}
    const { incognito, dietro } = schedaDi(sender);
    const motivo = P().motivoFermoVisibili({ impostazioni: s, incognito, scaricando, aBatteria, dietro });
    const giudizio = P().giudizioPermesso({ impostazioni: s, incognito, dietro });
    const out = { ok: true, visibili: !motivo, giudizio, motivo };
    if (msg && msg.azioni === true) {
      const pagina = paginaDi(sender);
      try { out.azioni = await Giudizio.azioniNote((u) => P().stessoSitoDi(u, pagina)); } catch (_) { out.azioni = []; }
    }
    return out;
  });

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
    // Il tetto conta le chiamate al modello, non i giudizi ricordati; avvisa una volta per pausa.
    const puoChiedere = () => {
      const fermo = tetto.passa({ action: A.PRECARICO_LINK }, sender && sender.wc);
      if (fermo && fermo.primo) {
        try { require('../contatoriSicurezza').misura('tetto', `automatiche_${fermo.gruppo}`); } catch (_) {}
        const I18n = globalThis.SN_I18N;
        const frase = I18n ? I18n.t('toast_tetto_precarico', fermo.tetto) : '';
        if (frase) try { spingiAllaScheda(sender.wc, { type: MSG.SHOW_TOAST, text: frase, duration: 9000, tipo: 'tetto_automatiche' }, { inVista: true }); } catch (_) {}
      }
      return !fermo;
    };
    const r = await Giudizio.giudica(links, { puoChiedere });
    return { ok: true, giudizi: r.giudizi, motivo: r.motivo };
  });
};
