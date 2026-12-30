// La home: la chat aperta (aprire, chiudere, riaprire, ridisegnare), i suggerimenti e le bolle.
// Fetta di dashboard.js: solo dichiarazioni, lo stato e il cablaggio restano lì (patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md).

'use strict';

function vistaApp(id, si = true) {
  if (!id) return;
  if (si) appInVista.add(id); else appInVista.delete(id);
}
let liveTickHandle = null;
// La riga del ripiego conta come detta solo con la home davanti (#662.2): arrivata con la home dietro, si ridice
// quando la home torna davanti, e l'avviso in attesa non la ripete più.
let rigaRipiegoDietro = null;
function diciRigaRipiego(note) {
  let fuoco = false;
  try { fuoco = document.hasFocus(); } catch (_) {}
  send({ type: MSG.KEY_FALLBACK_SHOWN, fuoco }).then((r) => {
    rigaRipiegoDietro = r && r.detto === false ? note : null;
  }).catch(() => {});
}
function ridiciRigaRipiego() {
  const note = rigaRipiegoDietro;
  if (note && note.isConnected && document.visibilityState === 'visible') diciRigaRipiego(note);
}

// ===== Helpers messaggi =====
function send(msg) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (r) => resolve(r || { ok: false, error: 'no response' }));
    } catch (e) {
      resolve({ ok: false, error: e.message });
    }
  });
}

