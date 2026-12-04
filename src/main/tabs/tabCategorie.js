// Le pagine che nessun elenco conosce, con una categoria bloccata accesa (#985): quelle aperte da un sito (popup,
// schede, rinvii) restano coperte finché il modello decide; quelle aperte dall'utente si vedono subito e si coprono dopo.
// Il giudizio sta in src/main/services/categorieSiti.js, il blocco in _decisioneBlocco di tabs.js. Prove: tests/categorie-siti.spec.mjs.

'use strict';

const Categorie = require('../services/categorieSiti');

// L'inizio della pagina che si legge dalla rete per un popup ancora coperto: basta per titolo, descrizione e prime righe.
const INIZIO_BYTE = 64 * 1024;
const RETE_MS = 3000;

const LEGGI_INIZIO_JS = `(() => { try {
  const m = (n) => { const e = document.querySelector('meta[name="' + n + '" i]'); return (e && e.content) || ''; };
  return { titolo: document.title || '', descrizione: m('description'), rating: m('rating'),
    testo: ((document.body && document.body.innerText) || '').replace(/\\s+/g, ' ').slice(0, 1500) };
} catch (e) { return null; } })()`;

function entita(s) {
  return String(s || '').replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, x) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' }[x]));
}

// Titolo, descrizione, etichetta e prime righe da un pezzo di HTML, senza DOM: per il giudizio, non per mostrarli.
function inizioDaHtml(html) {
  const h = String(html || '');
  const meta = (nome) => {
    const re = new RegExp(`<meta[^>]+name=["']?${nome}["']?[^>]*>`, 'i');
    const tag = (h.match(re) || [''])[0];
    return entita((tag.match(/content=["']([^"']*)["']/i) || ['', ''])[1]);
  };
  const titolo = entita(((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || ['', ''])[1]).trim());
  const corpo = h.replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return { titolo, descrizione: meta('description'), rating: meta('rating'), testo: entita(corpo).replace(/\s+/g, ' ').trim().slice(0, 1500) };
}

async function inizioDaRete(ses, url) {
  if (!ses || typeof ses.fetch !== 'function') return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), RETE_MS);
  try {
    const res = await ses.fetch(url, { redirect: 'follow', credentials: 'omit', signal: ctrl.signal });
    if (!res || !res.body) return null;
    const tipo = String((res.headers && res.headers.get && res.headers.get('content-type')) || '');
    if (tipo && !/html|text/i.test(tipo)) return null;
    const lettore = res.body.getReader();
    const pezzi = [];
    let n = 0;
    while (n < INIZIO_BYTE) {
      const { done, value } = await lettore.read();
      if (done || !value) break;
      pezzi.push(Buffer.from(value));
      n += value.length;
    }
    try { lettore.cancel(); } catch (_) {}
    return inizioDaHtml(Buffer.concat(pezzi).subarray(0, INIZIO_BYTE).toString('utf8'));
  } catch (_) {
    return null;
  } finally { clearTimeout(t); }
}

function canonico(url) {
  try { return new URL(String(url)).href; } catch (_) { return String(url || ''); }
}

