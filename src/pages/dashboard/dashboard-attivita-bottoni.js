// Cosa resta da cliccare sotto una risposta (dashboard-attivita.js): per ogni azione il suo bottone, con la conferma e
// quello che succede dopo il sì.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const { conRiquadri, activityRowFor, spiegazioneDi, renderCommandResult, aChePunto, comandoInDiretta, stepTrace } = global.SN_DASH_ATT_RIGHE;
  const {
    voceDellaConferma, bottonePermesso, segnaCompiuta, primaRigaConferma, archiviaEsito, nonRiuscita, segnaConfermata,
    segnaNonRiuscita, scriviIlNo,
  } = global.SN_DASH_ATT_ESITI;
  const { rigaStileAccoglienza, rigaLezioneAccoglienza } = global.SN_DASH_ATT_LEZIONI;
  const { fileDelBottone, chatDelTasto, bottoneFile, menuDelFile, tastiFile } = global.SN_DASH_ATT_FILE;
  const { iconaSitoEl, bottoniSalvate, bottoneRimettiSalvata } = global.SN_DASH_ATT_SALVATE;
  const { cartaRiassunto, renderBottoneRiordino, renderDeleteArchivePanel } = global.SN_DASH_ATT_SCHEDE;
  const RA = global.SN_RIGHE_ATTIVITA;
  const MAX_SCRITTA = 80;
  const {
    rigaLetturaPagina, indirizzoLetto, sceltaContatori, sceltaAutonomia,
    testoRicercaDocumenti, testoRinominati, testoEliminati,
    // Cosa resta da cliccare: la stessa scelta della chat riaperta (#1685.5).
    stileAccoglienza, lezioneAccoglienza, apribileComunque, permessoDaConcedere,
  } = RA;

  let send = null;
  let applyCommandCwd = () => {};
  let paroleUtente = () => [];
  let apriProposta = () => {};
  let chatAttuale = () => '';
  let sceltaAutonomiaEl = () => null;
  let sceltaContatoriEl = () => null;
  let proseguiQuandoLibero = () => {};
  let paginaMia = () => '';

  // Un comando partito da un «sì» gira fuori dal turno, e il quadrato non lo vede (#4313): dice a che punto è e si ferma
  // dal suo riquadro, sotto il bottone. Compare solo se dura.
  let conferme = 0;
  function comandoDalBottone(btn, comando) {
    const reqId = `conferma-${Date.now()}-${++conferme}`;
    let c = null;
    let fermando = false;
    const togli = window.filo?.onAction ? window.filo.onAction((data) => {
      if (!data || data.reqId !== reqId || !data.vivo) return;
      if (!c) {
        c = comandoInDiretta(comando);
        const riga = document.createElement('div');
        riga.className = 'dash-cmd-note dash-cmd-vivo-riga';
        const punto = document.createElement('span');
        punto.className = 'dash-cmd-vivo-punto';
        const ferma = document.createElement('button');
        ferma.type = 'button';
        ferma.className = 'dash-action-btn';
        ferma.textContent = 'Ferma';
        ferma.title = 'Ferma il comando';
        c.punto = punto;
        c.el._ferma = () => {
          if (fermando) return;
          fermando = true;
          ferma.disabled = true;
          punto.textContent = 'Sto fermando il comando…';
          send({ type: MSG.FILO_CHAT_STOP, reqId });
        };
        ferma.addEventListener('click', c.el._ferma);
        riga.append(punto, ferma);
        c.el.appendChild(riga);
        btn.after(c.el);
      }
      c.aggiorna(data.vivo);
      if (!fermando) global.SN_FILO_ATTESA.scriviInRiga(c.punto, aChePunto({ ...data.vivo, ultima: '' }));
    }) : null;
    return { reqId, fine() { if (togli) togli(); if (c) c.el.remove(); } };
  }

  function bottoneApriComunque(a) {
    const o = a._output;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn';
    // Il nome del sito sta sul bottone: con due aperture fermate, o col testo che una pagina ha dettato
    // al modello, è l'unica cosa che dice quale sito si sta aprendo.
    btn.textContent = `Apri comunque ${o.host || o.url}`;
    btn.title = `Apri ${o.host || o.url} anche se è fra i siti bloccati`;
    // Un doppio clic apre una scheda sola; chiusa quella, il bottone riapre.
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      await send({ type: MSG.APRI_COMUNQUE, url: o.url });
      setTimeout(() => { btn.disabled = false; }, 2000);
    });
    return btn;
  }

  // #146.4 — bottone di raffinamento estetico. Filo ha già applicato un valore
  // ragionevole al token (IMPOSTA_ESTETICA, livello 1); questo bottone apre il
  // box (color picker / slider, secondo il tipo del token) per scegliere il
  // valore esatto, con anteprima live e persistenza. La logica del box vive nel
  // modulo condiviso SN_AESTHETIC_REFINER; qui colleghiamo solo le dipendenze
  // (applica live = pageBootstrap; persisti = UPDATE_SETTINGS debounced).
  function buildAestheticRefiner(a) {
    const R = window.SN_AESTHETIC_REFINER;
    const Tokens = window.SN_THEME_TOKENS;
    if (!R || !Tokens) return null;
    let persistTimer = null;
    // Parte il solo token del box e il main lo posa sulla mappa salvata in quel momento, come fanno le Preferenze.
    const persist = (overrides, token) => {
      clearTimeout(persistTimer);
      persistTimer = setTimeout(() => {
        send({ type: MSG.UPDATE_SETTINGS, settings: { themeTokens: { [token]: overrides[token] ?? null } }, tokenModifica: true });
      }, 200);
    };
    const applyLive = (overrides) => {
      try { window.SN_PAGE_BOOTSTRAP.applyThemeTokens(overrides); } catch (_) {}
    };
    const correnti = () => window.SN_PAGE_BOOTSTRAP?.tokenSalvati?.() || null;
    const resolveTheme = () => (document.documentElement.dataset.snTheme === 'dark' ? 'dark' : 'light');
    // Risolve le dipendenze al click, leggendo gli override più freschi dallo
    // storage (Filo potrebbe averne cambiati altri nel frattempo).
    const resolve = async () => {
      let overrides = {};
      try {
        const settings = await self.SN_STORAGE.getSettings();
        overrides = { ...(settings.themeTokens || {}) };
      } catch (_) {}
      return { Tokens, theme: resolveTheme(), overrides, correnti, applyLive, persist, doc: document };
    };
    return R.buildButton(a, { Tokens, resolve });
  }

  // Chiude la conversazione una volta sola, e lo dice: il filo resta a schermo, quindi senza il segno il clic non si vede.
  function bottoneChiudi(onAck, etichetta, titolo) {
    const btn = document.createElement('button');
    btn.className = 'dash-action-btn';
    btn.type = 'button';
    btn.textContent = etichetta;
    btn.title = titolo;
    // Spento con aria-disabled e non con disabled: un bottone disabled preso col mouse sposta il fuoco fuori dalla
    // casella, e chi clicca due volte non sa più dove scrive (#1115.6). Il mousedown spento lo tiene nella casella.
    const chiuso = () => btn.getAttribute('aria-disabled') === 'true';
    btn.addEventListener('mousedown', (e) => { if (chiuso()) e.preventDefault(); });
    btn.addEventListener('click', () => {
      if (chiuso()) return;
      btn.setAttribute('aria-disabled', 'true');
      onAck();
      btn.textContent = '✓ Conversazione chiusa';
      btn.title = 'Il prossimo messaggio comincia una conversazione nuova';
    });
    return btn;
  }

  // Col controllo automatico muto, gli indirizzi di una risposta si chiedono tutti in un riquadro: uno per uno il sì
  // diventa un gesto a vuoto. Il primo bottone chiede per tutti; dopo la risposta ognuno ha il suo.
  function unisciMuti(muti) {
    if (!muti || muti.length < 2) return;
    const [primo, ...altri] = muti;
    const quale = (p) => p && typeof p === 'object' && p.citazione;
    const testa = `Filo vuole aprire ${muti.length} indirizzi${muti.every(({ a }) => a._nonCompare) ? ' scritti a memoria' : ''}`;
    const parti = [`${testa}:\n`];
    for (const { a } of muti) {
      if (a._exfilReason) parti.push(`Questo ${a._exfilReason}:\n`);
      parti.push(...a._confirm.parti.filter(quale));
    }
    parti.push('\n\nUn indirizzo può portare fuori tuoi dati anche scritto con parole normali. Conferma solo se li hai chiesti tu.');
    const { btn } = primo;
    const suoi = [...btn.childNodes];
    btn.textContent = testa;
    for (const x of altri) x.btn.hidden = true;
    btn._insieme = {
      domanda: { text: '', parti },
      risposta(r) {
        btn._insieme = null;
        for (const x of altri) x.btn.hidden = false;
        if (r === 'superata') return;
        btn.replaceChildren(...suoi);
        for (const x of altri) x.btn._runConfirm(r);
      },
    };
  }

  function renderActionButton(a, { onAck, activity = null, chat = '', gruppo = null } = {}) {
    const type = String(a.type || '').toUpperCase();
    // In attesa di conferma come le altre, ma la si dà dalla loro UI: il
    // bottone del riordino, il pannello con l'elenco da eliminare.
    if (permessoDaConcedere(a)) return bottonePermesso(a);
    // I pannelli sono conferme della stessa risposta come i bottoni: la ripresa aspetta anche loro (#1685).
    // Un no già dato (la chat riaperta) ha avuto la sua risposta: non tiene ferma quella delle altre.
    const aspetta = !!gruppo && !a._rifiutata;
    if ((type === 'PULISCI_TAB' || type === 'CANCELLA_ARCHIVIO') && aspetta) gruppo.pendenti.add(a);
    if (type === 'PULISCI_TAB') return renderBottoneRiordino(a, activity, chat, gruppo);
    if (type === 'CANCELLA_ARCHIVIO') return renderDeleteArchivePanel(a, activity, chat, gruppo);
    if (type === 'RIAPRI_SCHEDA' && a._output && (a._output.nonRaggiungibile || a._output.tagliato)) return cartaRiassunto(a._output);
    if (type === 'IN_SOSPESO') {
      const box = document.createElement('div');
      const chieste = new Set(a._output.righe);
      global.SN_SOSPESI.monta(box, { filtro: (r) => chieste.has(r.sigla), decise: a._output.scartata === true });
      return box;
    }
    // Azione sospesa in attesa di conferma (#146.2): il main non l'ha eseguita
    // (livello 2 o 3) e ha allegato spiegazione + livello. Il bottone apre il
    // popup OK/Annulla (2) o il box "digita conferma" (3); solo dopo il sì
    // dell'utente l'azione parte davvero via MSG.FILO_CONFIRM_ACTION.
    if (a._confirm && a._confirm.level >= 2) {
      if (aspetta) gruppo.pendenti.add(a);
      const btn = document.createElement('button');
      btn.className = 'dash-action-btn dash-action-btn-primary';
      btn.type = 'button';
      // Il comando si legge sul bottone prima del sì, a capo (#2935); oltre una riga d'archivio si vede tagliato, e
      // intero sta nel popup e al passaggio del mouse.
      const cmdText = String(a.comando || a.command || a.cmd || '').trim();
      const isCmd = type === 'ESEGUI_COMANDO';
      const MAX_CMD = global.SN_ESITO.MAX_RIGA;
      const short = cmdText.length > MAX_CMD ? `${cmdText.slice(0, MAX_CMD - 1)}…` : cmdText;
      // Un comando dice prima a parole cosa fa, e sotto il comando vero (#892).
      const cosa = isCmd ? spiegazioneDi(a) : '';
      const segnaComando = (simbolo) => {
        if (!cosa) { btn.textContent = `${simbolo} ${short}`; return; }
        const riga = document.createElement('span');
        riga.className = 'dash-cmd-btn-cosa';
        // La spiegazione l'ha scritta il modello: nel suo riquadro, come nel popup.
        conRiquadri(riga, [`${simbolo} `, { citazione: cosa }]);
        const codice = document.createElement('code');
        codice.className = 'dash-cmd-btn-codice';
        codice.textContent = short;
        btn.replaceChildren(riga, codice);
      };
      // Il bottone da premere, e di nuovo da premere dopo un no alla domanda rifatta, che può dire un'altra cosa (#3783).
      const daPremere = () => {
        const domanda = global.SN_ESITO.rigaDellaDomanda(a._confirm);
        // Resta la prima: è con lei che l'archivio ritrova la voce da chiudere.
        if (!a._rigaChiesta) { a._rigaChiesta = domanda.riga; a._rigaChiestaParti = domanda.parti; }
        if (isCmd) {
          // Un comando che non sta su una riga va a capo: la pillola si fa riquadro come col «cosa fa».
          if (cosa || short.length > 60) btn.classList.add('dash-cmd-btn');
          if (short !== cmdText) btn.title = cmdText;
          segnaComando('▶');
          return;
        }
        // Il testo completo (cosa fa + rischi, #183) vive nel popup: sul bottone basta la prima riga, senza i due punti
        // che annunciano il resto.
        if (domanda.parti) {
          const s = document.createElement('span');
          // La scritta di un pulsante del sito può essere un paragrafo: qui si accorcia, intera sta nel popup e al passaggio del mouse.
          const lunga = (p) => /^(?:CLICCA|SCRIVI_NELLA_PAGINA)$/.test(type) && p && p.citazione && p.citazione.length > MAX_SCRITTA;
          conRiquadri(s, domanda.parti.map((p) => (lunga(p) ? { ...p, citazione: `${p.citazione.slice(0, MAX_SCRITTA - 1)}…` } : p)));
          btn.title = domanda.parti.some(lunga) ? global.SN_ESITO.primaRigaConferma(String(a._confirm.text || '')) : '';
          btn.replaceChildren(s);
        } else btn.textContent = global.SN_ESITO.primaRigaConferma(String(a._confirm.text || '')) || 'Esegui';
        const segnalazione = RA.testoSegnalazione(a);
        if (segnalazione) btn.title = segnalazione;
      };
      daPremere();
      // #159/#414 — le azioni di livello 2 che Filo PROPONE da sé aprono il
      // popup di conferma da sole: marchiamo il bottone perché renderActions lo
      // possa aprire automaticamente. Oltre alle impostazioni (preferenza/
      // estetica) c'è la segnalazione agli sviluppatori: è Filo a proporla dopo
      // aver ammesso una mancanza, quindi lasciarla come chip da cliccare
      // aggiungeva un passaggio in più prima ancora di poter leggere cosa
      // partirebbe a nome dell'utente. Il popup non invia nulla: mostra il testo
      // e aspetta l'OK, esattamente come nella sidebar (che già fa così).
      // Le azioni distruttive (livello 3) e i comandi restano a click esplicito.
      const AUTO_CONFIRM_TYPES = ['IMPOSTA_PREFERENZA', 'IMPOSTA_GESTIONE','IMPOSTA_ESTETICA', 'INVIA_FEEDBACK', 'RITIRA_FEEDBACK', 'SALVA_LEZIONE', 'DIMENTICA', 'CORREGGI_MEMORIA', 'RINOMINA_FILE', 'ELIMINA_FILE', 'BLUETOOTH', 'WIFI', 'BATTERIA', 'INSTALLA_AGGIORNAMENTO', 'VEDI_SCHERMO', 'CHIUDI_SCHEDE', 'PULSANTE_PREFERENZE', 'OSSERVA_SCHEDA', 'USA_COMPUTER', 'PARTENZA_PER_TUTTI', 'CERCA_FOTO', 'CAROSELLO', 'SALUTE_COMPUTER'];
      // Una difesa abbassata (#530) vuole la parola, ma non è distruttiva: il box si apre da solo come il popup.
      // Lo stesso al secondo blocco del guardiano: Filo si è fermato lì, e la domanda è il passo dopo.
      const fermato = a._confirm.level === 2 && a._confirm.guardiano && !a._confirm.muto;
      if (fermato || (AUTO_CONFIRM_TYPES.includes(type) && (a._confirm.level === 2 || a._confirm.avviso))) {
        btn.dataset.autoConfirm = '1';
      }
      // La conferma (popup + esecuzione) è una funzione a sé, così renderActions
      // può aprirla DA SOLA — anche in sequenza quando ci sono più azioni di
      // livello 2 nella stessa risposta (#183) — oltre che al click manuale.
      // Ritorna una Promise che si risolve quando il popup è chiuso, perché
      // l'auto-apertura sequenziale possa attendere l'una prima della successiva.
      // `data`: la risposta già arrivata dal riquadro che chiedeva per più indirizzi.
      async function runConfirm(data = '') {
        if (btn.disabled) return;
        const Conferma = window.SN_CONFERMA_AZIONE;
        const insieme = btn._insieme;
        const opts = { title: 'Filo chiede conferma', text: a._confirm.text || '', parti: a._confirm.parti, avviso: a._confirm.avviso || '', guardiano: a._confirm.guardiano || '' };
        // #1668 — gli allegati di una segnalazione si vedono in miniatura prima del sì; li prende il main dalla chat.
        const preparati = {};
        const chatQui = chat || chatAttuale() || '';
        let chiusa = false;
        if (type === 'INVIA_FEEDBACK') {
          let p = null;
          try { p = await send({ type: MSG.FILO_FEEDBACK_ALLEGATI, action: a, chatId: chatQui }); } catch (_) {}
          const allegati = (p && p.ok && p.allegati) || [];
          const IC = window.SN_IMMAGINI_CHAT;
          const pesoFermata = (v) => (IC && v.anteprima && !v.daPreparare ? IC.pesoFermata(v.anteprima) : 0);
          for (const v of allegati) if (pesoFermata(v)) v.avviso = IC.avvisoFerma(pesoFermata(v));
          // #1664 — una foto oltre il tetto o un AVIF dal disco si ridisegna qui, con la regola della casella «Invia
          // feedback», mentre la conferma è già aperta. Una alla volta: ognuna tiene in memoria una foto intera.
          let prima = Promise.resolve();
          for (const v of allegati.filter((x) => x.daPreparare && IC)) {
            const { id, nome, problema = 'non si legge' } = v;
            let intera = v.anteprima || '';
            delete v.anteprima;
            v.attesa = prima.then(async () => {
              if (chiusa) return {};
              if (!intera) intera = (await send({ type: MSG.FILO_FEEDBACK_ALLEGATI, action: a, chatId: chatQui, ridisegna: id }))?.dataUrl || '';
              const b = IC.blobDa(intera);
              intera = '';
              const pronta = b ? await IC.perLaSegnalazione(new File([b], nome || 'immagine', { type: b.type })) : null;
              const url = pronta && pronta.file ? await IC.comeDataUrl(pronta.file) : '';
              if (!url) return { problema: (pronta && pronta.motivo) || problema };
              preparati[id] = url;
              return { anteprima: url, ...(pronta.avviso ? { avviso: pronta.avviso } : {}) };
            }).catch(() => ({ problema }));
            prima = v.attesa;
          }
          if (allegati.length || (p && p.scartati && p.scartati.length)) Object.assign(opts, { allegati, scartati: p.scartati || [], limiti: p.limiti });
        }
        if (insieme) Object.assign(opts, insieme.domanda);
        // Superata: col popup aperto qui, la risposta è arrivata da un'altra home.
        const risposta = data || await Conferma.chiedi({ livello: a._confirm.level, opts, action: a, manda: send, vale: () => !btn.disabled });
        chiusa = true;
        if (data === 'no') { try { Promise.resolve(send({ type: MSG.FILO_CONFIRM_RIFIUTATA, action: a })).catch(() => {}); } catch (_) {} }
        if (insieme) insieme.risposta(risposta);
        // Il no non fa partire niente e non richiama il modello (come negli harness di Anthropic): lo leggerà al
        // messaggio dopo, per non riproporla (#1373).
        if (risposta === 'no') scriviIlNo(a, chat, { gruppo, activity });
        if (risposta !== 'si') return;
        delete a._rifiutata;
        btn.disabled = true;
        // Catturare e far leggere una finestra prende qualche secondo: il bottone dice che Filo ci sta lavorando.
        if (type === 'VEDI_SCHERMO') btn.textContent = 'Guardo la finestra…';
        if (type === 'CERCA_FOTO') btn.textContent = 'Guardo fra le tue foto…';
        // Le parole di un'altra conversazione non sbloccano niente in questa (#810).
        const qui = !chat || chat === chatAttuale();
        const scelti = opts.allegati ? opts.allegati.filter((v) => v.tieni).map((v) => v.id) : [];
        const diretta = isCmd ? comandoDalBottone(btn, cmdText) : null;
        const r = await Conferma.manda(send, {
          ...(diretta ? { reqId: diretta.reqId } : {}),
          action: a, pagina: paginaMia(), parole: qui ? paroleUtente() : [], chatId: chat || chatAttuale() || '',
          ...(type === 'INVIA_FEEDBACK' ? {
            allegatiScelti: scelti,
            allegatiPreparati: Object.fromEntries(scelti.filter((id) => preparati[id]).map((id) => [id, preparati[id]])),
            allegatiFermi: (opts.allegati || []).filter((v) => v.tieni && v.avviso).map((v) => v.id),
          } : {}),
        });
        if (diretta) diretta.fine();
        // Partita da un'altra home (#1685.2): l'esito lo porta il suo annuncio, e il lavoro riprende là.
        if (r && r.giaRisposta) return;
        if (r && r.ripensata) {
          btn.disabled = false;
          daPremere();
          scriviIlNo(a, chat, { gruppo, activity });
          return;
        }
        dopoIlSi(r);
      }
      // Il sì l'ha dato una home che non c'è più, e l'azione gira ancora (#4313): vero se l'esito è arrivato qui.
      btn._riprendi = async () => {
        const diretta = isCmd ? comandoDalBottone(btn, cmdText) : null;
        const alla = (a._confirm && a._confirm.id) || '';
        const r = await Promise.resolve(send({ type: MSG.FILO_CONFERMA_RIPRENDI, alla, pagina: paginaMia(), reqId: diretta ? diretta.reqId : '' })).catch(() => null);
        if (diretta) diretta.fine();
        if (!r || !r.presa) return false;
        const e = r.esito;
        if (!e || (!e.executed && (e.needsConfirm || (e.output && e.output.rilettura)))) {
          btn.disabled = false;
          daPremere();
        } else dopoIlSi(e);
        return true;
      };
      function dopoIlSi(r) {
        const chiesta = primaRigaConferma(a);
        // #1373 — la conferma è una pausa del lavoro, non la sua fine: com'è andata (fatta o no) torna al modello, che
        // continua o chiude. Un segreto fermato non torna: il modello cercherebbe un'altra strada per farlo uscire.
        const riprende = !!(r && !r.rejected && !(r.output && r.output.blocked === 'segreto'));
        // Anche un OK finito male cambia il turno: il modello deve leggere l'esito, non la conferma ancora in corso.
        a._rispostaDopo = true;
        try {
          esitoDellaConferma(r, { chiesta, chat });
        } finally {
          proseguiQuandoLibero(chat, riprende ? voceDellaConferma(a) : null, gruppo, a);
        }
      }
      // Il resto della conferma, dopo la risposta del main: diario, bottone, archivio.
      function esitoDellaConferma(r, { chiesta, chat: c }) {
        // Nemmeno l'OK fa uscire un segreto (#810): la riga dice cosa è stato fermato.
        if (r && r.output && r.output.blocked === 'segreto') {
          a._output = r.output;
          a._executed = false;
          delete a._confirm;
          const row = activityRowFor(a);
          if (activity && row) activity.addRow(row.tipo || a.type, row.icona, row.text, !!row.failed, row.cambi, a, row.title || '', row.parti || null);
          btn.textContent = `🔒 ${row ? row.text : 'Fermata'}`;
          archiviaEsito(a, { chat: c });
          return;
        }
        // L'utente ha detto sì: da qui in poi l'azione è FATTA. Lo deve sapere
        // il diario (una riga come per le azioni di livello 1) e lo deve sapere
        // il MODELLO al turno dopo — l'oggetto è lo stesso che sta nello
        // storico della conversazione, quindi basta segnarlo qui. Senza,
        // a «l'hai attivato?» il modello poteva solo tirare a indovinare.
        if (r && r.executed) segnaConfermata(a, r.output, activity, r.cambi, { chat: c, fatto: r.fatto });
        // #778, #553 — guardare una finestra o leggere una pagina dopo l'OK: anche non riuscita, la riga lo dice e Filo
        // riprende da solo per rispondere (la ripresa la decide chi ha chiamato).
        if ((type === 'VEDI_SCHERMO' || type === 'LEGGI_PAGINA') && r && !r.rejected && !r.executed && (type === 'VEDI_SCHERMO' || r.output)) {
          segnaNonRiuscita(a, r.output, activity, btn, { chat: c, chiesta });
          return;
        }
        if (!(r && r.executed)) nonRiuscita(a, r, activity, { chat: c, chiesta });
        const row = activityRowFor(a);
        // #146.6 — comando confermato (livello 2/3): mostra l'output in chat.
        if (isCmd) {
          segnaComando((r && r.executed) ? '✓' : '✗');
          const out = r && r.output;
          // L'esito di un comando confermato è un passo del lavoro: nel diario, come quello di sola lettura.
          if (out && !out.blocked && !out.no && activity && r.executed) activity.addCommand(out, spiegazioneDi(a), a);
          else if (out && !out.no) btn.after(renderCommandResult(out, spiegazioneDi(a)));
          if (out) applyCommandCwd([{ _output: out }]);
          return;
        }
        const fatto = r && typeof r.fatto === 'string' ? r.fatto.trim() : '';
        // Quando non è riuscita il bottone dice PERCHÉ: «Non eseguita» non si può leggere.
        const guasto = row && row.failed ? row.text : 'Non eseguita';
        // A cosa fatta il bottone è una ricevuta: «Filo vuole…» con la spunta davanti diceva fatto e da fare insieme.
        const ricevuta = fatto || (row && !row.failed ? row.text : '') || 'Fatto';
        btn.textContent = (r && r.executed) ? `✓ ${ricevuta.length > 140 ? `${ricevuta.slice(0, 139)}…` : ricevuta}` : `✗ ${guasto.length > 70 ? `${guasto.slice(0, 67)}…` : guasto}`;
        // Un testo non di Filo nella ricevuta o nel perché resta nel suo riquadro, accorciato coi suoi pezzi (#2648.1).
        const pezzi = (r && r.executed)
          ? (fatto ? r.fattoParti : (row && !row.failed && row.parti)) : (row && row.failed && row.parti);
        const corta = Array.isArray(pezzi)
          ? global.SN_ESITO.rigaDellaDomanda({ text: r && r.executed ? ricevuta : guasto, parti: pezzi }, r && r.executed ? 140 : 70) : null;
        if (corta && corta.parti) conRiquadri(btn, [(r && r.executed) ? '✓ ' : '✗ ', ...corta.parti]);
        if (fatto.length > 140) btn.title = fatto;
        else if (!(r && r.executed)) btn.title = guasto;
        // #874 — il sistema ha detto no dopo l'OK (un permesso, una rete fuori portata): la frase e, se serve, il tasto.
        if (['BLUETOOTH', 'WIFI', 'BATTERIA'].includes(type) && r && !r.executed && r.output && r.output.frase) {
          btn.textContent = `✗ ${r.output.frase}`;
          if (r.output.apri) btn.after(bottonePermesso({ ...a, _executed: false, _output: r.output }));
        }
        // #950 — i file rinominati: il bottone dice quanti, e accanto c'è la strada per rimetterli com'erano.
        if (type === 'RINOMINA_FILE') {
          btn.textContent = (r && r.executed) ? `✓ ${testoRinominati(r.output)}` : `✗ ${global.SN_TASTI_FILE.motivoNessunaRinomina(r && r.output)}`;
          if (r && r.executed) btn.after(tastiFile().rimettiNomi(a, c));
        }
        if (type === 'ELIMINA_FILE') {
          btn.textContent = (r && r.executed) ? `✓ ${testoEliminati(r.output)}` : `✗ ${global.SN_TASTI_FILE.motivoNessunaEliminazione(r && r.output)}`;
          // Il nome del file viene dal disco: nel suo riquadro, come nella riga del diario.
          if (r && r.executed && row && row.parti) conRiquadri(btn, ['✓ ', ...row.parti]);
          const rimetti = r && r.executed ? tastiFile().rimettiFile(a, c) : null;
          if (rimetti) btn.after(rimetti);
        }
        // #146.4 — modifica estetica illeggibile (livello 2): confermata ed
        // applicata, offriamo subito il box per correggere il valore.
        if (r && r.executed && type === 'IMPOSTA_ESTETICA') {
          const refiner = buildAestheticRefiner(a);
          if (refiner) btn.after(refiner);
        }
        if (r && r.executed && r.output && (r.output.sceltaAutonomia === true || r.output.sceltaPrivacy === true)) {
          const scelta = sceltaAutonomiaEl({ ...a, _output: r.output });
          if (scelta) btn.after(scelta);
        }
      }
      btn._runConfirm = runConfirm;
      btn.addEventListener('click', () => runConfirm());
      if (aspetta && a._confirm.muto && (type === 'LEGGI_PAGINA' || type === 'NAVIGA')) gruppo.muti.push({ a, btn });
      return btn;
    }
    if (type === 'ESEGUI_COMANDO') {
      // Livello 1 (sola lettura) già eseguito dal main, oppure esito bloccato
      // (terminale spento): mostriamo direttamente il risultato in chat.
      return renderCommandResult(a._output, spiegazioneDi(a));
    }
    if (type === 'IMPOSTA_ESTETICA') {
      // Livello 1 (caso normale): Filo l'ha già applicata server-side. Mostriamo
      // direttamente il bottone di raffinamento.
      return buildAestheticRefiner(a);
    }
    if (type === 'NAVIGA' && apribileComunque(a)) return bottoneApriComunque(a);
    if (type === 'NAVIGA') {
      // #162 — il link è già stato aperto direttamente dal main (executeFiloAction
      // apre la scheda). Questo chip resta come riferimento per RIAPRIRLO, ma deve
      // SEMPRE avere un'etichetta leggibile: il favicon da solo, senza testo, era
      // il bottone "misterioso" del feedback. Mostriamo favicon + nome del sito.
      let label = String(a.label || a.etichetta || '').trim();
      // Un file del computer (#1905) si chiama col suo nome; il link nudo lo rifiuterebbe Chromium, lo riapre il main.
      const file = window.SN_URL_NAV && window.SN_URL_NAV.fileDiQuestoComputer ? window.SN_URL_NAV.fileDiQuestoComputer(a.url) : '';
      // L'indirizzo che il main ha aperto, letto come lo legge lui: «localhost:3000» o la posta senza «mailto:» scritti
      // così come href non riaprono niente, o portano a una ricerca (#1318).
      const url = file || (window.SN_URL_NAV && a.url ? window.SN_URL_NAV.indirizzoChiesto(a.url) : String(a.url || ''));
      if (!label && file) {
        try { label = decodeURIComponent(new URL(file).pathname.split('/').pop()); } catch (_) { label = 'file'; }
      }
      if (!label) {
        try {
          const u = new URL(url);
          label = u.protocol === 'mailto:' ? decodeURIComponent(u.pathname) : u.hostname.replace(/^www\./, '');
        } catch (_) { label = ''; }
        label = label || String(a.url || '') || 'Apri';
      }
      // #376 — aperto in SECONDO PIANO: la scheda esiste già e sta suonando
      // dietro. Il chip allora non è più "riapri" ma "portami lì": attiva
      // QUELLA scheda invece di aprirne un doppione sullo stesso indirizzo.
      const bgTabId = (a._output && a._output.background && a._output.tabId) || '';
      const btn = document.createElement(bgTabId ? 'button' : 'a');
      if (bgTabId) {
        btn.type = 'button';
        btn.dataset.bgTab = bgTabId;
        btn.title = `Vai alla scheda — ${label} è aperta in secondo piano`;
        btn.addEventListener('click', async () => {
          const r = await send({ type: MSG.FOCUS_TAB, id: bgTabId });
          // Se quella scheda nel frattempo è stata chiusa, il riferimento deve
          // comunque funzionare: riapre il link invece di non fare nulla.
          if (!r || !r.ok) apriProposta(url, btn);
        });
      } else {
        btn.href = url || '#';
        btn.target = '_blank';
        btn.rel = 'noopener';
        btn.title = `Riapri ${label}`;
        if (file) {
          const riapri = (e) => {
            if (e.type === 'auxclick' && e.button !== 1) return;
            e.preventDefault();
            send({ type: MSG.OPEN_URL, url: file }).catch(() => {});
          };
          btn.addEventListener('click', riapri);
          btn.addEventListener('auxclick', riapri);
        }
      }
      btn.className = 'dash-action-btn dash-action-link-chip';
      if (a._callId) btn.dataset.callId = String(a._callId);
      btn.appendChild(iconaSitoEl(url));
      btn.appendChild(document.createTextNode(bgTabId ? `▸ ${label}` : `↗ ${label}`));
      return btn;
    }
    if (type === 'RINOMINA_FILE') return tastiFile().rimettiNomi(a, chat);
    if (type === 'ELIMINA_FILE') return tastiFile().rimettiFile(a, chat);
    if (type === 'TOGLI_SALVATA') return bottoneRimettiSalvata(a, chat);
    // #534 — la bozza è pronta nella scheda di Gmail: il bottone porta lì, dove l'utente la rilegge e preme Invia.
    if (type === 'POSTA_BOZZA' && a._output && a._output.scheda) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dash-action-btn';
      btn.textContent = 'Rivedi la bozza in Gmail';
      btn.title = 'Apre la scheda di Gmail con la bozza: la invii tu';
      btn.addEventListener('click', async () => {
        const r = await send({ type: MSG.FOCUS_TAB, id: String(a._output.scheda.id || '') });
        if (r && r.ok) return;
        btn.disabled = true;
        btn.textContent = 'Scheda di Gmail chiusa: la bozza è fra le Bozze';
      });
      return btn;
    }
    if (type === 'CERCA_SALVATE') return bottoniSalvate(a);
    if (stileAccoglienza(a)) return rigaStileAccoglienza(a, chat);
    if (lezioneAccoglienza(a)) return rigaLezioneAccoglienza(a, chat);
    if (sceltaAutonomia(a)) return sceltaAutonomiaEl(a);
    if (sceltaContatori(a)) return sceltaContatoriEl(a);
    if (type === 'APRI_FILE') {
      // Fra virgolette («Copia come percorso» di Windows), fra apici inversi o come file:// è lo stesso file (#1318).
      const nudo = self.SN_URL_NAV ? self.SN_URL_NAV.pulisciPercorso(a.percorso || a.path) : String(a.percorso || a.path || '');
      if (fileDelBottone({ ...a, percorso: nudo })) { a.percorso = nudo; return bottoneFile(a, chat); }
    }
    if (type === 'APRI_FILE') {
      const btn = document.createElement('a');
      btn.className = 'dash-action-btn';
      const filePath = a.percorso || a.path || '';
      btn.href = filePath || '#';
      btn.target = '_blank';
      btn.rel = 'noopener';
      btn.textContent = a.etichetta || a.label || (filePath || 'File');
      menuDelFile(btn, a);
      return btn;
    }
    if (type === 'TIMER') {
      const btn = document.createElement('button');
      btn.className = 'dash-action-btn';
      btn.type = 'button';
      btn.disabled = true;
      const sec = Number(a.seconds || a.secondi || 0);
      // #323 — durata umana fedele all'intento: "30 sec", "2 h", "1 h 30 min".
      // Niente arrotondamento ai minuti (un timer di 30 secondi non è "0 min").
      const dur = (self.SN_TIME ? self.SN_TIME.fmtDurationLabel(sec)
        : `${Math.round(sec / 60)} min`);
      btn.textContent = `⏱ ${a.label || a.etichetta || 'Timer'} · ${dur}`;
      return btn;
    }
    if (type === 'SALVA_APPUNTO') {
      // Ora che gli appunti vivono SOLO nei file dell'editor, la conferma non
      // può restare un chip inerte: sarebbe un vicolo cieco (l'utente sa che
      // Filo ha scritto, ma non ha da dove andare a leggere). Il chip resta la
      // ricevuta dell'azione — già eseguita — e in più apre l'editor, cioè il
      // posto dove l'appunto è finito.
      const btn = document.createElement('button');
      btn.className = 'dash-action-btn';
      btn.type = 'button';
      btn.dataset.action = 'openNotes';
      btn.textContent = '✎ Salvato';
      btn.title = 'Apri l’editor';
      btn.addEventListener('click', () => send({ type: MSG.OPEN_URL, url: 'filo://editor/editor.html', via: 'chat' }));
      return btn;
    }
    if (type === 'SVEGLIA') {
      const btn = document.createElement('button');
      btn.className = 'dash-action-btn';
      btn.type = 'button';
      btn.disabled = true;
      btn.textContent = `⏰ ${a.time || a.orario || ''} ${a.label || ''}`.trim();
      return btn;
    }
    if (type === 'CERCA_WEB') {
      // Traccia del passo intermedio: rende trasparente che Filo sta cercando sul
      // web (#368). La ricerca è già partita nel main e i risultati rientrano nel
      // turno successivo (auto-continue), dove compare la risposta con i link
      // REALI. NON è un bottone: prima aveva la forma di una pill e l'utente si
      // ritrovava "due bottoni" per una cosa sola (#376).
      return stepTrace(`🔎 Cerco sul web: ${a.query || ''}`.trim());
    }
    if (type === 'CAPACITA_DETTAGLIO') {
      // Traccia del passo intermedio: Filo sta consultando il proprio manifesto
      // delle capacità (#F2) prima di rispondere.
      return stepTrace('📖 Verifico cosa so fare');
    }
    if (type === 'LEGGI_FILE') {
      // Traccia del passo intermedio: Filo apre un file dell'editor per leggerlo
      // per intero (#379.5). Il contenuto rientra nel turno successivo
      // (auto-continue), dove compare la risposta.
      const title = (a._output && a._output.title) || '';
      return stepTrace(title ? `📄 Leggo: ${title}` : '📄 Leggo un file');
    }
    if (type === 'LEGGI_DOCUMENTO') {
      // Traccia del passo intermedio: Filo apre un documento dal disco (un PDF,
      // un file di testo). Il contenuto rientra nel turno successivo
      // (auto-continue), dove compare la risposta.
      const nome = (a._output && a._output.name) || '';
      return stepTrace(nome ? `📄 Leggo il documento: ${nome}` : '📄 Leggo il documento');
    }
    if (type === 'LEGGI_PAGINA') {
      // Traccia, non bottone: la pagina l'ha letta Filo per sé, e la risposta cita i link che contano.
      const traccia = stepTrace(`🌐 ${rigaLetturaPagina(a)}`);
      traccia.title = indirizzoLetto(a);
      return traccia;
    }
    if (type === 'LEGGI_GESTIONE') return stepTrace('⚙ Leggo le impostazioni di Gestione');
    if (type === 'LEGGI_IMPOSTAZIONI') {
      const c = String(a.cerca || '').trim();
      return stepTrace(c ? `⚙ Leggo come è impostato: ${c}` : '⚙ Leggo le impostazioni');
    }
    if (type === 'CERCA_DOCUMENTI') return stepTrace(`🔎 ${testoRicercaDocumenti(a)}`);
    // #2272 — le immagini stanno nella risposta: qui resta solo la traccia del passo.
    if (type === 'IMMAGINI_WEB') return stepTrace(`🖼 Cerco immagini: ${global.SN_ACTION_LEVELS.ricercaImmaginiDi(a)}`.trim());
    if (type === 'GENERA_IMMAGINE') return stepTrace('🖌 Disegno un\'immagine');
    if (type === 'CERCA_FOTO') return stepTrace('🖼 Cerco fra le tue foto');
    if (type === 'CAROSELLO') return stepTrace('🖼 Sistemo il carosello dello sfondo');
    if (type === 'LEGGI_TRASPARENZA') {
      // Traccia del passo intermedio: Filo rilegge le scelte dell'owner messe
      // per iscritto prima di rispondere sul perché di un modello o di un dato.
      return stepTrace('📄 Rileggo la pagina di trasparenza');
    }
    if (type === 'EVENTO_CALENDARIO') {
      // Filo propone, l'utente aggiunge: il main scrive l'evento in un file e
      // lo apre col calendario del computer.
      const ev = (a._output && a._output.evento) || {
        data: a.data || a.date, ora: a.ora || a.orario || a.time,
        titolo: a.titolo || a.title, dettagli: a.dettagli || a.details,
      };
      const btn = document.createElement('button');
      btn.className = 'dash-action-btn dash-action-btn-primary';
      btn.type = 'button';
      btn.textContent = '📅 Aggiungi al calendario';
      btn.title = `${ev.titolo || 'Evento'}${ev.quando ? ` · ${ev.quando}` : ''}`;
      btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.textContent = '📅 Aggiungo…';
        const r = await send({ type: MSG.CALENDAR_ADD, evento: ev, chat: chatDelTasto(chat) });
        if (r && r.ok) segnaCompiuta(a, activity, { evento: ev, ...(r.aperto ? {} : { nonAperto: true }) }, chat);
        if (r && r.ok && r.aperto) {
          btn.textContent = '✓ Aperto nel calendario';
          // Riapribile: chi chiude per sbaglio la finestra del calendario deve
          // poterlo rimandare, non ritrovarsi un bottone spento.
          btn.disabled = false;
          btn.title = 'Il calendario ha l’evento davanti: salvalo lì. Un altro click lo riapre.';
          return;
        }
        if (r && r.ok) {
          // Nessun programma di calendario ha risposto: il file c'è comunque, e
          // dove sta finito va detto — un bottone che non porta a niente è il
          // difetto che stavamo togliendo.
          btn.textContent = '✓ Evento salvato';
          const nota = document.createElement('div');
          nota.className = 'dash-bubble-note';
          nota.textContent = `Il computer non ha aperto nessun calendario. L’evento è nel file ${r.file}: aprilo col tuo calendario.`;
          btn.after(nota);
          return;
        }
        btn.disabled = false;
        btn.textContent = '📅 Aggiungi al calendario';
        btn.title = `Non è riuscito${r && r.error ? ` (${r.error})` : ''}. Riprova.`;
      });
      return btn;
    }
    if (type === 'COMANDO_FINESTRA' && a._output && a._output.already && onAck) {
      // La home era già questa pagina: ricaricarla porterebbe via lavoro e risposta, quindi la conversazione la chiude
      // l'utente, dopo aver letto. Il nome non promette un ritorno: lo scambio resta nel filo (#831.1).
      return bottoneChiudi(onAck, 'Chiudi la conversazione', 'Lo scambio resta nel filo: il prossimo messaggio ne comincia una nuova');
    }
    return null;
  }

  function init(deps) {
    send = deps.send;
    if (deps.applyCommandCwd) applyCommandCwd = deps.applyCommandCwd;
    if (deps.paroleUtente) paroleUtente = deps.paroleUtente;
    if (deps.apriProposta) apriProposta = deps.apriProposta;
    if (deps.chatAttuale) chatAttuale = deps.chatAttuale;
    if (deps.sceltaAutonomia) sceltaAutonomiaEl = deps.sceltaAutonomia;
    if (deps.sceltaContatori) sceltaContatoriEl = deps.sceltaContatori;
    if (deps.proseguiQuandoLibero) proseguiQuandoLibero = deps.proseguiQuandoLibero;
    if (deps.pagina) paginaMia = deps.pagina;
  }

  global.SN_DASH_ATT_BOTTONI = { init, bottoneApriComunque, bottoneChiudi, renderActionButton, unisciMuti };
})(typeof globalThis !== 'undefined' ? globalThis : window);
