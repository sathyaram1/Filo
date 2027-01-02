// Handler di dominio: ciclo di vita dei tab via shim chrome.tabs, segnali
// colore/attività dal content script, triage manuale e schede archiviate.

const { soloFilo, filoNegatoAllaPagina } = require('./origine');
const { daArchivio, riapribile } = require('../../tabs/schedeChiuse');
const { LIMITE_CORPO } = require('../testoInviato');

module.exports = function register(on, ctx) {
  const { MSG, winOf, searchArchivedTabs, archivioDaCancellare, contattabilePrimaDelClic } = ctx;
  const ArchivedTabs = globalThis.SN_ARCHIVED_TABS;

  on('_tabs:create', async (msg, sender, origin) => {
    const win = winOf(sender);
    if (!win || !win._filoTabs) return { ok: false };
    // chrome.tabs.create c'è anche nei content script dei siti.
    if (filoNegatoAllaPagina(msg.url, sender, origin)) return { ok: false, code: 'forbidden' };
    const id = win._filoTabs.openTab(msg.url || 'filo://newtab/');
    return { ok: true, id };
  });

  // Chiude QUALSIASI scheda per id: un sito non ha mai motivo di chiudere quelle degli altri (la propria passa da CLOSE_TAB).
  on('_tabs:remove', soloFilo(async (msg, sender) => {
    const win = winOf(sender);
    if (win && win._filoTabs) win._filoTabs.closeTab(msg.id);
    return { ok: true };
  }));

  on(MSG.TAB_DOMINANT_COLOR, async (msg, sender) => {
    // Colore dominante campionato dalla pagina → tinge la tab attiva (§1.1).
    const win = winOf(sender);
    if (win && win._filoTabs && sender?.tab?.id) {
      win._filoTabs.setTabColor(sender.tab.id, msg.color || null);
    }
    return { ok: true };
  });

  // «Incolla» di Filo legge qui, e il sito resta senza permesso; chi può chiederlo lo decide appuntiDaiSiti.js (#1056).
  on(MSG.APPUNTI_DI_FILO, async (msg, sender, origin) => {
    if (!sender || !sender.tab || !sender.wc) return { ok: false };
    const A = require('../appuntiDaiSiti');
    if (!A.appuntiDiSistemaLeggibili(sender, origin)) return { ok: false, code: 'forbidden', error: 'forbidden' };
    return { ok: true, ...(await require('../copiaUnica').perIncollare(msg || {}, winOf(sender) || null)) };
  });

  // Le scelte ricordate stanno solo nelle pagine di Filo: un sito non le legge e non le cambia.
  on(MSG.PERMESSI_SITI_GET, soloFilo(async () => ({ ok: true, scelte: require('../permessiPagine').scelteRicordate() })));
  on(MSG.PERMESSI_SITI_TOGLI, soloFilo(async (msg) => ({
    ok: require('../permessiPagine').togliScelta(String((msg && msg.origine) || ''), String((msg && msg.parte) || '')),
  })));

  on(MSG.TAB_IN_VISTA_GET, async (msg, sender) => {
    const win = winOf(sender);
    const tabs = win && win._filoTabs;
    if (!tabs || !sender?.tab?.id) return { ok: true, inVista: true };
    // `riserva`: la home pronta per la scheda nuova (#1128), che aspetta di diventarlo.
    return { ok: true, inVista: tabs.inVista(sender.tab.id), riserva: !!sender.riserva };
  });

  const finisciFoto = (wc) => { wc.send('filo:broadcast', { type: MSG.FOTO_FINISCI }); };
  on(MSG.CASELLE_IN_SOSPESO, soloFilo(async (msg, sender) => {
    const foto = !!msg && msg.motivo === 'foto';
    if (sender && sender.wc) require('../../tabs/chiusuraConCaselle').segna(sender.wc, Boolean(msg && msg.inSospeso), ...(foto ? ['foto', finisciFoto] : []));
    return { ok: true };
  }));

  on(MSG.CASA_CASELLA, soloFilo(async (msg, sender) => {
    const win = winOf(sender);
    const tm = win && win._filoTabs;
    if (!tm) return { ok: false };
    const c = (msg && msg.casella) || {};
    // La chat accanto a una pagina non è una scheda, e la sua casella non torna.
    const tab = !sender.accanto && sender.tab && tm.tabs.find((t) => t.id === sender.tab.id);
    if (!tab) return { ok: true, casella: null };
    if (msg.leggi) return { ok: true, casella: tm.casellaDaConservare(tab) };
    tm.segnaCasella(tab, c);
    return { ok: true };
  }));

  on(MSG.TAB_IDENTITY_COLOR, async (msg, sender) => {
    // Colore identità del sito (§1.2) → cachato per dominio dal TabManager e
    // mescolato col fondo della barra nelle tab inattive.
    const win = winOf(sender);
    if (win && win._filoTabs && sender?.tab?.id) {
      win._filoTabs.setTabIdentityColor(sender.tab.id, msg.color || null);
    }
    return { ok: true };
  });

  on(MSG.RIAPRI_PULIZIA_SCHEDE, soloFilo(async (msg, sender) => {
    const win = winOf(sender);
    if (!win || !win._filoTabs || !Number.isInteger(msg && msg.pulizia)) return { ok: false, error: 'scaduta' };
    return win._filoTabs.riapriPulizia(msg.pulizia);
  }));

  // Il riordino chiude schede, le manda al modello e costa una chiamata: lo chiede solo un gesto su una pagina di Filo (#589.15).
  on(MSG.RUN_TAB_TRIAGE, soloFilo(async (msg, sender) => {
    const win = winOf(sender);
    if (win && win._filoTabs) {
      // Il bottone del riordino in chat dice `da: 'chat'`, come la stessa azione partita senza chiedere. Lo stesso
      // bottone in due home fa un riordino solo (#1685.2); non riuscito, si può riprovare.
      const res = await require('../confermeDate').unaVolta(sender, { id: msg && msg.alla, pagina: msg && msg.pagina },
        () => win._filoTabs.runAutoTriage({ trigger: 'manual', da: msg && msg.da === 'chat' ? 'chat' : '' }),
        (r) => !(r.giudizioMancato || r.giaInCorso || r.incognito));
      if (res && res.giaRisposta) return res;
      return {
        ok: true,
        archived: (res && res.archived) || 0,
        // Chi ha chiesto il riordino deve poter distinguere «non c'era niente
        // da archiviare» da «il riordino non è partito».
        giudizioMancato: !!(res && res.giudizioMancato),
        giaInCorso: !!(res && res.giaInCorso),
        incognito: !!(res && res.incognito),
        error: globalThis.SN_TAB_TRIAGE ? globalThis.SN_TAB_TRIAGE.riordinoNonRiuscito({ ...(res || {}), ok: !!res }) : '',
      };
    }
    return { ok: false, archived: 0 };
  }));

  // "/riordina" sposta tutta la striscia: stessa porta del riordino con archivio.
  on(MSG.REORDER_TABS, soloFilo(async (msg, sender) => {
    const win = winOf(sender);
    if (win && win._filoTabs) {
      const res = win._filoTabs.reorderTabs();
      return { ok: true, reordered: !!(res && res.reordered) };
    }
    return { ok: false, reordered: false };
  }));

  // Porta in primo piano una scheda già aperta, invece di aprire un doppione.
  // Solo pagine filo://: spostare il primo piano non è mai legittimo per un sito esterno.
  on(MSG.FOCUS_TAB, async (msg, sender, origin) => {
    if (!String(origin || '').startsWith('filo://')) return { ok: false };
    const id = String(msg?.id || '');
    const { BrowserWindow } = require('electron');
    // «Chi suona» (#2406) elenca le schede di tutte le finestre.
    const win = [winOf(sender), ...BrowserWindow.getAllWindows()].find((w) => w && !w.isDestroyed() && (w._filoTabs?.tabs || []).some((t) => t.id === id));
    if (!id || !win) return { ok: false };
    win._filoTabs.activate(id);
    if (win !== winOf(sender)) { if (win.isMinimized()) win.restore(); win.focus(); }
    return { ok: true };
  });

  // #2084 — una scheda trascinata sopra un riquadro incorporato in un sito: il frame di sopra dice dove, il main la porta.
  on(MSG.SCHEDA_NEL_RIQUADRO, async (msg, sender) => {
    if (!sender || sender.strato || !sender.frame) return { ok: false };
    const win = winOf(sender);
    return { ok: require('../../schedaTrascinata').nelRiquadro(win, sender.wc, sender.frame, msg) };
  });

  // #2085 — il gettone di una scheda in una chat (home, Aiuto anche nello strato sopra un sito): la carta dell'anteprima
  // sotto il gettone (sopra, dove sotto non c'è posto), e il clic che porta davanti la scheda se è ancora aperta, o ne riapre l'indirizzo.
  on(MSG.GETTONE_SCHEDA, async (msg, sender) => {
    const win = winOf(sender);
    const tm = win && win._filoTabs;
    if (!tm || !msg) return { ok: false };
    const Carta = require('../../popup-anteprima');
    if (msg.op === 'nascondi') { Carta.nascondi(win); return { ok: true }; }
    const s = globalThis.SN_SCHEDE_IN_CHAT && globalThis.SN_SCHEDE_IN_CHAT.normalizza(msg.scheda);
    if (!s) return { ok: false };
    const stessa = (t) => !!t && String(t.url || '') === s.url;
    const perId = s.id ? tm.tabs.find((t) => t.id === s.id) : null;
    const viva = (stessa(perId) ? perId : null) || tm.tabs.find(stessa) || null;
    if (msg.op === 'apri') {
      Carta.nascondi(win);
      if (viva) tm.activate(viva.id);
      else tm.openTab(s.url);
      return { ok: true, riaperta: !viva };
    }
    if (msg.op !== 'anteprima') return { ok: false };
    const r = msg.rect && typeof msg.rect === 'object' ? msg.rect : null;
    const vista = vistaDelMittente(tm, sender);
    if (!r || !vista) return { ok: false };
    const x = vista.b.x + Number(r.x) * vista.zoom;
    const y = vista.b.y + (Number(r.y) + Number(r.h)) * vista.zoom + 4;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false };
    const sopra = vista.b.y + Number(r.y) * vista.zoom - 4;
    const dati = { x, y, sopra, misura: 'media', titolo: s.titolo };
    Carta.mostra(win, viva ? { ...dati, id: viva.id } : { ...dati, id: s.id, chiusa: { titolo: s.titolo, url: s.url } });
    return { ok: true };
  });

  // La vista da cui parla una pagina, nella finestra: la scheda, o lo strato dei riquadri sopra di lei.
  function vistaDelMittente(tm, sender) {
    const wc = sender && sender.wc;
    const tab = wc && tm.tabs.find((t) => t.view && t.view.webContents === wc);
    if (!tab) return null;
    return require('../../schedaTrascinata').cornice(tm, tab, !!sender.strato);
  }

  on(MSG.TAB_ACTIVITY, async (msg, sender) => {
    // Segnali di attività della tab (§2.1) → merge sullo snapshot. L'ultima interazione no: la dice il gesto vero (ipc.js).
    // Lo strato dei riquadri parla col frame della pagina sotto: il suo documento vuoto cancellerebbe la bozza della
    // pagina (e il suo scorrimento quello di lei). Il testo di un riquadro non protegge la scheda (#824, #1832).
    if (sender && sender.strato) return { ok: true };
    const win = winOf(sender);
    if (win && win._filoTabs && sender?.tab?.id) {
      win._filoTabs.setTabActivity(sender.tab.id, {
        scrollPct: msg.scrollPct,
        mediaPct: msg.mediaPct,
        formDirty: msg.formDirty,
        impronte: msg.impronte,
        daInviare: msg.daInviare,
        invioPagina: msg.invioPagina === true,
        uscitaModulo: msg.uscitaModulo === true,
        pwPrima: msg.pwPrima === true,
        invioRiquadro: typeof msg.invioRiquadro === 'string' ? msg.invioRiquadro.slice(0, 4096) : '',
        titoloPrima: typeof msg.titoloPrima === 'string' ? msg.titoloPrima.slice(0, 512) : '',
        collegamento: typeof msg.collegamento === 'string' ? msg.collegamento.slice(0, LIMITE_CORPO) : '',
        collegamentoRespinto: typeof msg.collegamentoRespinto === 'string' ? msg.collegamentoRespinto.slice(0, LIMITE_CORPO) : '',
      }, sender.frame);
    }
    return { ok: true };
  });

  // L'archivio è la cronologia dell'utente e la cancellazione è definitiva: lo leggono e lo toccano solo le pagine di Filo.
  on(MSG.GET_ARCHIVED_TABS, soloFilo(async () => {
    // listMeta: senza embedding (non spediamo i vettori al renderer).
    return { ok: true, tabs: await ArchivedTabs.listMeta() };
  }));

  on(MSG.SEARCH_ARCHIVED_TABS, soloFilo(async (msg) => searchArchivedTabs(msg.query)));

  const periodoDaCancellare = (msg) => {
    const p = msg && msg.periodo && typeof msg.periodo === 'object' ? msg.periodo : null;
    if (!p) return null;
    const testo = (x) => (typeof x === 'string' ? x.slice(0, 40) : undefined);
    const r = globalThis.SN_FILO_EVENTI.periodo(testo(p.periodo), { da: testo(p.da), a: testo(p.a) });
    return r && (r.da || r.a) ? r : null;
  };
  // Spende una chiamata al modello per ogni blocco di schede: solo dalle pagine di Filo.
  // L'avanzamento torna solo alla pagina che ha chiesto, col numero della sua richiesta.
  on(MSG.ARCHIVIO_DA_CANCELLARE, soloFilo(async (msg, sender) => archivioDaCancellare(msg && msg.query, {
    tutto: !!(msg && msg.tutto === true),
    // La finestra di chiusura che il modello della chat ha letto nella richiesta (#825.5); una che non si legge non vale.
    periodo: periodoDaCancellare(msg),
    avanzamento: (fatte, totali) => {
      const wc = sender && sender.wc;
      if (!wc || wc.isDestroyed()) return;
      wc.send('filo:broadcast', { type: MSG.ARCHIVIO_DA_CANCELLARE_AVANZAMENTO, richiesta: msg && msg.richiesta, fatte, totali });
    },
  })));

  // Una scheda chiusa eliminata se ne va anche dal filo, o la home la mostrerebbe ancora e la sua ricerca la ritroverebbe (#869).
  const ancheDalFilo = async (scelta) => {
    const schede = (await ArchivedTabs.list()).filter(scelta);
    return async () => { try { await require('../codaFilo').togliSchedeChiuse(schede); } catch (_) {} };
  };

  on(MSG.DELETE_ARCHIVED_TABS, soloFilo(async (msg) => {
    const ids = new Set(Array.isArray(msg.ids) ? msg.ids : []);
    const poi = await ancheDalFilo((t) => ids.has(t.id));
    const r = await ArchivedTabs.removeMany([...ids]);
    await poi();
    return { ok: true, removed: r.removed, remaining: r.remaining };
  }));

  // Come GET_ARCHIVED_TABS, l'elenco torna senza vettori: con migliaia di schede sarebbero megabyte a ogni cancellazione.
  on(MSG.REMOVE_ARCHIVED_TAB, soloFilo(async (msg) => {
    const poi = await ancheDalFilo((t) => t.id === msg.id);
    await ArchivedTabs.remove(msg.id);
    await poi();
    return { ok: true, tabs: await ArchivedTabs.listMeta() };
  }));

  on(MSG.CLEAR_ARCHIVED_TABS, soloFilo(async () => {
    const poi = await ancheDalFilo(() => true);
    const tabs = await ArchivedTabs.clear();
    await poi();
    return { ok: true, tabs };
  }));

  // Solo le pagine di Filo: a un sito direbbe quali siti hai aperto, salvato o archiviato, e gli farebbe chiedere al main un indirizzo qualunque.
  on(MSG.ICONA_SITO, soloFilo(async (msg, sender) => {
    const { BrowserWindow, session } = require('electron');
    const incognito = !!(sender && sender.isIncognito);
    const schede = [];
    for (const w of BrowserWindow.getAllWindows()) {
      if (w._filoTabs && !!w._filoIncognito === incognito) schede.push(...w._filoTabs.tabs);
    }
    const voci = async () => [...await globalThis.SN_SAVED_PAGES.list(), ...await ArchivedTabs.list()];
    const ses = (sender && sender.wc && sender.wc.session) || session.defaultSession;
    // Un indirizzo che al clic chiede l'OK (#848, #1505): né il suggerimento né la sua icona contattano il sito prima.
    const url = msg && msg.url;
    const soloCopie = (msg && msg.soloCopie === true) || !(await contattabilePrimaDelClic(url, { daFilo: true, proposta: !!(msg && msg.proposta === true) }));
    const Icone = require('../iconeSiti');
    const dato = await Icone.cercaIconaSito(msg && msg.url, { ses, schede, voci, incognito, soloCopie });
    // Chi guarda solo le copie (una pagina visitata nel filo) riceve l'iniziale di un sito che un'icona non ce l'ha (#4472).
    // Alla griglia no: la salverebbe come icona del sito.
    if (!dato && msg && msg.soloCopie === true && Icone.senzaIcona(url, [...schede, ...await ArchivedTabs.list()])) {
      return { ok: true, dato: require('../../movimento').vestita({ url, senzaIcona: true }).icona };
    }
    return { ok: true, dato };
  }));

  // Riapre una scheda chiusa com'era: lo scroll e il paese da cui passava. Dal #872 la chiede la ricerca del filo con
  // l'id della voce d'archivio, e indirizzo, scroll e paese li legge il main; solo le pagine di Filo.
  function contaRiaperta(voce, win) {
    try { globalThis.SN_CONTATORI_MAIN?.riaperta(voce, { incognito: !!(win && win._filoIncognito) }); } catch (_) {}
  }
  on(MSG.REOPEN_ARCHIVED_TAB, soloFilo(async (msg, sender) => {
    const win = winOf(sender);
    let voce = null;
    if (msg && typeof msg.id === 'string' && msg.id) {
      try { voce = (await ArchivedTabs.list()).find((t) => t.id === msg.id) || null; } catch (_) {}
      if (!voce) return { ok: false, error: 'not_found' };
      // Un indirizzo tagliato alla misura (#1525) porterebbe altrove: chi chiede apre il sito, e la riapertura conta.
      if (voce.urlTagliato) { contaRiaperta(voce, win); return { ok: false, error: 'url_tagliato' }; }
    } else if (msg && msg.perIndirizzo === true) {
      // Una pagina del filo senza la sua voce (una visita): se è una scheda chiusa, si riapre da lì.
      try { voce = await ArchivedTabs.ultimaPer(msg.url); } catch (_) {}
      if (!voce) return { ok: false, error: 'not_found' };
    }
    const url = voce ? voce.url : msg.url;
    if (win && win._filoTabs && riapribile(url)) {
      // Scroll e paese come li aveva: la stessa porta di Ctrl+Shift+T, che dopo questa non la riapre di nuovo.
      if (voce) await win._filoTabs.riapriDallArchivio(voce);
      else await win._filoTabs.riapri(daArchivio({ url, scrollPosition: msg.scrollPct, proxy: msg && msg.proxy }));
    }
    return { ok: true };
  }));
};
