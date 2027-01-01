// Il tasto destro su una voce delle pagine delle impostazioni (Preferenze, Modelli, Altro, Sicurezza, #2096): Torna alla
// partenza, Spiega cosa fa, Chiedi a Filo. Quale impostazione è lo dice il controllo della riga, tramite l'elenco unico di
// src/shared/vociImpostazioni.js; non sa niente delle singole pagine. Il menu lo apre src/content/content.js.
(function (global) {
  'use strict';
  if (global.SN_MENU_IMPOSTAZIONI) return;

  const PAGINE = { 'preferences.html': 'preferences', 'options.html': 'options', 'altro.html': 'altro', 'security.html': 'security' };
  const CONTROLLI = 'input[id], select[id], textarea[id]';
  let aiutoAcceso = true;

  function paginaDi(loc = global.location) {
    const nome = String((loc && loc.pathname) || '').split('/').pop();
    return PAGINE[nome] || null;
  }

  function nidifica(percorso, valore) {
    const parti = String(percorso).split('.');
    const out = {};
    let x = out;
    parti.forEach((k, i) => { if (i === parti.length - 1) x[k] = valore; else x = (x[k] = {}); });
    return out;
  }

  // Le righe costruite da codice (un colore, una scorciatoia) non hanno un controllo nell'elenco: la voce la dice
  // `data-impostazione`, e il ritorno è lo stesso del loro ↺. Vuoto: lì dentro nessuna impostazione.
  const proprie = new WeakMap();
  function segna(riga, percorso, torna, nome = '') {
    riga.dataset.impostazione = percorso;
    proprie.set(riga, { torna, nome });
  }
  const segnata = (n) => (n.dataset.impostazione ? { percorso: n.dataset.impostazione, riga: n, ...proprie.get(n) } : null);

  // La voce sotto il puntatore: il controllo stesso, quello della sua etichetta, o l'unico controllo dell'impostazione
  // nella riga più stretta che lo contiene. Due impostazioni nella stessa riga: nessuna, meglio che quella sbagliata.
  function voceDi(target, pagina = paginaDi()) {
    const V = global.SN_VOCI_IMPOSTAZIONI;
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!V || !pagina || !el || !el.closest) return null;
    const campi = V.campi(pagina);
    const conId = (id) => (id && Object.prototype.hasOwnProperty.call(campi, id) ? { id, percorso: campi[id] } : null);
    const etichetta = el.closest('label[for]');
    const diretta = conId(el.id) || (etichetta && conId(etichetta.getAttribute('for')));
    if (diretta) return { ...diretta, riga: el.closest('.sn-toggle-row, label, .sn-field') || el };
    for (let n = el; n && n !== global.document.body; n = n.parentElement) {
      if (n.dataset && 'impostazione' in n.dataset) return segnata(n);
      const dentro = [...n.querySelectorAll(`${CONTROLLI}, [data-impostazione]`)]
        .map((c) => ('impostazione' in c.dataset ? segnata(c) : conId(c.id))).filter(Boolean);
      const unici = [...new Map(dentro.map((d) => [d.percorso, d])).values()];
      if (unici.length === 1) return { riga: n, ...unici[0] };
      if (unici.length > 1 || n.tagName === 'SECTION') return null;
    }
    return null;
  }

  // Il testo di un'etichetta senza i controlli che contiene: una tendina dentro la sua etichetta non vi aggiunge le scelte,
  // nemmeno quelle dell'elenco che Filo le disegna accanto (lo riconosce il ruolo da widget, qualunque classe abbia).
  const NON_NOME = 'select, option, textarea, input, button, [role="listbox"], [role="option"], [role="menu"], [role="menuitem"], [aria-hidden="true"]';
  function testoSenzaControlli(el) {
    if (!el) return '';
    const copia = el.cloneNode(true);
    copia.querySelectorAll(NON_NOME).forEach((x) => x.remove());
    return String(copia.textContent || '').replace(/\s+/g, ' ').trim();
  }
  // Un'etichetta che continua con la spiegazione («Siti fidati per i programmi, uno per riga. Da questi…») tiene il nome.
  // Il nome finisce in una domanda all'Aiuto, non in uno spazio stretto: se proprio è lunghissimo si taglia fra due parole.
  const NOME_MAX = 140;
  function accorcia(t) {
    let s = String(t || '').split(/[.:;](?:\s|$)|\s\(/)[0].trim();
    if (s.length > 60) s = s.split(/,\s/)[0].trim();
    if (s.length <= NOME_MAX) return s;
    const taglio = s.slice(0, NOME_MAX);
    return `${taglio.slice(0, Math.max(taglio.lastIndexOf(' '), 1)).trim()}…`;
  }
  const TITOLI = 'h1, h2, h3, h4, legend, .sn-info-box-title';
  // Il titolo più vicino che sta prima del controllo: quello della sezione, o l'etichetta del campo accanto.
  function titoloVicino(el) {
    for (let n = el; n && n !== global.document.body; n = n.parentElement) {
      for (let s = n.previousElementSibling; s; s = s.previousElementSibling) {
        const t = s.matches(`${TITOLI}, label`) && !s.querySelector('input, select, textarea') ? testoSenzaControlli(s) : '';
        if (t) return t;
      }
      if (n.tagName === 'SECTION') return '';
    }
    return '';
  }
  // Il nome come lo legge l'utente, nell'ordine in cui la pagina lo dà: chi lo nomina per id, l'etichetta del campo, il
  // titolo sopra. Una scelta di un gruppo (un pallino) prende il nome del gruppo, non il suo.
  function nomeDi(v) {
    if (!v.id) return v.nome || v.riga.getAttribute('aria-label') || accorcia(global.SN_VOCI_IMPOSTAZIONI.nomeDi(v.percorso));
    const doc = global.document;
    const el = doc.getElementById(v.id);
    const perId = (ids) => String(ids || '').split(/\s+/).map((id) => testoSenzaControlli(doc.getElementById(id))).filter(Boolean).join(' ');
    let testo = '';
    if (el) {
      const gruppo = el.type === 'radio' ? el.closest('[role="radiogroup"], fieldset') : null;
      if (gruppo) testo = perId(gruppo.getAttribute('aria-labelledby')) || titoloVicino(gruppo);
      else {
        const lab = doc.querySelector(`label[for="${CSS.escape(v.id)}"]`) || el.closest('label');
        testo = perId(el.getAttribute('aria-labelledby')) || testoSenzaControlli(doc.getElementById(`${v.id}-label`))
          || testoSenzaControlli(lab) || titoloVicino(el);
      }
    }
    return accorcia(testo || testoSenzaControlli(v.riga)) || v.percorso;
  }

  // Una voce segreta non entra nel registro dei cambi: tolta, non si riavrà da nessun Annulla. Quali lo sono lo dice il
  // registro (src/shared/cambi.js).
  const segreto = (v) => {
    const c = global.SN_CAMBI && global.SN_CAMBI.voce(v.percorso);
    return !!(c && c.segreto);
  };
  // Un campo dove l'utente scrive: una tendina o un pallino sono scelte, e tornano con Annulla.
  const TIPI_NON_SCRITTI = new Set(['checkbox', 'radio', 'number', 'range', 'color', 'hidden']);
  function scritto(v) {
    const el = v.id && global.document.getElementById(v.id);
    if (!el) return false;
    return el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !TIPI_NON_SCRITTI.has(el.type));
  }

  // Quello che l'utente ha scritto e che la partenza cancellerebbe: le voci di un elenco che spariscono, un
  // testo (una chiave) che diventa un altro. Scelte, numeri e interruttori si rimettono senza chiedere: tornano con Annulla.
  function cosaSiPerde(attuale, partenza, testoScritto) {
    if (Array.isArray(attuale)) {
      const resta = Array.isArray(partenza) ? partenza.map((x) => JSON.stringify(x)) : [];
      return attuale.filter((x) => !resta.includes(JSON.stringify(x)));
    }
    // I nomi dati ai dispositivi e simili: una voce per chiave.
    if (attuale && typeof attuale === 'object') return Object.keys(attuale).filter((k) => !(partenza && k in partenza));
    if (testoScritto && typeof attuale === 'string' && attuale.trim() && attuale !== partenza) return [attuale];
    return [];
  }
  // Le voci di un elenco come le scrive la pagina, una riga per voce nello stesso ordine: un indirizzo Bluetooth ha un nome.
  function comeSiLeggono(v, attuale, perse) {
    const tutte = Array.isArray(attuale) ? attuale : Object.keys(attuale || {});
    const scritte = v.id ? [] : [...v.riga.querySelectorAll('.mem-testo')].map((t) => t.firstChild.textContent.trim());
    return perse.map((x) => scritte[tutte.indexOf(x)] || (x && typeof x === 'object' ? JSON.stringify(x) : String(x)));
  }

  async function tornaAllaPartenza(v, nome) {
    if (v.torna) return v.torna();
    const V = global.SN_VOCI_IMPOSTAZIONI;
    const MSG = global.SN_MSG && global.SN_MSG.MSG;
    let valore = V.leggi({}, v.percorso);
    if (valore === undefined || !MSG) return false;
    const R = global.chrome.runtime;
    let attuale;
    try {
      const r = await R.sendMessage({ type: MSG.GET_SETTINGS });
      attuale = V.leggi((r && (r.settings || r)) || {}, v.percorso);
      // La partenza che l'owner ha cambiato vince su quella del codice (#3072).
      if (r && r.partenze && Object.prototype.hasOwnProperty.call(r.partenze, v.percorso)) valore = r.partenze[v.percorso];
    } catch (_) { attuale = undefined; }
    const chiave = segreto(v);
    const perse = cosaSiPerde(attuale, valore, chiave || scritto(v));
    if (perse.length) {
      const C = global.SN_CONFIRM_UI;
      const elenco = typeof attuale === 'object';
      const siSvuota = elenco && !Object.keys(valore || {}).length;
      const lette = elenco ? comeSiLeggono(v, attuale, perse) : [];
      const ok = C ? await C.confirm({
        title: chiave ? 'Togliere la chiave?' : siSvuota ? 'Svuotare l’elenco?' : 'Tornare alla partenza?',
        text: chiave ? `La chiave «${nome}» viene tolta. Per riaverla dovrai incollarla di nuovo: Filo non ne tiene una copia.`
          : elenco ? `«${nome}» perde ${perse.length === 1 ? 'la voce che hai messo' : `le ${perse.length} voci che hai messo`}: ${lette.slice(0, 5).join(', ')}${lette.length > 5 ? '…' : ''}.`
            : `«${nome}» perde il testo che hai scritto.`,
        okLabel: chiave ? 'Togli la chiave' : siSvuota ? 'Svuota' : 'Torna alla partenza',
      }) : false;
      if (ok !== true) return false;
    }
    return R.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: nidifica(v.percorso, valore), partenza: [v.percorso] }).then(() => true, () => false);
  }

  function vociMenu(target) {
    const v = voceDi(target);
    if (!v) return [];
    const I = global.SN_ICONS || {};
    const icona = (n) => (typeof I[n] === 'function' ? I[n](16) : '');
    const nome = nomeDi(v);
    const voci = [];
    // #4306 — un avviso al centro dello schermo si capisce vedendolo. Quello di Windows non è di Filo, e non ha un esempio.
    const campo = /^avvisiCentro\.(?!avvisoWindows$)(\w+)$/.exec(v.percorso);
    if (campo) {
      const mostra = () => global.chrome.runtime.sendMessage({ type: global.SN_MSG.MSG.AVVISI_CENTRO_ESEMPIO, campo: campo[1] });
      voci.push({ type: 'item', verbo: 'show', icon: icona('eye'), label: 'Mostrami com’è', onClick: () => { Promise.resolve(mostra()).catch(() => {}); } });
    }
    if (v.torna || global.SN_VOCI_IMPOSTAZIONI.leggi({}, v.percorso) !== undefined) {
      const chiave = segreto(v);
      voci.push({ type: 'item', icon: icona(chiave ? 'trash' : 'undo'), label: chiave ? 'Togli la chiave' : 'Torna alla partenza', onClick: () => { Promise.resolve(tornaAllaPartenza(v, nome)).catch(() => {}); } });
    }
    const S = global.SN_SIDEBAR;
    if (aiutoAcceso && S && typeof S.chiediDaPagina === 'function') {
      voci.push({ type: 'item', icon: icona('question'), label: 'Spiega cosa fa', onClick: () => S.chiediDaPagina(`Cosa fa l'impostazione «${nome}»?`, { invia: true }) });
      voci.push({ type: 'item', icon: icona('filoLogo'), label: 'Chiedi a Filo', onClick: () => S.chiediDaPagina(`Sull'impostazione «${nome}»:`) });
    }
    return voci;
  }

  // Spiega e Chiedi passano dall'Aiuto: col suo interruttore spento in Preferenze le voci non ci sono.
  function seguiAiuto() {
    const MSG = global.SN_MSG && global.SN_MSG.MSG;
    const R = global.chrome && global.chrome.runtime;
    if (!MSG || !R) return;
    const leggi = (s) => { aiutoAcceso = !(s && s.featureFlags && s.featureFlags.help === false); };
    try { Promise.resolve(R.sendMessage({ type: MSG.GET_SETTINGS })).then((r) => leggi(r && (r.settings || r))).catch(() => {}); } catch (_) {}
    try { R.onMessage.addListener((m) => { if (m && m.type === MSG.SETTINGS_UPDATED && m.settings) leggi(m.settings); }); } catch (_) {}
  }

  global.SN_MENU_IMPOSTAZIONI = { segna, voceDi, vociMenu, nidifica, paginaDi, aiutoAcceso: () => aiutoAcceso };
  if (global.document && paginaDi()) {
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
    seguiAiuto();
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