const metodi = {
  // Un salto che la pagina fa da sola (`delSito`) verso un altro sito resta coperto finché il modello decide; dentro lo
  // stesso sito no, la pagina è già quella giudicata. Segna chi ha deciso, per i rinvii del server che seguono.
  _catSaltoDaCoprire(tab, wc, url, delSito, event) {
    wc._catSalto = { url: canonico(url), delSito: !!delSito };
    if (tab._catAdotta && /^https?:/i.test(String(url || ''))) {
      tab._catAdotta = false;
      if (!this._catDaCoprire(tab, url)) return false;
      // La prima navigazione di una finestra aperta dalla pagina è già partita: preventDefault non la ferma.
      if (event) event.preventDefault();
      try { wc.stop(); } catch (_) { return false; }
      return this._catCopriFinestra(tab, url);
    }
    if (!delSito || Categorie.stessoSito(wc.getURL(), url)) return false;
    return this._catCopriPrima(tab, url, event);
  },

  // Dove porta un rinvio del server lo decide il sito solo se la navigazione era già del sito (popup, scheda aperta da
  // un sito, salto senza clic): l'indirizzo scritto o il link cliccato dall'utente si vede e si giudica dopo.
  _catRinvioDaCoprire(tab, wc, url, event) {
    const nav = wc._catNav;
    const delSito = (tab._catDaSito && !tab._userInputAt) || !!(nav && nav.delSito);
    if (!delSito || (nav && Categorie.stessoSito(nav.url, url))) return false;
    return this._catCopriPrima(tab, url, event);
  },

  // L'inizio di ogni navigazione della scheda: chi l'ha decisa, per i rinvii che seguono.
  _catInizioNavigazione(tab, wc, details) {
    if (!details || details.isMainFrame === false || details.isSameDocument) return;
    const s = wc._catSalto;
    wc._catSalto = null;
    wc._catNav = { url: details.url, delSito: !!(s && s.delSito && s.url === canonico(details.url)) };
  },

  // La finestra tenuta dalla pagina non passa dalla pagina di copertura: una pagina di Filo nel mezzo taglierebbe il
  // legame con chi l'ha aperta (window.opener). Resta sul suo documento vuoto, con la scritta, finché il modello decide;
  // la sua navigazione la ferma chi chiama.
  _catCopriFinestra(tab, url) {
    if (!this._catDaCoprire(tab, url)) return false;
    const wc = tab.view.webContents;
    const copertura = `finestra:${url}`;
    tab.url = url;
    tab._catCopertura = copertura;
    (globalThis.__sonda = globalThis.__sonda || []).push(`copri ${url} ${wc.getURL()}`);
    const NE = globalThis.SN_NET_ERROR;
    const d = NE && NE.describe ? NE.describe(NE.CHECK_CODE) : { title: '', hint: '' };
    // Solo sul documento vuoto: executeJavaScript su una scheda che carica aspetta la pagina dopo, e la coprirebbe lei.
    wc.executeJavaScript(`(() => { try {
      if (location.href !== 'about:blank') return;
      document.title = ${JSON.stringify(d.title || '')};
      document.body.style.cssText = 'margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;font:14px system-ui,sans-serif;color-scheme:light dark;color:CanvasText;background:Canvas';
      const t = document.createElement('h3'); t.textContent = ${JSON.stringify(d.title || '')};
      const p = document.createElement('p'); p.textContent = ${JSON.stringify(d.hint || '')};
      document.body.replaceChildren(t, p);
    } catch (e) {} })()`, false).catch(() => {});
    const ses = wc.session;
    Promise.resolve()
      .then(() => inizioDaRete(ses, url))
      .then((inizio) => Categorie.giudica(url, inizio))
      .catch(() => null)
      .then(() => this._catDopoCopertura(tab, wc, url, copertura));
    return true;
  },

  // La pagina `url` va coperta prima di mostrarla? Solo web, fuori da un «Apri comunque», e se il modello la deve giudicare.
  _catDaCoprire(tab, url) {
    if (!tab || tab.isInternal || this._siteAllowedIn(tab, url)) return false;
    return Categorie.daGiudicare(url);
  },

  // Copre `tab` mentre il modello giudica `url` (un popup, una scheda o un rinvio decisi dal sito), poi la scopre o la
  // ferma. `event`: la navigazione da annullare, se ce n'è una. True se ha coperto.
  _catCopriPrima(tab, url, event = null) {
    if (!this._catDaCoprire(tab, url)) return false;
    const NE = globalThis.SN_NET_ERROR;
    if (!NE || !NE.CHECK_CODE) return false;
    if (event) event.preventDefault();
    const wc = tab.view.webContents;
    const copertura = NE.buildUrl(url, NE.CHECK_CODE);
    tab.url = url;
    tab._catCopertura = copertura;
    try { wc.loadURL(copertura); } catch (_) { tab._catCopertura = null; return false; }
    const ses = wc.session;
    Promise.resolve()
      .then(() => inizioDaRete(ses, url))
      .then((inizio) => Categorie.giudica(url, inizio))
      .catch(() => null)
      .then(() => this._catDopoCopertura(tab, wc, url, copertura));
    return true;
  },

  _catDopoCopertura(tab, wc, url, copertura) {
    (globalThis.__sonda = globalThis.__sonda || []).push(`dopo ${url} ${tab._catCopertura} ${JSON.stringify(Categorie.perProve.verdetto(new URL(url).hostname))}`);
    // L'utente è andato altrove mentre aspettava (_catSeguiNavigazione toglie il segno): la copertura non è più sua.
    if (tab._catCopertura !== copertura) return;
    tab._catCopertura = null;
    if (!this.tabs.includes(tab) || tab.view.webContents !== wc || wc.isDestroyed()) return;
    const d = this._decisioneBlocco(tab, url);
    if (d) {
      this._esitoApertura(tab, d);
      this._mostraPaginaBloccata(tab, url, d);
      return;
    }
    if (this._needsRecreate(tab, url)) this._recreateView(tab, url, { nuova: true });
    else { try { wc.loadURL(url); } catch (_) {} }
  },

  // Una pagina aperta dall'utente si vede subito; caricata, il modello la giudica e, se è di una categoria bloccata,
  // la copre. Intanto la visita aspetta: una pagina coperta non entra nel filo.
  _catGiudicaDopo(tab, wc) {
    if (!tab || tab.isInternal || tab.view.webContents !== wc) return;
    let url = '';
    try { url = wc.getURL() || ''; } catch (_) { return; }
    if (!this._catDaCoprire(tab, url)) return;
    wc._catInAttesa = url;
    // Una pagina delicata (posta, banca, un campo password) è quella dove l'utente ha fatto l'accesso: al modello va solo
    // l'indirizzo. Il popup coperto invece si legge dalla rete senza cookie, quindi senza niente di suo.
    Promise.resolve()
      .then(() => require('../services/pagineDelicate').chiede(url, { incognito: !!this.incognito, wc }))
      .catch(() => 'guasto')
      .then((delicata) => (delicata ? null : wc.executeJavaScript(LEGGI_INIZIO_JS, false)))
      .catch(() => null)
      .then((inizio) => Categorie.giudica(url, inizio))
      .catch(() => null)
      .then(() => {
        if (wc.isDestroyed() || wc._catInAttesa !== url) return;
        wc._catInAttesa = null;
        const stessa = this.tabs.includes(tab) && tab.view.webContents === wc && wc.getURL() === url;
        const d = stessa ? this._decisioneBlocco(tab, url) : null;
        if (d) {
          this.visite.scarta(wc);
          this._esitoApertura(tab, d);
          this._mostraPaginaBloccata(tab, url, d);
        } else {
          this.visite.caricata(wc);
        }
      });
  },

  // La visita di una pagina che il modello sta ancora giudicando si scrive al verdetto, non a fine caricamento.
  _catVisitaInAttesa(wc) {
    return !!(wc && wc._catInAttesa);
  },

  // Ogni pagina arrivata nella scheda che non è la copertura la congeda, e una pagina nuova non è più quella giudicata.
  _catSeguiNavigazione(tab, wc, url) {
    (globalThis.__sonda = globalThis.__sonda || []).push(`segui ${url} ${tab._catCopertura}`);
    if (tab._catCopertura && url !== tab._catCopertura) tab._catCopertura = null;
    if (wc && wc._catInAttesa && wc._catInAttesa !== url) wc._catInAttesa = null;
  },
};

function installCategorie(TabManager) {
  Object.assign(TabManager.prototype, metodi);
}

module.exports = { installCategorie, inizioDaHtml, LEGGI_INIZIO_JS };
