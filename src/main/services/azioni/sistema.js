// Le azioni di Filo sul computer: comandi, schermo, aggiornamento, volume e reti, desktop, finestra.
// Nata da handlers.js: esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta dopo il preambolo.

const PageRead = require('../pageRead');
const Registro = require('../registroCambi');
const ContestoFilo = require('../contestoFilo');
const { SN_CONST } = globalThis;
const { ACTIONS, PROMPTS } = SN_CONST;
const { Schermo, winOf } = require('../handlersComuni');
const { Gate } = require('../impostazioniEffettive');
const Storage = globalThis.SN_STORAGE;
const {
  getAssistantCwd, setAssistantCwd, chiaveSchermo, shellDeiComandi, richiestaDaEseguire, cartellaDelComando, displayCwd, cartellaMostrata,
  primaVoltaDelTerminale, perimetroLettura, bersagliMostrati, richiestaDiSistema,
} = require('../porteUscita');
const { dallaChat } = require('../autonomiaFonti');

async function azioneEseguiComando(action, { sender, confirmed, daChiedere, cartella = '', segnale = null, avanzamento = null, chatId = '' }) {
  // Si esegue il comando ESATTO classificato: mai una divergenza fra valutato e lanciato.
  const cmd = String(action.comando ?? action.command ?? action.cmd ?? '').trim();
  if (!cmd) return { executed: false, kept: true, output: { command: '', blocked: 'empty' } };
  const shell = (action._perimetro && action._perimetro.shell) || await shellDeiComandi();
  const { runCommand } = require('../terminal');
  // cwd PERSISTENTE: si parte dalla cartella corrente e si cattura quella risultante, così
  // un `cd` resta valido per il comando dopo e il client aggiorna la barra. Dopo un sì è quella della domanda (#3783), e
  // la scheda ci si sposta: l'esito dice al modello dove si trova.
  const cwd = cartella || getAssistantCwd(sender);
  // Gira proprio il codice letto dai guardiani (#4503): se intanto è cambiato, non parte.
  const Script = require('../scriptGuardati');
  if (await Script.cambiato(action)) return { executed: false, kept: true, output: { command: cmd, blocked: 'guardiano', motivo: Script.CAMBIATO } };
  // Un file che il comando sostituirebbe va prima nel cestino (#1313): se non ci va, il comando non parte.
  const Fiducia = require('../terminaleFiducia');
  const prima = await Fiducia.primaDiLanciare(cmd, action._perimetro);
  if (!prima.ok) return { executed: false, kept: true, output: { command: cmd, stdout: '', stderr: prima.errore, code: 1 } };
  const AL = globalThis.SN_ACTION_LEVELS;
  // `confirmed` da solo lo scrive chi manda: vale se il main avrebbe chiesto. Una lettura (costo 0) non ha compagni da
  // trovare nella cartella, nemmeno dopo un sì (#2312.1).
  const confermato = confirmed === true && daChiedere === true && AL.costoFor(action) > 0;
  // Le lettere di rete che il comando collega sono di Filo e continueranno a chiedere un OK (#1072.3).
  const inCorso = require('../comandiInCorso').avvia({
    comando: cmd, chat: chatId || (Registro.corrente() && Registro.corrente().chat) || '', ambito: require('../broadcast').ambitoDellaFinestra(sender && sender.win), segnale,
    racconta: avanzamento && ((vivo) => avanzamento(0, 0, '', '', vivo)),
  });
  let out;
  try {
    // Nessuna scadenza: un'installazione o una copia durano quanto devono, e si fermano quando lo dice l'utente.
    out = await require('../unitaDiRete').comando(() => runCommand(cmd, { shell, cwd, trackCwd: true, confermato,
      timeoutMs: 0, segnale: inCorso.segnale, suUscita: inCorso.suUscita }));
  } finally { inCorso.fine(); }
  try { await Fiducia.dopoIlLancio(prima.dettaglio, { riuscito: out.code === 0 }); } catch (_) {}
  // Il modello lo dice all'utente: quel file si ritrova nel cestino del sistema.
  if (prima.cestinati.length) out.cestinati = prima.cestinati;
  if (out.cwd) setAssistantCwd(sender, out.cwd);
  PageRead.ricordaLetturaRiservata(`${out.stdout || ''}\n${out.stderr || ''}`);
  return { executed: out.code === 0, kept: true, output: out };
}