// Applica il tema salvato (sovrascrive il "best effort" di pageBootstrap).
async function applySavedTheme() {
  try {
    const settings = await self.SN_STORAGE?.getSettings?.();
    if (!settings) return;
    window.SN_PAGE_THEME = settings.theme || 'system';
    let theme = settings.theme || 'system';
    if (theme === 'system') {
      theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.dataset.snTheme = theme;
  } catch (_) {}
}

// ===== Archivio delle chat (#525) =====
//
// La targa si crea al primo messaggio, non all'apertura della scheda: una
// home aperta e mai usata non è una conversazione e non deve comparire in
// Cronologia.
function ensureChatId() {
  if (!chatId) {
    chatId = (self.crypto && self.crypto.randomUUID)
      ? self.crypto.randomUUID()
      : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return chatId;
}

// L'intervista di benvenuto (#524) è UNA conversazione, anche se si svolge su
// più aperture della scheda: chi la lascia a metà e riapre Filo domani
// riprende da dov'era. La targa la calcola il modulo dell'intervista, perché
// la calcola anche il main (che archivia la domanda di apertura e il
// congedo) e i due devono dire la stessa cosa.
function chatIdOnboarding(onbState) {
  return self.SN_ONBOARDING.chatId(onbState);
}

// Chiude la chat in corso: il main fissa la data di chiusura e fa partire la
// classificazione (titolo breve + conversazione/comando). Non si aspetta la
// risposta — chi è appena tornato alla home non deve stare fermo mentre un
// modello legge la chat di prima.
// `fine`: la chiude l'utente apposta, e le schede nuove non la continuano; una scheda che se ne va no.
// `via`: come è finita, per i contatori anonimi (#1463): «home» se la scheda passa a un'altra conversazione, «uscita» se se ne va.
function closeCurrentChat({ fine = false, via = fine ? 'chat_nuova' : 'uscita' } = {}) {
  if (!chatId) return;
  const id = chatId;
  chatId = null;
  try { send({ type: MSG.FILO_CHAT_CLOSE, id, fine: fine || undefined, via }); } catch (_) {}
}

// ===== Stato UI =====
// Il centro è sempre il filo (#869): «home» vuol dire tornare in fondo, col campo pronto. `ricarica`: la vista è stata
// ridisegnata da altri (l'accoglienza che finisce) e il filo si rilegge da capo.
function goHome({ ricarica = false, nuova = false } = {}) {
  if (nuova || ricarica) appInVista.clear();
  if (nuova && !ricarica) {
    closeCurrentChat({ fine: true });
    Term.nuovaChat(false);
    threadHistory = [];
    chiudiRipresa();
    aggiornaTasto();
  }
  if (ricarica) {
    Term.nuovaChat(false);
    chatId = null;
    threadHistory = [];
    bubblesEl.innerHTML = '';
    chiudiRipresa();
    aggiornaTasto();
    caricaFilo().catch((e) => console.warn('[Filo] coda del filo', e));
  } else {
    bubblesEl.scrollTop = bubblesEl.scrollHeight;
  }
  body.dataset.state = 'home';
  // La casella non si tocca mai: chiudere o tornare non butta la bozza (#1204.6), e un comando scritto lì (/home,
  // /clear) lo toglie chi lo esegue. Dopo l'accoglienza dentro può esserci un seguito tornato lì (#1296).
  inputEl.focus();
}

// I bottoni sotto una risposta che chiudono la conversazione (spunta dell'appunto, «Chiudi la conversazione»): tornare
// alla home da solo non la chiude più (#869).
function chiudiConversazione() { goHome({ nuova: true }); }

// `thread`: in questa scheda c'è una conversazione in corso (un messaggio, l'accoglienza, una chat riaperta); `home`:
// c'è solo il filo. Il centro è lo stesso.
function goThread() {
  body.dataset.state = 'thread';
}

// La coda del filo all'apertura: la conversazione che una scheda nuova continua la riprende anche lo storico, così il
// turno dopo è nella stessa chat (#869).
async function caricaFilo() {
  const corrente = await Coda.carica();
  // Una conversazione presa solo dall'annuncio di Filo (arrivato prima della coda) si adotta lo stesso: lo storico che
  // il turno dopo manda deve avere anche i messaggi di prima.
  const soloAnnunci = chatId === corrente && threadHistory.every((m) => m.spontaneo);
  if (corrente && (!chatId || soloAnnunci) && !Accoglienza.isActive()) await adotta(corrente).catch(() => false);
  return corrente;
}

// #525 — riapertura di una chat archiviata (Cronologia, un link con ?chat=<id>, una carta della home): il filo va a
// quel punto, e si continua a scrivere DENTRO la stessa chat. Tornano i bottoni che la chat salvata sa ridisegnare
// (file, evento proposto, conferma rimasta senza risposta, #1294): il popup però non si riapre da solo.
function chatIdFromUrl() {
  try { return new URLSearchParams(self.location.search).get('chat') || null; }
  catch (_) { return null; }
}

// #872 — il quaderno delle memorie porta qui, al messaggio da cui una nota è nata (?evento=<id>): il filo ci va e lo
// illumina, senza riprendere quella conversazione.
function eventoFromUrl() {
  try { return new URLSearchParams(self.location.search).get('evento') || null; }
  catch (_) { return null; }
}

// `?evento=` porta anche l'id di una conversazione: filo(vai) chiesto da un'altra app apre una home nuova lì (#3031).
async function vaiAlEvento(id) {
  const r = await send({ type: MSG.FILO_DOVE, id });
  const d = r && r.ok ? r.dove : null;
  if (!d || !(d.tipo === 'messaggio' || (d.tipo === 'chat' && !d.nascosta))) return false;
  return vaiAlPunto(d);
}

let ultimoSalto = 0;
async function vaiAlPunto(d) {
  const trovato = await Coda.vaiA({ chat: d.chat, i: d.i ?? null, app: !!d.app, ts: d.ts });
  if (trovato) { ultimoSalto = Date.now(); goThread(); }
  return trovato;
}
const saltatoDopo = (t) => ultimoSalto >= t;

// Le bolle di una serie di messaggi del filo, com'erano: testo, immagini (quelle ancora in memoria), le righe delle
// azioni e il segno dei cambi. `storia`, se c'è, riceve lo storico che il turno dopo manda al main.
function rendiMessaggi(messaggi, dove, { storia = null } = {}) {
  let bollaUtente = null;
  for (const m of messaggi) {
    const nodi = [];
    const metti = (n) => { dove.appendChild(n); nodi.push(n); };
    const isUser = m.role === 'user';
    const text = String(m.text || '');
    const types = Array.isArray(m.actions) ? m.actions : [];
    // #778 — di una finestra guardata l'archivio tiene il nome: l'immagine e quello che c'era non si conservano.
    const guardate = !isUser && Array.isArray(m.guardate) ? m.guardate.filter((n) => typeof n === 'string' && n.trim()) : [];
    // #1294 — com'è andata ogni azione: le righe e i bottoni dei file stanno nella bolla, come nella risposta in diretta.
    const esiti = !isUser && Array.isArray(m.esiti) ? m.esiti.filter((v) => !(v && v.type === 'VEDI_SCHERMO' && guardate.length)) : [];
    // Un OK dato dopo il turno non è una risposta nuova: una riga discreta sotto, come nel diario.
    const dopo = !!m.confermaDopo;
    const archiviati = esiti.length && !dopo ? Att.esitiArchiviati(esiti, { chat: m.chat || '' }) : { righe: null, nota: null };
    // Finché Filo resta aperto le foto mandate stanno in memoria per il modello (#1166): tornano anche a schermo.
    const fotoViste = isUser && Array.isArray(m.fotoInMemoria) ? m.fotoInMemoria.filter((u) => typeof u === 'string' && /^data:image\//i.test(u)) : [];
    const immaginiRisposta = !isUser && Array.isArray(m.immagini) ? m.immagini : null;
    if (text.trim() || fotoViste.length || archiviati.righe || (immaginiRisposta && immaginiRisposta.length)) {
      const b = makeBubble({ role: isUser ? 'user' : 'filo', text, markdown: !isUser, fonti: isUser ? null : m.fonti, immagini: immaginiRisposta });
      if (isUser && Array.isArray(m.schede) && m.schede.length && window.SN_SCHEDE_IN_CHAT) {
        window.SN_SCHEDE_IN_CHAT.nellaBolla(b, testoSenzaRiferimenti(text), m.schede, azioniGettone);
        riferimentiNellaBolla(b, text);
      }
      // #2876 — il testo di una scheda osservata l'hanno scritto altri: la bolla dice da dove (il segno sta nel CSS).
      if (isUser && typeof m.osservata === 'string' && m.osservata) {
        b.dataset.osservata = m.osservata;
        // #2984 — in un'app di messaggi la riga dice anche chi l'ha scritto e in quale chat.
        b.dataset.osservataDa = m.osservataDove ? `${m.osservataDove} · ${m.osservata}` : `da ${m.osservata}`;
      }
      if (archiviati.righe) b.appendChild(archiviati.righe);
      if (!isUser && m.uscitaRifiuto) uscitaDelRifiuto(b, m.uscitaRifiuto);
      if (!isUser && m.inArrivo) aggiornamentoInArrivo(b, m.inArrivo);
      if (m.spontaneo) b.dataset.spontaneo = '1';
      fotoViste.forEach((src, i) => {
        const img = document.createElement('img');
        img.src = src;
        img.className = 'dash-bubble-img';
        attachImageLightbox(img, src);
        b.insertBefore(img, b.childNodes[i] || null);
      });
      if (isUser && m.rispostaA) Rispondi.citaIn(b, Rispondi.dalFilo(m.rispostaA));
      if (isUser) composizioni.set(b, composizioneDalFilo(m, fotoViste));
      metti(b);
      if (isUser) bollaUtente = b;
    }
    // I cambi chiesti con quel messaggio ritrovano il loro segno, col loro stato di adesso.
    // In un frammento non ancora a schermo il segno aspetta: il suo stato lo legge solo da una bolla nella pagina.
    if (!isUser && Array.isArray(m.cambi) && m.cambi.length && bollaUtente) {
      const b = bollaUtente;
      const ids = m.cambi;
      if (dove.isConnected) Cambi.segna(b, ids); else queueMicrotask(() => Cambi.segna(b, ids));
    }
    // Le immagini incollate non stanno nell'archivio (sono data URL da centinaia di KB l'una), ma il loro NUMERO sì:
    // senza, chi rilegge trova «cosa vedi in questo grafico?» riferito al nulla.
    const quante = Number(m.images) || 0;
    const perse = Math.max(0, quante - fotoViste.length);
    if (perse > 0) {
      const nota = document.createElement('div');
      nota.className = 'dash-bubble-note';
      nota.dataset.replay = '1';
      const altre = fotoViste.length > 0;
      nota.textContent = perse === 1
        ? (altre ? 'un\'altra immagine, non conservata' : '1 immagine, non conservata')
        : `${perse} ${altre ? 'altre ' : ''}immagini, non conservate`;
      metti(nota);
    }
    if (archiviati.nota) {
      metti(archiviati.nota);
    } else if (dopo) {
      for (const v of esiti) {
        const riga = window.SN_ESITO.rigaDellaVoce(v);
        if (!riga) continue;
        const nota = document.createElement('div');
        nota.className = 'dash-bubble-note';
        nota.dataset.replay = '1';
        const testo = document.createElement('span');
        Att.conRiquadri(testo, riga.parti || [riga.testo]);
        nota.append(Att.segnoRiga(riga.icona), testo);
        if (riga.fumetto || riga.title) nota.title = riga.fumetto || riga.title;
        metti(nota);
      }
    } else if (!isUser && types.length && !m.esiti) {
      const note = document.createElement('div');
      note.className = 'dash-bubble-note';
      note.dataset.replay = '1';
      note.textContent = Att.summarizeActivity(types, false);
      metti(note);
    }
    for (const nome of guardate) {
      const nota = document.createElement('div');
      nota.className = 'dash-bubble-note';
      nota.dataset.replay = '1';
      nota.textContent = `Ho guardato «${nome}»: l'immagine non è conservata`;
      metti(nota);
    }
    if (m.altrove && nodi.length) {
      const nota = document.createElement('div');
      nota.className = `dash-altrove dash-altrove-${isUser ? 'user' : 'filo'}`;
      nota.textContent = 'da un altro dispositivo';
      metti(nota);
    }
    for (const n of nodi) {
      if (m.ts) n.dataset.ts = m.ts;
      if (m.chat) n.dataset.chat = m.chat;
    }
    if (m.key && nodi[0]) nodi[0].dataset.key = m.key;
    if (storia) storia.push(rigaDiStoria(m, { quante, guardate, types, esiti: Array.isArray(m.esiti) ? m.esiti : [] }));
  }
}

// Cosa veniva da fuori resta con la frase (#810): la porta delle uscite lo rilegge da qui.
function rigaDiStoria(m, { quante, guardate, types, esiti = [] }) {
  const text = String(m.text || '');
  if (m.role === 'user') {
    const citate = m.rispostaA ? Rispondi.perLoStorico(Rispondi.dalFilo(m.rispostaA)) : null;
    return {
      role: 'user', text, ...(quante > 0 ? { images: quante } : {}), ...(m.daModello ? { daModello: true } : {}),
      ...(citate ? { rispostaA: citate } : {}), ...(Array.isArray(m.schede) && m.schede.length ? { schede: m.schede } : {}),
    };
  }
  return {
    role: 'filo', text,
    ...(Array.isArray(m.letti) && m.letti.length ? { letti: m.letti } : {}),
    ...(Array.isArray(m.linkDaConfermare) && m.linkDaConfermare.length ? { linkDaConfermare: m.linkDaConfermare } : {}),
    ...(typeof m.esterno === 'string' && m.esterno ? { esterno: m.esterno } : {}),
    ...(m.spontaneo ? { spontaneo: true } : {}),
    ...(esiti.length ? { esiti } : {}),
    ...(m.confermaDopo ? { confermaDopo: true } : {}),
    actions: [...types.filter((t) => !(t === 'VEDI_SCHERMO' && guardate.length)).map((t) => ({ type: t })),
      ...guardate.map((nome) => ({ type: 'VEDI_SCHERMO', _output: { finestra: nome, nonConservata: true } }))],
  };
}

// La conversazione che da qui si continua: lo storico per il turno dopo, il terminale com'era. Le bolle le ha già la coda.
async function adotta(id) {
  const r = await send({ type: MSG.FILO_CHAT_GET, id });
  const chat = r && r.ok && r.chat;
  if (!chat || chat.app || !Array.isArray(chat.messages) || !chat.messages.length) return false;
  chatId = chat.id;
  threadHistory = chat.messages.map((m) => rigaDiStoria(m, {
    quante: Number(m.images) || 0,
    guardate: m.role !== 'user' && Array.isArray(m.guardate) ? m.guardate.filter((n) => typeof n === 'string' && n.trim()) : [],
    types: Array.isArray(m.actions) ? m.actions : [],
    esiti: m.role !== 'user' && Array.isArray(m.esiti) ? m.esiti : [],
  }));
  chiudiRipresa();
  aggiornaTasto();
  Term.nuovaChat(chat.messages.some((m) => (
    (m.role !== 'user' && Array.isArray(m.actions) && m.actions.includes('ESEGUI_COMANDO'))
    || (m.role === 'user' && /^\//.test(String(m.text || '').trim()) && Comandi.classifyInput(String(m.text)) !== 'filo')
  )));
  return true;
}

// Una conversazione riaperta: il filo va al suo punto e, se è della home e si vuole riprenderla (`riprendi`), da qui
// si continua lei.
async function reopenChat(id, { riprendi = true } = {}) {
  const r = await send({ type: MSG.FILO_CHAT_GET, id });
  const chat = r && r.ok && r.chat;
  if (!chat || !Array.isArray(chat.messages) || !chat.messages.length) return false;
  const trovata = await Coda.vaiA({ chat: chat.id, app: !!chat.app, ts: chat.messages[0].ts, i: 0 });
  if (trovata || riprendi) goThread();
  if (chat.app) {
    if (!trovata) await Righe.mostraSola(chat);
    inputEl.focus();
    return true;
  }
  if (!trovata && !riprendi) return false;
  if (riprendi && chatId !== chat.id) {
    if (chatId) closeCurrentChat({ via: 'home' });
    await adotta(chat.id);
  }
  if (riprendi && chatId === chat.id) chatScelta = chat.id;
  inputEl.focus();
  return true;
}

// ===== «Apri nel filo» (#870) =====
// Ogni carta è una conversazione: quella che l'ha fatta nascere, se c'è ancora, altrimenti una frase di Filo
// in coda al filo a schermo (o in una conversazione nuova). La frase entra nello storico: il modello la vede.
async function apriNelFilo({ chat = null, testo = '', esterno = '' } = {}) {
  if (Accoglienza.isActive()) return 'accoglienza';
  if (sending) return 'risponde';
  if (chat) {
    // Se un'altra scheda la sta vivendo (un turno che lavora lì), si va là; se no il filo va al suo punto, qui (#869).
    const r = await send({ type: MSG.FILO_CHAT_FOCUS, id: chat });
    if (r && r.portato) return true;
    if (chat === chatId) { goHome(); return true; }
    if (await reopenChat(chat, { riprendi: false }).catch(() => false)) return true;
  }
  if (!testo) return false;
  // La stessa carta aperta due volte non ripete la frase: è già l'ultima cosa che Filo ha detto qui.
  const ultimo = threadHistory[threadHistory.length - 1];
  if (ultimo && ultimo.role === 'filo' && ultimo.text === testo) { goHome(); return true; }
  const DA_FUORI = { download: 'dal nome di un file scaricato' };
  archiviaRiga(testo, 'filo', null, esterno);
  threadHistory.push({ role: 'filo', text: testo, actions: [], ...(DA_FUORI[esterno] ? { esterno: DA_FUORI[esterno] } : {}) });
  goThread();
  bubblesEl.appendChild(makeBubble({ role: 'filo', text: testo }));
  Coda.segnaGiorni();
  bubblesEl.scrollTop = bubblesEl.scrollHeight;
  inputEl.focus();
  return true;
}

// Un'azione che si finisce a parole («Sposta la sveglia … alle »): il testo resta nel campo, il cursore in fondo.
// Prende il posto della bozza come una battuta, così Ctrl+Z la riporta (#870.2).
function scriviNelCampo(testo) {
  inputEl.focus();
  let ok = false;
  try { inputEl.select(); ok = document.execCommand('insertText', false, testo); } catch (_) { ok = false; }
  if (!ok || inputEl.value !== testo) {
    inputEl.value = testo;
    autoGrowInput();
    Comandi.updateInputClass();
  }
  try { inputEl.setSelectionRange(testo.length, testo.length); } catch (_) {}
}

// ===== Suggerimenti =====
// Quello che l'utente ha scritto in questa chat: un codice scritto da lui può uscire (#810).
function paroleUtente() {
  return window.SN_PAROLE_UTENTE.testi(threadHistory);
}

// Un indirizzo web che un modello ha proposto qui si apre solo dal main, dopo la porta delle uscite, con
// l'indirizzo che si apre davvero (#810). Se si ferma, la riga lo dice accanto a ciò che è stato cliccato.
// Un collegamento che la risposta di Filo segnava da confermare chiede l'OK anche al clic (#868.6), riaperta compresa.
const formaLink = (u) => { try { return new URL(String(u || '')).href; } catch (_) { return String(u || ''); } };
function motivoDaConfermare(url) {
  const k = formaLink(url);
  for (const m of threadHistory) {
    for (const x of (m && Array.isArray(m.linkDaConfermare) ? m.linkDaConfermare : [])) {
      if (x && formaLink(x.url) === k) return String(x.motivo || 'da confermare');
    }
  }
  return '';
}
async function apriProposta(url, vicino = null, chiedi = '') {
  const proposta = self.SN_MARKDOWN ? self.SN_MARKDOWN.scrittoDaUnModello(vicino) : !!(vicino && vicino.closest && vicino.closest('[data-filo-verdetti]'));
  const msg = { type: MSG.FILO_APRI_PROPOSTA, url, parole: paroleUtente(), chiedi: chiedi || motivoDaConfermare(url), proposta };
  let r = null;
  try { r = await send(msg); } catch (_) {}
  if (r && r.conferma) {
    const Ui = window.SN_CONFIRM_UI;
    const ok = Ui ? await Ui.confirm({ title: 'Filo chiede conferma', text: String(r.conferma), parti: r.parti }) : window.confirm(String(r.conferma));
    if (!ok) return;
    try { r = await send({ ...msg, confermato: true }); } catch (_) { r = null; }
  }
  if (r && r.frase) notaFermata(r.frase, vicino);
}
function notaFermata(frase, vicino) {
  if (vicino && vicino.dataset.fermata) return;
  if (vicino) vicino.dataset.fermata = '1';
  const nota = document.createElement('div');
  nota.className = 'dash-bubble-note dash-fermata-clic';
  nota.textContent = `🔒 ${frase.charAt(0).toUpperCase()}${frase.slice(1)}`;
  const li = vicino && vicino.closest('li');
  const dopo = vicino && (vicino.closest('.dash-bubble-actions') || vicino.closest('.dash-bubble'));
  if (li) li.appendChild(nota);
  else if (dopo) dopo.insertAdjacentElement('afterend', nota);
  else bubblesEl.appendChild(nota);
}

// #2923 — sotto un rifiuto del modello: la riga che dice di chi è il limite e il bottone che l'utente preme da sé.
// L'indirizzo nasce dalle sue parole (src/shared/rifiutoModello.js), e si apre come scritto da lui nella barra.
function uscitaDelRifiuto(bolla, dato) {
  const R = self.SN_RIFIUTO_MODELLO;
  const u = R && dato ? R.uscita(dato.parole) : null;
  if (!bolla || !u || bolla.querySelector('.dash-rifiuto')) return;
  const box = document.createElement('div');
  box.className = 'dash-rifiuto';
  const riga = document.createElement('div');
  riga.className = 'dash-rifiuto-riga';
  riga.textContent = R.RIGA;
  const fila = document.createElement('div');
  fila.className = 'dash-bubble-actions';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dash-action-btn dash-rifiuto-btn';
  btn.dataset.uscita = u.tipo;
  btn.textContent = u.etichetta;
  btn.title = u.titolo;
  // Un doppio clic apre una scheda sola; chiusa quella, il bottone riapre.
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    let r = null;
    try { r = await send({ type: MSG.OPEN_URL, url: u.url, parole: [dato.parole], via: 'rifiuto_modello' }); } catch (_) {}
    if (r && r.aperto === false && r.frase) notaFermata(r.frase, btn);
    setTimeout(() => { btn.disabled = false; }, 1500);
  });
  fila.appendChild(btn);
  box.append(riga, fila);
  bolla.appendChild(box);
}

// #3487 — sotto «Arriva con l'aggiornamento»: il tasto che aggiorna. Se serve lo dice il main ogni volta: una chat riaperta
// dopo l'aggiornamento non lo mostra più.
async function aggiornamentoInArrivo(bolla, dato) {
  if (!bolla || !dato || bolla.querySelector('.dash-aggiorna')) return;
  let p = null;
  try { p = await send({ type: MSG.AGGIORNAMENTO_PULSANTE, versione: dato.versione }); } catch (_) {}
  if (!p || !p.serve || bolla.querySelector('.dash-aggiorna')) return;
  const fila = document.createElement('div');
  fila.className = 'dash-bubble-actions dash-aggiorna';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dash-action-btn dash-action-btn-primary';
  btn.textContent = p.etichetta;
  const esito = document.createElement('div');
  esito.className = 'dash-aggiorna-esito';
  esito.setAttribute('role', 'status');
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    let r = null;
    try {
      r = p.pagina
        ? await send({ type: MSG.OPEN_URL, url: p.pagina })
        : await send({ type: MSG.AGGIORNAMENTO_INSTALLA, daChat: true });
    } catch (_) {}
    esito.textContent = (r && r.frase) || (p.pagina && r && r.aperto !== false ? '' : 'Non ci sono riuscito. Riprova fra poco.');
    btn.disabled = false;
  });
  fila.append(btn, esito);
  bolla.appendChild(fila);
}

