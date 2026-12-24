// Gestione: la fila (SPEC-FILA, #3034, #3114). Legge dal server posto, quanto manca e perché un lavoro non parte; disegna
// il posto sulle righe, il selettore 3 2 1 0 della scheda Fila, l'età in Aspettano, e sposta un feedback di posto
// (tasto destro, trascinamento) con l'annulla. I testi stanno in SN_FILA_POSTI. Prove: tests/manage-fila-schede.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const GET = MSG.FILA_QUANTO_GET || 'fila_quanto_get';
  const P = window.SN_FILA_POSTI;
  const MR = window.SN_MANAGE_REVIEW;
  // Il server ricalcola i da giudicare al più ogni dieci minuti: chiederlo più spesso non porta numeri nuovi.
  const RINNOVO_MS = 5 * 60 * 1000;
  const RIPROVA_MS = 60 * 1000;
  // Un cambio arrivato dal vivo rilegge la fila, al più ogni due minuti: anche il battito di un lavoro è un cambio, e
  // ogni lettura costa al server la fila intera.
  const FORZA_MIN_MS = 2 * 60 * 1000;
  const VOCE_KEY = 'filo_manage_fila_voce';
  const ACCESA_KEY = 'filo_manage_fila_accesa';
  const GIORNO_MS = 24 * 60 * 60 * 1000;
  // L'id della riga che l'owner sta trascinando da questa lista, null fuori da un trascinamento.
  let trascinata = null;

  const leggi = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const scrivi = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* resta per questa apertura */ } };

  let voci = {};
  let stato = null;
  let fusioni = null;
  // L'ultima risposta nota apre la pagina già nella forma giusta; i numeri arrivano dopo.
  let accesa = leggi(ACCESA_KEY) === '1';
  let chiestaAt = -Infinity;
  let forzataAt = -Infinity;
  let inVolo = false;
  let voce = P.voceSalvata(leggi(VOCE_KEY));
  const ascolti = [];
  let ganci = {
    ridisegna() {}, admin: () => false, riga: () => null, numero: () => '', conto: (n) => `(${n})`,
    toast() {}, invia: (m) => send(m),
  };

  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    if (window.chrome && chrome.runtime && chrome.runtime.sendMessage) return chrome.runtime.sendMessage(m);
    return Promise.reject(new Error('canale main non disponibile'));
  }
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  // ── I dati del server ─────────────────────────────────────────────────────

  function riga(id) {
    const t = window.SN_FILA_QUANTO ? window.SN_FILA_QUANTO.testoVoce(voci[id]) : '';
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  }

  /** Il titolo di un pallino: quello di sempre, più quanto manca se il server lo sa. */
  function titolo(id, base) {
    const r = riga(String(id));
    return r ? `${base}\n${r}` : base;
  }

  // I pallini già disegnati prendono il titolo senza ridisegnare la lista (niente movimenti inutili).
  function applica() {
    document.querySelectorAll('[data-quanto-id][data-titolo]').forEach((el) => {
      el.title = titolo(el.getAttribute('data-quanto-id'), el.getAttribute('data-titolo'));
    });
    document.querySelectorAll('[data-fusione-id]').forEach((el) => {
      const t = conPostoFusione(el.getAttribute('data-fusione-id'), el.getAttribute('data-nome'));
      if (el.textContent !== t) el.textContent = t;
    });
  }

  function conPostoFusione(id, nome) {
    const p = window.SN_FILA_QUANTO ? window.SN_FILA_QUANTO.testoFusione(fusioni, id) : '';
    return p ? `${nome}: ${p}` : nome;
  }

  /** Il segno «Unit sulla fusione» col posto nella fila (#3746): arriva dopo, senza ridisegnare la riga né il dettaglio. */
  function fusioneHtml(fb, [nome, perche]) {
    if (ganci.admin()) chiedi();
    const id = String(fb._id);
    return `<span class="mg-work-idle mg-attesa-server" data-fusione-id="${esc(id)}" data-nome="${esc(nome)}" title="${esc(perche)}">${esc(conPostoFusione(id, nome))}</span>`;
  }

  const firma = () => JSON.stringify([accesa, voci, stato]);

  /** Chiede la fila al server; `forza` rilegge subito (un cambio visto dal vivo), con un tetto alla frequenza. */
  async function chiedi(opts) {
    const ora = Date.now();
    // `subito`: l'owner ha appena spostato una riga, e il nuovo posto lo vuole vedere.
    const forza = !!(opts && opts.forza) && (!!opts.subito || ora - forzataAt >= FORZA_MIN_MS);
    if (inVolo || (!forza && ora - chiestaAt < RINNOVO_MS)) return;
    inVolo = true;
    chiestaAt = ora;
    if (forza) forzataAt = ora;
    try {
      const r = await ganci.invia({ type: GET });
      if (r && r.ok) {
        const prima = firma();
        accesa = r.accesa === true;
        voci = accesa && r.voci && typeof r.voci === 'object' ? r.voci : {};
        stato = accesa && r.fila && typeof r.fila === 'object' ? r.fila : null;
        fusioni = r.fusioni || null;
        scrivi(ACCESA_KEY, accesa ? '1' : '0');
        applica();
        if (firma() !== prima) { ganci.ridisegna(); for (const fn of ascolti) fn(); }
      } else {
        // Senza numeri la pagina resta com'era; si riprova dopo un minuto, al prossimo disegno della lista.
        chiestaAt = ora - RINNOVO_MS + RIPROVA_MS;
      }
    } catch (_) {
      chiestaAt = ora - RINNOVO_MS + RIPROVA_MS;
    } finally {
      inVolo = false;
    }
  }

  /** Lo stato della fila per chi lo mostra altrove (Automazioni): copie, mai i riferimenti. */
  function dati() {
    return { accesa, voci: Object.assign({}, voci), stato: stato ? JSON.parse(JSON.stringify(stato)) : null };
  }

  // ── Le righe ──────────────────────────────────────────────────────────────

  function lavoroDi(fb) {
    const n = ganci.numero(fb);
    return n && stato && stato.lavori ? stato.lavori[n] || null : null;
  }

  /** Il posto sulla riga, al posto dei pallini; '' se la fila è spenta (restano i pallini). */
  function postoHtml(fb) {
    if (!accesa || !fb) return '';
    chiedi();
    const v = voci[fb._id];
    const testo = P.testoPosto(fb, v);
    const t = P.titoloPosto(fb, v, lavoroDi(fb));
    return `<span class="mg-posto" data-posto="${P.voceDi(fb)}" title="${esc(t)}">${esc(testo)}</span>`;
  }

  const PERCHE_FERMO = {
    domanda: 'Aspetta la tua risposta alla domanda',
    L4: 'Aspetta la tua decisione sul controllo di sicurezza (L4)',
    L5: 'Aspetta il tuo via libera alla fusione (L5)',
    decisione: 'Aspetta una tua decisione',
  };
  const DATA = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  /** L'età di un lavoro fermo sull'owner (Aspettano): «da 3 giorni», col motivo e la data nell'hover. */
  function etaHtml(fb, opts) {
    const ms = MR.fermoDalMs(fb);
    const giorni = ms === null ? null : Math.max(0, Math.floor((Date.now() - ms) / GIORNO_MS));
    const testo = giorni === null ? 'da -' : (giorni === 0 ? 'da oggi' : (giorni === 1 ? 'da ieri' : `da ${giorni} giorni`));
    const perche = PERCHE_FERMO[MR.fermoSullOwner(fb, opts)] || '';
    const t = [perche, ms === null ? 'Da quando: -' : `Fermo dal ${DATA.format(new Date(ms))}`].filter(Boolean).join('\n');
    return `<span class="mg-posto mg-posto--eta" title="${esc(t)}">${esc(testo)}</span>`;
  }

  // ── Il selettore 3 2 1 0 ──────────────────────────────────────────────────

  const gruppo = document.getElementById('mgFilaVoci');
  function segnaSopra(b) {
    if (!gruppo) return;
    for (const x of gruppo.querySelectorAll('[data-posto]')) x.classList.toggle('mg-fila-voce--sopra', x === b);
  }
  if (gruppo) {
    // Una voce per posto del dato condiviso, dal più alto: un posto nuovo ha la sua voce senza toccare la pagina.
    for (const n of P.POSTI) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mg-livello-btn mg-fila-voce';
      b.dataset.posto = String(n);
      b.setAttribute('aria-pressed', n === voce ? 'true' : 'false');
      b.title = `${P.VOCI[n].nome}: ${P.VOCI[n].riga}`;
      b.append(String(n));
      const c = document.createElement('span');
      c.className = 'mg-livello-count';
      b.appendChild(c);
      gruppo.appendChild(b);
    }
    gruppo.addEventListener('click', (e) => {
      const b = e.target.closest('[data-posto]');
      if (b) scegli(Number(b.dataset.posto));
    });
    // Una riga lasciata su una voce va in quel posto (solo l'owner): la voce si accende sotto il puntatore. La riga è
    // quella partita da questa lista (`trascinata`): un trascinamento da fuori porta dati che chiunque può scrivere (#1544).
    gruppo.addEventListener('dragover', (e) => {
      const b = e.target.closest('[data-posto]');
      if (!b || !ganci.admin() || !trascinata) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      segnaSopra(b);
    });
    gruppo.addEventListener('dragleave', (e) => {
      if (!gruppo.contains(e.relatedTarget)) segnaSopra(null);
    });
    gruppo.addEventListener('drop', (e) => {
      const b = e.target.closest('[data-posto]');
      segnaSopra(null);
      const id = trascinata;
      trascinata = null;
      if (!b || !id || !ganci.admin()) return;
      e.preventDefault();
      sposta(id, Number(b.dataset.posto));
    });
  }

  function scegli(n) {
    if (!P.POSTI.includes(n) || n === voce) return;
    voce = n;
    scrivi(VOCE_KEY, String(n));
    ganci.ridisegna({ subito: true });
  }

  /** La fila è accesa (lo dice il server; prima della risposta, l'ultima volta che l'ha detto). */
  function attiva() {
    return accesa;
  }

  /**
   * La voce scelta della Fila, ordinata: `lista` sono le righe della scheda (già filtrate per fiducia), `modo` l'ordine
   * scelto dall'owner. Aggiorna i conteggi del selettore. → { lista, vuota, nome }.
   */
  function vista(lista, modo) {
    chiedi();
    const parti = P.partiziona(lista);
    if (gruppo) {
      for (const b of gruppo.querySelectorAll('[data-posto]')) {
        const n = Number(b.dataset.posto);
        b.setAttribute('aria-pressed', n === voce ? 'true' : 'false');
        const c = b.querySelector('.mg-livello-count');
        if (c) c.textContent = ` ${ganci.conto(parti[n].length)}`;
      }
    }
    return { lista: P.ordina(parti[voce], voce, voci, modo), vuota: P.VOCI[voce].vuota, nome: P.VOCI[voce].nome };
  }

  function mostraSelettore(si) {
    if (gruppo) gruppo.hidden = !si;
  }

  // ── Spostare di posto ─────────────────────────────────────────────────────

  const FRASE = { emergenza: 'è un’emergenza', fila: 'è in fila', fuori: 'è da giudicare', catalogo: 'è nel catalogo' };
  const fraseDi = (n) => FRASE[(window.SN_FB_TRANSITIONS.POSTI || {})[n]] || `è al posto ${n}`;

  /** Scrive il posto `n` (la priorità) di `id`, subito sulla riga, con «Annulla» nell'avviso. */
  async function sposta(id, n, opts) {
    const fb = ganci.riga(String(id));
    const annulla = !!(opts && opts.annulla);
    if (!fb || !P.POSTI.includes(n)) return false;
    const prima = fb.priority;
    const primaManuale = fb.priorityManual;
    const p = P.postoDi(fb);
    if (!annulla && p && p.posto === n) return false;
    fb.priority = n;
    fb.priorityManual = true;
    ganci.ridisegna({ subito: true });
    const num = ganci.numero(fb);
    const chi = num ? `#${num}` : 'Il feedback';
    try {
      const r = await ganci.invia({ type: 'feedback_update', id: fb._id, priority: n, priorityManual: true });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
    } catch (e) {
      fb.priority = prima;
      fb.priorityManual = primaManuale;
      ganci.ridisegna({ subito: true });
      ganci.toast(`${chi} non ha cambiato posto: ${(e && e.message) || 'errore'}. Riprova.`, 'err');
      return false;
    }
    chiedi({ forza: true, subito: true });
    if (annulla) {
      ganci.toast(`${chi} è tornato com’era.`, 'ok');
      return true;
    }
    // Annullare rimette il posto di prima: senza una priorità scritta, da giudicare.
    const torna = p ? p.posto : null;
    ganci.toast(`${chi} ${fraseDi(n)}.`, 'ok', 0, torna !== null ? { testo: 'Annulla', fai: () => sposta(fb._id, torna, { annulla: true }) } : null);
    return true;
  }

  /** Le voci del tasto destro su una riga (solo owner): i posti che non ha già. */
  function vociMenu(fb) {
    if (!fb || !ganci.admin()) return [];
    const p = P.postoDi(fb);
    const ora = p ? p.posto : null;
    return [
      { posto: P.POSTO.fila, testo: 'Metti in fila', titolo: 'Entra in fila in fondo, o torna al posto che aveva' },
      { posto: P.POSTO.catalogo, testo: 'Metti in catalogo', titolo: 'Fuori dalla fila: si pesca quando la fila è corta' },
      { posto: P.POSTO.emergenza, testo: 'Emergenza', titolo: 'Parte appena possibile, davanti a tutta la fila' },
    ].filter((x) => Number.isInteger(x.posto) && x.posto !== ora).map((x) => ({ testo: x.testo, titolo: x.titolo, azione: () => sposta(fb._id, x.posto) }));
  }

  // La riga resta la stessa da un disegno all'altro (#3413): il feedback che porta adesso si guarda qui.
  const portata = new WeakMap();

  /** Una riga della lista si trascina (solo owner): su una voce del selettore cambia posto. `si` falso: non più. */
  function preparaRiga(item, voceRiga, si = true) {
    if (!item || !voceRiga) return;
    const nota = portata.has(item);
    if (!si || !ganci.admin()) { if (nota) item.draggable = false; return; }
    portata.set(item, voceRiga);
    item.draggable = true;
    if (nota) return;
    item.addEventListener('dragstart', (e) => {
      const fb = portata.get(item);
      const num = ganci.numero(fb);
      trascinata = String(fb._id);
      e.dataTransfer.setData('text/plain', `${num ? `#${num} ` : ''}${fb.name || ''}`.trim());
      e.dataTransfer.effectAllowed = 'move';
      item.classList.add('mg-item--trascinata');
    });
    // Il drop arriva prima del dragend: qui la riga si dimentica anche quando cade fuori dalle voci.
    item.addEventListener('dragend', () => { trascinata = null; item.classList.remove('mg-item--trascinata'); segnaSopra(null); });
  }

  function collega(g) {
    ganci = Object.assign({}, ganci, g || {});
  }

  window.SN_MANAGE_FILA = Object.freeze({
    titolo, chiedi, applica, dati, alCambio: (fn) => { if (typeof fn === 'function') ascolti.push(fn); },
    attiva, postoHtml, fusioneHtml, etaHtml, vista, mostraSelettore, voce: () => voce, scegli, sposta, vociMenu, preparaRiga, collega,
  });
})();