async function azioneVediSchermo(action, { sender, chatId, segnale, domanda, mostraFoto }) {
  // L'immagine va al modello di «Descrivi immagine», senza cronologia né cache, e nell'esito torna testo (#778). Quella
  // di una pagina di Filo va anche a chi l'ha chiesta, per `mostraFoto`: nell'esito arriverebbe alla scheda (#2363.1).
  // In memoria resta l'ultima della chat, che l'utente può allegare a una segnalazione (#1668).
  const CE = globalThis.SN_CHAT_ERRORS;
  let foto = null;
  let ancheAllAssistente = false;
  const visto = await Schermo.guarda(action, {
    chiave: chiaveSchermo(sender),
    domanda,
    leggi: ({ dataUrl, finestra, domanda: chiesta, cosa, diFilo }) => {
      foto = { dataUrl, nome: finestra };
      ancheAllAssistente = diFilo === true;
      return Gate.text({
        action: ACTIONS.DESCRIBE_IMAGE,
        messages: PROMPTS.leggiSchermo({ dataUrl, finestra, domanda: chiesta, cosa }),
        ...(segnale ? { signal: segnale } : {}),
      });
    },
    fraseErrore: (e) => String((e && e.userMessage) || (CE && CE.friendly(e)) || ''),
    // Un audio col divieto (#3492): il modello racconta che non ha visto, il tasto per toglierlo lo dà l'avviso a chi chiede.
    vietata: (wc) => {
      const e = require('../lettoreAudioDivieto').errore(require('../lettoreAudio').idDi(wc.getURL()));
      if (sender && sender.wc) require('../impostazioniPerOrigine').spingiAllaScheda(sender.wc, { type: globalThis.SN_MSG.MSG.SHOW_TOAST, text: e.message, duration: 15000, tipo: 'audio_vietato', rimedio: { code: e.code, audio: e.audio } });
    },
  });
  const chatDellaFoto = chatId || (Registro.corrente() && Registro.corrente().chat) || '';
  if (visto && visto.executed && foto && chatDellaFoto) ContestoFilo.ricordaSchermata(chatDellaFoto, foto);
  if (visto && visto.executed && ancheAllAssistente && typeof mostraFoto === 'function') mostraFoto(foto);
  return visto;
}

// «non installare l'aggiornamento»: la stessa porta di «Annulla» sulla carta (#786.1).
const FRASI_ANNULLA = {
  partita: 'L\'installazione è già partita: non si può più fermare.',
  automatici: 'Gli aggiornamenti si installano da soli: per fermarli si spegne «Installa gli aggiornamenti da solo» in Preferenze.',
  niente: 'Non c\'è un aggiornamento chiesto da annullare.',
};
async function azioneAnnullaAggiornamento() {
  const r = await require('../../updater').annullaInstallazione();
  if (!r.ok) return { executed: false, kept: false, output: { aggiornamento: 'errore', frase: r.error, error: r.error } };
  if (!r.annullato) return { executed: false, kept: false, output: { aggiornamento: 'niente', frase: FRASI_ANNULLA[r.stato], error: FRASI_ANNULLA[r.stato] } };
  const frase = r.soloQuesta
    ? `La versione ${r.versione} non si installa da sola: se cambi idea dimmi «aggiornati». Le versioni dopo si installano come sempre.`
    : `Annullato: la versione ${r.versione || 'nuova'} non si installa. Sulla carta dell'aggiornamento c'è di nuovo «Installa».`;
  return { executed: true, kept: false, output: { aggiornamento: 'annullato', versione: r.versione, frase } };
}

