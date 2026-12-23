// Le azioni di Filo sui file e sui documenti dell'utente (leggere, cercare, aprire, eliminare, rinominare).
// Nata da handlers.js: esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta dopo il preambolo.

const PageRead = require('../pageRead');
const {
  getAssistantCwd, cartellaDelComando, bersagliMostrati, perimetroLettura, LOTTO_ELIMINA, motivoEliminazione,
  motivoNonEliminato, LOTTO_RINOMINA, preparaRinomina, preparaEliminazione, perSempreDetto, percorsiDellAzione,
} = require('../porteUscita');
const { fileScaricato, ricercaSuAltroComputer } = require('../autonomiaFonti');

async function azioneLeggiFile(action) {
  // Filo vede solo i riassunti e chiede il file intero quando vale la pena. Sola lettura.
  const fileId = action.fileId ?? action.id ?? action.file ?? action.percorso ?? action.path;
  let r = { ok: false };
  try {
    const EF = require('../editorFiles');
    r = await EF.readFile(fileId);
  } catch (e) {
    console.warn('[Filo] lettura file editor fallita', e?.message || e);
  }
  // Il tetto è quello della chat dell'Editor, e oltre si legge a pezzi con `da` (#1475.1).
  const pezzo = globalThis.SN_EDITOR_SUMMARY.pezzoAlModello((r && r.text) || '', action.da);
  return {
    executed: !!(r && r.ok),
    kept: true,
    output: {
      fileRead: String(fileId == null ? '' : fileId), found: !!(r && r.ok), title: (r && r.title) || '', text: pezzo.testo,
      da: pezzo.da, fino: pezzo.fino, totale: pezzo.totale,
    },
  };
}

// La stessa chiave che prende il file letto da un comando (#2987); maiuscole e separatori come in perimetroLettura.
function chiaveDelFileLetto(p) {
  const AL = globalThis.SN_ACTION_LEVELS;
  if (!p || !AL || typeof AL.chiaveDiFile !== 'function') return '';
  const win = process.platform === 'win32';
  return AL.chiaveDiFile([require('node:path').resolve(String(p))], { win, maiuscole: win || process.platform === 'darwin' });
}

