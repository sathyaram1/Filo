// Le icone del content script: le azioni sulla pagina che la barra laterale manda alla scheda (#1246) e la fila
// contestuale in cima al tasto destro (#1434), col suo «Altro…» e i trascinamenti fra menu e barra. Dove stanno le
// icone lo decide src/shared/disposizioneIcone.js e lo scrive il main; qui la copia per disegnare subito.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const I18n = global.SN_I18N;
  const Menu = global.SN_MENU;
  const Translate = global.SN_TRANSLATE_PAGE;
  const Disp = global.SN_DISPOSIZIONE_ICONE;

  // Le azioni sulla pagina le comandano solo la barra (via main) e il frame principale: un riquadro incorporato non ha
  // la pagina. Lo strato dei riquadri vale come lui.
  const IS_SUBFRAME = global.SN_FILO_UI?.nelloStrato === true || (() => {
    try { return window.top !== window.self; } catch (_) { return true; }
  })();

  let deps = {
    aiutoPasso: () => {},
    aiutoAcceso: () => true,
    aiutoStato: () => null,
  };
  const manda = (m) => { try { return Promise.resolve(chrome.runtime.sendMessage(m)).catch(() => null); } catch (_) { return Promise.resolve(null); } };

  function registro() {
    const Icons = global.SN_ICONS;
    const Actions = global.SN_ACTIONS;
    // Icone SVG a 18px: la guida di stile sta in src/shared/icons.js e src/styles/ICONS.md.
    const I = (name) => Icons[name](18);
    // Quattro stati, non due: senza traduzione, completa, interrotta a metà (#408), completa
    // ma con testo comparso dopo (#407). Negli ultimi due l'icona serve a CONTINUARE.
    const partialTranslation = typeof Translate.isPartial === 'function' && Translate.isPartial();
    const newContent = typeof Translate.hasNewContent === 'function' && Translate.hasNewContent();
    // Mentre traduce, l'icona è il modo di FERMARE: trovare solo «Traduci la pagina», che
    // non fa niente, è un vicolo cieco.
    const restore = typeof Translate.showsRestore === 'function'
      ? Translate.showsRestore()
      : (Translate.hasTranslation() && !(partialTranslation || newContent));
    const translateLabel = restore
      ? I18n.t('menu_show_original')
      : partialTranslation
        ? I18n.t('menu_resume_translation')
        : newContent
          ? I18n.t('menu_translate_new_content')
          : I18n.t('menu_global_translate');
    const reg = {
      translate:     { id: 'translate',     icon: I(restore ? 'showOriginal' : 'translate'), iconName: restore ? 'showOriginal' : 'translate', label: translateLabel, inCorso: Translate.inCorso?.() === true, onClick: () => (restore ? Translate.restoreOriginal() : Translate.translatePage()) },
      screenshot:    { id: 'screenshot',    icon: I('screenshot'),  label: I18n.t('menu_screenshot'),        onClick: () => Actions.takeScreenshot() },
      screenshotCrop:{ id: 'screenshotCrop',icon: I('screenshotCrop'),label: I18n.t('menu_screenshot_crop'), onClick: () => Actions.takePartialScreenshot() },
      transcribe:    { id: 'transcribe',    icon: I('transcribe'),  label: I18n.t('menu_transcribe'),        onClick: () => Actions.transcribeRegion() },
      share:         { id: 'share',         icon: I('share'),       label: I18n.t('menu_share'),             onClick: () => Actions.shareCurrentPage(),
        // Come sugli oggetti della pagina: solo dove Condividi non copia già (content.js, copieSuMac).
        ...(global.SN_TASTI.suMac() ? { varianti: [{ label: I18n.t('menu_copy_link'), onClick: () => Actions.copyUrlToClipboard(Actions.indirizzoDellaPagina(), document.title) }] } : {}) },
      saveForLater:  { id: 'saveForLater',  icon: I('saveForLater'),label: I18n.t('menu_save_for_later'),    onClick: () => Actions.savePage() },
      colorPicker:   { id: 'colorPicker',   icon: I('colorPicker'), label: I18n.t('menu_color_picker'),      onClick: () => Actions.pickColor() },
      qrCode:        { id: 'qrCode',        icon: I('qrCode'),      label: I18n.t('menu_qr_code'),           onClick: () => Actions.showPageQrCode() },
    };
    // Sulle pagine di Filo la voce non compare, come la barra la spegne: lì Alt+S avvisa e basta (#1283).
    if (typeof Actions.paginaSalvabile === 'function' && !Actions.paginaSalvabile()) delete reg.saveForLater;
    for (const [id, voce] of Object.entries(reg)) contaIcona(id, voce);
    return reg;
  }

  // Le icone della finestra portate dalla barra nella fila (#1434): disegno, nome, se è spenta e chi la vede li dice il
  // main con la stessa regola della barra, e le esegue lui per la stessa strada (src/main/barraLaterale.js). Qui resta
  // l'Aiuto, che vive nella pagina e il cui aspetto viene da aspettoAiuto, come nella barra.
  let finestra = {};
  const finestraInFila = () => Disp.ZONE_FILA.some((z) => (disposizione()[z] || []).some((id) => Disp.noto(id) && Disp.ICONE[id].tipo === 'finestra'));
  function chiediFinestra() {
    if (IS_SUBFRAME || !finestraInFila()) return Promise.resolve();
    return manda({ type: MSG.FILA_FINESTRA }).then((r) => {
      const prima = JSON.stringify(finestra);
      finestra = r && r.ok && r.icone && typeof r.icone === 'object' ? r.icone : {};
      seguiInCorso();
      return JSON.stringify(finestra) !== prima;
    });
  }
  // Una cosa «in corso» (la pagina che carica) finisce anche a menu aperto, e il main alla fila non lo dice: finché ce
  // n'è una si richiede, e si ridisegna solo se è cambiato qualcosa.
  let controllo = null;
  function seguiInCorso() {
    clearTimeout(controllo);
    if (!Object.values(finestra).some((f) => f && f.inCorso)) return;
    controllo = setTimeout(() => {
      if (!Menu.isOpen?.()) return;
      chiediFinestra().then((cambiata) => { if (cambiata) ridisegna(); });
    }, 500);
  }

  function registroFinestra() {
    const I = (name) => global.SN_ICONS[name](18);
    const stato = (typeof deps.aiutoStato === 'function' && deps.aiutoStato()) || {};
    const aiuto = Disp.aspettoAiuto({ ...stato, risposta: !!stato.nonLetta });
    const spento = !deps.aiutoAcceso();
    const reg = {
      help: { id: 'help', icon: I(spento ? 'filoLogo' : aiuto.icona), label: I18n.t(spento ? 'aiuto_spento_barra' : aiuto.etichetta), disabled: spento, inCorso: !spento && aiuto.ascolta, onClick: () => deps.aiutoPasso() },
    };
    // Un'icona che il main non ha descritto (del solo owner, o lui non ha risposto) non si disegna.
    for (const [id, f] of Object.entries(finestra)) {
      if (!Disp.noto(id) || Disp.ICONE[id].tipo !== 'finestra' || !f || typeof global.SN_ICONS[f.icona] !== 'function') continue;
      reg[id] = {
        id, icon: I(f.icona), label: String(f.etichetta || ''), tasto: f.tasto || undefined, disabled: !!f.spenta,
        ...(f.accesa ? { acceso: true } : {}),
        ...(f.inCorso ? { inCorso: true } : {}),
        onClick: () => manda({ type: MSG.FILA_FINESTRA_ESEGUI, id }),
      };
    }
    return reg;
  }

  // Le icone si misurano dal clic alla fine della loro azione (#1461). Quelle della finestra le esegue e le misura il
  // main (src/main/barraLaterale.js), fino alla pagina caricata: qui ci sono solo quelle della pagina.
  function contaIcona(id, voce) {
    const fa = voce.onClick;
    voce.onClick = (...args) => {
      const t0 = Date.now();
      const fine = () => { try { global.SN_POPUP?.conta?.({ misura: 'icona', icona: id, fineMs: Date.now() - t0 }); } catch (_) {} };
      let r;
      try { r = fa(...args); } catch (e) { fine(); throw e; }
      if (r && typeof r.then === 'function') r.then(fine, fine); else fine();
      return r;
    };
  }

  // Premuta nella barra: passa un id del registro.
  function runIconAction(iconId) {
    if (IS_SUBFRAME) return;
    // Il testo comparso senza toccare la pagina (una fisarmonica che si apre da sé) si ricontrolla qui: dal menu lo
    // faceva il menu stesso, entrando nella pagina.
    Translate.ricontrolla?.();
    const entry = registro()[String(iconId || '')];
    if (entry && typeof entry.onClick === 'function') entry.onClick();
  }

  // Come si chiamano adesso, su questa pagina, le sue azioni che stanno nella barra laterale («Traduci» o
  // «Mostra originale»): la barra le mostra con questo nome e questa icona.
  function statoPerBarra(ids) {
    if (IS_SUBFRAME) return [];
    Translate.ricontrolla?.();
    const reg = registro();
    return (Array.isArray(ids) ? ids : []).map(String)
      .filter((id) => Disp.noto(id) && Disp.ICONE[id].tipo === 'pagina' && reg[id])
      .map((id) => ({ id, etichetta: String(reg[id].label || ''), icona: reg[id].iconName || Disp.ICONE[id].icona, inCorso: reg[id].inCorso === true }));
  }

  // ── la disposizione: la scrive il main, uno solo (#871) ───────────────────
  let layout = null;
  const disposizione = () => layout || Disp.DEFAULT;
  function setLayout(v) {
    if (!Disp.valida(v)) return false;
    layout = Disp.migra(v).layout;
    riordinata = null;
    return true;
  }
  // L'ordine ricalcolato dall'uso a menu aperto (#2556): le icone non si spostano sotto il puntatore, vale dal prossimo.
  let riordinata = null;
  function loadIconLayout() {
    manda({ type: MSG.ICON_LAYOUT_GET }).then((r) => { if (r && r.ok && setLayout(r.layout)) ridisegna(); });
  }

  // Cambiata altrove (un'altra scheda, la barra, la chat, un annullo): il menu aperto si ridisegna. Un'icona della
  // finestra appena arrivata nella fila ha l'aspetto solo dal main: si richiede, o la fila la perde (#1434.2).
  function layoutCambiato(v, { ordine = false } = {}) {
    if (ordine && aperta && Menu.isOpen?.()) { riordinata = v; return; }
    if (!setLayout(v)) return;
    ridisegna();
    if (aperta) ridisegnaFinestra();
  }

  // Il gesto si vede subito qui, poi vale quello che il main ha scritto. `source` 'bar': arriva dalla barra laterale.
  function applyIconDrop({ id, source, target, beforeId, scambiaCon }) {
    if (!id || !Disp.ammessa(id, target)) return;
    const dove = { id, target, beforeId: beforeId || null, ...(scambiaCon ? { scambiaCon } : {}) };
    const locale = Disp.applicaPosa(disposizione(), dove);
    if (locale) layout = locale;
    ridisegna();
    if (Disp.ICONE[id]?.tipo === 'finestra') ridisegnaFinestra();
    manda({ type: MSG.ICON_LAYOUT_DROP, ...dove, source: source === 'bar' ? 'bar' : 'menu' })
      .then((r) => { if (r && r.ok) layoutCambiato(r.layout); });
  }

  // ── la fila del tasto destro (#1434) ──────────────────────────────────────
  // Quella del menu aperto: il contesto e chi esegue le sue azioni, per ridisegnarla dopo un trascinamento.
  let aperta = null;

  // ── Il menu a icone (#2555): un'icona per verbo, costruita dall'elenco unico ─────────────────────────────────────
  // Per un verbo l'elemento sotto il mouse può offrire più oggetti (`su`: { <oggetto>: { onClick, label?, bersaglio? } }):
  // il clic agisce sul primo nell'ordine dell'elenco, gli altri sono le varianti nel menu dell'icona.
  const ICONA_PX = () => (aperta && aperta.aspetto && aperta.aspetto.icona) || global.SN_CONST?.opzioniMenuIcone?.({})?.icona;
  const fraseOggetto = (o) => (aperta && aperta.oggetti && aperta.oggetti[o]) || Disp.OGGETTI[o] || '';
  const nomeConOggetto = (nome, oggetto) => [nome, oggetto].filter(Boolean).join(' ');

  // Le scelte di un verbo per gli oggetti che ha qui, in ordine. Un'azione con un solo `onClick` agisce sul primo
  // oggetto dell'elenco.
  function scelteDi(a, oggetti) {
    const su = a && a.su && typeof a.su === 'object' ? a.su : null;
    if (!su) return a && typeof a.onClick === 'function' ? [{ oggetto: oggetti[0] || 'elemento', ...a }] : [];
    const ordine = [...oggetti, ...Object.keys(su).filter((o) => !oggetti.includes(o))];
    return ordine.filter((o) => su[o] && typeof su[o].onClick === 'function').map((o) => ({ ...a, su: undefined, oggetto: o, ...su[o] }));
  }

  // La voce per `id`, o null se qui non si può fare: l'azione manca a questo elemento, o è un'icona della pagina
  // dentro un riquadro incorporato.
  function voce(id, azioni, regPagina, regFinestra) {
    const I = (name) => global.SN_ICONS[name](ICONA_PX());
    const d = Disp.descrizione(id);
    if (!d) return null;
    if (d.tipo === 'contesto') {
      const scelte = scelteDi(azioni[d.azione], d.oggetti);
      if (!scelte.length) return null;
      const [a, ...altre] = scelte;
      const icona = a.icona && typeof global.SN_ICONS[a.icona] === 'function' ? a.icona : d.icona;
      const nome = a.nome || d.nome;
      const oggetto = a.fraseOggetto || fraseOggetto(a.oggetto);
      // `verbo` è l'azione dell'elenco; `azione` quella del catalogo delle capacità, che il menu misura (#1461).
      const v = {
        id, verbo: d.azione, icon: I(icona), nome, oggetto, oggettoChiave: a.oggetto, tasto: Disp.VERBI[d.azione]?.tasto || '',
        label: a.label || nomeConOggetto(nome, oggetto), onClick: a.onClick, tieneAperto: !!a.tieneAperto,
        disabled: !!a.disabled, draggable: true, bloccata: Disp.bloccata(disposizione(), id), bersaglio: a.bersaglio || bersaglioDi(a.oggetto),
      };
      if (typeof a.azione === 'string' && a.azione) v.azione = a.azione;
      if (typeof a.acceso === 'boolean') v.acceso = a.acceso;
      if (a.inCorso) v.inCorso = true;
      if (a.valore) v.valore = a.valore;
      if (a.iconaImg) v.iconaImg = a.iconaImg;
      if (a.cronologia) v.cronologia = a.cronologia;
      if (a.tasti) v.tasti = String(a.tasti);
      if (a.nota) v.nota = String(a.nota);
      if (a.schedaNuova) v.schedaNuova = true;
      if (altre.length) {
        v.varianti = altre.map((x) => ({
          label: x.label || nomeConOggetto(nome, x.fraseOggetto || fraseOggetto(x.oggetto)),
          onClick: x.onClick, bersaglio: x.bersaglio || bersaglioDi(x.oggetto), disabled: !!x.disabled, schedaNuova: !!x.schedaNuova,
          ...(typeof x.azione === 'string' && x.azione ? { azione: x.azione } : {}),
        }));
      }
      if (Array.isArray(a.varianti)) v.varianti = [...(v.varianti || []), ...a.varianti];
      const copie = scelte.filter((x) => x.copia).map((x) => ({
        ...x.copia, copiaDi: x.oggetto, bersaglio: x.bersaglio || bersaglioDi(x.oggetto), ...(x.azione ? { azione: x.azione } : {}),
      }));
      if (copie.length) v.varianti = [...(v.varianti || []), ...copie];
      return v;
    }
    if (IS_SUBFRAME) return null;
    const r = d.tipo === 'pagina' ? regPagina[id] : regFinestra[id];
    if (!r) return null;
    const { nome, tasto } = Disp.voceDellIcona(id, r.label);
    return { ...r, nome, tasto, draggable: true, bloccata: Disp.bloccata(disposizione(), id), schedaNuova: id === 'newTab' };
  }

  const bersaglioDi = (oggetto) => (aperta && aperta.bersagli && aperta.bersagli[oggetto]) || null;

  // Le voci date come testo da una pagina di Filo (il messaggio della chat, una riga della home): il verbo dalla loro
  // etichetta, e quelle con lo stesso disegno un'icona sola (Disp.unDisegnoUnIcona, come la finestra). Una voce che nessun verbo riconosce
  // resta un'icona generica col suo nome: la sentinella tiene riconosciute quelle che il codice scrive.
  const scritta = (x) => Disp.voceScritta({ label: x.label, verbo: x.verbo, oggetto: x.oggetto });
  const disegnoScritta = (x) => (x.icona && global.SN_ICONS[x.icona] ? x.icona : (scritta(x) || {}).icona || '');
  function vociScritte(lista) {
    const I = (name) => global.SN_ICONS[name](ICONA_PX());
    // Una voce che nessun verbo riconosce tiene l'icona che la pagina le ha dato, alla misura del menu: quella generica
    // dell'elenco, uguale per tutte, resta a chi non ne porta una (la sentinella vuole riconosciute quelle del codice).
    const iconaPropria = (x) => {
      if (x.icona && global.SN_ICONS[x.icona]) return I(x.icona);
      const s = typeof x.icon === 'string' ? x.icon.trim() : '';
      if (!/^<svg[\s>]/i.test(s)) return I('list');
      const px = ICONA_PX();
      if (!px) return s;
      return s.replace(/^<svg([^>]*)>/i, (m, attr) => `<svg${attr.replace(/\s(width|height)="[^"]*"/gi, '')} width="${px}" height="${px}">`);
    };
    const disegno = disegnoScritta;
    const valide = (Array.isArray(lista) ? lista : []).filter((x) => x && typeof x.onClick === 'function' && x.label);
    // Il clic all'oggetto più stretto: l'etichetta di una fonte prima del messaggio che la contiene.
    return Disp.unDisegnoUnIcona(valide, { disegno, area: (x) => area(x.bersaglio) }).map(({ prima: a, altre }) => {
      const s = scritta(a);
      const misura = (x) => (typeof x.azione === 'string' && x.azione ? { azione: x.azione } : {});
      return {
        id: '', verbo: s ? s.verbo : '', icon: s ? I(disegno(a)) : iconaPropria(a),
        nome: s ? s.nome : a.label, oggetto: s ? s.oggetto : '', tasto: s ? s.tasto : '', label: a.label, onClick: a.onClick, tieneAperto: a.tieneAperto === true,
        disabled: !!a.disabled, bersaglio: a.bersaglio || null, draggable: false, ...misura(a),
        ...(a.tasti ? { tasti: String(a.tasti) } : {}),
        ...(a.nota ? { nota: String(a.nota) } : {}),
        ...(altre.length ? { varianti: altre.map((x) => ({ label: x.label, onClick: x.onClick, bersaglio: x.bersaglio || null, disabled: !!x.disabled, ...misura(x) })) } : {}),
      };
    });
  }

  // Un verbo che c'è già nella griglia diventa un'icona sola con la voce scritta. Il clic va all'oggetto più stretto:
  // la selezione, o l'elemento della griglia se la voce scritta agisce su chi lo contiene («Copia il messaggio» sotto
  // «Copia immagine»). Se la voce della pagina di Filo nomina come suo lo stesso elemento lo conosce meglio dell'azione
  // generica («Riapri la pagina» del filo, non il collegamento nudo): prende lei il clic e il suo posto fra le voci
  // scritte, che vengono prima, e l'azione generica passa fra le varianti.
  const area = (rr) => (Array.isArray(rr) ? rr.reduce((n, r) => n + (Number(r && r.w) || 0) * (Number(r && r.h) || 0), 0) : 0);
  function unisci(scritte, inFila, inAltro) {
    const tutte = [...inFila, ...inAltro];
    const restano = [];
    const misura = (x) => (x.azione ? { azione: x.azione } : {});
    for (const s of scritte) {
      const stessa = s.verbo && tutte.find((v) => v.verbo === s.verbo);
      if (!stessa) { restano.push(s); continue; }
      const scritta = { label: s.label, onClick: s.onClick, bersaglio: s.bersaglio, ...misura(s) };
      // La pagina ha già la sua voce che copia quell'indirizzo: due sarebbero la stessa cosa.
      if (s.verbo === 'share' && /^copia\s/i.test(s.label) && stessa.varianti) stessa.varianti = stessa.varianti.filter((x) => x.copiaDi !== 'link');
      // Un'azione su tutto l'elemento senza contorno («Chiedi a Filo» generico): la voce che la pagina scrive per il suo
      // elemento sa di cosa chiedere, e prende lei il clic.
      const suTutto = stessa.oggettoChiave === 'elemento' && !(area(stessa.bersaglio) > 0);
      if (!suTutto && (stessa.oggettoChiave === 'selezione' || stessa.valore || stessa.cronologia || typeof stessa.acceso === 'boolean'
        || !(area(s.bersaglio) > 0 && area(s.bersaglio) <= area(stessa.bersaglio) * 1.05))) {
        stessa.varianti = [...(stessa.varianti || []), scritta, ...(s.varianti || [])];
        continue;
      }
      const generica = { label: stessa.label, onClick: stessa.onClick, bersaglio: stessa.bersaglio, disabled: !!stessa.disabled, schedaNuova: !!stessa.schedaNuova, ...misura(stessa) };
      for (const lista of [inFila, inAltro]) { const i = lista.indexOf(stessa); if (i >= 0) lista.splice(i, 1); }
      // Il nome è di chi prende il clic: «Condividi» su un'icona che copia mentirebbe (#3069.2).
      restano.push({
        ...stessa, ...scritta, ...(s.azione ? {} : { azione: undefined }), nome: s.nome, oggetto: s.oggetto || '', oggettoChiave: 'scritta',
        disabled: !!s.disabled, tieneAperto: false, schedaNuova: false, tasti: s.tasti || '', nota: s.nota || '', varianti: [generica, ...(stessa.varianti || []), ...(s.varianti || [])],
      });
    }
    return restano;
  }

  function costruisci() {
    if (!aperta) return null;
    const { contesto, azioni } = aperta;
    const regPagina = registro();
    const regFinestra = registroFinestra();
    const { fila: ids, altro } = aperta.soloScritte ? { fila: [], altro: [] } : Disp.filaDi(disposizione(), contesto);
    const voci = (lista) => lista.map((id) => voce(id, azioni, regPagina, regFinestra)).filter(Boolean);
    const inFila = voci(ids);
    const inAltro = voci(altro);
    const scritte = unisci(vociScritte(aperta.scritte), inFila, inAltro);
    const griglia = [...scritte, ...inFila];
    Disp.tastiUnici([...griglia, ...inAltro]);
    const items = [...griglia, {
      kind: 'overflow',
      icon: global.SN_ICONS.plus(16),
      label: I18n.t('menu_overflow'),
      nome: I18n.t('menu_overflow'),
      labelAperto: I18n.t('menu_overflow_aperto'),
    }];
    return { items, inAltro, vuota: !griglia.length && !inAltro.length };
  }

  // La griglia per il menu che si sta aprendo. `azioni`: { <azione>: { onClick | su, label?, nome?, icona?, tieneAperto?,
  // disabled?, acceso?, valore?, iconaImg? } }, quelle che l'elemento sotto il mouse permette; `icona` e `nome` dicono lo
  // stato (Riproduci o Pausa), `acceso` uno stato acceso (Grassetto, l'audio), `valore` un'azione col valore come icona.
  // `opzioni`: { bersagli: { <oggetto>: [rect] }, oggetti: { <oggetto>: frase }, scritte: [voci delle pagine di Filo],
  // aspetto: { icona, colonne }, oggetto: la frase della riga del nome a riposo, rifai: () => azioni }.
  function fila(contesto, azioni = {}, opzioni = {}) {
    if (!Object.prototype.hasOwnProperty.call(Disp.CONTESTI, contesto)) { aperta = null; return null; }
    const o = opzioni && typeof opzioni === 'object' ? opzioni : {};
    if (riordinata) setLayout(riordinata);
    // `rifai`: come rifare le azioni quando lo stato dell'elemento cambia a menu aperto (la velocità girata con la rotella).
    rifacitore = typeof o.rifai === 'function' ? o.rifai : null;
    aperta = {
      contesto, azioni: azioni || {}, bersagli: o.bersagli || {}, oggetti: o.oggetti || {}, scritte: o.scritte || [],
      aspetto: o.aspetto || {}, soloScritte: o.soloScritte === true,
    };
    const c = costruisci();
    return {
      type: 'row',
      contesto,
      dropTarget: aperta.soloScritte ? '' : Disp.zonaFila(contesto),
      onDrop: (e) => applyIconDrop(e),
      items: c.items,
      altro: { items: c.inAltro, dropTarget: aperta.soloScritte ? '' : Disp.zonaAltro(contesto), onDrop: (e) => applyIconDrop(e) },
      aspetto: aperta.aspetto,
      oggetto: String(o.oggetto || ''),
      vuota: c.vuota,
      chiedi: deps.chiedi?.() || null,
      sfondo: String(o.sfondo || ''),
    };
  }

  // Sul posto, senza chiudere il menu: chi riordina continua a riordinare. Serve anche quando cambia lo stato che
  // decide il NOME di un'icona mentre il menu è sotto gli occhi (lo schermo intero spento da un'altra strada, #514), o
  // il valore girato con la rotella. `azioni` nuove, se lo stato dell'elemento è cambiato.
  let rifacitore = null;
  function ridisegna(azioni) {
    if (!aperta || !Menu.isOpen?.()) return;
    if (!azioni && rifacitore) { try { azioni = rifacitore(); } catch (_) { azioni = null; } }
    if (azioni && typeof azioni === 'object') aperta.azioni = azioni;
    const c = costruisci();
    if (!c) return;
    try { Menu.refreshIconRow?.(c.items, { vuota: c.vuota, altro: c.inAltro }); } catch (_) {}
  }

  // ── la barra laterale, terza zona (#871) ─────────────────────────────────
  // Solo nel frame principale: le coordinate di un riquadro non sono quelle della barra. Il gesto sta in menu.js.
  if (!IS_SUBFRAME) Menu.setPonteBarra?.((dati) => manda({ type: MSG.BARRA_TRASCINA, ...dati }));

  // Un'icona portata fuori dalla barra sopra questa pagina: se il menu è aperto ci cade dentro.
  function dallaBarra(msg) {
    if (IS_SUBFRAME || !msg) return;
    const id = String(msg.id || '');
    if (!Disp.noto(id)) return;
    const d = Disp.ICONE[id];
    const entry = d.tipo === 'pagina' ? registro()[id] : registroFinestra()[id];
    Menu.trascinaDaFuori?.({
      fase: String(msg.fase || ''), id,
      x: Number(msg.x) || 0, y: Number(msg.y) || 0,
      icon: entry ? entry.icon : global.SN_ICONS?.[d.icona]?.(18) || '',
    });
  }

  function init(d) { deps = { ...deps, ...d }; }

  // ── Ogni menu del tasto destro è a icone (#2555) ────────────────────────────────────────────────────────────────
  // Una voce scritta rimasta fuori dalla griglia (il menu di un avviso, di un file trovato dall'Aiuto, il correttore)
  // ci entra per il suo verbo; restano testo solo le spiegazioni, le proposte e i dati (`dato: true`).
  // I separatori rimasti senza voce accanto li nasconde il menu disegnato (separatoriFraVoci in menu.js), non questo elenco.
  const azioneScritta = (x) => !!x && (x.type === 'item' || !x.type) && !!x.label && typeof x.onClick === 'function' && !x.dato;
  function aIcone(items) {
    const lista = Array.isArray(items) ? items.filter(Boolean) : [];
    const scritte = lista.filter(azioneScritta);
    if (!scritte.length) return lista;
    const resto = lista.filter((x) => !azioneScritta(x));
    const riga = resto.find((x) => x.type === 'row');
    if (riga && aperta) {
      aperta.scritte = [...aperta.scritte, ...scritte];
      const c = costruisci();
      Object.assign(riga, { items: c.items, altro: { ...(riga.altro || {}), items: c.inAltro }, vuota: c.vuota });
      return resto;
    }
    return [fila('pagina', {}, { scritte, soloScritte: true, aspetto: deps.aspetto?.() || {} }), ...resto];
  }

  // Il menu proprio di una pagina di Filo, a icone come quello del tasto destro (#2555): `voci` [{ label, onClick,
  // verbo?, icona?, disabled?, bersaglio?, tasti? (la combinazione, accanto al nome), nota? (una frase, intera sotto il
  // menu) }], `elemento` quello su cui agisce, contornato passando sulle icone e sbiadito da quelle che lo tolgono: chi
  // apre un menu su una cosa lo passa sempre (tests/unit/menuPaginaFiloBersaglio.test.mjs).
  // `sopra`: aperto da dentro un riquadro di Filo che sta già in cima (la spiegazione di una parola), il menu va sopra.
  // `pari`: le voci agiscono tutte sulla stessa cosa, quindi due con lo stesso disegno sono due scelte diverse: restano
  // scritte una sotto l'altra invece di finire sotto un'icona sola (patterns/il-tasto-destro-e-a-icone.md).
  function apriVoci({ x, y, voci, elemento = null, oggetto = '', spiegazione = '', alChiudere, sopra = false, pari = false } = {}) {
    let bersaglio = null;
    try {
      const r = elemento && elemento.getBoundingClientRect ? elemento.getBoundingClientRect() : null;
      if (r && r.width > 0 && r.height > 0) bersaglio = [{ x: r.left, y: r.top, w: r.width, h: r.height }];
    } catch (_) {}
    const tutte = (Array.isArray(voci) ? voci : []).filter(azioneScritta).map((v) => ({ bersaglio, ...v }));
    if (!tutte.length) return false;
    const gemelle = new Set(pari ? Disp.unDisegnoUnIcona(tutte, { disegno: disegnoScritta }).filter((g) => g.altre.length)
      .flatMap((g) => [g.prima, ...g.altre]) : []);
    const scritte = tutte.filter((v) => !gemelle.has(v));
    const righe = tutte.filter((v) => gemelle.has(v)).map((v) => ({ type: 'item', dato: true, label: v.label, onClick: v.onClick, disabled: !!v.disabled }));
    const sfondo = bersaglio ? global.SN_PAGE_COLOR?.coloreSotto(elemento, { fuori: true }) : '';
    const griglia = scritte.length ? fila('pagina', {}, { scritte, soloScritte: true, oggetto, sfondo, aspetto: deps.aspetto?.() || {} }) : null;
    if (sopra && griglia) griglia.sopra = true;
    // `spiegazione`: una riga che spiega, sotto la griglia, come le spiegazioni del tasto destro.
    Menu.open({ x, y, alChiudere, items: [...(griglia ? [griglia] : []), ...righe, ...(spiegazione ? [{ type: 'inline', content: String(spiegazione) }] : [])] });
    return true;
  }
  // Una combinazione di tasti (#2556) vuole le voci del menu che si aprirebbe, senza aprirlo: il prossimo `open` va a lei.
  // `fn(null)` se non arriva entro `ms`; `cattura(null)` rinuncia.
  let inCattura = null;
  function cattura(fn, ms) {
    const prima = inCattura;
    inCattura = null;
    if (prima) { clearTimeout(prima.timer); prima.fn(null); }
    if (typeof fn !== 'function') return;
    const c = { fn };
    c.timer = setTimeout(() => { if (inCattura === c) cattura(null); }, ms);
    inCattura = c;
  }
  {
    const apriPrima = Menu.open;
    Menu.open = (o) => {
      const v = o && Array.isArray(o.items) ? { ...o, items: aIcone(o.items) } : o;
      if (!inCattura) { apriPrima(v); return; }
      const c = inCattura;
      inCattura = null;
      clearTimeout(c.timer);
      c.fn(v);
    };
  }

  // Lo stato delle icone della finestra è cambiato col menu aperto (lo schermo intero spento da un'altra strada, #514).
  function ridisegnaFinestra() {
    chiediFinestra().then(() => ridisegna(), () => ridisegna());
  }

  loadIconLayout();

  global.SN_MENU_ICONS = {
    init, fila, runIconAction, statoPerBarra, layoutCambiato, dallaBarra, aggiorna: () => ridisegna(), apriVoci,
    prepara: chiediFinestra, cattura, raccoglie: () => !!inCattura,
    redrawIconRows: ridisegnaFinestra,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