async function azioneInstallaAggiornamento(action) {
  if (action && action.annulla === true) return azioneAnnullaAggiornamento();
  if (action && action.stato === true) {
    return { executed: true, kept: false, output: { aggiornamento: 'stato', frase: await require('../../updater').raccontaStato() } };
  }
  // #786 — da spento è la stessa porta di «Installa» sulla carta; con una versione pronta riavvia (#1039).
  const r = await require('../../updater').aggiornaDaChat({ riavvio: action._riavvio === true });
  const aggiornamento = r.aggiornamento || { pronto: 'pronta' }[r.esito] || r.esito;
  return {
    executed: r.eseguito === true,
    kept: false,
    output: { aggiornamento, versione: r.versione || null, frase: r.frase, ...(r.eseguito === true ? {} : { error: r.frase }) },
  };
}

async function azioneVolumeBluetoothWifi(action, { type }) {
  // #874 — la stessa porta dei tasti della home (MSG.SISTEMA_COMANDA): due cammini, un risultato.
  const r = await require('../comandiSistema').comanda(richiestaDaEseguire(type, action));
  return { executed: !!r.ok, kept: false, output: r };
}

// #2407 — la porta dell'app Batteria della home; a parole si misura sempre, «cosa consuma?» vuole l'adesso.
async function azioneBatteria(action, { type }) {
  const r = await require('../comandiSistema').comanda({ ...richiestaDaEseguire(type, action), misura: true });
  return { executed: !!r.ok, kept: false, output: r };
}

// #2377 — la stessa porta della lettera B del doppio Ctrl.
async function azioneBloccaPc(action) {
  const B = require('../bloccaComputer');
  const r = await B.blocca();
  return { executed: !!r.ok, kept: false, output: r.ok ? { bloccato: true } : { error: B.frase(r.errore) } };
}

// #2871 — «apri gli html con Filo»: Windows sceglie il predefinito solo per mano dell'utente, la chat lo porta lì.
async function azioneProgrammaPredefinito(action) {
  const r = await require('../../aperturaDalSistema').portaAllaScelta();
  return { executed: !!r.ok, kept: false, output: r.ok ? { aperta: 'app_predefinite', frase: r.frase } : { motivo: r.motivo, frase: r.frase, error: r.frase } };
}

// #2373 — la stessa porta dell'icona della barra e della lettera R del doppio Ctrl.
async function azioneRegistraSchermo(action, { sender } = {}) {
  const Reg = require('../../registrazione');
  if (action && action.ferma === true) {
    const r = await Reg.ferma({ via: 'chat' });
    return { executed: !!r.ok, kept: false, output: r.ok ? { fermata: true, scegli: 'l\'utente sceglie cosa tenere nel riquadro' } : { error: r.frase } };
  }
  if (Reg.inCorso()) return { executed: true, kept: false, output: { giaInCorso: true } };
  const r = await Reg.avvia({ win: winOf(sender), via: 'chat' });
  if (!r.ok) return { executed: false, kept: false, output: { error: r.frase, ...(r.annullata ? { annullata: true } : {}) } };
  const R = globalThis.SN_REGISTRAZIONE;
  const mancanti = Object.entries(r.mancanti || {}).map(([t, m]) => R.fraseTraccia(t, m, process.platform));
  return { executed: true, kept: false, output: { registra: true, ...(mancanti.length ? { mancanti } : {}) } };
}

async function azioneOrdinaDesktop(action) {
  const r = await require('../iconeDesktop').ordinaIcone(action);
  return { executed: !!r.ok, kept: false, output: r };
}