async function azioneLeggiDocumento(action, { confirmed, sender, decisione }) {
  // Lettura di un documento dal disco (PDF o testo): senza, «quant'è la giacenza media?»
  // resta senza risposta possibile, perché un PDF è binario. Sola lettura.
  const DR = require('../documentRead');
  const percorso = DR.percorsoDelDocumento(action);
  let r = null;
  try {
    // La cartella in cui Filo sta guardando col terminale. Un elenco
    // stampa i NOMI, non i percorsi: se quel nome arrivasse qui senza
    // cartella verrebbe cercato dove sta il programma Filo, che con la
    // domanda dell'utente non c'entra niente (#551, terzo giro).
    // Se quella cartella è sparita, un nome senza percorso si cerca da
    // dove il terminale riparte — la home — non in un posto che non
    // esiste (#551, quarto giro).
    r = await DR.readDocument(percorso, { cwd: cartellaDelComando(getAssistantCwd(sender)), da: action.da });
  } catch (e) {
    console.warn('[Filo] lettura documento fallita', e?.message || e);
  }
  if (!r) {
    return {
      executed: false,
      kept: true,
      output: { documentRead: String(percorso == null ? '' : percorso), ok: false, error: 'unreadable', detail: 'lettura non disponibile' },
    };
  }
  // #810.14 — il file trovato sta nella cartella dati di Filo (anche oltre un collegamento o col nome quasi giusto).
  if (r.error === 'dati_filo') return require('../datiFilo').fermo('LEGGI_DOCUMENTO', { documentRead: String(percorso == null ? '' : percorso) });
  // Il nome quasi giusto (#551) può aver portato a un file diverso da
  // quello valutato dal gate: se è fuori dal perimetro e nessuno ha
  // confermato, il testo non esce di qui.
  const C = globalThis.SN_CMD_CLASSIFY;
  const fuori = r.path && !confirmed && (!C || C.fuoriPerimetro(r.path, action._perimetro))
    && decisione.conCosto(2) !== 'si';
  if (fuori) {
    return {
      executed: false,
      kept: true,
      output: {
        documentRead: String(percorso == null ? '' : percorso),
        ok: false,
        error: 'fuori_perimetro',
        detail: 'il file trovato sta fuori dalla cartella personale: richiedilo col percorso esatto e l\'utente confermerà',
      },
    };
  }
  if (r.ok) PageRead.ricordaLetturaRiservata(r.text);
  return {
    executed: !!r.ok,
    kept: true,
    output: {
      documentRead: String(percorso == null ? '' : percorso),
      ok: !!r.ok,
      scaricato: fileScaricato(r.path),
      chiaveFile: chiaveDelFileLetto(r.path),
      nellaCartellaPersonale: !!(r.path && C && !C.fuoriPerimetro(r.path, action._perimetro)),
      // Il percorso chiesto, quando NON è quello aperto davvero: il nome
      // era quasi giusto (accenti, trattino lungo) e il file è stato
      // ritrovato lo stesso. Va detto, non taciuto (#551).
      requested: r.requested || '',
      name: r.name || '',
      kind: r.kind || '',
      pages: r.pages || 0,
      empty: !!r.empty,
      truncated: !!r.truncated,
      da: r.da || 0, fino: r.fino || 0, totale: r.totale || 0,
      // Con quale tabella il testo è stato letto e quanti byte il file
      // aveva rotti: un documento bucato non deve arrivare al modello
      // come se fosse intero (#551, sesto giro).
      codifica: r.codifica || '',
      codificaIndovinata: !!r.codificaIndovinata,
      bytesPersi: r.bytesPersi || 0,
      caratteriTolti: r.caratteriTolti || 0,
      separatori: !!r.separatori,
      text: r.text || '',
      error: r.error || null,
      detail: r.detail || '',
    },
  };
}

async function azioneCercaDocumenti(action, { confirmed, avanzamento, segnale, decisione }) {
  // #947 — la richiesta a parole («la bolletta della luce di marzo») contro l'indice dei documenti che Filo tiene
  // sul computer. Al modello vanno solo i pochi candidati, con un pezzo di testo: sceglie lui e li mostra con
  // APRI_FILE. Mentre l'indice legge i file nuovi l'attesa dice quale e quanti mancano; il quadrato la ferma.
  const cosa = String(action.cosa ?? action.query ?? action.testo ?? action.q ?? '').trim();
  const cartella = String(action.cartella ?? '').trim();
  const Indice = require('../documentiIndice');
  // Come LEGGI_DOCUMENTO: la cartella risolta si rimisura prima di toccarla, e se il gate ne ha misurata un'altra
  // senza OK non si legge (#1499).
  const C = globalThis.SN_CMD_CLASSIFY;
  const fuori = (p) => (confirmed || decisione.conCosto(2) === 'si' ? ''
    : (!C ? 'non si sa dove legge' : C.fuoriPerimetro(p, action._perimetro)));
  let r;
  try {
    r = await Indice.cerca(cosa, {
      cartella,
      fuori,
      segnale,
      avanzamento: avanzamento ? (st) => {
        if (!st || st.fase !== 'lettura') return;
        // Il numero è quello del documento che sta leggendo adesso: «1 di 60», non «0 di 60».
        try { avanzamento(Math.min(st.fatti + 1, st.totali), st.totali, st.nome); } catch (_) {}
      } : null,
    });
  } catch (e) {
    console.warn('[Filo] ricerca nei documenti fallita', e?.message || e);
    return { executed: false, kept: true, output: { cercato: cosa, risultati: [], errore: 'la ricerca non è riuscita' } };
  }
  if (r.cartellaDiRete) return { executed: false, kept: true, output: ricercaSuAltroComputer(action) };
  if (r.cartellaDatiFilo) return require('../datiFilo').fermo('CERCA_DOCUMENTI', { cercato: cosa });
  if (r.cartellaFuori) {
    return {
      executed: false,
      kept: true,
      output: {
        cercato: cosa, cartella, risultati: [], errore: 'fuori_perimetro',
        detail: 'la cartella sta fuori dalla cartella personale: richiedila col percorso esatto e l\'utente confermerà',
      },
    };
  }
  const risultati = r.risultati.map((x) => ({ ...x, scaricato: fileScaricato(x.percorso) }));
  return {
    executed: !r.cartellaMancante,
    kept: true,
    output: {
      cercato: cosa,
      cartella,
      risultati,
      scaricato: risultati.some((x) => x.scaricato),
      indice: r.indice,
      fermata: !!r.fermata,
      cartellaMancante: r.cartellaMancante || '',
    },
  };
}

