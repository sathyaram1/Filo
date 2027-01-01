// Tutto ciò che Filo mostra sotto una risposta: qui la ripresa dopo le conferme, le azioni di una risposta, la chat
// riaperta e il contratto con la home, `SN_DASH_ATTIVITA`. Il resto sta nei pezzi accanto, dashboard-attivita-*.js.
// `create(container)` appende il blocco al contenitore che gli si dà e ritorna l'`activity` che il turno si passa.
(function (global) {
  'use strict';

  // Nell'ordine in cui si servono l'uno dell'altro; nelle pagine li caricano gli <script> prima di questo.
  const PEZZI = {
    SN_DASH_ATT_VERBI: './dashboard-attivita-verbi.js',
    SN_DASH_ATT_RIGHE: './dashboard-attivita-righe.js',
    SN_DASH_ATT_BLOCCO: './dashboard-attivita-blocco.js',
    SN_DASH_ATT_ESITI: './dashboard-attivita-esiti.js',
    SN_DASH_ATT_LEZIONI: './dashboard-attivita-lezioni.js',
    SN_DASH_ATT_RICORDI: './dashboard-attivita-ricordi.js',
    SN_DASH_ATT_FILE: './dashboard-attivita-file.js',
    SN_DASH_ATT_SALVATE: './dashboard-attivita-salvate.js',
    SN_DASH_ATT_SCHEDE: './dashboard-attivita-schede.js',
    SN_DASH_ATT_BOTTONI: './dashboard-attivita-bottoni.js',
  };
  if (typeof require === 'function') for (const [nome, file] of Object.entries(PEZZI)) if (!global[nome]) require(file);

  const { summarizeActivity } = global.SN_DASH_ATT_VERBI;
  const { segnaSistema, segnoRiga, makeActivityRow, rigaColTrascritto, conRiquadri, activityRowFor, tellActionInActivity, notaPrimaVolta, stepTrace } = global.SN_DASH_ATT_RIGHE;
  const { createActivity } = global.SN_DASH_ATT_BLOCCO;
  const { Conferme } = global.SN_DASH_ATT_ESITI;
  const Ricordi = global.SN_DASH_ATT_RICORDI;
  const { iconaDellaScheda } = global.SN_DASH_ATT_SALVATE;
  const { esitoRiordino, riordinaSchede } = global.SN_DASH_ATT_SCHEDE;
  const { bottoneApriComunque, bottoneChiudi, renderActionButton, unisciMuti } = global.SN_DASH_ATT_BOTTONI;
  const RA = global.SN_RIGHE_ATTIVITA;
  const { apribileComunque, esitoDiComando } = RA;

  // Dipendenze dalla pagina, riempite da init().
  let prosegui = () => {};
  // #778 — mentre i popup di una risposta si aprono in fila, la ripresa aspetta l'ultimo: un turno partito a metà
  // fila troverebbe le altre richieste ancora senza risposta, e le rifarebbe.
  // `chat`: la conversazione in cui è nato il bottone; la pagina riprende solo se è ancora quella a schermo (#1373).
  // `voci`: com'è andata ogni conferma della fila, che la ripresa porta al modello tutte insieme.
  let filaPopup = 0;
  let riprendiDopoFila = null;
  let vociDopoOk = [];
  // `gruppo`: i bottoni di conferma di una stessa risposta (#1685). Come negli harness di Anthropic, il lavoro riprende
  // quando ognuno ha avuto la sua risposta, con gli esiti di tutti; se sono stati solo no, non riprende.
  // Il no viaggia con la ripresa accanto agli OK, con le parole della conversazione salvata, ma da solo non la fa partire
  // (anche al bottone ridato di una chat riaperta): il modello va richiamato solo con un esito da portare (#1685.4).
  const azioneDellaVoce = new WeakMap();
  function proseguiQuandoLibero(chat = '', voce = null, gruppo = null, a = null) {
    const E = global.SN_ESITO;
    if (gruppo) {
      nelGruppo(gruppo, a, voce);
      if (gruppo.pendenti.size || !gruppo.voci.some((v) => !E.soloNo(v))) return;
      vociDopoOk.push(...gruppo.voci);
      gruppo.voci = [];
    } else if (voce && !E.soloNo(voce)) vociDopoOk.push(voce);
    else return;
    if (filaPopup > 0) riprendiDopoFila = { chat };
    else riprendiOra(chat);
  }
  function nelGruppo(gruppo, a, voce) {
    if (a) {
      gruppo.pendenti.delete(a);
      // Lo stesso bottone ripremuto (un no, poi un OK): conta l'ultima risposta.
      gruppo.voci = gruppo.voci.filter((v) => azioneDellaVoce.get(v) !== a);
    }
    if (voce) { gruppo.voci.push(voce); if (a) azioneDellaVoce.set(voce, a); }
  }
  // Le conferme di una risposta date in home diverse (#1685.2): riprende una home sola, quella che ha dato l'ultima.
  // Quale sia lo dice l'ordine in cui il main le annuncia, uguale per tutte: due risposte insieme non fanno due riprese,
  // né nessuna. `daSentire`: le risposte date qui e non ancora annunciate.
  function rispostaAltrove(gruppo, a, voce) {
    if (!gruppo) return;
    nelGruppo(gruppo, a, voce);
    if (!gruppo.pendenti.size && !gruppo.daSentire.size && gruppo.voci.some((v) => !global.SN_ESITO.soloNo(v))) gruppo.voci = [];
  }
  function rispostaSentita(gruppo, a, chat) {
    if (!gruppo || !gruppo.daSentire.delete(a)) return;
    if (!gruppo.pendenti.size && gruppo.voci.length) proseguiQuandoLibero(chat, null, gruppo);
  }
  const nuovoGruppo = () => ({ pendenti: new Set(), voci: [], daSentire: new Set(), muti: [] });
  // Le scritture nell'archivio delle risposte ai bottoni ancora in volo: la ripresa le aspetta, o il modello rilegge la
  // domanda «non ancora data» accanto all'esito che la chiude (#1685.4).
  const inScrittura = new Set();
  function riprendiOra(chat) {
    const voci = vociDopoOk;
    vociDopoOk = [];
    const attese = [...inScrittura];
    if (!attese.length) { prosegui(chat, voci); return; }
    Promise.allSettled(attese).then(() => prosegui(chat, voci));
  }
  function conAttesa(scrivi) {
    return (...args) => {
      let p;
      try { p = Promise.resolve(scrivi(...args)).catch(() => {}); } catch (_) { p = Promise.resolve(); }
      inScrittura.add(p);
      p.finally(() => inScrittura.delete(p));
      return p;
    };
  }

  function isType(a, t) {
    return a && String(a.type || '').toUpperCase() === t;
  }

  // Blocchi arrivati mentre il turno della loro azione era ancora in corso: li prende renderActions.
  const fermateInAttesa = new Map();

  function segnaFermata(a, { host, reason, url }) {
    a._executed = false;
    a._output = { blocked: 'site', host: host || '', reason: reason || '', url: url || '', dopo: true };
  }

  // La pagina aperta dall'azione `callId` si è spostata da sé su un sito bloccato dopo l'attesa:
  // l'azione nello storico lo dice al modello al turno dopo, e il suo chip diventa «Apri comunque».
  function aperturaFermata(actions, data = {}) {
    const callId = data.callId;
    if (!callId) return false;
    const a = (actions || []).find((x) => x && x._callId === callId && isType(x, 'NAVIGA'));
    if (!a) { fermateInAttesa.set(callId, data); return false; }
    segnaFermata(a, data);
    const chip = document.querySelector(`[data-call-id="${CSS.escape(String(callId))}"]`);
    if (chip && apribileComunque(a)) {
      const row = activityRowFor(a);
      if (row) chip.before(makeActivityRow(row.icona, row.parti || row.text,row.cambi, row.title || ''));
      chip.replaceWith(bottoneApriComunque(a));
    }
    return true;
  }

  // `shown`: gli id delle chiamate già raccontate in diretta nel blocco di
  // attività (evento 'done'): a fine turno non si ripetono.
  // `chat`: la conversazione del turno. Un OK dato dopo resta lì, anche se intanto la scheda è passata a un'altra (#1294).
  function renderActions(container, actions, { onAck, autoConfirm = false, activity = null, shown = null, chat = '' } = {}) {
    if (!actions || !actions.length) return;
    for (const a of actions) {
      const f = a && a._callId && isType(a, 'NAVIGA') ? fermateInAttesa.get(a._callId) : null;
      if (f) { fermateInAttesa.delete(a._callId); segnaFermata(a, f); }
    }
    const wrap = document.createElement('div');
    wrap.className = 'dash-bubble-actions';
    const gruppo = nuovoGruppo();
    if (actions.some((a) => isType(a, 'ESEGUI_COMANDO') && a._primaVolta)) wrap.appendChild(notaPrimaVolta());
    let hasAck = false;
    for (const a of actions) {
      const told = a && a._callId && shown && shown.has(a._callId);
      // La scelta fra riga e bottone sta in SN_RIGHE_ATTIVITA, la stessa della chat riaperta (#1685.5).
      const anche = RA.rigaEBottoneInsieme(a);
      if (activity) {
        if (told) {
          // Già in cronologia; resta solo l'eventuale bottone (link, conferma).
          if (!anche && (activityRowFor(a) || esitoDiComando(a))) continue;
        } else if (tellActionInActivity(activity, a) && !anche) {
          continue;
        }
      } else if (!RA.fermataDalGuardiano(a)) {
        const row = activityRowFor(a);
        if (row) {
          const riga = makeActivityRow(row.icona, row.parti || row.text,row.cambi, row.title || '');
          segnaSistema(riga, a);
          wrap.appendChild(riga);
          if (!anche) continue;
        }
      }
      if (RA.nienteDaCliccare(a)) continue;
      const btn = renderActionButton(a, { onAck, activity, chat, gruppo });
      Conferme()?.mostrato(a, btn, { activity, chat, gruppo });
      if (btn) wrap.appendChild(btn);
      if (String(a.type || '').toUpperCase() === 'SALVA_APPUNTO') hasAck = true;
    }
    unisciMuti(gruppo.muti);
    const fermati = Ricordi.per(actions, { chat });
    if (fermati) container.appendChild(fermati);
    if (!wrap.childElementCount && !(hasAck && onAck)) return;
    // Per l'appunto salvato (già eseguito server-side) aggiungiamo un tasto ✓
    // che chiude la conversazione. Timer e sveglie non lo hanno più: la loro
    // riga nel blocco di attività dice già tutto.
    if (hasAck && onAck) {
      const ok = bottoneChiudi(onAck, '✓', 'Chiudi la conversazione');
      ok.classList.add('dash-action-btn-primary');
      wrap.appendChild(ok);
    }
    container.insertBefore(wrap, fermati);
    // #159/#183 — le modifiche alle impostazioni di livello 2 NON sono chip
    // inerti da cliccare: il popup di conferma (che spiega cosa Filo sta per
    // fare e i rischi) si apre DA SOLO. Se nella stessa risposta ci sono più
    // impostazioni sensibili, i popup si aprono UNO ALLA VOLTA — niente
    // stacking di modali: aspettiamo che l'utente chiuda l'uno prima di aprire
    // il successivo. Le azioni distruttive (livello 3) o esterne (feedback)
    // restano a click esplicito (non marcate data-auto-confirm).
    if (autoConfirm) {
      const autos = Array.from(wrap.querySelectorAll('[data-auto-confirm="1"]'));
      if (autos.length) {
        setTimeout(async () => {
          filaPopup += 1;
          try {
            for (const auto of autos) {
              try { await auto._runConfirm?.(); } catch (_) {}
            }
          } finally {
            filaPopup -= 1;
            if (!filaPopup && riprendiDopoFila) { const { chat: c } = riprendiDopoFila; riprendiDopoFila = null; riprendiOra(c); }
          }
        }, 0);
      }
    }
  }

  function init(deps) {
    if (deps.prosegui) prosegui = deps.prosegui;
    const tutte = { ...deps, proseguiQuandoLibero };
    if (deps.archiviaAzione) tutte.archiviaAzione = conAttesa(deps.archiviaAzione);
    for (const nome of Object.keys(PEZZI)) if (global[nome].init) global[nome].init(tutte);
  }

  // #1294 — una risposta riletta dall'archivio racconta ogni azione con la sua riga, e i file col loro bottone. Oltre
  // `RIGHE_VISTE` voci le riuscite stanno nella frase riassunto, che le elenca al passaggio del mouse.
  const RIGHE_VISTE = 4;
  function esitiArchiviati(voci, { chat = '' } = {}) {
    const E = global.SN_ESITO;
    const miei = [];
    const lista = (Array.isArray(voci) ? voci : []).filter((v) => {
      if (!v || !v.type) return false;
      const a = E.azioneRiaperta(v);
      const suo = !!a && (RA.lezioneImparata(a) || RA.fermataDalGuardiano(a));
      if (suo) miei.push(a);
      return !suo;
    });
    const ricordi = Ricordi.per(miei, { chat });
    if (!lista.length) return { righe: ricordi, nota: null };
    const tutte = lista.length <= RIGHE_VISTE;
    const wrap = document.createElement('div');
    wrap.className = 'dash-bubble-actions dash-esiti-archiviati';
    const riuscite = [];
    // Le conferme ridate di una stessa risposta restano un passo solo, come in diretta.
    const gruppo = nuovoGruppo();
    for (const v of lista) {
      // Ogni bottone che la risposta lasciava da cliccare torna con la stessa scelta della diretta (#1294, #1685.5): la
      // conferma ancora da dare richiede il sì come allora, il popup però non si riapre da solo.
      const a = E.azioneRiaperta(v);
      const btn = a && RA.bottoneSotto(a) ? renderActionButton(a, { chat, gruppo }) : null;
      const riga = E.rigaDellaVoce(v);
      const fumetto = riga ? riga.fumetto || riga.title || '' : '';
      if (btn) {
        // Riga e bottone come nel diario, tranne la domanda ancora aperta: il bottone la dice già.
        const sopra = riga && v.esito !== E.CHIESTO && RA.rigaEBottoneInsieme(a) ? makeActivityRow(riga.icona, riga.parti || riga.testo, null, fumetto) : null;
        if (sopra) wrap.appendChild(sopra);
        wrap.appendChild(btn);
        Conferme()?.mostrato(a, btn, { chat, gruppo, riga: sopra });
        continue;
      }
      if (riga && v.trascritto) wrap.appendChild(rigaColTrascritto(makeActivityRow(riga.icona, riga.parti || riga.testo, null, fumetto), v.trascritto));
      else if (riga && (tutte || riga.fallita)) wrap.appendChild(makeActivityRow(riga.icona, riga.parti || riga.testo, null, fumetto));
      else if (riga) riuscite.push(riga.testo);
    }
    let nota = null;
    if (riuscite.length) {
      nota = document.createElement('div');
      nota.className = 'dash-bubble-note';
      nota.dataset.replay = '1';
      nota.textContent = summarizeActivity(lista, false);
      nota.title = riuscite.join('\n');
    }
    if (ricordi) wrap.appendChild(ricordi);
    return { righe: wrap.childElementCount ? wrap : null, nota };
  }

  global.SN_DASH_ATTIVITA = {
    init,
    // Il contratto: un blocco di attività appeso a `container`.
    create: createActivity,
    esitiArchiviati,
    conRiquadri,
    segnoRiga,
    renderActions,
    aperturaFermata,
    tellActionInActivity,
    stepTrace,
    isType,
    esitoRiordino,
    // #525 — «Ha aperto una pagina e avviato un timer»: la stessa frase del
    // diario del turno, per chi RIAPRE una chat archiviata.
    summarizeActivity,
    riordinaSchede,
    activityRowFor,
    // Main → la prima icona di una scheda (ICONA_SCHEDA): la prendono le righe di quel sito rimaste senza.
    iconaDellaScheda,
    // Le forme che dashboard-conferme.js usa per aggiornare un bottone a cui ha risposto un'altra home.
    perLeConferme: { riga: makeActivityRow, conRiquadri, bottone: renderActionButton, rispostaAltrove, rispostaSentita },
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