async function azioneComandoFinestra(action, { sender }) {
  // #419 — l'agente della home aziona i controlli del browser Filo, invece di spiegare a parole come cliccarli.
  const { COMANDI_CHAT } = require('../../barraLaterale');
  const Finestra = require('../comandiFinestra');
  const Scaricamenti = require('../scaricamentiAParole');
  const allowed = ['home', 'settings', 'account', 'minimize', 'fullscreen', 'aiuto', 'tastiera', 'tastiera_chiudi',
    ...Object.keys(COMANDI_CHAT), ...Finestra.COMANDI, ...Object.keys(Scaricamenti.COMANDI)];
  const cmd = String(action.comando ?? action.command ?? action.cmd ?? '').trim().toLowerCase();
  if (!allowed.includes(cmd)) {
    return { executed: false, kept: false, output: { window: 'invalid', command: cmd } };
  }
  const win = winOf(sender);
  if (!win) return { executed: false, kept: false };
  // Chi è già nella home non ci si porta: ricaricarla butterebbe via il
  // lavoro e la risposta prima che l'utente li legga (il bottone che
  // chiude la conversazione lo mette la chat).
  if (cmd === 'home' && /^filo:\/\/(newtab|dashboard)\b/i.test(String(sender?.tab?.url || sender?.url || ''))) {
    return { executed: true, kept: true, output: { window: 'home', already: true } };
  }
  // #2097 — le voci del tasto destro sulla fila e sugli scaricamenti, dette a parole.
  if (cmd === 'close' || cmd === 'quit') {
    // Dopo la risposta: chiusa subito, la chat che l'ha chiesto non saprebbe com'è andata.
    setImmediate(() => { try { Finestra.esegui(win, cmd); } catch (_) {} });
    return { executed: true, kept: false, output: { window: cmd } };
  }
  if (Finestra.COMANDI.includes(cmd)) {
    const r = Finestra.esegui(win, cmd);
    return { executed: r.ok, kept: false, output: { window: cmd, ...(r.gia ? { gia: true } : {}) } };
  }
  if (Scaricamenti.COMANDI[cmd]) {
    const r = await Scaricamenti.esegui(win, cmd, action.cerca);
    return { executed: r.ok, kept: false, output: { window: cmd, ...(r.ok ? {} : { error: r.error }), ...(r.fra > 1 ? { fra: r.fra } : {}), ...(r.scaricamenti ? { scaricamenti: r.scaricamenti } : {}) } };
  }
  // Da quale strada (#1468): l'Aiuto lo conta chi lo apre.
  const Strade = require('../contatoriStrade');
  const azioneStrada = dallaChat() ? { fullscreen: 'fullscreen', home: 'home', sidebar: 'barra_laterale' }[cmd] : '';
  if (azioneStrada) Strade.misura('azione', azioneStrada, 'chat', { incognito: !!win._filoIncognito });
  if (azioneStrada === 'home') Strade.misura('pagina', 'filo://newtab/', 'chat', { finestra: win._filoTabs, incognito: !!win._filoIncognito });
  if (cmd === 'fullscreen') {
    // Schermo intero «immersivo»: la view attiva copre la finestra e le barre spariscono.
    // NON preme il pulsante del lettore video: Filo non ha accesso ai comandi del sito.
    if (win._filoTabs && typeof win._filoTabs.toggleContentFullscreen === 'function') {
      win._filoTabs.toggleContentFullscreen();
    } else if (typeof win.setFullScreen === 'function') {
      win.setFullScreen(!win.isFullScreen());
    }
    return { executed: true, kept: false, output: { window: 'fullscreen' } };
  }
  // #871, #1292 — la barra laterale chiesta in chat resta aperta finché la si chiude, come da tastiera; la chat la
  // chiude anche bloccata, e la blocca o la sblocca (#1431).
  if (COMANDI_CHAT[cmd]) {
    if (!win._filoTabs?.barra) return { executed: false, kept: false };
    const r = await win._filoTabs.barra.comandoChat(cmd);
    return { executed: true, kept: false, output: { window: cmd, ...(r && r.gia ? { gia: true } : {}) } };
  }
  // #1982 — la tastiera su schermo, la stessa porta dell'icona della barra e della scorciatoia.
  if (cmd === 'tastiera' || cmd === 'tastiera_chiudi') {
    const r = await require('../../tastieraSchermo').comanda(win, { aperta: cmd === 'tastiera', via: 'chat' });
    return { executed: !!r.ok, kept: false, output: { window: cmd, ...(r.giaCosi ? { gia: true } : {}) } };
  }
  // #1433 — la guida passo passo chiesta in chat si apre sulla scheda davanti: nell'Editor è la chat del documento. Il
  // tasto dell'Aiuto apre invece la chat stessa accanto alla pagina (#2259), quindi la chat chiede la guida per nome.
  if (cmd === 'aiuto') {
    require('../../shortcuts').dispatch('guida-sulla-pagina', win, dallaChat() ? 'chat' : '');
    return { executed: true, kept: false, output: { window: 'aiuto' } };
  }
  // home / minimize / settings / account: clicca il bottone REALE
  // della shell, riusando il canale dei comandi rapidi della barra (stessa
  // via dell'assistente di pagina, MSG.SHELL_ACTION) così si riusa tutto il
  // comportamento esistente (menu ancorati, toggle finestra…).
  try { win.webContents.send('shell:trigger-button', { command: cmd }); }
  catch (_) { return { executed: false, kept: false }; }
  return { executed: true, kept: false, output: { window: cmd } };
}

