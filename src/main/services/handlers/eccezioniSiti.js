// Le eccezioni per sito dal tasto destro (#1813): pubblicità che passa, finestre consentite, sito bloccato, riquadro
// nascosto. Da un sito valgono per il sito della sua scheda, che ricava il main, mai il messaggio; da Filo (menu della
// scheda, avviso del popup, «Annulla») la scheda la dice `tabId`, o `url`. Le regole stanno in services/eccezioniSiti.js.

const { BrowserWindow } = require('electron');
const { daFilo } = require('./origine');
const Eccezioni = require('../eccezioniSiti');
const Riquadri = require('../../../shared/riquadriNascosti.js');
const N = require('../../../shared/nomiSito.js');

const CHI = new Set(['pubblicita', 'popup', 'bloccati', 'riquadro', 'bloccoSiti']);
const web = (u) => /^https?:\/\//i.test(String(u || ''));
// Fra il tasto destro e il clic sulla voce: un menu lasciato aperto a lungo vale ancora.
const TASTO_DESTRO_MS = 10 * 60 * 1000;

// L'indirizzo del sito di una scheda: sulla pagina «Sito bloccato» quello che l'utente voleva aprire.
function indirizzoDellaScheda(tabId) {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === tabId);
    if (!t) continue;
    let ora = '';
    try { ora = t.view.webContents.getURL(); } catch (_) {}
    return web(ora) ? ora : (web(t.url) ? t.url : '');
  }
  return '';
}

function testo(chi, dentro, sito) {
  const s = N.leggibile(sito) || sito;
  if (chi === 'pubblicita') return dentro ? `La pubblicità passa su ${s}` : `Pubblicità di nuovo bloccata su ${s}`;
  if (chi === 'popup') return dentro ? `${s} può aprire finestre` : `Le finestre di ${s} tornano bloccate`;
  if (chi === 'bloccati') return dentro ? `${s} è fra i siti bloccati` : `${s} non è più fra i siti bloccati`;
  return dentro ? `Riquadro nascosto su ${s}` : `Riquadro di nuovo visibile su ${s}`;
}

// Chi chiede è il riquadro su cui l'utente ha appena premuto il tasto destro.
function sottoIlTastoDestro(sender) {
  const fr = sender && sender.frame;
  const c = sender && sender.wc && sender.wc._filoTastoDestro;
  try { return !!(fr && fr.parent && c && c.nodo === fr.frameTreeNodeId && Date.now() - c.alle < TASTO_DESTRO_MS); } catch (_) { return false; }
}

