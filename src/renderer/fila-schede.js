// La fila delle schede: nomi, icone, larghezze e gesti, una volta sola per la barra della finestra (shell.js) e per la
// fila che scende a schermo intero (fila-schermo-intero.js, #2097). Non parla col main: i gesti li esegue chi la crea.

(function (g) {
  'use strict';

  // Nome, icona e colore di famiglia di una scheda: la stessa regola di ogni altro posto che la mostra.
  const Aspetto = g.SN_ASPETTO_SCHEDE;

  const tasto = (accel) => (g.SN_TASTI ? g.SN_TASTI.etichetta(accel) : accel);
  const nomeNuova = () => `Nuova scheda (${tasto('Ctrl+T')})`;
  // La fascia fra la fila e il bordo dello schermo è di ciò che le sta sotto, scheda (#2382.1) o pulsante (#2382.4).
  function nuovaCima() {
    const cima = document.createElement('span');
    cima.className = 'tab-cima';
    cima.setAttribute('aria-hidden', 'true');
    return cima;
  }
  function cimaAiPulsanti(doc) {
    for (const b of doc.querySelectorAll('.tab-row > button')) b.append(nuovaCima());
  }
  // La scorciatoia chiude la scheda attiva: sulle altre la croce non la promette.
  function nomeCroce({ bloccata, attiva }) {
    if (bloccata) return 'Sblocca';
    return attiva ? `Chiudi scheda (${tasto('Ctrl+W')})` : 'Chiudi scheda';
  }

  // Tasto giù e rilascio stanno sulla X anche se la mano scivola appena fuori dal tondo: di quanto.
  const MARGINE_CROCE = 8;
  const vicinoAllaCroce = (r, x, y) => x >= r.left - MARGINE_CROCE && x <= r.right + MARGINE_CROCE
    && y >= r.top - MARGINE_CROCE && y <= r.bottom + MARGINE_CROCE;

  const MUTE_IND_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l4 6"/><path d="M21 9l-4 6"/></svg>';

  // Le schede che suonano si riconoscono a colpo d'occhio anche in secondo
  // piano, e l'icona muta al clic: stessa cosa della voce "Muta" nel menu.
  const AUDIO_IND_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>' +
    '<path d="M18.5 6a9 9 0 0 1 0 12"/></svg>';

  // Globo e codice paese: il tono è viaggio, non un lucchetto da antivirus.
  const PROXY_IND_SVG =
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/>' +
    '<path d="M12 3a13.5 13.5 0 0 1 0 18"/><path d="M12 3a13.5 13.5 0 0 0 0 18"/></svg>';

  // Per il bagliore audio una cima bianca/nera/grigia non è il sito e si ripiega sul suo colore
  // (la scheda attiva invece resta della cima, D63). Soglia allineata a SN_TAB_COLOR.hasIdentity.
  function hasColorIdentity(rgbStr) {
    const m = /rgba?\(([^)]+)\)/.exec(rgbStr || '');
    if (!m) return false;
    const p = m[1].split(',').map((s) => parseFloat(s.trim()));
    if (p.length < 3 || p.some((n) => Number.isNaN(n))) return false;
    return Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]) >= 24;
  }

  // Il segno di cosa il sito della scheda ha avuto in questa pagina o si è visto negare (#586): icone piccole prima della
  // croce. Se lo usa ancora lo sa solo la pagina, e la pagina può mentire: le frasi dicono cosa ha avuto, non «adesso».
  // Icona e nome di ogni parte sono quelli delle righe del menu della scheda (SN_MENU_LINGUETTA.PARTI).
  const FRASI_USATO = {
    audio: 'Ha avuto il microfono in questa pagina',
    video: 'Ha avuto la fotocamera in questa pagina',
    posizione: 'Ha saputo dove ti trovi in questa pagina',
    schermo: 'Ha visto il tuo schermo in questa pagina',
  };
  // Il primo segno è il più delicato: sulla scheda più stretta del suo contenuto resta solo lui (shell.css), la frase li dice tutti.
  const PESO_SEGNO = ['schermo', 'video', 'audio', 'posizione'];
  const pesoSegno = (x) => { const i = PESO_SEGNO.indexOf(x); return i < 0 ? PESO_SEGNO.length : i; };

  // La scheda è un contenitore e non dà alla striscia la larghezza del contenuto: la si misura con tutto in
  // vista. Regola unica (#429): finché la fila ha posto ogni scheda è larga quanto il suo contenuto e nessun
  // nome è tagliato; quando manca, si accorciano prima i nomi più lunghi, tutti allo stesso tetto. L'attiva
  // stacca di STACCO dalla scheda tipica dietro solo con lo spazio che avanza: un vuoto suo non taglia un nome altrui.
  // Nessuna scheda, attiva e stacco compresi, supera la larghezza massima del token `tab.larghezza` (#1493).
  const STACCO = 1.25;
  const STACCO_MAX = 1.8;
  const MIN_ATTIVA = 110;
  const MIN_SCHEDA = 40;
  function larghezzeDistribuite(piene, ia, posto, massimo) {
    const naturali = piene.map((w) => Math.min(w, massimo));
    const dietro = naturali.filter((_, i) => i !== ia);
    const ordinate = [...dietro].sort((a, b) => a - b);
    const tipica = ordinate.length ? ordinate[Math.floor((ordinate.length - 1) / 2)] : 0;
    const attivaCon = (tetto) => Math.max(MIN_ATTIVA, Math.min(ia >= 0 ? naturali[ia] : 0, Math.ceil(tetto * STACCO_MAX)));
    const totale = (tetto) => dietro.reduce((s, w) => s + Math.max(MIN_SCHEDA, Math.min(w, tetto)), 0) + (ia >= 0 ? attivaCon(tetto) : 0);
    let tetto = Math.max(MIN_SCHEDA, ...naturali);
    if (totale(tetto) > posto) {
      let lo = MIN_SCHEDA, hi = tetto;
      for (let k = 0; k < 24 && hi - lo > 0.5; k++) { const m = (lo + hi) / 2; if (totale(m) > posto) hi = m; else lo = m; }
      // Intero: le larghezze chieste vanno in px interi, e un tetto con la virgola le arrotonderebbe oltre il posto
      // della fila, che le stringerebbe tutte in proporzione tagliando di un pixel anche il nome che ci stava (#429).
      tetto = Math.max(MIN_SCHEDA, Math.floor(lo));
    }
    const attiva = attivaCon(tetto);
    const stacco = Math.ceil(Math.min(tetto, tipica) * STACCO) - attiva;
    const avanzo = Math.floor(posto - totale(tetto));
    const conStacco = Math.min(massimo, attiva + Math.max(0, Math.min(stacco, avanzo)));
    return naturali.map((w, i) => (i === ia ? conStacco : Math.max(MIN_SCHEDA, Math.min(w, tetto))));
  }

  const STILI_SCHEDA = ['--tab-active', '--tab-ink', '--tab-bg-eff', '--tab-bg-hover', '--tab-glow-color'];
  // Il lucchetto sbloccato lascia al suo posto la X (#2779): il secondo clic di un doppio clic non chiude la scheda.
  const DOPPIO_CLIC_MS = 500;

  // striscia: chi contiene le schede; la fila intorno è la sua .tab-row.
  // azioni: attiva(id), chiudi(id, via), sblocca(id), muta(id), osserva(id).
  // token(), parametriColore(): aspetto scelto dall'utente. anteprima(): la carta dell'anteprima dice già il titolo.
  // puntatore(): dove sta il puntatore quando la fila non riceve i suoi eventi (null: non si sa, vale fuori).
  // occupata(): un trascinamento in corso, durante il quale non si ridisegna. premuta(e, t, el): tasto giù su una scheda.
  // rilascioAlBlur: perdere il fuoco vale un rilascio; false per una vista che restituisce il fuoco a ogni clic.
  // ridisegnata(), dopo(): dopo un disegno che ha cambiato qualcosa, e dopo ogni disegno.
  function crea({ striscia, azioni, token = () => ({}), parametriColore = () => null, anteprima = () => false,
    puntatore = () => null, occupata = () => false, premuta = () => {}, rilascioAlBlur = true,
    ridisegnata = () => {}, dopo = () => {} }) {
    const ICONS = g.SN_ICONS || {};
    const TabColor = g.SN_TAB_COLOR;
    const ThemeTokens = g.SN_THEME_TOKENS;
    const L = g.SN_MENU_LINGUETTA;
    const SEGNI_PERMESSI = Object.fromEntries(Object.entries(L.PARTI)
      .map(([k, p]) => [k, [p.icona, FRASI_USATO[k] || '', `${p.nome} ${L.esito(k, false)}`]]));
    const filaEl = striscia.closest('.tab-row') || striscia;
    let state = { activeId: null, tabs: [] };

    function setIcon(el, name, size) {
      if (el && typeof ICONS[name] === 'function') el.innerHTML = ICONS[name](size);
    }

    // Un clic arriva solo se pressione e rilascio cadono sullo stesso nodo: se un aggiornamento cambia la
    // striscia in mezzo, la X e il tasto centrale non chiudono niente. Col tasto giù si ridisegna al rilascio.
    let premutoSullaStriscia = false;
    let ridisegnoRimandato = false;
    let gestoStriscia = 0;

    function rilascioStriscia() {
      if (!premutoSullaStriscia) return;
      premutoSullaStriscia = false;
      // Dopo il click, che il browser consegna subito dopo il mouseup.
      setTimeout(() => {
        if (!ridisegnoRimandato || premutoSullaStriscia || occupata()) return;
        render();
      }, 0);
    }
    striscia.addEventListener('mousedown', () => { premutoSullaStriscia = true; gestoStriscia++; }, true);
    window.addEventListener('mouseup', rilascioStriscia, true);
    if (rilascioAlBlur) window.addEventListener('blur', rilascioStriscia);

    // ── Larghezze ferme dopo una chiusura (#428) ──────────────────────────────
    // Chiusa una scheda col puntatore sulla fila in alto, le altre tengono la
    // larghezza che avevano finché il puntatore non lascia la fila: fra schede
    // larghe uguali la X di quella che scorre al posto della chiusa resta sotto il puntatore.
    let larghezzeFerme = null; // Map id → px
    let strisciaFerma = 0; // px della striscia, solo se se n'è andata l'ultima scheda
    let puntatoreSullaFila = false;
    let sondaFila = null;
    let giroSonda = 0;
    // Anche la parte di ogni scheda non cambia sotto il puntatore: un titolo che cambia mentre il puntatore sta
    // sulla fila (una scheda dietro che finisce di caricare) aspetta che la lasci, o la scheda gli scappa (#429).
    let passoTrattenuto = false;
    const fermo = () => Boolean(larghezzeFerme) || passoTrattenuto;

    function sullaFila(x, y) {
      const r = filaEl.getBoundingClientRect();
      return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
    }

    function fermaSonda() {
      giroSonda++;
      if (sondaFila) { clearTimeout(sondaFila); sondaFila = null; }
    }

    function sciogliLarghezze() {
      fermaSonda();
      if (!larghezzeFerme) { if (passoTrattenuto) misuraLarghezzeChieste(); return; }
      larghezzeFerme = null;
      strisciaFerma = 0;
      striscia.style.flex = '';
      for (const el of striscia.querySelectorAll('.tab')) {
        el.style.flex = '';
        el.style.minWidth = '';
        el.style.maxWidth = '';
        el._firma = ''; // la larghezza ferma non c'è più: la prossima volta la scheda si ridisegna da capo
      }
      // Da ferme le schede hanno misurato la larghezza fermata: senza rimisurarle restano strette fino al prossimo ridisegno.
      misuraLarghezzeChieste();
    }

    // Sulla pagina, e su Windows sulle zone di trascinamento della finestra, la
    // barra non riceve eventi del mouse: chiede dove sta il puntatore.
    function sondaPuntatore() {
      fermaSonda();
      if (!fermo()) return;
      const giro = giroSonda;
      Promise.resolve(puntatore()).then((p) => {
        if (giro !== giroSonda || !fermo() || puntatoreSullaFila) return;
        if (p && sullaFila(p.x, p.y)) sondaFila = setTimeout(sondaPuntatore, 150);
        else sciogliLarghezze();
      }, () => { if (giro === giroSonda) sciogliLarghezze(); });
    }

    // Le schede sparite si leggono dal confronto fra due fotografie: così vale
    // per ogni strada di chiusura (X, clic centrale, Ctrl+W, menu, la pagina stessa).
    function fermaLarghezzeSeChiusa(snap) {
      const primaIds = (state.tabs || []).map((t) => String(t.id));
      const prima = new Set(primaIds);
      const poi = new Set(((snap && snap.tabs) || []).map((t) => String(t.id)));
      if ([...poi].some((id) => !prima.has(id))) { sciogliLarghezze(); return; }
      if (!puntatoreSullaFila || poi.size >= prima.size) return;
      const m = new Map();
      for (const el of striscia.querySelectorAll('.tab')) {
        const w = el.getBoundingClientRect().width;
        if (w > 0) m.set(el.dataset.id, w);
      }
      if (!m.size) return;
      // Con le schede larghe quanto il nome, la X della scheda che scivola al posto della chiusa cade sotto il
      // puntatore solo se le si dà la larghezza della chiusa: così si chiudono più schede di fila (#428, #429).
      const chiuse = primaIds.filter((id) => !poi.has(id));
      if (chiuse.length === 1) {
        const i = primaIds.indexOf(chiuse[0]);
        const subentra = primaIds.slice(i + 1).find((id) => poi.has(id));
        if (subentra && m.has(chiuse[0]) && m.has(subentra)) m.set(subentra, m.get(chiuse[0]));
      }
      larghezzeFerme = m;
      // Se se ne va l'ultima, il + scivolerebbe sotto il puntatore e il clic
      // dopo aprirebbe una scheda: la striscia tiene la sua larghezza.
      strisciaFerma = poi.has(primaIds[primaIds.length - 1]) ? 0 : striscia.getBoundingClientRect().width;
    }

    document.addEventListener('mousemove', (e) => {
      puntatoreSullaFila = sullaFila(e.clientX, e.clientY);
      if (puntatoreSullaFila) fermaSonda();
      else sciogliLarghezze();
    }, true);
    document.addEventListener('mouseout', (e) => {
      if (e.relatedTarget) return;
      puntatoreSullaFila = false;
      sondaPuntatore();
    }, true);
    window.addEventListener('resize', sciogliLarghezze);
    // Le larghezze dipendono dal posto della fila: si rifanno quando cambia la finestra o compare un indicatore.
    const rimisura = () => { if (!larghezzeFerme) misuraLarghezzeChieste(); };
    // Un posto nuovo non tiene le larghezze di prima nemmeno col puntatore sulla fila: a schermo intero la vista scende
    // da zero proprio sotto di lui, e quelle misurate da chiusa resterebbero.
    window.addEventListener('resize', () => { larghezzeInVigore = null; rimisura(); });
    try {
      new MutationObserver(rimisura).observe(filaEl, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    } catch (_) {}
    // Un font che finisce di caricare cambia la larghezza dei nomi.
    try { document.fonts.addEventListener('loadingdone', rimisura); } catch (_) {}

    let larghezzeInVigore = null; // { chiave, w: number[] }
    function larghezzaMassima() {
      const v = ThemeTokens ? parseInt(ThemeTokens.effectiveValue('tab.larghezza', token()), 10) : NaN;
      return Number.isFinite(v) ? Math.max(MIN_ATTIVA, v) : Infinity;
    }
    function spazioDellaStriscia() {
      const spazio = filaEl.querySelector('.tab-drag-spacer');
      const sp = spazio ? spazio.getBoundingClientRect().width - (parseFloat(getComputedStyle(spazio).minWidth) || 0) : 0;
      const cs = getComputedStyle(striscia);
      return striscia.getBoundingClientRect().width + Math.max(0, sp) - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    }
    function misuraLarghezzeChieste() {
      const schede = [...striscia.children];
      if (!schede.length) return;
      const posto = spazioDellaStriscia();
      schede.forEach((el) => el.classList.add('misura'));
      const pad = getComputedStyle(schede[0]);
      const bordi = parseFloat(pad.paddingLeft) + parseFloat(pad.paddingRight);
      const naturali = schede.map((el) => Math.ceil(el.getBoundingClientRect().width));
      const ia = schede.findIndex((el) => el.classList.contains('active'));
      const misurate = larghezzeDistribuite(naturali, ia, posto, larghezzaMassima());
      const chiave = schede.map((el) => el.dataset.id).join(',') + '|' + ia;
      const tieni = puntatoreSullaFila && larghezzeInVigore && larghezzeInVigore.chiave === chiave;
      passoTrattenuto = Boolean(tieni) && misurate.some((w, i) => w !== larghezzeInVigore.w[i]);
      const w = tieni ? larghezzeInVigore.w : misurate;
      larghezzeInVigore = { chiave, w };
      // La striscia divide in proporzione solo lo spazio oltre il padding: crescita e misura si contano sul contenuto.
      schede.forEach((el, i) => {
        const contenuto = Math.max(1, Math.ceil(w[i] - bordi));
        el.style.setProperty('--tab-chiesta', `${contenuto}px`);
        el.style.setProperty('--tab-crescita', String(contenuto));
        el.classList.toggle('segni-stretti', w[i] < naturali[i]);
        el.classList.remove('misura');
      });
    }

    // La barra si riconcilia per id (#1089): un aggiornamento tocca solo le schede cambiate e i nodi restano gli
    // stessi, così bagliore audio e suggerimenti non ripartono; misure e scorrimento si rifanno solo quando servono.
    const schedeVive = new Map(); // id → .tab

    // Il main rispedisce un'icona solo quando cambia (`faviconUguale`): le altre si riprendono dall'ultimo snapshot.
    // Solo byte già scaricati dal main con la sessione della scheda: un indirizzo qui girerebbe nella sessione della barra (#1083).
    // `dato`: l'icona del sito; `mostra`: quella disegnata sulla scheda, che cambia `giro`; `sito` e `tavolozze`: gli aspetti
    // che l'icona ha avuto restando sullo stesso sito.
    const iconeNote = new Map(); // id → { dato, mostra, giro, sito, tavolozze }
    const sitoDi = (url) => { try { return new URL(url).host; } catch (_) { return ''; } };
    function conIcone(snap) {
      if (!snap || !Array.isArray(snap.tabs)) return snap;
      const vivi = new Set();
      for (const t of snap.tabs) {
        const id = String(t.id);
        vivi.add(id);
        let nota = iconeNote.get(id);
        if (!nota) { nota = { dato: '', mostra: '', giro: 0, sito: '', tavolozze: [] }; iconeNote.set(id, nota); }
        if (t.faviconUguale) t.favicon = nota.dato;
        nota.dato = /^data:image\//.test(t.favicon || '') ? t.favicon : '';
        const sito = sitoDi(t.url || '');
        if (nota.sito !== sito) { nota.sito = sito; nota.tavolozze = []; }
      }
      for (const id of [...iconeNote.keys()]) if (!vivi.has(id)) iconeNote.delete(id);
      return snap;
    }
    // I colori di un'icona, letti una volta per icona: il fondo della sua scheda si sceglie perché lei si veda.
    const TAVOLOZZE_MAX = 4;
    const LATO_LETTURA = 16;
    const coloriLetti = new Map(); // dato → tavolozza, null mentre si legge
    function leggiColori(nota) {
      const dato = nota.mostra;
      const aggiungi = (colori) => {
        if (!colori.length || nota.tavolozze.includes(colori)) return false;
        nota.tavolozze = [...nota.tavolozze, colori].slice(-TAVOLOZZE_MAX);
        return true;
      };
      const letti = coloriLetti.get(dato);
      if (letti) { aggiungi(letti); return; }
      if (letti === null) return;
      if (coloriLetti.size > 300) coloriLetti.clear();
      coloriLetti.set(dato, null);
      const img = new Image();
      img.onload = () => {
        let colori = [];
        try {
          const tela = document.createElement('canvas');
          tela.width = tela.height = LATO_LETTURA;
          const ctx = tela.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, LATO_LETTURA, LATO_LETTURA);
          colori = TabColor.tavolozza(ctx.getImageData(0, 0, LATO_LETTURA, LATO_LETTURA).data);
        } catch (_) {}
        coloriLetti.set(dato, colori);
        render();
      };
      img.onerror = () => { coloriLetti.set(dato, []); };
      img.src = dato;
    }
    let firmaMisura = '';
    let attivaInVista = null;
    // Nel posto del titolo ci sta almeno una lettera coi puntini (2em), o il titolo non si mostra, puntini compresi: mai un
    // tratto di lettera, qualunque cosa gli stia accanto (#1293). Il posto resta, così chi gli sta dopo non si sposta.
    const titoliStretti = typeof ResizeObserver === 'function' ? new ResizeObserver((voci) => {
      for (const v of voci) {
        const largo = v.contentRect.width;
        const cs = getComputedStyle(v.target);
        const em = parseFloat(cs.fontSize) || 13;
        v.target.classList.toggle('illeggibile', largo > 0 && largo < 2 * em);
        // Dietro la X sta sopra la fine del nome: dove il nome è più stretto di lei coprirebbe chi le sta accanto (#1688.1).
        v.target.classList.toggle('senza-croce', largo < parseFloat(cs.getPropertyValue('--croce')) - 0.5);
      }
    }) : null;
    // Colori veri del tema: leggerli forza un ricalcolo degli stili, quindi si rileggono solo al cambio di tema.
    let coloriTema;
    function coloriDelTema() {
      if (coloriTema === undefined) {
        const bar = TabColor.resolveCssColor(document, 'var(--tab-bg)');
        const page = TabColor.resolveCssColor(document, 'var(--bg)');
        const fg = TabColor.resolveCssColor(document, 'var(--fg)');
        const soft = TabColor.resolveCssColor(document, 'var(--fg-soft)');
        coloriTema = bar && page && fg && soft ? { bar, page, fg, soft } : null;
      }
      return coloriTema;
    }
    // Il colore salvato del sito ha la tinta piena: saturazione e luminosità dell'utente si applicano qui.
    function coloreDelSito(t) {
      const c = TabColor && t.identityColor ? TabColor.adaptIdentity(t.identityColor, parametriColore()) : null;
      return c ? TabColor.rgbCss(c) : null;
    }

    // Il fondo di una scheda dietro, prima di guardare l'icona: la famiglia di Filo, o la tinta del sito mescolata col
    // neutro della barra quanto dice opacita_tab. null: resta il neutro.
    function fondoDietro(t, s, tema, scuro) {
      if (s.famiglia) return Aspetto.fondoFamiglia(s.famiglia, tema.bar, { token: token(), scuro });
      const params = parametriColore();
      return t.identityColor && params && params.opacita_tab > 0 ? TabColor.inactiveTabBackground(t.identityColor, tema.bar, params) : null;
    }

    // Tutto ciò che si vede di una scheda: due descrizioni uguali disegnano la stessa scheda.
    function descriviScheda(t, tema) {
      const attiva = t.id === state.activeId;
      const d = { attiva, classi: [], stili: {} };
      const s = Aspetto.segno(t);
      d.titolo = Aspetto.nome(t, token());
      // Con l'anteprima accesa la carta dice già il titolo: il suggerimento di testo sarebbe un doppione.
      if (anteprima()) d.anteprima = true;
      else d.tip = s.tipo === 'home' ? d.titolo : t.title || t.url || '';
      const ferma = larghezzeFerme && larghezzeFerme.get(String(t.id));
      if (ferma) d.ferma = ferma;
      const nota = iconeNote.get(String(t.id));
      // Tab attiva: sempre il colore della cima della pagina, anche bianca, mai il
      // marchio del sito (decisione D63). Inchiostro con la regola delle inattive.
      const cima = attiva && t.color ? TabColor.parseRgb(t.color) || TabColor.resolveCssColor(document, t.color) : null;
      if (attiva && t.color) d.stili['--tab-active'] = t.color;
      if (tema) {
        const scuro = TabColor.relativeLuminance(tema.bar) < 0.2;
        const dietro = fondoDietro(t, s, tema, scuro);
        const mostra = nota ? Aspetto.icona(t, { token: token(), scuro, fondi: [dietro || tema.bar, cima || tema.page] }) : '';
        if (nota && nota.mostra !== mostra) { nota.mostra = mostra; nota.giro += 1; }
        // L'icona di un sito che si confonde col fondo: si cambia il fondo, mai lei.
        const base = attiva ? cima || tema.page : dietro || tema.bar;
        let bg = attiva ? cima : dietro;
        if (s.tipo === 'sito' && mostra && Aspetto.acceso('stacco', token())) {
          leggiColori(nota);
          const stacca = TabColor.fondoCheStacca(base, nota.tavolozze);
          if (stacca.join() !== base.join()) bg = stacca;
        }
        if (attiva && bg) {
          if (bg !== cima) d.stili['--tab-active'] = TabColor.rgbCss(bg);
          d.classi.push('inked');
          d.stili['--tab-ink'] = TabColor.rgbCss(TabColor.readableInk([bg], [tema.fg, tema.page]));
        } else if (bg) {
          // Passa da --tab-bg-eff, non da `background`, perché l'hover del CSS si calcola sulla stessa variabile.
          const { ink, hover } = TabColor.inkAndHover(bg, tema.fg, tema.page);
          d.classi.push('tinted', 'inked');
          d.stili['--tab-bg-eff'] = TabColor.rgbCss(bg);
          d.stili['--tab-bg-hover'] = TabColor.rgbCss(hover);
          d.stili['--tab-ink'] = TabColor.rgbCss(ink);
        } else if (!attiva) {
          // Il grigio morbido del tema sulla barra chiara sta sotto il 4,5:1 di ogni altro titolo.
          d.stili['--tab-ink'] = TabColor.rgbCss(TabColor.coloreLeggibile(tema.soft, [tema.bar], 4.5));
        }
      }
      // Audio in riproduzione: bagliore col colore identità della scheda, o l'accento Filo se non ce l'ha.
      const suona = t.audible && !t.muted;
      if (suona) {
        d.classi.push('audible');
        const glow = hasColorIdentity(t.color) ? t.color : s.famiglia ? null : coloreDelSito(t);
        if (glow) d.stili['--tab-glow-color'] = glow;
      }
      // Nella firma l'icona entra col suo numero di giro: un data: URL da centinaia di KB a ogni ridisegno bloccava la barra.
      // Di una pagina di Filo e di un file l'icona si sa già: la rotella la coprirebbe per un attimo senza dire niente.
      d.icona = t.loading && !s.famiglia ? null : (nota && nota.mostra ? nota.giro : '');
      if (d.icona && nota.mostra !== nota.dato) d.disegnata = true;
      d.paese = t.proxy && t.proxy.country ? String(t.proxy.country).toUpperCase() : '';
      d.audio = t.muted ? 'muta' : t.ascolto ? (t.ascolto.suona ? 'pausa' : 'riprendi') : suona ? 'suona' : '';
      if (t.osservata) d.osservata = t.osservataChat ? `${t.osservata}, ${t.osservataChat}` : String(t.osservata);
      if (t.bloccata) d.bloccata = true;
      const pm = t.permessi;
      if (pm && ((pm.usati && pm.usati.length) || (pm.negati && pm.negati.length))) {
        d.permessi = { usati: [...(pm.usati || [])].sort(), negati: [...(pm.negati || [])].sort() };
      }
      return d;
    }

    function disegnaSegni(nodo, pm) {
      const frasi = [];
      nodo.replaceChildren();
      const usati = [...pm.usati].sort((a, b) => pesoSegno(a) - pesoSegno(b));
      for (const [parte, negato] of [...usati.map((x) => [x, false]), ...pm.negati.map((x) => [x, true])]) {
        const def = SEGNI_PERMESSI[parte];
        if (!def) continue;
        const i = document.createElement('span');
        i.className = negato ? 'segno negato' : 'segno';
        i.dataset.parte = parte;
        setIcon(i, def[0], 13);
        nodo.appendChild(i);
        frasi.push(negato ? def[2] : def[1]);
      }
      const tip = frasi.filter(Boolean).join(' · ');
      nodo.dataset.tip = tip;
      nodo.setAttribute('aria-label', tip);
    }

    function creaScheda(id) {
      const el = document.createElement('div');
      el.dataset.id = id;
      const ico = document.createElement('div');
      const title = document.createElement('span');
      title.className = 'title';
      if (titoliStretti) titoliStretti.observe(title);
      const close = document.createElement('span');
      close.className = 'close';
      if (typeof ICONS.close === 'function') close.innerHTML = ICONS.close(12);
      else close.textContent = '×';
      el.append(ico, title, close, nuovaCima());
      el._parti = { ico, title, close, paese: null, audio: null, osserva: null, permessi: null };
      return el;
    }

    function applicaScheda(el, d) {
      const id = el.dataset.id;
      // I segni ridotti li decide la misura della fila, e un ridisegno senza misura (l'audio) li tiene: tornando tutti
      // toglievano il nome alla scheda dietro, e con lui la X che ci sta sopra (#1688.1).
      const stretti = el.classList.contains('segni-stretti') ? ['segni-stretti'] : [];
      const classi = ['tab', ...(d.attiva ? ['active'] : []), ...d.classi, ...stretti].join(' ');
      if (el.className !== classi) el.className = classi;
      if (d.anteprima) {
        el.dataset.anteprima = id;
        delete el.dataset.tip;
      } else {
        delete el.dataset.anteprima;
        el.dataset.tip = d.tip;
      }
      for (const p of STILI_SCHEDA) {
        if (d.stili[p]) el.style.setProperty(p, d.stili[p]);
        else el.style.removeProperty(p);
      }
      const ferma = d.ferma ? `${d.ferma}px` : '';
      el.style.flex = ferma ? `0 0 ${ferma}` : '';
      el.style.minWidth = ferma;
      el.style.maxWidth = ferma;

      const p = el._parti;
      // Un sito senza icona prende il globo, come nella home: il posto vuoto sembrava un'icona che non si è caricata.
      const senzaIcona = d.icona === '';
      p.ico.className = d.icona === null ? 'spinner' : senzaIcona ? 'favicon senza-icona' : d.disegnata ? 'favicon disegnata' : 'favicon';
      const nota = d.icona ? iconeNote.get(id) : null;
      p.ico.style.backgroundImage = nota && nota.mostra ? `url("${nota.mostra}")` : '';
      p.ico.innerHTML = senzaIcona && typeof ICONS.globe === 'function' ? ICONS.globe(14) : '';

      // Indicatore "aperta da un altro paese": globo + codice paese accanto al
      // titolo, così si riconoscono a colpo d'occhio le tab instradate altrove.
      if (d.paese && !p.paese) {
        p.paese = document.createElement('span');
        p.paese.className = 'proxy-ind';
        p.paese.setAttribute('aria-label', 'Aperta da un altro paese');
        p.paese.dataset.tip = 'Aperta da un altro paese';
        p.paese.innerHTML = PROXY_IND_SVG + '<span class="cc"></span>';
        el.insertBefore(p.paese, p.title);
      } else if (!d.paese && p.paese) {
        p.paese.remove();
        p.paese = null;
      }
      if (p.paese) p.paese.querySelector('.cc').textContent = d.paese;

      if (p.title.textContent !== d.titolo) p.title.textContent = d.titolo;

      // Avviso audio dopo il titolo, come in Chrome (#431): suona o mutata stanno
      // nello stesso posto, così il clic che muta lascia lì il tasto per riattivare.
      if (d.audio && !p.audio) {
        p.audio = document.createElement('span');
        p.audio.setAttribute('role', 'button');
        el.insertBefore(p.audio, p.close);
      } else if (!d.audio && p.audio) {
        p.audio.remove();
        p.audio = null;
      }
      if (p.audio && p.audio.dataset.stato !== d.audio) {
        // Ogni controllo dentro la scheda porta il suo data-tip (mai `title`): senza, il suggerimento
        // di Filo risale a quello della scheda e dice il titolo della pagina (#431).
        const [classe, tip, voce, svg] = {
          muta: ['mute-ind', 'Riattiva audio', 'Audio mutato — clicca per riattivare', MUTE_IND_SVG],
          suona: ['audio-ind', 'Silenzia', 'Audio in riproduzione — clicca per silenziare', AUDIO_IND_SVG],
          // Il lettore di Filo (#3492) si ferma davvero: zittito perderebbe il punto.
          pausa: ['audio-ind', 'Pausa', 'Metti in pausa', ICONS.pause ? ICONS.pause(13) : AUDIO_IND_SVG],
          riprendi: ['audio-ind', 'Riprendi', 'Riprendi l\'ascolto', ICONS.play ? ICONS.play(13) : AUDIO_IND_SVG],
        }[d.audio];
        p.audio.dataset.stato = d.audio;
        p.audio.className = `tab-alert ${classe}`;
        p.audio.dataset.tip = tip;
        p.audio.setAttribute('aria-label', voce);
        p.audio.innerHTML = svg;
      }

      if (d.osservata && !p.osserva) {
        p.osserva = document.createElement('span');
        p.osserva.setAttribute('role', 'button');
        p.osserva.className = 'tab-alert tab-osserva';
        // #2876 — la scheda che Filo osserva: l'occhio di guardia, sempre visibile; al clic smette.
        setIcon(p.osserva, 'osserva', 13);
        el.insertBefore(p.osserva, p.audio || p.close);
      } else if (!d.osservata && p.osserva) {
        p.osserva.remove();
        p.osserva = null;
      }
      if (p.osserva && p.osserva.dataset.sito !== d.osservata) {
        p.osserva.dataset.sito = d.osservata;
        p.osserva.dataset.tip = `Filo osserva ${d.osservata}: quello che ci arriva scritto lo fa da solo e lo racconta nella home. Clic per smettere`;
        p.osserva.setAttribute('aria-label', `Filo osserva ${d.osservata}: clicca per smettere`);
      }

      if (d.permessi && !p.permessi) {
        p.permessi = document.createElement('span');
        p.permessi.className = 'tab-permessi';
        el.insertBefore(p.permessi, p.audio || p.close);
      } else if (!d.permessi && p.permessi) {
        p.permessi.remove();
        p.permessi = null;
      }
      if (p.permessi) disegnaSegni(p.permessi, d.permessi);

      // La bloccata ha il lucchetto al posto della X (#2086), e il suo clic la sblocca (#2779): sotto il puntatore si apre.
      const bloccata = !!d.bloccata;
      if (p.close.classList.contains('bloccata') !== bloccata) {
        p.close.classList.toggle('bloccata', bloccata);
        if (!bloccata) { if (typeof ICONS.close === 'function') p.close.innerHTML = ICONS.close(12); }
        else if (typeof ICONS.lock === 'function' && typeof ICONS.lockOpen === 'function') {
          p.close.innerHTML = `<span class="chiuso">${ICONS.lock(12)}</span><span class="aperto">${ICONS.lockOpen(12)}</span>`;
        }
      }
      p.close.dataset.tip = nomeCroce({ bloccata, attiva: d.attiva });
    }

    // Prima si tolgono i nodi che non restano, poi si mettono in ordine: un nodo che resta non si stacca mai.
    function allineaSchede(nodi) {
      const tieni = new Set(nodi);
      for (const f of [...striscia.children]) if (!tieni.has(f)) f.remove();
      nodi.forEach((n, i) => { if (striscia.children[i] !== n) striscia.insertBefore(n, striscia.children[i] || null); });
    }

    // `forza`: tema, font o impostazioni cambiati, quindi colori e larghezze si rileggono anche a schede uguali.
    function render({ forza = false } = {}) {
      if (forza) { coloriTema = undefined; firmaMisura = ''; }
      // Durante una trascinata (già da armata, al mousedown) e col tasto giù sulla striscia non si ridisegna:
      // riordinare i nodi riporterebbe indietro la scheda trascinata. Il broadcast dopo il rilascio ridisegna.
      if (occupata() || premutoSullaStriscia) { ridisegnoRimandato = true; return; }
      ridisegnoRimandato = false;
      const tema = state.tabs.length ? coloriDelTema() : null;

      let cambiata = false;
      const nodi = [];
      const visti = new Set();
      const perMisura = [];
      for (const t of state.tabs) {
        const id = String(t.id);
        visti.add(id);
        let el = schedeVive.get(id);
        if (!el) { el = creaScheda(id); schedeVive.set(id, el); }
        const d = descriviScheda(t, tema);
        const firma = JSON.stringify(d);
        if (el._firma !== firma) {
          applicaScheda(el, d);
          el._firma = firma;
          cambiata = true;
        }
        // L'avviso audio non rimisura: la fila e il «+» restano fermi quando una scheda comincia o smette di suonare, e
        // l'avviso prende posto dal titolo finché la fila non si rimisura per altro (#431.2).
        perMisura.push([id, d.attiva, d.titolo, d.paese, d.ferma || 0, d.permessi || null]);
        nodi.push(el);
      }
      for (const [id, el] of [...schedeVive]) {
        if (visti.has(id)) continue;
        if (titoliStretti) titoliStretti.unobserve(el._parti.title);
        schedeVive.delete(id);
      }
      if (nodi.length !== striscia.children.length || nodi.some((n, i) => striscia.children[i] !== n)) {
        allineaSchede(nodi);
        cambiata = true;
      }

      const flex = larghezzeFerme && strisciaFerma ? `0 0 ${strisciaFerma}px` : '';
      const firma = JSON.stringify([perMisura, flex]);
      if (firma !== firmaMisura) {
        firmaMisura = firma;
        misuraLarghezzeChieste();
        cambiata = true;
      }
      if (striscia.style.flex !== flex) striscia.style.flex = flex;
      if (cambiata) ridisegnata();

      // §6 — con la striscia scrollabile la scheda attiva resta in vista: si porta lì quando cambia, non a ogni
      // aggiornamento, o la rotellina che scorre la striscia verrebbe riportata indietro dal titolo di un'altra.
      const activeEl = state.activeId != null ? schedeVive.get(String(state.activeId)) : null;
      if (activeEl && attivaInVista !== activeEl) {
        attivaInVista = activeEl;
        try { activeEl.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch (_) {}
      }
      dopo();
    }

    // Gli eventi delle schede stanno sulla striscia: valgono per ogni nodo, anche nato dopo, e leggono la
    // scheda di adesso, non quella del momento in cui il nodo è nato.
    function schedaDellEvento(e) {
      const el = e.target && e.target.closest ? e.target.closest('.tab') : null;
      if (!el || el.parentElement !== striscia) return null;
      const t = state.tabs.find((x) => String(x.id) === el.dataset.id);
      return t ? { el, t } : null;
    }
    // La X premuta: il clic arriva alla scheda se fra pressione e rilascio la mano scivola appena fuori dal tondo,
    // e la apriva invece di chiuderla (#2382). Vale il rilascio vicino alla X; più lontano il gesto è annullato.
    let crocePremuta = null; // { id, r, gesto }
    let sbloccataOra = null; // { id, t }
    function clicSullaCroce(id) {
      const t = state.tabs.find((x) => x.id === id);
      if (!t) return;
      if (t.bloccata) {
        sbloccataOra = { id, t: performance.now() };
        azioni.sblocca(id);
        return;
      }
      if (sbloccataOra && sbloccataOra.id === id && performance.now() - sbloccataOra.t < DOPPIO_CLIC_MS) return;
      azioni.chiudi(id, 'pulsante_x');
    }
    striscia.addEventListener('mousedown', (e) => {
      const s = schedaDellEvento(e);
      const x = s && e.button === 0 ? e.target.closest('.close') : null;
      crocePremuta = x ? { id: s.t.id, r: x.getBoundingClientRect(), gesto: gestoStriscia } : null;
      if (s) premuta(e, s.t, s.el);
    });
    striscia.addEventListener('click', (e) => {
      const croce = crocePremuta && crocePremuta.gesto === gestoStriscia ? crocePremuta : null;
      crocePremuta = null;
      if (croce) {
        if (vicinoAllaCroce(croce.r, e.clientX, e.clientY)) clicSullaCroce(croce.id);
        return;
      }
      const s = schedaDellEvento(e);
      if (!s) return;
      if (e.target.closest('.close')) { clicSullaCroce(s.t.id); return; }
      if (e.target.closest('.tab-osserva')) { azioni.osserva(s.t.id); return; }
      const avviso = e.target.closest('.tab-alert');
      if (avviso) { (/^(pausa|riprendi)$/.test(avviso.dataset.stato) ? azioni.ascolto : azioni.muta)(s.t.id); return; }
      azioni.attiva(s.t.id);
    });
    striscia.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      const s = schedaDellEvento(e);
      if (s) azioni.chiudi(s.t.id, 'clic_centrale');
    });

    // §6 — la rotella verticale scorre la striscia in orizzontale, ma solo se
    // c'è davvero overflow: altrimenti si ruberebbe un gesto per niente.
    striscia.addEventListener('wheel', (e) => {
      if (striscia.scrollWidth <= striscia.clientWidth) return;
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!delta) return;
      striscia.scrollLeft += delta;
      e.preventDefault();
    }, { passive: false });

    return {
      // La fotografia nuova delle schede, con le icone ritrovate: chi chiama poi disegna.
      prendi(snap) {
        fermaLarghezzeSeChiusa(snap);
        state = conIcone(snap);
        return state;
      },
      render,
      // La fila ricompare: il puntatore di prima non conta più, e la scheda davanti torna in vista.
      ricomincia() {
        puntatoreSullaFila = false;
        premutoSullaStriscia = false;
        attivaInVista = null;
        larghezzeInVigore = null;
        sciogliLarghezze();
      },
      schedaDellEvento,
      gesto: () => gestoStriscia,
      // Il ridisegno rimasto indietro durante un trascinamento: farlo adesso, o lasciarlo al prossimo aggiornamento.
      riprendi() { if (ridisegnoRimandato) render(); },
      scordaIlRimandato() { ridisegnoRimandato = false; },
    };
  }

  g.SN_FILA_SCHEDE = { crea, nomeNuova, nomeCroce, cimaAiPulsanti,vicinoAllaCroce, larghezzeDistribuite, MARGINE_CROCE };
})(typeof globalThis !== 'undefined' ? globalThis : self);
