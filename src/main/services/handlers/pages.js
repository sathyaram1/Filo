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

  // L'icona è quella che la scheda ha già scaricato con la sua sessione (#1273): l'indirizzo che manda la pagina non si segue.
  // Senza mittente chiama il main stesso (la scorciatoia), che icona e proxy della scheda li passa già.
  // Da una scheda col proxy la voce lo ricorda: un'icona mancante non si chiederà fuori dal proxy.
  on(MSG.SAVE_PAGE, async (msg, sender, origin) => {
    const page = { ...(msg.page || {}) };
    let proxy = msg.proxy || null;
    if (sender) {
      const tab = schedaDi(sender);
      page.favicon = tab && tab.favicon && tab._origineIcona === origineDi(page.url) ? tab.favicon : '';
      proxy = tab ? tab.proxy : null;
    }
    const entry = await SavedPages.save(page, { proxy });
    return { ok: true, entry: voceVerso(entry, origin) };
  });

  // Un link non ha una scheda che ne abbia scaricato l'icona: la chiede una volta il riordino delle icone, se la scheda
  // da cui lo salvi non passa da un proxy.
  on(MSG.SAVE_LINK, async (msg, sender, origin) => {
    const tab = schedaDi(sender);
    const entry = await SavedPages.save({ url: msg.url, title: msg.title }, { proxy: tab ? tab.proxy : null });
    return { ok: true, entry: voceVerso(entry, origin) };
  });

  soloFilo(MSG.GET_SAVED_PAGES, async () => ({ ok: true, pages: await SavedPages.list() }));

  soloFilo(MSG.REMOVE_SAVED_PAGE, async (msg) => ({ ok: true, pages: await SavedPages.remove(msg.id) }));

  soloFilo(MSG.GET_PAGINE_TOLTE, async () => ({ ok: true, tolte: await SavedPages.listaTolte() }));

  // `gia`: era già tornata in lista (risalvata, o rimessa da un'altra finestra): l'utente l'ha dove la voleva.
  soloFilo(MSG.RESTORE_SAVED_PAGE, async (msg) => {
    const { pages, entry, gia } = await SavedPages.rimetti(msg.id);
    return { ok: !!entry || !!gia, pages, ...(gia ? { gia: true } : {}) };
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

  // Sopra un <video> o un riquadro a schermo intero la pagina mostra la pila ma non le dà i clic (#1719): la conferma va
  // nella pila della finestra, sopra la scheda, con la stessa durata e la stessa strada verso la lista.
  on(MSG.CONFERMA_SALVATA_IN_FINESTRA, async (msg, sender) => {
    const win = sender?.win;
    const e = msg && msg.entry;
    const id = e && typeof e.id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(e.id) ? e.id : null;
    if (!win || win.isDestroyed() || !sender.tab || !id) return { ok: false };
    const I18n = globalThis.SN_I18N;
    const categoria = typeof e.category === 'string' && e.category.trim() ? e.category.trim().slice(0, 120) : I18n.t('category_default');
    try {
      win.webContents.send('shell:toast', {
        text: I18n.t('toast_saved', categoria),
        opts: { durationSec: 4, unica: 'salvata-per-dopo', tipo: 'salvata_per_dopo', actions: [{ label: I18n.t('toast_saved_open'), apriLista: id }] },
      });
    } catch (_) { return { ok: false }; }
    return { ok: true };
  });
};
