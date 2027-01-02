// Le carte della home (#870): a sinistra quello che accade, a destra la griglia delle app (#2781) e le carte che l'utente tiene.
// Timer, avvisi e suggerimenti li riceve da dashboard.js, che li possiede; la disposizione la chiede al main.
// Regole: patterns/le-carte-della-home-hanno-un-contratto-unico.md
(function (global) {
  'use strict';

  let d = null;
  let MSG = null;
  let C = null;
  let accadeEl = null;
  let tieniEl = null;
  let altroEl = null;

  let layout = null;
  // Il primo incontro (#1661) lo decide il main: legge l'accoglienza dal disco anche in incognito.
  let primoIncontro = false;
  let giroPrimo = 0;
  const dati = {
    timers: [],
    notifiche: [],
    suggerimenti: [],
    suggerimentiPronti: false,
    tuttiSuggerimenti: false,
    downloads: [],
    lavori: [],
    cornice: [],
    editor: null,
    mazzi: null,
    chatPura: null,
    scacchissimi: null,
    impostazioni: null,
    // Bacheca e Deck builder in pausa (#1592): finché il main non risponde, in pausa come per chi non li vede.
    aperte: { bacheca: false, mazzi: false },
  };

  const VOCI_IN_CARTA = 5;
  const URL_EDITOR = 'filo://editor/editor.html';
  const URL_MAZZI = 'filo://decks/decks.html';
  const URL_CHAT_PURA = 'filo://chatpura/chatpura.html';
  const URL_SCACCHISSIMI = 'filo://scacchissimi/scacchissimi.html';
  const URL_SCARICAMENTI = 'filo://downloads/downloads.html';
  const URL_PREFERENZE = 'filo://preferences/preferences.html';
  const URL_PREFERENZE_AGGIORNAMENTI = `${URL_PREFERENZE}#sec-aggiornamenti`;
  const URL_CREDITI = 'filo://credits/credits.html';

  // ===== Piccoli attrezzi =====
  function el(tag, cls, testo) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  }
  function icona(nome, size = 16) {
    const ICONS = global.SN_ICONS || {};
    const s = el('span', 'dash-carta-ico');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = typeof ICONS[nome] === 'function' ? ICONS[nome](size) : '';
    return s;
  }
  // La strada la sa il main (#1468): una pagina di Filo aperta da una carta.
  function apri(url) { d.send({ type: MSG.OPEN_URL, url, via: 'carta_home' }); }
  const fmtBytes = (n) => global.SN_SCARICAMENTI_AVANZAMENTO.peso(n);
  const percento = (r) => global.SN_SCARICAMENTI_AVANZAMENTO.percentuale(r);
  const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const hhmm = (dt) => `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  function quando(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    const dt = new Date(t);
    const oggi = new Date();
    if (dt.toDateString() === oggi.toDateString()) return hhmm(dt);
    if (dt.toDateString() === new Date(oggi.getTime() - 864e5).toDateString()) return 'ieri';
    return `${dt.getDate()} ${MESI[dt.getMonth()]}`;
  }
  function plurale(n, uno, tanti) { return n === 1 ? `1 ${uno}` : `${n} ${tanti}`; }
  // Un errore letto sulle carte si conta come nella barra delle schede, per chiave dell'elenco chiuso (#1461).
  function avvisoErrore(testo, chiave) {
    try { Promise.resolve(d.send({ type: MSG.CONTATORI_EVENTO, misura: 'avviso', chiave })).catch(() => {}); } catch (_) {}
    global.SN_MOTO.errore();
    avviso(testo);
  }
  // L'uso di una carta (#1471): le mosse le conta il main, che le scrive. La chiave di una carta di sinistra porta l'id
  // di quello che accade (un download, un timer): il main ne tiene solo il tipo.
  function contaGesto(gesto, campi) {
    try { Promise.resolve(d.send({ type: MSG.CONTATORI_EVENTO, misura: 'gesto', gesto, ...campi })).catch(() => {}); } catch (_) {}
  }
  const contaUso = (art, come) => contaGesto('carta_home', { carta: art.dataset.chiave, colonna: art.dataset.colonna, come });
  // Una carta trascinata e lasciata dove nessuno la prende.
  function contaFine(e) {
    const ev = global.SN_GESTI && global.SN_GESTI.fine(e, 'carta_home');
    if (ev) try { Promise.resolve(d.send({ type: MSG.CONTATORI_EVENTO, ...ev })).catch(() => {}); } catch (_) {}
  }
  function contaRilascio(e, dove) {
    const ev = global.SN_GESTI && global.SN_GESTI.rilascio(e.dataTransfer, dove);
    if (ev) try { Promise.resolve(d.send({ type: MSG.CONTATORI_EVENTO, ...ev })).catch(() => {}); } catch (_) {}
  }
  // `azione`: { etichetta, fai } per un avviso che si può disfare (un collegamento eliminato #2711, un timer tolto #2556):
  // resta il tempo di leggerlo e decidere.
  const ATTESA_RIMETTI_MS = 8000;
  function avviso(testo, azione) {
    let n = document.getElementById('dashFlash');
    if (!n) {
      n = el('div', 'dash-flash');
      n.id = 'dashFlash';
      n.setAttribute('role', 'status');
      document.body.appendChild(n);
    }
    n.textContent = testo;
    n.title = testo;
    n.classList.toggle('con-azione', !!azione);
    let tempo = null;
    if (azione) {
      const b = el('button', 'dash-flash-azione', azione.etichetta);
      b.type = 'button';
      b.addEventListener('click', () => { if (tempo) tempo.chiudi(); azione.fai(); }, { once: true });
      n.appendChild(b);
    }
    n.classList.add('vista');
    tempo = global.SN_AVVISI.aTempo(n, azione ? ATTESA_RIMETTI_MS : 2600, () => n.classList.remove('vista'), { pulsante: !!azione });
  }

  // ===== Sveglie e timer =====
  function ricorrenza(t) {
    const M = global.SN_FILO_MEMORY;
    return (t.repeat && t.repeat.length && M && M.formatRepeat) ? M.formatRepeat(t.repeat) : '';
  }
  // Se si ripete, il giorno della prossima volta dice meno dei giorni in cui suona (#322).
  function quandoSuona(t) {
    const dt = new Date(t.endsAt);
    const rep = ricorrenza(t);
    if (rep) return `${hhmm(dt)} · ${rep}`;
    const ora = new Date();
    if (dt.toDateString() === ora.toDateString()) return hhmm(dt);
    if (dt.toDateString() === new Date(ora.getTime() + 864e5).toDateString()) return `domani, ${hhmm(dt)}`;
    return `${dt.getDate()}/${dt.getMonth() + 1}, ${hhmm(dt)}`;
  }
  function restante(t) {
    const s = (t.paused && Number.isFinite(t.remainingMs))
      ? Math.max(0, Math.round(t.remainingMs / 1000))
      : Math.max(0, Math.round((new Date(t.endsAt).getTime() - Date.now()) / 1000));
    return global.SN_TIME ? global.SN_TIME.fmtCountdown(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  const timerMsg = (type, id) => () => d.send({ type, id }).then(() => d.refreshLive());
  const posponi = (id, minuti) => () => d.send({ type: MSG.FILO_SNOOZE_TIMER, id, minuti }).then(() => d.refreshLive());
  // #2097 — le stesse scelte del tasto destro sull'avviso della suoneria nella fila delle schede.
  const vociSuoneria = (t, sveglia) => global.SN_SUONERIA_TEMPI.scelte({ timer: !sveglia }).map((c) => ({
    etichetta: c.label,
    verbo: c.verbo, icona: c.icona,
    fai: c.cosa === 'posponi' ? posponi(t.id, c.minuti)
      : c.cosa === 'ripeti' ? timerMsg(MSG.FILO_REPEAT_TIMER, t.id)
        : () => apri(global.SN_SUONERIA_TEMPI.PREFERENZA_SUONERIA),
  }));

  function cartaTimer(t) {
    const sveglia = t.kind === 'alarm';
    const nome = t.label || (sveglia ? 'Sveglia' : 'Timer');
    const rep = ricorrenza(t);
    // Una sveglia che si ripete: «Ferma» la zittisce per oggi, togliere la carta la toglie del tutto.
    const togli = rep || !t.ringing
      ? () => timerMsg(MSG.FILO_DELETE_TIMER, t.id)().then(() => avviso(`«${nome}» ${sveglia ? 'tolta' : 'tolto'}`, {
        etichetta: 'Rimetti', fai: timerMsg(MSG.FILO_RESTORE_TIMER, t.id),
      }))
      : timerMsg(MSG.FILO_STOP_TIMER_ALARM, t.id);
    const base = {
      chiave: C.chiaveTimer(t.id), tipo: sveglia ? 'sveglia' : 'timer', icona: sveglia ? 'alarm' : 'timer',
      titolo: nome, togli, chat: t.chat || null, suona: !!t.ringing,
      etichettaTogli: sveglia ? 'Togli la sveglia' : 'Togli il timer',
    };
    if (t.ringing) {
      // Calmata la suoneria (#1267) la carta resta e dice da quando aspetta: smette solo di pulsare.
      const ST = global.SN_SUONERIA_TEMPI;
      const ora = Date.now();
      const da = ST.scadutoDa(t, ora);
      const calmata = ST.fase(da, ora, ST.durate(dati.impostazioni)).fase !== 'suona';
      const alle = hhmm(new Date(da));
      if (calmata) {
        return {
          ...base,
          suona: false,
          stato: sveglia ? `suonata alle ${alle}, non fermata` : `scaduto alle ${alle}, non fermato`,
          grande: true,
          principale: { etichetta: 'Ferma', forte: true, fai: timerMsg(MSG.FILO_STOP_TIMER_ALARM, t.id) },
          altreVoci: vociSuoneria(t, sveglia),
          filo: sveglia ? `La sveglia «${nome}» ha suonato alle ${alle} e nessuno l'ha fermata.` : `Il timer «${nome}» è scaduto alle ${alle} e nessuno l'ha fermato.`,
        };
      }
      return {
        ...base,
        stato: sveglia ? (rep ? `suona · ${rep}` : 'suona adesso') : 'scaduto',
        grande: true,
        principale: { etichetta: 'Ferma', forte: true, fai: timerMsg(MSG.FILO_STOP_TIMER_ALARM, t.id) },
        altreVoci: vociSuoneria(t, sveglia),
        filo: sveglia ? `La sveglia «${nome}» sta suonando.` : `Il timer «${nome}» è scaduto.`,
      };
    }
    if (sveglia) {
      const q = quandoSuona(t);
      return {
        ...base,
        stato: q,
        principale: { etichetta: 'Sposta', fai: () => d.scriviNelCampo(`Sposta la sveglia «${nome}» alle `) },
        filo: `La sveglia «${nome}» suona ${rep ? `alle ${q}` : (q.startsWith('domani') ? q : `alle ${q}`)}.`,
      };
    }
    const resta = restante(t);
    const fine = !t.paused && t.endsAt ? new Date(t.endsAt) : null;
    return {
      ...base,
      dettaglio: fine && !Number.isNaN(fine.getTime())
        ? [`Scade alle ${fine.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.`] : [],
      stato: t.paused ? `${resta} · in pausa` : resta,
      grande: true,
      principale: t.paused
        ? { etichetta: 'Riprendi', fai: timerMsg(MSG.FILO_RESUME_TIMER, t.id) }
        : { etichetta: 'Pausa', fai: timerMsg(MSG.FILO_PAUSE_TIMER, t.id) },
      filo: t.paused ? `Il timer «${nome}» è in pausa: mancano ${resta}.` : `Il timer «${nome}» scade fra ${resta}.`,
    };
  }

  // ===== Scaricamenti =====
  async function apriDownload(r, confermato = false) {
    const res = await d.send({ type: MSG.DOWNLOAD_OPEN_FILE, id: r.id, confirmed: confermato });
    if (!res || res.ok !== false) return;
    // Un programma si apre solo col sì dell'utente (#588): le parole le scrive il main.
    if (res.needsConfirm) {
      const ok = global.SN_CONFIRM_UI
        ? await global.SN_CONFIRM_UI.confirm({ title: res.title, text: res.text, parti: res.parti, okLabel: 'Apri comunque' })
        : global.confirm(res.text);
      if (ok) await apriDownload(r, true);
      return;
    }
    if (res.missing) caricaDownloads();
    avvisoErrore(res.error || 'Il file non si apre', 'file_non_aperto');
  }
  const cmdDownload = (type, r) => () => d.send({ type, id: r.id }).then(caricaDownloads);

  function cartaDownload(r) {
    const nome = r.filename || 'download';
    const pct = percento(r);
    const base = {
      chiave: C.chiaveDownload(r.id), tipo: 'download', icona: 'download', titolo: nome,
      togli: () => muovi({ tipo: 'nascondi', chiave: C.chiaveDownload(r.id) }), etichettaTogli: 'Togli dalla home',
      esterno: 'download',
      altreVoci: [{ etichetta: 'Mostra nei Download', fai: () => apri(URL_SCARICAMENTI) }],
    };
    const AZ = global.SN_AZIONI_SCARICAMENTO;
    const SA = global.SN_SCARICAMENTI_AVANZAMENTO;
    // #4307 — cosa aspetta, perché ricomincia o perché si è fermato: le parole di ogni altra superficie.
    const detto = SA.frase(r);
    const riparti = () => d.send({ type: MSG.DOWNLOAD_RIPROVA, id: r.id }).then((res) => {
      if (res && res.ok === false) avvisoErrore(res.error || 'Non sono riuscito a far ripartire lo scaricamento', 'download_failed');
      caricaDownloads();
    });
    const diNuovo = AZ.tasto(r).filter((v) => v.id === 'riprovaAdesso' || v.id === 'riprova').map((v) => ({ etichetta: v.label, fai: riparti }));
    if (r.state === 'waiting') {
      return {
        ...base,
        stato: detto || 'in attesa',
        hover: SA.dettaglio(r),
        avanza: pct || 0,
        quieta: true,
        principale: { etichetta: 'Pausa', fai: cmdDownload(MSG.DOWNLOAD_PAUSE, r) },
        secondaria: { etichetta: 'Annulla', verbo: 'cancel', fai: cmdDownload(MSG.DOWNLOAD_CANCEL, r) },
        altreVoci: [...diNuovo, ...base.altreVoci],
        filo: `«${nome}» è in attesa. ${detto}.`,
      };
    }
    if (r.state === 'progressing' || r.state === 'paused') {
      const fermo = r.state === 'paused';
      let quanto = pct != null ? `${pct}% · ${fmtBytes(r.receivedBytes)} di ${fmtBytes(r.totalBytes)}` : `${fmtBytes(r.receivedBytes)}`;
      // #1488 — un video in streaming dice cosa sta facendo quando non sono byte del file.
      const nota = (r.nota || detto).toLowerCase();
      if (nota) quanto = pct != null || r.receivedBytes ? `${nota} · ${quanto}` : nota;
      // #1287 — quanto va veloce e quanto manca, come nel pannello e nella pagina Download.
      let corsa = '';
      try { corsa = global.SN_SCARICAMENTI_AVANZAMENTO.velocitaEResto(r); } catch (_) {}
      if (corsa) quanto = `${quanto} · ${corsa}`;
      const pausa = r.canPause === false && !fermo ? null : (fermo
        ? { etichetta: 'Riprendi', fai: cmdDownload(MSG.DOWNLOAD_RESUME, r) }
        : { etichetta: 'Pausa', fai: cmdDownload(MSG.DOWNLOAD_PAUSE, r) });
      const annulla = { etichetta: 'Annulla', verbo: 'cancel', fai: cmdDownload(MSG.DOWNLOAD_CANCEL, r) };
      return {
        ...base,
        inCorso: !fermo,
        stato: fermo ? `in pausa · ${quanto}` : quanto,
        avanza: pct == null ? -1 : pct,
        principale: pausa || annulla,
        secondaria: pausa ? annulla : null,
        filo: pct != null ? `Sto scaricando «${nome}»: ${pct}% (${fmtBytes(r.receivedBytes)} di ${fmtBytes(r.totalBytes)}).` : `Sto scaricando «${nome}».`,
      };
    }
    if (r.state === 'pending' && r.chiede === 'piuFile') {
      return {
        ...base,
        stato: 'partito da solo: aspetta il tuo sì',
        principale: { etichetta: 'Decidi', fai: () => apri(URL_SCARICAMENTI) },
        filo: `«${nome}» l'ha fatto partire una pagina da sola, senza un tuo clic: lo scarico solo se mi dici di sì, dai Download.`,
      };
    }
    if (r.state === 'pending') {
      return {
        ...base,
        stato: 'è un programma: aspetta il tuo sì',
        principale: { etichetta: 'Decidi', fai: () => apri(URL_SCARICAMENTI) },
        filo: `«${nome}» è un programma: lo scarico solo se mi dici di sì, dai Download.`,
      };
    }
    const cartella = {
      etichetta: 'Cartella',
      fai: () => d.send({ type: MSG.DOWNLOAD_OPEN_FOLDER, id: r.id }).then((res) => {
        if (res && res.ok === false) avvisoErrore(res.error || 'La cartella non si apre', 'cartella_non_aperta');
        else if (res && res.missing && res.avviso) avvisoErrore(res.avviso, 'file_non_aperto');
        caricaDownloads();
      }),
    };
    const rimedio = AZ.rimedio(r);
    if (rimedio) {
      return {
        ...base,
        stato: detto,
        lungo: true,
        principale: {
          etichetta: rimedio.label, forte: true, titolo: rimedio.indirizzo,
          fai: rimedio.id === 'riprova' ? riparti : () => d.send({ type: MSG.DOWNLOAD_RIMEDIA, id: r.id }).then((res) => {
            if (res && res.ok === false) avvisoErrore(res.error || 'Non sono riuscito ad aprirla', 'download_failed');
          }),
        },
        altreVoci: [...(rimedio.id === 'riprova' ? [] : diNuovo), ...base.altreVoci],
        filo: `Lo scaricamento di «${nome}» si è fermato. ${detto}`,
      };
    }
    if (r.state === 'interrupted') {
      // #1287 — «Riprova» rifà lo stesso indirizzo nella stessa carta.
      const riprova = AZ.rifacibile(r) ? { etichetta: 'Riprova', forte: true, fai: riparti } : null;
      // Il perché di un video non salvato (#1488) sta sulla carta e nel filo, non solo nell'avviso.
      const perche = r.nota ? ` ${r.nota}.` : '';
      return { ...base, stato: r.nota ? `interrotto · ${r.nota}` : 'interrotto', principale: riprova || cartella, secondaria: riprova ? cartella : null, filo: `Lo scaricamento di «${nome}» si è interrotto.${perche}` };
    }
    if (r.missing) {
      return { ...base, stato: 'il file non c’è più', principale: cartella, filo: `Avevo scaricato «${nome}», ma il file non è più al suo posto.` };
    }
    const peso = fmtBytes(r.totalBytes || r.receivedBytes);
    return {
      ...base,
      stato: `scaricato · ${peso}`,
      principale: { etichetta: 'Apri', forte: true, fai: () => apriDownload(r) },
      secondaria: cartella,
      filo: `Ho scaricato «${nome}» (${peso}).`,
    };
  }

  // ===== Avvisi e crediti =====
  // Gli avvisi di un aggiornamento da prendere a mano (#1039) portano dove si scarica: il tipo lo scrive solo il main.
  const AVVISI_AGGIORNAMENTO = ['aggiornamento-mac', 'aggiornamento-linux', 'aggiornamento-windows'];
  const URL_SCARICA_FILO = 'https://filo.red';
  // Sul canale stabile il main ci mette la pagina della minor (il sito dà l'ultima patch): solo una release di Filo.
  const RELEASE_DI_FILO = /^https:\/\/github\.com\/sathyaram1\/Filo\/releases\/tag\/v\d+\.\d+\.\d+$/;
  function paginaDaScaricare(n) {
    const u = n.action && n.action.scarica;
    return typeof u === 'string' && RELEASE_DI_FILO.test(u) ? u : URL_SCARICA_FILO;
  }
  function cartaAvviso(n) {
    const allarme = n.kind === 'alert';
    const chiudi = () => d.send({ type: MSG.FILO_DISMISS_NOTIFICATION, id: n.id }).then(() => d.refreshLive());
    const tipo = n.action && n.action.tipo;
    const scarica = AVVISI_AGGIORNAMENTO.includes(tipo);
    // Una versione pronta (#1039): il fallimento lo dice la barra, la carta resta per riprovare.
    const pronto = tipo === 'aggiornamento-pronto';
    const pagina = C.paginaDiAvviso(n);
    let principale = { etichetta: 'Chiudi', fai: chiudi };
    if (pagina) principale = { etichetta: pagina.etichetta, forte: true, fai: () => apri(pagina.url) };
    if (scarica) principale = { etichetta: 'Scarica Filo', forte: true, fai: () => apri(paginaDaScaricare(n)) };
    if (pronto) principale = { etichetta: 'Riavvia e aggiorna', forte: true, fai: () => d.send({ type: MSG.AGGIORNAMENTO_INSTALLA, avvisa: true }) };
    const titolo = n.action && typeof n.action.titolo === 'string' && n.action.titolo.trim();
    // Una versione pronta perché l'utente l'ha chiesta: chiuderla non la ferma, «Annulla» sì (#786.1).
    const annulla = (pronto || tipo === 'aggiornamento-disponibile') && n.aggiornamento && n.aggiornamento.annullabile
      ? { etichetta: 'Annulla', verbo: 'cancel', fai: annullaAggiornamento } : null;
    const carta = {
      chiave: `avviso:${n.id}`, tipo: 'avviso', icona: pronto ? 'download' : allarme ? 'warning' : 'bell',
      titolo: titolo || (allarme ? 'Avviso' : 'Filo'), stato: n.text, lungo: true,
      principale,
      secondaria: pronto && annulla ? annulla : scarica || pronto || pagina ? { etichetta: 'Chiudi', fai: chiudi } : null,
      togli: chiudi, etichettaTogli: 'Chiudi l’avviso',
      filo: n.text,
    };
    // #4296 — la versione aspetta per via di una scheda: il clic sul motivo ci porta, e al passaggio si legge quale.
    const scheda = pronto && n.aggiornamento && n.aggiornamento.scheda;
    if (scheda) {
      carta.hover = scheda.titolo || n.text;
      carta.apriStato = () => d.send({ type: MSG.FOCUS_TAB, id: String(scheda.id) }).catch(() => {});
    }
    // #906 — i giudici fermi: la carta dice uno stato del server e se ne va da sola quando il server lo azzera.
    if (tipo === 'giudici-fermi') return { ...carta, secondaria: null, togli: null, etichettaTogli: null };
    // #811 — il consiglio sul livello: chiuso può tornare fra un mese, «Non dirmelo più» lo spegne (si riaccende dalla chat).
    if (tipo === 'consiglio-autonomia') {
      const mai = () => d.send({ type: MSG.CONSIGLIO_AUTONOMIA_SPEGNI, id: n.id }).then(() => d.refreshLive());
      return { ...carta, secondaria: { etichetta: 'Non dirmelo più', verbo: 'switchOff', fai: mai } };
    }
    // #4306 — Filo ha spento l'avviso di Windows al 10%: il tasto rimette quello e spegne il suo, o torna indietro.
    if (tipo === 'avviso-batteria') {
      const scambia = (windows) => d.send({ type: MSG.AVVISI_CENTRO_WINDOWS, windows }).then(() => d.refreshLive());
      return {
        ...carta,
        principale: n.action.filo ? { etichetta: 'Rimetti quello di Windows', titolo: 'Windows avviserà al 10%, Filo no', verbo: 'undo', fai: () => scambia(true) }
          : { etichetta: 'Annulla', titolo: 'Torna ad avvisarti Filo', verbo: 'undo', fai: () => scambia(false) },
        altreVoci: [{ etichetta: 'Apri le preferenze degli avvisi', verbo: 'open', icona: 'options', fai: () => apri(n.action.preferenze) }],
      };
    }
    return n.action && n.action.tipo === 'aggiornamento-disponibile' ? cartaAggiornamento(n, carta, chiudi, annulla) : carta;
  }
  async function annullaAggiornamento(b) {
    if (b) b.disabled = true;
    const r = await d.send({ type: MSG.FILO_ANNULLA_AGGIORNAMENTO });
    if (!r || r.ok === false) {
      if (b) b.disabled = false;
      avvisoErrore((r && r.error) || 'L’aggiornamento non si è fermato', 'aggiornamento_non_avviato');
    }
    d.refreshLive();
  }
  // #786 — la versione nuova che aspetta il «Installa» dell'utente; cosa le sta succedendo lo dice il main.
  function cartaAggiornamento(n, carta, chiudi, annulla) {
    const v = String(n.action.versione || '');
    const a = n.aggiornamento || {};
    const installa = async (b) => {
      if (b) b.disabled = true;
      const r = await d.send({ type: MSG.FILO_INSTALLA_AGGIORNAMENTO });
      if (!r || r.ok === false) {
        if (b) b.disabled = false;
        avvisoErrore((r && r.error) || 'L’aggiornamento non parte', 'aggiornamento_non_avviato');
      }
      d.refreshLive();
    };
    const base = { ...carta, icona: 'download', titolo: 'Aggiornamento' };
    if (a.percento != null) {
      return {
        ...base, inCorso: true, stato: `Scarico la versione ${v}: ${a.percento}%`, avanza: a.percento, principale: annulla, secondaria: null,
        filo: `Sto scaricando la versione ${v} di Filo (${a.percento}%). `
          + (a.allApertura ? 'Quando ho finito te lo dico qui, con «Riavvia e aggiorna».' :'Si installa quando mi chiudi.'),
      };
    }
    if (a.pronta) {
      return {
        ...base,
        principale: annulla || base.principale, secondaria: null,
        stato: `La versione ${v} è pronta. Si installa ${a.allApertura ? 'la prossima volta che apri Filo' : 'quando chiudi Filo'}.`,
        filo: `La versione ${v} di Filo è scaricata. Si installa ${a.allApertura ? 'la prossima volta che mi apri' : 'quando mi chiudi'}.`,
      };
    }
    return {
      ...base, stato: a.errore ? `C'è la versione ${v} di Filo. ${a.errore}` : n.text,
      principale: { etichetta: 'Installa', forte: true, fai: installa },
      secondaria: { etichetta: 'Chiudi', fai: chiudi },
      altreVoci: [{ etichetta: 'Preferenze sugli aggiornamenti', fai: () => apri(URL_PREFERENZE_AGGIORNAMENTI) }],
    };
  }
  function suggerimentoCrediti() {
    return dati.suggerimenti.find((s) => s && s.carta === 'crediti') || null;
  }
  function cartaCrediti() {
    return {
      chiave: 'crediti', tipo: 'crediti', icona: 'hourglass', titolo: 'Uso di Filo',
      stato: 'Intanto puoi usare una tua chiave OpenRouter',
      principale: { etichetta: 'Apri Uso di Filo', forte: true, fai: () => apri(URL_CREDITI) },
      togli: () => muovi({ tipo: 'nascondi', chiave: 'crediti' }), etichettaTogli: 'Togli dalla home',
      filo: 'Finché il mio accesso non è pronto puoi usare una tua chiave OpenRouter: la metti nella pagina Uso di Filo.',
    };
  }

  // ===== Lavori lunghi in corso (una risposta di Filo, un comando del terminale) =====
  // Quali entrano lo decide il modulo condiviso (la chat li vede uguali); qui si ridisegna quando uno diventa lungo.
  let lavoroTimer = null;
  function programmaLavori() {
    const ora = Date.now();
    const mio = d.chatCorrente();
    const prossimo = dati.lavori.filter((l) => l && !(l.chat && l.chat === mio))
      .map((l) => l.iniziato + C.LAVORO_LUNGO_MS - ora).filter((x) => x > 0);
    clearTimeout(lavoroTimer);
    if (prossimo.length) lavoroTimer = setTimeout(disegna, Math.min(...prossimo) + 50);
  }
  function cartaLavoro(l) {
    const comando = l.tipo === 'comando';
    const carta = {
      chiave: `lavoro:${l.id}`, tipo: 'lavoro', icona: comando ? 'terminal' : 'sparkles',
      titolo: comando ? 'Comando in corso' : 'Filo sta lavorando', stato: l.testo || '…', lungo: true, avanza: -1,
      chat: l.chat || null,
      togli: () => muovi({ tipo: 'nascondi', chiave: `lavoro:${l.id}` }), etichettaTogli: 'Togli dalla home',
      filo: comando ? `Sto ancora eseguendo il comando «${l.testo}».` : `Sto ancora lavorando a «${l.testo}».`,
    };
    carta.principale = { etichetta: 'Vai', forte: true, fai: () => apriCartaNelFilo(carta) };
    // La salute del computer (#4268) si ferma anche da qui.
    if (l.tipo === 'salute') carta.altreVoci = [{ etichetta: 'Ferma', fai: () => d.send({ type: MSG.SALUTE_COMPUTER, cosa: 'ferma' }) }];
    return carta;
  }

  // ===== Gli avvisi della barra volati qui (#2390) =====
  // Il modello sta nella shell della finestra: la carta ne mostra testo e azioni, e ogni gesto torna a lei.
  const TITOLO_DA_ICONA = { warning: 'Avviso', download: 'Scaricamento', timer: 'Timer', alarm: 'Sveglia' };
  // `volati`: quelli nella colonna adesso, che «Chiudi tutti» toglie insieme.
  function cartaCornice(a, volati) {
    const allaShell = (azione) => () => d.send({ type: MSG.AVVISI_COLONNA_AZIONE, id: a.id, azione });
    const chiudi = allaShell('chiudi');
    const verbi = Array.isArray(a.verbi) ? a.verbi : [];
    const azioni = (a.azioni || []).map((etichetta, i) => ({ etichetta, fai: allaShell(String(i)), ...(verbi[i] ? { verbo: verbi[i] } : {}) }))
      .filter((x) => x.etichetta);
    const chiudiTutti = () => { for (const x of volati) d.send({ type: MSG.AVVISI_COLONNA_AZIONE, id: x.id, azione: 'chiudi' }); };
    // Il tasto destro è quello dell'avviso nell'angolo: le voci le decide il modulo condiviso.
    const menu = global.SN_FORMA_AVVISO.menu({ azioni: a.azioni, verbi, indirizzo: a.indirizzo, quante: volati.length })
      .map((v) => v && { etichetta: v.etichetta, verbo: v.verbo, fai: v.azione === 'chiudi-tutti' ? chiudiTutti : allaShell(v.azione) });
    return {
      chiave: `cornice:${a.id}`, tipo: 'cornice', icona: a.icona || 'bell',
      titolo: a.titolo || TITOLO_DA_ICONA[a.icona] || 'Filo', stato: a.testo, lungo: true,
      principale: azioni[0] ? { ...azioni[0], forte: true } : { etichetta: 'Chiudi', fai: chiudi },
      secondaria: azioni[0] ? (azioni[1] || { etichetta: 'Chiudi', fai: chiudi }) : null,
      menu,
      togli: chiudi, etichettaTogli: 'Chiudi l’avviso',
      filo: a.testo,
    };
  }
  // Un avviso che racconta una cosa che ha già la sua carta non diventa una carta in più (SN_CARTE_HOME.sinistra non
  // lo mette): la home fa notare quella, e solo se si vede (in una home dietro un'altra scheda l'avviso aspetta).
  const assorbiti = new Set();
  function assorbi(chiavi) {
    const da = dati.cornice.filter((a) => a.carta && chiavi.has(a.carta) && !assorbiti.has(a.id));
    if (document.visibilityState !== 'visible') return;
    for (const a of da) {
      assorbiti.add(a.id);
      d.send({ type: MSG.AVVISI_COLONNA_AZIONE, id: a.id, azione: 'assorbi' });
      // Al giro dopo: il timer che suona arriva un attimo dopo il suo avviso e rifà la carta.
      setTimeout(() => fattiNotare(a.carta), 400);
    }
  }
  const scorrimento = () => (global.SN_THEME_TOKENS ? global.SN_THEME_TOKENS.scrollBehavior(document) : 'auto');
  function fattiNotare(chiave) {
    const art = [...accadeEl.querySelectorAll(':scope > .dash-carta')].find((n) => n.dataset.chiave === chiave);
    if (!art) return;
    try { art.scrollIntoView({ block: 'nearest', behavior: scorrimento() }); } catch (_) {}
    art.classList.remove('dash-notare');
    // eslint-disable-next-line no-unused-expressions
    art.offsetWidth;
    art.classList.add('dash-notare');
    clearTimeout(art._notare);
    art._notare = setTimeout(() => art.classList.remove('dash-notare'), 2400);
  }
  // Il volo: da dove l'avviso stava nell'angolo (`da`, misurato da chi lo disegnava) alla sua carta in cima alla colonna.
  // Lo fa una copia sopra la pagina (la colonna taglierebbe la carta vera), che lascia il posto alla carta all'arrivo.
  const VOLO_MS = 560;
  const volate = new Set();
  function volaQui() {
    const ora = Date.now();
    for (const a of dati.cornice) {
      if (!a.vola || volate.has(a.id)) continue;
      volate.add(a.id);
      if (ora - a.vola > 2500 || document.visibilityState !== 'visible' || !a.da) continue;
      const art = [...accadeEl.querySelectorAll(':scope > .dash-carta')].find((n) => n.dataset.chiave === `cornice:${a.id}`);
      const ms = global.SN_THEME_TOKENS ? global.SN_THEME_TOKENS.motionMs(VOLO_MS, document) : 0;
      if (art && ms > 0) vola(art, ms, a.da);
    }
  }
  function vola(art, ms, da) {
    const r = art.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const copia = art.cloneNode(true);
    copia.removeAttribute('id');
    copia.classList.add('dash-carta-in-volo');
    copia.setAttribute('aria-hidden', 'true');
    document.body.appendChild(copia);
    const z = global.SN_PUNTI_FINESTRA.zoom(copia);
    Object.assign(copia.style, { left: `${r.left / z}px`, top: `${r.top / z}px`, width: `${r.width / z}px`, height: `${r.height / z}px` });
    art.style.visibility = 'hidden';
    const fine = () => { copia.remove(); art.style.visibility = ''; };
    try {
      const anim = copia.animate([
        { transform: `translate(${(da.x - r.left) / z}px, ${(da.y - r.top) / z}px) scale(${da.w / r.width}, ${da.h / r.height})`, opacity: 0.85 },
        { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 },
      ], { duration: ms, easing: 'cubic-bezier(.2, .75, .25, 1)' });
      anim.onfinish = fine;
      anim.oncancel = fine;
    } catch (_) { fine(); }
  }
  async function caricaCornice() {
    const r = await d.send({ type: MSG.AVVISI_COLONNA_LEGGI });
    if (r && r.ok && Array.isArray(r.carte)) riceviCornice(r.carte, { senzaVolo: true });
  }
  // Riaperta o tornata in vista, la home non rifà i voli di prima.
  function riceviCornice(carte, { senzaVolo = false } = {}) {
    dati.cornice = (Array.isArray(carte) ? carte : []).filter((a) => a && a.id);
    if (senzaVolo) for (const a of dati.cornice) volate.add(a.id);
    const vivi = new Set(dati.cornice.map((a) => a.id));
    for (const id of assorbiti) if (!vivi.has(id)) assorbiti.delete(id);
    disegna();
    volaQui();
  }

  // L'ordine (urgenza di Filo, poi quello dell'utente) lo decide il modulo condiviso: la chat lo legge uguale.
  const PER_TIPO = {
    crediti: () => cartaCrediti(), timer: cartaTimer, sveglia: cartaTimer, download: cartaDownload,
    avviso: cartaAvviso, lavoro: cartaLavoro, cornice: cartaCornice,
    ascolto: (a) => global.SN_DASH_ASCOLTO.carta(a), posta: (x) => global.SN_DASH_POSTA.carta(x),
  };
  function datiSinistra() {
    return {
      timers: dati.timers, notifiche: dati.notifiche, downloads: dati.downloads, lavori: dati.lavori,
      crediti: !!suggerimentoCrediti(), chat: d.chatCorrente(), cornice: dati.cornice,
      ascolto: global.SN_DASH_ASCOLTO.dati(), posta: global.SN_DASH_POSTA.dati(),
    };
  }
  function carteSinistra() {
    programmaLavori();
    const voci = C.sinistra(datiSinistra(), layout);
    assorbi(new Set(voci.map((v) => v.chiave)));
    const volati = voci.filter((v) => v.tipo === 'cornice').map((v) => v.ref);
    return voci.map((v) => Object.assign(PER_TIPO[v.tipo](v.ref, volati), { fissa: !!v.fissa }));
  }

  // ===== Le carte di destra =====
  // Il clic chiede alla carta di adesso cosa fare: due documenti con lo stesso titolo che si scambiano di
  // posto non rifanno la carta, e il pulsante deve aprire quello che mostra.
  function voceLista({ testo, coda, codaSito, titolo, iconaEl }, art, i) {
    const li = el('li');
    const b = el('button', 'dash-carta-voce');
    b.type = 'button';
    if (iconaEl) b.appendChild(iconaEl);
    b.appendChild(el('span', 'dash-carta-voce-testo', testo));
    if (coda) b.appendChild(el('span', `dash-carta-voce-coda${codaSito ? ' sito' : ''}`, coda));
    b.title = titolo || testo;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const v = art._carta && art._carta.voci && art._carta.voci[i];
      if (v) { contaUso(art, 'clic'); v.fai(b); }
    });
    // Il tasto destro su un documento parla di quel documento; su «altri…» o «Mostra tutti» vale la carta.
    const menuVoce = (e, x, y) => {
      e.preventDefault();
      e.stopPropagation();
      contaUso(art, 'tasto_destro');
      const v = art._carta && art._carta.voci && art._carta.voci[i];
      if (!v || v.piano) { apriMenu(x, y, vociMenu(art), art); return; }
      const voci = [{ etichetta: `Apri «${v.testo}»`, fai: () => v.fai(b) }];
      if (v.filo) voci.push({ etichetta: 'Apri nel filo', fai: () => apriCartaNelFilo({ filo: v.filo }) });
      apriMenu(x, y, voci, b, v.spiegazione);
    };
    b.addEventListener('contextmenu', (e) => menuVoce(e, e.clientX, e.clientY));
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
      const r = b.getBoundingClientRect();
      menuVoce(e, r.left + 12, r.bottom);
    });
    li.appendChild(b);
    return li;
  }

  // Con una bozza nel campo della chat l'Editor nasce da lei (#2389); col campo vuoto si apre come sempre.
  function apriEditor() {
    if (d.editorDalCampo && d.editorDalCampo()) return;
    apri(URL_EDITOR);
  }

  function cartaEditor() {
    const e = dati.editor;
    const file = (e && e.file) || [];
    const voci = file.slice(0, VOCI_IN_CARTA).map((f) => {
      const coda = quando(f.modificato);
      return {
        testo: f.titolo, coda,
        fai: () => apri(`${URL_EDITOR}?file=${encodeURIComponent(f.id)}`),
        filo: `Il documento «${f.titolo}» è nell’Editor${coda ? ` (ultima modifica: ${coda})` : ''}.`,
      };
    });
    if (file.length > VOCI_IN_CARTA) voci.push({ testo: `altri ${file.length - VOCI_IN_CARTA} nell’Editor`, fai: () => apri(URL_EDITOR), piano: true });
    const titoli = file.slice(0, 3).map((f) => `«${f.titolo}»`).join(', ');
    return {
      stato: e ? (file.length ? plurale(file.length, 'documento', 'documenti') : 'nessun documento') : '…',
      voci,
      dettaglio: file.map((f) => { const q = quando(f.modificato); return `- «${f.titolo}»${q ? ` (ultima modifica: ${q})` : ''}`; }),
      principale: { etichetta: file.length ? 'Apri l’Editor' : 'Scrivi', fai: apriEditor },
      apri: apriEditor,
      filo: file.length
        ? `Nell’Editor hai ${plurale(file.length, 'documento', 'documenti')}${titoli ? `; gli ultimi: ${titoli}` : ''}.`
        : 'L’Editor è vuoto: quando vuoi, scriviamo qualcosa insieme.',
    };
  }

  // «Nuovo mazzo» porta a un mazzo nuovo, non alla libreria; un doppio clic non ne crea due.
  let creaMazzo = null;
  function nuovoMazzo() {
    if (creaMazzo) return creaMazzo;
    creaMazzo = d.send({ type: MSG.DECKS_CREATE }).then((r) => {
      apri(r && r.ok && r.deck ? `${URL_MAZZI}#/deck/${encodeURIComponent(r.deck.id)}` : URL_MAZZI);
      return caricaMazzi();
    }).catch(() => {}).finally(() => { creaMazzo = null; });
    return creaMazzo;
  }

  function cartaMazzi() {
    const m = dati.mazzi;
    const mazzi = (m || []).slice().sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
    const voci = mazzi.slice(0, VOCI_IN_CARTA).map((x) => {
      const coda = quando(x.updated_at);
      return {
        testo: x.nome || 'Mazzo', coda,
        fai: () => apri(`${URL_MAZZI}#/deck/${encodeURIComponent(x.id)}`),
        filo: `Il mazzo «${x.nome || 'Mazzo'}» è nei Mazzi${coda ? ` (ultima modifica: ${coda})` : ''}.`,
      };
    });
    if (mazzi.length > VOCI_IN_CARTA) voci.push({ testo: `altri ${mazzi.length - VOCI_IN_CARTA} nei Mazzi`, fai: () => apri(URL_MAZZI), piano: true });
    const nomi = mazzi.slice(0, 3).map((x) => `«${x.nome || 'Mazzo'}»`).join(', ');
    return {
      stato: m ? (mazzi.length ? plurale(mazzi.length, 'mazzo', 'mazzi') : 'nessun mazzo') : '…',
      voci,
      dettaglio: mazzi.map((x) => { const q = quando(x.updated_at); return `- «${x.nome || 'Mazzo'}»${q ? ` (ultima modifica: ${q})` : ''}`; }),
      principale: mazzi.length ? { etichetta: 'Apri i Mazzi', fai: () => apri(URL_MAZZI) } : { etichetta: 'Nuovo mazzo', fai: nuovoMazzo },
      apri: () => apri(URL_MAZZI),
      filo: mazzi.length ? `Hai ${plurale(mazzi.length, 'mazzo', 'mazzi')}${nomi ? `: ${nomi}` : ''}.` : 'Non hai ancora nessun mazzo.',
    };
  }

  // Chat pura (#1381): le conversazioni recenti; «Nuova conversazione» apre la pagina su una conversazione nuova.
  function cartaChatPura() {
    const r = dati.chatPura;
    const conv = (r || []).filter((c) => !c.eliminata);
    const titolo = (c) => (global.SN_CHAT_PURA ? global.SN_CHAT_PURA.titoloDi(c) : (c.titolo || c.primaDomanda)) || 'Conversazione vuota';
    const dataDi = (c) => (c.aggiornata ? new Date(c.aggiornata).toISOString() : '');
    const voci = conv.slice(0, VOCI_IN_CARTA).map((c) => {
      const coda = quando(dataDi(c));
      return {
        testo: titolo(c), coda,
        fai: () => apri(`${URL_CHAT_PURA}#${encodeURIComponent(c.id)}`),
        filo: `La conversazione «${titolo(c)}» è nella Chat pura${coda ? ` (ultima modifica: ${coda})` : ''}.`,
      };
    });
    if (conv.length > VOCI_IN_CARTA) voci.push({ testo: `altre ${conv.length - VOCI_IN_CARTA} nella Chat pura`, fai: () => apri(URL_CHAT_PURA), piano: true });
    const nomi = conv.slice(0, 3).map((c) => `«${titolo(c)}»`).join(', ');
    return {
      stato: r ? (conv.length ? plurale(conv.length, 'conversazione', 'conversazioni') : 'nessuna conversazione') : '…',
      voci,
      dettaglio: conv.map((c) => { const q = quando(dataDi(c)); return `- «${titolo(c)}»${q ? ` (ultima modifica: ${q})` : ''}`; }),
      principale: { etichetta: 'Nuova conversazione', fai: () => apri(`${URL_CHAT_PURA}#nuova`) },
      apri: () => apri(URL_CHAT_PURA),
      filo: conv.length ? `Nella Chat pura hai ${plurale(conv.length, 'conversazione', 'conversazioni')}${nomi ? `: ${nomi}` : ''}.` : 'La Chat pura è vuota.',
    };
  }

  const cartaSuggerimenti = () => global.SN_DASH_SUGGERIMENTI.carta({ el, dati, senzaChiave: !!suggerimentoCrediti(), disegna });

  function temaScuro(s) {
    const t = (s && s.theme) || 'system';
    if (t === 'system') return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches;
    return t === 'dark';
  }
  // Una pastiglia scrive solo il campo che cambia: il resto delle impostazioni non passa di qui.
  function pastiglie() {
    const s = dati.impostazioni || {};
    const scuro = temaScuro(s);
    // `voce`: il controllo che la cambia in Preferenze, dove porta il suo tasto destro (#2096). Nomi e ordine dal catalogo.
    const PER_ID = {
      tema: { voce: 'theme', acceso: scuro, scrivi: () => ({ theme: scuro ? 'light' : 'dark' }) },
      terminale: { voce: 'terminalEnabled', acceso: !!(s.terminal && s.terminal.enabled), scrivi: () => ({ terminal: { enabled: !(s.terminal && s.terminal.enabled) } }) },
      anteprima: { voce: 'tabPreviewEnabled', acceso: !(s.tabPreview && s.tabPreview.enabled === false), scrivi: () => ({ tabPreview: { enabled: !!(s.tabPreview && s.tabPreview.enabled === false) } }) },
    };
    return [...C.PASTIGLIE.map((p) => ({ etichetta: p.etichetta, ...PER_ID[p.id] })), ...pastiglieDelComputer()];
  }
  // Bluetooth, Wi-Fi e muto (#874.3): lo stato e il comando sono quelli dei riquadri delle voci, che li tengono.
  function pastiglieDelComputer() {
    const S = Sistema();
    if (!S || typeof S.interruttori !== 'function') return [];
    return S.interruttori().map((x) => ({ etichetta: C.INTERRUTTORI[x.cosa], sistema: x.cosa, acceso: x.acceso, inVolo: x.inVolo, fai: () => S.commuta(x.cosa) }));
  }
  const usaPastiglia = (p) => (p.fai ? p.fai() : scriviImpostazione(p.scrivi()));
  const statoPastiglia = (p) => (p.acceso == null ? 'non si sa' : p.acceso ? 'acceso' : 'spento');
  function cartaRapide() {
    const p = pastiglie();
    return {
      stato: null,
      pastiglie: p,
      principale: { etichetta: 'Preferenze', fai: () => apri(URL_PREFERENZE) },
      apri: () => apri(URL_PREFERENZE),
      filo: `Impostazioni rapide: ${p.map((x) => `${x.etichetta.toLowerCase()} ${statoPastiglia(x)}`).join(', ')}.`,
    };
  }

  // Scacchissimi (#1378): il gioco tiene la partita in corso da sé, e la riprende quando lo apri; la carta dice se ce
  // n'è una (#1378.1), così chi torna sa che il clic la riprende.
  function cartaScacchissimi() {
    const apriGioco = () => apri(URL_SCACCHISSIMI);
    const p = dati.scacchissimi;
    if (p) {
      const coda = Number.isFinite(p.aggiornata) ? quando(new Date(p.aggiornata).toISOString()) : '';
      const turni = p.turni ? plurale(p.turni, 'turno giocato', 'turni giocati') : 'appena iniziata';
      const dove = `contro ${p.avversario}, ${turni}${coda ? `, ultima mossa: ${coda}` : ''}`;
      // Nessuna voce: riaprirebbe la stessa partita, un secondo «Riprendi».
      return {
        stato: `partita contro ${p.avversario}${coda ? `, ${coda}` : ''}`,
        voci: [],
        dettaglio: [`- partita ${dove}`],
        principale: { etichetta: 'Riprendi', fai: apriGioco },
        apri: apriGioco,
        filo: `Hai una partita di Scacchissimi da riprendere, ${dove}: «Riprendi» la apre dov'eri.`,
      };
    }
    return {
      stato: 'scacchi con insetti e robot',
      voci: [],
      dettaglio: [],
      principale: { etichetta: 'Gioca', fai: apriGioco },
      apri: apriGioco,
      filo: 'Scacchissimi è il gioco di scacchi con insetti e robot che c’è in Filo: si gioca anche senza rete, contro un’altra persona, contro l’AI del gioco o contro un modello.',
    };
  }

  const COSTRUTTORI = {
    editor: cartaEditor, mazzi: cartaMazzi, suggerimenti: cartaSuggerimenti, rapide: cartaRapide, chatPura: cartaChatPura,
    scacchissimi: cartaScacchissimi,
  };

  // La carta di una funzione in pausa non c'è, né a destra né fra le tolte: la disposizione salvata resta com'è.
  const inPausa = (id) => id === 'mazzi' && !dati.aperte.mazzi;
  // Con la Bacheca in pausa l'app porta alle sole segnalazioni dell'utente, che restano sue. Il nome corto sta nella cella.
  const appVisibili = () => C.APP.map((a) => (a.id === 'bacheca' && !dati.aperte.bacheca ? C.SEGNALAZIONI : a));

  function carteDestra() {
    return ((layout && layout.destra) || []).filter((id) => !inPausa(id)).map((id) => {
      const def = C.carta(id);
      const corpo = COSTRUTTORI[id]();
      return {
        chiave: id, tipo: id, icona: def.icona, titolo: def.titolo, ...corpo,
        togli: () => muovi({ tipo: 'togli', carta: id }), etichettaTogli: 'Togli dalla home',
        sposta: true,
      };
    });
  }

  // ===== Il contratto unico: titolo, stato, un'azione principale, «apri nel filo» =====
  // Una carta si rifà solo se cambia la sua forma; se cambia solo il testo dello stato si scrive quello, così
  // un clic che cade mentre il conto alla rovescia avanza resta sul suo pulsante.
  function forma(c) {
    return JSON.stringify([c.tipo, c.titolo, c.suona, c.fissa, c.grande, c.lungo, c.avanza != null,
      c.principale && c.principale.etichetta, c.principale && c.principale.forte, c.secondaria && c.secondaria.etichetta,
      (c.voci || []).map((v) => [v.testo, v.coda, v.titolo]), (c.pastiglie || []).map((p) => [p.etichetta, p.acceso, !!p.inVolo]), c.stato == null, !!c.inCorso]);
  }

  function costruisci(c, colonna) {
    const art = el('article', 'dash-carta');
    art.dataset.chiave = c.chiave;
    art.dataset.tipo = c.tipo;
    art.dataset.colonna = colonna;
    if (c.suona) art.dataset.suona = '1';
    if (c.fissa) art.dataset.fissa = '1';
    art.tabIndex = 0;
    art.draggable = true;
    art.setAttribute('aria-label', c.titolo);

    const testa = el('div', 'dash-carta-testa');
    testa.appendChild(icona(c.icona));
    global.SN_MOTO.inCorso(testa, !!c.inCorso);
    const tit = el('span', 'dash-carta-tit', c.titolo);
    tit.title = c.titolo;
    testa.appendChild(tit);
    art.appendChild(testa);
    const mani = el('div', 'dash-carta-mani');
    const filo = el('button', 'dash-carta-filo', 'apri nel filo');
    filo.type = 'button';
    filo.title = 'Apri nel filo';
    filo.addEventListener('click', (e) => { e.stopPropagation(); contaUso(art, 'clic'); apriNelFilo(art); });
    mani.appendChild(filo);
    if (c.togli) {
      const x = el('button', 'dash-carta-togli', '\u00D7');
      x.type = 'button';
      x.title = c.etichettaTogli || 'Togli';
      x.setAttribute('aria-label', x.title);
      x.addEventListener('click', (e) => { e.stopPropagation(); art._carta.togli(); });
      mani.appendChild(x);
    }
    art.appendChild(mani);

    if (c.stato != null) {
      const st = el('div', `dash-carta-stato${c.grande ? ' grande' : ''}${c.lungo ? ' lungo' : ''}`, c.stato);
      // Uno stato lungo si accorcia a qualche riga: intero sta al passaggio del puntatore, e nel filo.
      if (!c.grande) st.title = c.hover || c.stato;
      st.classList.toggle('porta', !!c.apriStato);
      st.addEventListener('click', (e) => {
        if (!art._carta.apriStato) return;
        e.stopPropagation();
        contaUso(art, 'clic');
        art._carta.apriStato();
      });
      art.appendChild(st);
    }
    if (c.avanza != null) {
      const bar = el('div', 'dash-carta-avanza');
      const i = el('i');
      bar.appendChild(i);
      art.appendChild(bar);
    }
    if (c.voci && c.voci.length) {
      const ul = el('ul', 'dash-carta-voci');
      c.voci.forEach((v, i) => {
        const li = voceLista(v, art, i);
        if (v.piano) li.firstChild.classList.add('piano');
        ul.appendChild(li);
      });
      art.appendChild(ul);
    }
    if (c.pastiglie) {
      const riga = el('div', 'dash-carta-pastiglie');
      c.pastiglie.forEach((p, i) => {
        const b = el('button', `dash-pastiglia${p.acceso ? ' acceso' : ''}`, p.etichetta);
        b.type = 'button';
        if (p.sistema) b.dataset.sistema = p.sistema;
        b.setAttribute('aria-pressed', p.acceso == null ? 'mixed' : p.acceso ? 'true' : 'false');
        if (p.inVolo) b.setAttribute('aria-busy', 'true');
        b.title = `${p.etichetta}: ${statoPastiglia(p)}`;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const cur = art._carta.pastiglie && art._carta.pastiglie[i];
          if (cur) { contaUso(art, 'clic'); usaPastiglia(cur); }
        });
        riga.appendChild(b);
      });
      art.appendChild(riga);
    }
    if (c.principale || c.secondaria) {
      const piede = el('div', 'dash-carta-piede');
      for (const [a, cls] of [[c.principale, 'principale'], [c.secondaria, 'secondaria']]) {
        if (!a) continue;
        const b = el('button', `dash-carta-az ${cls}${a.forte ? ' forte' : ''}`, a.etichetta);
        b.type = 'button';
        if (a.titolo) b.title = a.titolo;
        b.addEventListener('click', (e) => { e.stopPropagation(); const cur = art._carta[cls]; if (cur) { contaUso(art, 'clic'); cur.fai(b); } });
        piede.appendChild(b);
      }
      art.appendChild(piede);
    }

    art.addEventListener('click', () => { contaUso(art, 'clic'); usaCarta(art); });
    art.addEventListener('keydown', (e) => {
      if (e.target !== art) return;
      if (e.key === 'Enter') { e.preventDefault(); contaUso(art, 'invio'); usaCarta(art); }
      else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        contaUso(art, 'tasto_destro');
        const r = art.getBoundingClientRect();
        apriMenu(r.left + 12, r.top + 28, vociMenu(art), art);
      } else if (e.key === 'Delete' && art._carta.togli) { e.preventDefault(); art._carta.togli(); }
    });
    art.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      contaUso(art, 'tasto_destro');
      // Su una pastiglia il menu è suo (#2096): accenderla o spegnerla, e la sua voce in Preferenze.
      const pas = e.target && e.target.closest ? e.target.closest('.dash-pastiglia') : null;
      const i = pas ? [...pas.parentElement.children].indexOf(pas) : -1;
      const p = i >= 0 && art._carta.pastiglie ? art._carta.pastiglie[i] : null;
      apriMenu(e.clientX, e.clientY, p ? vociPastiglia(p) : vociMenu(art), p ? pas : art);
    });
    agganciaTrascinamento(art);
    return art;
  }

  function aggiornaTesti(art, c) {
    const st = art.querySelector('.dash-carta-stato');
    if (st) {
      if (st.textContent !== c.stato) st.textContent = c.stato;
      if (!c.grande) st.title = c.hover || c.stato;
      st.classList.toggle('porta', !!c.apriStato);
    }
    const i = art.querySelector('.dash-carta-avanza > i');
    if (i) {
      const ind = c.avanza < 0;
      i.parentNode.classList.toggle('indeterminato', ind);
      i.parentNode.classList.toggle('quieta', !!c.quieta);
      i.style.width = ind ? '' : `${c.avanza}%`;
    }
  }

  function disegnaColonna(host, carte, colonna) {
    const presenti = new Map([...host.querySelectorAll(':scope > .dash-carta')].map((n) => [n.dataset.chiave, n]));
    const ordine = [];
    for (const c of carte) {
      let art = presenti.get(c.chiave);
      const f = forma(c);
      if (!art || art._forma !== f) {
        const nuovo = costruisci(c, colonna);
        if (art) art.replaceWith(nuovo);
        art = nuovo;
        art._forma = f;
      }
      art._carta = c;
      aggiornaTesti(art, c);
      presenti.delete(c.chiave);
      ordine.push(art);
    }
    for (const vecchia of presenti.values()) vecchia.remove();
    ordine.forEach((art, i) => { if (host.children[i] !== art) host.insertBefore(art, host.children[i] || null); });
  }

  // ===== La griglia delle app (#2372, #2781): tasti, voci del computer e carte tolte, ognuno nel suo posto =====
  // Si rifà solo quando cambia quello che mostra: il conto alla rovescia ridisegna la home ogni secondo.
  // Il «+» sta nell'ultimo posto e tiene quello che l'utente ci ha messo, le voci del computer nascoste e le carte di
  // sinistra nascoste: ognuno si rimette da solo.
  const ICONA_SINISTRA = { crediti: 'hourglass', download: 'download', lavoro: 'sparkles', timer: 'timer', sveglia: 'alarm', avviso: 'bell', ascolto: 'volume', posta: 'mailOpen' };
  let formaAltro = '';
  let fuoriAperto = false;
  const Sistema = () => global.SN_DASH_SISTEMA;
  // I collegamenti dell'utente, siti e programmi (#2711): voci, icone e mosse in dashboard-barra-siti.js.
  const Coll = () => global.SN_DASH_BARRA_SITI;
  const Tocco = () => global.SN_DOPPIO_TOCCO;
  const letteraDi = (id) => (Tocco() ? Tocco().diTasto(dati.impostazioni && dati.impostazioni.doppioTocco, id) : null);
  // Il tasto come si vede: la Bacheca in pausa porta alle Segnalazioni.
  function tastoVisto(id) {
    if (id === 'bacheca' && !dati.aperte.bacheca) return { ...C.tasto(id), ...C.SEGNALAZIONI, nomi: [] };
    return C.tasto(id);
  }
  // Clic e Invio su un tasto, ovunque stia (colonna, «+», doppio tocco).
  function usaTasto(id, ancora) {
    const t = tastoVisto(id);
    if (!t) return;
    if (id === 'cerca') { if (d.apriRicerca) d.apriRicerca(); return; }
    if (t.url) { apri(t.url); return; }
    if (t.comando) {
      // Il menu della shell si apre sotto il tasto, ovunque l'utente l'abbia messo (#1491).
      // Dal «+» chiuso o dal doppio tocco il tasto non si vede: il menu si apre sotto il «+».
      const visto = (n) => { const r = n && n.isConnected ? n.getBoundingClientRect() : null; return r && r.width ? r : null; };
      const r = visto(ancora) || visto(altroEl && altroEl.querySelector('#altroPiu'));
      d.send({ type: MSG.SHELL_ACTION, command: t.comando, ...(r ? { anchor: { x: r.left, y: r.bottom } } : {}) });
    }
  }
  const etichettaUso = (t) => (t.id === 'cerca' ? 'Cerca nel filo' : t.comando ? t.titolo : `Apri ${t.titolo}`);

  // L'app di un posto come si vede adesso, o null se non si vede (una carta in pausa, una voce del computer senza dato o
  // nascosta): il suo posto resta vuoto.
  function appDi(id) {
    if (C.collegamento(id)) {
      const v = Coll() && Coll().voce(id);
      return v ? { id, titolo: v.nome, collegamento: v } : null;
    }
    if (C.voceSistema(id)) return Sistema() && Sistema().mostrata(id) ? { ...C.voceSistema(id), sistema: true } : null;
    if (C.tasto(id)) return { ...tastoVisto(id), tasto: true };
    if (C.carta(id) && !inPausa(id)) return { ...C.carta(id), tolta: true, carta: true };
    return null;
  }
  // Fuori vista, «rimetti» la riporta fra le app, nel primo posto libero; una carta di sinistra torna nella sua colonna.
  // Una voce del computer si mostra anche con la sua impostazione.
  function rimettiInVista(v) {
    if (v.sinistra) return muovi({ tipo: 'mostra', chiave: v.id });
    const mossa = { tipo: v.sistema ? 'aggiungi' : 'sposta', carta: v.id };
    const { errore } = C.applica(layout || C.predefinita(), mossa);
    if (errore) { avviso(errore.charAt(0).toUpperCase() + errore.slice(1)); return Promise.resolve(false); }
    const fatta = muovi(mossa);
    if (v.sistema && Sistema().visibili()[v.id] === false) Sistema().imposta(v.id, true);
    return fatta;
  }
  const rimettiCarta = (v) => muovi({ tipo: 'aggiungi', carta: v.id });
  // Una carta tolta (o una di sinistra nascosta) torna carta; un tasto o una voce del computer torna fra le app.
  const rimettiNome = (v) => (v.tasto || v.sistema || v.collegamento ? 'Rimetti in vista' : 'Rimetti nella home');
  const rimettiDefault = (v) => (v.carta ? rimettiCarta(v) : rimettiInVista(v));

  // Chi si prende: dalla griglia (`tasti`), dal «+» aperto (`altro`) o una carta di destra (`destra`). I posti della
  // griglia si vedono, leggeri, solo mentre si porta qualcosa che ci può andare.
  function prendi(p) {
    presa = p;
    trascinando = true;
    p.el.classList.add('presa');
    if (entraInGriglia()) altroEl.classList.add('trascina');
  }
  const entraInGriglia = () => !!presa && (presa.colonna === 'tasti' || presa.colonna === 'destra' || (presa.colonna === 'altro' && !presa.sinistra));

  function voceAltro(v, dove, posto) {
    const cella = el('div', 'dash-altro-cella');
    if (posto != null) cella.dataset.cella = String(posto);
    const b = el('button', 'dash-altro-app');
    b.type = 'button';
    b.dataset.id = v.id;
    if (v.tolta) b.dataset.tolta = '1';
    if (v.tasto) b.dataset.tasto = '1';
    const coll = v.collegamento || null;
    let ic;
    if (coll) {
      b.dataset.collegamento = coll.tipo;
      ic = el('span', 'dash-carta-ico dash-collegamento-icona');
      ic.setAttribute('aria-hidden', 'true');
      Coll().iconaIn(coll, ic);
    } else ic = icona(v.icona, 20);
    b.appendChild(ic);
    b.appendChild(el('span', 'dash-altro-nome', v.titolo));
    const l = v.tasto || v.url ? letteraDi(v.id) : null;
    const uso = v.tasto ? etichettaUso(v) : v.url ? `Apri ${v.titolo}` : rimettiNome(v);
    // Un collegamento dice dove porta: il suo indirizzo, o il programma che parte.
    b.title = coll ? `${coll.nome}\n${coll.tipo === 'app' ? coll.percorso : coll.url}` : l ? `${uso} · ${l.lettera}${l.lettera}` : uso;
    b.setAttribute('aria-label', v.titolo);
    const rimetti = () => rimettiDefault(v);
    b.addEventListener('click', () => {
      contaGesto('carta_home', { carta: v.id, colonna: 'altro', come: 'clic' });
      if (coll) Coll().apri(coll);
      else if (v.tasto) usaTasto(v.id, b);
      else if (v.url) apri(v.url);
      else rimetti();
    });
    if (coll) b.addEventListener('auxclick', (e) => { if (e.button === 1) Coll().apri(coll); });
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      contaGesto('carta_home', { carta: v.id, colonna: 'altro', come: 'tasto_destro' });
      apriMenu(e.clientX, e.clientY, vociAltro(v, dove, b), b);
    });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const r = b.getBoundingClientRect();
        apriMenu(r.left + 12, r.bottom, vociAltro(v, dove, b), b);
      } else if (e.key === 'Delete' && dove === 'vista') { e.preventDefault(); muovi({ tipo: 'togli', carta: v.id }); }
    });
    cella.appendChild(b);
    b.draggable = true;
    b.addEventListener('dragstart', (e) => {
      chiudiMenu();
      prendi({ chiave: v.id, colonna: dove === 'vista' ? 'tasti' : 'altro', sinistra: !!v.sinistra, tasto: !!v.tasto, carta: !!v.carta, sistema: !!v.sistema, el: b });
      e.dataTransfer.effectAllowed = coll ? 'copyMove' : 'move';
      e.dataTransfer.setData('application/x-filo-carta', v.id);
      // Un collegamento portato nella chat o in un altro posto porta il suo indirizzo.
      e.dataTransfer.setData('text/plain', coll ? (coll.tipo === 'app' ? coll.percorso : coll.url) : v.titolo);
      if (coll && coll.tipo === 'sito') e.dataTransfer.setData('text/uri-list', coll.url);
      global.SN_GESTI?.marca(e.dataTransfer, 'carta_home');
    });
    b.addEventListener('dragend', (e) => { contaFine(e); fineTrascinamento(); });
    if (dove === 'fuori') {
      const piu = el('button', 'dash-altro-rimetti', '+');
      piu.type = 'button';
      piu.title = rimettiNome(v);
      piu.setAttribute('aria-label', `Rimetti ${v.titolo} ${v.tasto || v.sistema || v.collegamento ? 'in vista' : 'nella home'}`);
      piu.addEventListener('click', (e) => { e.stopPropagation(); rimetti(); });
      cella.appendChild(piu);
    }
    if (v.id === 'profilo' && d.decoraProfilo) d.decoraProfilo(b, ic);
    return cella;
  }

  // Una voce del computer nel suo posto: il nodo è di dashboard-sistema.js (clic, riquadro, trascinamento in chat), qui
  // si aggiunge solo lo spostamento nella griglia.
  function cellaSistema(v, posto) {
    const cella = el('div', 'dash-altro-cella');
    cella.dataset.cella = String(posto);
    const nodo = Sistema().voce(v.id);
    cella.appendChild(nodo);
    cella.addEventListener('dragstart', (e) => {
      if (e.target !== nodo || e.defaultPrevented) return;
      chiudiMenu();
      prendi({ chiave: v.id, colonna: 'tasti', sistema: true, el: nodo });
      // Il riquadro la offre da copiare in chat; qui si può anche spostare.
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('application/x-filo-carta', v.id);
    });
    cella.addEventListener('dragend', () => fineTrascinamento());
    return cella;
  }

  // Un collegamento ha in più le voci sue (aprirlo, rinominarlo, copiarne l'indirizzo, eliminarlo): le mosse nella
  // griglia sono le stesse di ogni app. Eliminato e rimesso dall'avviso, torna nel posto che aveva.
  function vociAltro(v, dove, b) {
    const i = C.vista(layout || C.predefinita()).indexOf(v.id);
    const suoi = v.collegamento
      ? Coll().vociMenu(v.collegamento, b, (id) => muovi(i >= 0 ? { tipo: 'sposta', carta: id, cella: i } : { tipo: 'togli', carta: id }))
      : null;
    const menu = suoi ? [...suoi.prima] : [];
    if (!suoi && v.tasto) menu.push({ etichetta: etichettaUso(v), fai: () => usaTasto(v.id, b) });
    else if (!suoi && v.url) menu.push({ etichetta: `Apri ${v.titolo}`, fai: () => apri(v.url) });
    if (dove === 'vista') {
      if (i > 0) menu.push({ etichetta: 'Sposta prima', fai: () => muovi({ tipo: 'sposta', carta: v.id, verso: 'prima' }) });
      if (i >= 0 && i < C.CELLE - 1) menu.push({ etichetta: 'Sposta dopo', fai: () => muovi({ tipo: 'sposta', carta: v.id, verso: 'dopo' }) });
      if (v.carta) menu.push({ etichetta: 'Rimetti nella home', fai: () => rimettiCarta(v) });
      menu.push({ etichetta: 'Metti nel «+»', fai: () => muovi({ tipo: 'togli', carta: v.id }) });
    } else {
      menu.push({ etichetta: rimettiNome(v), fai: () => rimettiDefault(v) });
      // Una carta tolta può tornare anche fra le app, come icona.
      if (v.carta) menu.push({ etichetta: 'Rimetti fra le app', fai: () => rimettiInVista(v) });
    }
    const lettera = vociLettera(v.id, v.titolo);
    if (lettera.length) menu.push(null, ...lettera);
    if (suoi) menu.push(null, suoi.ultima);
    return menu;
  }

  // ===== Le lettere del doppio tocco, dal tasto destro di un tasto o di una carta =====
  function vociLettera(id, titolo) {
    if (!Tocco() || !C.prendeLettera(id)) return [];
    const l = letteraDi(id);
    if (!l) return [{ etichetta: 'Assegna una lettera', fai: () => aspettaLettera(id, titolo) }];
    return [
      { etichetta: `Cambia lettera (${l.lettera}${l.lettera})`, fai: () => aspettaLettera(id, titolo) },
      { etichetta: 'Togli la lettera', fai: () => scriviImpostazione({ doppioTocco: { lettere: Tocco().togli(dati.impostazioni && dati.impostazioni.doppioTocco, l.lettera).lettere } }) },
    ];
  }
  // La lettera si sceglie premendola: la prossima battuta, Esc o un clic altrove lasciano tutto com'era.
  let attesaLettera = null;
  function fineAttesaLettera() {
    if (!attesaLettera) return;
    global.removeEventListener('keydown', attesaLettera.tasto, true);
    global.removeEventListener('mousedown', attesaLettera.fine, true);
    global.removeEventListener('blur', attesaLettera.fine);
    attesaLettera = null;
  }
  function aspettaLettera(id, titolo) {
    fineAttesaLettera();
    avviso(`Premi la lettera per «${titolo}»`);
    const tasto = (e) => {
      if (['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      fineAttesaLettera();
      if (e.key === 'Escape') { avviso('Lettera non cambiata'); return; }
      const l = !e.ctrlKey && !e.metaKey && !e.altKey ? Tocco().lettera(e.key) : '';
      if (!l) { avviso('Serve una lettera: niente è cambiato'); return; }
      const r = Tocco().assegna(dati.impostazioni && dati.impostazioni.doppioTocco, l, { tasto: id });
      if (r.rifiuto) { avviso(r.rifiuto); return; }
      scriviImpostazione({ doppioTocco: { lettere: r.lettere } });
      avviso(Tocco().conPrima(`«${l}${l}» nella home: ${titolo}`, r));
    };
    attesaLettera = { tasto, fine: () => fineAttesaLettera() };
    global.addEventListener('keydown', tasto, true);
    // Il clic che ha scelto la voce del menu è già passato: il prossimo chiude l'attesa.
    setTimeout(() => {
      if (!attesaLettera || attesaLettera.tasto !== tasto) return;
      global.addEventListener('mousedown', attesaLettera.fine, true);
      global.addEventListener('blur', attesaLettera.fine);
    }, 0);
  }

  // Al primo incontro (#1661) della griglia si vedono solo le voci del computer: le altre app e il «+» tengono il posto,
  // invisibili.
  let ridotta = false;
  let gira = false;
  // Aperto, il pannello sale in vista nella colonna che scorre, ma non oltre il «+», che è la sua X (#2786.1).
  function apriFuori(aperto) {
    fuoriAperto = aperto;
    gira = true;
    disegnaAltro();
    const col = aperto && altroEl.closest('.dash-right');
    const pannello = col && altroEl.querySelector('#altroFuori');
    const piu = col && altroEl.querySelector('#altroPiu');
    if (!pannello || !piu) return;
    const c = col.getBoundingClientRect();
    const sotto = pannello.getBoundingClientRect().bottom + 8 - c.bottom;
    const di = Math.min(sotto, piu.getBoundingClientRect().top - c.top);
    if (di > 0) col.scrollBy({ top: di / global.SN_PUNTI_FINESTRA.zoom(col), behavior: scorrimento() });
  }
  function disegnaAltro() {
    const l = layout || C.predefinita();
    const celle = C.vista(l).map((id) => (id ? appDi(id) : null));
    const sinistre = C.nascosteSinistra(datiSinistra(), layout).map((v) => ({
      id: v.chiave, titolo: v.tipo === 'crediti' ? 'Uso di Filo' : v.titolo, icona: ICONA_SINISTRA[v.tipo] || 'bell',
      url: v.tipo === 'crediti' ? URL_CREDITI : null, tolta: true, sinistra: true,
    }));
    const nascoste = vociNelPiu();
    const fuori = [
      ...sinistre,
      ...l.riposti.map(appDi).filter(Boolean).map((v) => ({ ...v, tolta: true })),
      ...nascoste.map((id) => ({ ...C.voceSistema(id), sistema: true, tolta: true })),
    ];
    const lettere = JSON.stringify((dati.impostazioni && dati.impostazioni.doppioTocco && dati.impostazioni.doppioTocco.lettere) || []);
    const f = [ridotta, fuoriAperto, lettere, ...celle.map((v) => (v ? `${v.id}:${v.titolo}` : '')), '|', ...fuori.map((v) => `${v.id}:${v.titolo}`)].join(',');
    if (f === formaAltro && altroEl.childElementCount) return;
    formaAltro = f;
    const fuoco = document.activeElement && altroEl.contains(document.activeElement)
      ? { id: document.activeElement.dataset.id, piu: document.activeElement.id === 'altroPiu' } : null;
    altroEl.replaceChildren();
    const griglia = el('div', 'dash-altro-griglia vista');
    celle.forEach((v, i) => {
      if (v) {
        const c = v.sistema ? cellaSistema(v, i) : voceAltro(v, 'vista', i);
        if (ridotta && !v.sistema) c.classList.add('in-attesa');
        griglia.appendChild(c);
        return;
      }
      const vuota = el('div', 'dash-altro-cella vuota');
      vuota.dataset.cella = String(i);
      griglia.appendChild(vuota);
    });
    // Il «+» è fisso nell'ultimo posto: non si trascina e non si toglie.
    const cellaPiu = el('div', 'dash-altro-cella');
    if (ridotta) cellaPiu.classList.add('in-attesa');
    const piu = el('button', 'dash-altro-app dash-altro-piu');
    piu.type = 'button';
    piu.id = 'altroPiu';
    piu.draggable = false;
    piu.setAttribute('aria-expanded', fuoriAperto ? 'true' : 'false');
    piu.setAttribute('aria-controls', 'altroFuori');
    piu.setAttribute('aria-label', 'Fuori vista');
    piu.title = fuoriAperto ? 'Chiudi' : fuori.length ? `Fuori vista: ${fuori.map((v) => v.titolo).join(', ')}` : 'Fuori vista';
    if (gira) piu.classList.add('gira');
    gira = false;
    piu.appendChild(icona('plus', 20));
    piu.appendChild(el('span', 'dash-altro-nome', fuori.length ? String(fuori.length) : ' '));
    piu.addEventListener('click', () => apriFuori(!fuoriAperto));
    piu.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      apriMenu(e.clientX, e.clientY, [
        { etichetta: fuoriAperto ? 'Chiudi i tasti fuori vista' : 'Mostra i tasti fuori vista', fai: () => apriFuori(!fuoriAperto) },
        ...vociAggiungi(piu),
        ...vociDisposizione(),
      ], piu);
    });
    cellaPiu.appendChild(piu);
    griglia.appendChild(cellaPiu);
    altroEl.appendChild(griglia);
    const pannello = el('div', 'dash-altro-fuori');
    pannello.id = 'altroFuori';
    pannello.hidden = !fuoriAperto;
    if (fuori.length) {
      const g = el('div', 'dash-altro-griglia');
      for (const v of fuori) g.appendChild(voceAltro(v, 'fuori'));
      pannello.appendChild(g);
    } else pannello.appendChild(el('div', 'dash-altro-vuoto', 'niente fuori vista'));
    altroEl.appendChild(pannello);
    if (fuoco) {
      const n = fuoco.piu ? piu : altroEl.querySelector(`.dash-altro-app[data-id="${CSS.escape(fuoco.id || '')}"]`);
      if (n) n.focus({ preventScroll: true });
    }
  }

  const vociNelPiu = () => (Sistema() ? C.vociNelPiu(layout || C.predefinita(), Sistema().visibili()) : []);

  // Una voce del computer prende un posto quando il computer la dice, e quando smette di dirla non lascia un buco
  // (#2781.1, #2781.2): lo registra la disposizione, così la vede anche Filo. Senza una lettura non si sa niente.
  let collocando = false;
  function colloca() {
    if (collocando || !Sistema() || !Sistema().letta()) return false;
    const mossa = { tipo: 'colloca', voci: C.ID_SISTEMA.filter((id) => Sistema().mostrata(id)), assenti: C.ID_SISTEMA.filter((id) => !Sistema().dice(id)) };
    if (!C.applica(layout, mossa).cambiato) return false;
    collocando = true;
    muovi(mossa).finally(() => { collocando = false; });
    return true;
  }

  let trascinando = false;
  let daRidisegnare = false;
  function disegna() {
    if (!layout || !accadeEl) return;
    if (trascinando) { daRidisegnare = true; return; }
    // muovi ridisegna con la voce già al suo posto.
    if (colloca()) return;
    disegnaColonna(accadeEl, carteSinistra(), 'sinistra');
    disegnaColonna(tieniEl, carteDestra(), 'destra');
    ridotta = C.homeRidotta(primoIncontro, layout, !!suggerimentoCrediti());
    if (ridotta) fuoriAperto = false;
    disegnaAltro();
    tieniEl.hidden = ridotta;
    accadeEl.dataset.suona = dati.timers.some((t) => t.ringing) ? '1' : '0';
  }

  // ===== Menu del tasto destro =====
  function vociMenu(art) {
    const c = art._carta;
    // Un avviso volato ha il menu che aveva nell'angolo; in più solo quello che ogni carta della home sa fare.
    if (c.menu) return [...c.menu, null, { etichetta: 'Apri nel filo', fai: () => apriNelFilo(art) }];
    const voci = [];
    if (c.principale) voci.push({ ...c.principale, fai: () => c.principale.fai() });
    if (c.secondaria) voci.push({ ...c.secondaria, fai: () => c.secondaria.fai() });
    for (const v of c.altreVoci || []) voci.push(v);
    if (voci.length) voci.push(null);
    voci.push({ etichetta: 'Apri nel filo', fai: () => apriNelFilo(art) });
    const fratelli = mobili(art.parentNode);
    const at = fratelli.indexOf(art);
    if (at > 0) voci.push({ etichetta: 'Sposta su', fai: () => spostaCarta(art, -1) });
    if (at >= 0 && at < fratelli.length - 1) voci.push({ etichetta: 'Sposta giù', fai: () => spostaCarta(art, 1) });
    // La lettera del doppio tocco di una carta che apre un'app (#2372); «Togli» resta l'ultima voce.
    if (art.dataset.colonna === 'destra') voci.push(...vociLettera(art.dataset.chiave, c.titolo));
    if (c.togli) voci.push({ etichetta: c.etichettaTogli || 'Togli', fai: () => c.togli() });
    return voci;
  }
  // Il menu di una pastiglia delle Impostazioni rapide: le stesse cose del suo clic, più la sua voce in Preferenze.
  function vociPastiglia(p) {
    const voci = [{ etichetta: `${p.acceso ? 'Spegni' : 'Accendi'}: ${p.etichetta.toLowerCase()}`, fai: () => usaPastiglia(p) }];
    if (p.voce) voci.push({ etichetta: 'Apri la voce in Preferenze', fai: () => apri(`${URL_PREFERENZE}#${p.voce}`) });
    return voci;
  }

  let menuAperto = null;
  function chiudiMenu() {
    if (!menuAperto) return;
    const { nodo, primaDelMenu } = menuAperto;
    menuAperto = null;
    nodo.remove();
    document.removeEventListener('mousedown', fuoriDalMenu, true);
    document.removeEventListener('keydown', tastiMenu, true);
    global.removeEventListener('blur', chiudiMenu);
    global.removeEventListener('resize', chiudiMenu);
    if (primaDelMenu && primaDelMenu.isConnected) try { primaDelMenu.focus({ preventScroll: true }); } catch (_) {}
  }
  function fuoriDalMenu(e) { if (menuAperto && !menuAperto.nodo.contains(e.target)) chiudiMenu(); }
  function tastiMenu(e) {
    if (!menuAperto) return;
    const voci = [...menuAperto.nodo.querySelectorAll('.dash-menu-voce')];
    const at = voci.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); chiudiMenu(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); (voci[at + 1] || voci[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (voci[at - 1] || voci[voci.length - 1]).focus(); }
  }
  function apriMenu(x, y, voci, elemento, spiegazione = '') {
    chiudiMenu();
    if (!voci.length) return;
    // A icone come il tasto destro di Filo (#2555); il riquadro qui sotto dove il menu di Filo non c'è.
    const I = global.SN_MENU_ICONS;
    if (I && I.apriVoci && I.apriVoci({ x, y, elemento, spiegazione, voci: voci.filter(Boolean).map((v) => ({ label: v.etichetta, onClick: v.fai, verbo: v.verbo, icona: v.icona })) })) return;
    const nodo = el('div', 'dash-menu');
    nodo.setAttribute('role', 'menu');
    for (const v of voci) {
      if (!v) { nodo.appendChild(el('div', 'dash-menu-sep')); continue; }
      const b = el('button', 'dash-menu-voce', v.etichetta);
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.addEventListener('click', () => { chiudiMenu(); v.fai(); });
      nodo.appendChild(b);
    }
    document.body.appendChild(nodo);
    for (const b of nodo.querySelectorAll('.dash-menu-voce')) if (b.scrollWidth > b.clientWidth) b.title = b.textContent;
    global.SN_PUNTI_FINESTRA.posa(nodo, x, y);
    menuAperto = { nodo, primaDelMenu: document.activeElement };
    const prima = nodo.querySelector('.dash-menu-voce');
    if (prima) prima.focus({ preventScroll: true });
    // I tasti subito: nessun tasto ha aperto il menu, e in una scheda non in vista il timer può tardare un secondo.
    document.addEventListener('keydown', tastiMenu, true);
    setTimeout(() => {
      if (!menuAperto || menuAperto.nodo !== nodo) return;
      document.addEventListener('mousedown', fuoriDalMenu, true);
      global.addEventListener('blur', chiudiMenu);
      global.addEventListener('resize', chiudiMenu);
    }, 0);
  }

  // ===== Spostare, togliere, rimettere =====
  function muovi(mossa) {
    const prova = C.applica(layout, mossa);
    if (prova.errore) return Promise.resolve(false);
    const prima = layout;
    layout = prova.layout;
    disegna();
    // L'app a cui un'altra ha preso il posto in una griglia piena è nel «+»: senza l'avviso sembrerebbe sparita.
    const nelPiu = prova.spinte ? C.fraseNelPiu(prova.spinte.map((id) => (appDi(id) || { titolo: C.titoloDi(id) }).titolo)) : '';
    if (prova.cambiato && !mossa.layout && TORNATE[mossa.tipo]) avvisaTornate(mossa.tipo, prima, nelPiu);
    else if (nelPiu) avviso(nelPiu);
    return d.send({ type: MSG.CARTE_HOME_MODIFICA, mossa }).then((r) => {
      if (r && r.layout) { layout = C.normalizza(r.layout); disegna(); }
      return !!(r && r.ok);
    });
  }

  // Le mosse che cambiano tutta la disposizione (#2556.1): dicono cosa è successo e si annullano intere.
  const TORNATE = { ripristina: 'Le carte sono tornate alla disposizione di partenza.', riprendi: 'Le tue carte sono tornate al loro posto.' };
  function avvisaTornate(tipo, prima, nelPiu) {
    const poi = nelPiu ? ` ${nelPiu.charAt(0).toUpperCase()}${nelPiu.slice(1)}.` : '';
    avviso(TORNATE[tipo] + poi, { etichetta: 'Annulla', verbo: 'undo', fai: () => muovi({ tipo: 'riprendi', layout: prima }) });
  }
  function vociDisposizione() {
    const voci = [];
    if (layout && layout.daParte) voci.push({ etichetta: 'Rimetti le mie carte', fai: () => muovi({ tipo: 'riprendi' }) });
    if (layout && !C.diPartenza(layout)) voci.push({ etichetta: 'Disposizione di partenza', verbo: 'back', icona: 'apps', fai: () => muovi({ tipo: 'ripristina' }) });
    return voci;
  }

  // Le carte che si spostano e si scavalcano: non quelle che stanno in cima per regola (i Crediti, ciò che suona).
  function mobili(host) {
    return [...host.querySelectorAll(':scope > .dash-carta')].filter((n) => n.dataset.fissa !== '1');
  }
  // `prima`: la chiave davanti a cui va (null = in fondo).
  function ordinaColonna(colonna, chiave, prima) {
    if (colonna === 'destra') return muovi({ tipo: 'sposta', carta: chiave, prima });
    const chiavi = mobili(accadeEl).map((n) => n.dataset.chiave).filter((k) => k !== chiave);
    const at = prima == null ? -1 : chiavi.indexOf(prima);
    if (at < 0) chiavi.push(chiave); else chiavi.splice(at, 0, chiave);
    // `chiave`: la carta spostata, per i contatori (#1471); la mossa la ignora.
    return muovi({ tipo: 'ordina-sinistra', ordine: chiavi, chiave });
  }
  function spostaCarta(art, passo) {
    const fratelli = mobili(art.parentNode);
    const at = fratelli.indexOf(art);
    const prima = passo < 0 ? fratelli[at - 1] : fratelli[at + 2];
    ordinaColonna(art.dataset.colonna, art.dataset.chiave, prima ? prima.dataset.chiave : null)
      .then(() => { const n = art.parentNode && art.parentNode.querySelector(`:scope > [data-chiave="${CSS.escape(art.dataset.chiave)}"]`); if (n) n.focus({ preventScroll: true }); });
  }

  // #870.1 — quello che una carta dice per intero, per la chat in cui la si trascina: lo stato, il riassunto e quello
  // che solo lei elenca (tutti i documenti dell'Editor, l'ora in cui scade un timer).
  function contenutoCarta(c) {
    if (!c) return '';
    const righe = [];
    if (c.stato && c.stato !== '…') righe.push(`${c.titolo}: ${c.stato}`);
    if (c.filo) righe.push(c.filo);
    const dettaglio = Array.isArray(c.dettaglio) ? c.dettaglio : [];
    if (dettaglio.length) righe.push(...dettaglio);
    else for (const v of c.voci || []) if (v && v.testo && !v.piano) righe.push(`- ${v.testo}${v.coda ? ` (${v.coda})` : ''}`);
    return righe.join('\n');
  }
  // La carta com'è adesso: un timer trascinato un minuto fa arriva al modello col tempo di adesso. null se non c'è più.
  function riferimentoCarta(chiave) {
    const art = [...document.querySelectorAll('.dash-carta')].find((n) => n.dataset.chiave === String(chiave || ''));
    const c = art && art._carta;
    return c ? { titolo: c.titolo, testo: contenutoCarta(c) } : null;
  }

  let presa = null;
  function fineTrascinamento() {
    if (presa && presa.el) presa.el.classList.remove('presa');
    presa = null;
    for (const n of document.querySelectorAll('.sopra-prima, .sopra-dopo')) n.classList.remove('sopra-prima', 'sopra-dopo');
    if (altroEl) altroEl.classList.remove('bersaglio', 'trascina');
    for (const n of document.querySelectorAll('.dash-altro-piu.bersaglio, .dash-altro-cella.bersaglio')) n.classList.remove('bersaglio');
    trascinando = false;
    if (daRidisegnare) { daRidisegnare = false; disegna(); }
  }
  function agganciaTrascinamento(art) {
    art.addEventListener('dragstart', (e) => {
      if (e.target !== art) return;
      chiudiMenu();
      prendi({ chiave: art.dataset.chiave, colonna: art.dataset.colonna, el: art, fissa: art.dataset.fissa === '1' });
      const c = art._carta;
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('application/x-filo-carta', art.dataset.chiave);
      // #870.1 — in una chat di Filo arriva come riferimento, col contenuto intero; altrove quello che la carta dice.
      global.SN_TRASCINO_INTERNO?.parte(e.dataTransfer, 'riferimento', { titolo: c.titolo, testo: contenutoCarta(c), carta: art.dataset.chiave });
      e.dataTransfer.setData('text/plain', c.stato ? `${c.titolo}: ${c.stato}` : c.titolo);
      global.SN_GESTI?.marca(e.dataTransfer, 'carta_home');
    });
    art.addEventListener('dragend', (e) => { contaFine(e); fineTrascinamento(); });
  }
  // Dove va la carta lasciata qui. Sopra un'altra carta ne prende il posto, in qualunque punto la si lasci: chi
  // scende le passa sotto, chi sale o arriva da fuori le passa sopra. Fra due carte decide la metà più vicina.
  // `segno` e `dove`: la carta su cui si disegna la linea, e da che lato.
  function bersaglio(host, e) {
    const tutte = [...host.querySelectorAll(':scope > .dash-carta')];
    const carte = mobili(host).filter((n) => !presa || n !== presa.el);
    const sotto = carte.find((n) => { const r = n.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
    if (sotto) {
      const scende = presa && tutte.includes(presa.el) && tutte.indexOf(presa.el) < tutte.indexOf(sotto);
      if (scende) return { prima: carte[carte.indexOf(sotto) + 1] || null, segno: sotto, dove: 'dopo' };
      return { prima: sotto, segno: sotto, dove: 'prima' };
    }
    for (const n of carte) {
      const r = n.getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) return { prima: n, segno: n, dove: 'prima' };
    }
    const ultima = carte[carte.length - 1] || null;
    return { prima: null, segno: ultima, dove: 'dopo' };
  }
  function ammessa(host) {
    if (!presa) return false;
    const daAltro = presa.colonna === 'altro';
    // Una carta tolta torna carta dalla griglia o dal «+».
    if (host === tieniEl) return presa.colonna === 'destra' || ((daAltro || presa.colonna === 'tasti') && !!presa.carta);
    return host === accadeEl && ((presa.colonna === 'sinistra' && !presa.fissa) || (daAltro && presa.sinistra));
  }
  function agganciaColonna(host) {
    host.addEventListener('dragover', (e) => {
      if (!ammessa(host)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      for (const n of host.querySelectorAll('.sopra-prima, .sopra-dopo')) n.classList.remove('sopra-prima', 'sopra-dopo');
      const b = bersaglio(host, e);
      if (b.segno) b.segno.classList.add(b.dove === 'dopo' ? 'sopra-dopo' : 'sopra-prima');
    });
    host.addEventListener('dragleave', (e) => {
      if (host.contains(e.relatedTarget)) return;
      for (const n of host.querySelectorAll('.sopra-prima, .sopra-dopo')) n.classList.remove('sopra-prima', 'sopra-dopo');
    });
    host.addEventListener('drop', (e) => {
      if (!ammessa(host)) return;
      e.preventDefault();
      contaRilascio(e, 'colonna_home');
      const { chiave, colonna, sinistra } = presa;
      const b = bersaglio(host, e);
      const prima = b.prima ? b.prima.dataset.chiave : null;
      fineTrascinamento();
      if (colonna === 'altro' && sinistra) muovi({ tipo: 'mostra', chiave });
      else if (colonna === 'altro' || colonna === 'tasti') muovi({ tipo: 'aggiungi', carta: chiave, prima });
      else ordinaColonna(colonna, chiave, prima);
    });
  }
  // Il posto della griglia vista che contiene `nodo`: lo chiedono tutti i rilasci (app da dentro, indirizzi da fuori,
  // schede dalla fila), così uno stesso punto è lo stesso posto per tutti.
  function cellaSotto(nodo) {
    const c = nodo && nodo.closest ? nodo.closest('.dash-altro-griglia.vista > .dash-altro-cella[data-cella]') : null;
    return c ? { cella: Number(c.dataset.cella), el: c } : { cella: null, el: null };
  }
  // Un collegamento nuovo (#2711) entra nel primo posto libero, o nel posto `cella` in cui l'utente l'ha chiesto.
  function vociAggiungi(ancora, cella) {
    if (!Coll()) return [];
    return [{
      etichetta: 'Aggiungi sito…',
      fai: () => Coll().chiediSito(ancora, cella),
    }];
  }
  function agganciaAltro() {
    // Fuori da un'icona, il tasto destro sulla griglia aggiunge un sito (in quel posto, se è vuoto) o cambia tutta la
    // disposizione.
    altroEl.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.dash-altro-app, .dash-altro-rimetti')) return;
      e.preventDefault();
      const c = cellaSotto(e.target);
      const vuota = c.el && c.el.classList.contains('vuota') ? c : { cella: null, el: null };
      apriMenu(e.clientX, e.clientY, [
        ...vociAggiungi(vuota.el || altroEl.querySelector('#altroPiu'), vuota.cella),
        ...vociDisposizione(),
      ], vuota.el || altroEl);
    });
    // Un indirizzo, un collegamento o un programma portati da fuori diventano un'app: nel posto in cui li si lascia.
    altroEl.addEventListener('dragover', (e) => {
      if (presa || !Coll() || !Coll().accetta(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      for (const n of altroEl.querySelectorAll('.bersaglio')) n.classList.remove('bersaglio');
      altroEl.classList.add('trascina');
      (cellaSotto(e.target).el || altroEl).classList.add('bersaglio');
    });
    altroEl.addEventListener('drop', (e) => {
      if (presa || !Coll() || !Coll().accetta(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      const { cella } = cellaSotto(e.target);
      fineTrascinamento();
      Coll().aggiungiDa(e.dataTransfer, cella);
    });
    // Dove va quello che si lascia qui: sul «+» o fra quelli fuori vista lo si mette via; in un posto della griglia ci va,
    // vuoto o no (chi c'era prende il posto lasciato); una carta lasciata altrove qui va nel primo posto libero.
    const dove = (e) => {
      if (!presa) return null;
      const t = e.target && e.target.closest ? e.target : null;
      const nelPiu = t && (t.closest('.dash-altro-piu') || t.closest('#altroFuori'));
      if (nelPiu) return presa.colonna === 'destra' || presa.colonna === 'tasti' ? { via: true, el: altroEl.querySelector('#altroPiu') } : null;
      const sotto = cellaSotto(t);
      if (sotto.el && entraInGriglia()) return sotto;
      return presa.colonna === 'destra' ? { via: true, el: null } : null;
    };
    const pulisci = () => {
      for (const n of altroEl.querySelectorAll('.bersaglio')) n.classList.remove('bersaglio');
      altroEl.classList.remove('bersaglio');
      // I posti di un trascinamento da fuori si vedono finché è sopra la griglia.
      if (!presa) altroEl.classList.remove('trascina');
    };
    altroEl.addEventListener('dragover', (e) => {
      const b = dove(e);
      if (!b) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      pulisci();
      (b.el || altroEl).classList.add('bersaglio');
    });
    altroEl.addEventListener('dragleave', (e) => { if (!altroEl.contains(e.relatedTarget)) pulisci(); });
    altroEl.addEventListener('drop', (e) => {
      const b = dove(e);
      if (!b) return;
      e.preventDefault();
      contaRilascio(e, 'altro_home');
      const { chiave, colonna, sistema } = presa;
      fineTrascinamento();
      // Una voce del computer messa via si nasconde, e ripresa dal «+» si rimostra: la sua impostazione è una sola.
      if (b.via && sistema) Sistema().imposta(chiave, false);
      else if (b.via) muovi({ tipo: 'togli', carta: chiave, ...(b.el ? { nelPiu: true } : {}) });
      else if (colonna === 'destra') muovi({ tipo: 'togli', carta: chiave, cella: b.cella });
      else {
        if (sistema && colonna === 'altro') Sistema().imposta(chiave, true);
        muovi({ tipo: 'sposta', carta: chiave, cella: b.cella });
      }
    });
  }

  // Clic e Invio fanno la stessa cosa. A sinistra la carta è una conversazione che Filo ha cominciato: si apre nel
  // filo. La carta che tiene qualcosa (un'app a destra, l'audio in ascolto) apre quello.
  function usaCarta(art) {
    const c = art && art._carta;
    if (!c) return;
    if (c.apri) c.apri();
    else apriNelFilo(art);
  }

  // ===== «Apri nel filo» =====
  function apriNelFilo(art) {
    apriCartaNelFilo(art && art._carta);
  }
  function apriCartaNelFilo(c) {
    if (!c) return;
    Promise.resolve(d.apriNelFilo({ chat: c.chat || null, testo: c.filo || '', esterno: c.esterno || '' })).then((r) => {
      if (r === 'accoglienza') avviso('Prima finiamo di presentarci, poi la carta si apre nel filo.');
      else if (r === 'risponde') avviso('Filo sta ancora rispondendo: riprova fra un attimo.');
    });
  }

  function scriviImpostazione(parziale) {
    d.send({ type: MSG.UPDATE_SETTINGS, settings: parziale }).then((r) => {
      if (r && r.ok && r.settings) { dati.impostazioni = r.settings; disegna(); }
    });
  }

  // ===== Dati che la carta chiede da sé =====
  async function caricaLayout() {
    const giro = ++giroPrimo;
    const r = await d.send({ type: MSG.CARTE_HOME_GET });
    layout = C.normalizza(r && r.ok ? r.layout : null);
    if (giro === giroPrimo) primoIncontro = !!(r && r.ok && r.primoIncontro);
    disegna();
  }
  // Finisce con l'accoglienza e dipende da cosa manca a Filo per rispondere. La disposizione di questa risposta no:
  // può essere più vecchia di una mossa annunciata nel frattempo.
  async function caricaPrimoIncontro() {
    const giro = ++giroPrimo;
    const r = await d.send({ type: MSG.CARTE_HOME_GET });
    if (giro !== giroPrimo || !r || !r.ok || !!r.primoIncontro === primoIncontro) return;
    primoIncontro = !!r.primoIncontro;
    disegna();
  }
  async function caricaDownloads() {
    const r = await d.send({ type: MSG.DOWNLOADS_LIST });
    dati.downloads = (r && Array.isArray(r.items)) ? r.items : [];
    disegna();
  }
  async function caricaEditor() {
    const r = await d.send({ type: MSG.EDITOR_RECENTI });
    dati.editor = r && r.ok ? r : { totale: 0, file: [] };
    disegna();
  }
  async function caricaMazzi() {
    const r = await d.send({ type: MSG.DECKS_LIST });
    dati.mazzi = r && r.ok && Array.isArray(r.decks) ? r.decks : [];
    disegna();
  }
  async function caricaChatPura() {
    const r = await d.send({ type: MSG.CHAT_PURA_ELENCO });
    dati.chatPura = r && r.ok && Array.isArray(r.conversazioni) ? r.conversazioni : [];
    disegna();
  }
  async function caricaScacchissimi() {
    const r = await d.send({ type: MSG.SCACCHISSIMI_PARTITA_GET });
    dati.scacchissimi = r && r.ok && r.partita ? r.partita : null;
    disegna();
  }
  async function caricaLavori() {
    const r = await d.send({ type: MSG.LAVORI_IN_CORSO });
    dati.lavori = r && r.ok && Array.isArray(r.lavori) ? r.lavori : [];
    disegna();
  }
  async function caricaAperte(attendi = false) {
    const r = await d.send({ type: MSG.IN_PAUSA_STATO, attendi });
    if (!r || !r.ok) return;
    dati.aperte = { bacheca: !!(r.bacheca && r.bacheca.visible), mazzi: !!(r.mazzi && r.mazzi.visible) };
    disegna();
  }
  async function caricaImpostazioni() {
    try { dati.impostazioni = await global.SN_STORAGE.getSettings(); } catch (_) { dati.impostazioni = {}; }
    disegna();
  }
  let downloadsTimer = null;
  function ricaricaDownloadsPresto() {
    if (downloadsTimer) return;
    downloadsTimer = setTimeout(() => { downloadsTimer = null; caricaDownloads().catch(() => {}); }, 250);
  }
  // Una risposta che arriva a pezzi annuncia ogni modello che finisce: la carta si rilegge una volta sola.
  let chatPuraTimer = null;
  function ricaricaChatPuraPresto() {
    if (chatPuraTimer) return;
    chatPuraTimer = setTimeout(() => { chatPuraTimer = null; caricaChatPura().catch(() => {}); }, 400);
  }

  function init(deps) {
    d = deps;
    MSG = global.SN_MSG.MSG;
    C = global.SN_CARTE_HOME;
    accadeEl = deps.accadeEl;
    tieniEl = deps.tieniEl;
    altroEl = deps.altroEl;
    altroEl.style.setProperty('--dash-colonne', String(C.COLONNE));
    agganciaColonna(accadeEl);
    agganciaColonna(tieniEl);
    agganciaAltro();
    // Una voce del computer che arriva (la prima lettura) o che l'utente nasconde cambia i posti pieni della griglia.
    if (Sistema()) Sistema().quandoCambia(() => disegna(), vociNelPiu);
    // Bluetooth, Wi-Fi e muto cambiati da un riquadro, dalla chat o dal computer: le Impostazioni rapide li seguono.
    if (Sistema() && Sistema().quandoInterruttori) Sistema().quandoInterruttori(() => disegna());
    // Un collegamento aggiunto, rinominato o eliminato: la griglia lo mostra com'è.
    if (Coll()) Coll().alCambio(() => { formaAltro = ''; disegna(); });
    const Ascolto = global.SN_DASH_ASCOLTO;
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === MSG.LETTORE_AUDIO_ASCOLTO_CAMBIATO) Ascolto.ricevi(msg.ascolto);
      else if (msg.type === MSG.POSTA_CAMBIATA) global.SN_DASH_POSTA.carica();
      else if (msg.type === MSG.CARTE_HOME_CAMBIATE && msg.layout) {
        layout = C.normalizza(msg.layout);
        disegna();
        // Chiesta a parole: la stessa strada per tornare indietro del tasto destro.
        if (msg.tornate && TORNATE[msg.tornate.tipo] && document.visibilityState === 'visible') avvisaTornate(msg.tornate.tipo, msg.tornate.prima, '');
      }
      else if (msg.type === MSG.DOWNLOADS_UPDATED) ricaricaDownloadsPresto();
      else if (msg.type === MSG.LAVORI_CAMBIATI && Array.isArray(msg.lavori)) { dati.lavori = msg.lavori; disegna(); }
      else if (msg.type === MSG.AVVISI_COLONNA && Array.isArray(msg.carte)) riceviCornice(msg.carte);
      else if (msg.type === MSG.FILO_LIVE_UPDATED || msg.type === MSG.EDITOR_DOCUMENTI_CAMBIATI) caricaEditor().catch(() => {});
      else if (msg.type === MSG.CHAT_PURA_CAMBIATA) ricaricaChatPuraPresto();
      else if (msg.type === MSG.SCACCHISSIMI_PARTITA_CAMBIATA) { dati.scacchissimi = msg.partita || null; disegna(); }
      else if (msg.type === MSG.DATI_IMPORTATI) { caricaMazzi().catch(() => {}); caricaPrimoIncontro().catch(() => {}); }
      else if (msg.type === MSG.FILO_ONBOARDING_UPDATED || msg.type === MSG.FILO_READY_CHANGED) caricaPrimoIncontro().catch(() => {});
      else if (msg.type === MSG.SETTINGS_UPDATED && msg.settings) { dati.impostazioni = msg.settings; disegna(); }
      else if (msg.type === MSG.IN_PAUSA_CAMBIATO && Object.prototype.hasOwnProperty.call(dati.aperte, msg.nome)) {
        dati.aperte = { ...dati.aperte, [msg.nome]: msg.visible === true };
        disegna();
      } else if (msg.type === MSG.AUTH_CHANGED) caricaAperte(true).catch(() => {});
      else if (msg.type === MSG.TAB_IN_VISTA && msg.inVista) {
        caricaEditor().catch(() => {});
        caricaMazzi().catch(() => {});
        caricaChatPura().catch(() => {});
        caricaScacchissimi().catch(() => {});
        caricaDownloads().catch(() => {});
        caricaLavori().catch(() => {});
        Ascolto.carica().catch(() => {});
        global.SN_DASH_POSTA.carica();
        caricaAperte().catch(() => {});
        caricaPrimoIncontro().catch(() => {});
        // Tornata davanti: un avviso con la sua carta arrivato mentre era dietro adesso si fa notare.
        disegna();
      }
    });
    return Promise.all([caricaLayout(), caricaDownloads(), caricaEditor(), caricaMazzi(), caricaChatPura(), caricaScacchissimi(), caricaImpostazioni(), caricaLavori(),
      caricaAperte(true), caricaCornice(), Ascolto.carica(), global.SN_DASH_POSTA.carica()]).catch(() => {});
  }

  global.SN_DASH_CARTE = {
    init,
    riferimentoCarta,
    apriEditor: () => apri(URL_EDITOR),
    // Lo stesso menu e lo stesso avviso per le altre parti della home (i collegamenti, #1803).
    apriMenu,
    avviso,
    disegna: () => disegna(),
    cellaSotto,
    aperta: (nome) => dati.aperte[nome] === true,
    rimettiVoce: (id) => rimettiInVista({ id, sistema: true }),
    // Il doppio tocco (#2372): un tasto fa quello che fa il suo clic, una carta apre la sua app.
    usa(id) {
      const x = C.prendeLettera(id);
      if (!x) return false;
      if (C.tasto(id)) usaTasto(id, altroEl && altroEl.querySelector(`.dash-altro-app[data-id="${CSS.escape(id)}"]`));
      else apri(x.url);
      return true;
    },    setVive({ timers, notifiche }) {
      dati.timers = Array.isArray(timers) ? timers : [];
      dati.notifiche = Array.isArray(notifiche) ? notifiche : [];
      disegna();
    },
    setSuggerimenti(lista, { pronti = true } = {}) {
      dati.suggerimenti = Array.isArray(lista) ? lista : [];
      dati.suggerimentiPronti = pronti;
      disegna();
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
