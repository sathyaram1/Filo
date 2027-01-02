// La colonna delle app come barra a scomparsa (#4310). Col lucchetto chiuso sta nella pagina accanto alla chat; aperto, lo
// stesso nodo passa nel pannello di destra (src/shared/pannelloDestro.js) e torna dal bordo. Il lucchetto lo conserva il
// main. Regole: patterns/le-carte-della-home-hanno-un-contratto-unico.md
(function (global) {
  'use strict';

  const APP = 'home';
  // La griglia alla larghezza della colonna (260px), più il suo respiro.
  const LARGHEZZA = 290;
  // Com'era l'ultima volta: la home si disegna già giusta, prima che il main risponda.
  const RICORDO = 'dash-barra-sciolta';
  // Sopra questi riquadri il puntatore è ancora al lavoro sulle app.
  const SUOI = '#altroFuori, .dash-menu, .sn-menu, .sn-confirm-host, .sn-select-pop, .sn-tooltip, .sn-toast';

  let d = null;
  let api = null;
  let posto = null;
  let lucchetto = null;
  let bloccato = true;
  let ridotta = false;
  // La barra sta nel pannello.
  let sciolta = false;
  let foto = false;

  const MSG = () => global.SN_MSG.MSG;
  const Colonna = () => global.SN_DASH_COLONNA;
  const Griglia = () => global.SN_DASH_GRIGLIA;
  const Carte = () => global.SN_DASH_CARTE;

  const trattieni = () => !!(Colonna().di() || Griglia().elencoAperto() || Carte().alLavoro());
  // Dove la barra arriva sul campo della chat si ferma sopra di lui: non copre ciò che si sta scrivendo.
  function sotto() {
    const r = d.form.getBoundingClientRect();
    return r.right > global.innerWidth - LARGHEZZA ? Math.round(global.innerHeight - r.top + 8) : 0;
  }
  function accendi() {
    api.cambiaApp(APP, {}, {
      larghezza: LARGHEZZA, trattieni, sotto, tieni: () => blocca(true), suCambio: cambiata,
      appartiene: (t) => !!(t.closest && t.closest(SUOI)),
      riquadroAperto: null, lasciata: null, subito: null, menu: null, avviso: null, pronto: null, scorrevole: () => d.filo,
    });
  }
  // Rientrata da un tasto o dalla chat con un'app aperta: l'app si chiude con lei.
  function cambiata() {
    if (!sciolta || foto || !api || api.aperto()) return;
    Griglia().apriElenco(false);
    Colonna().chiudi();
  }

  // Cambiando larghezza la chat resta sul punto che si stava leggendo.
  function tenendoIlPunto(fai) {
    const a = d.filo;
    const giu = a.scrollHeight - a.scrollTop - a.clientHeight < 40;
    const alto = a.getBoundingClientRect().top;
    const primo = giu ? null : [...a.children].find((n) => n.getBoundingClientRect().bottom > alto);
    const da = primo ? primo.getBoundingClientRect().top : 0;
    fai();
    if (giu) a.scrollTop = a.scrollHeight;
    else if (primo) a.scrollTop += primo.getBoundingClientRect().top - da;
  }

  // File a tutta scheda: la barra è la pagina, e non sta nel pannello che scompare.
  let scheda = false;
  function disponi({ muovi = false } = {}) {
    const si = !bloccato && !ridotta && !scheda;
    d.destra.classList.toggle('ridotta', ridotta);
    if (si === sciolta) return;
    sciolta = si;
    const attivo = d.destra.contains(document.activeElement) ? document.activeElement : null;
    tenendoIlPunto(() => {
      d.dash.classList.toggle('sciolta', si);
      if (si) api.nodo.appendChild(d.destra);
      else posto.after(d.destra);
    });
    scriviLucchetto();
    if (si) {
      if (!foto) {
        accendi();
        if (Colonna().di()) api.apri('app');
        else if (muovi) esce();
      }
    } else {
      if (!foto) api.cambiaApp('');
      if (muovi) entra(d.destra);
    }
    if (!attivo) return;
    // Il fuoco che stava sulla barra appena uscita torna dove si scrive.
    if (si && !api.aperto()) d.input.focus({ preventScroll: true });
    else attivo.focus({ preventScroll: true });
  }
  // Dal suo posto scivola fuori, invece di sparire.
  function esce() {
    api.nodo.style.transition = 'none';
    api.apri('clic');
    void api.nodo.offsetWidth;
    api.nodo.style.transition = '';
    api.chiudi();
  }
  function entra(n) {
    n.classList.remove('dash-colonna-entra');
    void n.offsetWidth;
    n.classList.add('dash-colonna-entra');
  }

  function segna(b) {
    bloccato = b;
    try { if (b) localStorage.removeItem(RICORDO); else localStorage.setItem(RICORDO, '1'); } catch (_) {}
  }
  function blocca(b) {
    segna(b);
    disponi({ muovi: true });
    Carte().siAnnulla(d.send({ type: MSG().PANNELLO_APP_MODIFICA, app: APP, op: 'blocca', bloccato: b }).then(daStato, () => {}));
  }
  function daStato(r) {
    const s = r && r.stato;
    if (!s || typeof s.bloccato !== 'boolean' || s.bloccato === bloccato) return;
    segna(s.bloccato);
    disponi({ muovi: true });
  }

  function scriviLucchetto() {
    lucchetto.innerHTML = global.SN_ICONS[bloccato ? 'lock' : 'lockOpen'](16);
    lucchetto.title = bloccato ? 'Nascondi le app' : 'Tieni le app in vista';
    lucchetto.setAttribute('aria-label', lucchetto.title);
    lucchetto.classList.toggle('gp-acceso', bloccato);
  }

  // Un'app prende la colonna (dashboard-colonna.js): a barra nascosta la fa uscire, e chiudendosi la riporta via. Con una
  // frase a metà nella chat il cursore resta lì; la ricerca e una password sono campi loro, e il fuoco lo tengono.
  let aParole = false;
  function appPresa(nome) {
    if (!d) return;
    if (sciolta && !foto && !api.aperto()) api.apri('app');
    if (nome === 'cerca' || document.activeElement !== d.input || !(aParole || d.input.value.trim())) return;
    // L'app si prende il fuoco appena finito di aprirsi: glielo si toglie subito dopo.
    setTimeout(() => {
      const ora = document.activeElement;
      if (ora !== d.input && !global.SN_CAMPO_TESTO.campoDiTesto(ora)) d.input.focus({ preventScroll: true });
    }, 0);
  }
  function usaAParole(id) {
    // L'ora non prende la colonna: è il suo riquadro (il clic sull'ora della barra laterale, #4318).
    if (id === 'ora') { global.SN_DASH_SISTEMA.apri(id); return; }
    if (!global.SN_CARTE_HOME.APP_IN_COLONNA.includes(id)) return;
    aParole = true;
    try {
      if (id === 'cerca' || id === 'file') Carte().usa(id);
      else global.SN_DASH_SISTEMA.usa(id);
    } finally { aParole = false; }
  }
  function appLasciata() {
    if (!d || !sciolta || foto) return;
    if (api.motivo() === 'app') api.chiudi(); else api.rivedi();
  }

  // La foto ingrandita usa lo stesso pannello, uno per pagina: finché c'è, gli strumenti sono i suoi.
  function prestaAllaFoto(si) {
    foto = si;
    if (si) { if (sciolta) api.chiudi(); return; }
    api.chiudi();
    if (!sciolta) { api.cambiaApp(''); return; }
    accendi();
    if (Colonna().di()) api.apri('app');
  }

  function init(deps) {
    d = deps;
    posto = document.createComment('le app');
    d.destra.before(posto);
    lucchetto = d.destra.querySelector('.gp-lucchetto');
    lucchetto.addEventListener('click', () => blocca(!bloccato));
    lucchetto.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      Carte().apriMenu(e.clientX, e.clientY, [
        { etichetta: lucchetto.title, fai: () => blocca(!bloccato) },
        ...api.vociBordo().map((v) => ({ etichetta: v.etichetta, fai: v.fa })),
      ], lucchetto);
    });
    api = global.SN_PANNELLO_DESTRO.crea({ app: APP, spento: true });
    // Nella chat accanto a una pagina le app non ci sono.
    if (document.documentElement.classList.contains('dash-accanto')) { ridotta = true; return; }
    try { bloccato = localStorage.getItem(RICORDO) !== '1'; } catch (_) {}
    scriviLucchetto();
    disponi();
    new ResizeObserver(() => { if (sciolta && !foto) api.posa(); }).observe(d.form);
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === MSG().PANNELLO_APP_CAMBIATO && msg.app === APP) daStato(msg);
      else if (msg.type === MSG().PANNELLO_APP_COMANDO && msg.azione === 'usa') usaAParole(String(msg.elemento || ''));
    });
    d.send({ type: MSG().PANNELLO_APP_LEGGI, app: APP }).then(daStato, () => {});
  }

  global.SN_DASH_BARRA_APP = {
    init, appPresa, appLasciata, prestaAllaFoto,
    pannello: () => api,
    perScheda(si) { if (d && si !== scheda) { scheda = si; disponi(); } },
    // All'accoglienza (#1661) le app non ci sono ancora tutte: la barra sta ferma al suo posto.
    accoglienza(si) { if (d && si !== ridotta && !document.documentElement.classList.contains('dash-accanto')) { ridotta = si; disponi(); } },
    // Un menu, un trascinamento o l'elenco è finito: se il puntatore è altrove la barra può andarsene.
    rivedi: () => { if (sciolta && !foto) api.rivedi(); },
    avvicina: (x) => { if (sciolta && !foto && !api.aperto() && x >= global.innerWidth - 24) api.apri('clic'); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