// ── Preparazioni (tabellaAzioni.js): ciò che il main scrive sull'azione prima che parta, mai l'LLM ──────────

// Modalità terminale: gate duro, indipendente dal livello (#146.6). Con la modalità spenta Filo non esegue ALCUN
// comando, e il controllo viene prima del gate dei livelli: un terminale spento non fa comparire il box da digitare.
async function preparaEseguiComando(action, { sender, confirmed, assistente, perEsecuzione }) {
  const cmd = String(action.comando ?? action.command ?? action.cmd ?? '').trim();
  let s = {};
  try { s = await Storage.getSettings(); } catch (_) {}
  if (!s.terminal || !s.terminal.enabled) {
    return { executed: false, kept: true, output: { command: cmd, blocked: 'disabled' } };
  }
  // La cartella del popup la calcola il main sulla cwd vera, mai l'LLM, e non decide il livello: l'assistente la
  // sposta da sé con `cd`. Se è sparita il comando girerà nella home, e il popup dice quella (#551). Il prefisso `_`
  // la tiene fuori dalla firma dell'azione (actionSignature), così RUN e CONFIRM combaciano. Al sì vale la cartella
  // mostrata, per costo, confine ed esecuzione: un `cd` partito intanto o una chat riaperta non la cambiano (#3783).
  if (confirmed) {
    const vista = String((bersagliMostrati(sender, action) || {}).cartella || '');
    perEsecuzione.cartella = vista ? cartellaMostrata(vista) : '';
    if (vista && !perEsecuzione.cartella) perEsecuzione.richiedi = 'Rifaccio la domanda: la cartella di prima non c\'è più, e il comando girerebbe in quella scritta qui sotto.';
    else if (!vista) perEsecuzione.seChiede = 'Rifaccio la domanda: quella di prima non diceva in quale cartella sarebbe girato il comando.';
  }
  const cartella = perEsecuzione.cartella || cartellaDelComando(getAssistantCwd(sender));
  action._cwd = displayCwd(cartella);
  // Ripulita qui una volta, la stessa per popup, bottone e conferma (idempotente: la firma regge).
  const AL = globalThis.SN_ACTION_LEVELS;
  if (AL && AL.spiegazioneComando) action.spiegazione = AL.spiegazioneComando(action);
  // La frase che spiega il terminale va coi comandi in chat finché non è stata
  // mostrata (#892); la conferma è un secondo giro della stessa proposta.
  if (cmd && !confirmed && !assistente && await primaVoltaDelTerminale()) action._primaVolta = true;
  action._perimetro = perimetroLettura(sender, cartella);
  // Il comando si giudica come lo legge la shell che lo eseguirà, e parte con quella stessa (#1072.1: cmd toglie i `^`).
  action._perimetro.shell = await shellDeiComandi();
  // Un file della cartella Download è codice di altri: eseguirlo costa di più (#2987).
  try { action._perimetro.scaricati = require('../downloads').downloadsDir() || ''; } catch (_) {}
  // #810.14 — la cartella dati di Filo è un confine fisso: qui, prima del gate, a ogni livello e anche alla conferma.
  const DatiFilo = require('../datiFilo');
  const come = DatiFilo.comeComandoLaTocca(cmd, action._perimetro);
  if (come) return DatiFilo.fermo('ESEGUI_COMANDO', { command: cmd }, come);
  // Chi è fidato e cosa è arrivato da fuori: il costo del codice altrui (#1313).
  await require('../terminaleFiducia').nelPerimetro(action._perimetro, cmd);
  // Il codice che sta per partire, letto qui per il secondo guardiano (#4503). Al sì vale quello della domanda: se intanto
  // è cambiato i guardiani lo rileggono, e si richiede solo se serve.
  const visto = confirmed ? String((bersagliMostrati(sender, action) || {}).script || '') : '';
  const letto = await require('../scriptLetti').raccogli(cmd, action._perimetro);
  require('../scriptGuardati').attacca(action, letto);
  if (confirmed && letto && letto.impronta && letto.impronta !== visto) {
    perEsecuzione.rileggi = true;
    perEsecuzione.seChiede = 'Rifaccio la domanda: il file è cambiato da quando te l\'ho chiesto.';
  }
  return null;
}

