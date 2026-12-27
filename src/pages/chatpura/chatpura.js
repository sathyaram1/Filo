// Chat pura (#1381): conversazioni isolate coi modelli scelti, più modelli affiancati sulla stessa domanda.
// La pagina mostra e chiede; cosa vede ogni modello e cosa si salva lo decidono il main e SN_CHAT_PURA.
// Prove: tests/chat-pura.spec.mjs.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const L = window.SN_CHAT_PURA;
  const Md = window.SN_MARKDOWN;
  const Err = window.SN_CHAT_ERRORS;
  const Rif = window.SN_RIFERIMENTI_CHAT;
  const Trascino = window.SN_TRASCINO_INTERNO;
  const { copiaTesto } = window.SN_AZIONI_MESSAGGIO;
  const $ = (id) => document.getElementById(id);
  const send = (m) => Promise.resolve(chrome.runtime.sendMessage(m)).catch(() => null);

  function icona(nome, size = 16) {
    const I = window.SN_ICONS;
    return I && typeof I[nome] === 'function' ? I[nome](size) : '';
  }
  function el(tag, cls, testo) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  }
  function quando(ms) {
    const d = new Date(ms);
    if (!ms || Number.isNaN(d.getTime())) return '';
    const g = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const oggi = g(new Date());
    if (g(d) === oggi) return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    if (g(d) === oggi - 864e5) return 'ieri';
    return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  }
  const euro = (n) => (n == null ? '—' : `${String(n).replace('.', ',')} $`);

  // ── Stato ────────────────────────────────────────────────────────────────
  let elenco = [];
  let corrente = null;         // la conversazione aperta, com'è nel main
  let bozza = { modelli: [], memoria: false }; // la conversazione nuova prima della prima domanda: non esiste finché non si chiede
  let scegliibili = null;      // { registro, catalogo, partenza }
  const vive = new Map();      // reqId «id|turno|modello» → { testo, ragionamento }
  let riferimenti = [];        // i riferimenti lasciati nel campo, in coda alla domanda all'invio (SN_RIFERIMENTI_CHAT)
  // Ogni cambio di conversazione la conta: una risposta del main chiesta prima di un cambio non riporta indietro.
  let vista = 0;

  const modelli = () => (corrente ? corrente.modelli : bozza.modelli);
  // La risposta del main vale per la conversazione aperta solo se è ancora quella per cui è stata chiesta.
  function aggiornaSeAperta(id, conv) {
    if (!conv || !corrente || corrente.id !== id) return false;
    corrente = conv;
    disegnaTutto();
    return true;
  }

  // ── Messaggi d'errore e d'esito ──────────────────────────────────────────
  const cifra = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true });
  function fraseRifiuto(r) {
    const e = r && r.errore;
    if (e === 'domanda_lunga') return `La domanda è lunga ${cifra(r.lunghezza)} caratteri: il massimo è ${cifra(r.max)}. Accorciala o dividila in due.`;
    if (e === 'nessun_modello') return 'Scegli almeno un modello con il «+» qui sopra.';
    if (e === 'troppi_turni') return `Questa conversazione ha già ${cifra(r.max)} domande: aprine una nuova.`;
    if (e === 'troppi_modelli') return `Si possono affiancare al massimo ${r.max} modelli: togline uno prima.`;
    if (e === 'titolo_lungo') return `Il titolo può avere al massimo ${r.max} caratteri.`;
    if (e === 'eliminata') return 'Questa conversazione è fra le eliminate: rimettila fra le conversazioni per continuare.';
    if (e === 'non_trovata') return 'Questa conversazione non c\'è più.';
    if (e === 'modello_escluso' && r.motivo) return r.motivo;
    if (e === 'troppi_tentativi') return `Questo modello ha già ${r.max} risposte a questa domanda, il massimo: per un'altra, rifai la domanda qui sotto.`;
    if (e === 'in_corso') return 'Il modello sta ancora rispondendo: aspetta che finisca, o fermalo.';
    return 'Non ci sono riuscito: riprova.';
  }
  function mostraErrore(testo, azione) {
    const e = $('errore');
    e.replaceChildren();
    if (!testo) { e.hidden = true; return; }
    e.append(document.createTextNode(testo));
    if (azione) {
      const b = el('button', '', azione.etichetta);
      b.type = 'button';
      b.addEventListener('click', azione.fai);
      e.append(' ', b);
    }
    e.hidden = false;
  }
  let esitoTimer = null;
  function esito(testo, annulla) {
    const e = $('esito');
    clearTimeout(esitoTimer);
    e.replaceChildren(document.createTextNode(testo));
    if (annulla) {
      const b = el('button', '', 'Annulla');
      b.type = 'button';
      b.addEventListener('click', () => { e.hidden = true; annulla(); });
      e.append(' ', b);
    }
    e.hidden = false;
    esitoTimer = setTimeout(() => { e.hidden = true; }, annulla ? 8000 : 4000);
  }

  // ── Elenco delle conversazioni ───────────────────────────────────────────
  const titolo = (r) => L.titoloDi(r) || 'Conversazione nuova';

  function voceConversazione(r) {
    const b = el('button', 'cp-voce');
    b.type = 'button';
    b.dataset.id = r.id;
    b.draggable = true;
    if (corrente && corrente.id === r.id) b.setAttribute('aria-current', 'true');
    const t = el('span', 'cp-voce-titolo', titolo(r));
    t.title = titolo(r);
    b.append(t);
    if (r.memoria) {
      const m = el('span', 'cp-voce-memoria');
      m.innerHTML = icona('memory', 14);
      m.title = 'Vede la memoria di Filo';
      b.append(m);
    }
    b.append(el('span', 'cp-voce-quando', quando(r.aggiornata)));
    b.addEventListener('click', () => apri(r.id));
    // Trascinarla porta il suo contenuto: si legge appena il puntatore ci arriva, prima che il trascinamento parta.
    b.addEventListener('pointerenter', () => preparaRiferimento(r.id));
    b.addEventListener('pointerdown', () => preparaRiferimento(r.id));
    b.addEventListener('dblclick', () => rinomina(r.id));
    return b;
  }

  function disegnaElenco() {
    const attive = elenco.filter((r) => !r.eliminata);
    const via = elenco.filter((r) => r.eliminata);
    $('conversazioni').replaceChildren(...attive.map(voceConversazione));
    if (corrente) $('nuova').removeAttribute('aria-current'); else $('nuova').setAttribute('aria-current', 'true');
    const det = $('eliminate');
    det.hidden = !via.length;
    det.querySelector('summary').textContent = `Eliminate (${via.length})`;
    $('elencoEliminate').replaceChildren(...via.map(voceConversazione));
  }

  async function caricaElenco() {
    const r = await send({ type: MSG.CHAT_PURA_ELENCO });
    if (!r || !r.ok) return;
    elenco = r.conversazioni || [];
    disegnaElenco();
  }

  function rinomina(id) {
    const b = document.querySelector(`.cp-voce[data-id="${CSS.escape(id)}"]`);
    const r = elenco.find((x) => x.id === id);
    if (!b || !r) return;
    const campo = el('input', 'cp-voce-campo');
    campo.value = r.titolo || r.primaDomanda || '';
    campo.maxLength = L.MAX_TITOLO;
    campo.setAttribute('aria-label', 'Titolo della conversazione');
    b.replaceChildren(campo);
    campo.focus();
    campo.select();
    let fatto = false;
    const chiudi = async (salva) => {
      if (fatto) return;
      fatto = true;
      if (salva && campo.value.trim() !== (r.titolo || '')) {
        const res = await send({ type: MSG.CHAT_PURA_MODIFICA, id, op: 'rinomina', titolo: campo.value });
        if (!res || !res.ok) esito(fraseRifiuto(res));
      }
      await caricaElenco();
    };
    campo.addEventListener('click', (e) => e.stopPropagation());
    campo.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); chiudi(true); } else if (e.key === 'Escape') { e.preventDefault(); chiudi(false); }
    });
    campo.addEventListener('blur', () => chiudi(true));
  }

  async function elimina(id) {
    const res = await send({ type: MSG.CHAT_PURA_MODIFICA, id, op: 'elimina' });
    if (!res || !res.ok) { esito(fraseRifiuto(res)); return; }
    if (corrente && corrente.id === id) nuovaConversazione();
    await caricaElenco();
    esito('Conversazione eliminata', () => ripristina(id));
  }
  async function ripristina(id) {
    const res = await send({ type: MSG.CHAT_PURA_MODIFICA, id, op: 'ripristina' });
    if (!res || !res.ok) { esito(fraseRifiuto(res)); return; }
    await caricaElenco();
    aggiornaSeAperta(id, res.conversazione);
  }
  async function memoria(id, acceso) {
    const res = await send({ type: MSG.CHAT_PURA_MODIFICA, id, op: 'memoria', acceso });
    if (!res || !res.ok) { esito(fraseRifiuto(res)); return; }
    await caricaElenco();
    aggiornaSeAperta(id, res.conversazione);
    esito(acceso ? 'Vede la memoria di Filo' : 'Non vede più la memoria di Filo', () => memoria(id, !acceso));
  }

  // Il contenuto di una conversazione da trascinare, letto prima: al dragstart il main non si può più aspettare. Una
  // lettura partita prima di un cambio non scrive: il posto che trova non è più il suo.
  const riferimentiPronti = new Map();
  function preparaRiferimento(id) {
    if (riferimentiPronti.has(id)) return;
    const posto = { riferimento: null };
    riferimentiPronti.set(id, posto);
    send({ type: MSG.CHAT_PURA_RIFERIMENTO, id }).then((r) => {
      if (riferimentiPronti.get(id) !== posto) return;
      if (r && r.ok && r.riferimento) posto.riferimento = r.riferimento; else riferimentiPronti.delete(id);
    });
  }
  // Cambiata altrove: quella già letta si rilegge subito, perché il puntatore può esserci ancora sopra.
  function riferimentoCambiato(id) {
    const ids = id ? [id] : [...riferimentiPronti.keys()];
    for (const x of ids) {
      if (!riferimentiPronti.delete(x)) continue;
      preparaRiferimento(x);
    }
  }
  async function eliminaPerSempre(id) {
    const ok = await window.SN_CONFIRM_UI.confirm({
      title: 'Eliminare per sempre la conversazione?',
      text: 'Spariscono tutti i suoi messaggi, e non si possono riavere.',
      okLabel: 'Elimina',
    });
    if (ok !== true) return;
    const res = await send({ type: MSG.CHAT_PURA_ELIMINA, id });
    if (!res || !res.ok) { esito(fraseRifiuto(res)); return; }
    if (corrente && corrente.id === id) nuovaConversazione();
    await caricaElenco();
  }

  // ── La conversazione aperta ──────────────────────────────────────────────
  // La domanda non ancora mandata, coi riferimenti lasciati nel campo, resta per conversazione anche a pagina chiusa.
  function bozzaDi(id) { try { return localStorage.getItem(`chatPura:bozza:${id || 'nuova'}`) || ''; } catch (_) { return ''; } }
  function riferimentiDi(id) {
    try {
      const v = JSON.parse(localStorage.getItem(`chatPura:rif:${id || 'nuova'}`) || '[]');
      return Array.isArray(v) ? v.map((x) => Rif && Rif.forma(x)).filter(Boolean) : [];
    } catch (_) { return []; }
  }
  function salvaBozza() {
    try {
      const id = corrente ? corrente.id : 'nuova';
      const v = $('domanda').value;
      if (v) localStorage.setItem(`chatPura:bozza:${id}`, v); else localStorage.removeItem(`chatPura:bozza:${id}`);
      if (riferimenti.length) localStorage.setItem(`chatPura:rif:${id}`, JSON.stringify(riferimenti));
      else localStorage.removeItem(`chatPura:rif:${id}`);
    } catch (_) {}
  }

  async function apri(id) {
    const v = ++vista;
    const r = await send({ type: MSG.CHAT_PURA_LEGGI, id });
    if (v !== vista) return;
    if (!r || !r.ok) { esito(fraseRifiuto(r)); return; }
    corrente = r.conversazione;
    riferimenti = riferimentiDi(id);
    if (location.hash !== `#${id}`) history.replaceState(null, '', `#${encodeURIComponent(id)}`);
    $('domanda').value = bozzaDi(id);
    adatta();
    mostraErrore('');
    disegnaTutto(true);
  }

  function nuovaConversazione() {
    vista += 1;
    riferimenti = riferimentiDi(null);
    corrente = null;
    bozza = { modelli: scegliibili && scegliibili.partenza ? [scegliibili.partenza] : [], memoria: false };
    history.replaceState(null, '', '#nuova');
    $('domanda').value = bozzaDi(null);
    adatta();
    mostraErrore('');
    disegnaTutto();
    $('domanda').focus();
  }

  function disegnaTutto(inFondo = false) {
    disegnaElenco();
    disegnaColonne();
    disegnaTurni();
    disegnaRiferimenti();
    allinea();
    aggiornaTasti();
    if (corrente && corrente.eliminata) mostraErrore(fraseRifiuto({ errore: 'eliminata' }), { etichetta: 'Rimetti fra le conversazioni', fai: () => ripristina(corrente.id) });
    if (inFondo) { const t = $('turni'); t.scrollTop = t.scrollHeight; }
  }

  function disegnaColonne() {
    const ms = modelli();
    const box = $('colonne');
    box.style.setProperty('--n', String(Math.max(1, ms.length)));
    if (!ms.length) {
      box.replaceChildren(el('div', 'cp-senza-modelli', 'Nessun modello: aggiungine uno col «+».'));
      return;
    }
    box.replaceChildren(...ms.map((m) => {
      const c = el('div', 'cp-modello');
      c.dataset.ref = m.ref;
      c.draggable = true;
      const n = el('span', 'cp-modello-nome', m.nome);
      n.title = m.ref === m.nome ? m.ref : `${m.nome} (${m.ref})`;
      const via = el('button', 'cp-icona');
      via.type = 'button';
      via.innerHTML = icona('close', 14);
      via.title = 'Togli';
      via.setAttribute('aria-label', `Togli ${m.nome}`);
      via.addEventListener('click', () => togliModello(m.ref));
      c.append(n, via);
      return c;
    }));
  }

  // I nomi stanno sopra le loro colonne: la fila dei nomi lascia a destra lo spazio della barra di scorrimento delle
  // risposte (il «+» sta sopra quello del margine, non nella fila).
  function allinea() {
    const t = $('turni');
    $('colonne').style.marginRight = `${Math.max(0, t.offsetWidth - t.clientWidth)}px`;
  }

  // I riferimenti lasciati nel campo: il titolo in grassetto, il contenuto all'hover, la × per toglierlo.
  function gettone(r, togli) {
    const g = el('span', 'cp-rif');
    g.tabIndex = 0;
    g.append(el('b', '', r.titolo));
    const { aVista, riporta } = window.SN_RIFERIMENTI_CHAT;
    const a = el('span', 'cp-rif-anteprima', aVista(r.testo));
    a.setAttribute('role', 'tooltip');
    g.append(a);
    riporta(g, r.testo, (url) => send({ type: MSG.OPEN_URL, url }));
    if (togli) {
      const x = el('button', 'cp-icona', '×');
      x.type = 'button';
      x.title = 'Togli';
      x.setAttribute('aria-label', `Togli ${r.titolo} dalla domanda`);
      x.addEventListener('click', () => togli(r));
      g.append(x);
    }
    return g;
  }
  function disegnaRiferimenti() {
    const box = $('riferimenti');
    box.hidden = !riferimenti.length;
    box.replaceChildren(...riferimenti.map((r) => gettone(r, (x) => {
      riferimenti = riferimenti.filter((y) => y !== x);
      salvaBozza();
      disegnaRiferimenti();
      $('domanda').focus();
    })));
  }
  function aggiungiRiferimento(v) {
    const r = Rif && Rif.forma(v);
    if (!r) return false;
    if (!riferimenti.some((x) => x.titolo === r.titolo && x.testo === r.testo)) riferimenti.push(r);
    salvaBozza();
    disegnaRiferimenti();
    $('domanda').focus();
    return true;
  }

  async function impostaModelli(lista) {
    if (lista.length > L.MAX_MODELLI) { mostraErrore(fraseRifiuto({ errore: 'troppi_modelli', max: L.MAX_MODELLI })); return false; }
    if (!corrente) {
      bozza = { ...bozza, modelli: lista };
      disegnaTutto();
      return true;
    }
    const id = corrente.id;
    const r = await send({ type: MSG.CHAT_PURA_MODIFICA, id, op: 'modelli', modelli: lista });
    if (!r || !r.ok) { mostraErrore(fraseRifiuto(r)); return false; }
    if (!aggiornaSeAperta(id, r.conversazione)) return false;
    mostraErrore('');
    return true;
  }
  function togliModello(ref) { return impostaModelli(modelli().filter((m) => m.ref !== ref)); }
  function aggiungiModello(m) {
    if (modelli().some((x) => x.ref === m.ref)) return togliModello(m.ref);
    return impostaModelli([...modelli(), { ref: m.ref, nome: m.nome }]);
  }
  function spostaModello(ref, passo) {
    const ms = modelli().slice();
    const i = ms.findIndex((m) => m.ref === ref);
    const j = i + passo;
    if (i < 0 || j < 0 || j >= ms.length) return;
    [ms[i], ms[j]] = [ms[j], ms[i]];
    impostaModelli(ms);
  }

  // Una risposta: il testo che c'è (anche a metà), e sotto lo stato.
  function cellaHtml(turno, m) {
    const r = turno.risposte[m.ref];
    const c = el('div', 'cp-risposta');
    c.dataset.ref = m.ref;
    c.dataset.turno = turno.id;
    c.draggable = true;
    if (!r) {
      c.dataset.stato = 'assente';
      const b = el('button', 'cp-testo-tasto', `Chiedi a ${m.nome}`);
      b.type = 'button';
      b.addEventListener('click', () => riprova(turno.id, m.ref));
      c.append(b);
      return c;
    }
    c.dataset.stato = r.stato;
    const viva = vive.get(`${corrente.id}|${turno.id}|${m.ref}`);
    const testo = r.stato === 'attesa' && viva ? viva.testo : r.testo;
    const ragionamento = r.stato === 'attesa' && viva ? viva.ragionamento : r.ragionamento;
    if (ragionamento) {
      const d = el('details', 'cp-ragionamento');
      d.open = r.stato === 'attesa' && !testo;
      d.append(el('summary', '', 'Ragionamento'), el('div', '', ragionamento));
      c.append(d);
    }
    if (testo) {
      const t = el('div', 'filo-md');
      t.innerHTML = Md ? Md.render(testo) : '';
      if (!Md) t.textContent = testo;
      c.append(t);
    }
    if (r.stato === 'attesa' && !testo) c.append(el('span', 'cp-rotella'));
    const nota = (testo2, errore) => { const n = el('div', `cp-nota${errore ? ' cp-errore-nota' : ''}`, testo2); c.append(n); return n; };
    const riprovaTasto = (n) => {
      const b = el('button', 'cp-testo-tasto', 'Riprova');
      b.type = 'button';
      b.addEventListener('click', () => riprova(turno.id, m.ref));
      n.append(' ', b);
    };
    if (r.stato === 'errore') riprovaTasto(nota(r.errore || 'Qualcosa è andato storto.', true));
    else if (r.stato === 'fermata') riprovaTasto(nota('Fermata.'));
    else if (r.stato === 'interrotta') riprovaTasto(nota('Interrotta: Filo si è chiuso mentre rispondeva.'));
    else if (r.stato === 'ok' && r.tagliata) nota(r.errore || (Err ? Err.rispostaInterrotta('length') : ''));
    if (r.stato === 'ok' && (r.modello || r.servitoDa)) {
      c.append(el('div', 'cp-servita', [r.modello, r.servitoDa ? `servita da ${r.servitoDa}` : ''].filter(Boolean).join(' · ')));
    }
    const tutti = r.stato === 'attesa' ? [] : L.tentativiDi(r);
    if (tutti.length > 1) c.append(frecceTentativi(turno.id, m.ref, r, tutti));
    return c;
  }

  // Le risposte dello stesso modello alla stessa domanda: quella mostrata è quella che il modello rilegge dopo.
  function frecceTentativi(turno, ref, r, tutti) {
    const i = tutti.findIndex((x) => x.tentativo === r.tentativo && x.nato === r.nato);
    const box = el('div', 'cp-tentativi');
    const freccia = (passo, nome, titolo) => {
      const b = el('button', 'cp-icona');
      b.type = 'button';
      b.innerHTML = icona(nome, 14);
      b.title = titolo;
      b.setAttribute('aria-label', titolo);
      const altro = tutti[i + passo];
      b.disabled = !altro;
      if (altro) b.addEventListener('click', () => scegliTentativo(turno, ref, altro.tentativo));
      return b;
    };
    box.append(freccia(-1, 'back', 'Risposta di prima'), el('span', '', `${i + 1} di ${tutti.length}`), freccia(1, 'forward', 'Risposta dopo'));
    return box;
  }

  async function scegliTentativo(turno, ref, tentativo) {
    if (!corrente) return;
    const id = corrente.id;
    const r = await send({ type: MSG.CHAT_PURA_MODIFICA, id, op: 'tentativo', turno, modello: ref, tentativo });
    if (!r || !r.ok) { mostraErrore(fraseRifiuto(r)); return; }
    aggiornaSeAperta(id, r.conversazione);
  }

  function turnoHtml(t) {
    const a = el('article', `cp-turno${t.fuori ? ' cp-fuori' : ''}`);
    a.dataset.turno = t.id;
    const parti = Rif ? Rif.separa(t.domanda) : { testo: t.domanda, riferimenti: [] };
    const q = el('div', 'cp-domanda', parti.testo.trim());
    if (parti.riferimenti.length) q.append(...parti.riferimenti.map((x) => gettone(x)));
    q.draggable = true;
    if (t.fuori) q.append(el('span', 'cp-fuori-nota', 'Fuori dal contesto: i modelli non la vedono più.'));
    const ms = modelli();
    const rs = el('div', 'cp-risposte');
    rs.style.setProperty('--n', String(Math.max(1, ms.length)));
    rs.append(...ms.map((m) => cellaHtml(t, m)));
    a.append(q, rs);
    return a;
  }

  function disegnaTurni() {
    const box = $('turni');
    if (!corrente || !corrente.turni.length) {
      const mem = memoriaAccesa();
      box.replaceChildren(el('div', 'cp-vuoto', modelli().length > 1
        ? `Scrivi una domanda: ogni modello risponde nella sua colonna, senza vedere gli altri${mem ? '; vede la memoria di Filo.' : ' né la memoria di Filo.'}`
        : `Scrivi una domanda: il modello risponde senza vedere le altre conversazioni${mem ? '; vede la memoria di Filo.' : ' né la memoria di Filo.'}`));
      return;
    }
    const restaInFondo = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.replaceChildren(...corrente.turni.map(turnoHtml));
    if (restaInFondo) box.scrollTop = box.scrollHeight;
  }

  // Solo la cella che riceve pezzi si ridisegna, e al più una volta per fotogramma.
  const daRidisegnare = new Set();
  let fotogramma = 0;
  function ridisegnaCella(chiave) {
    daRidisegnare.add(chiave);
    if (fotogramma) return;
    fotogramma = requestAnimationFrame(() => {
      fotogramma = 0;
      const box = $('turni');
      const inFondo = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
      for (const k of daRidisegnare) {
        const [id, turno, ...resto] = k.split('|');
        const ref = resto.join('|');
        if (!corrente || corrente.id !== id) continue;
        const t = corrente.turni.find((x) => x.id === turno);
        const m = modelli().find((x) => x.ref === ref);
        const vecchia = box.querySelector(`.cp-risposta[data-turno="${CSS.escape(turno)}"][data-ref="${CSS.escape(ref)}"]`);
        if (t && m && vecchia) vecchia.replaceWith(cellaHtml(t, m));
      }
      daRidisegnare.clear();
      if (inFondo) box.scrollTop = box.scrollHeight;
    });
  }

  const inCorso = () => Boolean(corrente && corrente.turni.some((t) => Object.values(t.risposte).some((r) => r.stato === 'attesa')));
  function aggiornaTasti() {
    $('ferma').hidden = !inCorso();
    const chiusa = Boolean(corrente && corrente.eliminata);
    $('domanda').disabled = chiusa;
    $('invia').disabled = chiusa;
    const m = $('memoria');
    const accesa = memoriaAccesa();
    m.disabled = chiusa;
    m.setAttribute('aria-pressed', String(accesa));
    m.title = accesa ? 'Memoria di Filo: accesa' : 'Memoria di Filo: spenta';
    m.setAttribute('aria-label', 'Memoria di Filo');
  }

  // ── Domande, Riprova, Ferma ─────────────────────────────────────────────
  let inInvio = false;
  async function invia() {
    const campo = $('domanda');
    const scritta = campo.value.trim();
    // I riferimenti in coda alla domanda: il modello li rilegge interi anche nelle domande dopo.
    const domanda = Rif && riferimenti.length ? Rif.inCoda(scritta, riferimenti) : scritta;
    if (!domanda.trim() || inInvio) return;
    if (!modelli().length) { mostraErrore(fraseRifiuto({ errore: 'nessun_modello' })); return; }
    inInvio = true;
    const v = vista;
    try {
      let id = corrente && corrente.id;
      if (!id) {
        const n = await send({ type: MSG.CHAT_PURA_NUOVA, modelli: bozza.modelli, memoria: bozza.memoria === true });
        if (!n || !n.ok) { if (v === vista) mostraErrore(fraseRifiuto(n)); return; }
        id = n.conversazione.id;
        try { localStorage.removeItem('chatPura:bozza:nuova'); localStorage.removeItem('chatPura:rif:nuova'); } catch (_) {}
        if (v === vista) {
          corrente = n.conversazione;
          history.replaceState(null, '', `#${encodeURIComponent(id)}`);
        }
      }
      const r = await send({ type: MSG.CHAT_PURA_CHIEDI, id, domanda });
      // Intanto l'utente è passato a un'altra conversazione: la domanda resta dov'era, la vista resta dov'è lui.
      const qui = v === vista && corrente && corrente.id === id;
      if (!r || !r.ok) { if (qui) mostraErrore(fraseRifiuto(r)); return; }
      if (qui) {
        campo.value = '';
        riferimenti = [];
        salvaBozza();
        adatta();
        mostraErrore('');
        corrente = r.conversazione;
        disegnaTutto(true);
      } else {
        try { localStorage.removeItem(`chatPura:bozza:${id}`); localStorage.removeItem(`chatPura:rif:${id}`); } catch (_) {}
      }
      caricaElenco();
    } finally {
      inInvio = false;
    }
  }

  // Riprova e Rifai: il tentativo nuovo non cancella quello di prima, e un Rifai si annulla in fretta.
  async function riprova(turno, ref) {
    if (!corrente) return;
    const id = corrente.id;
    const t = corrente.turni.find((x) => x.id === turno);
    const prima = t && t.risposte[ref];
    const rifai = Boolean(prima && prima.testo && prima.testo.trim());
    vive.delete(`${id}|${turno}|${ref}`);
    const r = await send({ type: MSG.CHAT_PURA_RIPROVA, id, turno, modello: ref });
    if (!r || !r.ok) { if (corrente && corrente.id === id) mostraErrore(fraseRifiuto(r)); return; }
    aggiornaSeAperta(id, r.conversazione);
    if (rifai && r.tentativo) {
      esito('Rifaccio la risposta: quella di prima resta, con le frecce', async () => {
        const a = await send({ type: MSG.CHAT_PURA_ANNULLA_RIFAI, id, turno, modello: ref, tentativo: r.tentativo });
        if (!a || !a.ok) { esito(fraseRifiuto(a)); return; }
        aggiornaSeAperta(id, a.conversazione);
      });
    }
  }

  // Senza turno ferma tutta la conversazione; con turno e modello, solo quella risposta.
  function ferma(turno, ref) {
    if (!corrente) return;
    send({ type: MSG.CHAT_PURA_FERMA, id: corrente.id, ...(turno ? { turno } : {}), ...(turno && ref ? { modello: ref } : {}) });
  }

  async function contesto(turno, dentro) {
    if (!corrente) return;
    const id = corrente.id;
    const r = await send({ type: MSG.CHAT_PURA_MODIFICA, id, op: 'contesto', turno, dentro });
    if (!r || !r.ok) { mostraErrore(fraseRifiuto(r)); return; }
    aggiornaSeAperta(id, r.conversazione);
  }

  // ── La scelta dei modelli ───────────────────────────────────────────────
  async function caricaScegliibili() {
    const r = await send({ type: MSG.CHAT_PURA_MODELLI });
    if (r && r.ok) scegliibili = r;
    return scegliibili;
  }

  // Il giudizio del main su un indirizzo scritto a mano, uno per indirizzo finché le impostazioni non cambiano.
  const giudizi = new Map();
  function giudica(ref) {
    giudizi.set(ref, { attesa: true });
    send({ type: MSG.CHAT_PURA_GIUDICA, modello: ref }).then((r) => {
      giudizi.set(ref, r && typeof r.ok === 'boolean' ? r : { ok: false, motivo: 'Non sono riuscito a controllare questo modello: riprova.' });
      if (!$('scelta').hidden && $('cerca').value.trim() === ref) disegnaScelte();
    });
  }

  function opzioneHtml(m, coda) {
    const b = el('button', 'cp-opzione');
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.setAttribute('aria-checked', modelli().some((x) => x.ref === m.ref) ? 'true' : 'false');
    const n = el('span', 'cp-opzione-nome', m.nome);
    n.title = m.ref;
    b.append(n);
    if (coda) b.append(el('span', 'cp-opzione-coda', coda));
    b.addEventListener('click', async () => {
      await aggiungiModello(m);
      disegnaScelte();
    });
    return b;
  }

  function disegnaScelte() {
    const box = $('scelte');
    const q = $('cerca').value.trim().toLowerCase();
    const va = (m) => !q || `${m.nome} ${m.ref}`.toLowerCase().includes(q);
    const s = scegliibili || { registro: [], catalogo: [] };
    const reg = s.registro.filter(va);
    // Il catalogo intero sono centinaia di modelli: senza ricerca si vedono i più recenti.
    const cat = s.catalogo.filter(va).slice(0, q ? 60 : 15);
    const parti = [];
    if (reg.length) parti.push(el('h3', '', 'I modelli di Filo'), ...reg.map((m) => opzioneHtml(m)));
    if (cat.length) {
      parti.push(el('h3', '', q ? 'Dal catalogo' : 'Usciti di recente'));
      parti.push(...cat.map((m) => {
        const p = m.prezzo || {};
        const o = opzioneHtml(m, `${euro(p.ingresso)} · ${euro(p.uscita)}`);
        o.title = `${m.ref}: ${euro(p.ingresso)} per milione di parole lette, ${euro(p.uscita)} per milione scritte`;
        return o;
      }));
    }
    // Un indirizzo del catalogo scritto per intero vale anche se il catalogo non si è potuto leggere, ma passa dalle
    // stesse regole: se non partirebbe, al posto della voce c'è il perché.
    const scritto = $('cerca').value.trim();
    if (L.eDelCatalogo(scritto) && ![...s.registro, ...s.catalogo].some((m) => m.ref === scritto)) {
      parti.push(el('h3', '', 'Indirizzo scritto'));
      const g = giudizi.get(scritto);
      if (!g) giudica(scritto);
      if (!g || g.attesa) parti.push(el('div', 'cp-scelte-vuoto', 'Controllo se si può usare…'));
      else if (g.ok) parti.push(opzioneHtml(g.voce));
      else parti.push(el('div', 'cp-scelte-vuoto cp-scelte-motivo', g.motivo || 'Questo modello qui non si può usare.'));
    }
    if (!parti.length) parti.push(el('div', 'cp-scelte-vuoto', scegliibili ? 'Nessun modello con questo nome.' : 'Sto leggendo i modelli…'));
    box.replaceChildren(...parti);
  }

  function apriScelta() {
    const s = $('scelta');
    s.hidden = false;
    $('aggiungi').setAttribute('aria-expanded', 'true');
    $('cerca').value = '';
    disegnaScelte();
    $('cerca').focus();
    caricaScegliibili().then(() => { if (!s.hidden) disegnaScelte(); }).catch(() => {});
  }
  function chiudiScelta() {
    $('scelta').hidden = true;
    $('aggiungi').setAttribute('aria-expanded', 'false');
  }

  // ── Tasto destro e trascinamento ────────────────────────────────────────
  function vociMenu(target) {
    const n = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!n || !n.closest) return [];
    if (n.closest('#memoria') && !$('memoria').disabled) {
      return [{ type: 'item', icon: icona('memory', 16), label: memoriaAccesa() ? 'Spegni la memoria di Filo' : 'Accendi la memoria di Filo', onClick: () => cambiaMemoria() }];
    }
    const voce = n.closest('.cp-voce[data-id]');
    if (voce) {
      const id = voce.dataset.id;
      const r = elenco.find((x) => x.id === id);
      if (!r) return [];
      if (r.eliminata) {
        return [
          { type: 'item', icon: icona('putBack', 16), label: 'Rimetti fra le conversazioni', onClick: () => { ripristina(id); } },
          { type: 'item', icon: icona('trash', 16), label: 'Elimina per sempre', onClick: () => { eliminaPerSempre(id); } },
        ];
      }
      return [
        { type: 'item', icon: icona('rename', 16), label: 'Rinomina', onClick: () => rinomina(id) },
        voceMemoria(id, r.memoria),
        { type: 'item', icon: icona('trash', 16), label: 'Elimina', onClick: () => { elimina(id); } },
      ];
    }
    const modello = n.closest('.cp-modello[data-ref]');
    if (modello) {
      const ref = modello.dataset.ref;
      const i = modelli().findIndex((m) => m.ref === ref);
      const voci = [{ type: 'item', icon: icona('close', 16), label: 'Togli dalla conversazione', onClick: () => { togliModello(ref); } }];
      if (i > 0) voci.push({ type: 'item', icon: icona('back', 16), label: 'Sposta a sinistra', onClick: () => spostaModello(ref, -1) });
      if (i >= 0 && i < modelli().length - 1) voci.push({ type: 'item', icon: icona('forward', 16), label: 'Sposta a destra', onClick: () => spostaModello(ref, 1) });
      voci.push({ type: 'item', icon: icona('copy', 16), label: 'Copia il nome del modello', onClick: () => { navigator.clipboard.writeText(ref).catch(() => {}); } });
      return voci;
    }
    if (!corrente) return [];
    const cella = n.closest('.cp-risposta[data-ref]');
    if (cella) {
      const t = corrente.turni.find((x) => x.id === cella.dataset.turno);
      const r = t && t.risposte[cella.dataset.ref];
      const voci = [];
      if (r && r.testo) voci.push({ type: 'item', icon: icona('copy', 16), label: 'Copia la risposta', onClick: () => { copiaTesto(Md.testo(r.testo), { scritto: r.testo }); } });
      // Sotto un errore (o una risposta fermata) la voce è il «Riprova» della cella, e viene per prima (#2750).
      const fallita = r && ['errore', 'fermata', 'interrotta'].includes(r.stato);
      if (r && r.stato === 'attesa') voci.push({ type: 'item', icon: icona('stop', 16), label: 'Ferma', onClick: () => ferma(t.id, cella.dataset.ref) });
      else if (t) voci[fallita ? 'unshift' : 'push']({ type: 'item', icon: icona('retry', 16), label: fallita ? 'Riprova' : r ? 'Rifai la risposta' : 'Chiedi a questo modello', onClick: () => { riprova(t.id, cella.dataset.ref); } });
      return voci;
    }
    const q = n.closest('.cp-turno[data-turno]');
    if (q) {
      const t = corrente.turni.find((x) => x.id === q.dataset.turno);
      if (!t) return [];
      return [
        t.fuori
          ? { type: 'item', icon: icona('putBack', 16), label: 'Rimetti nel contesto', onClick: () => { contesto(t.id, true); } }
          : { type: 'item', icon: icona('eyeOff', 16), label: 'Togli dal contesto', onClick: () => { contesto(t.id, false); } },
        { type: 'item', icon: icona('copy', 16), label: 'Copia la domanda', onClick: () => { copiaTesto(t.domanda); } },
        { type: 'item', icon: icona('pencil', 16), label: 'Correggi e richiedi', onClick: () => correggi(t) },
      ];
    }
    // Sul resto della conversazione aperta, quello che vale per lei intera.
    if (n.closest('#turni') && !corrente.eliminata) return [voceMemoria(corrente.id, corrente.memoria)];
    return [];
  }
  const memoriaAccesa = () => (corrente ? corrente.memoria === true : bozza.memoria === true);
  // Il posto fisso della memoria, accanto al campo: vale anche per la conversazione nuova, prima della prima domanda.
  function cambiaMemoria() {
    if (corrente) { if (!corrente.eliminata) memoria(corrente.id, !corrente.memoria); return; }
    bozza = { ...bozza, memoria: !bozza.memoria };
    disegnaTutto();
    esito(bozza.memoria ? 'Vede la memoria di Filo' : 'Non vede più la memoria di Filo', () => cambiaMemoria());
  }
  // Spenta di partenza: la memoria di Filo arriva ai modelli solo se l'utente la dà a questa conversazione.
  function voceMemoria(id, accesa) {
    return accesa
      ? { type: 'item', icon: icona('memory', 16), label: 'Spegni la memoria di Filo', onClick: () => { memoria(id, false); } }
      : { type: 'item', icon: icona('memory', 16), label: 'Accendi la memoria di Filo', onClick: () => { memoria(id, true); } };
  }
  function correggi(t) {
    const parti = Rif ? Rif.separa(t.domanda) : { testo: t.domanda, riferimenti: [] };
    $('domanda').value = parti.testo.trim();
    riferimenti = parti.riferimenti.map((x) => Rif.forma(x)).filter(Boolean);
    adatta();
    salvaBozza();
    disegnaRiferimenti();
    $('domanda').focus();
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  if (!window.SN_VOCI_PAGINA.includes(vociMenu)) window.SN_VOCI_PAGINA.push(vociMenu);

  // Un modello lasciato su un altro prende il suo posto: le colonne si riordinano come le icone. Quale si trascina lo
  // sa la pagina, non i dati del trascinamento, che un sito potrebbe scrivere.
  let trascinato = '';
  document.addEventListener('dragend', () => { trascinato = ''; });
  document.addEventListener('dragover', (e) => {
    const su = e.target && e.target.closest && e.target.closest('.cp-modello[data-ref]');
    if (su && trascinato && e.dataTransfer) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
  });
  document.addEventListener('drop', (e) => {
    const su = e.target && e.target.closest && e.target.closest('.cp-modello[data-ref]');
    const ref = su ? trascinato : '';
    trascinato = '';
    if (!ref || ref === su.dataset.ref) return;
    e.preventDefault();
    const ms = modelli().slice();
    const da = ms.findIndex((m) => m.ref === ref);
    const a = ms.findIndex((m) => m.ref === su.dataset.ref);
    if (da < 0 || a < 0) return;
    const [m] = ms.splice(da, 1);
    ms.splice(a, 0, m);
    impostaModelli(ms);
  });

  // Una domanda o una risposta si trascina in una chat come il suo testo. Una conversazione come riferimento, come le
  // carte della home: in una chat di Filo il modello riceve le sue domande e risposte, altrove arriva il titolo.
  document.addEventListener('dragstart', (e) => {
    const voceConv = e.target && e.target.closest && e.target.closest('.cp-voce[data-id]');
    if (voceConv && e.dataTransfer) {
      const r = elenco.find((x) => x.id === voceConv.dataset.id) || {};
      const posto = riferimentiPronti.get(voceConv.dataset.id);
      const pronto = posto && posto.riferimento;
      if (pronto && Trascino) Trascino.parte(e.dataTransfer, 'riferimento', pronto);
      e.dataTransfer.setData('text/plain', titolo(r));
      e.dataTransfer.effectAllowed = 'copy';
      return;
    }
    const n = e.target && e.target.closest ? e.target : null;
    const modello = n && n.closest('.cp-modello[data-ref]');
    if (modello && e.dataTransfer) {
      const m = modelli().find((x) => x.ref === modello.dataset.ref);
      trascinato = modello.dataset.ref;
      e.dataTransfer.setData('text/plain', m ? m.nome : modello.dataset.ref);
      e.dataTransfer.effectAllowed = 'copyMove';
      return;
    }
    if (!n || !e.dataTransfer || !corrente) return;
    let testo = '';
    const cella = n.closest('.cp-risposta[data-ref]');
    const q = n.closest('.cp-domanda');
    if (cella) {
      const t = corrente.turni.find((x) => x.id === cella.dataset.turno);
      testo = (t && t.risposte[cella.dataset.ref] && t.risposte[cella.dataset.ref].testo) || '';
    } else if (q) {
      const t = corrente.turni.find((x) => x.id === q.closest('.cp-turno').dataset.turno);
      testo = (t && t.domanda) || '';
    }
    if (!testo) return;
    e.dataTransfer.setData('text/plain', testo);
    e.dataTransfer.effectAllowed = 'copy';
  });

  // ── Campo ───────────────────────────────────────────────────────────────
  // Un riferimento lasciato sul campo (una conversazione, una carta della home) diventa un gettone; uno che il main
  // non conosce l'ha scritto altri, ed entra il suo testo, a vista.
  function lasciatoNelCampo(e) {
    const dt = e.dataTransfer;
    if (!Trascino || !dt || !Trascino.porta(dt, 'riferimento')) return;
    e.preventDefault();
    const { aVista, dati } = Trascino.arriva(dt, 'riferimento');
    dati.then((v) => {
      if (aggiungiRiferimento(v)) return;
      const c = $('domanda');
      c.setRangeText(aVista, c.selectionStart, c.selectionEnd, 'end');
      adatta();
      salvaBozza();
    });
  }

  function adatta() {
    const c = $('domanda');
    c.style.height = 'auto';
    c.style.height = `${Math.min(c.scrollHeight - 18, window.innerHeight * 0.4)}px`;
  }

  // ── Aggiornamenti dal main ──────────────────────────────────────────────
  // Più conversazioni cambiate insieme fanno una rilettura sola, che le conta tutte.
  let rilettura = null;
  const cambiate = new Set();
  function rileggiPresto(id) {
    riferimentoCambiato(id);
    cambiate.add(id || '*');
    clearTimeout(rilettura);
    rilettura = setTimeout(async () => {
      const ids = new Set(cambiate);
      cambiate.clear();
      await caricaElenco();
      if (!corrente || (!ids.has('*') && !ids.has(corrente.id))) return;
      const v = vista;
      const aperta = corrente.id;
      const r = await send({ type: MSG.CHAT_PURA_LEGGI, id: aperta });
      // Intanto l'utente può aver aperto un'altra conversazione: questa rilettura non lo riporta indietro.
      if (!r || !r.ok || v !== vista || !corrente || corrente.id !== aperta) return;
      corrente = r.conversazione;
      // Una risposta finita non ha più bisogno dei pezzi tenuti qui.
      for (const k of [...vive.keys()]) {
        const [cid, turno, ...resto] = k.split('|');
        const t = cid === corrente.id ? corrente.turni.find((x) => x.id === turno) : null;
        const rr = t && t.risposte[resto.join('|')];
        if (!rr || rr.stato !== 'attesa') vive.delete(k);
      }
      disegnaTutto();
    }, 60);
  }

  function aggancia() {
    if (window.filo && window.filo.onAnswer) {
      window.filo.onAnswer((d) => {
        if (!d || typeof d.reqId !== 'string' || !corrente || !d.reqId.startsWith(`${corrente.id}|`)) return;
        const v = vive.get(d.reqId) || { testo: '', ragionamento: '' };
        if (d.reset) v.testo = '';
        else if (d.delta) v.testo += d.delta;
        vive.set(d.reqId, v);
        ridisegnaCella(d.reqId);
      });
    }
    if (window.filo && window.filo.onReasoning) {
      window.filo.onReasoning((d) => {
        if (!d || typeof d.reqId !== 'string' || !corrente || !d.reqId.startsWith(`${corrente.id}|`) || !d.text) return;
        const v = vive.get(d.reqId) || { testo: '', ragionamento: '' };
        v.ragionamento += d.text;
        vive.set(d.reqId, v);
        ridisegnaCella(d.reqId);
      });
    }
    try {
      chrome.runtime.onMessage.addListener((m) => {
        if (m && m.type === MSG.CHAT_PURA_CAMBIATA) rileggiPresto(m.id);
        else if (m && m.type === MSG.SETTINGS_UPDATED) { scegliibili = null; giudizi.clear(); }
      });
    } catch (_) {}
  }

  // ── Avvio ───────────────────────────────────────────────────────────────
  async function avvia() {
    try {
      const settings = await window.SN_STORAGE.getSettings();
      window.SN_PAGE_THEME = settings.theme;
      window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);
    } catch (_) {}
    if (Md && Md.bindLinks) Md.bindLinks($('turni'), (url) => send({ type: MSG.OPEN_URL, url }));
    const nuova = $('nuova');
    nuova.innerHTML = icona('plus', 16);
    nuova.append(el('span', 'cp-voce-titolo', 'Nuova conversazione'));
    nuova.addEventListener('click', nuovaConversazione);
    $('aggiungi').innerHTML = icona('plus', 16);
    $('aggiungi').addEventListener('click', () => ($('scelta').hidden ? apriScelta() : chiudiScelta()));
    $('cerca').addEventListener('input', disegnaScelte);
    $('cerca').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); chiudiScelta(); $('aggiungi').focus(); }
      if (e.key === 'Enter') { e.preventDefault(); const p = $('scelte').querySelector('.cp-opzione'); if (p) p.click(); }
    });
    document.addEventListener('mousedown', (e) => {
      if ($('scelta').hidden) return;
      if (!$('scelta').contains(e.target) && !$('aggiungi').contains(e.target)) chiudiScelta();
    });
    // Esc chiude la scelta anche col fuoco su un modello appena scelto, non solo nel campo di ricerca.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || $('scelta').hidden || e.target === $('cerca')) return;
      e.preventDefault();
      chiudiScelta();
      $('aggiungi').focus();
    });
    const campo = $('domanda');
    campo.addEventListener('input', () => { adatta(); salvaBozza(); });
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); invia(); }
      else if (e.key === 'Escape' && inCorso()) { e.preventDefault(); ferma(); }
    });
    const scrivi = document.querySelector('.cp-scrivi');
    scrivi.addEventListener('dragover', (e) => { if (Trascino && e.dataTransfer && Trascino.porta(e.dataTransfer, 'riferimento')) e.preventDefault(); });
    scrivi.addEventListener('drop', lasciatoNelCampo);
    $('invia').addEventListener('click', invia);
    $('ferma').addEventListener('click', () => ferma());
    $('memoria').innerHTML = icona('memory', 18);
    $('memoria').addEventListener('click', cambiaMemoria);
    window.addEventListener('resize', allinea);
    aggancia();
    await Promise.all([caricaElenco(), caricaScegliibili().catch(() => null)]);
    const h = decodeURIComponent(location.hash.replace(/^#/, ''));
    const primo = elenco.find((r) => !r.eliminata);
    if (h && h !== 'nuova' && elenco.some((r) => r.id === h)) await apri(h);
    else if (!h && primo) await apri(primo.id);
    else nuovaConversazione();
    window.addEventListener('hashchange', () => {
      const id = decodeURIComponent(location.hash.replace(/^#/, ''));
      if (id === 'nuova') nuovaConversazione();
      else if (id && (!corrente || corrente.id !== id)) apri(id);
    });
    document.body.dataset.pronto = '1';
  }

  avvia().catch((e) => console.warn('[Filo] chat pura', e));
})();
