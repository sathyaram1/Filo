// Il gomitolo che si trascina (#1394): preso a fine risposta porta la conversazione intera, copiata (D-410), in un'altra
// chat come riferimento e nell'Editor come resoconto. Non tocca il DOM al caricamento; la forma del carico sta in
// src/shared/gomitolo.js, le regole del filo in patterns/il-filo-dell-attesa.md.
(function (global) {
  'use strict';

  const TESTA = '.dash-activity[data-phase="done"] > .dash-activity-head';
  let storia = () => [];
  let inMano = false;

  // Un'azione come la racconta la sua riga del diario, con com'è andata.
  function azione(a) {
    const tipo = String((a && a.type) || '').toUpperCase();
    if (!tipo || tipo === 'DICHIARA_USCITE') return null;
    const Att = global.SN_DASH_ATTIVITA;
    let row = null;
    try { row = Att && Att.activityRowFor ? Att.activityRowFor(a) : null; } catch (_) { row = null; }
    const piatto = (p) => (global.SN_ESITO && global.SN_ESITO.piatto ? global.SN_ESITO.piatto(p) : '');
    let testo = '';
    if (row) testo = Array.isArray(row.parti) ? piatto(row.parti) : (Array.isArray(row.text) ? piatto(row.text) : String(row.text || ''));
    if (!testo.trim()) {
      const t = global.SN_FILO_ATTESA && global.SN_FILO_ATTESA.TITOLI[tipo];
      testo = t ? t[0] : tipo.toLowerCase().replace(/_/g, ' ');
    }
    let esito = 'fatta';
    if ((row && row.failed) || tipo === 'FERMATA') esito = 'fallita';
    else if (a._confirm && a._executed !== true) esito = 'proposta';
    else if (a._executed === false) esito = 'fallita';
    return { testo, esito };
  }

  // La storia della chat (`{ role, text, actions? }`) nella forma del carico; le righe interne non le ha scritte nessuno.
  function messaggi(lista) {
    return (Array.isArray(lista) ? lista : []).filter((m) => m && !m.interno).map((m) => ({
      ruolo: m.role === 'user' ? 'utente' : 'filo',
      testo: String(m.text || ''),
      azioni: (Array.isArray(m.actions) ? m.actions : []).map((a) => (a && typeof a === 'object' ? azione(a) : null)).filter(Boolean),
    }));
  }

  const testaDa = (t) => (t && t.closest ? t.closest(TESTA) : null);
  const icona = (nome) => (global.SN_ICONS && typeof global.SN_ICONS[nome] === 'function' ? global.SN_ICONS[nome](16) : '');

  // Il tasto destro sul gomitolo: il resoconto si copia anche senza trascinare.
  function vociMenu(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!testaDa(el)) return [];
    return [{
      type: 'item', icon: icona('copy'), label: 'Copia cosa ha fatto Filo',
      onClick: () => { try { navigator.clipboard.writeText(global.SN_GOMITOLO.resoconto(messaggi(storia()))).catch(() => {}); } catch (_) {} },
    }];
  }

  function init(deps) {
    if (deps && typeof deps.storia === 'function') storia = deps.storia;
    // Solo a lavoro finito il gomitolo si prende: prima la riga è del filo che lavora.
    document.addEventListener('mousedown', (e) => { const h = testaDa(e.target); if (h) h.draggable = true; }, true);
    document.addEventListener('dragstart', (e) => {
      const h = testaDa(e.target);
      const G = global.SN_GOMITOLO;
      if (!h || !e.dataTransfer || !G) return;
      const ms = messaggi(storia());
      const c = G.carico(ms);
      if (global.SN_TRASCINO_INTERNO) global.SN_TRASCINO_INTERNO.parte(e.dataTransfer, 'riferimento', { titolo: c.titolo, testo: c.testo });
      e.dataTransfer.setData('text/plain', G.resoconto(ms));
      e.dataTransfer.effectAllowed = 'copy';
      h.classList.add('dash-gomitolo-preso');
      inMano = true;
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