// Guardare lo schermo (#778): gate duro e scelta della finestra, prima del gate dei livelli. Spenta in Preferenze,
// Filo guarda solo le sue pagine (#2363); cosa resta fuori lo decide Schermo.prepara. Il popup deve dire QUALE
// finestra: la sceglie qui il main, dal nome che ha dato il modello; all'OK vale quella mostrata.
async function preparaVediSchermo(action, { sender, confirmed }) {
  let s = {};
  try { s = await Storage.getSettings(); } catch (_) {}
  const mostrata = confirmed ? ((bersagliMostrati(sender, action) || {}).finestra || null) : null;
  let da = {};
  try {
    da = {
      finestra: sender && sender.win ? sender.win.id : null, pagina: sender && sender.wc ? sender.wc.id : null,
      incognito: !!(sender && (sender.isIncognito || (sender.win && sender.win._filoIncognito))) || require('../../shim/storage').inIncognito(),
    };
  } catch (_) { da = {}; }
  const pre = await Schermo.prepara(action, { settings: s, chiave: chiaveSchermo(sender), mostrata, da });
  return pre.esito || null;
}

// #874 — il livello di un comando del sistema lo decide la stessa lettura della richiesta che poi la esegue:
// scritta qui sempre, sopra qualunque valore arrivato col modello.
async function preparaComandoDiSistema(action, { sender, confirmed, type }) {
  const C = require('../comandiSistema');
  const q = C.normalizzaRichiesta(richiestaDiSistema(type, action));
  // Una richiesta che non partirebbe torna al modello subito, senza un popup che chiede di confermarla.
  if (q.errore) return { executed: false, kept: false, output: { ok: false, cosa: type.toLowerCase(), errore: 'richiesta', frase: q.errore } };
  let nome = q.nome || '';
  // Il dispositivo che la conferma ha nominato, fissato col suo indirizzo: lo scrive solo il main (#2394.1).
  let indirizzo = '';
  // Già com'è chiesto (la rete è quella, le cuffie sono staccate, la radio è spenta): niente da confermare.
  let gia = false;
  // Rete e dispositivo da confermare: il popup nomina quello che partirà, trovato prima di chiedere; all'OK parte
  // quello mostrato. Un nome che non ne trova uno solo torna al modello con l'elenco, senza una conferma a vuoto.
  if (nome && (type === 'WIFI' || q.collega === false || q.dimentica || q.abbina)) {
    if (confirmed) {
      const visti = bersagliMostrati(sender, action);
      if (visti && typeof visti.nome === 'string' && visti.nome) nome = visti.nome;
      if (visti && typeof visti.indirizzo === 'string') indirizzo = visti.indirizzo;
    } else {
      const trovato = await C.risolviNome(q);
      if (trovato.esito) return { executed: false, kept: false, output: trovato.esito };
      if (trovato.nome) nome = trovato.nome;
      if (trovato.indirizzo) indirizzo = trovato.indirizzo;
      if (trovato.mostrato) action._nomeMostrato = trovato.mostrato;
      else delete action._nomeMostrato;
      gia = trovato.gia === true;
    }
  } else if (!nome && q.acceso === false && !confirmed) {
    const letto = globalThis.SN_SISTEMA_MAIN && typeof globalThis.SN_SISTEMA_MAIN.stato === 'function' ? globalThis.SN_SISTEMA_MAIN.stato() : null;
    // Una radio letta prima di una pausa del lettore (`vecchio`) non è «già spenta»: si chiede la conferma (#2394).
    const vecchia = letto && Array.isArray(letto.vecchio) && letto.vecchio.includes(type === 'WIFI' ? 'wifi' : 'bluetooth');
    const radio = letto && !vecchia && (type === 'WIFI' ? letto.wifi : letto.bluetooth);
    gia = !!radio && radio.acceso === false;
  }
  action._richiestaSistema = { ...q, ...(nome ? { nome } : {}), ...(gia ? { gia: true } : {}) };
  // Il nome sta anche fuori, dove il recinto dei testi salvati lo trova (CAMPI_SALVATI in azioniPerModello.js).
  if (nome) action._nomeSistema = nome;
  else delete action._nomeSistema;
  if (type === 'BLUETOOTH' && nome && indirizzo) action._indirizzoSistema = indirizzo;
  else delete action._indirizzoSistema;
  return null;
}