async function azioneApriFile(action) {
  // Un file su un altro computer non diventa un bottone: al clic Windows si presenterebbe a quel computer con
  // l'identità dell'utente, e il nome lo sceglie il modello (#1499). Salvo dentro una cartella dei documenti che
  // l'utente ha scelto: la regola è quella della ricerca e dell'apertura (#1499.1). Ogni campo dove il bottone può trovarlo.
  const DR = require('../documentRead');
  const Indice = require('../documentiIndice');
  const percorsi = await Promise.all([action.percorso, action.path].map((v) => Indice.fileDaAprire(v)));
  if (percorsi.some((v) => v === null)) {
    return { executed: false, kept: false, output: { rete: true, error: 'il file sta su un altro computer della rete' } };
  }
  // Il bottone porta il percorso che si aprirà, pulito come lo pulisce il disco: fra virgolette la chat non lo
  // riconosceva come file e ne faceva un collegamento morto.
  const pulito = percorsi.find(Boolean);
  if (pulito) { action.percorso = pulito; if (action.path) action.path = pulito; }
  // Il bottone dice dove sta il file con i nomi delle cartelle di Filo, non con quelli del disco (#947).
  const p = String(action.percorso ?? action.path ?? '').trim();
  let dove = '';
  if (/^(~([\\/]|$)|[\\/]|[a-z]:[\\/])/i.test(p)) {
    try { dove = await Indice.doveSta(DR.normalizePath(p)); } catch (_) {}
  }
  // Il bottone di un file di rete lo disegna la pagina solo con questo segno: l'elenco lo conosce il main.
  const inElenco = !!pulito && DR.percorsoDiRete(pulito);
  const output = { ...(dove ? { dove } : {}), ...(inElenco ? { inElenco: true } : {}) };
  return { executed: true, kept: true, ...(Object.keys(output).length ? { output } : {}) };
}

async function azioneEliminaFile(action, { confirmed, sender }) {
  const visti = confirmed ? bersagliMostrati(sender, action) : { file: action._file };
  const lista = (visti && Array.isArray(visti.file) ? visti.file : []).slice(0, LOTTO_ELIMINA);
  const nodePath = require('node:path');
  const perimetro = perimetroLettura(sender);
  const per = action.per_sempre === true;
  const eliminati = [];
  const falliti = [];
  const cestinati = [];
  const Cestino = require('../cestino');
  const lotto = Cestino.nuovoLotto();
  for (const f of lista) {
    const p = f && typeof f.percorso === 'string' ? f.percorso : '';
    if (!p || !nodePath.isAbsolute(p)) continue;
    const nome = nodePath.basename(p);
    const m = motivoEliminazione(p, perimetro);
    if (m) { falliti.push({ nome, perche: m }); continue; }
    // Il cestino del sistema rifiuta un file sparito senza dire perché: si guarda prima, o l'utente legge «non permesso».
    try { await require('node:fs/promises').lstat(p); } catch (_) { falliti.push({ nome, perche: motivoNonEliminato({ code: 'ENOENT' }) }); continue; }
    try {
      if (per) await require('node:fs/promises').rm(p, { recursive: true });
      else cestinati.push(await Cestino.cestina(p, { lotto }));
      eliminati.push(nome);
    } catch (e) { falliti.push({ nome, perche: motivoNonEliminato(e) }); }
  }
  return { executed: eliminati.length > 0, kept: false, output: { eliminati, falliti, perSempre: per, ...(cestinati.length ? { cestinati } : {}) } };
}