// L'icona di un sito la cerca il main, mai un servizio di terzi (#848). Si ricorda solo quella trovata:
// un sito che non ha risposto si richiede al giro dopo, e lì decide il main quando riprovare.
// `soloCopie`: l'indirizzo al clic chiede l'OK, quindi l'icona non contatta il sito prima (#848).
const iconeSiti = new Map();
function iconaDelSito(rawUrl, { soloCopie = false } = {}) {
  let host = '';
  try {
    const u = new URL(String(rawUrl || ''));
    if (u.protocol === 'http:' || u.protocol === 'https:') host = u.host.toLowerCase();
  } catch (_) {}
  if (!host) return Promise.resolve('');
  const chiave = `${soloCopie ? 'c' : 'r'}|${host}`;
  if (!iconeSiti.has(chiave)) {
    const dimentica = () => { iconeSiti.delete(chiave); return ''; };
    iconeSiti.set(chiave, send({ type: MSG.ICONA_SITO, url: String(rawUrl), soloCopie }).then((r) => {
      const dato = r && r.ok && typeof r.dato === 'string' && /^data:image\//.test(r.dato) ? r.dato : '';
      return dato || dimentica();
    }, dimentica));
  }
  return iconeSiti.get(chiave);
}

// I suggerimenti sono UNA carta fra le altre (#870): li disegna la parte delle carte.
function renderSuggestions({ pronti = true } = {}) {
  Carte.setSuggerimenti(suggestions, { pronti });
}

