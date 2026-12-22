// Il gomitolo che si trascina (#1394): preso a fine risposta porta la sua conversazione intera, copiata (D-410), in
// un'altra chat come riferimento e nell'Editor come resoconto. Non tocca il DOM al caricamento; la forma del carico sta
// in src/shared/gomitolo.js, le regole del filo in patterns/il-filo-dell-attesa.md.
(function (global) {
  'use strict';

  const TESTA = '.dash-activity[data-phase="done"] > .dash-activity-head';
  let storia = () => [];
  let chatAttuale = () => '';
  let send = null;
  let inMano = false;
  // Le conversazioni chiuse lette dal main, per conversazione: il gomitolo di una vecchia porta la sua, non quella aperta.
  const lette = new Map();

  // Un'azione della conversazione aperta passa dalla stessa voce che l'archivio salva: com'è andata la decide una regola
  // sola (src/shared/esitoAzione.js), a caldo come riaperta.
  function azione(a) {
    const tipo = String((a && a.type) || '').toUpperCase();
    if (!tipo || tipo === 'DICHIARA_USCITE') return null;
    const E = global.SN_ESITO;
    let v = null;
    try { v = E && E.voceArchivio ? E.voceArchivio(a) : null; } catch (_) { v = null; }
    return v ? azioneArchiviata(v) : null;
  }
  const piatto = (p) => (global.SN_ESITO && global.SN_ESITO.piatto ? global.SN_ESITO.piatto(p) : '');
  function nomeDelTipo(tipo) {
    const t = global.SN_FILO_ATTESA && global.SN_FILO_ATTESA.TITOLI[tipo];
    return t ? t[0] : tipo.toLowerCase().replace(/_/g, ' ');
  }

  // La voce archiviata: la riga e com'è andata. Quello che nel diario sta su un bottone (la pagina aperta, il file) entra
  // nel testo, o chi riparte dal gomitolo sa che è successo ma non su cosa. Il verbo solo davanti al dettaglio
  // («Aperta · …»), che nel diario regge accanto al bottone, qui diventa il nome dell'azione, come nell'hover del nodo.
  function azioneArchiviata(v) {
    const E = global.SN_ESITO;
    const tipo = String(v.type || '').toUpperCase();
    let riga = null;
    try { riga = E && E.rigaDellaVoce ? E.rigaDellaVoce(v) : null; } catch (_) { riga = null; }
    let testo = String((riga && (Array.isArray(riga.parti) ? piatto(riga.parti) : riga.testo)) || nomeDelTipo(tipo)).trim();
    const su = (v.link && v.link.url) || (v.file && v.file.percorso) || '';
    if (su && !testo.includes(su)) testo = `${testo} · ${su}`;
    const [capo, ...resto] = testo.split(' · ');
    const titoli = global.SN_FILO_ATTESA && global.SN_FILO_ATTESA.TITOLI;
    if (resto.length && !/\s/.test(capo) && titoli && titoli[tipo]) testo = [nomeDelTipo(tipo), ...resto].join(' · ');
    const esito = E && (v.esito === E.CHIESTO || v.esito === E.PROPOSTO) ? 'proposta' : (E && v.esito === E.FALLITO ? 'fallita' : 'fatta');
    return { testo, esito };
  }

  // La storia della chat (`{ role, text, actions?, esiti? }`) nella forma del carico; le righe interne non le ha scritte nessuno.
  function messaggi(lista) {
    return (Array.isArray(lista) ? lista : []).filter((m) => m && !m.interno).map((m) => ({
      ruolo: m.role === 'user' ? 'utente' : 'filo',
      testo: String(m.text || ''),
      azioni: Array.isArray(m.esiti) && m.esiti.length
        ? m.esiti.filter((v) => v && v.type).map(azioneArchiviata)
        : (Array.isArray(m.actions) ? m.actions : []).map((a) => (a && typeof a === 'object' ? azione(a) : null)).filter(Boolean),
    }));
  }

  const testaDa = (t) => (t && t.closest ? t.closest(TESTA) : null);
  const icona = (nome) => (global.SN_ICONS && typeof global.SN_ICONS[nome] === 'function' ? global.SN_ICONS[nome](16) : '');

  // Di quale conversazione è il gomitolo: le righe del filo riaperte portano `data-chat`; una senza è di quella aperta.
  function chatDi(h) {
    const blocco = h.parentElement;
    const suo = blocco && blocco.closest('[data-chat]');
    if (suo) return suo.dataset.chat;
    for (let n = blocco && blocco.nextElementSibling; n; n = n.nextElementSibling) {
      if (n.dataset && n.dataset.chat) return n.dataset.chat;
      if (n.classList && n.classList.contains('dash-activity')) break;
    }
    return '';
  }
  const daltra = (id) => !!id && id !== chatAttuale();

  function leggi(id) {
    if (!lette.has(id)) {
      const M = global.SN_MSG && global.SN_MSG.MSG;
      const p = Promise.resolve(send && M ? send({ type: M.FILO_CHAT_GET, id }) : null).catch(() => null).then((r) => {
        const chat = r && r.ok && r.chat;
        const ms = chat && Array.isArray(chat.messages) ? messaggi(chat.messages.map((m) => ({
          role: m.role, text: m.text, esiti: m.role !== 'user' ? m.esiti : null,
          actions: Array.isArray(m.actions) ? m.actions.map((t) => ({ type: t })) : [],
        }))) : null;
        if (!ms) lette.delete(id);
        else p.pronti = ms;
        return ms;
      });
      lette.set(id, p);
    }
    return lette.get(id);
  }
  // Subito se si sa già; altrimenti la promessa.
  function messaggiDi(h) {
    const id = chatDi(h);
    if (!daltra(id)) return messaggi(storia());
    const p = leggi(id);
    return p.pronti || p;
  }

  // Il tasto destro sul gomitolo: il resoconto si copia anche senza trascinare.
  function vociMenu(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const h = testaDa(el);
    if (!h) return [];
    return [{
      type: 'item', icon: icona('copy'), label: 'Copia cosa ha fatto Filo',
      onClick: async () => {
        const ms = await messaggiDi(h);
        try { await navigator.clipboard.writeText(global.SN_GOMITOLO.resoconto(ms || [])); } catch (_) {}
      },
    }];
  }

  function init(deps) {
    if (deps && typeof deps.storia === 'function') storia = deps.storia;
    if (deps && typeof deps.chatAttuale === 'function') chatAttuale = deps.chatAttuale;
    if (deps && typeof deps.send === 'function') send = deps.send;
    // Solo a lavoro finito il gomitolo si prende: prima la riga è del filo che lavora. Al clic si legge già la
    // conversazione chiusa, così al trascinamento c'è.
    document.addEventListener('mousedown', (e) => {
      const h = testaDa(e.target);
      if (!h) return;
      h.draggable = true;
      const id = chatDi(h);
      if (daltra(id)) leggi(id);
    }, true);
    document.addEventListener('dragstart', (e) => {
      const h = testaDa(e.target);
      const G = global.SN_GOMITOLO;
      if (!h || !e.dataTransfer || !G) return;
      const ms = messaggiDi(h);
      const comeRiferimento = (lista) => { const c = G.carico(lista); return { titolo: c.titolo, testo: c.testo }; };
      if (Array.isArray(ms)) {
        if (global.SN_TRASCINO_INTERNO) global.SN_TRASCINO_INTERNO.parte(e.dataTransfer, 'riferimento', comeRiferimento(ms));
        e.dataTransfer.setData('text/plain', G.resoconto(ms));
      } else {
        // Trascinato prima che la lettura finisse: il riferimento parte appena c'è, il testo semplice è il riassunto.
        if (global.SN_TRASCINO_INTERNO) global.SN_TRASCINO_INTERNO.parte(e.dataTransfer, 'riferimento', ms.then((l) => (l ? comeRiferimento(l) : null)));
        e.dataTransfer.setData('text/plain', String(h.textContent || '').trim());
      }
      e.dataTransfer.effectAllowed = 'copy';
      h.classList.add('dash-gomitolo-preso');
      inMano = !daltra(chatDi(h));
    });
    document.addEventListener('dragend', () => {
      inMano = false;
      for (const h of document.querySelectorAll('.dash-gomitolo-preso')) h.classList.remove('dash-gomitolo-preso');
    });
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
  }

  // `inMano`: il gomitolo partito da questa chat; lasciato sulla stessa chat non porta niente di nuovo.
  global.SN_DASH_GOMITOLO = { init, messaggi, inMano: () => inMano };
})(typeof globalThis !== 'undefined' ? globalThis : window);