// #2407 — il nome vero del programma o della scheda si trova prima, come per reti e dispositivi: la conferma lo dice.
async function preparaBatteria(action, { sender, confirmed, type }) {
  const Batteria = require('../batteria');
  const richiesta = richiestaDiSistema(type, action);
  const q = Batteria.normalizza(richiesta);
  if (q.errore) return { executed: false, kept: false, output: { ok: false, cosa: 'batteria', ...Batteria.frasi(q.errore) } };
  let nome = '';
  if (q.chiudi || q.sospendi) {
    nome = q.nome;
    const visti = confirmed ? bersagliMostrati(sender, action) : null;
    if (visti && typeof visti.nome === 'string' && visti.nome) nome = visti.nome;
    else if (!confirmed) {
      const trovato = await require('../comandiSistema').risolviNome(richiesta);
      if (trovato.esito) return { executed: false, kept: false, output: trovato.esito };
      if (trovato.nome) nome = trovato.nome;
    }
  }
  action._richiestaSistema = { ...q, ...(nome ? { nome } : {}) };
  if (nome) action._nomeSistema = nome;
  else delete action._nomeSistema;
  return null;
}

// #1039 — «aggiornati» riavvia Filo solo se una versione è già pronta: lo dice l'updater, mai il modello.
async function preparaInstallaAggiornamento(action) {
  // «non installare l'aggiornamento» (#786.1), e «che versione hai?» (#4296): i soli valori che `operazione` conosce.
  const operazione = String(action.operazione || '').trim().toLowerCase();
  for (const o of ['annulla', 'stato']) { if (operazione === o) action[o] = true; else delete action[o]; }
  let st = null;
  if (!action.annulla && !action.stato) { try { st = await require('../../updater').statoAggiornamento(); } catch (_) {} }
  action._riavvio = !!(st && st.riavvio);
  action._versione = action._riavvio ? st.versione : null;
  action._conBarra = action._riavvio && st.piattaforma === 'win32';
}

async function azioneLeggiComputer(action) {
  return { executed: true, kept: true, output: await require('../letturaComputer').leggi(action) };
}

const PREPARA = {
  ESEGUI_COMANDO: preparaEseguiComando,
  VEDI_SCHERMO: preparaVediSchermo,
  VOLUME: preparaComandoDiSistema,
  BLUETOOTH: preparaComandoDiSistema,
  WIFI: preparaComandoDiSistema,
  BATTERIA: preparaBatteria,
  INSTALLA_AGGIORNAMENTO: preparaInstallaAggiornamento,
};

module.exports = {
  ESEGUI_COMANDO: azioneEseguiComando,
  VEDI_SCHERMO: azioneVediSchermo,
  INSTALLA_AGGIORNAMENTO: azioneInstallaAggiornamento,
  VOLUME: azioneVolumeBluetoothWifi,
  BLUETOOTH: azioneVolumeBluetoothWifi,
  WIFI: azioneVolumeBluetoothWifi,
  BATTERIA: azioneBatteria,
  LEGGI_COMPUTER: azioneLeggiComputer,
  ORDINA_DESKTOP: azioneOrdinaDesktop,
  BLOCCA_PC: azioneBloccaPc,
  PROGRAMMA_PREDEFINITO: azioneProgrammaPredefinito,
  REGISTRA_SCHERMO: azioneRegistraSchermo,
  COMANDO_FINESTRA: azioneComandoFinestra,
  prepara: PREPARA,
};
