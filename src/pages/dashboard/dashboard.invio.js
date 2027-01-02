// La home: l'invio di un messaggio, il tasto invia/ferma, la ripresa di un turno fermato e i seguiti in fila.
// Fetta di dashboard.js: solo dichiarazioni, lo stato e il cablaggio restano lì (patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md).

'use strict';

function riprendiDopoOk(voci) {
  sending = true;
  aggiornaTasto();
  threadHistory.push({ role: 'user', text: DOPO_OK, interno: true });
  runTurnAndContinue({ userMessage: DOPO_OK, internal: true, dopoOk: voci }).catch(() => {});
}
async function riscattaDallaChat(testo) {
  const W = window.SN_WALLET;
  if (!W || !W.codesFromInput(testo).length) return null;
  let rr = null;
  try { rr = await send({ type: MSG.WALLET_REDEEM, code: testo }); } catch (_) { return null; }
  if (!rr || !rr.message || (!rr.ok && NON_ERA_UN_INVITO.has(rr.status))) return null;
  return rr;
}

// `daModello`: il testo viene da un suggerimento della home, non dalle dita dell'utente (#810).
// `soloTesto`: parte solo `text`, e la bozza nella barra (testo, allegati, citazione) resta dov'è. `daFuori`: quel
// testo porta un nome scelto da altri.
async function submitMessage(text, { daModello = false, soloTesto = false, daFuori = false } = {}) {
  if ((!text && pendingImages.length === 0 && pendingFiles.length === 0 && !riferimenti.length && (soloTesto || !Rispondi.commenti())) || sending) return;
  barra?.inviata();
  const c = soloTesto && text ? composizione(text, { daFuori, incollati: daFuori ? [text] : [], cartella: AppFile.parte() }) : prendiComposizione(text);
  await inviaComposto(c, { daModello });
}
// Una domanda nata da un'app della colonna (#2407): mentre Filo risponde aspetta nel campo, se è vuoto.
function chiediDallaColonna(testo, { daFuori = false } = {}) {
  if (!sending) { submitMessage(testo, { soloTesto: true, daFuori }); return; }
  if (inputEl.value.trim()) { try { self.SN_POPUP?.showToast?.('Filo sta rispondendo: chiediglielo appena finisce.'); } catch (_) {} return; }
  inputEl.value = testo;
  inputEl.dispatchEvent(new Event('input'));
  if (daFuori) { testoDaFuori = true; ricordaDaFuori(testo); }
  inputEl.focus();
}
// Quello che parte col messaggio, preso dalla barra che si svuota. `scritto`, `file` e `percorsi` servono a
// rimetterlo nella barra com'era (un seguito che non parte, #1296).
const DOMANDA_SOLO_IMMAGINI = 'Descrivi questa immagine.';
const domandaDi = (c) => c.text || DOMANDA_SOLO_IMMAGINI;
function prendiComposizione(text) {
  // Le citazioni nel campo, coi loro commenti: le parole del messaggio diventano tutti i commenti, in ordine (#2346).
  const conCitate = Rispondi.prendi(String(text || ''));
  if (conCitate) text = conCitate.testo;
  // Un messaggio che non viene dalla casella (una scelta cliccata, l'avviso di un sito) è scritto lo stesso.
  const scritto = conCitate ? conCitate.testo : inputEl.value.trim() ? inputEl.value : String(text || '');
  // Un commento incollato sotto una citazione vale come il campo incollato: il messaggio è testo di altri (#1840).
  const incollato = testoDaFuori || !!(conCitate && conCitate.daFuori);
  const immagini = pendingImages.slice();
  const file = pendingFiles.slice();
  const rif = riferimenti.map((r) => ({ ...aggiornato(r), carta: r.carta }));
  const percorsi = new Map(immagini.filter((d) => percorsiImmagini.has(d)).map((d) => [d, percorsiImmagini.get(d)]));
  // Un file allegato entra come percorso: quando Filo lo apre la lettura ha la classe del file, non quella di un incollato.
  // Un riferimento porta il testo intero della carta, che può citare altri (il titolo di un documento): come incollato.
  const daFuori = incollato || immagini.length > 0 || rif.length > 0;
  const daModello = testoDelModello;
  // Un pezzo ritoccato dopo l'incolla non si ritrova più: allora vale tutto il messaggio come testo di altri.
  const pezzi = pezziDaFuori.filter((p) => p.trim());
  const ritrovati = pezzi.length > 0 && !(conCitate && conCitate.daFuori) && pezzi.every((p) => String(text || '').includes(p.trim()));
  const incollati = !incollato || !text ? [] : ritrovati ? pezzi : [String(text)];
  pezziDaFuori = [];
  testoDaFuori = false;
  testoDelModello = false;
  const daScrivere = [...file.map((f) => f.percorso), ...immagini.map((d) => percorsi.get(d))].filter(Boolean);
  clearImagePreviews();
  if (daScrivere.length) text = self.SN_RIFERIMENTI_CHAT.conFile(text || (immagini.length ? DOMANDA_SOLO_IMMAGINI : ''), daScrivere);
  // #870.1 — i riferimenti in coda al messaggio: il modello li legge interi anche nei turni dopo, la bolla li disegna.
  if (rif.length) {
    const prima = String(text || '');
    text = self.SN_RIFERIMENTI_CHAT.inCoda(text, rif);
    incollati.push(text.startsWith(prima) ? text.slice(prima.length) : text);
  }
  // Svuota subito la textarea: la bolla utente è già visibile, niente attesa.
  inputEl.value = '';
  bozzaPartita();
  autoGrowInput();
  const citata = conCitate ? conCitate.citate : null;
  const schede = Gettoni ? Gettoni.schede() : [];
  if (Gettoni) Gettoni.svuota();
  const cartella = AppFile.parte();
  return composizione(text, { immagini, daFuori, daModello, scritto, incollato, incollati, file, percorsi, citata, schede, riferimenti: rif, cartella });
}
// La forma di un messaggio sta in src/shared/composizioneChat.js: la barra la riempie, «Spiegami di più» (#2388) la manda
// col solo testo.
function composizione(text, parti = {}) {
  const t = String(text || '');
  return self.SN_COMPOSIZIONE_CHAT.nuova({ text: t, scritto: t, ...parti });
}
function bollaUtente(c) {
  const userBubble = makeBubble({ role: 'user', text: c.text });
  if (c.schede && c.schede.length) {
    window.SN_SCHEDE_IN_CHAT.nellaBolla(userBubble, testoSenzaRiferimenti(c.text), c.schede, azioniGettone);
    riferimentiNellaBolla(userBubble, c.text);
  }
  // Mostra TUTTE le immagini inviate nella bolla, ognuna ingrandibile al click.
  c.immagini.forEach((src, i) => {
    const img = document.createElement('img');
    img.src = src;
    img.className = 'dash-bubble-img';
    attachImageLightbox(img, src);
    userBubble.insertBefore(img, userBubble.childNodes[i] || null);
  });
  if (c.citata) Rispondi.citaIn(userBubble, c.citata);
  composizioni.set(userBubble, c);
  return userBubble;
}
// Un messaggio riletto dal filo: i file stanno in coda al testo (SN_RIFERIMENTI_CHAT.separaFile), le foto ancora in memoria a parte.
function composizioneDalFilo(m, foto) {
  const letto = self.SN_RIFERIMENTI_CHAT.separaFile(m.text, foto.length);
  const file = letto.file.map((p) => ({ percorso: p, nome: nomeDaPercorso(p) }));
  let scritto = letto.testo;
  if (foto.length && scritto.trim() === DOMANDA_SOLO_IMMAGINI) scritto = '';
  const citate = Rispondi.dalFilo(m.rispostaA).filter((c) => !c.manca);
  const schede = Array.isArray(m.schede) ? m.schede : [];
  return composizione(m.text, { scritto, daModello: !!m.daModello, immagini: foto.slice(), file, citata: citate.length ? citate : null, schede, riferimenti: letto.riferimenti });
}
// Il messaggio già nel campo (un secondo clic, un doppio clic) non si rimette una seconda volta: ci si torna sopra.
let rimesso = null;
function modificaMessaggio(b) {
  const c = composizioni.get(b);
  if (!c) return false;
  const testo = String(c.scritto || '').trim();
  const gia = (rimesso && rimesso.bolla === b && inputEl.value === rimesso.valore) || (!!testo && inputEl.value.includes(testo));
  if (gia) { inputEl.focus(); return true; }
  rimettiNellaCasella([c]);
  rimesso = { bolla: b, valore: inputEl.value };
  return true;
}
// Il comando sconosciuto che sta per partire come messaggio: si segna nel filo con la conversazione in cui finisce, così
// se ne va con lei (#3450).
let comandoIgnoto = '';
// `bolla`: quella del seguito che era in attesa, che diventa la bolla del messaggio.
async function inviaComposto(c, { daModello = false, bolla = null } = {}) {
  const ignoto = comandoIgnoto;
  comandoIgnoto = '';
  daModello = daModello || !!c.daModello;
  sending = true;
  scrittoQui = true;
  Comandi.lasciaNonRisolto();
  Coda.fineRisali();
  // Chi scrive altro dopo aver fermato non vuole più riprendere: l'offerta finisce qui.
  chiudiRipresa();
  aggiornaTasto();
  // Prima query dalla home → entra in stato thread.
  if (body.dataset.state !== 'thread') goThread();

  // Bolla utente. Nella storia lo stesso testo che parte: diverso, il main lo rimandava come un messaggio in più.
  const domanda = domandaDi(c);
  const rispostaA = Rispondi.perIlMain(c.citata);
  const nelloStorico = Rispondi.perLoStorico(c.citata);
  const riga = {
    role: 'user', text: domanda,
    ...(c.immagini.length ? { images: c.immagini.length } : {}),
    ...(daModello ? { daModello: true } : {}), ...(c.daFuori ? { daFuori: true } : {}),
    ...(nelloStorico ? { rispostaA: nelloStorico } : {}),
    ...(c.schede && c.schede.length ? { schede: c.schede } : {}),
  };
  if (!bolla) bubblesEl.appendChild(bollaUtente(c));
  Coda.segnaGiorni();
  bubblesEl.scrollTop = bubblesEl.scrollHeight;
  await prendiIlFilo();
  if (ignoto) Comandi.segnaNelFilo(ignoto, 0, ensureChatId());
  threadHistory.push(riga);

  await runTurnAndContinue({ userMessage: domanda, images: c.immagini, daModello, daFuori: c.daFuori, ...(rispostaA ? { rispostaA } : {}), composizione: c });
}

