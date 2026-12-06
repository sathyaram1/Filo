// I collegamenti dell'utente, siti e programmi (#1803), che la griglia delle app della home disegna come le altre app
// (#2711), e la freccia che ripiega la chat. Le voci le scrive il main (src/main/services/barraSiti.js), il posto la
// disposizione delle carte: qui icone, nomi e mosse, mai la lista intera. Prove in tests/newtab-barra-siti.spec.mjs.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const ATTESA_RIMETTI_MS = 8000;

  let d = null;
  let voci = [];
  const ascoltatori = new Set();
  let ripiegata = false;
  let pronta = false;

  const el = (tag, cls, testo) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  };
  const Carte = () => global.SN_DASH_CARTE;
  const avviso = (t, azione) => { try { Carte().avviso(t, azione); } catch (_) {} };
  const maiuscola = (t) => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
  const idGriglia = (v) => global.SN_CARTE_HOME.PREFISSO_COLLEGAMENTO + v.id;
  const voce = (id) => voci.find((v) => idGriglia(v) === id) || null;

  function aggiorna(lista) {
    if (!Array.isArray(lista)) return;
    voci = lista;
    for (const f of ascoltatori) { try { f(); } catch (_) {} }
  }

  function muovi(mossa) {
    return d.send({ type: MSG.BARRA_SITI_MODIFICA, mossa }).then((r) => {
      if (r && Array.isArray(r.voci)) aggiorna(r.voci);
      if (r && r.ok === false && r.error) avviso(maiuscola(r.error));
      if (r && r.ok && r.gia && r.voce) giaQui(r.voce);
      // A griglia piena il nuovo va nel «+» chiuso, o ci va l'app a cui ha preso il posto: senza l'avviso il gesto
      // sembrerebbe non riuscito, o l'app sparita.
      const CH = global.SN_CARTE_HOME;
      if (r && r.ok && r.nelPiu && r.voce) avviso(CH.fraseNelPiu([r.voce.nome]));
      if (r && r.ok && Array.isArray(r.spinte) && r.spinte.length) avviso(CH.fraseNelPiu(r.spinte.map((id) => (voce(id) || {}).nome || CH.titoloDi(id))));
      return r || { ok: false };
    });
  }
  // Lasciato di nuovo un collegamento che c'è già: la sua app si fa vedere, o il gesto sembra non riuscito.
  function giaQui(v) {
    const n = document.querySelector(`.dash-altro-app[data-id="${CSS.escape(idGriglia(v))}"]`);
    if (n) {
      // La stessa luce del punto del filo ritrovato.
      n.classList.remove('dash-trovato');
      void n.offsetWidth;
      n.classList.add('dash-trovato');
      try { n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {}
      n.addEventListener('animationend', () => n.classList.remove('dash-trovato'), { once: true });
    }
    avviso(`${v.nome} è già fra le app${n ? '' : ', nel «+»'}`);
  }

  function apri(v) {
    if (v.tipo === 'app') {
      d.send({ type: MSG.BARRA_SITI_AVVIA, id: v.id }).then((r) => { if (!r || !r.ok) avviso(maiuscola((r && r.error) || 'il programma non è partito')); });
      return;
    }
    d.send({ type: MSG.OPEN_URL, url: v.url, via: 'barra_siti' }).then((r) => { if (r && r.aperto === false && r.frase) avviso(r.frase); });
  }

  // L'icona salvata, o quella del sito appena trovata (che resta col collegamento), o la lettera del nome.
  function iconaIn(v, posto) {
    posto.textContent = '';
    posto.dataset.per = v.id;
    const lettera = () => {
      posto.textContent = '';
      posto.appendChild(el('span', 'dash-collegamento-lettera', (v.nome.trim().charAt(0) || '·').toUpperCase()));
    };
    const metti = (src) => {
      const img = el('img');
      img.alt = '';
      img.draggable = false;
      img.addEventListener('error', lettera, { once: true });
      img.src = src;
      posto.textContent = '';
      posto.appendChild(img);
    };
    if (v.icona) { metti(v.icona); return; }
    lettera();
    if (v.tipo !== 'sito' || !/^https?:/i.test(v.url) || !d.iconaDelSito) return;
    d.iconaDelSito(v.url).then((dato) => {
      if (!dato || !posto.isConnected || posto.dataset.per !== v.id) return;
      metti(dato);
      d.send({ type: MSG.BARRA_SITI_MODIFICA, mossa: { tipo: 'icona', id: v.id, icona: dato } }).catch(() => {});
    }).catch(() => {});
  }

  // ===== Un campo piccolo accanto a chi l'ha chiesto: l'indirizzo da aggiungere, il nome nuovo =====
  function chiediTesto({ ancora, valore = '', segnaposto = '', etichetta }) {
    return new Promise((resolve) => {
      document.querySelector('.dash-collegamento-campo')?.remove();
      const f = el('form', 'dash-collegamento-campo');
      const i = el('input');
      i.type = 'text';
      i.value = valore;
      i.placeholder = segnaposto;
      i.setAttribute('aria-label', etichetta);
      i.spellcheck = false;
      f.appendChild(i);
      document.body.appendChild(f);
      const r = ancora && ancora.isConnected ? ancora.getBoundingClientRect() : { left: global.innerWidth / 2, top: global.innerHeight / 2, bottom: global.innerHeight / 2 };
      const w = f.offsetWidth;
      f.style.left = `${Math.max(8, Math.min(r.left, global.innerWidth - w - 8))}px`;
      // Sotto l'icona, o sopra se in fondo alla finestra non ci sta.
      const sotto = r.bottom + 6;
      f.style.top = `${sotto + f.offsetHeight + 8 <= global.innerHeight ? sotto : Math.max(8, r.top - f.offsetHeight - 6)}px`;
      let finito = false;
      const fine = (v) => { if (finito) return; finito = true; f.remove(); resolve(v); };
      f.addEventListener('submit', (e) => { e.preventDefault(); fine(i.value.trim() || null); });
      i.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fine(null); } });
      i.addEventListener('blur', () => fine(null));
      i.focus();
      i.select();
    });
  }
  // `cella`: il posto della griglia in cui va, se l'utente l'ha scelto. → il collegamento aggiunto (o quello che c'era
  // già), o null.
  const nelPosto = (cella) => (Number.isInteger(cella) ? { cella } : {});
  async function chiediSito(ancora, cella) {
    const testo = await chiediTesto({ ancora, segnaposto: 'youtube.com', etichetta: 'Indirizzo del sito da aggiungere' });
    if (!testo) return null;
    const r = await muovi({ tipo: 'aggiungi', url: testo, ...nelPosto(cella) });
    return r && r.ok && r.voce ? r.voce : null;
  }
  async function rinomina(v, ancora) {
    const nome = await chiediTesto({ ancora, valore: v.nome, etichetta: `Nome nuovo per ${v.nome}` });
    if (nome && nome !== v.nome) muovi({ tipo: 'rinomina', id: v.id, nome, cosa: v.nome });
  }
  // Eliminato si ritrova per qualche secondo dall'avviso; `rimesso(id)` lo riporta al suo posto della griglia.
  function elimina(v, rimesso) {
    return muovi({ tipo: 'togli', id: v.id, cosa: v.nome }).then((r) => {
      if (!r || !r.ok) return;
      avviso(`${v.nome} eliminato`, {
        etichetta: 'Rimetti',
        durata: ATTESA_RIMETTI_MS,
        fai: () => muovi({ tipo: 'aggiungi', ...(v.tipo === 'app' ? { percorso: v.percorso } : { url: v.url }), nome: v.nome, icona: v.icona })
          .then((x) => { if (x && x.ok && x.voce && typeof rimesso === 'function') rimesso(idGriglia(x.voce)); }),
      });
    });
  }
  function copia(testo) {
    try { navigator.clipboard.writeText(testo).then(() => avviso('Indirizzo copiato'), () => {}); } catch (_) {}
  }
  // Le voci del tasto destro di un collegamento, oltre a quelle di ogni app della griglia.
  function vociMenu(v, ancora, rimesso) {
    const lista = [{ etichetta: v.tipo === 'app' ? `Avvia ${v.nome}` : `Apri ${v.nome}`, fai: () => apri(v) }];
    lista.push({ etichetta: 'Rinomina…', fai: () => rinomina(v, ancora) });
    if (v.tipo === 'sito') lista.push({ etichetta: 'Copia l\'indirizzo', fai: () => copia(v.url) });
    return { prima: lista, ultima: { etichetta: 'Elimina', fai: () => elimina(v, rimesso) } };
  }

  // ===== Da fuori: un indirizzo, o un programma dal suo file. Un'immagine no: lasciata qui va alla chat. =====
  const tipi = (dt) => Array.from((dt && dt.types) || []);
  function accetta(dt) {
    const t = tipi(dt);
    if (t.includes('application/x-filo-carta')) return false;
    if (t.includes('Files')) return Array.from(dt.items || []).every((i) => i.kind === 'file' && !/^image\//i.test(i.type || ''));
    return t.includes('text/uri-list');
  }
  // `cella`: il posto della griglia in cui è stato lasciato (il primo, se sono più programmi). → il primo collegamento
  // aggiunto, o null.
  async function aggiungiDa(dt, cella) {
    if (tipi(dt).includes('Files')) {
      const leggi = global.filo && global.filo.percorsoDelFile;
      const percorsi = Array.from(dt.files || []).map((f) => (leggi ? leggi(f) : '')).filter(Boolean);
      if (!percorsi.length) { avviso('Non riesco a leggere da dove viene questo file'); return null; }
      let primo = null;
      for (const percorso of percorsi) {
        const r = await muovi({ tipo: 'aggiungi', percorso, ...(primo ? {} : nelPosto(cella)) });
        if (!primo && r && r.ok && r.voce && !r.gia) primo = r.voce;
      }
      return primo;
    }
    const url = global.SN_INDIRIZZI_TRASCINATI.primo(dt.getData('text/uri-list'));
    if (!url) return null;
    const r = await muovi({ tipo: 'aggiungi', url, ...nelPosto(cella) });
    return r && r.ok && r.voce && !r.gia ? r.voce : null;
  }

  // ===== La chat ripiegata =====
  function mostraRipiegata(b) {
    ripiegata = !!b;
    d.dash.dataset.chatRipiegata = ripiegata ? '1' : '0';
    const parola = ripiegata ? 'Riapri la chat' : 'Ripiega la chat';
    d.freccia.title = parola;
    d.freccia.setAttribute('aria-label', parola);
    d.freccia.setAttribute('aria-expanded', String(!ripiegata));
    if (!ripiegata) delete d.freccia.dataset.nuovo;
  }
  function ripiega(b) {
    if (!!b === ripiegata) return;
    mostraRipiegata(b);
    d.send({ type: MSG.UPDATE_SETTINGS, settings: { chatRipiegata: !!b } }).catch(() => {});
  }
  // Una risposta di Filo arrivata a chat ripiegata: la freccia lo dice, così niente si legge nel vuoto.
  function guardaRisposte() {
    if (!global.MutationObserver || !d.bubbles) return;
    new MutationObserver((cambi) => {
      if (!ripiegata || !pronta) return;
      // Anche la risposta che cresce in una bolla nata prima del ripiego (lo streaming scrive dentro, non aggiunge bolle).
      const dentro = (n) => {
        const e = n && (n.nodeType === 1 ? n : n.parentElement);
        return !!(e && e.closest('.dash-bubble-filo'));
      };
      const porta = (n) => dentro(n) || (n.nodeType === 1 && !!n.querySelector('.dash-bubble-filo'));
      const nuova = cambi.some((c) => dentro(c.target) || [...c.addedNodes].some(porta));
      if (nuova) d.freccia.dataset.nuovo = '1';
    }).observe(d.bubbles, { childList: true, subtree: true, characterData: true });
  }

  function applicaImpostazioni(s) {
    if (!s || !d) return;
    if (typeof s.chatRipiegata === 'boolean') mostraRipiegata(s.chatRipiegata);
  }

  async function carica() {
    const r = await d.send({ type: MSG.BARRA_SITI_GET });
    if (r && r.ok && Array.isArray(r.voci)) aggiorna(r.voci);
  }

  function init(deps) {
    d = deps;
    d.freccia.addEventListener('click', () => ripiega(!ripiegata));
    d.freccia.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      Carte().apriMenu(e.clientX, e.clientY, [{ etichetta: ripiegata ? 'Riapri la chat' : 'Ripiega la chat', fai: () => ripiega(!ripiegata) }]);
    });
    // Una scheda portata giù dalla fila (#2084) e lasciata sulla griglia diventa un collegamento. Anche una pagina di
    // Filo: quello che non entra lo dice il main, con l'avviso. Le pagine di Filo hanno tutte l'icona di Filo: la lettera
    // del nome le distingue.
    if (global.SN_SCHEDA_TRASCINATA && d.griglia) {
      global.SN_SCHEDA_TRASCINATA.registraChat(d.griglia, (s, punto) => {
        if (!s || !s.url) return false;
        // Nel posto sotto il puntatore, come un indirizzo lasciato lì.
        const sotto = punto && Number.isFinite(punto.x) ? document.elementFromPoint(punto.x, punto.y) : null;
        const c = sotto && sotto.closest('.dash-altro-griglia.vista > .dash-altro-cella[data-cella]');
        muovi({ tipo: 'aggiungi', url: s.url, nome: s.titolo, icona: /^filo:/i.test(s.url) ? '' : s.icona, ...nelPosto(c ? Number(c.dataset.cella) : null) });
        return true;
      }, { ogniScheda: true });
    }
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === MSG.BARRA_SITI_CAMBIATA && Array.isArray(msg.voci)) aggiorna(msg.voci);
    });
    guardaRisposte();
    carica().catch(() => {});
  }

  global.SN_DASH_BARRA_SITI = {
    init,
    applicaImpostazioni,
    ripiegata: () => ripiegata,
    ripiega,
    // Chi scrive a chat ripiegata la riapre: la risposta arriva dove la si vede.
    perInvio() { if (ripiegata) ripiega(false); },
    pronta() { pronta = true; },
    // I collegamenti per la griglia delle app (dashboard-carte.js).
    voce,
    idGriglia,
    alCambio(f) { ascoltatori.add(f); return () => ascoltatori.delete(f); },
    apri,
    iconaIn,
    chiediSito,
    vociMenu,
    elimina,
    accetta,
    aggiungiDa,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
