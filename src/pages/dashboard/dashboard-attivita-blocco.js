// Il blocco di attività della domanda, che dashboard-attivita.js offre come `create`: il filo che corre, i nodi, il
// gomitolo col riassunto. Il disegno del filo sta in filo-attesa.js.

(function (global) {
  'use strict';

  const { summarizeActivity, fmtActivityDuration } = global.SN_DASH_ATT_VERBI;
  const { segnaSistema, makeActivityRow, renderCommandResult, aChePunto, comandoInDiretta } =global.SN_DASH_ATT_RIGHE;
  const { FAILED_LABELS } = global.SN_RIGHE_ATTIVITA;

  // ===== Blocco di attività della domanda (#521, #578) =====
  // UNO per messaggio dell'utente, sopra la risposta. Mentre Filo lavora a sinistra corre un filo: niente scritte
  // di stato, solo la trama del ragionamento e un nodo per ogni pensiero che ha fatto nascere delle azioni. Quando
  // comincia la risposta il filo si avvolge in un gomitolo col riassunto e la durata; un clic lo srotola.
  // Regole: patterns/il-filo-dell-attesa.md. Senza niente da raccontare il blocco si toglie da solo.
  // `verbi`: i verbi del riassunto per le azioni di un'altra chat (summarizeActivity).
  function createActivity(container, { verbi = null } = {}) {
    const Filo = global.SN_FILO_ATTESA;
    const wrap = document.createElement('div');
    wrap.className = 'dash-activity';
    wrap.dataset.phase = 'wait';
    wrap.dataset.filo = 'disteso';
    wrap.setAttribute('aria-busy', 'true');
    wrap.setAttribute('aria-label', 'Filo sta lavorando');
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'dash-activity-head';
    head.setAttribute('aria-expanded', 'true');
    head.hidden = true;
    const label = document.createElement('span');
    label.className = 'dash-activity-label';
    head.append(label);
    const body = document.createElement('div');
    body.className = 'dash-activity-body';
    wrap.append(head, body);
    container.appendChild(wrap);
    container.scrollTop = container.scrollHeight;

    const startedAt = Date.now();
    let phase = 'wait';
    // Ragionamento del turno per lo storico del thread: l'ultimo blocco chiuso torna con endTurn.
    let turnReasoning = '';
    let turnStartedAt = 0;
    let lastTurn = { text: '', ms: 0 };
    let sawReasoning = false;
    // Le azioni del lavoro col loro esito, nell'ordine: da qui nasce il riassunto. La stessa azione che torna
    // (confermata dopo, o finita col bottone) aggiorna la sua voce invece di contarsi due volte.
    const doneTypes = [];
    let fallito = false;
    // Le sezioni: un pensiero e le azioni che ne sono nate. `viva` è quella che riceve adesso.
    const segs = [];
    let viva = null;
    let aperta = null;
    let fermato = false;
    // Un rifiuto della regola (#530) si legge senza cercarlo: a fine lavoro il blocco resta srotolato, sul suo nodo.
    let tieniAperto = false;
    let nodoDaAprire = null;
    let inDiretta = true;
    let fineLavoro = 0;
    let anonime = 0;
    const trascritti = new Map();
    const comandiVivi = new Map();
    const fineDelVivo = (a) => {
      const c = a && a._callId ? comandiVivi.get(a._callId) : null;
      if (!c) return;
      c.el.remove();
      comandiVivi.delete(a._callId);
    };
    const segDellaChiamata = (id) => segs.find((s) => s.attese.has(id) || s.voci.some((v) => v.a && v.a._callId === id));

    const followThread = () => {
      const near = container.scrollHeight - container.scrollTop - container.clientHeight < 48;
      if (near) container.scrollTop = container.scrollHeight;
    };
    const setPhase = (p) => {
      phase = p;
      wrap.dataset.phase = p;
      if (p === 'done') { wrap.removeAttribute('aria-busy'); wrap.removeAttribute('aria-label'); }
    };
    const segDi = (el) => segs.find((x) => x.el === el || x.el.contains(el)) || null;
    const cambiDi = (seg) => [...seg.esiti.querySelectorAll('[data-cambi]')].flatMap((r) => r.dataset.cambi.split(' ')).filter(Boolean);
    // Il fiocco tirato fa quello che fa «annulla» sulla pastiglia dei cambi: la stessa strada, per i cambi del suo nodo.
    const tira = (el, verso) => {
      const s = segDi(el);
      const C = global.SN_DASH_CAMBI;
      return s && C && C.tiraCambi ? C.tiraCambi(wrap, cambiDi(s), verso) : Promise.resolve({ ok: false });
    };
    const filo = Filo.crea({ wrap, body, tira, apri: (el) => { const s = segs.find((x) => x.el === el); if (s) apri(s); } });
    // Lo stato dei cambi del nodo arriva dal main dopo: il fiocco si scioglie, si riannoda, o torna puntino se non si annulla.
    wrap.addEventListener('dash-cambi-stato', (e) => {
      const s = segDi(e.target);
      if (s && s.nodo) segnoDelNodo(s);
    });

    function apri(seg, forza = null) {
      if (seg.stato === 'coda') return;
      const v = forza === null ? aperta !== seg : forza;
      // Un nodo che è solo un bottone sotto la risposta (un link aperto) non ha niente da mostrare dentro.
      if (v && !seg.cot && !seg.corpo.querySelector('.dash-activity-note, .dash-activity-trascritto') && !seg.esiti.childElementCount) return;
      if (aperta && aperta !== seg) { aperta.corpo.hidden = true; aperta.el.classList.remove('dash-activity-seg-aperta'); aperta.testa.setAttribute('aria-expanded', 'false'); }
      // A metà dello srotolamento la tendina ha l'altezza di prima: la sezione aperta ci finirebbe sotto, tagliata.
      if (body.style.maxHeight && body.style.maxHeight !== '0px') body.style.maxHeight = '';
      aperta = v ? seg : null;
      seg.corpo.hidden = !v;
      seg.el.classList.toggle('dash-activity-seg-aperta', v);
      seg.testa.setAttribute('aria-expanded', v ? 'true' : 'false');
      if (v) seg.corpo.scrollTop = seg.stato === 'pensa' ? seg.corpo.scrollHeight : 0;
      filo.sveglia();
      followThread();
    }

    function nuovaSeg(stato) {
      const el = document.createElement('div');
      el.className = 'dash-activity-seg';
      const testa = document.createElement('button');
      testa.type = 'button';
      testa.className = 'dash-activity-seg-head';
      testa.setAttribute('aria-expanded', 'false');
      const eti = document.createElement('span');
      eti.className = 'dash-activity-seg-label';
      testa.append(eti);
      const trama = document.createElement('div');
      trama.className = 'dash-activity-trama';
      trama.tabIndex = 0;
      trama.setAttribute('role', 'button');
      trama.setAttribute('aria-label', 'Il ragionamento in corso');
      const tramaTesto = document.createElement('span');
      trama.append(tramaTesto);
      const corpo = document.createElement('div');
      corpo.className = 'dash-activity-seg-body';
      corpo.hidden = true;
      const esiti = document.createElement('div');
      esiti.className = 'dash-activity-esiti';
      corpo.append(esiti);
      el.append(testa, trama, corpo);
      // La coda (l'ultimo pensiero) resta l'ultima: chi arriva dopo la risposta le passa davanti.
      const coda = segs.find((s) => s.stato === 'coda');
      body.insertBefore(el, coda ? coda.el : null);
      const seg = { el, testa, eti, trama, tramaTesto, corpo, esiti, cot: null, testo: '', voci: [], attese: new Set(), nodo: null, esito: null, stato: '' };
      testa.addEventListener('click', () => apri(seg));
      // Un titolo tagliato coi puntini si legge intero all'hover; un clic apre il nodo, dove sta per esteso (#2935).
      testa.addEventListener('mouseenter', () => {
        const vivo = [...comandiVivi.values()].find((c) => c.seg === seg);
        if (vivo) testa.title = vivo.comando;
        else if (global.SN_FILO_ATTESA.tagliata(eti)) testa.title = eti.textContent.replace(/\s+/g, ' ').trim(); else testa.removeAttribute('title');
      });
      trama.addEventListener('click', () => apri(seg));
      trama.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apri(seg); }
      });
      if (coda) segs.splice(segs.indexOf(coda), 0, seg); else segs.push(seg);
      statoSeg(seg, stato);
      return seg;
    }
    function statoSeg(seg, stato) {
      seg.stato = stato;
      seg.el.dataset.stato = stato;
      if (stato === 'coda') { seg.corpo.hidden = false; if (aperta === seg) aperta = null; }
    }
    // Il pensiero ha fatto nascere delle azioni: il filo si annoda sulla sua riga.
    function annoda(seg, testo) {
      if (seg.stato !== 'agisce') {
        if (seg.stato === 'coda') seg.corpo.hidden = aperta !== seg;
        statoSeg(seg, 'agisce');
      }
      if (testo) scrivi(seg, testo);
      if (!seg.nodo) seg.nodo = filo.nodo(seg.el, seg.titolo || seg.eti.textContent);
    }
    // `t`: una frase, o i pezzi di un titolo che porta un testo altrui (#2648).
    function scrivi(seg, t) {
      const chiave = Array.isArray(t) ? JSON.stringify(t) : t;
      if (seg.chiave === chiave || (!Array.isArray(t) && seg.chiave == null && seg.eti.textContent === t)) return;
      seg.chiave = chiave;
      seg.titolo = t;
      if (Array.isArray(t)) global.SN_FILO_ATTESA.scriviInRiga(seg.eti, t); else seg.eti.textContent = t;
      if (seg.nodo) seg.nodo.titolo(t);
    }
    const completa = (seg) => seg.voci.length > 0 && seg.voci.length >= seg.attese.size;
    // Niente da raccontare: nessuna azione attesa o arrivata, nessun ragionamento, nessuna nota.
    const vuoto = (seg) => !seg.voci.length && !seg.attese.size && !seg.testo
      && !seg.corpo.querySelector('.dash-activity-note, .dash-activity-trascritto') && !seg.esiti.childElementCount;
    // Tutti gli esiti del nodo sono arrivati (o il giro è finito): il titolo diventa quello vero e il nodo tiene
    // o cede. Cede solo se nessuna delle sue azioni è andata: il filo non mente sull'esito.
    function chiudiNodo(seg) {
      if (!seg.voci.length) return;
      scrivi(seg, Filo.titoloNodo(seg.voci.map((x) => x.voce)));
      if (seg.nodo) segnoDelNodo(seg);
      if (seg.esito || !seg.nodo) return;
      seg.esito = seg.voci.every((x) => x.voce.esito === 'fallita') ? 'cede' : 'tiene';
      if (seg.esito === 'cede') seg.nodo.cede(); else seg.nodo.tiene();
    }
    // #1374 — il segno dice il tipo: fiocco finché almeno un cambio del nodo si annulla o è annullato, sciolto quando
    // lo sono tutti; un cambio che non si annulla (il valore di prima è un segreto) non fa fiocco.
    function segnoDelNodo(seg) {
      const righe = [...seg.esiti.querySelectorAll('[data-cambi]')];
      const stati = righe.map((r) => r.dataset.cambiStato || 'annullabile');
      const conFiocco = !stati.length || stati.some((x) => x !== 'fisso');
      const voci = seg.voci.map((x) => ({ ...x.voce, cambi: conFiocco && !!x.voce.cambi }));
      const tipo = Filo.tipoNodo(voci);
      seg.nodo.tipo(tipo);
      seg.nodo.cambi(tipo === 'fiocco' ? cambiDi(seg) : []);
      if (tipo === 'fiocco') seg.nodo.sciolto(stati.length > 0 && stati.every((x) => x === 'annullato' || x === 'fisso') && stati.includes('annullato'));
    }
    function togliSeg(seg) {
      const i = segs.indexOf(seg);
      if (i >= 0) segs.splice(i, 1);
      if (viva === seg) viva = null;
      if (aperta === seg) aperta = null;
      seg.el.remove();
    }
    function chiudiSeg(seg) {
      if (!seg) return;
      if (seg.stato === 'agisce') chiudiNodo(seg);
      if (viva === seg) viva = null;
    }
    // Il gomitolo e la riga col riassunto.
    function riassunto() {
      const ms = (fineLavoro || Date.now()) - startedAt;
      const fatto = summarizeActivity(doneTypes, sawReasoning, verbi);
      const qualcosa = doneTypes.some((v) => global.SN_ESITO.conta(v.esito));
      if (fermato) return `Fermato · ${qualcosa ? `${fatto.charAt(0).toLowerCase()}${fatto.slice(1)} · ` : ''}${fmtActivityDuration(ms)}`;
      return `${fatto} · ${fmtActivityDuration(ms)}`;
    }
    // Una riga arrivata a lavoro finito (l'impostazione confermata dopo la risposta) rifà il riassunto, non il cronometro.
    function rifaiTesta() {
      label.textContent = fallito && !fermato ? `Tentativo non riuscito · ${riassunto()}` : riassunto();
    }
    // Ritorna la voce di prima con il suo esito quando l'azione era già contata, altrimenti null.
    function contaAzione(type, a, failed) {
      const E = global.SN_ESITO;
      const tipo = String(type || '').toUpperCase();
      let esito = E.FATTO;
      if (failed) esito = E.FALLITO;
      else if (a && tipo !== 'FERMATA') esito = E.esitoAzione(a);
      const gia = a ? doneTypes.find((v) => v.a === a || (a._callId && v.a && v.a._callId === a._callId)) : null;
      if (!gia) { doneTypes.push({ type: tipo, esito, a }); return null; }
      const prima = gia.esito;
      gia.type = tipo;
      gia.esito = esito;
      gia.a = a;
      return { prima, voce: gia };
    }
    const haCose = () => sawReasoning || segs.some((s) => s.testo || s.corpo.querySelector('.dash-activity-note, .dash-activity-row, .dash-activity-cmd, .dash-activity-trascritto'));
    let tendina = 0;
    function tendi(aperto, dur) {
      const mio = ++tendina;
      if (aperto) {
        body.hidden = false;
        if (dur <= 0) { body.style.maxHeight = ''; body.style.opacity = ''; return; }
        body.style.maxHeight = '0px';
        body.style.opacity = '0';
        requestAnimationFrame(() => {
          if (mio !== tendina) return;
          body.style.maxHeight = `${body.scrollHeight}px`;
          body.style.opacity = '';
        });
        setTimeout(() => { if (mio === tendina) body.style.maxHeight = ''; filo.sveglia(); }, dur + 40);
      } else {
        if (dur <= 0) { body.hidden = true; return; }
        body.style.maxHeight = `${body.scrollHeight}px`;
        void body.offsetHeight;
        body.style.maxHeight = '0px';
        body.style.opacity = '0';
        setTimeout(() => { if (mio === tendina) body.hidden = true; }, dur + 40);
      }
    }
    function mostraTesta() {
      label.textContent = riassunto();
      if (!head.hidden) return;
      head.hidden = false;
      requestAnimationFrame(() => { wrap.dataset.testa = '1'; });
    }
    function avvolgi() {
      if (wrap.dataset.filo === 'gomitolo') return;
      if (!haCose()) { wrap.classList.add('dash-activity-vuoto'); return; }
      wrap.classList.remove('dash-activity-vuoto');
      mostraTesta();
      wrap.dataset.filo = 'gomitolo';
      head.setAttribute('aria-expanded', 'false');
      head.title = 'Mostra cosa ha fatto Filo, o trascinalo in un\'altra chat';
      const dur = filo.avvolgi(1);
      tendi(false, dur);
    }
    function srotola() {
      wrap.dataset.filo = phase === 'done' || phase === 'answer' ? 'srotolato' : 'disteso';
      head.setAttribute('aria-expanded', 'true');
      head.title = 'Riavvolgi';
      body.hidden = false;
      const dur = filo.durataGomitolo();
      if (dur > 0) { body.style.maxHeight = '0px'; body.style.opacity = '0'; }
      filo.avvolgi(0);
      tendi(true, dur);
      followThread();
    }
    head.addEventListener('click', () => { if (wrap.dataset.filo === 'gomitolo') srotola(); else avvolgi(); });
    // Il testo che sembrava la risposta era una nota: il lavoro riprende, il gomitolo si srotola.
    function torna() {
      wrap.classList.remove('dash-activity-vuoto');
      if (phase !== 'answer') return;
      if (viva && viva.stato === 'coda') { statoSeg(viva, 'pensa'); viva.corpo.hidden = aperta !== viva; }
      if (wrap.dataset.filo === 'gomitolo') srotola();
      wrap.dataset.filo = 'disteso';
      head.hidden = true;
      delete wrap.dataset.testa;
      filo.riapri();
    }
    // Dove va un esito che arriva: nella sezione viva se sta pensando o agendo, altrimenti in una nuova.
    function bersaglio() {
      if (viva && (viva.stato === 'agisce' || viva.stato === 'pensa')) return viva;
      return nuovaSeg('agisce');
    }
    function trova(a) {
      if (!a) return null;
      for (const s of segs) {
        const x = s.voci.find((v) => v.a === a || (a._callId && v.a && v.a._callId === a._callId));
        if (x) return { seg: s, x };
      }
      return null;
    }
    // Un esito registrato nel nodo. `a` è l'azione, quando c'è: la stessa azione confermata dopo aggiorna la sua voce.
    function registra(voce, a = null) {
      fineDelVivo(a);
      if (inDiretta && !fermato) torna();
      const L = global.SN_ACTION_LEVELS;
      // Quella scritta dal main vale per prima: sa leggere i comandi, la pagina no.
      if (a && typeof a._natura === 'string') voce.natura = a._natura;
      else if (L && L.natura) voce.natura = L.natura(a || { type: voce.tipo });
      const gia = trova(a);
      let seg;
      if (gia) {
        seg = gia.seg;
        gia.x.voce = voce;
        gia.x.a = a;
      } else {
        seg = bersaglio();
        annoda(seg);
        seg.voci.push({ voce, a });
      }
      if (completa(seg) || !inDiretta || phase === 'done') chiudiNodo(seg);
      if (phase !== 'done' && !fermato && inDiretta) setPhase('act');
      return seg;
    }
    function esitoDi(a, failed, tipo) {
      if (String(tipo || '').toUpperCase() === 'FERMATA') return 'fallita';
      if (a && a._confirm && !a._rifiutata) return 'chiesta';
      return failed ? 'fallita' : 'ok';
    }
    function aggiungiEsito(seg, el) {
      seg.esiti.appendChild(el);
      filo.sveglia();
      followThread();
    }

    return {
      el: wrap,
      // Un pezzo di ragionamento vero dal modello: scorre come trama sulla riga viva.
      pushReasoning(text) {
        if (phase === 'done' || fermato || !text) return;
        if (inDiretta) torna();
        sawReasoning = true;
        if (!turnReasoning) turnStartedAt = Date.now();
        turnReasoning += text;
        let seg = viva;
        if (!seg || (seg.stato !== 'pensa' && seg.stato !== 'coda')) {
          chiudiSeg(seg);
          seg = viva = nuovaSeg('pensa');
        }
        if (!seg.cot) {
          seg.cot = document.createElement('div');
          seg.cot.className = 'dash-activity-reasoning';
          seg.corpo.insertBefore(seg.cot, seg.corpo.firstChild);
        }
        seg.testo += text;
        seg.cot.textContent = seg.testo;
        seg.tramaTesto.textContent = seg.testo.replace(/\s+/g, ' ').trim().slice(-90);
        if (aperta === seg) seg.corpo.scrollTop = seg.corpo.scrollHeight;
        if (seg.stato === 'pensa') { setPhase('reason'); filo.pensa(); }
        followThread();
      },
      // È partito il testo di una risposta: l'ultimo pensiero diventa la coda e il filo si avvolge. Se poi arriva
      // un'azione, quel testo era una nota e il lavoro riprende (torna).
      answerStarted() {
        closeTurnReasoning();
        if (fermato || phase === 'done') return;
        if (viva && viva.stato === 'agisce' && !completa(viva)) return;
        if (viva && viva.stato === 'pensa') statoSeg(viva, 'coda');
        else chiudiSeg(viva);
        fineLavoro = Date.now();
        setPhase('answer');
        filo.chiudi();
        if (tieniAperto) mostraTesta(); else avvolgi();
      },
      // Il modello ha nominato un'azione (`callId`) o ne dice l'avanzamento: la riga lo dice subito, il filo si
      // annoda e si tende. Le azioni chiamate insieme fanno un nodo solo.
      working(text, callId) {
        if (phase === 'done' || fermato || !text) return;
        closeTurnReasoning();
        torna();
        let seg = viva;
        const nuova = callId !== undefined;
        if (!seg || seg.stato === 'fermato' || (seg.stato === 'agisce' && nuova && completa(seg))) {
          chiudiSeg(seg);
          seg = viva = nuovaSeg('agisce');
        }
        if (nuova) seg.attese.add(callId || `#${++anonime}`);
        annoda(seg, completa(seg) ? '' : text);
        setPhase('act');
        filo.agisce();
        followThread();
      },
      // Il testo che una trascrizione scrive mentre lavora (#1815.1): cresce in fondo al suo nodo, che resta chiuso finché
      // non lo si apre. `intero`: l'esito, che vale solo se in diretta non era arrivato niente.
      trascritto(callId, testo, { intero = false } = {}) {
        if (!testo || (!intero && (phase === 'done' || fermato))) return;
        const id = String(callId || '');
        let el = trascritti.get(id);
        if (el && intero) return;
        if (!el) {
          el = document.createElement('div');
          el.className = 'dash-activity-trascritto';
          trascritti.set(id, el);
          (segDellaChiamata(id) || bersaglio()).corpo.appendChild(el);
        }
        el.append(testo);
        if (aperta && aperta.corpo.contains(el)) { filo.sveglia(); followThread(); }
      },
      // A che punto è un comando che gira (#4313): il titolo del suo nodo cambia sul posto, l'uscita scorre dentro.
      comandoVivo(callId, vivo) {
        const id = String(callId || '');
        const seg = segDellaChiamata(id);
        if (!seg || !id) return;
        let c = comandiVivi.get(id);
        if (!c) {
          c = { ...comandoInDiretta(vivo.comando), seg, comando: vivo.comando || '' };
          c.el.classList.add('dash-activity-cmd');
          comandiVivi.set(id, c);
          aggiungiEsito(seg, c.el);
        }
        c.aggiorna(vivo);
        if (!fermato) scrivi(seg, aChePunto(vivo));
      },
      // Una chiamata che il main non ha fatto partire perché ripeteva una proposta che aspetta già l'OK (#2796.1): il nodo
      // non l'aspetta più, e se resta vuoto se ne va invece di dire «Non partita».
      ritira(callId) {
        for (const s of [...segs]) if (s.attese.delete(callId) && vuoto(s)) togliSeg(s);
      },
      // Fine di un giro con azioni: il nodo si chiude anche se qualche esito non è arrivato.
      fineGiro() {
        if (viva && viva.stato === 'agisce') chiudiNodo(viva);
      },
      // Il turno è tornato dal main: da qui in poi le righe raccontano, non fanno ripartire il filo.
      fineDiretta() { inDiretta = false; },
      // Una riga di azione: icona e due parole («Timer avviato · 5 min»), dentro il nodo della sua azione.
      // `failed`: la riga resta (è successo qualcosa) ma il riassunto non la conta.
      addRow(type, chiave, text, failed = false, cambi = null, a = null, title = '', parti = null) {
        closeTurnReasoning();
        const gia = contaAzione(type, a, failed);
        const seg = registra({
          tipo: type, testo: text, esito: esitoDi(a, failed, type), cambi: Array.isArray(cambi) && cambi.some(Boolean), ...(parti ? { parti } : {}),
        }, a);
        const riga = makeActivityRow(chiave, parti || text, cambi, title);
        segnaSistema(riga, a);
        const fermato = a && a._output && a._output.blocked === 'guardiano' ? a._output.file : '';
        if (fermato) global.SN_DASH_ATT_FILE.nomeCheApre(riga.querySelector('.dash-altrui'), fermato);
        // Un'azione, una riga: la domanda o la proposta diventa la sua risposta (OK, no, guasto) nello stesso posto, come
        // nella chat riaperta. Due frasi che si contraddicono no (#2789).
        if (gia && gia.voce.riga && gia.voce.riga.isConnected) gia.voce.riga.replaceWith(riga);
        else aggiungiEsito(seg, riga);
        if (a) (gia ? gia.voce : doneTypes[doneTypes.length - 1]).riga = riga;
        if (seg.nodo && seg.esito) segnoDelNodo(seg);
        if (phase === 'done') rifaiTesta();
      },
      // Esito di un comando eseguito subito (livello 1): riga di comando e output, nel suo nodo.
      addCommand(out, spiegazione = '', a = null) {
        closeTurnReasoning();
        const gia = contaAzione('ESEGUI_COMANDO', a, false);
        // Spiegazione e comando li ha scritti il modello: nel titolo del nodo stanno nel loro riquadro (#2648).
        const cosa = String(spiegazione || (out && out.command) || '').replace(/\s+/g, ' ').trim();
        // «Fermato» solo a comando morto davvero (#4313).
        let com = 'Eseguito · ';
        if (out && out.ancoraVivo) com = 'Non sono riuscito a fermarlo · ';
        else if (out && out.fermato) com = `Fermato dopo ${fmtActivityDuration(out.durationMs)} · `;
        const seg = registra({
          tipo: 'ESEGUI_COMANDO', testo: `${com}${cosa || 'comando'}`, esito: 'ok', conParoleSue: com !== 'Eseguito · ',
          ...(cosa ? { parti: [com, { citazione: cosa, nuda: true }] } : {}),
        }, a);
        const el = renderCommandResult(out, spiegazione);
        el.classList.add('dash-activity-cmd');
        if (gia && gia.voce.riga && gia.voce.riga.isConnected) gia.voce.riga.replaceWith(el);
        else aggiungiEsito(seg, el);
        if (a) (gia ? gia.voce : doneTypes[doneTypes.length - 1]).riga = el;
        if (phase === 'done') rifaiTesta();
      },
      // Un'azione che in chat è un bottone (un link aperto) o che il registro ha scartato: il nodo la conta e la
      // nomina, la riga non c'è.
      azioneSenzaRiga(a, { scartata = false } = {}) {
        if (!a) return;
        const tipo = String(a.type || '').toUpperCase();
        const fallita = scartata || a._executed === false;
        const o = a._output || {};
        let dettaglio = '';
        try { if (tipo === 'NAVIGA') dettaglio = new URL(String(a.url || o.url || '')).hostname.replace(/^www\./, ''); } catch (_) {}
        // Il nome del file viene dal percorso dato dal modello: nel titolo sta nel suo riquadro (#2648).
        const nome = tipo === 'APRI_FILE' ? String((self.SN_URL_NAV ? self.SN_URL_NAV.pulisciPercorso(a.percorso || a.path) : (a.percorso || a.path)) || '').split(/[\\/]/).pop().trim() : '';
        if (nome) dettaglio = [{ citazione: nome, nuda: true }];
        const testo = fallita ? (FAILED_LABELS[tipo] || 'Azione non riuscita') : '';
        registra({ tipo, testo, dettaglio, esito: a._confirm ? 'chiesta' : (fallita ? 'fallita' : 'ok') }, a);
      },
      // La bolla di un giro che NON era l'ultimo («Provo subito tutti e tre…») diventa una nota del suo nodo.
      absorbBubble(bubble, grezzo = '') {
        if (!bubble || !bubble.isConnected) return;
        const text = (bubble.textContent || '').trim();
        bubble.remove();
        this.aggiungiNota(text, grezzo);
      },
      // Il testo di un giro venuto dopo una parte di risposta (#1167): la bolla resta, la nota entra qui.
      // `grezzo`: il testo com'era scritto, da cui dropNote la riconosce anche se era formattata.
      aggiungiNota(testo, grezzo = '') {
        const text = String(testo || '').trim();
        if (!text) return;
        const note = document.createElement('div');
        note.className = 'dash-activity-note';
        note.textContent = text;
        note._grezzo = String(grezzo || '').trim();
        const seg = viva && viva.stato === 'agisce' ? viva : bersaglio();
        seg.corpo.insertBefore(note, seg.esiti);
        filo.sveglia();
        followThread();
      },
      // La nota che il main ha promosso a risposta non resta anche qui: una frase sola, nella bolla. Il main può averne
      // presa una qualunque del turno, non l'ultima (#1921.4).
      dropNote(text) {
        const t = String(text || '').trim();
        if (!t) return;
        const nota = [...body.querySelectorAll('.dash-activity-note')].reverse()
          .find((n) => n._grezzo === t || (n.textContent || '').trim() === t);
        if (nota) nota.remove();
      },
      endTurn() {
        closeTurnReasoning();
        const t = lastTurn;
        lastTurn = { text: '', ms: 0 };
        return t;
      },
      // Fermato dall'utente: il filo si taglia, la riga in corso resta col ragionamento a metà e il blocco NON si
      // richiude, perché chi ferma vuole vedere cosa era stato fatto.
      taglia() {
        if (fermato || phase === 'done') return;
        fermato = true;
        closeTurnReasoning();
        if (!fineLavoro) fineLavoro = Date.now();
        if (viva && (viva.stato === 'pensa' || viva.stato === 'coda') && wrap.dataset.filo !== 'gomitolo') {
          statoSeg(viva, 'fermato');
          scrivi(viva, global.SN_CHAT_ERRORS.FERMATO_QUI);
          apri(viva, true);
        }
        for (const c of comandiVivi.values()) scrivi(c.seg, 'Sto fermando il comando…');
        filo.taglia();
        wrap.dataset.fermato = '1';
        wrap.classList.remove('dash-activity-vuoto');
        if (wrap.dataset.filo !== 'gomitolo') {
          wrap.dataset.filo = 'srotolato';
          head.setAttribute('aria-expanded', 'true');
          head.title = 'Riavvolgi';
          mostraTesta();
        }
        setPhase('done');
        followThread();
      },
      get fermato() { return fermato; },
      // Fine di tutto il lavoro: la riga diventa il riassunto. `failed`: interrotto da un guasto, il blocco resta
      // e lo dice. `durataMs`: quanto è durato un lavoro ridisegnato dopo, che il cronometro non ha visto.
      finish({ failed = false, durataMs = null } = {}) {
        closeTurnReasoning();
        inDiretta = false;
        fallito = !!failed;
        if (Number.isFinite(durataMs) && durataMs >= 0) fineLavoro = startedAt + durataMs;
        for (const s of [...segs]) {
          if (s.stato !== 'agisce') continue;
          if (s.voci.length) { chiudiNodo(s); continue; }
          // #1188 — senza un'azione nominata non c'è niente che non sia partito: era il posto di una nota, poi
          // diventata la risposta. Vuota se ne va, con una nota resta com'è.
          if (!s.attese.size) { if (vuoto(s)) togliSeg(s); continue; }
          // Nominata ma mai partita (fermata prima, o persa per strada): il nodo non tiene e la riga lo dice.
          scrivi(s, fermato ? global.SN_CHAT_ERRORS.FERMATO_QUI : 'Non partita');
          if (s.nodo && !s.esito) { s.esito = 'cede'; s.nodo.cede(); }
        }
        if (viva && viva.stato === 'pensa') statoSeg(viva, fermato ? 'fermato' : 'coda');
        viva = null;
        if (!haCose() && !fermato) { filo.distruggi(); wrap.remove(); setPhase('done'); return; }
        if (!fineLavoro) fineLavoro = Date.now();
        setPhase('done');
        if (fermato) {
          filo.taglia();
          label.textContent = riassunto();
          return;
        }
        filo.chiudi();
        wrap.classList.remove('dash-activity-vuoto');
        // Srotolato dall'utente mentre arrivava la risposta: la sua scelta resta.
        if (tieniAperto && wrap.dataset.filo === 'gomitolo') srotola();
        else if (tieniAperto) {
          wrap.dataset.filo = 'srotolato';
          head.setAttribute('aria-expanded', 'true');
          head.title = 'Riavvolgi';
        }
        if (wrap.dataset.filo === 'srotolato') mostraTesta(); else avvolgi();
        if (tieniAperto && nodoDaAprire) apri(nodoDaAprire, true);
        label.textContent = failed ? `Tentativo non riuscito · ${riassunto()}` : riassunto();
        if (failed) wrap.dataset.failed = '1';
      },
      remove() { filo.distruggi(); wrap.remove(); },
      mostra(a) {
        tieniAperto = true;
        const g = trova(a);
        if (g) nodoDaAprire = g.seg;
        if (phase !== 'done') return;
        if (wrap.dataset.filo === 'gomitolo') srotola();
        if (nodoDaAprire) apri(nodoDaAprire, true);
      },
    };

    function closeTurnReasoning() {
      if (!turnReasoning) return;
      lastTurn = { text: turnReasoning, ms: Date.now() - turnStartedAt };
      turnReasoning = '';
    }
  }

  global.SN_DASH_ATT_BLOCCO = { createActivity };
})(typeof globalThis !== 'undefined' ? globalThis : window);