// Condiviso fra il primo invio e il «Riprova»: riprovare deve comportarsi come inviare.
async function runTurnAndContinue(args) {
  // Un blocco di attività per tutta la sequenza (#521): i turni automatici
  // sono passi dello stesso lavoro, non risposte diverse.
  const activity = Att.create(bubblesEl);
  const chat = ensureChatId();
  const diPrima = new Set(bubblesEl.children);
  diPrima.delete(activity.el);
  // La bolla della domanda, se c'è, è del turno: una ripresa comincia dal suo blocco.
  const domanda = activity.el.previousElementSibling;
  if (domanda && domanda.classList.contains('dash-bubble-user')) diPrima.delete(domanda);
  const segna = () => segnaIlTurno(chat, diPrima);
  segna();
  // Un turno solo: la sequenza «azione → esito → modello» la guida il main,
  // e la scheda la racconta in diretta dentro il blocco (runFiloTurn).
  const r = await runFiloTurn({ ...args, activity });
  if (r && r._chiusura) {
    const propria = r._chiusura.catch(() => {}).then(() => { activity.finish(); refreshLive().catch(() => {}); });
    const sua = r._chat;
    const fine = Promise.all([chiusuraDi(sua), propria]).then(() => { if (chiusure.get(sua) === fine) chiusure.delete(sua); });
    chiusure.set(sua, fine);
  } else {
    activity.finish({ failed: !r?.ok });
  }

  sending = false;
  // Riprendere ha senso solo nella conversazione che è ancora a schermo.
  if (r?.ok && r.stopped && activity.el.isConnected) ripresa = { nota: r._notaFermato || null, blocco: activity.el };
  else if (r?.ok && r.senzaRisposta && r._bubble && r._bubble.isConnected) {
    offriContinua(r._bubble, activity.el, {
      interrotta: r.senzaRisposta.interrotta === true, motivo: String(r.senzaRisposta.motivo || ''), tettoPassi: r.senzaRisposta.tettoPassi === true,
    });
  }
  // #782 — i passi nelle altre applicazioni sotto il blocco; da un turno fermato arrivano quando il main ha finito.
  if (r && r.fuori) mostraPassiFuori(activity.el, r.fuori, { interrotto: !r.ok, dopo: r._bubble });
  else if (r && r._chiusura) r._chiusura.then((rr) => mostraPassiFuori(activity.el, rr && rr.fuori, { interrotto: true, dopo: r._bubble })).catch(() => {});
  segna();
  if (r && r._chiusura) r._chiusura.then(segna).catch(() => {});
  aggiornaTasto();
  // Un campo in cui si sta già scrivendo (la ricerca aperta a parole, la password di una rete) si tiene il cursore.
  if (!self.SN_CAMPO_TESTO.campoDiTesto(document.activeElement)) inputEl.focus();

  // #524 — l'intervista di benvenuto si è appena chiusa: il main sta
  // compattando quello che ha imparato e generando la prima home. Lo diciamo
  // subito, la home arriva con FILO_ONBOARDING_DONE.
  if (r?.ok && r.onboardingClosed) Accoglienza.onboardingClosing();

  // Aggiorna live (potrebbe esserci un timer/sveglia appena creato).
  refreshLive().catch(() => {});
  // Le pagine che il turno ha aperto e i cambi fatti altrove entrano nel filo a schermo; i messaggi del turno ci sono già.
  Coda.allinea({ mancanti: !!args.riaggancia }).catch(() => {});
  if (riaggancioSospeso && !seguiti.length) riagganciaTurno().catch(() => {});
  // Un turno fermato, fallito o che ha chiuso l'accoglienza non manda da solo i seguiti: tornano nella casella.
  if (seguiti.length) {
    if (r?.ok && !r.stopped && !r.onboardingClosed) partiSeguito().catch(() => {});
    else rimettiSeguiti().catch(() => {});
  }
  // L'OK arrivato durante il turno: se l'utente ha scritto (un seguito) o fermato, l'esito lo legge col suo messaggio.
  const attesa = ripresaInAttesa;
  ripresaInAttesa = null;
  if (attesa && attesa.voci.length && r?.ok && !r.stopped && !sending && !seguiti.length && (!attesa.chat || attesa.chat === chatId)) {
    riprendiDopoOk(attesa.voci);
  }
  return r;
}