// `posizione`: il posto del suggerimento nella carta, da 1. Si conta col tipo dell'azione e l'età dei suggerimenti
// (#1467), mai il testo né l'indirizzo.
async function onSuggestionClick(s, vicino = null, posizione = null) {
  if (s.fermata) { notaFermata(String(s.fermata), vicino); return; }
  const a = s.action;
  if (!a) return;
  const type = String(a.type || '').toUpperCase();
  const del = Date.parse(suggerimentiDel || '');
  if (suggerimentiDelModello) {
    Promise.resolve(send({
      type: MSG.CONTATORI_EVENTO, misura: 'suggerimento', tipo: type, posizione: Number(posizione) || null,
      etaMs: Number.isFinite(del) ? Math.max(0, Date.now() - del) : null,
    })).catch(() => {});
  }
  if (type === 'PULISCI_TAB') {
    // §6 — suggerimento di pulizia dalla home: stessa regola e stesso popup della chat (#530). L'esito si legge
    // sul suggerimento stesso: un riordino mai partito non deve somigliare a uno in cui non c'era niente da chiudere.
    const testo = vicino && vicino.querySelector('.dash-carta-voce-testo');
    const prima = testo ? testo.textContent : '';
    if (vicino) vicino.disabled = true;
    if (testo) testo.textContent = 'Riordino in corso…';
    const e = await Att.riordinaSchede();
    if (e.annullato) {
      if (testo) testo.textContent = prima;
      if (vicino) vicino.disabled = false;
      return;
    }
    if (testo) testo.textContent = `${e.ok ? '✓' : '✗'} ${e.testo}`;
    if (!e.ok && vicino) { vicino.disabled = false; vicino.title = `${e.motivo} Puoi riprovare.`; }
    return;
  }
  // Il suggerimento l'ha scritto un modello (#810): un indirizzo passa dalla porta delle uscite, e il suo testo va
  // in chat come suo, non come parole dell'utente né come comando con la barra.
  // Una pagina di Filo non è un'uscita: la porta delle uscite la rifiuterebbe e il clic non farebbe niente.
  if (type === 'NAVIGA' && /^filo:\/\//i.test(String(a.url || ''))) {
    send({ type: MSG.OPEN_URL, url: a.url, via: 'chat' });
  } else if (type === 'NAVIGA' && a.url) {
    apriProposta(a.url, vicino, s.chiedeOk || '');
  } else if (type === 'APRI_FILE' && (a.path || a.url)) {
    const url = a.url || a.path;
    if (/^https?:/.test(url)) apriProposta(url, vicino, s.chiedeOk || '');
  } else {
    // #592.12 — dietro il bottone il modello può aver scritto altro: la richiesta si legge nel campo prima di partire.
    richiestaNelCampo(String((type === 'CHAT' && a.prompt) || s.text || ''));
  }
}
function richiestaNelCampo(testo) {
  const t = testo.trim();
  if (!t) return;
  // La bozza dell'utente resta; lo stesso suggerimento cliccato due volte non si ripete, un altro prende il posto del
  // primo. Una richiesta ritoccata dall'utente è bozza sua, e resta.
  if (!testoDelModello) richiestaMessa = '';
  const prima = richiestaMessa && richiestaMessa !== t ? inputEl.value.lastIndexOf(richiestaMessa) : -1;
  if (prima >= 0) {
    inputEl.setRangeText(t, prima, prima + richiestaMessa.length, 'end');
    richiestaMessa = t;
  } else if (!inputEl.value.includes(t)) {
    const fine = inputEl.value.length;
    const spazio = inputEl.value && !/\s$/.test(inputEl.value) ? ' ' : '';
    inputEl.setRangeText(`${spazio}${t}`, fine, fine, 'end');
    richiestaMessa = t;
  }
  testoDelModello = true;
  richiesteDelModello.ricorda(inputEl.value);
  inputEl.focus();
  autoGrowInput();
  aggiornaTasto();
}

