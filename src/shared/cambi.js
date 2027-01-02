// I cambi di stato come eventi del filo (#867): il nome di ogni impostazione, il confronto fra due
// scritture, la frase in parole, la fusione dei ritocchi ripetuti e cosa scrivere per annullare.
// Logica pura: chi osserva le scritture è src/main/services/registroCambi.js; regole in tests/unit/cambi.test.mjs.

(function (global) {
  'use strict';

  // ── Le voci: ogni impostazione scrivibile, col nome della sua pagina ─────────
  // `livello` è quello che chiede la chat per rimetterla com'era (ANNULLA_CAMBIO): 2 se toccarla
  // chiede conferma anche a IMPOSTA_PREFERENZA. `segreto`: il valore non entra nel registro.
  const sino = (si, no) => (v) => (v ? si : no);
  const ATTIVO = sino('attivo', 'spento');
  const ATTIVA = sino('attiva', 'spenta');
  const ATTIVI = sino('accesi', 'spenti');
  // I decimali restano quelli che il valore ha davvero; la parte intera prende il punto delle migliaia (1.500 ms).
  const intero = (n) => n.toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 0 });
  const numero = (v) => {
    const [i, d] = String(Number(v)).split('.');
    return /^-?\d+$/.test(i) ? `${intero(Number(i))}${d ? `,${d}` : ''}` : String(Number(v)).replace('.', ',');
  };
  const percento = (v) => `${Math.round(Number(v) * 100)}%`;
  // I livelli di privacy (#1589) coi nomi che l'utente vede in Sicurezza: li dice livelliPrivacy.js.
  function livelliPrivacy() {
    if (!global.SN_LIVELLI_PRIVACY && typeof require === 'function') require('./livelliPrivacy.js');
    return global.SN_LIVELLI_PRIVACY;
  }
  const nomeLivelloPrivacy = (v) => {
    const L = livelliPrivacy();
    const l = L && L.LIVELLI.find((x) => x.id === v);
    return l ? l.nome.toLowerCase() : (v == null ? 'nessuno' : String(v));
  };
  const nomeCategoria = (c) => { const L = livelliPrivacy(); return L ? L.nomeCategoria(c) : String(c); };
  const riquadroLeggibile = (x) => {
    if (!global.SN_RIQUADRI_NASCOSTI && typeof require === 'function') require('./riquadriNascosti.js');
    return global.SN_RIQUADRI_NASCOSTI ? global.SN_RIQUADRI_NASCOSTI.leggibile(x) : String(x);
  };
  const millisecondi = (v) => `${intero(Math.round(Number(v)))} ms`;
  const lettereDoppie = (l) => {
    const D = global.SN_DOPPIO_TOCCO;
    const voci = Array.isArray(l) ? l.filter((x) => x && x.lettera) : [];
    return voci.length ? voci.map((x) => (D ? D.etichetta(x) : `${x.lettera}${x.lettera}`)).join(', ') : 'nessuna';
  };

  function etichettaColoreTab(k) {
    const meta = global.SN_TAB_COLOR && Array.isArray(global.SN_TAB_COLOR.IDENTITY_PARAM_META)
      ? global.SN_TAB_COLOR.IDENTITY_PARAM_META.find((m) => m.key === k) : null;
    return meta ? meta.label.toLowerCase() : 'un parametro';
  }
  function etichettaToken(k) {
    const t = global.SN_THEME_TOKENS && global.SN_THEME_TOKENS.get ? global.SN_THEME_TOKENS.get(k) : null;
    return t && t.label ? t.label.toLowerCase() : 'un dettaglio';
  }
  // Il nome della griglia di Opzioni → Modelli, uno per funzione («Mazzi — chat di ricerca carte»): lo dà la griglia.
  function etichettaFunzione(k) {
    const MC = global.SN_MODEL_CHAIN;
    try {
      const nome = MC && MC.etichetta ? MC.etichetta(k) : '';
      if (nome && nome !== k) return nome;
    } catch (_) {}
    const C = global.SN_CONST;
    const l = C && C.actionLabel ? C.actionLabel(k) : k;
    return l && l !== k ? l : 'una funzione';
  }
  const NOMI_CHIAVI = { openrouter: 'OpenRouter', tavily: 'Tavily' };
  function tastiDiFilo() {
    if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
    return global.SN_TASTI;
  }
  function nomeAzioneFilo(k) {
    const T = tastiDiFilo();
    const azione = T && T.AZIONI_FILO ? T.AZIONI_FILO.find((x) => x.id === k) : null;
    return azione ? azione.nome : 'un\'azione di Filo';
  }
  function scorciatoiaLeggibile(v) {
    const T = tastiDiFilo();
    return v ? (T ? T.etichettaFilo(v) : String(v)) : 'quella di serie';
  }
  function combinazioniDiFilo() {
    tastiDiFilo();
    if (!global.SN_COMBINAZIONI && typeof require === 'function') require('./combinazioni.js');
    return global.SN_COMBINAZIONI;
  }
  function nomeAzioneIcona(k) {
    const C = combinazioniDiFilo();
    return (C && C.nome(k)) || 'un\'azione del tasto destro';
  }
  function combinazioneLeggibile(v) {
    const C = combinazioniDiFilo();
    return v ? (C ? C.etichetta(v) : String(v)) : 'nessuna';
  }

  // Un numero di token che può tornare ai predefiniti: tetti del contesto e lunghezze delle risposte lo dicono uguale.
  const tokenOPredefiniti = (v) => (v == null || v === '' ? 'come i predefiniti' : `${Math.round(Number(v)).toLocaleString('it-IT', { useGrouping: true })} token`);

  // I motivi di SN_SOUNDS (sounds.js) come li legge l'utente.
  const NOMI_TONI = { default: 'standard', gentle: 'delicata', urgent: 'urgente', chime: 'carillon', bell: 'campanello' };
  const inProporzione = (v) => (v == null || v === '' ? 'in proporzione agli avvisi' : Number(v) ? `${String(Number(v)).replace('.', ',')} s` : 'finché non la chiudi');

  // Una voce «base.*» col nome calcolato ha anche `insieme`: come si chiama quando si parla di tutte (#1921.2).
  const VOCI = {
    theme: { nome: 'tema', valori: { light: 'chiaro', dark: 'scuro', system: 'come il sistema' }, livello: 1 },
    textScale: { nome: 'dimensione del testo', valore: percento, livello: 1 },
    showHomeMessage: { nome: 'Filo scrive per primo nella home', valore: sino('sì', 'no'), livello: 1 },
    'filoParla.downloadOgniMin': { nome: 'ritmo dei messaggi sui download', valore: (v) => global.SN_CONST.nomeRitmoDownload(v), livello: 1 },
    'homeSistema.*': { nome: (k) => `voce «${{ bluetooth: 'Bluetooth', rete: 'Wi-Fi' }[k] || k}» nella home`, insieme: 'voci del sistema nella home', valore: sino('mostrata', 'nascosta'), livello: 1 },
    'tabPreview.enabled': { nome: 'anteprima delle schede', valore: ATTIVA, livello: 1 },
    'tabPreview.size': { nome: 'dimensione dell\'anteprima delle schede', livello: 1 },
    'tabPreview.ritardoMs': { nome: 'attesa dell\'anteprima delle schede', valore: millisecondi, livello: 1 },
    'lettoreAudio.attivo': { nome: 'lettore audio', valore: ATTIVO, livello: 1 },
    'lettoreAudio.partenza': { nome: 'partenza dell\'audio all\'apertura', valori: { musica: 'solo la musica', sempre: 'sempre', mai: 'mai' }, livello: 1 },
    'lettoreAudio.coda': { nome: 'passaggio al brano dopo della cartella', valore: ATTIVO, livello: 1 },
    'lettoreAudio.pausaConAltri': { nome: 'pausa della musica quando parte un altro suono', valore: ATTIVA, livello: 1 },
    'lettoreAudio.trascriviDaSolo': { nome: 'trascrizione automatica degli audio aperti', valore: ATTIVA, livello: 2 },
    'lettoreAudio.spente': {
      nome: 'proposte del lettore audio spente', livello: 1,
      valore: (v) => (Array.isArray(v) && v.length ? v.map((p) => ({ trascrivi: 'trascrivi', ripeti: 'ripeti il pezzo' }[p] || p)).join(', ') : 'nessuna'),
    },
    scriviNellaFila: { nome: 'scrivere nello spazio a destra del «+»', valori: { puntatore: 'basta il puntatore', clic: 'dopo un clic', spento: 'spento' }, livello: 1 },
    'scriviOvunque.acceso': { nome: 'barra che si apre scrivendo fuori da una casella', valore: ATTIVA, livello: 1 },
    'scriviOvunque.pausaMs': { nome: 'pausa prima che la barra si apra dove il sito usa i tasti', valore: millisecondi, livello: 1 },
    'ctrlTab.modo': { nome: 'il tasto che passa da una scheda all\'altra', valori: { recenti: 'la scheda usata prima', barra: 'la scheda dopo nella barra', spento: 'niente' }, livello: 1 },
    'ctrlTab.elencoMs': { nome: 'attesa dell\'elenco delle schede recenti', valore: millisecondi, livello: 1 },
    'tabColor.*': { nome: (k) => `colore delle tab, ${etichettaColoreTab(k)}`, insieme: 'colore delle tab', valore: numero, livello: 1 },
    // L'immagine della home (#2649) è un rimando a un file: a chi legge si dice che è un'immagine, non il suo nome.
    'themeTokens.*': { nome: (k) => `aspetto, ${etichettaToken(k)}`, insieme: 'aspetto', valore: (v) => (v == null || v === '' ? 'predefinito' : /^filo:\/\/icone\//.test(String(v)) ? 'un\'immagine scelta' : String(v)), livello: 1 },
    agentStyle: { nome: 'stile dell\'agente', testo: true, livello: 2 },
    timerRingtone: { nome: 'suoneria del timer', valori: NOMI_TONI, livello: 1 },
    timerRingtoneVolume: { nome: 'volume della suoneria del timer', valore: (v) => `${numero(v)}%`, livello: 1 },
    'suoneriaDurata.minuti': { nome: 'minuti di suoneria di timer e sveglie', valore: (v) => `${numero(v)} min`, livello: 1 },
    'suoneriaDurata.bipMinuti': { nome: 'minuti di bip dopo la suoneria', valore: (v) => (Number(v) ? `${numero(v)} min` : 'niente bip'), livello: 1 },
    'terminal.enabled': { nome: 'modalità terminale', valore: ATTIVA, livello: 2 },
    'schermo.guarda': { nome: 'guardare lo schermo', valore: sino('acceso', 'spento'), livello: 2 },
    'schermo.fotoAllAssistente': { nome: 'foto delle pagine di Filo all\'assistente', valore: ATTIVA, livello: 1 },
    'fogli.inFilo': { nome: 'fogli di calcolo aperti in Filo', valore: ATTIVO, livello: 1 },
    'nomiSensati.scaricamenti': { nome: 'nome sensato ai file scaricati', valore: ATTIVO, livello: 2 },
    'scaricamenti.riprendiDaSoli': { nome: 'ripresa da soli dei download interrotti', valore: ATTIVA, livello: 1 },
    'archivi.inFilo': { nome: 'archivi aperti in Filo', valore: ATTIVO, livello: 1 },
    'archivi.leggiDentro': { nome: 'lettura dei documenti dentro gli archivi', valore: ATTIVA, livello: 1 },
    'schedeAperte.leggere': { nome: 'lettura delle schede aperte', valore: ATTIVA, livello: 2 },
    'posta.sottofondo': { nome: 'lettura della posta in sottofondo', valore: ATTIVA, livello: 2 },
    'posta.parallelo': { nome: 'mail lette insieme in sottofondo', livello: 1 },
    'altreApp.enabled': { nome: 'uso delle altre applicazioni', valore: ATTIVO, livello: 2 },
    'altreApp.applicazioni.*': {
      nome: (app) => `cosa può fare Filo in «${app}»`,
      insieme: 'cosa può fare Filo in ogni applicazione del computer',
      valore: (v) => ({ usa: 'usarla', guarda: 'solo guardarla', mai: 'niente, mai' }[v] || 'chiede la prima volta'),
      livello: 2,
    },
    'aggiornamenti.automatici': { nome: 'installazione automatica degli aggiornamenti', valore: ATTIVA, livello: 2 },
    'propostaEmail.attiva': { nome: 'email del tuo account proposta nei siti', valore: ATTIVA, livello: 1 },
    'propostaEmail.incognito': { nome: 'email proposta anche in incognito', valore: ATTIVA, livello: 1 },
    'compilazione.password': { nome: 'password salvate proposte nei siti', valore: sino('attive', 'spente'), livello: 1 },
    'compilazione.indirizzi': { nome: 'indirizzi salvati proposti nei siti', valore: sino('attivi', 'spenti'), livello: 1 },
    'compilazione.carte': { nome: 'carte salvate proposte nei siti', valore: sino('attive', 'spente'), livello: 1 },
    'compilazione.salva': { nome: 'domanda se salvare password, indirizzi e carte', valore: ATTIVA, livello: 1 },
    'compilazione.porta': { nome: 'proposta di portare le password da un altro browser', valore: ATTIVA, livello: 1 },
    'consiglioAutonomia.attivo': { nome: 'consiglio sul livello di autonomia a chi conferma tutto al volo', valore: ATTIVO, livello: 1 },
    'testoDeiCampi.attivo': { nome: 'testo dei campi che non si perde', valore: ATTIVO, livello: 1 },
    'testoDeiCampi.giorni': { nome: 'durata del testo dei campi', valore: (v) => (Number(v) === 1 ? '1 giorno' : `${numero(v)} giorni`), livello: 1 },
    'aggiornamenti.installa': {
      nome: 'installazione degli aggiornamenti', valori: { avvio: 'all\'apertura, con la barra', chiusura: 'in silenzio alla chiusura' }, livello: 1,
    },
    'aggiornamenti.ogniOre': { nome: 'controllo delle versioni nuove', valore: (v) => (Number(v) === 1 ? 'ogni ora' : `ogni ${numero(v)} ore`), livello: 1 },
    'aggiornamenti.fermoMinuti': { nome: 'attesa a computer fermo prima di aggiornarsi', valore: (v) => `${numero(v)} minuti`, livello: 1 },
    'aggiornamenti.canale': {
      nome: 'canale degli aggiornamenti', valori: { veloce: 'veloce, ogni versione', stabile: 'stabile, una versione il lunedì' }, livello: 1,
    },
    'terminal.shell': { nome: 'shell del terminale', valori: { powershell: 'PowerShell', cmd: 'Prompt dei comandi', bash: 'Bash' }, livello: 2 },
    'tts.voice': { nome: 'voce di riserva della lettura', valore: (v) => v || 'automatica', livello: 1 },
    'tts.rate': { nome: 'velocità di lettura', valore: (v) => `${numero(v)}×`, livello: 1 },
    'tts.pitch': { nome: 'tono di lettura', valore: numero, livello: 1 },
    'tts.modelVoice': { nome: 'voce naturale', valore: (v) => v || 'automatica', livello: 1 },
    'dictation.autoSend': { nome: 'invio di quello che detti nelle chat', valore: sino('da solo', 'a mano, dopo averlo corretto'), livello: 1 },
    'dictation.silenceSec': { nome: 'pausa che chiude il microfono delle chat', valore: (v) => `${numero(v)} s`, livello: 1 },
    'dictation.cancelSec': { nome: 'tempo per annullare l\'invio vocale', valore: (v) => `${numero(v)} s`, livello: 1 },
    'dictation.ripulisci': { nome: 'dettatura ripulita', valore: ATTIVA, livello: 1 },
    'dictation.lungoSec': { nome: 'silenzio che chiude «Detta»', valore: (v) => `${numero(v)} s`, livello: 1 },
    'dictation.suonoFine': { nome: 'suono quando Filo smette di ascoltare da solo', valore: ATTIVA, livello: 1 },
    'contestoFilo.giorni': {
      nome: 'giorni di conversazioni che la chat ricorda',
      valore: (v) => (v == null || v === '' ? 'come i predefiniti' : `${numero(v)} ${Number(v) === 1 ? 'giorno' : 'giorni'}`),
      livello: 2,
    },
    'contestoFilo.token': {
      nome: 'tetto in token di quello che la chat ricorda',
      valore: tokenOPredefiniti,
      livello: 2,
    },
    'contestoFilo.soglia': {
      nome: 'soglia oltre la quale la chat compatta la conversazione',
      valore: tokenOPredefiniti,
      livello: 2,
    },
    'contestoFilo.esito': {
      nome: 'tetto oltre il quale un esito arriva alla chat a pagine',
      valore: tokenOPredefiniti,
      livello: 2,
    },
    'contestoFilo.budget': {
      nome: 'budget in token di un messaggio della chat',
      valore: tokenOPredefiniti,
      livello: 2,
    },
    'contestoFilo.memoria': {
      nome: 'tetto di chi sei e delle preferenze che la chat ha sempre davanti',
      valore: tokenOPredefiniti,
      livello: 2,
    },
    'contestoFilo.indice': {
      nome: 'tetto dell\'indice delle memorie per argomento',
      valore: tokenOPredefiniti,
      livello: 2,
    },
    'contestoFilo.cache': {
      nome: 'durata della cache della chat',
      valore: (v) => (v === '1h' ? 'un\'ora' : (v === '5m' ? '5 minuti' : 'come i predefiniti')),
      livello: 2,
    },
    ...Object.fromEntries([
      ['conversazioni', 'della chat e delle conversazioni'],
      ['testi', 'di traduzioni, riscritture e riassunti'],
      ['brevi', 'brevi (spiegazioni, titoli, correttore)'],
    ].map(([f, di]) => [`lunghezzaRisposte.${f}`, {
      nome: `lunghezza massima delle risposte ${di}`,
      valore: tokenOPredefiniti,
      livello: 2,
    }])),
    'corsiaVeloce.soglia': {
      nome: 'sicurezza che serve alla corsia veloce della chat per agire da sola',
      valore: (v) => (v == null || v === '' ? 'come i predefiniti' : `${Math.round(Number(v) * 100)}%`),
      livello: 2,
    },
    'corsiaVeloce.bozza': { nome: 'preparazione della chat mentre scrivi nella home', valore: ATTIVA, livello: 1 },
    'ricordi.soglia': {
      nome: 'sicurezza che serve perché una vecchia conversazione entri da sola in un messaggio',
      valore: (v) => (v == null || v === '' ? 'quella di partenza' : `${Math.round(Number(v) * 100)}%`),
      livello: 2,
    },
    'ricordi.massimo': {
      nome: 'vecchie conversazioni che entrano da sole in un messaggio',
      valore: (v) => (v == null || v === '' ? 'come di partenza' : (Number(v) === 0 ? 'nessuna' : `al massimo ${numero(v)}`)),
      livello: 2,
    },
    'autoArchive.enabled': { nome: 'riordino automatico delle schede', valore: ATTIVO, livello: 1 },
    'autoArchive.onIdle': { nome: 'archiviazione quando Filo è inattivo', valore: ATTIVA, livello: 1 },
    'autoArchive.idleHours': { nome: 'ore di inattività prima di archiviare', valore: numero, livello: 1 },
    'autoArchive.onClose': { nome: 'riordino alla riapertura', valore: ATTIVO, livello: 1 },
    'barraLaterale.spinta': { nome: 'apertura della barra laterale dal bordo', valore: ATTIVA, livello: 1 },
    'barraLaterale.schede': { nome: 'schede dal bordo alto a schermo intero', valore: sino('compaiono', 'restano nascoste'), livello: 1 },
    'barraLaterale.striscia': { nome: 'bordo di carta a sinistra', valore: sino('compare', 'non compare'), livello: 1 },
    'barraLaterale.cartellino': { nome: 'cartellino della barra laterale', valore: sino('compare la prima volta', 'non compare'), livello: 1 },
    'barraLaterale.sporge': { nome: 'quanto sporge il bordo di carta a sinistra', valore: (v) => `${intero(Math.round(Number(v)))} px`, livello: 1 },
    'barraLaterale.da': { nome: 'quanto vicino compare il bordo di carta a sinistra', valore: (v) => `${intero(Math.round(Number(v)))}% della larghezza`, livello: 1 },
    'barraLaterale.attesaMs': { nome: 'attesa sul bordo prima che la barra laterale si apra', valore: millisecondi, livello: 1 },
    'barraLaterale.uscitaMs': { nome: 'tempo prima che la barra laterale si chiuda', valore: millisecondi, livello: 1 },
    'barraLaterale.bloccata': { nome: 'barra laterale bloccata aperta', valore: sino('bloccata', 'sopra la pagina'), livello: 1 },
    'menuIcone.icona': { nome: 'grandezza delle icone del tasto destro', valore: (v) => `${intero(Math.round(Number(v)))} px`, livello: 1 },
    'menuIcone.colonne': { nome: 'icone per riga nel tasto destro', valore: numero, livello: 1 },
    'menuIcone.nome': { nome: 'riga del nome nel tasto destro', valore: (v) => (v === 'passaggio' ? 'solo al passaggio' : 'sempre'), livello: 1 },
    'menuIcone.chiusura': { nome: 'chiusura del menu del tasto destro', valore: (v) => (v === 'conferma' ? 'dopo la conferma' : 'subito'), livello: 1 },
    'menuIcone.ordineUso': { nome: 'ordine dall\'uso delle icone del tasto destro', valore: ATTIVO, livello: 1 },
    'menuIcone.anteprima': { nome: 'anteprima sulle icone del tasto destro', valore: ATTIVO, livello: 1 },
    'menuIcone.anteprimaMs': { nome: 'attesa prima dell\'anteprima sulle icone del tasto destro', valore: millisecondi, livello: 1 },
    'tastieraSchermo.disposizione': { nome: 'disposizione della tastiera su schermo', valore: (v) => ({ it: 'italiana', en: 'inglese' })[v] || 'nella lingua di Filo', livello: 1 },
    'tastieraSchermo.tasto': { nome: 'dimensione dei tasti della tastiera su schermo', valore: (v) => `${intero(Math.round(Number(v)))} px`, livello: 1 },
    'tastieraSchermo.opacita': { nome: 'opacità della tastiera su schermo', valore: (v) => `${intero(Math.round(Number(v)))}%`, livello: 1 },
    'pannelloDestro.spinta': { nome: 'apertura del pannello degli strumenti dal bordo destro', valore: ATTIVA, livello: 1 },
    'pannelloDestro.striscia': { nome: 'bordo di carta a destra', valore: sino('compare', 'non compare'), livello: 1 },
    'pannelloDestro.cartellino': { nome: 'cartellino del pannello degli strumenti', valore: sino('compare la prima volta', 'non compare'), livello: 1 },
    'pannelloDestro.sporge': { nome: 'quanto sporge il bordo di carta a destra', valore: (v) => `${intero(Math.round(Number(v)))} px`, livello: 1 },
    'pannelloDestro.da': { nome: 'da dove compare il bordo di carta a destra', valore: (v) => `${intero(Math.round(Number(v)))}% della larghezza`, livello: 1 },
    'pannelloDestro.attesaMs': { nome: 'attesa sul bordo prima che il pannello degli strumenti si apra', valore: millisecondi, livello: 1 },
    'pannelloDestro.uscitaMs': { nome: 'tempo prima che il pannello degli strumenti si chiuda', valore: millisecondi, livello: 1 },
    'pannelloDestro.bloccato': { nome: 'pannello degli strumenti bloccato aperto', valore: sino('bloccato', 'sopra la pagina'), livello: 1 },
    'avvisoSchermoPieno.durataMs': { nome: 'durata dell\'avviso del sito a schermo intero', valore: millisecondi, livello: 1 },
    'zoomPagina.riquadroMs': { nome: 'tempo in vista della percentuale dello zoom', valore: millisecondi, livello: 1 },
    'osserva.attesaMs': { nome: 'attesa della scheda osservata dopo l\'ultimo messaggio', valore: millisecondi, livello: 1 },
    'osserva.turniOra': { nome: 'turni in un\'ora della scheda osservata', valore: numero, livello: 1 },
    'doppioTocco.sogliaMs': { nome: 'tempo per il doppio tocco di una lettera', valore: millisecondi, livello: 1 },
    'doppioTocco.lettere': { nome: 'lettere col doppio tocco nella home', valore: lettereDoppie, livello: 1 },
    'doppioCtrl.acceso': { nome: 'doppio Ctrl con le lettere di Filo', valore: ATTIVO, livello: 1 },
    'doppioCtrl.sogliaMs': { nome: 'tempo fra i due tocchi di Ctrl', valore: millisecondi, livello: 1 },
    'doppioCtrl.lettere': { nome: 'lettere del doppio Ctrl', valore: (l) => (global.SN_DOPPIO_CTRL ? global.SN_DOPPIO_CTRL.descrivi(l) : 'cambiate'), livello: 1 },
    'ricercaFilo.pausaMs': { nome: 'pausa prima che la ricerca nel filo porti al risultato', valore: millisecondi, livello: 1 },
    'riflessione.acceso': { nome: 'riflessione di fine giornata', valore: ATTIVA, livello: 1 },
    'riflessione.ora': { nome: 'ora della riflessione', valore: (v) => `dopo le ${v}`, livello: 1 },
    'riflessione.pausaMin': { nome: 'pausa prima della riflessione', valore: (v) => `${numero(v)} min`, livello: 1 },
    'riflessione.batteriaMin': { nome: 'batteria sotto la quale la riflessione aspetta', valore: (v) => `${numero(v)}%`, livello: 1 },
    'riflessione.spesaMax': { nome: 'tetto di spesa di una riflessione', valore: (v) => `${numero(v)} $`, livello: 1 },
    // Ogni argomento di src/argomenti/ ha la sua voce, così i contatori anonimi dicono quale si spegne; uno scritto
    // dall'utente cade nella jolly, che non ne porta il nome. Sentinella: tests/unit/argomentiRiflessione.test.mjs.
    'riflessione.argomenti.barra': { nome: 'riflessione su «Ricerche della home senza risposta»', valore: (v) => (v === false ? 'spenta' : 'attiva'), livello: 1 },
    'riflessione.argomenti.*': { nome: 'argomento della riflessione', valore: (v) => (v === false ? 'spento' : 'attivo'), livello: 1 },
    'paroleBarra.*': { nome: 'parola imparata per la home', valore: (v) => (v ? `peso ${v}` : 'nessuna'), livello: 1 },
    'riavvioPc.acceso': { nome: 'riavvio del PC quando non lo usi', valore: ATTIVO, livello: 1 },
    'riavvioPc.minuti': { nome: 'minuti a PC fermo prima del riavvio', valore: numero, livello: 1 },
    'riavvioPc.soloAvviso': { nome: 'riavvio del PC, solo avviso', valore: ATTIVO, livello: 1 },
    'salute.acceso': { nome: 'salute del computer', valore: ATTIVA, livello: 1 },
    'salute.windows': { nome: 'aggiornamenti di Windows nella salute del computer', valore: ATTIVO, livello: 1 },
    'salute.driver': { nome: 'driver nella salute del computer', valore: ATTIVO, livello: 1 },
    'salute.daTogliere': { nome: 'programmi da togliere nella salute del computer', valore: ATTIVO, livello: 1 },
    'salute.bios': { nome: 'proposta del BIOS nuovo', valore: ATTIVA, livello: 1 },
    'salute.ogniGiorni': { nome: 'giorni fra un controllo del computer e l\'altro', valore: numero, livello: 1 },
    'salute.ricerca': { nome: 'ricerca sulle cartelle che non si spiegano', valore: ATTIVA, livello: 1 },
    'salute.spesaMax': { nome: 'spesa al mese della ricerca sul disco', valore: (v) => `${v} $`, livello: 1 },
    'salute.spazio': { nome: 'salute del computer, lo spazio sul disco', valore: ATTIVA, livello: 1 },
    'salute.aggiornamenti': { nome: 'salute del computer, gli aggiornamenti', valore: ATTIVA, livello: 1 },
    'salute.programmi': { nome: 'salute del computer, i programmi che partono da soli', valore: ATTIVA, livello: 1 },
    'salute.password': { nome: 'salute del computer, i file con password', valore: ATTIVA, livello: 1 },
    'riassuntoSchede.enabled': { nome: 'riassunto delle schede chiuse', valore: ATTIVO, livello: 1 },
    'pagineAlModello.enabled': { nome: 'invio delle pagine visitate al modello della chat', valore: ATTIVO, livello: 1 },
    'spiegaAnticipata.enabled': { nome: 'spiegazione preparata alla selezione', valore: ATTIVA, livello: 1 },
    'precarico.visibili': { nome: 'link preparati prima del clic', valore: ATTIVI, livello: 1 },
    'lettoreVideo.attivo': { nome: 'lettore video di Filo', valore: ATTIVO, livello: 1 },
    'lettoreVideo.riprendi': { nome: 'video che ripartono da dove eri', valore: ATTIVI, livello: 1 },
    'lettoreVideo.figurine': { nome: 'figurine sulla barra dei video', valore: sino('attive', 'spente'), livello: 1 },
    'lettoreVideo.proposte.ripeti': { nome: 'proposta di ripetere un pezzo di video', valore: ATTIVA, livello: 1 },
    'lettoreVideo.proposte.salvaPezzo': { nome: 'proposta di salvare un pezzo di video', valore: ATTIVA, livello: 1 },
    'lettoreVideo.proposte.tieniCopia': { nome: 'proposta di tenere una copia di un video', valore: ATTIVA, livello: 1 },
    'schedePagine.giudizio': { nome: 'riconoscimento delle schede pubblicitarie', valore: ATTIVO, livello: 1 },
    'precarico.paginaPronta': {
      nome: 'pagina già aperta sotto il mouse',
      valore: (v) => ({ spina: 'con la spina attaccata', sempre: 'niente attesa, anche a batteria', mai: 'mai' })[global.SN_PRECARICO.modoPagina({ precarico: { paginaPronta: v } })],
      livello: 1,
    },
    'feedbackRilettura.enabled': { nome: 'rilettura del feedback prima dell\'invio', valore: ATTIVA, livello: 1 },
    'menuNelloStrato.righeSelezione': {
      nome: 'distanza del tasto destro da un testo selezionato',
      valore: (v) => (Number(v) === 1 ? '1 riga' : `${numero(v)} righe`),
      livello: 1,
    },
    batteriaSuggerimenti: { nome: 'suggerimenti dell\'app Batteria', valore: ATTIVI, livello: 1 },
    'appFile.attiva': { nome: 'app File', valore: ATTIVA, livello: 1 },
    'appFile.cercaScrivendo': { nome: 'ricerca dei file mentre scrivi, nell\'app File', valore: ATTIVA, livello: 1 },
    'appFile.miniature': { nome: 'miniature da sole nelle cartelle di foto e video', valore: sino('attive', 'spente'), livello: 1 },
    'appFile.nomi': { nome: 'proposta «Dagli un nome che si capisce»', valore: ATTIVA, livello: 1 },
    'appFile.clicAllarga': { nome: 'app File a tutta scheda al clic su un file', valore: ATTIVA, livello: 1 },
    'aiutoCommenti.enabled': { nome: 'lettura dei commenti della pagina nell\'Aiuto', valore: ATTIVA, livello: 1 },
    'commentiTutti.modo': {
      nome: 'raccolta di tutti i commenti di una pagina',
      valore: (v) => {
        const { VOTATI, SPENTO } = global.SN_CONST.COMMENTI_TUTTI;
        const modo = global.SN_CONST.modoCommentiTutti(v);
        return modo === SPENTO ? 'mai' : modo === VOTATI ? 'solo i più votati' : 'un riassunto di tutti';
      },
      livello: 1,
    },
    'traduzionePagina.nascoste': {
      nome: 'traduzione delle sezioni chiuse di una pagina',
      // I due valori li dice constants.js: qui si chiede solo quale dei due è (#1290.2).
      valore: (v) => (global.SN_CONST.modoNascoste(v) === global.SN_CONST.NASCOSTE_TRADUZIONE.RIMANDA
        ? 'solo quando le apri' : 'subito, insieme al resto'),
      livello: 1,
    },
    letturaPagineAccessi: {
      nome: 'pagine che Filo apre per leggerle',
      valore: (v) => (global.SN_CONST.accessiLettura(v) === global.SN_CONST.ACCESSI_LETTURA.CON
        ? 'coi tuoi accessi' : 'senza i tuoi accessi'),
      livello: 2,
    },
    // #2395 — i tre valori li dice constants.js.
    bluetoothSondaggio: {
      nome: 'controllo dei dispositivi Bluetooth vicini',
      valore: (v) => ({ lento: 'di rado', spento: 'spento' }[global.SN_CONST.sondaggioBluetooth(v)] || 'spesso'),
      livello: 1,
    },
    // #2398 — gli stessi tre valori con la home chiusa, e la scelta quando un dispositivo si accende.
    bluetoothSondaggioFuori: {
      nome: 'controllo dei dispositivi Bluetooth con la home chiusa',
      valore: (v) => ({ lento: 'ogni 10 minuti', spento: 'spento' }[global.SN_CONST.sondaggioBluetooth(v)] || 'ogni 2 minuti'),
      livello: 1,
    },
    bluetoothAccesi: {
      nome: 'dispositivo Bluetooth acceso',
      valore: (v) => global.SN_CONST.ACCESI_DETTI[global.SN_CONST.sceltaAccesi(v)],
      livello: 1,
    },
    // #2557 — «tutti» fa conservare anche ciò che si copia fuori da Filo.
    appuntiDa: { nome: 'cosa entra nella cronologia degli appunti', valore: (v) => global.SN_CONST.APPUNTI_DETTI[global.SN_CONST.sceltaAppunti({ appuntiDa: v })], livello: 2 },
    'descriviImmagini.enabled': { nome: 'descrizione di screenshot e immagini copiate', valore: ATTIVA, livello: 1 },
    'creaImmagini.enabled': { nome: 'creazione di immagini in chat', valore: ATTIVA, livello: 1 },
    'creaImmagini.quattroProposte': { nome: 'quattro proposte per uno sfondo creato', valore: sino('attive', 'spente'), livello: 1 },
    'caroselloSfondo.immagini': { nome: 'immagini del carosello dello sfondo', valore: (v) => { const k = Array.isArray(v) ? v.length : 0; return k ? `${k} ${k === 1 ? 'immagine' : 'immagini'}` : 'nessuna'; }, livello: 1 },
    'caroselloSfondo.ogni': { nome: 'ogni quanto cambia lo sfondo del carosello', valore: (v) => `ogni ${global.SN_SFONDO_HOME ? global.SN_SFONDO_HOME.nomeOgni(v) : v}`, livello: 1 },
    'rifiutoModello.enabled': { nome: 'riga sotto i rifiuti', valore: ATTIVA, livello: 1 },
    'foto.proponiDati': { nome: 'proposta «Copri i dati personali» sulle foto', valore: ATTIVA, livello: 1 },
    'foto.proponiLimite': { nome: 'proposta «Riduci al limite del sito» sulle foto', valore: ATTIVA, livello: 1 },
    'foto.proponiRaddrizza': { nome: 'proposta «Raddrizza» sulle foto', valore: ATTIVA, livello: 1 },
    'foto.proponiBordi': { nome: 'proposta «Taglia i bordi» sulle foto', valore: ATTIVA, livello: 1 },
    'foto.proponiSchiarisci': { nome: 'proposta «Schiarisci» sulle foto', valore: ATTIVA, livello: 1 },
    'contatori.attivi': { nome: 'contatori anonimi d\'uso', valore: ATTIVI, livello: 2 },
    'notifications.durationSec': { nome: 'durata delle notifiche', valore: (v) => (Number(v) ? `${numero(v)} s` : 'finché non la chiudi'), livello: 1 },
    'notifications.soundEnabled': { nome: 'suono delle notifiche', valore: ATTIVO, livello: 1 },
    'notifications.sound': { nome: 'suono scelto per le notifiche', valori: NOMI_TONI, livello: 1 },
    'notifications.breviSec': { nome: 'durata delle conferme brevi', valore: inProporzione, livello: 1 },
    'notifications.pulsanteSec': { nome: 'durata degli avvisi con un pulsante', valore: inProporzione, livello: 1 },
    'notifications.soundVolume': { nome: 'volume del suono delle notifiche', valore: (v) => `${numero(v)}%`, livello: 1 },
    'avvisiCentro.batteria': { nome: 'avvisi della batteria al centro dello schermo', valore: ATTIVI, livello: 1 },
    'avvisiCentro.dispositivi': { nome: 'avvisi dei dispositivi al centro dello schermo', valore: ATTIVI, livello: 1 },
    'avvisiCentro.rete': { nome: 'avvisi della rete al centro dello schermo', valore: ATTIVI, livello: 1 },
    'avvisiCentro.download': { nome: 'avvisi dei download finiti al centro dello schermo', valore: ATTIVI, livello: 1 },
    'avvisiCentro.avvisoWindows': { nome: 'avviso di Windows al 10% di batteria', valore: ATTIVO, livello: 1 },
    'avvisiCentro.suono': { nome: 'suono della batteria quasi scarica', valore: ATTIVO, livello: 1 },
    'avvisiCentro.suonoVolume': { nome: 'volume del suono della batteria quasi scarica', valore: (v) => `${numero(v)}%`, livello: 1 },
    'avvisiCentro.soglie': { nome: 'cariche a cui avvisa la batteria', valore: (v) => (Array.isArray(v) && v.length ? v.map((n) => `${n}%`).join(', ') : 'nessuna'), livello: 1 },
    'avvisiCentro.ogniUno': { nome: 'carica da cui la batteria avvisa a ogni punto', valore: (v) => (Number(v) ? `dal ${numero(v)}% in giù` : 'mai'), livello: 1 },
    'avvisiCentro.opacita': { nome: 'opacità degli avvisi al centro dello schermo', valore: (v) => `${numero(v)}%`, livello: 1 },
    'avvisiCentro.comparsaMs': { nome: 'tempo in cui un avviso al centro compare', valore: millisecondi, livello: 1 },
    'avvisiCentro.restaMs': { nome: 'durata degli avvisi al centro senza testo', valore: millisecondi, livello: 1 },
    'avvisiCentro.restaTestoMs': { nome: 'durata degli avvisi al centro con un testo', valore: millisecondi, livello: 1 },
    'avvisiCentro.svanisceMs': { nome: 'tempo in cui un avviso al centro svanisce', valore: millisecondi, livello: 1 },
    'avvisiCentro.altezza': { nome: 'altezza degli avvisi al centro dello schermo', valore: (v) => `${numero(v)}% dall'alto`, livello: 1 },
    'avvisiCentro.grandezza': { nome: 'grandezza degli avvisi al centro dello schermo', valore: (v) => `${numero(v)}%`, livello: 1 },
    'avvisiCentroZittiti.*': { nome: 'avvisi di un dispositivo Bluetooth', valore: (v) => (v ? 'spenti' : 'accesi'), livello: 1 },
    'featureFlags.spellcheck': { nome: 'errori del correttore', valore: ATTIVI, livello: 1 },
    'featureFlags.spellcheckContext': { nome: 'suggerimenti del correttore', valore: ATTIVI, livello: 1 },
    'correttore.modelloErrori': { nome: 'controllo degli errori col modello', valore: ATTIVO, livello: 1 },
    'correttore.ripetizioni': { nome: 'parole ripetute segnate dal correttore', valore: sino('segnate', 'non segnate'), livello: 1 },
    'correttore.pausaRapidoMs': { nome: 'pausa prima del controllo degli errori', valore: millisecondi, livello: 1 },
    'correttore.ogniRapidoMs': { nome: 'controllo degli errori mentre si scrive senza pause', valore: millisecondi, livello: 1 },
    'correttore.pausaRagionatoMs': { nome: 'pausa prima del controllo dei suggerimenti', valore: millisecondi, livello: 1 },
    'correttore.automatica': { nome: 'correzione automatica a fine parola', valore: ATTIVA, livello: 1 },
    'correttore.accettiPerImparare': { nome: 'volte che una correzione scelta serve per diventare automatica', valore: numero, livello: 1 },
    'correttore.annulliPerImparare': { nome: 'volte che una correzione annullata serve per non tornare più', valore: numero, livello: 1 },
    'correttore.riscrittePerImparare': { nome: 'volte che una parola scritta uguale serve per non essere più segnata', valore: numero, livello: 1 },
    'correttore.segnaposti': { nome: 'segnaposto del correttore', valore: ATTIVI, livello: 1 },
    'correttore.segnapostiWeb': { nome: 'ricerca sul web per i segnaposto', valore: ATTIVA, livello: 1 },
    'featureFlags.help': { nome: 'Aiuto nelle pagine', valore: ATTIVO, livello: 1 },
    'strumentiSviluppo.enabled': { nome: 'strumenti per sviluppatori sui siti', valore: ATTIVI, livello: 2 },
    'editorCodice.predefinito': { nome: 'Filo come programma per i file di codice', valore: ATTIVO, livello: 2 },
    'editorCodice.md': { nome: 'doppio clic sui Markdown con Filo', valore: ATTIVO, livello: 2 },
    'editorCodice.json': { nome: 'doppio clic sui JSON con Filo', valore: ATTIVO, livello: 2 },
    'editorCodice.csv': { nome: 'doppio clic sui CSV con Filo', valore: ATTIVO, livello: 2 },
    'editorCodice.log': { nome: 'doppio clic sui log con Filo', valore: ATTIVO, livello: 2 },
    'editorCodice.txt': { nome: 'doppio clic sui file di testo con Filo', valore: ATTIVO, livello: 2 },
    'lettore.spiega': { nome: 'spiegazione dei file aperti in Filo', valori: { clic: 'solo quando la chiedi', livello: 'da sola, se il livello di privacy lo permette', mai: 'mai' }, livello: 1 },
    'lettore.password': { nome: 'password coperte nei file', valore: sino('sì', 'no'), livello: 1 },
    'lettore.aggiusta': { nome: 'proposta di aggiustare un file rotto', valore: ATTIVA, livello: 1 },
    'lettore.spazio': { nome: 'proposta di togliere lo spazio incollato', valore: ATTIVA, livello: 1 },
    'lettore.segui': { nome: 'log seguito mentre cresce', valore: ATTIVO, livello: 1 },
    'lettore.markdown': { nome: 'Markdown aperto come pagina', valore: ATTIVO, livello: 1 },
    'lettore.tabella': { nome: 'CSV aperto come tabella', valore: ATTIVO, livello: 1 },
    'lettore.voci': { nome: 'JSON aperto a voci', valore: ATTIVO, livello: 1 },
    'lettore.log': { nome: 'log aperto come registro', valore: ATTIVO, livello: 1 },
    blocklist: { nome: 'siti dove Filo è spento', elenco: true, livello: 1 },
    'menuDelSito.siti': { nome: 'siti dove il tasto destro apre il menu del sito', elenco: true, livello: 1 },
    'scriviOvunque.siti': { nome: 'siti dove la barra non si apre scrivendo', elenco: true, livello: 1 },
    bluetoothPreferiti: { nome: 'dispositivi Bluetooth preferiti', elenco: true, livello: 1 },
    'bluetoothNomi.*': { nome: 'nome di un dispositivo Bluetooth nella home', valore: (v) => v || 'quello scelto da Filo', livello: 1 },
    'wifiNomi.*': { nome: 'nome di una rete Wi-Fi nella home', valore: (v) => v || 'quello scelto da Filo', livello: 1 },
    'wifiEscluse.*': { nome: 'rete a cui Filo non passa da solo', valore: (v) => (v ? 'esclusa' : 'ammessa'), livello: 1 },
    'reteMigliore.attivo': { nome: 'passaggio automatico alla rete Wi-Fi migliore', valore: ATTIVO, livello: 1 },
    'reteMigliore.attesaS': { nome: 'attesa prima di cambiare una rete che va male', valore: (v) => `${numero(v)} s`, livello: 1 },
    'reteMigliore.attesaChiamataS': { nome: 'attesa prima di cambiare rete in chiamata', valore: (v) => `${numero(v)} s`, livello: 1 },
    'reteMigliore.storico': { nome: 'storico di come vanno le reti Wi-Fi', valore: ATTIVO, livello: 1 },
    'bluetoothAccesiPer.*': { nome: 'scelta di un dispositivo Bluetooth acceso', valore: (v) => global.SN_CONST.ACCESI_DETTI[v] || 'come gli altri', livello: 1 },
    'documenti.cartelle': { nome: 'cartelle dove Filo cerca i documenti', elenco: true, livello: 2 },
    'documenti.apriQui': { nome: 'documenti Word e LibreOffice aperti in Filo', valore: ATTIVO, livello: 1 },
    'documenti.apriScaricati': { nome: 'documenti scaricati che si aprono da soli', valore: ATTIVO, livello: 1 },
    'documenti.ricordaDati': { nome: 'dati dei moduli ricordati', valore: ATTIVO, livello: 1 },
    'documenti.proposteNo': { nome: 'proposte rifiutate nei documenti', elenco: true, livello: 1 },
    provider: { nome: 'fornitore dei modelli', valori: { openrouter: 'OpenRouter' }, livello: 2 },
    useDefaultModels: { nome: 'modelli predefiniti', valore: sino('in uso', 'spenti'), livello: 2 },
    openWeightsOnly: { nome: 'solo modelli a pesi aperti', valore: sino('sì', 'no'), livello: 2 },
    ownKeyAllProviders: { nome: 'fornitori esclusi con la tua chiave', valore: sino('usati', 'esclusi'), livello: 2 },
    ordineHost: { nome: 'host dei modelli', valori: { '': 'scelti da Filo', throughput: 'più veloci', latency: 'risposta più pronta', price: 'più economici' }, livello: 2 },
    'apiKeys.*': { nome: (k) => `chiave ${NOMI_CHIAVI[k] || 'di un servizio'}`, insieme: 'chiave di un servizio', segreto: true },
    'models.*': { nome: (k) => `modello per «${etichettaFunzione(k)}»`, insieme: 'modello di una funzione', valore: (v) => v || 'nessuno', livello: 2 },
    'scorciatoie.*': { nome: (k) => `scorciatoia di «${nomeAzioneFilo(k)}»`, insieme: 'scorciatoia di un\'azione di Filo', valore: scorciatoiaLeggibile, livello: 1 },
    'combinazioni.*': { nome: (k) => `combinazione di tasti di «${nomeAzioneIcona(k)}»`, insieme: 'combinazione di tasti di un\'icona del tasto destro', valore: combinazioneLeggibile, livello: 1 },
    'modelliScelti.*': { nome: (k) => `modello scelto da te per «${etichettaFunzione(k)}»`, insieme: 'modello scelto da te per una funzione', valore: (v) => v || 'quello predefinito', livello: 2 },
    'modelRegistry.*': { nome: (k) => `modello «${k}»`, insieme: 'modello del registro', valore: (v) => (v && v.model ? v.model : 'non c\'è'), livello: 2 },
    monthlyLimitEur: {
      nome: 'limite di spesa mensile',
      valore: (v) => `${Number(v).toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2, maximumFractionDigits: 2 })} €`,
      livello: 2,
    },
    'acquistiPagina.tettoPerAcquisto': {
      nome: 'tetto per acquisto nei siti',
      valore: (v) => (Number(v) > 0 ? `${Number(v).toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2, maximumFractionDigits: 2 })} €` : 'nessuno'),
      livello: 2,
    },
    'acquistiPagina.venditori': { nome: 'siti dove hai già comprato con Filo', elenco: true, livello: 2 },
    'costoModelli.soglia': {
      nome: 'avviso sui modelli costosi',
      valore: (v) => (Number(v) > 0 ? `oltre ${Number(v).toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 1 })} volte il predefinito` : 'mai'),
      livello: 1,
    },
    'security.protectIpLeak': { nome: 'protezione dell\'IP locale (WebRTC)', valore: ATTIVA, livello: 2 },
    'security.blockPopups': { nome: 'blocco dei popup non richiesti', valore: ATTIVO, livello: 2 },
    'security.popupConsentiti': { nome: 'siti che possono aprire finestre', elenco: true, livello: 2 },
    'security.riquadriNascosti': { nome: 'riquadri nascosti', elenco: true, leggibile: riquadroLeggibile, livello: 1 },
    'security.cronologiaAppunti': { nome: 'cronologia degli appunti', valore: sino('tenuta', 'spenta'), livello: 2 },
    'security.safeBrowse.enabled': { nome: 'avviso sui siti pericolosi', valore: ATTIVO, livello: 2 },
    'security.safeBrowse.safeBrowsingKey': { nome: 'chiave del controllo dei siti pericolosi', segreto: true },
    'security.safeBrowse.networkSignals': { nome: 'controlli di rete sui siti', valore: sino('attivi', 'spenti'), livello: 2 },
    'security.safeBrowse.llmJudge': { nome: 'giudizio AI sui siti sospetti', valore: ATTIVO, livello: 2 },
    'security.safeBrowse.sandbox': { nome: 'link sospetti in una finestra isolata', valore: sino('sì', 'no'), livello: 2 },
    'security.safeBrowse.trustedSites': { nome: 'siti di cui ti fidi', elenco: true, livello: 2 },
    'security.cookies.mode': { nome: 'gestione dei cookie', valori: { manual: 'manuale', default: 'automatica', privacy: 'privacy massima' }, livello: 2 },
    'security.cookies.trustedSites': { nome: 'siti fidati dove Filo tiene l’accesso', elenco: true, livello: 2 },
    'security.cookies.bannerSites': { nome: 'siti dove vedi i banner dei cookie', elenco: true, livello: 2 },
    'security.cookies.loggedSites': { nome: 'siti dove hai fatto l’accesso', elenco: true, livello: 2 },
    'security.cookies.embedSites': { nome: 'contenuti incorporati con i cookie riattivati', elenco: true, livello: 2 },
    'security.cookies.dimenticaDopoMin': { nome: 'quando Filo dimentica un sito lasciato', valore: (v) => global.SN_CONST.nomeMargineDimentica(v), livello: 1 },
    'security.riquadriRotti.modello': { nome: 'riconoscimento con un modello dei contenuti incorporati rotti', valore: ATTIVO, livello: 1 },
    'security.fingerprint.mode': { nome: 'protezione dal fingerprinting', valori: { off: 'spenta', default: 'automatica', privacy: 'privacy massima' }, livello: 2 },
    'security.adblock.enabled': { nome: 'blocco di pubblicità e tracker', valore: ATTIVO, livello: 2 },
    'security.adblock.eccezioni': { nome: 'siti dove la pubblicità passa', elenco: true, livello: 2 },
    'security.adSkip.enabled': { nome: 'salta le pubblicità dei video', valore: ATTIVO, livello: 1 },
    'security.youtubeAds.enabled': { nome: 'blocca le pubblicità di YouTube', valore: ATTIVO, livello: 1 },
    'security.siteBlock.enabled': { nome: 'blocco dei siti in blacklist', valore: ATTIVO, livello: 2 },
    'security.siteBlock.useAdblockLists': { nome: 'liste pubbliche come blacklist', valore: sino('in uso', 'spente'), livello: 2 },
    'security.siteBlock.blacklist': { nome: 'domini in blacklist', elenco: true, livello: 2 },
    'security.siteBlock.categorie': { nome: 'categorie di siti bloccate', elenco: true, leggibile: (x) => `«${x}»`, livello: 2 },
    'security.siteBlock.categorieSpente': { nome: 'categorie di siti bloccate e spente', elenco: true, leggibile: (x) => `«${x}»`, livello: 2 },
    'security.siteBlock.categoriePagine': { nome: 'riconoscimento delle pagine delle categorie bloccate', valore: ATTIVO, livello: 2 },
    'security.downloads.confirmExecutables': { nome: 'domanda prima di scaricare un programma', valore: ATTIVA, livello: 2 },
    'security.downloads.trustedSites': { nome: 'siti fidati per i programmi', elenco: true, livello: 2 },
    'security.pagineDelicate.siti': { nome: 'siti dove Filo chiede sempre', elenco: true, livello: 2 },
    'security.pagineDelicate.nonDelicati': { nome: 'siti non delicati per te, anche col campo password', elenco: true, livello: 2 },
    'security.privacy.livello': { nome: 'livello di privacy', valore: nomeLivelloPrivacy, livello: 2 },
    'security.privacy.incognito': { nome: 'livello di privacy in incognito', valore: nomeLivelloPrivacy, livello: 2 },
    'security.privacy.chiedi': { nome: 'categorie su cui Filo chiede', elenco: true, leggibile: nomeCategoria, livello: 2 },
    'security.privacy.sitiAnticipo': { nome: 'siti dove Filo manda in anticipo', elenco: true, livello: 2 },
    'security.autoFeedback': { nome: 'segnalazione automatica dei problemi', valore: ATTIVA, livello: 2 },
    'proxy.datacenter': { nome: 'indirizzo del proxy economico', segreto: true },
    'proxy.residential': { nome: 'indirizzo del proxy residenziale', segreto: true },
    'proxy.bypass': { nome: 'siti esclusi dal proxy', valore: (v) => v || 'nessuno', livello: 2 },
    'proxy.defaultCountry': { nome: 'paese predefinito del proxy', valore: (v) => nomePaese(v), livello: 1 },
  };

  // ── Esclusioni: le scritture che NON diventano un evento, ognuna col suo perché ──
  // Unico posto dove si decide cosa non entra nel filo; la sentinella vuole un motivo per ognuna.
  const ESCLUSIONI = {
    'proxy.lastCountry': 'è l\'ultimo paese scelto per aprire una scheda: lo annota Filo, il gesto vero è la scheda',
    'security.cookies.bozza': 'è il testo a metà nella casella dei siti fidati: diventa un cambio quando entra nell\'elenco',
    'security.siteBlock.righeScartate': 'le righe scartate dalla blacklist sono un avviso sulla casella, non una scelta',
    'security.siteBlock.categorieElenchi': 'è il riconoscimento che Filo fa da sé di una categoria scritta: il cambio vero è la categoria',
    'security.downloads.righeScartate': 'le righe scartate dai siti fidati sono un avviso sulla casella, non una scelta',
    'security.pagineDelicate.righeScartate': 'le righe scartate dai siti delicati sono un avviso sulla casella, non una scelta',
    'security.privacy.righeScartate': 'le righe scartate dai siti in anticipo sono un avviso sulla casella, non una scelta',
    'pricing.*': 'i prezzi dei modelli servono ai conti e nessuna pagina li scrive',
    usdToEur: 'il cambio dollaro-euro serve ai conti e nessuna pagina lo scrive',
    azzeramento: 'cancellare tutti i dati non lascia traccia: è proprio quello che si è chiesto',
    migrazione: 'un valore di serie che cambia con un aggiornamento non l\'ha scelto nessuno: un file di dati vecchio lo riceve come chi installa adesso',
    'timer:suona': 'un timer o una sveglia che arriva all\'ora e suona è il tempo che passa, non un cambio di qualcuno',
    'timer:ferma': 'fermare la suoneria chiude il giro del timer: rimetterlo non avrebbe più niente da far suonare',
    'timer:pausa': 'pausa e ripresa di un timer sono il suo pulsante play: si riprende da lì',
    'zoom:propria': 'una pagina che scala da sé il suo contenuto (l\'editor) tiene lei il suo zoom',
    'autonomia.*': 'quanto Filo fa da solo si alza solo con la parola «conferma» (#1312): un «annulla» lo rialzerebbe con un clic',
  };

  function jollyDi(chiave, tabella) {
    for (const k of Object.keys(tabella)) {
      if (!k.endsWith('.*')) continue;
      const base = k.slice(0, -2);
      if (chiave.startsWith(`${base}.`)) return { base, sotto: chiave.slice(base.length + 1), def: tabella[k] };
    }
    return null;
  }
  function genitoreJolly(percorso) {
    return Object.prototype.hasOwnProperty.call(VOCI, `${percorso}.*`)
      || Object.prototype.hasOwnProperty.call(ESCLUSIONI, `${percorso}.*`);
  }

  function voce(chiave) {
    const k = String(chiave || '');
    if (Object.prototype.hasOwnProperty.call(VOCI, k)) {
      const v = VOCI[k];
      return { ...v, nome: v.insieme || v.nome };
    }
    const j = jollyDi(k, VOCI);
    if (j) return { ...j.def, nome: typeof j.def.nome === 'function' ? j.def.nome(j.sotto) : j.def.nome };
    if (k.startsWith('gestione:')) return { nome: 'un\'impostazione di Gestione', livello: 2 };
    return null;
  }
  function esclusa(chiave) {
    const k = String(chiave || '');
    if (Object.prototype.hasOwnProperty.call(ESCLUSIONI, k)) return ESCLUSIONI[k];
    const j = jollyDi(k, ESCLUSIONI);
    return j ? j.def : null;
  }
  // I segmenti di un percorso: le chiavi dei token e dei modelli hanno punti dentro.
  function segmenti(chiave) {
    const k = String(chiave || '');
    for (const t of [VOCI, ESCLUSIONI]) {
      const j = jollyDi(k, t);
      if (j) return [...j.base.split('.'), j.sotto];
    }
    return k.split('.');
  }

  // ── Confronto ───────────────────────────────────────────────────────────────
  function semplice(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }
  function stabile(v) {
    if (Array.isArray(v)) return `[${v.map(stabile).join(',')}]`;
    if (semplice(v)) return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stabile(v[k])}`).join(',')}}`;
    return v === undefined ? 'undefined' : JSON.stringify(v);
  }
  function uguale(a, b) { return stabile(a) === stabile(b); }

  function foglie(a, b, base, out) {
    const jolly = base && genitoreJolly(base);
    const chiavi = new Set([...(semplice(a) ? Object.keys(a) : []), ...(semplice(b) ? Object.keys(b) : [])]);
    for (const k of chiavi) {
      const percorso = base ? `${base}.${k}` : k;
      const va = semplice(a) ? a[k] : undefined;
      const vb = semplice(b) ? b[k] : undefined;
      const scendi = !jolly && (semplice(va) || semplice(vb))
        && (semplice(va) || va === undefined) && (semplice(vb) || vb === undefined);
      if (scendi) foglie(va, vb, percorso, out);
      else if (!uguale(va, vb)) out.push({ chiave: percorso, prima: va, dopo: vb });
    }
    return out;
  }

  // `normalizza`: lo stesso di getSettings (default fusi), così una chiave assente non sembra tolta.
  function cambiImpostazioni(primaGrezze, dopoGrezze, normalizza) {
    const n = typeof normalizza === 'function' ? normalizza : (x) => x || {};
    const dopo = n(dopoGrezze);
    // Coi modelli predefiniti accesi quelli scelti funzione per funzione non valgono: si dicono in una riga (#1619).
    const coperti = !dopo || dopo.useDefaultModels !== false;
    const out = [];
    for (const c of foglie(n(primaGrezze), dopo, '', [])) {
      if (esclusa(c.chiave)) continue;
      const v = voce(c.chiave);
      if (v && v.segreto) {
        out.push({ chiave: c.chiave, segreto: true, vuotoPrima: !c.prima, vuotoDopo: !c.dopo });
      } else {
        out.push(coperti && c.chiave.startsWith('models.') ? { ...c, coperto: true } : c);
      }
    }
    return out;
  }

  function scaduto(t, adesso) {
    return !t.paused && new Date(t.endsAt).getTime() <= adesso;
  }
  function ricorrente(t) { return Array.isArray(t && t.repeat) && t.repeat.length > 0; }
  const CAMPI_TIMER = ['label', 'endsAt', 'repeat', 'atTime', 'kind'];

  // I timer e le sveglie per id. Il tempo che passa (suonare, ripartire, la pausa) non è un cambio.
  function cambiTimer(prima, dopo, adesso = Date.now()) {
    const mappa = (l) => new Map((Array.isArray(l) ? l : []).filter((t) => t && t.id).map((t) => [t.id, t]));
    const a = mappa(prima);
    const b = mappa(dopo);
    const out = [];
    for (const [id, t] of b) {
      if (!a.has(id)) out.push({ chiave: `timer:${id}`, prima: null, dopo: t });
    }
    for (const [id, t] of a) {
      if (b.has(id)) continue;
      if (t.ringing || (scaduto(t, adesso) && !ricorrente(t))) continue; // ESCLUSIONI['timer:ferma']
      out.push({ chiave: `timer:${id}`, prima: t, dopo: null });
    }
    for (const [id, t] of a) {
      const u = b.get(id);
      if (!u) continue;
      if (!!t.paused !== !!u.paused) continue; // ESCLUSIONI['timer:pausa']
      if (!t.ringing && u.ringing) continue; // ESCLUSIONI['timer:suona']
      if (t.ringing && !u.ringing) continue; // ESCLUSIONI['timer:ferma']
      if (scaduto(t, adesso) && ricorrente(t)) continue; // ESCLUSIONI['timer:suona']
      const cambiato = CAMPI_TIMER.some((k) => !uguale(t[k], u[k]));
      if (cambiato) out.push({ chiave: `timer:${id}`, prima: t, dopo: u });
    }
    return out;
  }

  function cambiRegoleProxy(prima, dopo) {
    const a = semplice(prima) ? prima : {};
    const b = semplice(dopo) ? dopo : {};
    const out = [];
    for (const dom of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const ra = a[dom] || null;
      const rb = b[dom] || null;
      const nucleo = (r) => (r ? { country: r.country || '', tier: r.tier || null } : null);
      if (!uguale(nucleo(ra), nucleo(rb))) out.push({ chiave: `proxy:${dom}`, prima: ra, dopo: rb });
    }
    return out;
  }

  // La disposizione delle icone della barra e della fila del tasto destro (#867.1, #1434): un cambio per icona spostata,
  // con dov'era e dove è finita.
  function cambiIcone(prima, dopo, { mossa = null } = {}) {
    const D = global.SN_DISPOSIZIONE_ICONE;
    if (!D) return [];
    const a = D.migra(prima).layout;
    const b = D.migra(dopo).layout;
    return D.spostate(a, b, { mossa }).map((id) => ({ chiave: `icona:${id}`, prima: D.posizione(a, id), dopo: D.posizione(b, id) }));
  }
  const iconaDi = (c) => String((c && c.chiave) || '').slice(6);

  // Le icone rimesse com'erano sulla disposizione di adesso, una alla volta e dall'ultima: quelle spostate dopo
  // restano dove sono.
  function annulloIcone(evento, attuale) {
    const D = global.SN_DISPOSIZIONE_ICONE;
    let l = D.migra(attuale).layout;
    for (const c of ((evento && evento.cambi) || []).slice().reverse()) {
      const posa = D.posaPer(l, iconaDi(c), c.prima);
      l = (posa && D.applicaPosa(l, posa)) || l;
    }
    return l;
  }

  // Le icone del desktop del computer (#1621): `prima` e `dopo` sono { auto, voci: [[id, x, y]], finder? (Mac) }, `come` l'ordine chiesto.
  const ORDINI_DESKTOP = new Map([['nome', 'in ordine alfabetico'], ['tipo', 'per tipo'], ['data', 'per data'], ['dimensione', 'per dimensione']]);
  function fraseOrdineDesktop(come) {
    const c = come || {};
    const verso = c.verso === 'colonne' ? 'a colonne' : 'a righe';
    return `${ORDINI_DESKTOP.get(c.ordine) || 'in ordine'}${c.alContrario ? ' al contrario' : ''}, ${verso}${c.cartellePrima ? ', cartelle prima' : ''}`;
  }
  function spostateSulDesktop(c) {
    const voci = (d) => (d && Array.isArray(d.voci) ? d.voci : []);
    const prima = new Map(voci(c.prima).map((v) => [v[0], `${v[1]},${v[2]}`]));
    return voci(c.dopo).filter((v) => prima.has(v[0]) && prima.get(v[0]) !== `${v[1]},${v[2]}`).length;
  }

  // ── Le frasi ────────────────────────────────────────────────────────────────
  const PAESI = {
    us: 'Stati Uniti', gb: 'Regno Unito', fr: 'Francia', de: 'Germania', es: 'Spagna', nl: 'Paesi Bassi', jp: 'Giappone', it: 'Italia',
  };
  function nomePaese(code) {
    const c = String(code || '').toLowerCase();
    return PAESI[c] || (c ? c.toUpperCase() : 'nessuno');
  }
  function breve(testo, max = 60) {
    const t = String(testo == null ? '' : testo).replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
  }
  function valoreDi(v, x) {
    if (x === undefined || x === null) {
      if (v && v.valore) { try { return String(v.valore(x)); } catch (_) {} }
      return 'nessuno';
    }
    if (v && v.valori && Object.prototype.hasOwnProperty.call(v.valori, x)) return v.valori[x];
    if (v && v.valore) { try { return String(v.valore(x)); } catch (_) {} }
    if (typeof x === 'boolean') return x ? 'sì' : 'no';
    return breve(typeof x === 'object' ? JSON.stringify(x) : String(x), 40);
  }
  // Un valore che Filo non ha scritto (un nome, un testo, un id di modello) è un pezzo suo: chi mostra la frase lo
  // chiude nel riquadro, la frase piatta lo dice com'era (#2648.1). I pezzi e la loro regola stanno in SN_ESITO.
  function esito() {
    if (!global.SN_ESITO && typeof require === 'function') { try { require('./esitoAzione.js'); } catch (_) {} }
    return global.SN_ESITO;
  }
  const suo = (t) => esito().suo(t);
  const fra = (t) => esito().fra(t);
  const unisci = (pezzi, sep) => esito().unisci(pezzi, sep);
  function elencoDi(lista, n = 3) {
    const l = lista.map((x) => suo(breve(x, 40)));
    return [...unisci(l.slice(0, n), ', '), l.length > n ? ` e altri ${l.length - n}` : ''];
  }
  // Il valore tale e quale com'è stato scritto è del modello o dell'utente; uno tradotto in parole è di Filo.
  function pezzoValore(v, x) {
    const t = valoreDi(v, x);
    const grezzo = typeof x === 'string' && !(v && v.valori && Object.prototype.hasOwnProperty.call(v.valori, x)) ? x : '';
    const tale = !!grezzo.trim() && (t === grezzo || t === breve(grezzo, 40)) && !/^-?\d+(?:[.,]\d+)?$/.test(t);
    return tale ? suo(t) : t;
  }
  const piatto = (parti) => esito().piatto(parti.filter((p) => p !== ''));
  function oraDi(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  function durataDi(t) {
    const M = global.SN_FILO_MEMORY;
    const sec = M && M.durataTimer ? Math.round(M.durataTimer(t) / 1000) : 0;
    if (sec <= 0) return '';
    const T = global.SN_TIME;
    return T && T.fmtDurationLabel ? T.fmtDurationLabel(sec) : `${Math.round(sec / 60)} min`;
  }
  function nomeTimer(t) {
    const label = fra(breve(t && t.label, 40));
    const nome = label ? [' ', label] : [];
    if (t && t.kind === 'alarm') {
      const M = global.SN_FILO_MEMORY;
      const rip = ricorrente(t) && M && M.formatRepeat ? ` ${M.formatRepeat(t.repeat)}` : '';
      return ['sveglia', ...nome, ` delle ${t.atTime || oraDi(t.endsAt)}${rip}`];
    }
    return ['timer', ...nome];
  }

  const fraseCambio = (c) => piatto(partiCambio(c));
  // La frase di un cambio a pezzi: stringhe di Filo e riquadri coi valori che non sono suoi.
  function partiCambio(c) {
    const k = String(c && c.chiave || '');
    if (k.startsWith('timer:')) {
      if (!c.prima && c.dopo) {
        const d = c.dopo.kind === 'alarm' ? '' : durataDi(c.dopo);
        return [`nuov${c.dopo.kind === 'alarm' ? 'a' : 'o'} `, ...nomeTimer(c.dopo), d ? `, ${d}` : ''];
      }
      if (c.prima && !c.dopo) return [`tolt${c.prima.kind === 'alarm' ? 'a' : 'o'} ${c.prima.kind === 'alarm' ? 'la' : 'il'} `, ...nomeTimer(c.prima)];
      if (c.prima && c.dopo) {
        const oraPrima = c.prima.kind === 'alarm' ? (c.prima.atTime || oraDi(c.prima.endsAt)) : oraDi(c.prima.endsAt);
        const oraDopo = c.dopo.kind === 'alarm' ? (c.dopo.atTime || oraDi(c.dopo.endsAt)) : oraDi(c.dopo.endsAt);
        if (oraPrima === oraDopo && !uguale(c.prima.label, c.dopo.label)) return [...nomeTimer(c.prima), ' → ', fra(breve(c.dopo.label, 40)) || '«»'];
        if (c.dopo.kind === 'alarm') return [...nomeTimer(c.prima), ` → ${oraDopo}`];
        return [...nomeTimer(c.dopo), `: scade alle ${oraPrima} → ${oraDopo}`];
      }
      return ['un timer'];
    }
    if (k.startsWith('proxy:')) {
      const dom = suo(k.slice(6));
      if (!c.prima && c.dopo) return [dom, ` sempre da ${nomePaese(c.dopo.country)}`];
      if (c.prima && !c.dopo) return [dom, `: tolta la regola su ${nomePaese(c.prima.country)}`];
      return [dom, `: da ${nomePaese(c.prima && c.prima.country)} → da ${nomePaese(c.dopo && c.dopo.country)}`];
    }
    // #2249 — il nome e i valori in parole li ha scritti il main col cambio: le pagine non hanno il registro di Gestione.
    if (k.startsWith('gestione:')) {
      const p = (t) => { const b = breve(String(t == null ? '—' : t), 40); return c.libero ? suo(b) : b; };
      return [`Gestione, ${c.nome || 'un\'impostazione'}: `, p(c.testoPrima), ' → ', p(c.testoDopo)];
    }
    if (k.startsWith('zoom:')) {
      const p = (x) => (Number.isFinite(Number(x)) ? `${Math.round(Number(x))}%` : '?');
      return [`zoom ${diPagina(k.slice(5))}: ${p(c.prima)} → ${p(c.dopo)}`];
    }
    if (k.startsWith('icona:')) {
      const D = global.SN_DISPOSIZIONE_ICONE;
      const id = iconaDi(c);
      const nome = `icona «${D && D.nome ? D.nome(id) : id}»`;
      const zona = (p) => (D && D.nomeZona ? D.nomeZona(p && p.zona) : { nome: 'barra laterale', in: 'nella' });
      const posto = (p) => `${Number(p && p.posto) || '?'}° posto`;
      if (c.prima && c.dopo && c.prima.zona === c.dopo.zona) {
        return [`${nome} ${zona(c.dopo).in} ${zona(c.dopo).nome}: ${posto(c.prima)} → ${posto(c.dopo)}`];
      }
      return [`${nome}: ${zona(c.prima).nome} → ${zona(c.dopo).nome}`];
    }
    // #4486 — le operazioni sui file: i nomi li ha scritti chi ha fatto i file, non Filo.
    if (k.startsWith('file:')) {
      const d = c.dopo || {};
      const uno = d.n === 1 && d.nome;
      const cosa = uno ? suo(breve(d.nome, 60)) : `${d.n} elementi`;
      const in_ = d.dove ? [' in ', suo(breve(d.dove, 40))] : [];
      const frasi = {
        sposta: [uno ? 'spostato ' : 'spostati ', cosa, ...in_], copia: [uno ? 'copiato ' : 'copiati ', cosa, ...in_],
        crea: ['creata la cartella ', cosa, ...in_], rinomina: ['rinominato ', suo(breve(d.prima, 60)), ' → ', cosa],
        cestino: [cosa, ' nel cestino'], sostituisci: [uno ? 'sostituito ' : 'sostituiti ', cosa], ruota: [uno ? 'ruotata la foto ' : 'ruotate le foto: ', cosa],
      };
      const f = frasi[d.verbo] || ['file cambiati'];
      return d.indietro ? ['rimesso com’era: ', ...f] : f;
    }
    if (k === 'desktop') {
      if (c.come) return [`icone del desktop ${fraseOrdineDesktop(c.come)}`];
      const n = spostateSulDesktop(c);
      const auto = !!(c.prima && c.prima.auto) !== !!(c.dopo && c.dopo.auto);
      const parti = [n === 1 ? 'spostata 1' : `spostate ${n}`];
      const mac = !!((c.prima && c.prima.finder) || (c.dopo && c.dopo.finder));
      if (auto) parti.push(`${mac ? '«Ordina per» del Finder' : '«Disponi automaticamente»'} ${c.dopo && c.dopo.auto ? 'acceso' : 'spento'}`);
      return [`icone del desktop: ${parti.join(', ')}`];
    }
    // #2395 — il nome dato nella home a un dispositivo: quale (il nome vero, che è del produttore) e come si chiama adesso.
    if (k.startsWith('bluetoothNomi.')) {
      const V = global.SN_DISPOSITIVI_VICINI;
      const vero = V && typeof V.nomeVero === 'function' ? V.nomeVero(k.slice('bluetoothNomi.'.length)) : '';
      const chi = vero ? ['il dispositivo Bluetooth ', suo(breve(vero, 40))] : ['un dispositivo Bluetooth'];
      return c.dopo ? [...chi, ' si chiama ', suo(breve(c.dopo, 40)), ' nella home'] : [...chi, ' torna al nome scelto da Filo'];
    }
    // #2400 — la chiave è già il nome vero della rete (lo sceglie chi la gestisce).
    if (k.startsWith('wifiNomi.')) {
      const chi = ['la rete Wi-Fi ', suo(breve(k.slice('wifiNomi.'.length), 40))];
      return c.dopo ? [...chi, ' si chiama ', suo(breve(c.dopo, 40)), ' nella home'] : [...chi, ' torna al nome scelto da Filo'];
    }
    // #4309 — come sopra: la chiave è il nome vero della rete.
    if (k.startsWith('wifiEscluse.')) return [c.dopo ? 'Filo non passa più da solo alla rete Wi-Fi ' : 'Filo può passare di nuovo da solo alla rete Wi-Fi ', suo(breve(k.slice('wifiEscluse.'.length), 40))];
    // #3450 — la chiave dice già la parola e a cosa risponde.
    if (k.startsWith('paroleBarra.')) {
      if (!global.SN_PAROLE_BARRA && typeof require === 'function') require('./paroleBarra.js');
      const p = global.SN_PAROLE_BARRA && global.SN_PAROLE_BARRA.leggi(k.slice('paroleBarra.'.length));
      if (p) return [p.comando ? 'il comando ' : 'la parola ', suo(breve(p.nome, 40)), !c.dopo ? ' non trova più ' : (p.comando ? ' vale ' : ' trova anche '), suo(breve(p.a, 60))];
    }
    if (k.startsWith('avvisiCentroZittiti.')) return ['gli avvisi di ', suo(breve(String(c.dopo || c.prima || 'un dispositivo'), 40)), c.dopo ? ' sono spenti' : ' sono di nuovo accesi'];
    // #2398 — cosa fa Filo quando quel dispositivo si accende.
    if (k.startsWith('bluetoothAccesiPer.')) {
      const V = global.SN_DISPOSITIVI_VICINI;
      const vero = V && typeof V.nomeVero === 'function' ? V.nomeVero(k.slice('bluetoothAccesiPer.'.length)) : '';
      const chi = vero ? ['quando si accende ', suo(breve(vero, 40))] : ['quando si accende un dispositivo Bluetooth'];
      const detto = global.SN_CONST.ACCESI_DETTI[c.dopo];
      return [...chi, `: ${detto || 'come per gli altri dispositivi'}`];
    }
    const v = voce(k);
    const nome = v ? v.nome : 'un\'impostazione di Filo';
    if (c.segreto) {
      const cosa = c.vuotoPrima && !c.vuotoDopo ? 'inserita' : (!c.vuotoPrima && c.vuotoDopo ? 'tolta' : 'cambiata');
      return [`${nome}: ${cosa}`];
    }
    if (v && v.elenco) {
      const a = Array.isArray(c.prima) ? c.prima.map(String) : [];
      const b = Array.isArray(c.dopo) ? c.dopo.map(String) : [];
      const piu = b.filter((x) => !a.includes(x));
      const meno = a.filter((x) => !b.includes(x));
      const parti = [];
      // Gli elenchi sono di siti: münchen.de, non la forma «xn--» con cui si salva.
      const N = global.SN_NOMI_SITO;
      const leggi = v.leggibile || (N && N.leggibile ? (x) => N.leggibile(x) : null);
      const leggibili = (l) => elencoDi(leggi ? l.map(leggi) : l);
      if (piu.length) parti.push([`aggiunt${piu.length > 1 ? 'i' : 'o'} `, ...leggibili(piu)]);
      if (meno.length) parti.push([`tolt${meno.length > 1 ? 'i' : 'o'} `, ...leggibili(meno)]);
      return [`${nome}: `, ...(parti.length ? unisci(parti, ', ').flat() : ['riordinati'])];
    }
    if (v && v.testo) {
      const dopo = String(c.dopo || '').trim();
      return dopo ? [`${nome}: `, fra(breve(dopo, 50))] : [`${nome}: tolto`];
    }
    return [`${nome}: `, pezzoValore(v, c.prima), ' → ', pezzoValore(v, c.dopo)];
  }

  // Le frasi di un evento, una per cambio (a pezzi in `partiFrasi`): chi le mostra sceglie quante.
  function partiFrasi(evento) {
    const cambi = evento && Array.isArray(evento.cambi) ? evento.cambi : [];
    const out = cambi.filter((c) => !(c && c.coperto)).map(partiCambio);
    const coperti = cambi.filter((c) => c && c.coperto);
    if (coperti.length) {
      const tolti = coperti.every((c) => !c.dopo);
      const quanti = coperti.length === 1 ? 'una funzione' : `${coperti.length} funzioni`;
      out.push([`modelli scelti a mano per ${quanti}: ${tolti ? 'tolti' : 'cambiati'}, valgono quelli predefiniti di Filo`]);
    }
    return out;
  }
  const frasi = (evento) => partiFrasi(evento).map(piatto);
  function fraseParti(evento, max = 3) {
    const f = partiFrasi(evento);
    const dette = unisci(f.slice(0, max), '; ').flat();
    return f.length <= max ? dette : [...dette, ` e altri ${f.length - max} cambi`];
  }
  const frase = (evento, max = 3) => piatto(fraseParti(evento, max));
  // I pezzi della frase, solo quando c'è un riquadro: tutta di Filo, resta la frase.
  function fraseAPezzi(evento, max = 3) {
    const p = [];
    for (const x of fraseParti(evento, max)) {
      if (x === '') continue;
      if (typeof x === 'string' && typeof p[p.length - 1] === 'string') p[p.length - 1] += x; else p.push(x);
    }
    return p.some((x) => typeof x !== 'string') ? p : null;
  }

  if (!global.SN_PAGINE_FILO && typeof require === 'function') require('./pagineFilo.js');
  const { nome: pagina, articolata } = global.SN_PAGINE_FILO;
  // «della home» per filo://newtab (o newtab), «di example.com» per un sito.
  function diPagina(host) {
    const h = String(host || '');
    const filo = /^filo:\/\//i.test(h) ? h.slice(7).toLowerCase() : (/^[a-z]+$/.test(h) && pagina(h) ? h : null);
    if (filo !== null) return pagina(filo) ? articolata('di', pagina(filo)) : 'di una pagina di Filo';
    const N = global.SN_NOMI_SITO;
    return `di ${N && N.leggibile ? N.leggibile(h) : h}`;
  }
  const DOVE = {
    ...Object.fromEntries(['preferences', 'options', 'altro', 'security', 'credits', 'newtab', 'dashboard']
      .map((p) => [p, articolata('da', pagina(p))])),
    shell: 'dalla barra delle schede',
    'menu-scheda': 'dal menu della scheda',
    'proposta-accesso': 'dalla proposta dopo un accesso',
    zoom: 'con un gesto sulla pagina',
    barra: 'dalla barra laterale',
    'tasto-destro': 'dal menu del tasto destro',
  };
  function provenienza(evento) {
    const e = evento || {};
    if (e.annulla) return e.via === 'chat' ? 'annullato dalla chat' : 'annullato con un clic';
    switch (e.via) {
      case 'chat': return 'dalla chat';
      case 'assistente': return 'dall\'assistente della pagina';
      case 'importazione': return 'dall\'importazione dei dati';
      case 'riflessione': return 'dalla riflessione di fine giornata';
      case 'posta': return 'da una proposta nata da una mail';
      case 'pagina': return 'da un menu di Filo in una pagina web';
      case 'interfaccia': return DOVE[e.dove] || 'dalle impostazioni';
      default: return 'da Filo';
    }
  }

  // ── Fusione: ritocchi ripetuti della stessa cosa sono UN cambio ────────────
  // Non solo i passi di un cursore: anche chi cerca il valore giusto a più riprese (lo zoom 125 → 114 → 87 → 100) ha
  // fatto un cambio solo, «125% → 100%» (#1490). La finestra si misura dall'ultimo ritocco.
  const FINESTRA_FUSIONE_MS = 2 * 60 * 1000;
  const FONDIBILI = new Set(['interfaccia', 'pagina', 'filo']);
  function fondibile(ultimo, nuovo) {
    if (!ultimo || !nuovo || ultimo.annulla || nuovo.annulla) return false;
    if (ultimo.tipo !== nuovo.tipo || ultimo.via !== nuovo.via || (ultimo.dove || '') !== (nuovo.dove || '')) return false;
    if (!FONDIBILI.has(nuovo.via)) return false;
    const da = new Date(ultimo.agg || ultimo.ts).getTime();
    if (!(new Date(nuovo.ts).getTime() - da <= FINESTRA_FUSIONE_MS)) return false;
    const chiavi = (e) => e.cambi.map((c) => c.chiave).sort().join('\n');
    return chiavi(ultimo) === chiavi(nuovo);
  }
  // Ritorna l'evento fuso, o null se i passi si annullano a vicenda (si è tornati al valore di partenza).
  function fondi(ultimo, nuovo) {
    const perChiave = new Map(nuovo.cambi.map((c) => [c.chiave, c]));
    const cambi = ultimo.cambi.map((c) => {
      const n = perChiave.get(c.chiave);
      if (c.segreto) return { ...c, vuotoDopo: n.vuotoDopo };
      const { seguivaDopo: _, ...primo } = c;
      return { ...primo, dopo: n.dopo, ...('testoDopo' in n ? { testoDopo: n.testoDopo } : {}), ...('seguivaDopo' in n ? { seguivaDopo: n.seguivaDopo } : {}) };
    }).filter((c) => c.segreto || !uguale(c.prima, c.dopo));
    if (!cambi.length) return null;
    return { ...ultimo, cambi, agg: nuovo.ts };
  }

  // ── Annullare ──────────────────────────────────────────────────────────────
  // Un evento è annullato se uno dopo di lui lo annulla e quello, a sua volta, non è stato annullato.
  function annullati(eventi) {
    const lista = Array.isArray(eventi) ? eventi : [];
    const out = new Map();
    for (let i = lista.length - 1; i >= 0; i--) {
      const e = lista[i];
      if (!e || !e.annulla || out.has(e.id)) continue;
      if (!out.has(e.annulla)) out.set(e.annulla, e.id);
    }
    return out;
  }
  function annullabile(evento) {
    return !!evento && Array.isArray(evento.cambi) && evento.cambi.some((c) => !c.segreto && !c.senzaRitorno);
  }
  // Perché un cambio non si annulla: la stessa ragione nel segno accanto al messaggio, nella home e nella chat.
  function percheNonSiAnnulla(evento) {
    if (annullabile(evento)) return '';
    return ((evento && evento.cambi) || []).some((c) => c.senzaRitorno)
      ? 'Prima non c\'era nessun valore da rimettere: per cambiarlo scegline un altro'
      : 'Il valore di prima è un segreto: Filo non lo conserva';
  }
  // Come CANCELLA_SVEGLIA: toccare più timer insieme chiede conferma.
  function livello(evento) {
    const cambi = (evento && evento.cambi) || [];
    let max = cambi.filter((c) => String(c.chiave || '').startsWith('timer:')).length > 1 ? 2 : 1;
    for (const c of cambi) {
      const k = String(c.chiave || '');
      if (k.startsWith('timer:') || k.startsWith('zoom:') || k.startsWith('icona:') || k.startsWith('file:') || k === 'desktop') continue;
      if (k.startsWith('proxy:')) { max = Math.max(max, 1); continue; }
      const v = voce(k);
      max = Math.max(max, v && v.livello === 1 ? 1 : 2);
    }
    return max;
  }

  // Il pezzo di impostazioni che rimette `prima`. Le mappe sostituite intere (token, registro dei
  // modelli) si riscrivono complete a partire da quelle di adesso.
  function annulloImpostazioni(evento, correnti, sostituite) {
    const intere = sostituite instanceof Set ? sostituite : new Set(['modelRegistry', 'themeTokens']);
    const parziale = {};
    for (const c of (evento && evento.cambi) || []) {
      if (c.segreto) continue;
      const seg = segmenti(c.chiave);
      if (intere.has(seg[0]) && seg.length > 1) {
        const mappa = semplice(parziale[seg[0]]) ? parziale[seg[0]]
          : { ...((correnti && semplice(correnti[seg[0]])) ? correnti[seg[0]] : {}) };
        const sotto = seg.slice(1).join('.');
        if (c.prima === undefined) delete mappa[sotto];
        else mappa[sotto] = c.prima;
        parziale[seg[0]] = mappa;
        continue;
      }
      let nodo = parziale;
      for (let i = 0; i < seg.length - 1; i++) {
        if (!semplice(nodo[seg[i]])) nodo[seg[i]] = {};
        nodo = nodo[seg[i]];
      }
      const v = voce(c.chiave);
      nodo[seg[seg.length - 1]] = v && v.elenco ? elencoAnnullato(c, seg.reduce((x, k) => (semplice(x) ? x[k] : undefined), correnti)) : c.prima;
    }
    return parziale;
  }
  // Un elenco di siti si annulla a voci sull'elenco di adesso: via quelle che il cambio aggiunse, di nuovo
  // quelle che tolse. Rimettere l'elenco intero perdeva i siti cambiati dopo (#949).
  function elencoAnnullato(c, attuale) {
    const arr = (x) => (Array.isArray(x) ? x : []);
    const prima = arr(c.prima);
    const dopo = arr(c.dopo);
    const out = arr(attuale).filter((x) => prima.includes(x) || !dopo.includes(x));
    prima.forEach((x, i) => { if (!dopo.includes(x) && !out.includes(x)) out.splice(Math.min(i, out.length), 0, x); });
    return out;
  }

  // La lista dei timer rimessa com'era. Un timer tolto che nel frattempo sarebbe già scaduto non
  // torna: torna nell'elenco `saltati`, così chi annulla lo può dire.
  function annulloTimer(evento, lista, adesso = Date.now()) {
    const out = Array.isArray(lista) ? lista.slice() : [];
    const saltati = [];
    for (const c of (evento && evento.cambi) || []) {
      const id = String(c.chiave || '').slice(6);
      const idx = out.findIndex((t) => t && t.id === id);
      if (!c.prima) {
        if (idx >= 0) out.splice(idx, 1);
        continue;
      }
      if (!c.prima.paused && !ricorrente(c.prima) && new Date(c.prima.endsAt).getTime() <= adesso) {
        saltati.push(fraseCambio(c));
        continue;
      }
      // Una sveglia ricorrente rimessa dopo la sua ora riparte dalla prossima, invece di suonare subito.
      let voce = c.prima;
      const M = global.SN_FILO_MEMORY;
      if (ricorrente(voce) && new Date(voce.endsAt).getTime() <= adesso && M && M.nextAlarmOccurrence) {
        const dopo = M.nextAlarmOccurrence(voce, adesso);
        if (dopo) voce = { ...voce, endsAt: new Date(dopo).toISOString() };
      }
      if (idx >= 0) {
        out[idx] = { ...out[idx], ...pick(voce, CAMPI_TIMER) };
        // La durata che «Ripeti» rilegge torna con la scadenza; un timer che non ce l'aveva la ricava di nuovo.
        if (voce.durataMs) out[idx].durataMs = voce.durataMs;
        else delete out[idx].durataMs;
      } else out.unshift({ ...voce, ringing: false });
    }
    return { lista: out, saltati };
  }
  function pick(o, campi) {
    const r = {};
    for (const k of campi) if (o[k] !== undefined) r[k] = o[k];
    return r;
  }

  function annulloRegoleProxy(evento, regole) {
    const out = { ...(semplice(regole) ? regole : {}) };
    for (const c of (evento && evento.cambi) || []) {
      const dom = String(c.chiave || '').slice(6);
      if (c.prima) out[dom] = c.prima;
      else delete out[dom];
    }
    return out;
  }

  // ── Per il modello ─────────────────────────────────────────────────────────
  function quando(ts, adesso) {
    const min = Math.round((adesso - new Date(ts).getTime()) / 60000);
    if (!(min >= 1)) return 'ora';
    if (min < 60) return `${min} min fa`;
    const h = Math.floor(min / 60);
    if (h < 24) return `${h} h fa`;
    return `${Math.floor(h / 24)} giorni fa`;
  }
  // Le righe dei cambi recenti, dal più vecchio al più nuovo. Il testo dentro viene anche dai nomi
  // dei timer e dai valori scritti da un modello: chi le mette nel prompt le recinta (filoState.js).
  // Gli zoom si accumulano a decine e servono poco a rispondere (#1638): al modello va solo l'ultimo di ogni pagina, e
  // solo se è di queste ore. Il registro li tiene tutti, e la pastiglia della bolla li annulla come sempre.
  const ZOOM_PER_MODELLO_MS = 3 * 60 * 60 * 1000;
  const chiaveZoom = (e) => {
    const cambi = e && Array.isArray(e.cambi) ? e.cambi : [];
    return cambi.length && cambi.every((c) => String(c && c.chiave || '').startsWith('zoom:')) ? cambi.map((c) => c.chiave).sort().join('\n') : '';
  };
  function righePerModello(eventi, { adesso = Date.now(), max = 40 } = {}) {
    // Un'importazione accoda eventi vecchi: per il modello contano in ordine di tempo.
    const tempo = (e) => new Date(e && e.ts).getTime() || 0;
    const lista = (Array.isArray(eventi) ? eventi : []).slice().sort((a, b) => tempo(a) - tempo(b));
    const chiusi = annullati(lista);
    const zoom = new Map();
    for (const e of lista) {
      const k = chiaveZoom(e);
      if (!k || !(adesso - (new Date(e.agg || e.ts).getTime() || 0) <= ZOOM_PER_MODELLO_MS)) continue;
      zoom.set(k, { ultimo: e, n: (zoom.has(k) ? zoom.get(k).n : 0) + 1 });
    }
    const tenuti = lista.filter((e) => { const k = chiaveZoom(e); return !k || (zoom.has(k) && zoom.get(k).ultimo === e); });
    const scelti = tenuti.slice(-max);
    const righe = scelti.map((e) => {
      const stato = chiusi.has(e.id) ? ` (annullato da ${chiusi.get(e.id)})` : '';
      const di = e.annulla ? ` annulla ${e.annulla}:` : '';
      const no = annullabile(e) ? '' : ` (non si annulla: ${percheNonSiAnnulla(e)})`;
      const z = zoom.get(chiaveZoom(e));
      const altri = z && z.n > 1 ? ` (l'ultimo di ${z.n} cambi di zoom di questa pagina)` : '';
      return `- [${quando(e.agg || e.ts, adesso)} · ${provenienza(e)}] ${e.id}:${di} ${frase(e, 6)}${stato}${no}${altri}`;
    });
    return { righe, tolti: tenuti.length - scelti.length };
  }

  // I cambi che combaciano con una ricerca della chat (CERCA_CHAT), dal più recente, coi tre passi delle conversazioni
  // (src/shared/chatArchive.js): «cambio tema scuro» trova il tema messo ieri come «tema scuro» (#868.1).
  function cercaPerChat(eventi, query, { max = 6 } = {}) {
    const CA = global.SN_CHAT_ARCHIVE;
    if (!CA || !CA.terminiCheDistinguono(CA.paroleDi(query), query).length) return { cambi: [], termini: [], allargata: false };
    const lista = Array.isArray(eventi) ? eventi : [];
    const candidati = [];
    for (let i = lista.length - 1; i >= 0; i--) {
      const e = lista[i];
      const f = e && e.id ? frase(e) : '';
      if (f) candidati.push({ id: e.id, frase: f, date: e.agg || e.ts, testo: `${f} ${frasi(e).join(' ')}` });
    }
    const { results, termini, allargata } = CA.searchWide(candidati, query, { testo: (c) => c.testo, limit: max });
    return { cambi: results.map((c) => ({ id: c.id, frase: c.frase, date: c.date })), termini, allargata };
  }

  // L'ultimo valore che il registro ha visto dare a un'impostazione; undefined se non l'ha mai vista cambiare. Dice se
  // un valore salvato è una scelta o un vecchio valore di serie scritto insieme agli altri (#841, #1877.2).
  function ultimoValore(eventi, chiave) {
    let ultimo;
    for (const e of Array.isArray(eventi) ? eventi : []) {
      if (!e || e.tipo !== 'impostazioni' || !Array.isArray(e.cambi)) continue;
      for (const c of e.cambi) if (c && c.chiave === chiave) ultimo = c.dopo;
    }
    return ultimo;
  }

  global.SN_CAMBI = {
    ultimoValore,
    cercaPerChat,
    VOCI,
    ESCLUSIONI,
    FINESTRA_FUSIONE_MS,
    voce,
    esclusa,
    segmenti,
    uguale,
    cambiImpostazioni,
    cambiTimer,
    cambiRegoleProxy,
    cambiIcone,
    iconaDi,
    fraseCambio,
    valore: (chiave, x) => valoreDi(voce(chiave), x),
    frasi,
    frase,
    fraseAPezzi,
    provenienza,
    fondibile,
    fondi,
    annullati,
    annullabile, percheNonSiAnnulla,
    livello,
    annulloImpostazioni,
    annulloTimer,
    annulloRegoleProxy,
    annulloIcone,
    fraseOrdineDesktop,
    righePerModello,
    ZOOM_PER_MODELLO_MS,
    nomePaese,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