// #1909.2 — «rimettilo dov'era»: il posto lo dice il cestino, mai il modello, e il perimetro è quello di chi elimina.
async function azioneRimettiFile(action, { sender }) {
  const Cestino = require('../cestino');
  const DR = require('../documentRead');
  const nodePath = require('node:path');
  const perimetro = perimetroLettura(sender);
  const cwd = cartellaDelComando(getAssistantCwd(sender));
  const chiesti = percorsiDellAzione(action).map((x) => (/[\\/]|^~/.test(x.trim()) ? DR.normalizePath(x, cwd) : x.trim()));
  const { file, mancanti, altri } = await Cestino.cerca(chiesti);
  if (!chiesti.length && !file.length) {
    return { executed: false, kept: false, output: { rimessi: [], falliti: [], error: 'non so quale file rimettere: indica il nome' } };
  }
  const falliti = mancanti.map((nome) => ({ nome, perche: Cestino.PERCHE.manca }));
  const daFare = [];
  for (const f of file) {
    const m = motivoEliminazione(f.percorso, perimetro);
    if (m) falliti.push({ nome: f.nome, perche: m });
    else daFare.push(f);
  }
  const rimessi = [];
  (await Cestino.rimetti(daFare)).forEach((e) => {
    if (e.ok) rimessi.push({ nome: e.nome, cartella: nodePath.dirname(e.percorso), ...(e.cambiato ? { cambiato: e.cambiato } : {}) });
    else falliti.push({ nome: e.nome, perche: e.perche });
  });
  return { executed: rimessi.length > 0, kept: false, output: { rimessi, falliti, ...(altri.length ? { altri } : {}) } };
}

async function azioneRinominaFile(action, { sender }) {
  const visti = bersagliMostrati(sender, action);
  const proposte = (visti && Array.isArray(visti.proposte) ? visti.proposte : []).slice(0, LOTTO_RINOMINA);
  const Nomi = require('../nomiFile');
  const nodePath = require('node:path');
  const rinominati = [];
  const falliti = [];
  for (const p of proposte) {
    if (!p || typeof p.da !== 'string' || !nodePath.isAbsolute(p.da) || typeof p.nome !== 'string') continue;
    const r = await Nomi.rinomina(p.da, p.nome);
    if (r.ok && !r.invariato) rinominati.push({ da: r.da, a: r.a, prima: r.prima, nome: r.nome });
    else if (!r.ok) falliti.push({ nome: nodePath.basename(p.da), perche: r.frase });
  }
  return {
    executed: rinominati.length > 0,
    kept: true,
    output: {
      rinominati, falliti, saltati: Array.isArray(action._saltati) ? action._saltati : [],
      ...(rinominati.some((r) => fileScaricato(r.da)) ? { scaricati: true } : {}),
    },
  };
}

// ── Preparazioni (tabellaAzioni.js): ciò che il main scrive sull'azione prima che parta, mai l'LLM ──────────

// Prima della porta (#810.13): un documento su una lettera d'unità di rete esce come un `\\host`, e la porta lo sa solo
// da qui. Nessun accesso al disco: anche uno stat farebbe presentare Windows a quel computer.
async function leggiDocumentoPrimaDellUscita(action) {
  action._rete = require('../documentRead').reteDelDocumento(action);
  return null;
}