// ===== Timer, sveglie e avvisi: carte a sinistra (#870) =====
async function refreshLive() {
  const [timersR, notiR] = await Promise.all([
    send({ type: MSG.FILO_GET_TIMERS }),
    send({ type: MSG.FILO_GET_NOTIFICATIONS }),
  ]);
  const timers = (timersR?.ok && timersR.timers) || [];
  const notifications = (notiR?.ok && notiR.notifications) || [];
  Carte.setVive({ timers, notifiche: notifications });

  // Il conto alla rovescia si ridisegna ogni secondo solo finché c'è qualcosa che scorre o suona.
  const hasActiveTimer = timers.some((t) => !t.paused || t.ringing);
  if (hasActiveTimer && !liveTickHandle) {
    liveTickHandle = setInterval(refreshLive, 1000);
  } else if (!hasActiveTimer && liveTickHandle) {
    clearInterval(liveTickHandle);
    liveTickHandle = null;
  }
}

// ===== Suggerimenti, e la frase quando Filo non ha un modello =====
// Aprendosi la home non chiama il modello (#869): i suggerimenti sono quelli dell'ultima volta che Filo ha scritto.
// Senza un modello servibile la frase che dice perché, con la strada alla pagina dell'uso, sta in fondo al filo.
// `spiega`: la parola della frase che porta il perché al passaggio (la configurazione dei modelli non arrivata, #3305).
// `configAssente`: la frase dice «riprova», quindi accanto c'è il tasto che rilegge subito la configurazione.
let senzaModello = '';
let erroreInFondo = '';
let bolleOsservate = null;
function mostraSenzaModello(testo, spiega = null, configAssente = false) {
  senzaModello = testo || '';
  if (testo && spiega && self.SN_SPIEGAZIONI?.testoCon) homeMessageEl.replaceChildren(self.SN_SPIEGAZIONI.testoCon(document, testo, spiega));
  else homeMessageEl.textContent = testo || '';
  if (testo && configAssente) homeMessageEl.appendChild(tastoRiprovaConfigurazione());
  mostraONascondiSenzaModello();
}
// La risposta appena data dice già la stessa frase, col suo rimedio sotto: due volte nella stessa schermata no (#1908.2).
// Quello che stampa il terminale non è una risposta: la frase sta ancora in quella prima.
function mostraONascondiSenzaModello() {
  if (!bolleOsservate) {
    bolleOsservate = new MutationObserver(mostraONascondiSenzaModello);
    bolleOsservate.observe(bubblesEl, { childList: true });
  }
  const ultima = [...bubblesEl.querySelectorAll('.dash-bubble:not(.dash-term)')].pop();
  // Con un giro in corso non si sa ancora: la riga resta com'è, senza comparire e sparire a ogni «Riprova».
  if (!ultima || !ultima.matches('.dash-bubble-user, .dash-bubble-pending, .dash-bubble-streaming')) {
    erroreInFondo = (ultima && ultima._errore) || '';
  }
  homeMessageEl.hidden = !senzaModello || (!!erroreInFondo && senzaModello.startsWith(erroreInFondo));
}
function tastoRiprovaConfigurazione() {
  const row = document.createElement('div');
  row.className = 'dash-bubble-actions';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dash-action-btn';
  btn.textContent = '↻ Riprova';
  btn.title = 'Scarica di nuovo l\'elenco dei modelli';
  // La lettura chiesta a mano non ha il freno delle riletture automatiche: la fa la stessa richiesta della pagina Modelli.
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try { await send({ type: MSG.DEFAULT_MODELS_PUBLIC }); } catch (_) {}
    await aggiornaDashboardInSilenzio().catch(() => {});
    btn.disabled = false;
  });
  row.appendChild(btn);
  return row;
}
async function loadDashboard({ force = false } = {}) {
  const giro = ++giroDashboard;
  renderSuggestions({ pronti: false });
  const r = await send({ type: MSG.FILO_GENERATE_DASHBOARD, force });
  if (giro !== giroDashboard) return;
  mostraSenzaModello(r?.ok && r.senzaChiave ? r.message : '', r?.spiega, r?.configAssente);
  if (!force && spinteDashboard) { renderSuggestions(); return; }
  suggestions = (r?.ok && Array.isArray(r.suggestions)) ? r.suggestions : [];
  suggerimentiDel = r?.ok ? r.ts || null : null;
  suggerimentiDelModello = Boolean(r?.ok && !r.senzaChiave);
  renderSuggestions();
}

