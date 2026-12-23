// Handler di dominio: pagine salvate ("salva per dopo") e le loro tolte di recente.
// Elenco, tolte e miniature le leggono e le cambiano solo le pagine di Filo (#589.12); sentinella:
// tests/unit/pagineSalvateVersoSiti.test.mjs.

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const SavedPages = globalThis.SN_SAVED_PAGES;
  const { dallaScheda } = require('../miniature');
  const { isFilo } = require('../impostazioniPerOrigine');

  const soloFilo = (type, fn) => on(type, (msg, sender, origin) => (
    isFilo(origin) ? fn(msg, sender, origin) : { ok: false, error: 'forbidden' }));
  // A un sito torna solo ciò che il content script usa: la voce con lo stesso indirizzo può essere già salvata da un altro sito.
  const voceVerso = (entry, origin) => (!entry || isFilo(origin) ? entry : { id: entry.id });

  const schedaDi = (sender) => sender?.win?._filoTabs?.tabs?.find((t) => t.id === sender?.tab?.id) || null;
  const origineDi = (u) => { try { return new URL(String(u || '')).origin; } catch (_) { return ''; } };
  const { daUnSito } = require('./origine');
  // La miniatura è la foto della pagina che chiede: un sito la mette solo sulle voci che ha appena salvato lui, del suo
  // stesso indirizzo d'origine (#1527).
  const ricordaVoce = (sender, entry) => {
    const wc = sender && sender.wc;
    if (!wc || !entry || !origineDi(sender.url) || origineDi(entry.url) !== origineDi(sender.url)) return;
    const voci = wc._filoVociSalvate || (wc._filoVociSalvate = new Set());
    voci.add(`${entry.id}|${origineDi(sender.url)}`);
    if (voci.size > 50) voci.delete(voci.values().next().value);
  };
  const vocePropria = (sender, id) => Boolean(sender && sender.wc && sender.wc._filoVociSalvate
    && sender.wc._filoVociSalvate.has(`${id}|${origineDi(sender.url)}`));

  // L'icona è quella che la scheda ha già scaricato con la sua sessione (#1273): l'indirizzo che manda la pagina non si segue,
  // e senza copia vale quello che la scheda ha visto dichiarare (#1273.11).
  // Senza mittente chiama il main stesso (la scorciatoia), che icona e proxy della scheda li passa già: handleMessage gli
  // dà `{}`, che qui non è una scheda.
  // Da una scheda col proxy la voce lo ricorda: un'icona mancante non si chiederà fuori dal proxy.
  on(MSG.SAVE_PAGE, async (msg, sender, origin) => {
    const page = { ...(msg.page || {}) };
    let proxy = msg.proxy || null;
    if (sender && Object.keys(sender).length) {
      const tab = schedaDi(sender);
      page.favicon = tab && tab.favicon && tab._origineIcona === origineDi(page.url) ? tab.favicon : '';
      page.faviconDaChiedere = page.favicon ? '' : require('../iconeVecchie').dichiarataDa(tab, page.url);
      proxy = tab ? tab.proxy : null;
    }
    const entry = await SavedPages.save(page, { proxy, daUnSito: daUnSito(origin, sender) });
    ricordaVoce(sender, entry);
    return { ok: true, entry: voceVerso(entry, origin) };
  });

  // Un link non ha una scheda che ne abbia scaricato l'icona: la chiede una volta il riordino delle icone, se la scheda
  // da cui lo salvi non passa da un proxy.
  // Ciò che non è un indirizzo non entra in lista, da qualunque pagina arrivi (#454).
  on(MSG.SAVE_LINK, async (msg, sender, origin) => {
    if (!globalThis.SN_URL_NAV) require('../../../shared/urlNav.js');
    if (!globalThis.SN_URL_NAV.isShareableAddress(msg.url)) return { ok: false, error: 'not_an_address' };
    const tab = schedaDi(sender);
    const entry = await SavedPages.save({ url: msg.url, title: msg.title }, { proxy: tab ? tab.proxy : null, daUnSito: daUnSito(origin, sender) });
    ricordaVoce(sender, entry);
    return { ok: true, entry: voceVerso(entry, origin) };
  });

  soloFilo(MSG.GET_SAVED_PAGES, async () => ({ ok: true, pages: await SavedPages.list() }));

  soloFilo(MSG.REMOVE_SAVED_PAGE, async (msg) => ({ ok: true, pages: await SavedPages.remove(msg.id) }));

  soloFilo(MSG.GET_PAGINE_TOLTE, async () => ({ ok: true, tolte: await SavedPages.listaTolte() }));

  // `gia`: era già tornata in lista (risalvata, o rimessa da un'altra finestra): l'utente l'ha dove la voleva.
  // `sparita`: non c'è più da nessuna parte, e il bottone lo dice invece di far riprovare.
  soloFilo(MSG.RESTORE_SAVED_PAGE, async (msg) => {
    const { pages, entry, gia, sparita } = await SavedPages.rimetti(msg.id, { url: typeof msg.url === 'string' ? msg.url : '' });
    return { ok: !!entry || !!gia, pages, ...(gia ? { gia: true } : {}), ...(sparita ? { sparita: true } : {}) };
  });

  soloFilo(MSG.DIMENTICA_PAGINA_TOLTA, async (msg) => SavedPages.dimentica(msg.id));

  soloFilo(MSG.CONSUME_SAVED_PAGE, async (msg) => ({ ok: true, pages: await SavedPages.consume(msg.id) }));

  // Il bottone di una pagina salvata in chat (#845): l'indirizzo è quello in elenco, non uno che manda la pagina.
  soloFilo(MSG.APRI_PAGINA_SALVATA, async (msg, sender) => {
    const r = await ctx.apriPaginaSalvata(msg.id, { sender, tieni: msg.tieni === true, confermato: msg.confermato === true });
    return r.ok ? { ok: true, tolta: r.tolta } : { ok: false, ...(r.conferma ? { conferma: r.conferma, parti: r.parti } : {}), ...(r.frase ? { frase: r.frase } : {}) };
  });

  // La miniatura la scatta il main dalla scheda di chi la chiede: un'immagine mandata dalla pagina qui non si decodifica (#839).
  on(MSG.SET_SAVED_PAGE_THUMB, async (msg, sender, origin) => {
    const tab = sender?.win?._filoTabs?.tabs?.find((t) => t.id === sender?.tab?.id);
    if (!tab || !msg?.id) return { ok: false };
    if (daUnSito(origin, sender) && !vocePropria(sender, msg.id)) return { ok: false, code: 'forbidden', error: 'forbidden' };
    const thumbnail = await dallaScheda(tab.view.webContents);
    const entry = thumbnail ? await SavedPages.setThumbnail(msg.id, thumbnail) : null;
    return { ok: !!entry, entry: voceVerso(entry, origin) };
  });

  on(MSG.SHORTCUT_RECEIPT, async (msg, sender) => ({
    ok: require('../../shortcuts').riceviRicevuta(msg.ricevuta, sender?.tab?.id, msg.presa, msg.avanti === true),
  }));

  // Solo il documento principale di una scheda: un riquadro incorporato non decide dove sta la pila (#1288).
  on(MSG.AVVISI_ZONE, async (msg, sender) => {
    const wc = sender?.wc;
    const avvisi = sender?.win?._filoTabs?.avvisi;
    if (!wc || !avvisi || !sender.tab || (sender.frame && wc.mainFrame && sender.frame.frameTreeNodeId !== wc.mainFrame.frameTreeNodeId)) return { ok: false };
    return { ok: avvisi.zoneDellaPagina(wc, msg && msg.zone, sender.strato || null) };
  });

  // #1453.1 — il menu aperto in un riquadro incorporato: lo sanno solo i documenti che lo contengono, risalendo dal suo.
  on(MSG.MENU_IN_UN_RIQUADRO, async (msg, sender) => {
    const frame = sender?.frame;
    if (!sender?.wc || !sender.tab || !frame || !frame.parent) return { ok: false };
    const aperto = !!(msg && msg.aperto === true);
    for (let su = frame.parent; su; su = su.parent) {
      try { su.send('filo:broadcast', { type: MSG.MENU_IN_UN_RIQUADRO, aperto }); } catch (_) {}
    }
    return { ok: true };
  });
};
