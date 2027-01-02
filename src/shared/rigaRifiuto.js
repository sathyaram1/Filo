// La riga sotto un rifiuto (#2923, #2187), una per tutte le chat (home, Aiuto ed Editor, Mazzi): di chi è il limite,
// l'uscita quando è del modello, «Segnala» per ultimo. Cosa dire e cosa mandare lo decide rifiutoModello.js; la
// segnalazione passa dalla conferma di sempre. Stile in theme.css (.filo-rifiuto); prove tests/rifiuto-modello.spec.mjs.

(function (global) {
  'use strict';
  // Una pagina di Filo lo carica due volte, dal preload e dal suo HTML: la voce del menu resta una.
  if (global.SN_RIGA_RIFIUTO) return;

  const MEMORIA = 'filo_rifiuti_segnalati';
  const MAX_MEMORIA = 200;
  const LIMITE_DI_FILO = 'Questo è un {{limite di Filo|Filo non aiuta a fare un danno diretto a una persona: truffe, molestie, diffamazione, inganni. '
    + 'E non procura mezzi fatti per un danno grave ad altri: armi, esplosivi, strumenti per spiare. Vale con qualunque modello.}}.';
  const LIMITE_DEL_MODELLO = 'Il limite è del modello in uso, non di Filo.';
  const PAGINA_DI_FILO = (() => { try { return global.location.protocol === 'filo:'; } catch (_) { return false; } })();

  const R = () => global.SN_RIFIUTO_MODELLO;
  const MSG = () => global.SN_MSG.MSG;
  const manda = (m) => Promise.resolve(global.chrome.runtime.sendMessage(m)).catch(() => null);

  // Quali righe hanno già mandato la segnalazione: un'impronta, mai il testo, e mai nella memoria di un sito.
  function impronta(d) {
    let h = 5381;
    for (const c of `${d.di || ''}|${d.motivo || ''}|${d.parole}`) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
    return h.toString(36);
  }
  function segnalati() {
    if (!PAGINA_DI_FILO) return [];
    try { const l = JSON.parse(global.localStorage.getItem(MEMORIA) || '[]'); return Array.isArray(l) ? l.map(String) : []; } catch (_) { return []; }
  }
  function ricorda(d) {
    if (!PAGINA_DI_FILO) return;
    try { global.localStorage.setItem(MEMORIA, JSON.stringify([...segnalati(), impronta(d)].slice(-MAX_MEMORIA))); } catch (_) {}
  }

  async function avvisa(text) {
    const Ui = global.SN_CONFIRM_UI;
    if (Ui && Ui.notify) await Ui.notify({ title: 'Segnalazione non inviata', text }).catch(() => {});
  }

  // → true se la segnalazione è partita, false se l'utente ha detto no o non è andata (e allora lo dice).
  // `bozza.testo`: il testo come l'utente lo ha corretto, che resta anche se poi annulla.
  // `chat`: la conversazione del no, da cui il main sa cosa era stato letto prima.
  async function segnala(d, bozza, chat) {
    const Conferma = global.SN_CONFERMA_AZIONE;
    let action = R().segnalazione(d);
    const GUASTO = 'Non sono riuscito a mandarla. Riprova fra poco.';
    // Le parole corrette nel riquadro sono dell'utente, e il main lo deve sapere: un segreto scritto da lui si conferma.
    let parole = [];
    const prova = () => manda({ type: MSG().FILO_RUN_ACTION, action, parole, rifiuto: true, ...(chat ? { chatId: chat } : {}) });
    // «Segnala» l'ha premuto l'utente: se il guardiano la ferma, la seconda volta Filo gli chiede nel riquadro, col motivo.
    const proponi = async () => {
      const r = await prova();
      return r && r.output && r.output.blocked === 'guardiano' ? prova() : r;
    };
    const chiedi = async (r, { correggi }) => {
      const campo = correggi && (r.parti || []).find((p) => p && p.citazione === action.testo);
      if (campo) Object.assign(campo, { correggibile: true, citazione: bozza.testo || action.testo });
      const opts = { title: 'Filo chiede conferma', text: r.describe || '', parti: r.parti, avviso: r.avviso || '', guardiano: r.guardiano || '' };
      const risposta = await Conferma.chiedi({ livello: r.needsConfirm, opts, action, manda });
      if (campo) bozza.testo = campo.citazione;
      return risposta === 'si';
    };
    let r = await proponi();
    if (r && r.needsConfirm) {
      if (!(await chiedi(r, { correggi: true }))) return false;
      // Il testo corretto è un'altra azione: il main la guarda da capo, e richiede solo se ora vuole di più di un OK.
      if (bozza.testo && bozza.testo !== action.testo) {
        action = { ...action, testo: bozza.testo };
        parole = [bozza.testo];
        r = await proponi();
        if (r && r.needsConfirm >= 3 && !(await chiedi(r, { correggi: false }))) return false;
      }
    }
    if (r && r.needsConfirm) {
      r = await Conferma.manda(manda, { action, parole, ...(PAGINA_DI_FILO ? {} : { assistente: true }) });
      // Fermata dalla rilettura o da una domanda rifatta, e l'utente ha detto di non mandarla.
      if (r && !r.executed && (r.ripensata || (r.output && r.output.rilettura))) return false;
    }
    if (r && r.executed) return true;
    const o = (r && r.output) || {};
    await avvisa(o.frase || (o.rifiuto && o.error) || GUASTO);
    return false;
  }

  function bottone(classe, testo, titolo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `${classe} filo-rifiuto-btn`;
    b.textContent = testo;
    b.title = titolo;
    return b;
  }

  // `classe` dei bottoni, `apri(uscita, dato, bottone)`, `gesto(evento)` (il clic è dell'utente) e `chat()` (la
  // conversazione, se tiene le sue letture) li dà la chat.
  async function metti(bolla, dato, opzioni = {}) {
    const d = R() ? R().perIlDisco(dato) : null;
    if (!bolla || !d || bolla.querySelector('.filo-rifiuto')) return;
    // La scelta si conosce già dalla riga di prima: aspettarla ogni volta farebbe saltare una chat riaperta.
    if (accesa !== false) bolla.appendChild(disegna(d, opzioni, accesa === null));
    await leggiScelta();
    if (accesa === false) togliTutte();
    else for (const el of bolla.querySelectorAll('.filo-rifiuto[hidden]')) el.hidden = false;
  }

  let accesa = null;
  async function leggiScelta() {
    try {
      const s = (await global.chrome.storage.local.get('settings')).settings;
      accesa = !(s && s.rifiutoModello && s.rifiutoModello.enabled === false);
    } catch (_) { accesa = accesa !== false; }
  }
  function togliTutte() { for (const el of document.querySelectorAll('.filo-rifiuto')) el.remove(); }

  function disegna(d, { classe = '', apri = null, gesto = () => true, chat = () => '' }, nascosta) {
    const box = document.createElement('div');
    box.className = 'filo-rifiuto';
    box.hidden = nascosta;
    box.dataset.limite = d.di === 'filo' ? 'filo' : 'modello';
    const riga = document.createElement('div');
    riga.className = 'filo-rifiuto-riga';
    if (d.di === 'filo') riga.innerHTML = global.SN_MARKDOWN.render(LIMITE_DI_FILO);
    else riga.textContent = LIMITE_DEL_MODELLO;
    const fila = document.createElement('div');
    fila.className = 'filo-rifiuto-tasti';

    const u = d.di === 'filo' || typeof apri !== 'function' ? null : R().uscita(d.parole);
    if (u) {
      const b = bottone(classe, u.etichetta, u.titolo);
      b.dataset.uscita = u.tipo;
      // Un doppio clic apre una scheda sola; chiusa quella, il bottone riapre.
      b.addEventListener('click', async (e) => {
        if (!gesto(e) || b.disabled) return;
        b.disabled = true;
        try { await apri(u, d, b); } catch (_) {}
        setTimeout(() => { b.disabled = false; }, 1500);
      });
      fila.appendChild(b);
    }

    const s = bottone(classe, 'Segnala', 'Di\' a chi fa Filo che questo no è sbagliato: prima leggi e correggi cosa parte');
    s.dataset.segnala = '1';
    const fatta = () => { s.textContent = 'Segnalato'; s.title = 'La ritrovi fra le tue segnalazioni'; s.disabled = true; };
    if (segnalati().includes(impronta(d))) fatta();
    const bozza = {};
    s.addEventListener('click', async (e) => {
      if (!gesto(e) || s.disabled) return;
      s.disabled = true;
      let partita = false;
      try { partita = await segnala(d, bozza, chat()); } catch (_) {}
      if (partita) { ricorda(d); fatta(); } else s.disabled = false;
    });
    fila.appendChild(s);

    box.append(riga, fila);
    return box;
  }

  // «Non mostrare più questa riga»: lo stesso interruttore di Preferenze, e le righe a schermo se ne vanno subito.
  async function nonMostrarePiu() {
    const r = await manda({ type: MSG().UPDATE_SETTINGS, settings: { rifiutoModello: { enabled: false } } });
    if (r && r.ok !== false) { accesa = false; togliTutte(); }
  }
  function voci(target) {
    const el = target && target.nodeType === 1 ? target : target && target.parentElement;
    const box = el && el.closest ? el.closest('.filo-rifiuto') : null;
    if (!box) return [];
    const I = global.SN_ICONS || {};
    return [{ type: 'item', icon: typeof I.eyeOff === 'function' ? I.eyeOff(16) : '', label: 'Non mostrare più questa riga', verbo: 'hide', elemento: box, onClick: nonMostrarePiu }];
  }
  if (PAGINA_DI_FILO) {
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    global.SN_VOCI_PAGINA.push(voci);
  }

  global.SN_RIGA_RIFIUTO = { metti };
})(typeof globalThis !== 'undefined' ? globalThis : self);