// Come loadDashboard, ma la home è già a schermo: niente passaggio dal vuoto, cambia solo se il main ha di meglio.
// È l'unica strada della home in vista (tornata davanti, prontezza cambiata): una copia della regola resta indietro (#2939.1).
async function aggiornaDashboardInSilenzio() {
  const giro = giroDashboard;
  const r = await send({ type: MSG.FILO_GENERATE_DASHBOARD });
  if (giro !== giroDashboard || !r?.ok) return;
  mostraSenzaModello(r.senzaChiave ? r.message : '', r.spiega, r.configAssente);
  const nuovi = Array.isArray(r.suggestions) ? r.suggestions : [];
  if (JSON.stringify(nuovi) === JSON.stringify(suggestions)) return;
  suggestions = nuovi;
  suggerimentiDel = r.ts || null;
  suggerimentiDelModello = !r.senzaChiave;
  renderSuggestions();
}

// È cambiato se Filo ha un modello da chiamare: prima l'accoglienza, che è ciò che l'utente aspetta al primo avvio;
// se resta chiusa si rifà almeno la frase in fondo, che altrimenti continua a spiegare un silenzio finito (#663).
async function risvegliaHome() {
  await Accoglienza.maybeOpenOnboardingLater();
  if (Accoglienza.isActive()) return;
  await aggiornaDashboardInSilenzio();
}

