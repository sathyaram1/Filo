// Persistenza di «Aperti per dopo» e delle sue tolte di recente (#844.1). Chi scrive l'elenco passa da qui, così le
// pagine aperte lo vedono cambiare (#839.3). Prove: tests/unit/savedPagesAnnulla.test.mjs.

(function (global) {
  'use strict';

  const { STORAGE_KEYS, SAVED_PAGES_LIMIT, SAVED_PAGES_TOLTE_LIMIT, SAVED_PAGES_TOLTE_MINIATURE } = global.SN_CONST;
  const K = STORAGE_KEYS.SAVED_PAGES;
  const KT = STORAGE_KEYS.SAVED_PAGES_TOLTE;
  // Nel file dei dati entra solo un'anteprima già piccola, da qualunque strada arrivi (#839).
  const { accettabile } = require('./miniature');
  const Copie = require('./copieIcone');

  function uuid() {
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  // L'icona di una voce è la copia che Filo tiene (#1273): un indirizzo di rete (le voci di prima) non arriva a nessuna
  // pagina, passa in `faviconDaChiedere`, che il riordino delle icone chiede una volta sola, senza cookie.
  function conIconaLocale(p) {
    const f = p && typeof p.favicon === 'string' ? p.favicon : '';
    if (!f || Copie.eLocale(f)) return p;
    const daChiedere = p.faviconDaChiedere || (/^https?:\/\//i.test(f) ? f : '');
    const { faviconDaChiedere, ...resto } = p;
    return { ...resto, favicon: '', ...(daChiedere ? { faviconDaChiedere: daChiedere } : {}) };
  }

  async function list() {
    const res = await chrome.storage.local.get(K);
    return (res[K] || []).map(conIconaLocale);
  }

  // Una pagina sta fra le tolte una volta sola, la più recente, e non mentre è in lista (#1282.1): i doppioni scritti
  // prima spariscono alla lettura, e dal file alla scrittura dopo.
  async function listaTolte() {
    const res = await chrome.storage.local.get(KT);
    const v = res[KT];
    if (!Array.isArray(v)) return [];
    const inLista = new Set(((await chrome.storage.local.get(K))[K] || []).map((p) => p && p.url));
    const viste = new Set();
    return v.filter((p) => {
      if (!p || !p.id || !p.url || inLista.has(p.url) || viste.has(p.url)) return false;
      viste.add(p.url);
      return true;
    });
  }

  // Ogni pagina di Filo aperta sull'elenco lo rilegge subito, anche in un'altra finestra; l'incognito, che scrive in
  // memoria, lo dice solo alle sue finestre.
  async function scrivi(obj) {
    await chrome.storage.local.set(obj);
    try {
      const incognito = require('../shim/storage').inIncognito();
      require('./broadcast').annunciaAlLato(incognito, { type: global.SN_MSG.MSG.PAGINE_SALVATE_CAMBIATE });
    } catch (_) {}
  }

  // `page.favicon`: il data: URL che la scheda ha già scaricato con la sua sessione; un indirizzo qui non si segue.
  // Senza copia la voce la chiede una volta al riordino delle icone (iconeVecchie.js), salvo se `proxy` dice che la scheda
  // passava da un proxy: da qui la richiesta uscirebbe dalla connessione vera.
  // `page.faviconDaChiedere`: l'icona che la scheda senza copia dichiarava (#1273.11), chiesta prima di quella solita.
  // `daUnSito`: una voce che c'è già tiene il titolo e la miniatura scelti prima, il sito la riporta solo in cima (#1527).
  async function save(page, { proxy = null, daUnSito = false } = {}) {
    // Dalla pagina d'errore di Filo si mette da parte il sito che non si è caricato, non la pagina interna (#839).
    const sito = global.SN_NET_ERROR?.targetOf?.(page.url);
    if (sito) page = { ...page, url: sito, favicon: '', faviconDaChiedere: '' };
    const thumbnail = accettabile(page.thumbnail);
    const icona = await Copie.conserva(page.favicon);
    const dalProxy = proxy && proxy.country ? { country: String(proxy.country), tier: proxy.tier || null } : null;
    const dichiarata = !icona && !dalProxy ? Vecchie().indirizzoWeb(page.faviconDaChiedere) : '';
    const pages = await list();

    // Ri-salvare una pagina già in elenco aggiorna la voce e la riporta in cima, senza doppioni: l'id resta.
    const idx = pages.findIndex((p) => p.url === page.url);
    if (idx >= 0) {
      const vecchia = pages[idx].favicon;
      const nuovaDichiarata = dichiarata && !pages[idx].proxy && !Copie.eLocale(vecchia) ? dichiarata : '';
      const existing = icona || nuovaDichiarata ? Vecchie().conEsito(pages[idx], { a: icona, dichiarata: nuovaDichiarata }) : pages[idx];
      existing.title = (!daUnSito && page.title) || existing.title || page.title || page.url;
      if (dalProxy) existing.proxy = dalProxy;
      if (thumbnail && !daUnSito) existing.thumbnail = thumbnail;
      existing.savedAt = new Date().toISOString();
      pages.splice(idx, 1);
      pages.unshift(existing);
      await scrivi({ [K]: pages });
      if (vecchia !== existing.favicon) Copie.togliSeOrfane(vecchia);
      if (!existing.favicon) riordinaIcone();
      return existing;
    }

    // Risalvata dopo essere stata tolta, lascia le tolte e riprende il suo id: l'«Annulla» rimasto in chat la trova in lista.
    const tolte = await listaTolte();
    const tolta = tolte.find((p) => p.url === page.url && !pages.some((x) => x.id === p.id));
    const entry = {
      id: tolta ? tolta.id : uuid(),
      url: page.url,
      title: page.title || page.url,
      favicon: icona,
      ...(dichiarata ? { faviconDaChiedere: dichiarata } : {}),
      ...(dalProxy ? { proxy: dalProxy } : {}),
      thumbnail,
      savedAt: new Date().toISOString(),
    };
    pages.unshift(entry);
    await scriviNelTetto(pages, tolta ? { [KT]: tolte.filter((p) => p.url !== page.url) } : {});
    if (tolta && tolta.favicon !== entry.favicon) Copie.togliSeOrfane(tolta.favicon);
    if (!icona && !dalProxy) riordinaIcone();
    return entry;
  }

  const Vecchie = () => require('./iconeVecchie');
  function riordinaIcone() {
    try { Vecchie().pianifica(); } catch (_) {}
  }

  async function scriviNelTetto(pages, altro = {}) {
    const fuori = pages.length > SAVED_PAGES_LIMIT ? pages.splice(SAVED_PAGES_LIMIT) : [];
    await scrivi({ [K]: pages, ...altro });
    if (fuori.length) {
      dichiaraUscite(fuori, SAVED_PAGES_LIMIT, 'Le pagine salvate per dopo', 'pagine-salvate-tetto');
      Copie.togliSeOrfane(fuori.map((p) => p.favicon));
    }
  }

  // L'elenco vive in storage.json, che si riscrive intero: il tetto resta, ma chi esce lo si dice (#1088).
  // In fondo stanno le più vecchie: save() mette in cima e l'importazione ordina per data.
  function dichiaraUscite(fuori, tetto, quali, chiave) {
    const nome = (p) => `«${String((p && (p.title || p.url)) || '').slice(0, 80)}»`;
    const testo = fuori.length === 1
      ? `${quali} sono al massimo ${tetto}. ${nome(fuori[0])}, la più vecchia, è uscita dall’elenco.`
      : `${quali} sono al massimo ${tetto}. Le ${fuori.length} più vecchie sono uscite dall’elenco.`;
    // Un tipo solo per i due tetti: l'elenco dei tipi contati è chiuso anche sul server.
    try { require('./avvisoFinestra').avvisoNellaFinestra(testo, { chiave, tipo: 'pagine_salvate_tetto' }); } catch (_) {}
  }

  // Aggiorna SOLO la miniatura di una scheda già salvata (per id). Serve al
  // flusso "Salva per dopo": il salvataggio viene committato subito col testo,
  // la miniatura arriva dopo (cattura ~120ms) ed è opzionale. Se la scheda non
  // esiste più (rimossa nel frattempo) l'update è un no-op.
  async function setThumbnail(id, thumbnail) {
    thumbnail = accettabile(thumbnail);
    if (!id || !thumbnail) return null;
    const pages = await list();
    const entry = pages.find((p) => p.id === id);
    if (!entry) return null;
    entry.thumbnail = thumbnail;
    await scrivi({ [K]: pages });
    return entry;
  }

  // Una voce tolta va fra le tolte di recente, com'era e con la sua icona: da lì si rimette anche dopo un riavvio, e
  // l'«Annulla» dell'avviso è solo la strada corta. Aprirla (`consume`) non la mette lì: la ritrova la Cronologia.
  async function remove(id, { traLeTolte = true } = {}) {
    const pages = await list();
    const indice = pages.findIndex((p) => p.id === id);
    if (indice < 0) return pages;
    const voce = pages[indice];
    const filtered = pages.filter((p) => p.id !== id);
    if (!traLeTolte) {
      await scrivi({ [K]: filtered });
      Copie.togliSeOrfane(voce.favicon);
      return filtered;
    }
    const tolte = (await listaTolte()).filter((p) => p.id !== id && p.url !== voce.url);
    tolte.unshift({ ...voce, toltaAt: new Date().toISOString(), indice });
    const fuori = tolte.length > SAVED_PAGES_TOLTE_LIMIT ? tolte.splice(SAVED_PAGES_TOLTE_LIMIT) : [];
    tolte.forEach((p, i) => { if (i >= SAVED_PAGES_TOLTE_MINIATURE && p.thumbnail) delete p.thumbnail; });
    await scrivi({ [K]: filtered, [KT]: tolte });
    if (fuori.length) {
      dichiaraUscite(fuori, SAVED_PAGES_TOLTE_LIMIT, 'Le pagine tolte di recente', 'pagine-tolte-tetto');
      Copie.togliSeOrfane(fuori.map((p) => p.favicon));
    }
    return filtered;
  }

  // Rimette una voce tolta dov'era, con la sua data. `gia`: nel frattempo è stata risalvata, e resta quella più nuova.
  // `sparita`: né in lista né fra le tolte (tolta per sempre, o uscita dal tetto): riprovare non la riporta (#1282.1).
  // `url`: l'indirizzo che chi chiede ha visto. Tolta per sempre e risalvata, la pagina torna con un altro id: la si
  // riconosce dall'indirizzo, in lista e fra le tolte, dove sta una volta sola (#1282.2).
  async function rimetti(id, { url = '' } = {}) {
    const tolte = await listaTolte();
    const tolta = tolte.find((p) => p.id === id) || (url ? tolte.find((p) => p.url === url) : null);
    const pages = await list();
    // Già tornata in lista da un'altra strada (la chat, l'altra finestra): l'«Annulla» rimasto indietro ha già il suo esito.
    if (!tolta) {
      return pages.some((p) => p.id === id || (url && p.url === url)) ? { pages, entry: null, gia: true } : { pages, entry: null, sparita: true };
    }
    const restanti = tolte.filter((p) => p.id !== tolta.id);
    if (pages.some((p) => p.id === tolta.id || p.url === tolta.url)) {
      await scrivi({ [KT]: restanti });
      return { pages, entry: null, gia: true };
    }
    const { toltaAt, indice, ...entry } = tolta;
    // L'elenco va dal più recente: si rientra davanti alla prima più vecchia, così due «Annulla» di fila
    // rimettono anche l'ordine fra loro.
    let i = entry.savedAt ? pages.findIndex((p) => (p.savedAt || '') < entry.savedAt) : Math.min(indice || 0, pages.length);
    if (i < 0) i = pages.length;
    pages.splice(i, 0, entry);
    await scriviNelTetto(pages, { [KT]: restanti });
    if (!entry.favicon) riordinaIcone();
    return { pages, entry };
  }

  // Tolta per sempre da chi lo chiede: l'unica strada che perde una voce.
  async function dimentica(id) {
    const tolte = await listaTolte();
    const voce = tolte.find((p) => p.id === id);
    if (!voce) return { tolte, ok: false };
    const restanti = tolte.filter((p) => p.id !== id);
    await scrivi({ [KT]: restanti });
    Copie.togliSeOrfane(voce.favicon);
    return { tolte: restanti, ok: true };
  }

  // "Consuma": rimuove dalla lista. Usato quando l'utente apre una scheda.
  async function consume(id) {
    return remove(id, { traLeTolte: false });
  }

  // `esiti`: id → { prima, a, passeggero } dal riordino delle icone (iconeVecchie.js); una voce cambiata nel frattempo resta com'è.
  async function aggiornaIcone(esiti) {
    const pages = await list();
    let cambiate = 0;
    pages.forEach((p, i) => {
      const e = esiti.get(p.id);
      if (!e || Vecchie().statoIcona(p) !== e.prima) return;
      pages[i] = Vecchie().conEsito(p, e);
      cambiate++;
    });
    if (cambiate) await scrivi({ [K]: pages });
    return cambiate;
  }

  Copie.usaCopie('pagine-salvate', async () => (await list()).map((p) => p.favicon));
  Copie.usaCopie('pagine-tolte', async () => (await listaTolte()).map((p) => p.favicon));

  global.SN_SAVED_PAGES = {
    list, listaTolte, save, setThumbnail, remove, rimetti, dimentica, consume, aggiornaIcone,
    rimpicciolisciMiniature: require('./miniature').rimpicciolisciSalvate,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
