// Gestione → Automazioni: la fila (SPEC-FILA § 2, #3114). L'interruttore e i numeri dell'owner stanno in config/routines
// (AUTOMATION_SESSIONS_*, validati da SN_ROUTINE_SESSIONI); lunghezza, posti e incagliati li dà il server attraverso
// SN_MANAGE_FILA. Si salva da solo (SN_CASELLE). Prove: tests/manage-fila-schede.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const GET = MSG.AUTOMATION_SESSIONS_GET || 'automation_sessions_get';
  const SET = MSG.AUTOMATION_SESSIONS_SET || 'automation_sessions_set';
  const RS = window.SN_ROUTINE_SESSIONI;
  const FILA = window.SN_MANAGE_FILA;
  const $ = (id) => document.getElementById(id);
  const blocco = $('mgFilaBlock');
  if (!blocco || !RS || !FILA || !window.SN_FILA_POSTI || !window.SN_FILA_QUANTO) return;

  const interruttore = $('mgFilaAccesa');
  const msg = $('mgFilaMsg');
  const lunghezza = $('mgFilaLunghezza');
  const posti = $('mgFilaPosti');
  const incagliati = $('mgFilaIncagliati');
  const CAMPI = {
    filaTetto: { input: $('mgFilaTetto'), msg: $('mgFilaTettoMsg'), leggi: (v) => v.trim() },
    filaSogliaIncagliatoOre: { input: $('mgFilaSoglia'), msg: $('mgFilaSogliaMsg'), leggi: (v) => v.trim() },
    gruppoCancello: { input: $('mgGruppoCancello'), msg: $('mgGruppoCancelloMsg'), leggi: (v) => v.trim() },
    filaEsclusi: { input: $('mgFilaEsclusi'), msg: $('mgFilaEsclusiMsg'), leggi: (v) => v.split('\n') },
  };
  // I limiti li dà il registro, non l'HTML: scritti in due posti divergono.
  if (CAMPI.gruppoCancello.input) {
    CAMPI.gruppoCancello.input.min = String(RS.GRUPPO_CANCELLO.min);
    CAMPI.gruppoCancello.input.max = String(RS.GRUPPO_CANCELLO.max);
  }
  const caselle = window.SN_CASELLE.crea();
  const scrivi = {
    filaTetto: (d) => String(d.filaTetto),
    filaSogliaIncagliatoOre: (d) => String(d.filaSogliaIncagliatoOre),
    gruppoCancello: (d) => String(d.gruppoCancello),
    filaEsclusi: (d) => d.filaEsclusi.join('\n'),
  };
  const PARTENZA = { ...(window.SN_FB_TRANSITIONS && window.SN_FB_TRANSITIONS.FILA_CONFIG), gruppoCancello: RS.GRUPPO_CANCELLO.partenza };

  // La spiegazione al tasto destro di ogni riga: cosa vuol dire, cosa succede cambiandola.
  const SPIEGA = {
    filaAccesa: 'Accesa, l’ordine lo dà la fila: ogni lavoro in fila viene fatto, nell’ordine in cui è entrato, e il manutentore non lo riscrive più. Spenta, vale l’ordine del manutentore come prima.',
    lunghezza: 'Quanti lavori aspettano in fila, emergenze comprese, e fra quanti giorni tocca all’ultimo: i lavori davanti divisi per le fusioni al giorno degli ultimi tre giorni. Senza fusioni i giorni non si sanno.',
    posti: 'Quanti feedback aperti ha ogni posto: 3 le emergenze, 2 la fila, 1 fuori dalla fila (da giudicare, o fermi su qualcosa), 0 il catalogo.',
    incagliati: 'Un lavoro partito da più ore della soglia che tiene i suoi file mentre altri lavori lo aspettano. È solo un avviso: il manutentore lo guarda, niente si ferma.',
    filaTetto: 'Oltre questo numero di lavori in fila il manutentore non ne aggiunge altri. Tu sì, senza tetto.',
    filaSogliaIncagliatoOre: 'Dopo quante ore un lavoro in corso che blocca altri lavori sui suoi file viene segnalato come incagliato.',
    gruppoCancello: 'Quanti lavori del server, già pronti e col loro sì, si provano con una suite sola prima di fonderli uno dopo l’altro. Un gruppo ci mette circa mezz’ora, con 1 passano uno alla volta. Più sono, più ne escono a ogni giro; se uno è rosso il gruppo si riprova a metà finché lo trova, e un gruppo grande ci mette di più.',
    filaEsclusi: 'File in cui ogni lavoro aggiunge una riga, come il registro delle novità: due lavori che li toccano partono lo stesso, perché la fusione tiene le righe di tutti e due. Un percorso per riga; una cartella finisce con «/».',
  };

  let owner = false;
  let doc = null;
  let tick = 0;
  // Le parole dei numeri (singolare, trattino) e i conti per posto sono quelli delle righe della Fila.
  const P = window.SN_FILA_POSTI;
  const Q = window.SN_FILA_QUANTO;

  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    if (window.chrome && chrome.runtime && chrome.runtime.sendMessage) return chrome.runtime.sendMessage(m);
    return Promise.reject(new Error('canale main non disponibile'));
  }
  function esito(el, testo, tipo) {
    if (!el) return;
    el.textContent = testo || '';
    el.classList.toggle('mg-ok', tipo === 'ok');
    el.classList.toggle('mg-err', tipo === 'err');
  }

  // ── I numeri del server ───────────────────────────────────────────────────

  function riflettiFila() {
    const d = FILA.dati();
    const s = d.accesa ? d.stato : null;
    const lavori = s && Number.isInteger(s.inFila) ? s.inFila + (Number.isInteger(s.emergenze) ? s.emergenze : 0) : null;
    lunghezza.textContent = `Lunghezza: ${Q.conta(lavori, 'lavoro', 'lavori')}, ${(s && Q.circaGiorni(s.giorni)) || 'giorni -'}`;
    posti.textContent = P.testoConteggi(P.contaVoci(d.voci, d.accesa));
    incagliati.textContent = '';
    const lista = s && Array.isArray(s.incagliati) ? s.incagliati : [];
    for (const x of lista) {
      const p = document.createElement('p');
      p.className = 'mg-auto-warn';
      const dietro = x.dietro && x.dietro.length ? `: lo aspettano ${x.dietro.map((k) => `#${k}`).join(', ')}` : '';
      p.textContent = `#${x.numero} tiene i suoi file da ${Q.conta(x.ore, 'ora', 'ore')}${dietro}.`;
      incagliati.appendChild(p);
    }
    incagliati.hidden = !lista.length;
  }
  FILA.alCambio(riflettiFila);

  // ── L'interruttore e i numeri dell'owner ──────────────────────────────────

  function rifletti() {
    blocco.hidden = !owner;
    if (!owner) return;
    if (doc) {
      interruttore.checked = doc.filaAccesa === true;
      for (const [k, c] of Object.entries(CAMPI)) {
        if (c.input && document.activeElement !== c.input && !caselle.inAttesa(k)) c.input.value = scrivi[k](doc);
      }
    }
    riflettiFila();
  }

  async function carica() {
    try {
      const a = await send({ type: 'auth_status' });
      owner = !!(a && a.isAdmin);
    } catch (_) { owner = false; }
    if (!owner) { rifletti(); return; }
    const nato = ++tick;
    let r = null;
    try { r = await send({ type: GET }); } catch (e) { r = { ok: false, error: (e && e.message) || 'canale giù' }; }
    if (nato !== tick) return;
    if (r && r.ok) { doc = RS.leggiDoc(r); esito(msg, '', null); }
    else esito(msg, `Non ho potuto leggere la fila dal server: ${(r && r.error) || 'nessuna risposta'}.`, 'err');
    FILA.chiedi();
    rifletti();
  }

  async function salva(patch, el) {
    const v = RS.valida(patch);
    if (!v.ok) { esito(el, v.testo, 'err'); return false; }
    esito(el, 'Salvo…', null);
    let r = null;
    try { r = await send(Object.assign({ type: SET }, v.valori)); } catch (e) { r = { ok: false, error: (e && e.message) || 'canale giù' }; }
    if (!r || !r.ok) {
      esito(el, `Non salvato: ${(r && r.error) || 'nessuna risposta'}. Riprova.`, 'err');
      return false;
    }
    doc = Object.assign(doc || RS.leggiDoc({}), RS.leggiDoc(Object.assign({}, doc || {}, r)));
    esito(el, 'Salvato.', 'ok');
    // Accesa o spenta la fila, i posti delle righe cambiano: si rileggono subito.
    if ('filaAccesa' in v.valori) FILA.chiedi({ forza: true, subito: true });
    rifletti();
    return true;
  }

  interruttore.addEventListener('change', async () => {
    const voluto = interruttore.checked;
    if (!(await salva({ filaAccesa: voluto }, msg))) interruttore.checked = !voluto;
  });

  for (const [k, c] of Object.entries(CAMPI)) {
    if (!c.input) continue;
    caselle.registra(k, (avvisi) => {
      const patch = { [k]: c.leggi(c.input.value) };
      if (!avvisi && !RS.valida(patch).ok) return;
      const biglietto = caselle.spedita(k);
      salva(patch, c.msg).then((ok) => { if (ok && caselle.aggiornata(k, biglietto) && doc) c.input.value = scrivi[k](doc); });
    });
    // Un numero a metà vale altro e ha effetto sul server: parte quando sta fermo, o quando il cursore esce.
    c.input.addEventListener('input', (e) => { esito(c.msg, '', null); caselle.cambiato(k, e, { pausa: window.SN_CASELLE.PAUSA_LUNGA_MS }); });
    c.input.addEventListener('change', () => caselle.subito(true));
  }

  // Tasto destro: la spiegazione della riga, e le strade per tornare indietro.
  for (const riga of blocco.querySelectorAll('[data-fila-riga]')) {
    riga.addEventListener('contextmenu', (e) => {
      if (!owner) return;
      const k = riga.dataset.filaRiga;
      const voci = [];
      if (CAMPI[k] && PARTENZA[k] !== undefined) {
        voci.push({ label: 'Valore di partenza', onClick: () => { salva({ [k]: PARTENZA[k] }, CAMPI[k].msg).then(() => { if (doc) CAMPI[k].input.value = scrivi[k](doc); }); } });
      }
      voci.push({ label: 'Rileggi dal server', onClick: () => { FILA.chiedi({ forza: true, subito: true }); carica(); } });
      const I = window.SN_MENU_ICONS;
      if (I && I.apriVoci && I.apriVoci({ x: e.clientX, y: e.clientY, voci, elemento: riga, spiegazione: SPIEGA[k] || '' })) {
        e.preventDefault();
        return;
      }
      const menu = window.SN_MANAGE_MENU;
      if (!menu) return;
      e.preventDefault();
      menu.apri(e.clientX, e.clientY, voci.map((v) => ({ testo: v.label, titolo: SPIEGA[k] || '', azione: v.onClick })));
    });
  }

  document.addEventListener('mg-scheda', (e) => { if (e.detail && e.detail.tab === 'automation') carica(); });
  if (window.filo && window.filo.onBroadcast) {
    window.filo.onBroadcast((m) => { if (m && (m.type === (MSG.AUTH_CHANGED || 'auth_changed') || (m.type === MSG.GESTIONE_CAMBIATA && m.scheda === 'automation'))) carica(); });
  }

  window.__mgFilaAuto = { carica, spiegazione: (k) => SPIEGA[k] || '' };
  rifletti();
  if (document.querySelector('.mg-tab[data-tab="automation"].mg-tab--active')) carica();
})();