module.exports = function register(on, ctx) {
  const { MSG, winOf } = ctx;

  // `annulla` null: l'elenco era già così, l'avviso lo dice senza niente da disfare.
  function avvisa(win, chi, dentro, sito, annulla) {
    if (!win || win.isDestroyed() || !sito) return;
    let text = testo(chi, dentro, sito);
    const actions = annulla ? [{ label: 'Annulla', eccezione: annulla }] : [];
    // La lista vale solo col suo interruttore: in lista e ancora aperto sarebbe una promessa a vuoto (#1813.1).
    let spento = false;
    try { spento = chi === 'bloccati' && dentro && !require('../siteBlock').status().enabled; } catch (_) {}
    if (spento) {
      text += ', ma il blocco dei siti è spento';
      actions.unshift({ label: 'Riaccendi', eccezione: { chi: 'bloccoSiti', dentro: true } });
    }
    try { win.webContents.send('shell:toast', { text, opts: { durationSec: 10, key: `eccezione-${chi}`, tipo: 'eccezione_sito', actions } }); } catch (_) {}
  }

  on(MSG.ECCEZIONE_SITO, async (msg, sender, origin) => {
    const chi = String((msg && msg.chi) || '');
    if (!CHI.has(chi)) return { ok: false, error: 'eccezione sconosciuta' };
    const dentro = msg.dentro === true;
    const filo = daFilo(origin, sender);
    // Da un sito solo la pubblicità sul sito stesso (la voce del suo tasto destro): finestre e lista dei bloccati li
    // cambiano solo le superfici di Filo.
    if (!filo && chi !== 'pubblicita') return { ok: false, error: 'forbidden' };
    const win = winOf(sender);
    const conAvviso = msg.avvisa !== false;
    if (chi === 'riquadro') {
      // Un riquadro si nasconde col suo messaggio (serve l'elemento); qui si rimette, solo da Filo («Annulla»).
      const voce = filo && typeof msg.voce === 'string' ? msg.voce : '';
      const r = Riquadri.leggi(voce);
      if (dentro || !r) return { ok: false };
      const cambiata = await Eccezioni.togliRiquadro(voce);
      return { ok: true, sito: r.sito, cambiata };
    }
    if (chi === 'bloccoSiti') return { ok: true, cambiata: await Eccezioni.bloccoDeiSiti(dentro) };
    let url = '';
    if (filo) url = msg.tabId != null ? indirizzoDellaScheda(msg.tabId) : (web(msg.url) ? String(msg.url) : '');
    else url = String((sender && sender.tab && sender.tab.url) || '');
    if (!web(url)) return { ok: false, error: 'Questa pagina non ha un sito' };
    const { sito, cambiata, fuori } = await Eccezioni.sitoInElenco(chi, url, dentro);
    if (!sito) return { ok: false, error: 'Questa pagina non ha un sito' };
    if (fuori) {
      const error = `${N.leggibile(sito) || sito} non si può bloccare: l'elenco vale per i nomi dei siti, come sito.it`;
      if (conAvviso && win && !win.isDestroyed()) {
        try { win.webContents.send('shell:toast', { text: error, opts: { durationSec: 8, key: `eccezione-${chi}`, tipo: 'eccezione_sito' } }); } catch (_) {}
      }
      return { ok: false, error };
    }
    // Già così: il clic non è muto, l'avviso dice com'è.
    if (conAvviso) avvisa(win, chi, dentro, sito, cambiata ? { chi, url, dentro: !dentro } : null);
    return { ok: true, sito, cambiata };
  });

  on(MSG.ECCEZIONI_SITO_STATO, async (msg, sender, origin) => {
    const url = daFilo(origin, sender) && msg && msg.tabId != null
      ? indirizzoDellaScheda(msg.tabId) : String((sender && sender.tab && sender.tab.url) || '');
    const pdf = !!require('../lettorePdf').incorniciato(sender && sender.frame);
    if (!web(url)) return { web: false, pdf };
    // `bloccato`: il sito qui si chiude davvero, in lista E col blocco acceso; in lista a blocco spento la voce resta e
    // porta all'avviso con «Riaccendi» (#1813.2). `bloccabile`: la lista lo saprebbe fermare.
    let bloccato = false;
    try { bloccato = require('../siteBlock').status().enabled && await Eccezioni.inElenco('bloccati', url); } catch (_) {}
    return {
      web: true, pdf, sito: Eccezioni.sitoDi(url), pubblicita: Eccezioni.pubblicitaConsentita(url), bloccato,
      bloccabile: Eccezioni.puoEntrare('bloccati', url),
    };
  });

  // Il riquadro sotto il tasto destro della pagina: il sito è quello della scheda, il selettore lo dice la pagina e
  // finisce in un foglio di stile solo se è fatto dei pezzi ammessi (riquadriNascosti.js).
  on(MSG.RIQUADRO_NASCONDI, async (msg, sender, origin) => {
    if (daFilo(origin, sender)) return { ok: false };
    if (msg && msg.incorporato === true) return riquadroIncorporato(sender);
    const url = String((sender && sender.tab && sender.tab.url) || '');
    const voce = Riquadri.voce(url, msg && msg.selettore, msg && msg.nota);
    if (!voce) return { ok: false };
    await Eccezioni.nascondiRiquadro(url, msg.selettore, msg.nota);
    const r = Riquadri.leggi(voce);
    avvisa(winOf(sender), 'riquadro', true, r.sito, { chi: 'riquadro', voce, dentro: false });
    return { ok: true };
  });

  // Il tasto destro dentro un riquadro incorporato (#1813.1): il riquadro non vede la pagina che lo contiene, la pagina
  // non sa quale dei suoi riquadri ha parlato. Il punto del tasto destro lo sa il main: la pagina toglie quello che sta lì.
  function riquadroIncorporato(sender) {
    if (!sottoIlTastoDestro(sender) || !sender.tab || !web(sender.tab.url)) return { ok: false };
    const wc = sender.wc;
    const c = wc._filoTastoDestro;
    let zoom = 1;
    try { zoom = wc.getZoomFactor() || 1; } catch (_) {}
    try { wc.mainFrame.send('filo:broadcast', { type: MSG.RIQUADRO_NEL_PUNTO, x: c.x / zoom, y: c.y / zoom }); } catch (_) { return { ok: false }; }
    return { ok: true };
  }

  // Le voci che la pagina riconosce dal testo: solo il frame principale, per il sito della sua scheda.
  on(MSG.RIQUADRI_PER_TESTO, async (_msg, sender, origin) => {
    if (daFilo(origin, sender) || !sender || (sender.frame && sender.frame.parent)) return { regole: [] };
    return { regole: Eccezioni.testiRiquadri(String(sender.url || '')) };
  });
};
module.exports.sottoIlTastoDestro = sottoIlTastoDestro;
