// «Le tue segnalazioni» in bacheca (#986): la copia locale di ciò che questo computer ha mandato, con data e stato.
// Legge, toglie e ritira solo dal main (SEGNALAZIONI_MIE_*): niente rete da qui. Le regole dell'elenco: src/main/services/segnalazioniMie.js.

(function () {
  'use strict';

  let sezione, conto, lista, vuoto, altre, titoloMigliorie, titoloSezione;

  // Chiusa, la sezione mostra le più recenti: in cima alla bacheca non deve spingere giù i miglioramenti.
  const RECENTI = 3;
  const CONFERMA_MS = 3000;
  const RIMANDARLA = 'Per rimandarla: tasto destro sulla riga → «Rimanda»';
  const STATI = {
    in_partenza: { testo: 'in partenza', hover: 'Parte da sola appena Filo raggiunge il server: riprova per un mese' },
    inviata: { testo: 'in coda', hover: 'È arrivata. Quando sarà risolta, Filo te lo dice all’avvio' },
    non_partita: { testo: 'non partita', hover: `Non è arrivata. ${RIMANDARLA}` },
    risolta: { testo: 'risolta', hover: 'È stata sistemata' },
    chiusa: { testo: 'chiusa', hover: 'Chiusa senza modifiche' },
    ritirata: { testo: 'ritirata', hover: `L’hai ritirata. ${RIMANDARLA}` },
  };

  // `#segnalazione=1956` porta a quella riga, aperta (ci arriva la pagina Novità); `#segnalazioni` all'elenco intero.
  const chiestoElenco = () => /^#segnalazion(i|e=\d+)$/.test(location.hash);
  const numeroChiesto = () => { const m = /^#segnalazione=(\d+)$/.exec(location.hash); return m ? m[1] : null; };
  let tutte = chiestoElenco();
  // Con la Bacheca in pausa (#1592) la pagina è solo questa: tutte le righe, sempre, col titolo della pagina.
  const soloLoro = () => document.body.dataset.bachecaPausa === '1';
  let voci = [];
  let precedenti = false;
  const righe = new Map();
  let giro = 0;

  function send(msg) {
    if (window.filo?.message) return window.filo.message(msg);
    if (window.chrome?.runtime?.sendMessage) return window.chrome.runtime.sendMessage(msg);
    return Promise.reject(new Error('canale main non disponibile'));
  }

  function quando(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function titoloDi(v) {
    const primaRiga = String(v.testo || '').trim().split('\n')[0].trim();
    const base = v.titolo || primaRiga || (v.allegati || []).join(', ') || 'Segnalazione';
    return v.num ? `#${v.num} ${base}` : base;
  }

  function nuovaRiga(id) {
    const el = document.createElement('article');
    el.className = 'bd-mia';
    el.dataset.id = id;

    const testa = document.createElement('button');
    testa.type = 'button';
    testa.className = 'bd-mia-testa';
    testa.setAttribute('aria-expanded', 'false');
    const titolo = document.createElement('span');
    titolo.className = 'bd-mia-titolo';
    const sub = document.createElement('span');
    sub.className = 'bd-mia-sub';
    testa.append(titolo, sub);

    const stato = document.createElement('span');
    stato.className = 'bd-mia-stato';

    const togli = document.createElement('button');
    togli.type = 'button';
    togli.className = 'bd-mia-togli';
    const icona = (window.SN_ICONS?.trash?.(15)) || '×';

    const corpo = document.createElement('div');
    corpo.className = 'bd-mia-corpo';
    corpo.hidden = true;
    const testo = document.createElement('p');
    testo.className = 'bd-mia-testo';
    const allegati = document.createElement('p');
    allegati.className = 'bd-mia-allegati';
    const risposta = document.createElement('p');
    risposta.className = 'bd-mia-risposta';
    const ritira = document.createElement('button');
    ritira.type = 'button';
    ritira.className = 'bd-mia-ritira';
    ritira.title = 'Chi lavora su Filo smette di occuparsene';
    const esito = document.createElement('p');
    esito.className = 'bd-mia-esito';
    esito.setAttribute('role', 'status');
    esito.hidden = true;
    corpo.append(testo, allegati, risposta, ritira, esito);

    el.append(testa, stato, togli, corpo);

    const Conferma = window.SN_CONFERMA_SUL_POSTO;
    let attesaRitiro = null;
    const riposoRitiro = () => {
      clearTimeout(attesaRitiro); attesaRitiro = null;
      ritira.disabled = false;
      Conferma.disarma(ritira, 'Ritira');
    };
    const armaRitiro = () => {
      if (attesaRitiro || ritira.disabled) return;
      Conferma.arma(ritira, 'Confermi?');
      attesaRitiro = setTimeout(riposoRitiro, CONFERMA_MS);
    };
    riposoRitiro();
    ritira.addEventListener('click', async (e) => {
      // La coda di un doppio clic non conferma.
      if (e.detail > 1) return;
      if (!attesaRitiro) { esito.hidden = true; armaRitiro(); return; }
      clearTimeout(attesaRitiro); attesaRitiro = null;
      ritira.disabled = true;
      ritira.textContent = 'Ritiro…';
      let r = null;
      try { r = await send({ type: 'segnalazioni_mie_ritira', id }); } catch (_) { r = null; }
      riposoRitiro();
      if (r && r.ok) { carica(); return; }
      esito.textContent = (r && r.error) || 'Non sono riuscito a ritirarla: riprova fra poco.';
      esito.hidden = false;
    });

    function mostraCorpo(aperta) {
      corpo.hidden = !aperta;
      testa.setAttribute('aria-expanded', String(aperta));
      el.classList.toggle('bd-mia-aperta', aperta);
    }
    testa.addEventListener('click', () => mostraCorpo(corpo.hidden));

    // Togliere non si annulla: il pulsante chiede conferma sul posto e torna com'era da solo.
    let timer = null;
    function riposo() {
      clearTimeout(timer); timer = null;
      togli.classList.remove('bd-mia-togli-conferma');
      togli.innerHTML = icona;
      togli.title = 'Togli dall’elenco';
      togli.setAttribute('aria-label', 'Togli dall’elenco');
    }
    riposo();
    togli.addEventListener('click', async () => {
      if (!timer) {
        togli.classList.add('bd-mia-togli-conferma');
        togli.textContent = 'Togli?';
        togli.title = 'Clicca di nuovo per toglierla';
        togli.setAttribute('aria-label', 'Conferma: togli dall’elenco');
        timer = setTimeout(riposo, CONFERMA_MS);
        return;
      }
      clearTimeout(timer); timer = null;
      togli.disabled = true;
      if (await togliVoce(id)) return;
      togli.disabled = false;
      riposo();
    });

    el.addEventListener('contextmenu', (e) => {
      const v = voci.find((x) => x.id === id);
      if (!v) return;
      e.preventDefault();
      apriMenu(e.clientX, e.clientY, vociMenu(v), el);
    });

    return { el, testa, titolo, sub, stato, testo, allegati, risposta, ritira, esito, apri: () => mostraCorpo(true),
      chiediRitiro: () => { mostraCorpo(true); armaRitiro(); ritira.focus(); } };
  }

  // Il tasto destro su una riga: quello che si fa con QUELLA segnalazione (filo_design, tasto destro).
  function vociMenu(v) {
    const testo = String(v.testo || '').trim();
    const out = [{
      label: testo ? 'Copia il testo' : 'Copia il titolo',
      run: async () => {
        try { await navigator.clipboard.writeText(testo || titoloDi(v)); } catch (_) { return; }
        try { window.SN_POPUP?.showToast?.('Copiato'); } catch (_) {}
      },
    }];
    // Il testo l'ha conservato Filo: rimandarla non vuol dire riscriverla (gli allegati vanno rimessi).
    if ((v.stato === 'non_partita' || v.stato === 'ritirata') && testo) {
      out.push({ label: 'Rimanda', run: () => { try { window.SN_FEEDBACK_UI?.open?.({ testo }); } catch (_) {} } });
    }
    // La conferma è sul pulsante della riga: dal menu partirebbe con un clic solo.
    // Se si può ritirare lo dice il main (`siRitira`, ritiroSegnalazione.js), con la regola di chi poi la ritira.
    if (v.siRitira) out.push({ label: 'Ritira', run: () => righe.get(v.id)?.chiediRitiro() });
    out.push({ label: 'Togli dall’elenco', run: () => togliChiedendo(v) });
    return out;
  }

  // Dal tasto destro come dal cestino della riga: tolta non torna, quindi si chiede prima (#2556).
  async function togliChiedendo(v) {
    const ok = await window.SN_CONFIRM_UI.confirm({
      title: 'Togliere la segnalazione dall’elenco?',
      parti: ['La segnalazione', { citazione: titoloDi(v) }, v.stato === 'non_partita'
        ? 'non è mai partita: con lei si perde anche il testo che hai scritto.'
        : 'sparisce da questo computer.'],
      okLabel: 'Togli',
    });
    if (ok === true) await togliVoce(v.id);
  }

  async function togliVoce(id) {
    try {
      const r = await send({ type: 'segnalazioni_mie_togli', id });
      if (r && r.ok && Array.isArray(r.voci)) { voci = r.voci; disegna(); return true; }
    } catch (_) {}
    return false;
  }

  let menuAperto = null;
  // Uno scorrimento finito prima dell'apertura non chiude il menu: la regola è quella del tasto destro (#2452, #2586).
  let scorsoDopo = () => true;
  function scorre(ev) { if (scorsoDopo(ev)) chiudiMenu(); }
  function chiudiMenu() {
    if (!menuAperto) return;
    menuAperto.remove();
    menuAperto = null;
    document.removeEventListener('mousedown', fuori, true);
    document.removeEventListener('keydown', tasto, true);
    window.removeEventListener('scroll', scorre, true);
    window.removeEventListener('resize', chiudiMenu);
  }
  function fuori(ev) { if (menuAperto && !menuAperto.contains(ev.target)) chiudiMenu(); }
  function tasto(ev) {
    if (!menuAperto) return;
    if (ev.key === 'Escape') { ev.preventDefault(); chiudiMenu(); return; }
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    ev.preventDefault();
    const opz = [...menuAperto.querySelectorAll('.sn-select-option')];
    const i = opz.indexOf(document.activeElement);
    const n = ev.key === 'ArrowDown' ? (i + 1) % opz.length : (i <= 0 ? opz.length - 1 : i - 1);
    opz[n]?.focus();
  }
  function apriMenu(x, y, items, elemento) {
    chiudiMenu();
    // A icone come il tasto destro di Filo (#2555); il riquadro qui sotto dove il menu di Filo non c'è.
    const I = window.SN_MENU_ICONS;
    if (I && I.apriVoci && I.apriVoci({ x, y, elemento, voci: items.map((it) => ({ label: it.label, onClick: () => it.run() })) })) return;
    const menu = document.createElement('div');
    scorsoDopo = window.SN_MENU?.fotoDelloScorrimento?.(x, y, menu) || (() => true);
    menu.className = 'sn-select-pop bd-mia-menu';
    menu.setAttribute('role', 'menu');
    for (const it of items) {
      const opt = document.createElement('div');
      opt.className = 'sn-select-option';
      opt.setAttribute('role', 'menuitem');
      opt.tabIndex = -1;
      opt.textContent = it.label;
      const fai = () => { chiudiMenu(); it.run(); };
      opt.addEventListener('click', fai);
      opt.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        fai();
      });
      menu.appendChild(opt);
    }
    document.body.appendChild(menu);
    const w = menu.offsetWidth; const h = menu.offsetHeight;
    menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - w - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - h - 4))}px`;
    menuAperto = menu;
    menu.tabIndex = -1;
    try { menu.focus(); } catch (_) {}
    document.addEventListener('keydown', tasto, true);
    setTimeout(() => {
      if (menuAperto !== menu) return;
      document.addEventListener('mousedown', fuori, true);
      window.addEventListener('scroll', scorre, true);
      window.addEventListener('resize', chiudiMenu);
    }, 0);
  }

  function aggiornaRiga(r, v) {
    const t = titoloDi(v);
    r.titolo.textContent = t;
    r.titolo.title = t;
    const n = (v.allegati || []).length;
    r.sub.textContent = [quando(v.creataIl), n ? (n === 1 ? '1 allegato' : `${n} allegati`) : ''].filter(Boolean).join(' · ');
    const s = STATI[v.stato] || STATI.in_partenza;
    r.stato.textContent = s.testo;
    const motivo = v.stato === 'non_partita' ? String(v.motivo || '') : '';
    r.stato.title = motivo ? `${motivo} ${RIMANDARLA}` : s.hover;
    r.stato.dataset.stato = STATI[v.stato] ? v.stato : 'in_partenza';
    r.testo.textContent = String(v.testo || '').trim();
    r.testo.hidden = !r.testo.textContent;
    r.allegati.textContent = n ? `Allegati: ${v.allegati.join(', ')}` : '';
    r.allegati.hidden = !n;
    // Chiusa senza una frase: il motivo sta qui, perché la home non la annuncia (#3487).
    r.risposta.textContent = v.risposta ? `Risposta: ${v.risposta}` : (v.stato === 'chiusa' ? `${STATI.chiusa.hover}.` : motivo);
    r.risposta.hidden = !r.risposta.textContent;
    r.ritira.hidden = !v.siRitira;
    if (r.ritira.hidden) r.esito.hidden = true;
  }

  function ordinate() {
    return voci.slice().sort((a, b) => {
      const ta = Date.parse(a.creataIl || '') || 0;
      const tb = Date.parse(b.creataIl || '') || 0;
      return tb - ta;
    });
  }

  function disegna() {
    const tutteLe = ordinate();
    const visibili = tutte || soloLoro() ? tutteLe : tutteLe.slice(0, RECENTI);
    const vivi = new Set(tutteLe.map((v) => v.id));
    for (const [id, r] of righe) if (!vivi.has(id)) { r.el.remove(); righe.delete(id); }
    const mostrati = new Set(visibili.map((v) => v.id));
    for (const [id, r] of righe) if (!mostrati.has(id)) r.el.remove();
    // Le righe che restano non si ricreano: una riga aperta resta aperta e un «Togli?» in attesa non si perde.
    let prima = null;
    for (const v of visibili) {
      let r = righe.get(v.id);
      if (!r) { r = nuovaRiga(v.id); righe.set(v.id, r); }
      aggiornaRiga(r, v);
      const dopo = prima ? prima.nextSibling : lista.firstChild;
      if (r.el !== dopo) lista.insertBefore(r.el, dopo);
      prima = r.el;
    }

    const n = tutteLe.length;
    conto.textContent = n ? String(n) : '';
    // Chi ha segnalazioni di prima la trova anche aprendo la Bacheca dal menu, con la frase che spiega il vuoto.
    const mostra = n > 0 || precedenti || chiestoElenco() || soloLoro();
    sezione.hidden = !mostra;
    titoloSezione.classList.toggle('bd-h2-pagina', soloLoro());
    if (titoloMigliorie) titoloMigliorie.hidden = !mostra;
    vuoto.hidden = n > 0;
    // Chi ha mandato segnalazioni prima che l'elenco esistesse non deve leggere che non ne ha mai mandate.
    vuoto.textContent = precedenti
      ? 'Quelle che hai mandato prima di questa versione compaiono qui quando vengono risolte.'
      : 'Da questo computer non hai ancora mandato segnalazioni.';
    altre.hidden = n <= RECENTI || soloLoro();
    altre.textContent = tutte ? 'Solo le ultime' : `Tutte e ${n}`;
    altre.setAttribute('aria-expanded', String(tutte));
  }

  async function carica() {
    const mio = ++giro;
    let r = null;
    try { r = await send({ type: 'segnalazioni_mie_list' }); } catch (_) { r = null; }
    if (mio !== giro) return;
    // L'incognito non vede l'elenco: la sezione non compare, come se non ci fosse.
    if (!r || !r.ok || r.incognito) {
      if (!soloLoro()) { sezione.hidden = true; if (titoloMigliorie) titoloMigliorie.hidden = true; return; }
      // Senza la Bacheca intorno, una pagina vuota non direbbe niente: si dice perché l'elenco non c'è.
      voci = [];
      disegna();
      vuoto.textContent = r && r.incognito
        ? 'In una finestra in incognito l’elenco delle tue segnalazioni non si vede.'
        : 'Non riesco a leggere l’elenco delle tue segnalazioni: riprova fra poco.';
      return;
    }
    voci = Array.isArray(r.voci) ? r.voci : [];
    precedenti = !!r.precedenti;
    disegna();
    if (chiestoElenco() && !carica.portata) {
      carica.portata = true;
      const n = numeroChiesto();
      const v = n && voci.find((x) => String(x.num || '').trim().replace(/^#/, '') === n);
      const r = v && righe.get(v.id);
      if (!r) { sezione.scrollIntoView({ block: 'start' }); return; }
      r.apri();
      r.el.scrollIntoView({ block: 'center' });
      r.testa.focus({ preventScroll: true });
    }
  }

  function init() {
    sezione = document.getElementById('bdMie');
    conto = document.getElementById('bdMieConto');
    lista = document.getElementById('bdMieLista');
    vuoto = document.getElementById('bdMieVuoto');
    altre = document.getElementById('bdMieAltre');
    titoloMigliorie = document.getElementById('bdMiglioramentiTitolo');
    titoloSezione = document.getElementById('bdMieTitolo');
    if (!sezione || !lista) return;

    altre.addEventListener('click', () => { tutte = !tutte; disegna(); });

    window.addEventListener('hashchange', () => {
      if (!chiestoElenco()) return;
      tutte = true;
      carica.portata = false;
      carica();
    });

    if (window.chrome?.runtime?.onMessage?.addListener) {
      window.chrome.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === 'segnalazioni_mie_cambiate') carica();
      });
    }

    carica();
  }

  window.SN_BOARD_SEGNALAZIONI = { init, rinfresca: () => { if (sezione) carica(); } };
})();