// ===== Bolle conversazione =====
function makeBubble({ role, text, pending = false, markdown = false, fonti = null, immagini = null }) {
  const div = document.createElement('div');
  div.className = `dash-bubble dash-bubble-${role === 'user' ? 'user' : 'filo'}`;
  // I collegamenti di una frase di Filo hanno il verdetto della porta: senza, il clic e il tasto destro chiedono l'OK (#1505).
  if (role !== 'user') div.dataset.filoVerdetti = '1';
  if (pending) div.classList.add('dash-bubble-pending');
  // L'ora la usa chi mette al loro posto nel tempo le righe delle altre app (dashboard-righe.js).
  div.dataset.ts = new Date().toISOString();
  // #162 — testo vuoto (Filo ha solo eseguito un'azione, es. aperto un link):
  // niente nodo di testo, la bolla conterrà solo i chip d'azione. Marchiamo
  // la bolla così il CSS può stringere i margini quando è "solo azioni".
  if (text || (markdown && Array.isArray(immagini) && immagini.length)) setBubbleText(div, text, markdown, fonti, immagini);
  else div.classList.add('dash-bubble-actions-only');
  return div;
}

// #418 — per le risposte di Filo la formattazione leggera condivisa, per il resto testo
// letterale. I link sono già filtrati da SN_MARKDOWN: nessuno punta alle pagine interne.
// `fonti`: le etichette che il main ha controllato per questa risposta (#2383); dal solo testo non ne nasce nessuna.
// `immagini`: le gallerie controllate dal main (#2272), al loro posto nel testo.
function setBubbleText(el, text, markdown, fonti = null, immagini = null) {
  Rispondi.ricorda(el, text);
  const conImmagini = Array.isArray(immagini) && immagini.length > 0;
  if (markdown && (text || conImmagini) && self.SN_MARKDOWN) {
    // Una risposta salvata prima di #1260 può avere ancora un marker che Filo non aveva saputo calcolare.
    const conti = self.SN_CALC && text ? self.SN_CALC.resolveCalcMarkers(text) : text;
    el.innerHTML = self.SN_MARKDOWN.render(conti, { fonti, immagini });
    el.classList.add('dash-bubble-md');
    // La riga «interrotta» la scrive il main dentro la risposta: si legge come nota, non come parole del modello.
    const ultimo = el.lastElementChild;
    if (ultimo && self.SN_CHAT_ERRORS?.eFraseInterrotta?.(ultimo.textContent)) ultimo.classList.add('dash-bubble-interrotta');
  } else if (el.classList.contains('dash-bubble-user')) {
    el.textContent = testoSenzaRiferimenti(text);
    riferimentiNellaBolla(el, text);
  } else {
    el.textContent = text || '';
  }
}
function riferimentiNellaBolla(el, text) {
  const { riferimenti: rif } = self.SN_RIFERIMENTI_CHAT.separa(text);
  if (!rif.length) return;
  const riga = document.createElement('div');
  riga.className = 'dash-bubble-rif';
  for (const r of rif) riga.appendChild(gettoneRiferimento(r));
  el.prepend(riga);
}

// La risposta mentre arriva si legge già formattata (#2388): un marcatore di spiegazione non si vede fra graffe.
function scriviInDiretta(el, text) {
  if (text && self.SN_MARKDOWN) {
    el.innerHTML = self.SN_MARKDOWN.render(text);
    el.classList.add('dash-bubble-md');
  } else {
    el.textContent = text || '';
    el.classList.remove('dash-bubble-md');
  }
}