// #360 — «Riprova»: rimanda lo stesso messaggio senza farlo riscrivere. La bolla d'errore
// sparisce e lo storico è già a posto: un turno fallito non ci ha lasciato niente.
async function retryTurn(errBubble, args, rileggiConfig = false) {
  if (sending) return;
  sending = true;
  contaReazione('riprova');
  chiudiRipresa();
  aggiornaTasto();
  // Mancava la configurazione dei modelli: chiesta a mano si rilegge subito, senza il freno delle riletture automatiche
  // che terrebbe fermo un clic appena dopo il fallimento (#3305).
  if (rileggiConfig) await send({ type: MSG.DEFAULT_MODELS_PUBLIC }).catch(() => {});
  try { errBubble.remove(); } catch (_) {}
  await runTurnAndContinue(args);
}

// ===== Fermare e riprendere (#578) =====
// Mentre Filo lavora il posto dell'invio lo prende un quadrato, e Invio da tastiera fa la stessa cosa. Fermato, lo
// stesso posto offre di riprendere finché l'utente non scrive altro.
function aggiornaTasto() {
  preparaBozza();
  if (casellaRipresa) casellaAlSicuro.cambiato('casella');
  barra?.dillo();
  const vuoto = !inputEl.value.trim() && !pendingImages.length && !pendingFiles.length && !inArrivo.length
    && !riferimenti.length && !Rispondi.commenti();
  const quadrato = sending || (ripresa && vuoto && appenaFermato());
  // Con l'app File aperta Invio può portare a un file invece che a Filo: lo dice la lente, anche mentre Filo lavora.
  const lente = AppFile.lente();
  const modo = lente ? 'lente' : aspettaInvio && !quadrato ? 'aspetta' : ripresa && vuoto && !quadrato ? 'riprendi' : 'invia';
  if (sendBtn.dataset.modo !== modo) {
    sendBtn.dataset.modo = modo;
    sendBtn.innerHTML = { riprendi: GLIFO_RIPRENDI, aspetta: '', lente: self.SN_ICONS.search(16) }[modo] ?? GLIFO_INVIO;
    sendBtn.setAttribute('aria-label', { riprendi: 'Riprendi', aspetta: 'Parte appena le immagini sono pronte', lente: 'Vai al file' }[modo] || 'Invia');
    sendBtn.title = {
      riprendi: 'Riprendi da dove si era fermato', aspetta: 'Parte appena le immagini sono pronte: clic per annullare',
      lente: `Vai al file. ${self.SN_TASTI.etichetta('Ctrl+Invio')}: chiedi a Filo`,
    }[modo] || 'Invia';
  }
  sendBtn.disabled = quadrato && !lente;
  sendBtn.hidden = quadrato && !lente;
  if (quadrato && stopBtn.hidden) stopBtn.dataset.comparso = String(Date.now());
  stopBtn.hidden = !quadrato;
  stopBtn.disabled = !turnoVivo || turnoVivo.fermato;
}
// Il filo si taglia SUBITO, senza aspettare il main: chi ferma ha visto qualcosa che non gli torna.
function fermaTurno() {
  const t = turnoVivo;
  if (!t || t.fermato) return;
  t.fermato = true;
  contaReazione(`ferma_${t.fase}`);
  fermatoAlle = Date.now();
  setTimeout(aggiornaTasto, PAUSA_RIPRESA + 20);
  t.attivita.taglia();
  t.ferma();
  aggiornaTasto();
  send({ type: MSG.FILO_CHAT_STOP, reqId: t.reqId }).catch(() => {});
}
const scrittoDopoIlSegno = (riga) => riga.textContent.replace(/^\$ /, '');

