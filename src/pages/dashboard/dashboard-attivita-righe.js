// Le righe del diario (dashboard-attivita.js): la riga di un'azione, l'esito di un comando, la traccia di un passo, e quale
// di queste racconta un'azione nel blocco di attività.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const { fmtActivityDuration } = global.SN_DASH_ATT_VERBI;

  let send = null;

  // Riga di attività: la stessa forma sia dentro il blocco del turno sia — per
  // chi disegna una risposta senza blocco (replay, altre superfici) — fra le
  // azioni della bolla. Tiene la classe della traccia (#376): non è un bottone
  // e non deve sembrarlo.
  // `cambi`: gli id degli eventi del filo che la riga racconta; il tasto destro e lo stato
  // «annullato» li leggono da lì (dashboard-cambi.js).
  // #2096 — una riga di volume, Bluetooth o Wi-Fi sa quale voce del riquadro di sistema riguarda e, dove si può, il
  // comando che la disfa: il tasto destro della riga li offre (src/pages/dashboard/dashboard-sistema.js).
  function segnaSistema(riga, a) {
    const tipo = a && String(a.type || '').toUpperCase();
    if (!riga || !['VOLUME', 'BLUETOOTH', 'WIFI', 'BATTERIA'].includes(tipo)) return;
    const o = a._output || {};
    const cosa = tipo.toLowerCase();
    let annulla = null;
    if (o.ok !== false && !o.gia && !Array.isArray(o.elenco) && !Array.isArray(o.nuovi)) {
      // #2396 — un abbinamento si disfa dimenticando il dispositivo.
      if (cosa === 'bluetooth' && o.abbinato && o.dispositivo) annulla = { cosa, dispositivo: o.dispositivo, ...(o.indirizzo ? { indirizzo: o.indirizzo } : {}), dimentica: true };
      // #2406 — un programma, un'uscita o il microfono: il ritorno lo sa chi ha fatto il cambio (audioComandi.js).
      else if (cosa === 'volume' && o.annulla) annulla = { cosa, ...o.annulla };
      else if (cosa === 'volume' && typeof o.prima === 'number' && o.prima !== o.volume) annulla = { cosa, livello: o.prima };
      else if (cosa === 'batteria') {
        const campo = o.letto ? '' : o.modalita ? 'modalita' : o.luminosita != null ? 'luminosita' : '';
        annulla = campo && o.prima && o.prima !== o[campo] ? { cosa, [campo]: o.prima } : null;
      }
      else if (typeof o.acceso === 'boolean') annulla = { cosa, acceso: !o.acceso };
      else if (cosa === 'bluetooth' && o.dispositivo && typeof o.collegato === 'boolean') annulla = { cosa, dispositivo: o.dispositivo, collega: !o.collegato };
    }
    riga._sistema = { voce: cosa === 'wifi' ? 'rete' : cosa, annulla };
  }

  // Il segno di una riga: `chiave` è un tipo d'azione o uno stato di SN_ACTION_ICONS, mai un disegno.
  function segnoRiga(chiave) {
    const ic = document.createElement('span');
    ic.className = 'dash-activity-row-icon';
    ic.setAttribute('aria-hidden', 'true');
    ic.dataset.icona = global.SN_ACTION_ICONS.nome(chiave);
    ic.innerHTML = global.SN_ACTION_ICONS.svg(chiave, 16);
    return ic;
  }

  function makeActivityRow(chiave, text, cambi = null, title = '') {
    const el = document.createElement('div');
    el.className = 'dash-action-step dash-activity-row';
    const ids = Array.isArray(cambi) ? cambi.filter(Boolean) : [];
    if (ids.length) el.dataset.cambi = ids.join(' ');
    if (title) el.title = title;
    const tx = document.createElement('span');
    if (Array.isArray(text)) conRiquadri(tx, text);
    else tx.textContent = String(text || '').trim();
    el.append(segnoRiga(chiave), tx);
    return el;
  }

  // Nella chat riaperta il testo di una trascrizione (#1815.1) e quello che ha scritto un comando (#4313) stanno chiusi
  // sotto la loro riga, come nel nodo in diretta. Una voce senza testo resta la sua riga.
  function rigaColTesto(riga, v) {
    if (!v.trascritto && !v.uscita) return riga;
    const el = document.createElement('details');
    el.className = 'dash-esito-trascritto';
    const testa = document.createElement('summary');
    testa.append(riga);
    const corpo = document.createElement('div');
    if (v.trascritto) {
      corpo.className = 'dash-activity-trascritto';
      corpo.textContent = v.trascritto;
    } else {
      if (!riga.title) testa.title = 'Cosa ha scritto il comando';
      corpo.className = 'dash-cmd-result';
      const pre = document.createElement('pre');
      pre.className = 'dash-cmd-output';
      pre.textContent = v.uscita;
      corpo.append(pre);
      mostraLaFine(pre);
    }
    el.append(testa, corpo);
    return el;
  }

  // Una riga a pezzi (SN_ESITO.primaRigaParti): le parole di Filo come testo, quello che non è suo nel suo riquadro,
  // riempito con textContent. Ricucito nella frase, il nome scelto dal modello si leggeva come parola di Filo (#592.25).
  // Il disegno sta col filo dell'attesa, che lo usa per i titoli dei nodi: uno solo.
  function conRiquadri(el, parti) {
    global.SN_FILO_ATTESA.scriviAPezzi(el, parti);
  }

  // Le parole del diario stanno in src/shared/righeAttivita.js: la chat riaperta le legge uguali (#1294).
  const RA = global.SN_RIGHE_ATTIVITA;
  const { rifiutataDallaRegola, esitoDiComando } = RA;
  const rigaAttivita = (a) => RA.riga(a);

  function activityRowFor(a) {
    const row = rigaAttivita(a);
    if (!row || row.failed) return row;
    const ids = (Array.isArray(a._cambi) ? a._cambi : []).map((c) => (typeof c === 'string' ? c : c && c.id)).filter(Boolean);
    return ids.length ? { ...row, cambi: ids } : row;
  }
  // Una riga o un esito di comando nel blocco di attività, per un'azione già
  // eseguita dal main. Ritorna true se l'azione è stata raccontata così (e
  // quindi non è un bottone). Serve sia in diretta (evento 'done' mentre il
  // turno lavora) sia a fine turno per le azioni arrivate senza evento.
  function tellActionInActivity(activity, a) {
    if (!activity || !a) return false;
    // Comando già eseguito (livello 1): il suo esito è un passo del lavoro e
    // va nella cronologia del blocco, non sotto la risposta. Se è stato
    // bloccato (terminale spento) resta in vista: è un problema da leggere.
    if (esitoDiComando(a)) {
      activity.addCommand(a._output, spiegazioneDi(a), a);
      return true;
    }
    const row = activityRowFor(a);
    if (row) {
      activity.addRow(row.tipo || a.type, row.icona, row.text, !!row.failed, row.cambi, a, row.title || '', row.parti || null);
      if (rifiutataDallaRegola(a) && activity.mostra) activity.mostra(a);
      const trascritto = global.SN_ESITO.testoTrascritto(a);
      if (trascritto && activity.trascritto) activity.trascritto(a._callId, trascritto, { intero: true });
      return true;
    }
    // Un link aperto resta un bottone sotto la risposta, ma il nodo del filo lo conta e lo nomina.
    if (activity.azioneSenzaRiga) activity.azioneSenzaRiga(a);
    return false;
  }

  // Cosa fa il comando a parole (#892): il main l'ha già ripulita, qui resta testo.
  function spiegazioneDi(a) {
    return a && typeof a.spiegazione === 'string' ? a.spiegazione.trim() : '';
  }

  const PREF_TERMINALE = 'filo://preferences/preferences.html#sec-terminal';

  // La prima volta che Filo propone o esegue un comando (#892): cosa succede e
  // dove si spegne. Disegnata, è detta: da qui il main non la allega più.
  function notaPrimaVolta() {
    Promise.resolve().then(() => global.SN_STORAGE.setRaw(global.SN_CONST.STORAGE_KEYS.FILO_TERMINALE_SPIEGATO, true)).catch(() => {});
    const nota = document.createElement('div');
    nota.className = 'dash-cmd-primavolta';
    nota.append('Per questo uso il terminale del computer: quello che legge parte subito, quello che cambia qualcosa te lo chiedo prima. Si spegne in ');
    const link = document.createElement('a');
    link.href = PREF_TERMINALE;
    link.textContent = 'Preferenze';
    link.title = 'Apri le Preferenze del terminale';
    link.addEventListener('click', (e) => {
      e.preventDefault();
      send({ type: MSG.OPEN_URL, url: PREF_TERMINALE, via: 'chat' });
    });
    nota.append(link, '.');
    return nota;
  }

  // Alla prima volta che si vede: dentro un passo chiuso non c'è ancora niente da scorrere.
  function mostraLaFine(pre) {
    new IntersectionObserver((viste, o) => {
      if (!viste.some((v) => v.isIntersecting)) return;
      pre.scrollTop = pre.scrollHeight;
      o.disconnect();
    }).observe(pre);
  }

  // Esito di un comando da terminale mostrato in chat (#146.6): cosa fa a
  // parole, la riga di comando + stdout/stderr in monospazio, con note per
  // uscita/timeout/troncamento, o l'avviso "modalità terminale disattivata".
  function renderCommandResult(out, spiegazione = '') {
    const wrap = document.createElement('div');
    wrap.className = 'dash-cmd-result';
    if (!out) return wrap;
    if (out.blocked === 'disabled') {
      // Chi non sa che quell'interruttore esiste non ha modo di capire perché
      // il comando non è partito: il riquadro lo dice e porta dov'è.
      wrap.classList.add('dash-cmd-blocked');
      const testo = document.createElement('div');
      testo.textContent = out.command
        ? `«${out.command}» non è partito: la modalità terminale è spenta, e finché lo è Filo non esegue comandi sul tuo computer.`
        : 'Il comando non è partito: la modalità terminale è spenta, e finché lo è Filo non esegue comandi sul tuo computer.';
      const apri = document.createElement('button');
      apri.type = 'button';
      apri.className = 'dash-action-btn dash-cmd-blocked-btn';
      apri.textContent = 'Apri Preferenze';
      apri.title = 'Preferenze → Modalità terminale';
      apri.addEventListener('click', () => send({ type: MSG.OPEN_URL, url: PREF_TERMINALE, via: 'chat' }));
      wrap.append(testo, apri);
      return wrap;
    }
    if (out.blocked === 'empty') {
      wrap.classList.add('dash-cmd-blocked');
      wrap.textContent = 'Comando vuoto.';
      return wrap;
    }
    if (spiegazione) {
      const cosa = document.createElement('div');
      cosa.className = 'dash-cmd-cosa';
      cosa.textContent = spiegazione;
      wrap.appendChild(cosa);
    }
    const cmdLine = document.createElement('div');
    cmdLine.className = 'dash-cmd-line';
    cmdLine.textContent = `$ ${out.command || ''}`;
    wrap.appendChild(cmdLine);
    const body = (out.stdout || '') + (out.stderr ? (out.stdout ? '\n' : '') + out.stderr : '');
    if (body.trim()) {
      const pre = document.createElement('pre');
      pre.className = 'dash-cmd-output';
      if (out.stderr && !out.stdout) pre.classList.add('dash-cmd-output-err');
      pre.textContent = body;
      wrap.appendChild(pre);
    } else {
      // Comando senza output (tipicamente un `cd`): non lasciare una scatola
      // vuota e invisibile — mostra SEMPRE una risposta. Per i cambi di
      // cartella diciamo dove sei finito ("sei in <percorso>"); per gli altri
      // comandi muti un neutro "(nessun output)".
      const empty = document.createElement('pre');
      empty.className = 'dash-cmd-output dash-cmd-output-empty';
      const isCd = /^\s*(cd|chdir)\b/i.test(out.command || '');
      empty.textContent = (isCd && out.cwd) ? `sei in ${out.cwd}` : '(nessun output)';
      wrap.appendChild(empty);
    }
    // Quanto manca di un'uscita tagliata lo dice il testo, nel punto del taglio.
    const notes = [];
    if (out.ancoraVivo) notes.push('Non sono riuscito a fermarlo: può essere ancora in corso');
    else if (out.fermato) notes.push(`Fermato dopo ${fmtActivityDuration(out.durationMs)}`);
    else if (out.timedOut) notes.push('Interrotto: ci metteva troppo');
    else if (typeof out.code === 'number' && out.code !== 0) notes.push('Non riuscito');
    // L'errore sta in fondo; e chi ha seguito il comando in diretta guardava già la fine.
    if (notes.length || out.durationMs > 3000) mostraLaFine(wrap.querySelector('.dash-cmd-output'));
    if (notes.length) {
      const note = document.createElement('div');
      note.className = 'dash-cmd-note';
      note.textContent = notes.join(' · ');
      wrap.appendChild(note);
    }
    return wrap;
  }

  // A che punto è un comando che gira (#4313): il tempo e l'ultima riga, o da quanto sta zitto.
  function aChePunto(vivo) {
    const tempo = fmtActivityDuration(vivo.ms);
    if (vivo.zittoDa) return [`${tempo} · Nessun segno da ${fmtActivityDuration(Math.floor(vivo.zittoDa / 60000) * 60000)}: può essere normale, o aspettare una risposta`];
    return vivo.ultima ? [`${tempo} · `, { citazione: vivo.ultima, nuda: true }] : [`Eseguo un comando · ${tempo}`];
  }

  // Il riquadro di un comando mentre gira: la stessa forma dell'esito, che alla fine prende il suo posto.
  function comandoInDiretta(comando) {
    const el = document.createElement('div');
    el.className = 'dash-cmd-result dash-cmd-vivo';
    const riga = document.createElement('div');
    riga.className = 'dash-cmd-line';
    riga.textContent = `$ ${comando || ''}`;
    const pre = document.createElement('pre');
    pre.className = 'dash-cmd-output dash-cmd-output-empty';
    pre.textContent = '(ancora niente)';
    el.append(riga, pre);
    return {
      el,
      aggiorna(vivo) {
        if (typeof vivo.coda !== 'string' || !vivo.coda.trim()) return;
        // Chi è risalito a leggere resta dov'è.
        const inFondo = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 24;
        pre.classList.remove('dash-cmd-output-empty');
        pre.textContent = vivo.coda;
        if (inFondo) pre.scrollTop = pre.scrollHeight;
      },
    };
  }

  // #376 — traccia di un PASSO INTERMEDIO (cerco sul web, leggo un file,
  // verifico cosa so fare). Racconta cosa sta facendo Filo, ma non è un bottone:
  // niente pill né bordo, così l'unica cosa cliccabile nella conversazione resta
  // il risultato vero (il link aperto). Prima queste tracce avevano la stessa
  // forma dei bottoni e l'utente ne contava due per una singola azione.
  function stepTrace(text) {
    const el = document.createElement('div');
    el.className = 'dash-action-step';
    el.textContent = String(text || '').trim();
    return el;
  }

  function init(deps) {
    send = deps.send;
  }

  global.SN_DASH_ATT_RIGHE = {
    init, segnaSistema, segnoRiga, makeActivityRow, rigaColTesto, conRiquadri, activityRowFor, tellActionInActivity, spiegazioneDi, notaPrimaVolta,
    renderCommandResult, aChePunto, comandoInDiretta, stepTrace,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
