// Il precarico dei link della pagina (#1985): al passaggio del mouse e alla pressione (livello 1), e a rete ferma i link
// a schermo (livello 2). Lo fa Chromium con le speculation rules; qui solo quali indirizzi dargli e quando. Quali link
// e quali tetti: src/shared/precarico.js; se il livello 2 può partire, e quali link fanno un'azione, lo dice il main.

(function (global) {
  'use strict';

  if (!/^https?:$/.test(global.location && global.location.protocol)) return;
  const R = global.SN_PRECARICO;
  if (!R) return;
  const { LIMITI } = R;
  const MSG = (global.SN_MSG && global.SN_MSG.MSG) || {};

  let deps = null;
  const spento = () => !deps || (typeof deps.spento === 'function' && deps.spento());

  // «Stesso sito» vuole la Public Suffix List: si carica al primo link da giudicare, non a ogni pagina.
  let pslPronta = false;
  function regole() {
    if (!pslPronta) {
      pslPronta = true;
      if (!global.SN_STESSO_SITO) { try { require('../shared/stessoSito.js'); } catch (_) {} }
    }
    return R;
  }

  // Il percorso dell'evento entra nei componenti della pagina (shadow DOM) e passa dai loro <slot>, che la catena dei
  // genitori salta: un link può stare solo lì.
  function linkDi(e) {
    for (const n of e.composedPath()) {
      if (n.nodeType === 1 && (n.localName === 'a' || n.localName === 'area') && typeof n.href === 'string' && n.href) return n;
    }
    return null;
  }

  // Ciò che il link dice a chi guarda. In un componente il testo può stare fuori dal link (<slot>) o in un altro
  // componente dentro di lui: senza, un «Esci» passerebbe per un link senza nome.
  function scrittoIn(n) {
    if (n.nodeType === 3) return n.data;
    if (n.localName === 'style' || n.localName === 'script') return '';
    if (n.localName === 'img') return n.getAttribute('alt') || '';
    const figli = n.shadowRoot ? n.shadowRoot.childNodes
      : n.localName === 'slot' && n.assignedNodes({ flatten: true }).length ? n.assignedNodes({ flatten: true }) : n.childNodes;
    let out = '';
    for (const f of figli) {
      if (f.nodeType === 1 || f.nodeType === 3) out += scrittoIn(f);
      if (out.length > LIMITI.TESTO_LINK * 5) break;
    }
    return out;
  }
  function testoDi(a) {
    const semplice = a.getRootNode() === document && ![...a.querySelectorAll('*')].some((n) => n.shadowRoot);
    return semplice ? a.textContent : scrittoIn(a);
  }

  function daGiudicare(a) {
    const pezzi = (xs) => xs.filter(Boolean).map((t) => t.slice(0, LIMITI.TESTO_LINK)).join(' ');
    const testo = pezzi([a.getAttribute('aria-label'), a.getAttribute('title'), testoDi(a)]);
    // Un link d'uscita fatto di sola icona si riconosce spesso solo dalla classe o dall'id.
    const classi = pezzi([a.id, a.getAttribute('class')]);
    return { href: a.href, rel: a.getAttribute('rel'), download: a.hasAttribute('download'), target: a.getAttribute('target'), testo, classi };
  }

  function adatto(a) {
    return !regole().motivoEscluso(daGiudicare(a), location.href);
  }

  // ── il giudizio del modello: quali link fanno un'azione ────────────────────
  // Testo e indirizzo come li vede chi guarda la pagina: il modello giudica quelli, e il giudizio si ricorda per quelli.
  function perIlModello(a) {
    const url = R.indirizzoDaPrecaricare(a.href);
    if (!url || url.length > LIMITI.INDIRIZZO_GIUDIZIO) return null;
    const img = a.querySelector ? a.querySelector('img[alt]') : null;
    const testo = [testoDi(a), a.getAttribute('aria-label'), a.getAttribute('title'), img && img.getAttribute('alt')]
      .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, LIMITI.TESTO_GIUDIZIO);
    return { url, testo, k: `${url}\n${testo}` };
  }
  const giudizi = new Map(); // chiave → 'pagina' | 'azione'
  // Un indirizzo detto azione con un testo lo è con tutti, anche se giudicato su un'altra pagina (D-284).
  const azioniQui = new Set();
  function giudizioDi(a) {
    const url = R.indirizzoDaPrecaricare(a.href);
    if (url && azioniQui.has(url)) return 'azione';
    const l = perIlModello(a);
    return (l && giudizi.get(l.k)) || null;
  }
  async function chiediAzioniNote() {
    let r = null;
    try { r = await Promise.resolve(chrome.runtime.sendMessage({ type: MSG.PRECARICO_STATO, azioni: true })); } catch (_) {}
    segnaPagina(r);
    if (r && Array.isArray(r.azioni)) togliAzioni(r.azioni.filter((u) => typeof u === 'string'));
  }
  // Gli indirizzi nuovi detti azione escono anche dalle liste già date a Chromium.
  function togliAzioni(urls) {
    if (!urls.length) return;
    for (const u of urls) azioniQui.add(u);
    const resta = (u) => !azioniQui.has(R.indirizzoDaPrecaricare(u));
    const prima = passati.length + visibili.length + premuti.length;
    passati = passati.filter(resta);
    visibili = visibili.filter(resta);
    premuti = premuti.filter(resta);
    if (passati.length + visibili.length + premuti.length !== prima) scrivi();
  }
  // Un giudizio per pagina parte da solo; i successivi solo dopo un gesto vero (rotella, dito, tasto, pressione): una
  // pagina che scorre da sé o riscrive i suoi link non spende per conto suo. Il tetto per scheda lo tiene il main.
  let giudicataQui = false;
  let gestoNuovo = false;
  let giudizioNegato = false;
  let giudicando = false;
  function suGesto(e) {
    if (!e.isTrusted) return;
    gestoNuovo = true;
    riprendi();
  }

  async function giudicaAschermo() {
    if (giudicando || giudizioNegato || (giudicataQui && !gestoNuovo)) return;
    const lotto = [];
    const viste = new Set();
    for (const a of linkAschermo()) {
      if (!adatto(a)) continue;
      const l = perIlModello(a);
      if (!l || giudizi.has(l.k) || viste.has(l.k)) continue;
      viste.add(l.k);
      lotto.push(l);
      // Quelli in più aspettano il giudizio dopo: fino ad allora partono solo alla pressione del tasto.
      if (lotto.length >= LIMITI.LOTTO_GIUDIZIO) break;
    }
    if (!lotto.length) return;
    giudicando = true;
    giudicataQui = true;
    gestoNuovo = false;
    let r = null;
    try {
      r = await Promise.resolve(chrome.runtime.sendMessage({ type: MSG.PRECARICO_GIUDICA, links: lotto.map(({ url, testo }) => ({ url, testo })) }));
    } catch (_) {}
    giudicando = false;
    // Spento, in incognito o su una pagina che i livelli di privacy tengono a casa: per questa pagina non si chiede più.
    if (r && r.ok === false && (r.motivo === 'privacy' || r.motivo === 'fermo')) giudizioNegato = true;
    if (!r || !Array.isArray(r.giudizi)) return;
    lotto.forEach((l, i) => { const g = r.giudizi[i]; if (g === 'pagina' || g === 'azione') giudizi.set(l.k, g); });
    togliAzioni(lotto.filter((l, i) => r.giudizi[i] === 'azione').map((l) => l.url));
    // Il mouse era già fermo su un link che adesso è una pagina: Chromium conta il fermo solo se la regola c'era
    // quando il mouse è arrivato, quindi parte subito.
    if (sopra && !aspettaFermo(sopra)) precarica(sopra, 'fermo');
  }

  // Il mouse su un link non ancora giudicato (un menu aperto al passaggio, un link comparso senza un gesto): si
  // giudica quello che c'è a schermo adesso, e se il mouse resta lì il link parte all'arrivo del giudizio.
  let timerGiudizio = null;
  function giudicaPresto() {
    if (timerGiudizio || giudicando || giudizioNegato || spento()) return;
    timerGiudizio = setTimeout(async () => {
      timerGiudizio = null;
      if (fermo || spento() || document.visibilityState !== 'visible') return;
      const r = await chiediPermesso();
      if (!r || r.giudizio !== true || fermo || spento()) return;
      gestoNuovo = true;
      await giudicaAschermo();
    }, LIMITI.GIUDIZIO_AL_PASSAGGIO_MS);
  }

  // Le liste che Chromium riceve; un indirizzo che esce si ferma se è in corso. I passati vanno «moderate»: il fermo sul
  // link e la pressione li conta Chromium. Premuti e link a schermo partono subito: un precarico «subito» in corso al
  // clic Chromium lo aspetta (main.js), e la pagina non si paga due volte.
  let passati = [];
  let visibili = [];
  let premuti = [];
  let regola = null;

  function scrivi() {
    const radice = document.head || document.documentElement;
    if (!radice) return;
    const regole = [];
    if (visibili.length || premuti.length) regole.push({ source: 'list', urls: [...visibili, ...premuti] });
    if (passati.length) regole.push({ source: 'list', urls: passati.slice(), eagerness: 'moderate' });
    let nuova = null;
    if (regole.length) {
      nuova = document.createElement('script');
      nuova.type = 'speculationrules';
      nuova.textContent = JSON.stringify({ prefetch: regole });
      radice.appendChild(nuova);
    }
    if (regola) { try { regola.remove(); } catch (_) {} }
    regola = nuova;
  }

  // La connessione verso l'origine del link, come Chrome alla pressione: serve anche dove il precarico non parte.
  const connesse = new Set();
  function preconnetti(url) {
    let origine = '';
    try { origine = new URL(url).origin; } catch (_) { return; }
    if (!origine || origine === 'null' || origine === location.origin || connesse.has(origine)) return;
    connesse.add(origine);
    const l = document.createElement('link');
    l.rel = 'preconnect';
    l.href = origine;
    try { (document.head || document.documentElement).appendChild(l); } catch (_) {}
  }

  // `modo`: 'passaggio' (il mouse arriva sul link), 'fermo' (ci era già quando il giudizio è arrivato) o 'pressione'
  // (il tasto è giù: il clic sta arrivando).
  function precarica(a, modo) {
    if (spento() || !/^https?:/i.test(a.href)) return;
    preconnetti(a.href);
    if (azioneInCorso || !adatto(a) || !R.puoPartire(giudizioDi(a), modo)) return;
    // A Chromium il link com'è, frammento compreso: senza, né il passaggio né la navigazione verso «#sezione» lo trovano.
    const href = a.href;
    if (!R.indirizzoDaPrecaricare(href) || href === pronta || passati.includes(href) || premuti.includes(href) || visibili.includes(href)) return;
    if (modo !== 'passaggio') {
      premuti.push(href);
      if (premuti.length > LIMITI.PREMUTI_TENUTI) premuti = premuti.slice(-LIMITI.PREMUTI_TENUTI);
    } else {
      passati.push(href);
      if (passati.length > LIMITI.PASSAGGI_TENUTI) passati = passati.slice(-LIMITI.PASSAGGI_TENUTI);
    }
    scrivi();
  }

  // ── livello 1: passaggio del mouse e pressione ─────────────────────────────
  // Il link già giudicato «pagina» entra fra i «moderate» appena il mouse ci arriva: il fermo sul link lo conta Chromium,
  // che parte solo se la regola c'è già quando il mouse si ferma. Uno non giudicato parte solo alla pressione.
  let sopra = null;

  function suPassaggio(e) {
    const a = linkDi(e);
    if (a === sopra) return;
    sopra = a;
    arrivato = e.isTrusted ? { alle: performance.now(), mosso: performance.now(), x: e.clientX, y: e.clientY } : null;
    clearTimeout(timerFermo);
    timerFermo = null;
    if (!a) return;
    if (!aspettaFermo(a)) precarica(a, 'passaggio');
    if (e.isTrusted && /^https?:/i.test(a.href) && !giudizioDi(a) && adatto(a)) giudicaPresto();
  }

  function suUscita(e) {
    if (!sopra) return;
    const verso = e.relatedTarget;
    if (verso && sopra.contains(verso)) return;
    sopra = null;
    clearTimeout(timerFermo);
    timerFermo = null;
  }

  // ── livello 3 (#1986): la pagina intera del link su cui il mouse è fermo ───
  // La costruisce il main in una vista nascosta (tabs/paginaPrecostruita.js), una sola: qui solo quale link e quando.
  // Quel link non va a Chromium, che lo chiederebbe un'altra volta.
  let pagina = ''; // '' non si può adesso, se no il modo scelto ('spina' | 'sempre')
  let paginaSaputaAlle = -Infinity;
  let pronta = ''; // il link di cui il main ha, o sta costruendo, la pagina
  let timerFermo = null;
  let timerPronta = null;
  let arrivato = null;
  let scrittoAlle = -Infinity;

  function segnaPagina(r) {
    if (!r) return;
    pagina = typeof r.pagina === 'string' ? r.pagina : '';
    paginaSaputaAlle = performance.now();
  }

  function adattoPagina(a) {
    if (!pagina || fermo || azioneInCorso || spento() || !/^https?:/i.test(a.href) || giudizioDi(a) !== 'pagina' || !adatto(a)) return false;
    if (pagina !== 'sempre' && R.reteARisparmio(navigator.connection)) return false;
    // Chi non vuole dire da dove si arriva lo dice qui: la vista nuova manderebbe la provenienza lo stesso.
    return !/(?:^|\s)noreferrer(?:\s|$)/i.test(a.getAttribute('rel') || '') && !a.hasAttribute('referrerpolicy')
      && !document.querySelector('meta[name="referrer" i]');
  }

  // Vero se il link aspetta il mouse fermo per diventare la pagina pronta.
  function aspettaFermo(a) {
    if (!arrivato) return false;
    if (performance.now() - paginaSaputaAlle > LIMITI.RIPROVA_PERMESSO_MS) { paginaSaputaAlle = performance.now(); chiediPermesso(); }
    if (!adattoPagina(a)) return false;
    clearTimeout(timerFermo);
    const ora = performance.now();
    const quando = Math.max(
      Math.min(arrivato.mosso + LIMITI.PAGINA_FERMO_MS, arrivato.alle + LIMITI.PAGINA_FERMO_MAX_MS),
      scrittoAlle + LIMITI.PAGINA_DOPO_SCRITTO_MS,
    );
    timerFermo = setTimeout(() => chiediPagina(a), Math.max(0, quando - ora));
    return true;
  }

  async function chiediPagina(a) {
    timerFermo = null;
    if (sopra !== a || !adattoPagina(a)) return;
    const href = a.href;
    pronta = href;
    clearTimeout(timerPronta);
    timerPronta = setTimeout(() => { if (pronta === href) pronta = ''; }, LIMITI.PAGINA_VITA_MS);
    let r = null;
    try { r = await Promise.resolve(chrome.runtime.sendMessage({ type: MSG.PRECARICO_PAGINA, url: href })); } catch (_) {}
    if ((r && r.ok) || pronta !== href) return;
    pronta = '';
    if (sopra === a) precarica(a, 'fermo');
  }

  function suMossa(e) {
    // Fra due punti dello stesso componente «mouseover» non esce dal componente: il passaggio lo dice solo la mossa.
    if (e.composedPath()[0] !== e.target && linkDi(e) !== sopra) { suPassaggio(e); return; }
    if (!sopra || !arrivato || !e.isTrusted) return;
    if (Math.hypot(e.clientX - arrivato.x, e.clientY - arrivato.y) <= LIMITI.PAGINA_TREMOLIO_PX) return;
    const ora = performance.now();
    Object.assign(arrivato, { x: e.clientX, y: e.clientY, mosso: ora });
    if (timerFermo && pronta !== sopra.href) aspettaFermo(sopra);
  }

  // Quello che si scrive adesso non è nella pagina pronta: tornando indietro si perderebbe.
  function suScritto() {
    scrittoAlle = performance.now();
    if (!pronta) return;
    pronta = '';
    dilloAllaPagina({ url: '' });
  }

  function dilloAllaPagina(cosa) {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.PRECARICO_PAGINA, ...cosa })).catch(() => {}); } catch (_) {}
  }

  // La pagina pronta vale solo per il clic sul suo link: il main vede un indirizzo, e un modulo mandato allo stesso (un
  // prodotto messo nel carrello) sparirebbe. Un link può mandare un modulo anche lui: i dati che partono annullano il clic.
  function suCliccato(e) {
    if (!pronta || !e.isTrusted) return;
    const a = linkDi(e);
    if (a && a.href === pronta) dilloAllaPagina({ url: pronta, clic: true });
  }
  function suModuloMandato() {
    if (pronta) dilloAllaPagina({ url: pronta, clic: false });
  }

  // C'è chi mette nel carrello con una semplice lettura: il main la prende per un invio solo se il clic è caduto su un
  // pulsante che dice un'azione. Anche quando a premere è Filo, e il clic non è dell'utente.
  const PULSANTE = 'a, button, summary, [role="button"], input[type="submit"], input[type="button"], input[type="image"]';
  function suPulsante(e) {
    if (spento()) return;
    const sotto = e.composedPath().filter((n) => n.nodeType === 1);
    const b = sotto.find((n) => n.matches(PULSANTE)) || sotto[0];
    if (!b || (b.matches('input, textarea, select') && !b.matches(PULSANTE))) return;
    const detti = [b.getAttribute('aria-label'), b.getAttribute('title'), b.localName === 'input' ? b.value || b.alt : testoDi(b)];
    if (!detti.some((t) => R.diceAzione(t))) return;
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.PRECARICO_AZIONE })).catch(() => {}); } catch (_) {}
  }

  // Col dito l'appoggio è anche l'inizio di uno scorrimento o del menu: un link non giudicato parte quando il tocco
  // diventa un clic, uno giudicato pagina già all'appoggio. La penna scorre la pagina come il dito.
  let tocco = null;
  const dito = (e) => e.pointerType === 'touch' || e.pointerType === 'pen';

  function suPressione(e) {
    if (!dito(e) && e.button !== 0) return;
    const a = linkDi(e);
    if (!dito(e)) {
      tocco = null;
      if (a) precarica(a, 'pressione');
      return;
    }
    tocco = a ? { a, id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
    if (a) precarica(a, 'tocco');
  }

  function suSollevato(e) {
    const t = tocco;
    if (!t || e.pointerId !== t.id) return;
    tocco = null;
    const mosso = { durata: e.timeStamp - t.t, spostamento: Math.hypot(e.clientX - t.x, e.clientY - t.y) };
    if (R.toccoDiventaClic(mosso, global.SN_GESTO)) precarica(t.a, 'pressione');
  }

  function suAnnullato(e) {
    if (tocco && e.pointerId === tocco.id) tocco = null;
  }

  // Un clic che porta via la pagina: gli altri precarichi non servono più e si fermano, quello del link cliccato resta.
  function suClic(e) {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = linkDi(e);
    if (!a || !/^https?:/i.test(a.href) || !R.apreQui(a.getAttribute('target'))) return;
    const url = R.indirizzoDaPrecaricare(a.href);
    const qui = R.indirizzoDaPrecaricare(location.href);
    if (!url || url === qui) return;
    const tieni = (u) => R.indirizzoDaPrecaricare(u) === url;
    passati = passati.filter(tieni);
    visibili = visibili.filter(tieni);
    premuti = premuti.filter(tieni);
    fermo = true;
    scrivi();
    // Se la pagina è ancora qui dopo un po', il clic non l'ha portata via: i link a schermo riprendono.
    clearTimeout(timerRipresa);
    timerRipresa = setTimeout(() => { fermo = false; riprendi(); }, LIMITI.RIPRESA_DOPO_CLIC_MS);
  }
  let timerRipresa = null;

  // L'utente ha mandato qualcosa al sito (tabs/precaricoScaduto.js): ciò che era pronto mostra lo stato di prima. Si butta
  // tutto, e si richiede a risposta arrivata. Un clic che sta portando via la pagina tiene il suo link.
  let azioneInCorso = false;
  let rifatti = 0;
  function suScaduto(m) {
    azioneInCorso = m.inCorso === true;
    if (fermo) return;
    clearTimeout(timerFermo);
    timerFermo = null;
    pronta = '';
    if (passati.length || visibili.length || premuti.length) { passati = []; visibili = []; premuti = []; scrivi(); }
    fatti.clear();
    if (azioneInCorso) return;
    if (rifatti < LIMITI.RIFATTI_DOPO_AZIONE) { rifatti++; contati = 0; }
    if (sopra && !aspettaFermo(sopra)) precarica(sopra, 'fermo');
    riprendi();
  }

  // ── livello 2: i link a schermo, a rete ferma ──────────────────────────────
  let fermo = false;
  let fatti = new Set();
  let contati = 0;
  let paginaContata = '';
  let timerPasso = null;
  let attesaIdle = false;

  function quandoLibera(fn) {
    if (typeof global.requestIdleCallback === 'function') global.requestIdleCallback(fn, { timeout: 2000 });
    else setTimeout(fn, 50);
  }

  function pianifica(ms) {
    if (fermo || azioneInCorso || timerPasso || attesaIdle) return;
    timerPasso = setTimeout(() => {
      timerPasso = null;
      attesaIdle = true;
      quandoLibera(() => { attesaIdle = false; passo(); });
    }, ms == null ? passoMs() : ms);
  }

  // I precarichi di Chromium la pagina non li vede finire: il passo si misura sulla durata della pagina stessa.
  function passoMs() {
    let durata = 0;
    try {
      const n = performance.getEntriesByType('navigation')[0];
      if (n && n.responseEnd > n.requestStart) durata = n.responseEnd - n.requestStart;
    } catch (_) {}
    return R.passoVisibili(durata);
  }

  // Un osservatore e non l'elenco delle risorse: quello si riempie a 250 voci e da lì sembrerebbe tutto fermo.
  let ultimaRisorsa = 0;
  function seguiRisorse() {
    try {
      new PerformanceObserver((lista) => {
        for (const r of lista.getEntries()) if (r.responseEnd > ultimaRisorsa) ultimaRisorsa = r.responseEnd;
      }).observe({ type: 'resource', buffered: true });
    } catch (_) {}
  }

  function reteFerma() {
    return document.readyState === 'complete' && performance.now() - ultimaRisorsa >= LIMITI.RETE_FERMA_MS;
  }

  // I link della pagina, anche dentro i componenti aperti, uno dentro l'altro: `document.links` non li vede.
  function tuttiILink() {
    const out = [...document.links];
    const radici = [document];
    for (let i = 0; i < radici.length; i++) {
      for (const el of radici[i].querySelectorAll('*')) if (el.shadowRoot) radici.push(el.shadowRoot);
      if (i) out.push(...radici[i].querySelectorAll('a[href], area[href]'));
    }
    return out;
  }

  function linkAschermo() {
    const out = [];
    const alto = global.innerHeight || 0;
    const largo = global.innerWidth || 0;
    for (const a of tuttiILink()) {
      const r = a.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= 0 || r.right <= 0 || r.top >= alto || r.left >= largo) continue;
      out.push(a);
    }
    return out;
  }

  function candidatiAschermo() {
    const out = [];
    for (const a of linkAschermo()) {
      let url = '';
      try { url = R.indirizzoDaPrecaricare(a.href); } catch (_) { continue; }
      if (!url || fatti.has(url)) continue;
      if (!adatto(a) || !R.puoPartire(giudizioDi(a), 'schermo')) continue;
      const r = a.getBoundingClientRect();
      out.push({ url, href: a.href, top: r.top, left: r.left });
    }
    return out;
  }

  function chiediPermesso() {
    try {
      return Promise.resolve(chrome.runtime.sendMessage({ type: MSG.PRECARICO_STATO })).then((r) => { segnaPagina(r); return r; }, () => null);
    } catch (_) { return Promise.resolve(null); }
  }

  async function passo() {
    if (fermo || spento() || document.visibilityState !== 'visible') return;
    // Una pagina che cambia indirizzo da sé (le app di una pagina sola) è una pagina nuova anche per il tetto.
    const qui = R.indirizzoDaPrecaricare(location.href);
    // I link a schermo della pagina di prima escono dalla lista: Chromium ne accetta 50 in tutto.
    if (qui !== paginaContata) {
      if (paginaContata && visibili.length) { visibili = []; scrivi(); }
      paginaContata = qui;
      contati = 0;
      giudicataQui = false;
      giudizioNegato = false;
    }
    if (!reteFerma()) { pianifica(); return; }
    const r = await chiediPermesso();
    if (fermo || azioneInCorso || spento() || !r) return;
    // Il giudizio anche oltre il tetto dei link a schermo: il passaggio del mouse trova pronti anche quelli.
    if (r.giudizio === true) await giudicaAschermo();
    if (fermo || azioneInCorso || spento()) return;
    if (contati >= LIMITI.TETTO_VISIBILI) return;
    if (R.reteARisparmio(navigator.connection)) return;
    if (r.visibili !== true) {
      if (r && r.motivo !== 'spento' && r.motivo !== 'incognito') pianifica(LIMITI.RIPROVA_PERMESSO_MS);
      return;
    }
    const c = R.prossimo(candidatiAschermo(), fatti);
    if (!c) return;
    fatti.add(c.url);
    contati++;
    if (!visibili.includes(c.href) && !passati.includes(c.href)) {
      visibili.push(c.href);
      scrivi();
    }
    pianifica();
  }

  function riprendi() { pianifica(); }

  function avvia(d) {
    if (deps) return;
    deps = d || {};
    seguiRisorse();
    if (!spento()) chiediAzioniNote();
    try { chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.PRECARICO_SCADUTO) suScaduto(m); }); } catch (_) {}
    const opz = { capture: true, passive: true };
    document.addEventListener('mouseover', suPassaggio, opz);
    document.addEventListener('mouseout', suUscita, opz);
    document.addEventListener('mousemove', suMossa, opz);
    document.addEventListener('input', suScritto, opz);
    global.addEventListener('click', suPulsante, opz);
    global.addEventListener('click', suCliccato, opz);
    global.addEventListener('formdata', suModuloMandato, opz);
    document.addEventListener('pointerdown', suPressione, opz);
    document.addEventListener('pointerup', suSollevato, opz);
    document.addEventListener('pointercancel', suAnnullato, opz);
    for (const tipo of ['wheel', 'touchmove', 'keydown', 'pointerdown']) document.addEventListener(tipo, suGesto, opz);
    global.addEventListener('click', suClic, { passive: true });
    global.addEventListener('scroll', riprendi, { passive: true });
    global.addEventListener('resize', riprendi, { passive: true });
    document.addEventListener('visibilitychange', riprendi);
    try { navigator.connection && navigator.connection.addEventListener('change', riprendi); } catch (_) {}
    // Indietro e avanti ridanno la pagina com'era: il clic l'aveva fermata.
    global.addEventListener('pageshow', (e) => { if (e.persisted) { fermo = false; riprendi(); } });
    if (document.readyState === 'complete') riprendi();
    else global.addEventListener('load', riprendi, { once: true });
  }

  global.SN_PRECARICO_PAGINA = { avvia };
})(globalThis);