// Il tasto destro sul blocco che lavora e sul tasto d'invio (letto da src/content/content.js): le stesse cose dei
// tasti, negli stessi momenti. Su un blocco finito, srotolare e riavvolgere come col clic sul gomitolo.
function vociAttesa(target) {
  const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
  const blocco = el && el.closest('.dash-activity');
  const tasto = el && el.closest('#stopBtn, #sendBtn');
  const nodo = el && el.closest('.dash-activity-seg, .dash-esito-trascritto');
  const trascritto = nodo && nodo.querySelector('.dash-activity-trascritto');
  // Un comando, mentre gira e dopo (#4313): si copia, e quello partito da un «sì» si ferma dal suo riquadro.
  const comando = (el && el.closest('.dash-cmd-result')) || (nodo && nodo.querySelector('.dash-cmd-result'));
  const rigaComando = comando && comando.querySelector('.dash-cmd-line');
  const uscita = comando && comando.querySelector('.dash-cmd-output:not(.dash-cmd-output-empty)');
  if (!blocco && !tasto && !trascritto && !rigaComando && !uscita) return [];
  const voci = [];
  if (comando && comando._ferma) voci.push({ type: 'item', label: 'Ferma', onClick: () => comando._ferma() });
  if (rigaComando) voci.push({ type: 'item', label: 'Copia il comando', onClick: () => window.SN_AZIONI_MESSAGGIO.copiaTesto(scrittoDopoIlSegno(rigaComando)) });
  if (uscita) voci.push({ type: 'item', label: 'Copia l\'uscita', onClick: () => window.SN_AZIONI_MESSAGGIO.copiaTesto(uscita.textContent) });
  if (trascritto) voci.push({ type: 'item', label: 'Copia la trascrizione', onClick: () => window.SN_AZIONI_MESSAGGIO.copiaTesto(trascritto.textContent) });
  if (tasto && AppFile.lente()) voci.push({ type: 'item', label: 'Chiedi a Filo', onClick: () => inputForm.requestSubmit() });
  const t = turnoVivo;
  if (t && !t.fermato && (tasto || t.attivita.el === blocco)) voci.push({ type: 'item', label: 'Ferma', onClick: () => fermaTurno() });
  if (ripresa && !sending && (tasto || ripresa.blocco === blocco)) voci.push({ type: 'item', label: 'Riprendi da dove si era fermato', onClick: () => riprendi() });
  const testa = blocco && blocco.querySelector('.dash-activity-head');
  if (testa && !testa.hidden && blocco.dataset.phase === 'done') {
    voci.push({ type: 'item', label: blocco.dataset.filo === 'gomitolo' ? 'Srotola' : 'Riavvolgi', onClick: () => testa.click() });
  }
  return voci;
}
// Il testo copiato da una bolla (#1463), con la tastiera, il Copia del sistema o quello del tasto destro: si conta il
// ruolo della bolla dove comincia la selezione, mai cosa c'è dentro né cosa va negli appunti.
function ruoloDellaBolla(nodo) {
  const el = nodo && nodo.nodeType === 1 ? nodo : (nodo && nodo.parentElement) || null;
  if (!el || !bubblesEl.contains(el)) return '';
  if (el.closest('.dash-activity')) return 'attivita';
  const bolla = el.closest('.dash-bubble');
  if (!bolla) return '';
  return bolla.classList.contains('dash-bubble-user') ? 'utente' : 'risposta';
}
function contaCopia(...nodi) {
  const ruolo = nodi.map(ruoloDellaBolla).find(Boolean);
  if (!ruolo) return;
  try { Promise.resolve(send({ type: MSG.CONTATORI_EVENTO, misura: 'copia', ruolo })).catch(() => {}); } catch (_) {}
}
// Riprendere non riesegue niente: le azioni già fatte stanno nello storico come tali, e il modello le vede.
async function riprendi() {
  if (sending || !ripresa) return;
  const { nota, continuaFuori } = ripresa;
  const testo = ripresa.messaggio || RIPRENDI;
  contaReazione(ripresa.reazione || 'riprendi');
  chiudiRipresa();
  sending = true;
  aggiornaTasto();
  // Dopo i 40 passi (#782) riprendere, da qualunque tasto, vuol dire altri 40: il main li concede prima del turno.
  if (continuaFuori) await send({ type: MSG.FUORI_CONTINUA, chatId: continuaFuori }).catch(() => {});
  if (nota && nota.isConnected) nota.remove();
  threadHistory.push({ role: 'user', text: testo, interno: true });
  await runTurnAndContinue({ userMessage: testo, internal: true });
}
function rigaDeiTasti(bolla) {
  let riga = bolla.querySelector('.dash-bubble-actions');
  if (!riga) {
    riga = document.createElement('div');
    riga.className = 'dash-bubble-actions';
    bolla.appendChild(riga);
  }
  return riga;
}
// I disegni del turno non riusciti per una causa che può passare (#3497): il motivo lo dice la risposta, il tasto porta
// con sé quali rifare, perché sotto ce ne possono essere altri.
function offriRiprovaImmagine(bolla, azioni) {
  const testo = window.SN_IMMAGINI_RISPOSTA.chiediDiRifare(window.SN_IMMAGINI_RISPOSTA.daRifare(azioni));
  if (!testo) return;
  const riga = rigaDeiTasti(bolla);
  const tasto = document.createElement('button');
  tasto.type = 'button';
  tasto.className = 'dash-action-btn dash-action-btn-primary dash-riprova-immagine';
  tasto.textContent = '↻ Riprova';
  tasto.title = 'Prova di nuovo a disegnarla';
  tasto.addEventListener('click', async () => {
    if (sending) return;
    sending = true;
    contaReazione('riprova');
    chiudiRipresa();
    aggiornaTasto();
    tasto.remove();
    if (!riga.childElementCount) riga.remove();
    // La descrizione l'ha scritta il modello: ripeterla non la fa diventare una frase dell'utente.
    threadHistory.push({ role: 'user', text: testo, interno: true, daModello: true });
    await runTurnAndContinue({ userMessage: testo, internal: true, daModello: true });
  });
  riga.appendChild(tasto);
}
// Un turno finito senza risposta (#557): la frase la scrive il main, qui il «Continua» sotto e lo stesso «riprendi»
// di un turno fermato sul tasto d'invio e nel tasto destro del blocco.
function offriContinua(bolla, blocco, { interrotta = false, motivo = '', tettoPassi = false } = {}) {
  const riga = rigaDeiTasti(bolla);
  const tasto = document.createElement('button');
  tasto.type = 'button';
  tasto.className = 'dash-action-btn dash-action-btn-primary dash-continua';
  tasto.textContent = 'Continua';
  tasto.title = interrotta ? 'Continua la risposta da dove si è interrotta' : 'Riprendi da dove si era fermato';
  tasto.addEventListener('click', () => { riprendi(); inputEl.focus(); });
  riga.appendChild(tasto);
  ripresa = {
    nota: null, blocco, tasto, messaggio: interrotta ? CONTINUA_RISPOSTA : CONTINUA,
    reazione: `continua_${motivo || (interrotta ? 'tagliato' : 'tetto_giri')}`,
    ...(tettoPassi ? { continuaFuori: chatId, basta: offriBastaCosi(bolla, tasto, chatId) } : {}),
  };
}
// Fermare, riprendere, riprovare e scrivere mentre Filo lavora dicono che la risposta non andava (#1463): solo il nome.
function contaReazione(voce) {
  try { Promise.resolve(send({ type: MSG.CONTATORI_EVENTO, misura: 'reazione', voce })).catch(() => {}); } catch (_) {}
}

