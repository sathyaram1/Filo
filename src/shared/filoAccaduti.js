// Gli accaduti del filo (#1561): cosa di un'azione, di una lettura del sistema o di una scrittura dell'editor diventa
// un evento. Logica pura: chi scrive è src/main/services/accaduti.js, la forma degli eventi src/shared/filoEventi.js.
// Prove: tests/unit/filoAccaduti.test.mjs.

(function (global) {
  'use strict';

  const stringa = (s) => typeof s === 'string' && s.length > 0;
  const oggetto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

  // I campi con `_` li scrive Filo sull'azione (esiti, conferme, id della chiamata): l'azione è quello che è stato chiesto.
  function parametriAzione(action) {
    const out = {};
    if (!oggetto(action)) return out;
    for (const k of Object.keys(action)) {
      if (k === 'type' || k.startsWith('_') || action[k] === undefined || typeof action[k] === 'function') continue;
      out[k] = action[k];
    }
    try { return JSON.parse(JSON.stringify(out)); } catch (_) { return {}; }
  }

  // L'esito come lo vede chi rilegge: fatta o no, perché no, cosa ha cambiato. Il contenuto letto (pagine, documenti,
  // risultati) resta in memoria con la sua chat, come per il modello: qui non c'è.
  function esitoAzione(res, { fatto = '', cambi = [] } = {}) {
    const r = oggetto(res) ? res : {};
    const o = oggetto(r.output) ? r.output : {};
    const esito = { eseguita: r.executed === true };
    if (Number.isInteger(r.needsConfirm)) esito.chiede = r.needsConfirm;
    else if (r.domanda) esito.chiede = 'conferma scritta';
    if (r.rejected) esito.rifiutata = true;
    if (stringa(o.blocked)) esito.fermata = o.blocked;
    const errore = [r.error, o.error, o.rifiuto, o.reason].find(stringa);
    if (errore) esito.errore = errore;
    if (esito.eseguita && stringa(fatto)) esito.fatto = fatto;
    const ids = (Array.isArray(cambi) ? cambi : []).map((c) => (c && c.id) || c).filter(stringa);
    if (ids.length) esito.cambi = ids;
    return esito;
  }

  // ── I nomi scelti da altri nella riga di un'azione o di un avviso (#3462) ──
  // `nomiDi` sull'evento: di chi è il nome che la riga mostra, quando non l'ha scelto l'utente né Filo. Lo decide chi
  // scrive l'evento, che sa da dove viene.
  const NOMI_DI = Object.freeze(['scaricati', 'bluetooth', 'bluetooth-nuovi', 'wifi', 'wifi-nuove', 'volume', 'batteria', 'pagine', 'etichette', 'timer']);
  // Per il tipo dell'avviso (contatoriFinestra.js). Un tipo nuovo si dichiara qui, o fra quelli scritti tutti da Filo in
  // tests/unit/nomiDiAltri.test.mjs. `doppio_ctrl` nomina le cuffie, `osserva` le chat, `indirizzo_fermato` il percorso.
  const AVVISI_COI_NOMI = Object.freeze({
    download_avviato: 'scaricati', download_finito: 'scaricati', download_failed: 'scaricati', download_nome_dato: 'scaricati',
    download_senza_nome: 'scaricati', nome_rimesso: 'scaricati', nome_non_rimesso: 'scaricati', file_ritrovato: 'scaricati', download_tolto: 'scaricati',
    documento_firmato: 'scaricati', file_non_aperto: 'scaricati', cartella_non_aperta: 'scaricati', allegati_non_caricati: 'scaricati',
    bluetooth_acceso: 'bluetooth', doppio_ctrl: 'bluetooth',
    scheda_ponte_chiusa: 'pagine', pagine_salvate_tetto: 'pagine', indirizzo_fermato: 'pagine', osserva: 'pagine',
    timer_scaduto: 'timer',
    // La domanda di salvare ripete i campi del modulo, che può aver compilato il sito (#1762).
    dati_salvati: 'etichette',
  });
  const nomiNellAvviso = (tipo) => (Object.hasOwn(AVVISI_COI_NOMI, String(tipo)) ? AVVISI_COI_NOMI[tipo] : '');

  const CAMPI_NOME = ['nome', 'dispositivo', 'rete', 'ssid', 'indirizzo', 'programma', 'uscita', 'microfono', 'candidati'];
  // `titolo` ed `etichetta`: il titolo della pagina e il testo del pulsante che il main ha trovato, con le loro parole
  // nella riga. Il titolo di una conversazione non è di un sito. `esitoSistema`: la risposta di una porta del sistema.
  function nomiNellAzione({ nome, parametri, esito, titolo, etichetta, esitoSistema } = {}) {
    if (nome === 'BLUETOOTH' || nome === 'WIFI' || nome === 'VOLUME') {
      const p = { ...(oggetto(parametri) ? parametri : {}) };
      const r = oggetto(esitoSistema) ? esitoSistema : {};
      if (!CAMPI_NOME.some((k) => stringa(p[k]) || stringa(r[k]) || (Array.isArray(r[k]) && r[k].length))) return '';
      // Riletto fra le cose successe, il nome di una rete mai usata è di uno sconosciuto come appena letto (#3782).
      if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
      const nuovo = nome !== 'VOLUME' && global.SN_SISTEMA.nomiDiSconosciuti(r);
      return nuovo ? { BLUETOOTH: 'bluetooth-nuovi', WIFI: 'wifi-nuove' }[nome] : nome.toLowerCase();
    }
    // Il programma chiuso o la scheda sospesa (#2407): nei parametri c'è già il nome vero, letto dal computer.
    if (nome === 'BATTERIA') return oggetto(parametri) && (parametri.chiudi || parametri.sospendi) ? 'batteria' : '';
    const e =oggetto(esito) ? esito : {};
    const detto = `${e.fatto || ''} ${e.errore || ''}`.replace(/\s+/g, ' ');
    const mostra = (s) => {
      const t = String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      return !!t && detto.includes(t);
    };
    if (mostra(etichetta)) return 'etichette';
    return mostra(titolo) && !/_CHAT$/.test(String(nome)) ? 'pagine' : '';
  }

  // La ricerca scritta nell'indirizzo di un motore o di un sito («cercato orche su YouTube»). Null se non è una ricerca.
  const MOTORI = [
    { host: /(^|\.)google\.[a-z.]+$/, percorso: /^\/search$/, chiavi: ['q'], nome: 'Google', marchio: 'google' },
    { host: /(^|\.)bing\.com$/, percorso: /^\/search$/, chiavi: ['q'], nome: 'Bing' },
    { host: /(^|\.)duckduckgo\.com$/, percorso: /^\/(html\/?)?$/, chiavi: ['q'], nome: 'DuckDuckGo' },
    { host: /(^|\.)search\.yahoo\.com$/, percorso: /^\/search/, chiavi: ['p'], nome: 'Yahoo' },
    { host: /(^|\.)ecosia\.org$/, percorso: /^\/search$/, chiavi: ['q'], nome: 'Ecosia' },
    { host: /(^|\.)startpage\.com$/, percorso: /^\/(sp\/)?search/, chiavi: ['query', 'q'], nome: 'Startpage' },
    { host: /(^|\.)search\.brave\.com$/, percorso: /^\/search$/, chiavi: ['q'], nome: 'Brave' },
    { host: /(^|\.)qwant\.com$/, percorso: /^\/?$/, chiavi: ['q'], nome: 'Qwant' },
    { host: /(^|\.)yandex\.[a-z.]+$/, percorso: /^\/search/, chiavi: ['text'], nome: 'Yandex', marchio: 'yandex' },
    { host: /(^|\.)baidu\.com$/, percorso: /^\/s$/, chiavi: ['wd'], nome: 'Baidu' },
    { host: /(^|\.)youtube\.com$/, percorso: /^\/results$/, chiavi: ['search_query'], nome: 'YouTube' },
    { host: /(^|\.)amazon\.[a-z.]+$/, percorso: /^\/s\/?$/, chiavi: ['k'], nome: 'Amazon', marchio: 'amazon' },
    { host: /(^|\.)ebay\.[a-z.]+$/, percorso: /^\/sch\//, chiavi: ['_nkw'], nome: 'eBay', marchio: 'ebay' },
    { host: /(^|\.)wikipedia\.org$/, percorso: /^\/w\/index\.php$/, chiavi: ['search'], nome: 'Wikipedia' },
  ];
  // Solo motori e siti riconosciuti: un qualunque sito può portare a un suo «/search?q=…» con le parole che vuole, e
  // quelle non sono una ricerca dell'utente (#2293). Della pagina resta il titolo, come delle altre.
  function ricercaNellIndirizzo(url) {
    let u;
    try { u = new URL(String(url || '')); } catch (_) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const leggi = (chiavi) => {
      for (const k of chiavi) {
        const v = (u.searchParams.get(k) || '').replace(/\s+/g, ' ').trim();
        if (v) return v;
      }
      return '';
    };
    // Un marchio con un dominio per paese vale solo sui suoi domini veri, con la regola dell'accesso Google: non
    // google.inganno.com, google.xyz, google.blogspot.com o google.com.de, che chiunque può prendere (#2293).
    const G = global.SN_DOMINI_GOOGLE || (typeof require === 'function' ? require('./dominiGoogle.js') : null);
    const delMotore = (m) => !m.marchio || (!!G && G.delMarchio(host, m.marchio));
    const motore = MOTORI.find((m) => m.host.test(host) && delMotore(m));
    if (motore) {
      if (!motore.percorso.test(u.pathname)) return null;
      const testo = leggi(motore.chiavi);
      return testo ? { testo, sito: motore.nome } : null;
    }
    const SC = global.SN_SITI_COMUNI;
    const r = SC && typeof SC.riconosci === 'function' ? SC.riconosci(u.href) : null;
    return r && r.tipo === 'cerca' && stringa(r.parole) ? { testo: r.parole.trim(), sito: r.sito } : null;
  }

  // ── Il sistema: solo i cambi che contano, non ogni punto di batteria ──
  // 15 è la batteria «bassa» della barra (src/shared/sistema.js), 5 quella che sta per spegnersi.
  const SOGLIE_BATTERIA = Object.freeze([15, 5]);

  function cambiSistema(prima, dopo) {
    const out = [];
    if (!oggetto(prima) || !oggetto(dopo)) return out;
    const ra = prima.rete;
    const rb = dopo.rete;
    if (oggetto(ra) && oggetto(rb) && typeof ra.online === 'boolean' && typeof rb.online === 'boolean' && ra.online !== rb.online) {
      out.push({ cosa: 'rete', online: rb.online, ...(rb.online && stringa(rb.nome) ? { nome: rb.nome } : {}) });
    }
    const ba = prima.batteria;
    const bb = dopo.batteria;
    if (oggetto(ba) && oggetto(bb) && Number.isFinite(ba.livello) && Number.isFinite(bb.livello) && !bb.collegata && !bb.inCarica) {
      const passate = SOGLIE_BATTERIA.filter((s) => ba.livello > s && bb.livello <= s);
      if (passate.length) out.push({ cosa: 'batteria', livello: bb.livello, soglia: Math.min(...passate) });
    }
    const da = prima.bluetooth && Array.isArray(prima.bluetooth.dispositivi) ? prima.bluetooth.dispositivi : null;
    const db = dopo.bluetooth && Array.isArray(dopo.bluetooth.dispositivi) ? dopo.bluetooth.dispositivi : null;
    if (da && db) {
      for (const n of db) if (stringa(n) && !da.includes(n)) out.push({ cosa: 'bluetooth', dispositivo: n, collegato: true });
      for (const n of da) if (stringa(n) && !db.includes(n)) out.push({ cosa: 'bluetooth', dispositivo: n, collegato: false });
    }
    return out;
  }

  // ── I documenti dell'editor ─────────────────────────────────────────────
  // Chi scrive salva a ogni pausa: una sessione di scrittura è un evento, finché non resta ferma RAFFICA_MS.
  const RAFFICA_MS = 5 * 60 * 1000;
  const titoloDi = (f) => String((f && f.meta && f.meta.title) || '');
  const modificatoDi = (f) => (f && f.meta ? f.meta.modified : undefined);

  // `raffiche`: Map id → ultimo salvataggio visto, tenuta da chi osserva (la aggiorna qui). Prima del primo
  // salvataggio (una collezione che non c'era) non è successo niente: è la copia di quella che l'editor aveva già.
  function cambiEditor(prima, dopo, { adesso = Date.now(), raffiche = new Map() } = {}) {
    const out = [];
    if (!oggetto(prima) || !Array.isArray(prima.files) || !oggetto(dopo) || !Array.isArray(dopo.files)) return out;
    const vecchi = new Map(prima.files.filter((f) => f && stringa(f.id)).map((f) => [f.id, f]));
    const nuovi = new Map(dopo.files.filter((f) => f && stringa(f.id)).map((f) => [f.id, f]));
    for (const [id, f] of nuovi) {
      const v = vecchi.get(id);
      if (!v) { out.push({ file: id, azione: 'creato', titolo: titoloDi(f) }); raffiche.set(id, adesso); continue; }
      if (titoloDi(v) !== titoloDi(f)) out.push({ file: id, azione: 'rinominato', titolo: titoloDi(f), prima: titoloDi(v) });
      if (modificatoDi(v) !== modificatoDi(f)) {
        const ultimo = raffiche.get(id);
        if (!(ultimo != null && adesso - ultimo < RAFFICA_MS)) out.push({ file: id, azione: 'scritto', titolo: titoloDi(f) });
        raffiche.set(id, adesso);
      }
    }
    for (const [id, f] of vecchi) {
      if (!nuovi.has(id)) { out.push({ file: id, azione: 'tolto', titolo: titoloDi(f) }); raffiche.delete(id); }
    }
    // L'editor segna con `apertoAlle` il documento che l'utente mette davanti, anche solo per leggerlo: un'ora più nuova
    // di quelle viste è un'apertura. Due editor aperti si rubano il documento davanti a ogni salvataggio, ognuno con la
    // sua ora vecchia: senza un'ora nuova, un documento rimasto davanti da poco non si riapre a ogni giro.
    const att = dopo.activeId;
    if (stringa(att) && nuovi.has(att)) {
      const k = `aperto:${att}`;
      const ultimo = raffiche.get(k);
      const vista = raffiche.get('apertoAlle') || (stringa(prima.apertoAlle) ? prima.apertoAlle : '');
      const segnato = stringa(dopo.apertoAlle) && dopo.apertoAlle > vista;
      if (segnato) raffiche.set('apertoAlle', dopo.apertoAlle);
      const cambiato = att !== prima.activeId && !(ultimo != null && adesso - ultimo < RAFFICA_MS);
      if (vecchi.has(att) && (segnato || cambiato)) out.push({ file: att, azione: 'aperto', titolo: titoloDi(nuovi.get(att)) });
      raffiche.set(k, adesso);
    }
    return out;
  }

  // ── I gesti dell'interfaccia che fanno un'azione del catalogo ───────────
  // Il tasto che va dritto al punto che fa la cosa lascia la stessa azione della chat: il messaggio dice quale. Dove il
  // punto è uno solo per tutte le strade (aprire un file, dargli un nome, instradare una scheda) il segno nasce lì.
  // Ogni azione del catalogo dichiara dove nasce il suo segno: tests/unit/filoAccaduti.test.mjs.
  const testo = (s) => (typeof s === 'string' ? s.trim() : '');
  const riuscito = (r) => oggetto(r) && r.ok !== false && !stringa(r.error);
  const erroreDi = (r) => (oggetto(r) ? [r.error, r.errore, r.frase].find(stringa) : '') || 'non riuscita';
  // Una mossa della home coi nomi e i campi dell'azione chiesta a parole, così le due lasciano lo stesso appunto.
  const OPERAZIONI_CARTA = { togli: 'togli', nascondi: 'togli', aggiungi: 'rimetti', mostra: 'rimetti', sposta: 'sposta', 'ordina-sinistra': 'sposta', ripristina: 'ripristina', annulla: 'annulla' };
  // `genere`: il tipo della carta di sinistra, che la home sa e la chiave no (un timer e una sveglia hanno la stessa).
  function cartaMossa(x, r, genere) {
    const C = global.SN_CARTE_HOME;
    // «Annulla» su una disposizione rimessa riporta alla partenza: conta com'è la home adesso.
    if (x.tipo === 'riprendi') {
      const partenza = !!C && oggetto(r) && oggetto(r.layout) && C.diPartenza(r.layout, r.spente);
      return { type: 'CARTA_HOME', operazione: partenza ? 'ripristina' : 'annulla_ripristino' };
    }
    // Il verso di una misura lo dice `passo`, anche quando è l'angolo a sceglierla.
    const operazione = x.tipo === 'misura' ? (Number(x.passo) < 0 ? 'riduci' : 'ingrandisci')
      : Object.hasOwn(OPERAZIONI_CARTA, String(x.tipo)) ? OPERAZIONI_CARTA[x.tipo] : '';
    if (!operazione) return null;
    const coll = oggetto(r) && stringa(r.collegamento) ? r.collegamento : '';
    const carta = coll || (stringa(x.chiave) ? (C && C.nomeDiChiave(x.chiave)) || '' : x.carta);
    return {
      type: 'CARTA_HOME', operazione,
      ...(stringa(carta) ? { carta } : {}),
      ...(stringa(x.verso) ? { verso: x.verso } : {}),
      ...(stringa(x.prima) ? { prima_di: x.prima } : {}),
      ...(Number.isInteger(x.cella) ? { posto: x.cella + 1 } : {}),
      // Il nome di un collegamento può averlo scelto il sito: chi scrive l'evento lo segna come tale.
      ...(coll ? { _titolo: coll } : {}),
    };
  }
  const GESTI = {
    filo_installa_aggiornamento: {
      azione: () => ({ type: 'INSTALLA_AGGIORNAMENTO' }),
      riuscita: (r) => riuscito(r) && r.stato !== 'errore' && r.stato !== 'rifiutata',
    },
    aggiornamento_installa: { azione: () => ({ type: 'INSTALLA_AGGIORNAMENTO', riavvio: true }), riuscita: riuscito },
    filo_memory_edit: {
      azione: (m) => (testo(m.testo) ? { type: 'CORREGGI_MEMORIA', nuovo: testo(m.testo) } : { type: 'DIMENTICA', riga: m.via }),
      riuscita: (r) => riuscito(r) && (r.corretta === true || r.tolta === true),
    },
    filo_memory_forget: {
      azione: (m) => (stringa(m.sempreAperta) ? { type: 'NON_TENERE_APERTA', sito: m.sempreAperta }
        : { type: 'DIMENTICA', ...(oggetto(m.lezione) ? { lezione: m.lezione } : { modulo: m.modulo, riga: m.riga }) }),
      riuscita: (r) => riuscito(r) && r.tolta === true,
    },
    // Il gesto sulla riga di un ricordo in chat: il testo lo dice la voce che torna, la pagina non lo manda.
    filo_ricordo: {
      azione: (m, r) => {
        const o = oggetto(r) && oggetto(r.voce) && oggetto(r.voce.ridisegno) ? r.voce.ridisegno.output : null;
        const detto = oggetto(o) && oggetto(o.imparato) ? testo(o.imparato.text) : '';
        if (!detto) return null;
        if (m.cosa === 'correggi') return { type: 'CORREGGI_MEMORIA', nuovo: detto };
        if (m.cosa !== 'annulla' || o.tolta !== 'si') return null;
        if (o.mossa === 'correggi') return { type: 'CORREGGI_MEMORIA', nuovo: testo(o.prima) };
        return o.mossa === 'dimentica' ? null : { type: 'DIMENTICA', lezione: { text: detto } };
      },
      riuscita: (r) => riuscito(r) && r.ok === true,
    },
    filo_diario_riga: {
      azione: (m) => {
        if (m.cosa === 'per_sempre') return { type: 'DIMENTICA', per_sempre: true, id: m.id };
        if (m.cosa === 'togli' || (m.cosa === 'correggi' && !testo(m.testo))) return { type: 'DIMENTICA', id: m.id };
        return m.cosa === 'correggi' ? { type: 'CORREGGI_MEMORIA', nuovo: testo(m.testo) } : null;
      },
      riuscita: (r) => riuscito(r) && (r.corretta === true || r.tolta === true || r.cancellata === true),
    },
    filo_memory_forever: { azione: (m) => ({ type: 'DIMENTICA', per_sempre: true, id: m.id }), riuscita: (r) => riuscito(r) && !!r.cancellata },
    permessi_siti_togli: {
      azione: (m) => ({ type: 'TOGLI_PERMESSO_SITO', sito: m.origine, permesso: m.parte }),
      riuscita: (r) => riuscito(r) && r.ok === true,
    },
    // Le schede chiuse tolte dall'archivio: dal pannello che la chat propone, o dalla Cronologia.
    delete_archived_tabs: {
      azione: (m) => ({ type: 'CANCELLA_ARCHIVIO', quante: Array.isArray(m.ids) ? m.ids.length : 0 }),
      riuscita: riuscito,
    },
    remove_archived_tab: { azione: () => ({ type: 'CANCELLA_ARCHIVIO', quante: 1 }), riuscita: riuscito },
    clear_archived_tabs: { azione: () => ({ type: 'CANCELLA_ARCHIVIO', tutte: true }), riuscita: riuscito },
    cache_svuota: { azione: () => ({ type: 'SVUOTA_CACHE' }), riuscita: riuscito },
    // Le voci del computer che la home mette o toglie da sé (`colloca`, #2781.1) non sono un gesto: l'utente non ha mosso niente.
    carte_home_modifica: {
      azione: (m, r) => (oggetto(m.mossa) && m.mossa.tipo !== 'colloca' && !(oggetto(r) && r.cambiato === false) ? cartaMossa(m.mossa, r) : null),
      riuscita: riuscito,
      // Quello che l'appunto legge dall'esito della stessa mossa chiesta a parole.
      output: (r) => ({
        altro: oggetto(r.layout) && global.SN_CARTE_HOME ? global.SN_CARTE_HOME.descrivi(r.layout).altro : [],
        ...(r.inVista === true ? { inVista: true } : {}),
        ...(stringa(r.collegamento) ? { collegamento: r.collegamento } : {}),
      }),
    },
    // La barra dei siti (#1803): l'icona trovata e salvata da sé non è un gesto. `cosa`: il nome della voce toccata.
    barra_siti_modifica: {
      azione: (m) => {
        const x = oggetto(m.mossa) ? m.mossa : null;
        if (!x || !['aggiungi', 'togli', 'rinomina', 'sposta'].includes(x.tipo)) return null;
        const a = { type: 'BARRA_SITI', operazione: x.tipo };
        const cosa = x.tipo === 'aggiungi' ? (x.percorso || x.url) : x.cosa;
        if (stringa(cosa)) a.elemento = cosa;
        if (stringa(x.nome)) a.nome = x.nome;
        return a;
      },
      riuscita: riuscito,
    },
    calendar_add: { azione: (m) => (oggetto(m.evento) ? { ...m.evento, type: 'EVENTO_CALENDARIO' } : null), riuscita: riuscito },
    submit_feedback: {
      azione: (m) => {
        const p = oggetto(m.payload) ? m.payload : {};
        return testo(p.text) ? { type: 'INVIA_FEEDBACK', testo: testo(p.text), ...(stringa(p.url) ? { pagina: p.url } : {}) } : null;
      },
      riuscita: riuscito,
    },
    segnalazioni_mie_ritira: { azione: (m) => (stringa(m.id) ? { type: 'RITIRA_FEEDBACK', id: m.id } : null), riuscita: riuscito },
    // I tasti della carta (#4308). «Lascia stare» annulla ciò che «riavvia» ha preparato.
    riavvio_pc_pagina: {
      azione: (m) => { const op = { chiedi: 'riavvia', stasera: 'ricorda', lascia: 'annulla' }[m.cosa]; return op ? { type: 'RIAVVIO_PC', operazione: op } : null; },
      riuscita: riuscito,
    },
  };

  // L'azione e il suo esito nella forma di executeFiloAction, o null se il messaggio non è un gesto del catalogo o il
  // main l'ha respinto (un mittente che non può, una richiesta malformata: non è successo niente).
  function gestoComeAzione(tipoMsg, msg, res) {
    const g = Object.prototype.hasOwnProperty.call(GESTI, tipoMsg) ? GESTI[tipoMsg] : null;
    if (!g || !oggetto(msg)) return null;
    if (oggetto(res) && (res.code === 'forbidden' || res.error === 'forbidden' || res.error === 'bad_request')) return null;
    let action = null;
    try { action = g.azione(msg, res); } catch (_) { action = null; }
    if (!action) return null;
    const ok = g.riuscita(res);
    return { action, res: { executed: ok, ...(ok ? (g.output ? { output: g.output(res) } : {}) : { error: erroreDi(res) }) } };
  }

  global.SN_FILO_ACCADUTI = {
    parametriAzione, esitoAzione, ricercaNellIndirizzo, cambiSistema, SOGLIE_BATTERIA, cambiEditor, RAFFICA_MS,
    GESTI, gestoComeAzione, NOMI_DI, AVVISI_COI_NOMI, nomiNellAvviso, nomiNellAzione,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