async function preparaLeggiDocumento(action, { sender }) {
  action._perimetro = perimetroLettura(sender);
  // #810.14 — un file della cartella dati di Filo non si chiede nemmeno: nessun OK lo apre.
  const DR = require('../documentRead');
  const scritto = DR.percorsoDelDocumento(action);
  const DatiFilo = require('../datiFilo');
  if (typeof scritto === 'string' && (DatiFilo.dentro(scritto) || DatiFilo.dentro(DR.normalizePath(scritto, action._perimetro.cwd)))) {
    return DatiFilo.fermo('LEGGI_DOCUMENTO', { documentRead: scritto });
  }
  return null;
}

// #1499 — il costo misura la cartella che l'indice leggerà, risolta qui come la risolve lui (sopra quella arrivata col
// modello). Una su un altro computer non si cerca: lo si dice subito, senza chiedere un OK che non porterebbe a niente.
async function preparaCercaDocumenti(action, { sender }) {
  action._perimetro = perimetroLettura(sender);
  delete action._cartella;
  let ch = null;
  try { ch = await require('../documentiIndice').cartellaChiesta(action.cartella); } catch (_) { ch = null; }
  if (ch) action._cartella = ch.serie ? '' : ch.percorso;
  if (ch && ch.rete) return { executed: false, kept: true, output: ricercaSuAltroComputer(action) };
  // #810.14 — dentro la cartella dati di Filo non si cerca: nessun OK lo apre.
  const DatiFilo = require('../datiFilo');
  if ((ch && !ch.serie && DatiFilo.dentro(ch.percorso)) || DatiFilo.dentro(String(action.cartella ?? ''))) {
    return DatiFilo.fermo('CERCA_DOCUMENTI', { cercato: String(action.cosa ?? '') });
  }
  return null;
}

// #950 — l'elenco vecchio → nuovo lo prepara il main leggendo i file, prima della conferma: il popup mostra
// i nomi veri, e all'OK si rinomina quello che il popup ha mostrato (bersagliMostrati).
async function preparaRinominaFile(action, { sender, confirmed, avanzamento }) {
  if (confirmed) return null;
  const prep = await preparaRinomina(action, sender, avanzamento);
  action._proposte = prep.proposte;
  action._saltati = prep.saltati;
  action._oltre = prep.oltre;
  action._daScaricati = prep.proposte.some((p) => fileScaricato(p && p.da));
  if (!prep.proposte.length) {
    const errore = prep.errore || (prep.saltati.length ? 'nessuno dei file si può rinominare' : 'nessun file da rinominare');
    return { executed: false, kept: false, output: { error: errore, saltati: prep.saltati } };
  }
  return null;
}

// #1909 — il «per sempre» vale solo detto chiaro; gli elementi li trova il main, e all'OK valgono quelli mostrati.
async function preparaEliminaFile(action, { sender, confirmed }) {
  action.per_sempre = perSempreDetto(action.per_sempre);
  if (confirmed) return null;
  const prep = await preparaEliminazione(action, sender);
  action._file = prep.file;
  action._saltati = prep.saltati;
  action._oltre = prep.oltre;
  if (!prep.file.length) {
    const errore = prep.errore || (prep.saltati.length ? 'nessuno di questi si può cancellare' : 'niente da cancellare');
    return { executed: false, kept: false, output: { error: errore, saltati: prep.saltati } };
  }
  return null;
}

const PREPARA = {
  LEGGI_DOCUMENTO: preparaLeggiDocumento,
  CERCA_DOCUMENTI: preparaCercaDocumenti,
  RINOMINA_FILE: preparaRinominaFile,
  ELIMINA_FILE: preparaEliminaFile,
};

module.exports = {
  LEGGI_FILE: azioneLeggiFile,
  LEGGI_DOCUMENTO: azioneLeggiDocumento,
  CERCA_DOCUMENTI: azioneCercaDocumenti,
  APRI_FILE: azioneApriFile,
  ELIMINA_FILE: azioneEliminaFile,
  RIMETTI_FILE: azioneRimettiFile,
  RINOMINA_FILE: azioneRinominaFile,
  primaDellUscita: { LEGGI_DOCUMENTO: leggiDocumentoPrimaDellUscita },
  prepara: PREPARA,
};