// ===== Il seguito scritto mentre Filo lavora (#1296) =====
// Con qualcosa nella casella Invio vuol dire «manda», anche mentre Filo lavora: il lavoro continua, il seguito compare
// subito in attesa e il turno lo legge al suo passo dopo; se non ne ha, parte appena il turno finisce. A casella vuota
// Invio resta lo stop.
function accodaSeguito() {
  barra?.inviata();
  const c = prendiComposizione(inputEl.value.trim());
  const t = turnoVivo;
  const s = { id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, c, bolla: bollaUtente(c), turno: null };
  contaReazione('seguito_scritto');
  s.bolla.classList.add('dash-bubble-attesa');
  s.bolla.title = 'In attesa';
  scrittoQui = true;
  seguiti.push(s);
  bubblesEl.appendChild(s.bolla);
  bubblesEl.scrollTop = bubblesEl.scrollHeight;
  riarmaQuadrato();
  serbaSeguito(s);
  affidaAlTurno(s, t);
}
function serbaSeguito(s) {
  const { c } = s;
  // `domanda` è il testo come partirebbe, `rispostaA` la citazione come la legge il main: a scheda chiusa la scrive lui.
  const serba = {
    chatId, pagina: PAGINA, domanda: domandaDi(c), rispostaA: Rispondi.perIlMain(c.citata), composizione: self.SN_COMPOSIZIONE_CHAT.daSerbare(c),
  };
  send({ type: MSG.FILO_CHAT_SEGUITO, id: s.id, serba }).catch(() => {});
}
async function riprendiSeguitiOrfani() {
  const r = await send({ type: MSG.FILO_CHAT_SEGUITO, orfani: true, pagina: PAGINA });
  const lista = Array.isArray(r?.seguiti) ? r.seguiti : [];
  rimettiNellaCasella(lista.map((c) => self.SN_COMPOSIZIONE_CHAT.ripresa(c)));
}
// La home ricaricata mentre Filo lavora (#1700.1): il turno che la pagina di prima ha lasciato riprende qui dov'è, col suo
// filo, il quadrato e la risposta che scorre.
let riaggancioSospeso = false;
// Di una home chiusa mentre questa è dietro: lo riprende arrivando davanti (#4313).
let turnoLasciato = false;
async function riagganciaTurno() {
  if (!chatId || Accoglienza.isActive()) return;
  // Chi ha già mandato altro da questa pagina ha la sua risposta davanti: quella di prima si riprende dopo.
  riaggancioSospeso = sending;
  if (sending) return;
  const id = chatId;
  const r = await send({ type: MSG.FILO_CHAT_RIAGGANCIA, chatId: id });
  turnoLasciato = r?.lasciato === true;
  if (r?.arrivata) {
    // Finita mentre la pagina si apriva: la coda e lo storico letti prima non ce l'hanno.
    await Coda.allinea({ daAltrove: true });
    if (!sending && chatId === id) await adotta(id);
    return;
  }
  if (!r?.turno) return;
  riaggancioSospeso = sending;
  if (sending || chatId !== id) return;
  sending = true;
  aggiornaTasto();
  goThread();
  const { userMessage, images = [], internal, dopoOk, daModello, daFuori, rispostaA, schede } = r.turno.richiesta;
  // Quello che c'era nella casella, per un errore che rimette il messaggio: dalla sua bolla, coi file e la citazione.
  const bolla = [...bubblesEl.querySelectorAll('.dash-bubble-user')].reverse().find((b) => composizioni.get(b)?.text === userMessage);
  const c = composizione(userMessage, { ...(bolla ? composizioni.get(bolla) : {}), immagini: images, daModello, daFuori, schede: Array.isArray(schede) ? schede : [] });
  runTurnAndContinue({
    userMessage, images, internal, daModello, daFuori, ...(dopoOk ? { dopoOk } : {}), ...(rispostaA ? { rispostaA } : {}),
    composizione: c, riaggancia: r.turno.reqId,
  }).catch((e) => console.warn('[Filo] turno ripreso', e));
}
// Mandare un seguito è un invio come il primo: la stessa pausa del quadrato, o il secondo Invio di un doppio colpo
// trova la casella vuota e ferma il lavoro che il seguito doveva solo affiancare.
function riarmaQuadrato() {
  stopBtn.dataset.comparso = String(Date.now());
  stopBtn.style.animation = 'none';
  void stopBtn.offsetWidth;
  stopBtn.style.animation = '';
}
// Nel turno entrano solo parole battute qui: un allegato, un testo incollato, una risposta citata o un comando con la
// barra partono a turno finito, dalla strada di sempre. L'accoglienza tiene la sua conversazione e il seguito la
// aspetta. Un seguito che il turno di prima non ha preso lo offre anche il turno dopo, appena parte.
function affidaAlTurno(s, t) {
  const { c } = s;
  // Con una scheda lasciata nel testo parte da sé a turno finito: il passo dopo del turno non ne leggerebbe la pagina.
  if (!t || t.fermato || c.immagini.length || c.file.length || c.daFuori || c.daModello || c.citata || (c.schede && c.schede.length)
    || c.text.startsWith('/') || Accoglienza.isActive()) return;
  s.turno = t;
  send({ type: MSG.FILO_CHAT_SEGUITO, reqId: t.reqId, id: s.id, testo: c.text })
    .then((r) => { if (!(r && r.accolto) && s.turno === t) s.turno = null; })
    .catch(() => { if (s.turno === t) s.turno = null; });
}
// Il turno l'ha letto: da qui è un messaggio come gli altri, nello storico prima della risposta che lo legge.
function seguitoLetto(id) {
  const i = seguiti.findIndex((s) => s.id === id);
  if (i < 0) return;
  const [s] = seguiti.splice(i, 1);
  s.bolla.classList.remove('dash-bubble-attesa');
  s.bolla.removeAttribute('title');
  const voce = { role: 'user', text: s.c.text };
  const k = s.turno && s.turno.voce ? threadHistory.indexOf(s.turno.voce) : -1;
  if (k >= 0) threadHistory.splice(k, 0, voce);
  else threadHistory.push(voce);
}
// A turno finito il primo seguito parte dalla strada di sempre; un comando con la barra fa la sua cosa e basta.
async function partiSeguito() {
  const s = seguiti.shift();
  if (!s) return;
  send({ type: MSG.FILO_CHAT_SEGUITO, id: s.id, togli: true }).catch(() => {});
  s.bolla.classList.remove('dash-bubble-attesa');
  s.bolla.removeAttribute('title');
  let bolla = s.bolla.isConnected ? s.bolla : null;
  if (!s.c.immagini.length && !s.c.file.length && !s.c.daModello && s.c.text.startsWith('/')) {
    if (bolla) bolla.remove();
    bolla = null;
    // Il comando svuota la casella: quello che l'utente sta scrivendo intanto resta suo.
    const bozza = inputEl.value;
    const bozzaDaFuori = testoDaFuori;
    const fatto = await comandoLocale(s.c.text, { incollato: !!s.c.incollato });
    if (bozza && inputEl.value !== bozza) {
      inputEl.value = inputEl.value ? `${inputEl.value}\n${bozza}` : bozza;
      // Il comando tornato nella barra col suo segno non toglie quello della bozza.
      if (bozzaDaFuori) segnaDaFuori();
      autoGrowInput(); Comandi.updateInputClass();
    }
    if (fatto) { if (seguiti.length && !sending) await partiSeguito(); return; }
  }
  await inviaComposto(s.c, { bolla });
}
// Un seguito che non parte torna nella casella com'era, prima di quello che l'utente sta scrivendo. Quello affidato al
// turno si ritira dal main; se il modello l'ha già letto resta un messaggio della conversazione.
async function rimettiSeguiti(lista = seguiti.slice()) {
  const tornati = [];
  for (const s of lista) {
    const r = await send({ type: MSG.FILO_CHAT_SEGUITO, ...(s.turno ? { reqId: s.turno.reqId } : {}), id: s.id, togli: true }).catch(() => null);
    if (s.turno && r && r.letto) { seguitoLetto(s.id); continue; }
    const i = seguiti.indexOf(s);
    if (i < 0) continue;
    seguiti.splice(i, 1);
    s.bolla.remove();
    tornati.push(s.c);
  }
  rimettiNellaCasella(tornati);
}
// Una composizione che non è partita torna nella casella com'era: i testi scritti prima della bozza, che resta, poi
// immagini, documenti e citazione. Vale per il seguito che non parte (#1296) e per «Chat nuova» (#1596).
function rimettiNellaCasella(tornati) {
  if (!tornati.length) return;
  // Le citazioni tornano con la prima composizione che ne ha, se intanto l'utente non ne ha scelte altre: ognuna col
  // suo commento, e l'ultimo nel campo.
  const conCitate = Rispondi.inCorso() ? null : tornati.find((c) => c.citata);
  const testi = tornati.map((c) => (c === conCitate ? Rispondi.rimetti(c.citata, c.scritto) : String(c.scritto || '').trim())).filter(Boolean);
  const bozza = inputEl.value.trim() ? [inputEl.value] : [];
  inputEl.value = [...testi, ...bozza].join('\n');
  if (Gettoni) Gettoni.riporta(tornati.flatMap((c) => c.schede || []));
  if (tornati.some((c) => c.incollato)) {
    segnaDaFuori();
    pezziDaFuori.push(...tornati.flatMap((c) => c.incollati || []).filter((p) => inputEl.value.includes(p.trim())));
  }
  if (tornati.some((c) => c.daModello)) { testoDelModello = true; richiesteDelModello.ricorda(inputEl.value); }
  // Gli allegati della bozza, come il suo testo, vanno dopo quelli che tornano.
  const bozzaImmagini = pendingImages.map((d) => [d, percorsiImmagini.get(d)]);
  const bozzaFile = pendingFiles.map((f) => f.percorso);
  const bozzaRif = riferimenti.slice();
  const bozzaInArrivo = inArrivo.slice();
  clearImagePreviews();
  inArrivo = bozzaInArrivo;
  for (const c of tornati) {
    for (const d of c.immagini) addPendingImage(d, c.percorsi.get(d));
    for (const f of c.file) addPendingFile(f.percorso);
    for (const r of c.riferimenti || []) aggiungiRiferimento(r);
  }
  for (const [d, p] of bozzaImmagini) addPendingImage(d, p);
  for (const p of bozzaFile) addPendingFile(p);
  for (const r of bozzaRif) aggiungiRiferimento(r);
  autoGrowInput();
  Comandi.updateInputClass();
  aggiornaTasto();
  inputEl.focus();
}
// Il tasto destro sul seguito in attesa: riprenderlo prima che parta.
function vociSeguito(target) {
  const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
  const bolla = el && el.closest('.dash-bubble-attesa');
  const s = bolla && seguiti.find((x) => x.bolla === bolla);
  return s ? [{ type: 'item', label: 'Rimetti nella casella', onClick: () => { rimettiSeguiti([s]).catch(() => {}); } }] : [];
}
// Fermato, subito: lo storico ha la sua voce e al posto della risposta resta una riga che lo dice. Il posto delle
// azioni ancora in volo è tenuto, prima della riga: un seguito scritto intanto finisce sotto, non in mezzo.
function apriTurnoFermato({ pending, streamBubble, streamedText, grezzo = '', azioni = [] }) {
  const turn = pending.endTurn();
  const conFoto = streamBubble ? giaScrittaConFoto(grezzo, azioni) : null;
  const parziale = conFoto ? conFoto.text : String(streamedText || '').trim();
  const entry = { role: 'filo', text: parziale, actions: [], interrotto: true, fermato: true };
  if (conFoto) {
    entry.immagini = conFoto.immagini;
    if (conFoto.fonti.length) entry.fonti = conFoto.fonti;
  }
  if (turn.text) { entry.reasoning = turn.text; entry.reasoningMs = turn.ms; }
  threadHistory.push(entry);
  let host = streamBubble;
  if (host) {
    host.classList.remove('dash-bubble-streaming');
    if (conFoto) setBubbleText(host, conFoto.text, true, conFoto.fonti, conFoto.immagini);
    else if (parziale) setBubbleText(host, parziale, true);
  } else {
    host = makeBubble({ role: 'filo', text: '' });
    host.hidden = true;
    bubblesEl.appendChild(host);
  }
  const nota = document.createElement('div');
  nota.className = 'dash-bubble-note dash-bubble-fermato';
  nota.textContent = parziale ? 'Fermato a metà della risposta.' : globalThis.SN_CHAT_ERRORS.FERMATO_PRIMA;
  bubblesEl.appendChild(nota);
  return { entry, host, nota, parziale };
}
// La parte già scritta di un turno finito prima del tempo (#2272): le foto trovate o create nel turno al posto dei loro
// marcatori, con le regole della risposta finita (src/shared/immaginiRisposta.js); anche quelle dei turni prima che la
// scheda ha ancora, se citate. null se non ce n'è.
function giaScrittaConFoto(grezzo, azioni) {
  const I = self.SN_IMMAGINI_RISPOSTA;
  if (!I) return null;
  const prima = threadHistory.flatMap((m) => (m && Array.isArray(m.actions) ? m.actions : []));
  const c = I.controllaConFonti(String(grezzo || ''), Array.isArray(azioni) ? azioni : [], prima);
  return c.immagini.length ? c : null;
}
// Il main ha finito il turno fermato: le azioni fatte restano (righe e bottoni) e lo storico le sa.
function chiudiTurnoFermato(r, { entry, host, nota, parziale }, { pending, shown, chat = '' }) {
  const azioni = Array.isArray(r?.actions) ? r.actions : [];
  entry.actions = azioni;
  if (Array.isArray(r?.linkDaConfermare) && r.linkDaConfermare.length) entry.linkDaConfermare = r.linkDaConfermare;
  // La risposta era già finita quando è arrivato lo stop: c'è, e lo schermo non dice il contrario.
  if (r?.ok && !r.stopped && String(r.text || '').trim()) {
    entry.text = r.text;
    delete entry.interrotto;
    delete entry.fermato;
    if (Array.isArray(r.notes) && r.notes.length) entry.notes = r.notes;
    if (Array.isArray(r.fonti) && r.fonti.length) entry.fonti = r.fonti;
    if (Array.isArray(r.immagini) && r.immagini.length) entry.immagini = r.immagini;
    host.hidden = false;
    setBubbleText(host, r.text, true, r.fonti, r.immagini);
    if (r.uscitaRifiuto) uscitaDelRifiuto(host, r.uscitaRifiuto);
    if (r.inArrivo) aggiornamentoInArrivo(host, r.inArrivo);
    nota.remove();
    if (ripresa && ripresa.nota === nota) { ripresa = null; aggiornaTasto(); }
  }
  // Nessun popup di conferma che si apre da solo: l'utente ha appena detto di smettere.
  Att.renderActions(host, azioni, { onAck: chiudiConversazione, autoConfirm: false, activity: pending, shown, chat });
  if (host.querySelector('.dash-bubble-actions')) host.hidden = false;
  else if (!parziale && host.hidden) host.remove();
  Term.applyCommandCwd(azioni);
}
