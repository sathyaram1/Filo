// Handler di dominio: nome sensato ai file dell'utente (#950). Tutti chiusi ai siti visitati (toccano il disco e
// rispondono con percorsi assoluti); la logica sta in services/nomiFile.js.

const path = require('node:path');
const { soloFilo } = require('./origine');
const NomiFile = require('../nomiFile');

// Il nome si scrive nella lingua di chi usa il computer: quella del sistema.
function lingua() {
  let loc = '';
  try { loc = require('electron').app.getLocale() || ''; } catch (_) {}
  const codice = (String(loc).split('-')[0] || 'it').toLowerCase();
  try {
    const nome = new Intl.DisplayNames([codice], { type: 'language' }).of(codice);
    if (nome && nome.toLowerCase() !== codice) return nome;
  } catch (_) {}
  return 'italiano';
}

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const A = globalThis.SN_CONST.ACTIONS;
  const DL = () => require('../downloads');

  NomiFile.collega({
    chiamaModello: (messages) => ctx.modelGate.text({ action: A.FILE_NAME, messages }),
    lingua,
    dopoRinomina: (da, a) => {
      try { DL().rinominato(da, a); } catch (_) {}
      require('../fogli').spostato(da, a).catch(() => {});
      require('../documentiAperti').rinominato(da, a).catch(() => {});
    },
  });

  // La voce «Dai un nome sensato» compare solo se può funzionare: c'è un modello per farlo.
  async function disponibile() {
    try {
      const s = await ctx.getEffectiveSettings();
      ctx.buildAttemptChain(s, ctx.modelForAction(s, A.FILE_NAME), A.FILE_NAME);
      return true;
    } catch (_) { return false; }
  }

  const ambito = (sender) => DL().scopeOfWindow(sender && sender.win);
  // Un percorso relativo non ha una cartella a cui riferirsi: si accetta intero, o con ~ per la cartella personale.
  // null: porta a un altro computer fuori dalle cartelle dei documenti, e il disco non si tocca (#1499, #1499.1).
  async function percorsoDi(msg, sender) {
    if (msg && msg.downloadId) return DL().percorsoDi(msg.downloadId, ambito(sender));
    return require('../documentiIndice').fileDaAprire(msg && msg.percorso);
  }
  const nonTrovato = () => ({ ok: false, errore: 'non_trovato', frase: 'Il file non c’è più: forse è stato spostato o cancellato' });
  const senza = (p) => (p === null
    ? { ok: false, errore: 'rete', frase: 'Il file sta su un altro computer della rete: Filo apre solo i file di questo computer' }
    : nonTrovato());

  on(MSG.FILE_NOME_STATO, soloFilo(async () => ({ ok: true, disponibile: await disponibile() })));
  on(MSG.FILE_NOME_PROPONI, soloFilo(async (msg, sender) => {
    const p = await percorsoDi(msg, sender);
    return p ? NomiFile.proponi(p) : senza(p);
  }));
  on(MSG.FILE_RINOMINA, soloFilo(async (msg, sender) => {
    const p = await percorsoDi(msg, sender);
    return p ? NomiFile.rinomina(p, msg.nome) : senza(p);
  }));
  on(MSG.FILE_RIMETTI_NOMI, soloFilo(async (msg) => {
    const coppie = (Array.isArray(msg.coppie) ? msg.coppie : [])
      .filter((c) => c && typeof c.attuale === 'string' && path.isAbsolute(c.attuale) && typeof c.prima === 'string');
    const esiti = await NomiFile.rimetti(coppie, dallaRisposta(msg));
    return { ok: esiti.length > 0 && esiti.every((e) => e.ok), esiti };
  }));
  on(MSG.FILE_RIMETTI_DAL_CESTINO, soloFilo(async (msg, sender) => {
    const { perimetroLettura, motivoEliminazione } = require('../porteUscita');
    const perimetro = perimetroLettura(sender);
    const file = (Array.isArray(msg.file) ? msg.file : [])
      .filter((f) => f && typeof f.percorso === 'string' && path.isAbsolute(f.percorso))
      .map((f) => ({
        percorso: f.percorso, nome: path.basename(f.percorso),
        ino: /^\d{1,20}$/.test(String(f.ino)) ? String(f.ino) : '', quando: Number(f.quando) || 0,
      }));
    const esiti = [];
    for (const f of file) {
      const m = motivoEliminazione(f.percorso, perimetro);
      esiti.push(m ? { ok: false, nome: f.nome, perche: m } : null);
    }
    const fatti = await require('../cestino').rimetti(file.filter((f, i) => !esiti[i]));
    for (let i = 0; i < esiti.length; i++) if (!esiti[i]) esiti[i] = fatti.shift();
    const rimessi = esiti.filter((e) => e.ok);
    const no = esiti.find((e) => !e.ok);
    if (file.length) {
      try {
        const Accaduti = require('../accaduti');
        // La riga porta i soli nomi: da dove vengono i file lo dice il percorso intero.
        const delFile = Accaduti.provenienzaDelFile({ percorsi: file.map((f) => f.percorso) });
        Accaduti.azioneDalPunto('RIMETTI_FILE', { percorsi: file.map((f) => f.nome) },
          rimessi.length ? { eseguita: true, fatto: `Rimessi dal cestino ${rimessi.length} su ${file.length}` } : { eseguita: false, errore: no.perche }, { ...dallaRisposta(msg), delFile });
      } catch (_) {}
    }
    return { ok: !!esiti.length && !no, esiti };
  }));
  on(MSG.DOWNLOAD_RIMETTI_NOME, soloFilo(async (msg, sender) => {
    // Il nome proposto da Filo rifiutato (#1470): si conta col luogo, mai il nome.
    const F = require('../contatoriFinestra');
    F.misura('download', F.luogoDownload(msg, sender), 'rimetti_nome', { incognito: !!ambito(sender) });
    return DL().rimettiNome(msg.id, ambito(sender));
  }));
  on(MSG.DOWNLOAD_RIPROVA_NOME, soloFilo(async (msg, sender) => DL().riprovaNome(msg && msg.id, ambito(sender))));

  // #947 — il bottone di un file trovato in chat, e quello dell'avviso di un file aperto (#1905.15).
  const electron = () => require('electron');
  const fs = require('node:fs');
  const apribile = require('../documentiTesto').apribileColProgramma;
  const esiste = (p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } };
  // L'apertura entra nel filo da qui, com'è andata (#1561), con la chat della risposta che ha il bottone (#1561.7).
  const dallaRisposta = (msg) => (msg && typeof msg.chat === 'string' ? { chat: msg.chat, conversazione: true } : {});
  on(MSG.FILE_APRI, soloFilo(async (msg, sender) => {
    const p = await percorsoDi(msg);
    const colProgramma = !!(msg && msg.colProgramma);
    // Un audio si apre nel suo lettore (#3492), un testo nel suo (#3493), come da ogni altra strada.
    const nelLettore = !colProgramma && p && (require('../lettoreAudio').apriFile(p, { win: ctx.winOf(sender) })
      || (esiste(p) && await require('../fileDelComputer').apriNelLettore(p, require('../../mittente').finestraPerMittente(sender), { prova: false })));
    const r = nelLettore ? { ok: true } : await apriDalBottone(p, sender && sender.win, colProgramma);
    const chiesto = p || (typeof msg?.percorso === 'string' ? msg.percorso.trim() : '');
    if (chiesto) { try { require('../accaduti').fileAperto({ percorso: chiesto }, r, dallaRisposta(msg)); } catch (_) {} }
    return r;
  }));
  async function apriDalBottone(p, win, colProgramma) {
    if (!p) return senza(p);
    // Il tipo si guarda sul nome, prima di chiedere niente al disco. Un foglio con le macro (.xlsm) si apre nel lettore,
    // che non le fa partire; fuori di lì no, perché il percorso può averlo scritto un modello.
    const Fogli = require('../fogli');
    const foglio = await Fogli.inFilo(p);
    // Un video si apre nel lettore di Filo (#3491), non in un programma: vale anche se il percorso l'ha scritto un modello.
    const FD = require('../fileDelComputer');
    if (!colProgramma && win && win._filoTabs && globalThis.SN_LETTORE_VIDEO.eVideo(p)) {
      if (!esiste(p)) return nonTrovato();
      if ((await FD.apriDaUnClic(win, FD.indirizzoDi(p))).ok) return { ok: true };
    }
    if (!foglio && !apribile(p)) {
      // Un archivio, un documento firmato o un file sconosciuto ha la sua pagina, che non esegue niente (#3496).
      const r = colProgramma ? { motivo: 'programma' } : await require('../archivi/contenuto').apri(p, win);
      if (r.ok) return { ok: true };
      if (r.motivo === 'assente') return nonTrovato();
      if (r.motivo !== 'programma') return { ok: false, errore: r.motivo, frase: r.frase };
      return { ok: false, errore: 'tipo', frase: 'Da qui Filo apre solo documenti, immagini e audio: questo file aprilo dalla sua cartella' };
    }
    if (!esiste(p)) return nonTrovato();
    if (foglio && await Fogli.apriInSchede([p], win)) return { ok: true };
    if (!apribile(p)) return { ok: false, errore: 'sistema', frase: 'Filo non è riuscito ad aprire questo file: riprova' };
    // Un documento Word o LibreOffice si legge in Filo (#3494); nel suo programma, se lo si chiede.
    const Doc = require('../documentiAperti');
    if (!colProgramma && Doc.eDocumento(p)) return Doc.apriDaBottone(p, Doc.finestraPer(win));
    try {
      const errore = await electron().shell.openPath(p);
      return errore ? { ok: false, errore: 'sistema', frase: 'Il computer non ha un programma per aprire questo file' } : { ok: true };
    } catch (_) {
      return { ok: false, errore: 'sistema', frase: 'Il computer non ha un programma per aprire questo file' };
    }
  }
  on(MSG.FILE_MOSTRA_CARTELLA, soloFilo(async (msg) => {
    const p = await percorsoDi(msg);
    if (!p) return senza(p);
    if (esiste(p)) { try { electron().shell.showItemInFolder(p); return { ok: true }; } catch (_) {} }
    // Il file non c'è più ma la cartella sì: la si mostra, non la si apre. Su Mac aprire una cartella .app lancia il
    // programma, e il percorso può averlo scritto un modello.
    const dir = path.dirname(p);
    try {
      if (fs.statSync(dir).isDirectory()) { electron().shell.showItemInFolder(dir); return { ok: true, mancaIlFile: true }; }
    } catch (_) {}
    return { ok: false, errore: 'non_trovato', frase: 'Né il file né la sua cartella ci sono più' };
  }));

  const Fiducia = require('../terminaleFiducia');
  on(MSG.TERMINALE_FIDATI, soloFilo(async () => ({ ok: true, fidati: await Fiducia.elenco() })));
  on(MSG.TERMINALE_TOGLI_FIDATO, soloFilo(async (msg) => ({ ok: true, tolto: await Fiducia.togli(msg && msg.autore) })));

  const Indice = require('../documentiIndice');
  on(MSG.DOCUMENTI_STATO, soloFilo(async () => ({ ok: true, ...(await Indice.stato()) })));
  on(MSG.DOCUMENTI_DIMENTICA, soloFilo(async (msg) => {
    const p = msg && typeof msg.percorso === 'string' ? msg.percorso : '';
    return { ok: true, ...(await Indice.dimentica(p)) };
  }));

  // #947.3 — l'Aiuto di una scheda: aperti ai siti, perché l'Aiuto parla come la pagina. Il sì e le chiavi li tiene
  // aiutoDocumenti.
  const AiutoDoc = require('../aiutoDocumenti');
  const { daScheda } = require('../portaScheda');
  on(MSG.AIUTO_CERCA_DOCUMENTI, daScheda(async (msg, sender, wc) => {
    const origine = String(sender.tab?.url || sender.url || '');
    const r = await AiutoDoc.cerca(wc, {
      cosa: msg.cosa,
      cartella: msg.cartella,
      origine,
      avanzamento: (fatti, totali) => {
        // Dall'Aiuto nello strato sopra il sito (#1509.3) l'avanzamento va a lui, non alla pagina.
        try { (sender.strato || sender.frame || wc).send('filo:broadcast', { type: MSG.AIUTO_DOCUMENTI_AVANZAMENTO, fatti, totali }); } catch (_) {}
      },
    });
    if (r.ok) {
      // Quello che il modello vede dei documenti sporca il compito come un documento letto in chat (#530).
      const scaricato = r.candidati.some((c) => ctx.fileScaricato(AiutoDoc.percorsoDi(wc, c.chiave)));
      try { ctx.segnaLetturaAiuto(sender, { type: 'CERCA_DOCUMENTI', cosa: r.cercato, _output: { cercato: r.cercato, risultati: r.candidati, scaricato } }); } catch (_) {}
    }
    try {
      ctx.azioneDellAiuto({ type: 'CERCA_DOCUMENTI', cosa: msg.cosa, ...(msg.cartella ? { cartella: msg.cartella } : {}) },
        { executed: !!(r && r.ok), output: r && r.ok ? { cercato: r.cercato, risultati: r.candidati } : { error: (r && (r.error || r.code)) || 'non riuscita' } }, sender);
    } catch (_) {}
    return r;
  }));
  on(MSG.AIUTO_DOCUMENTI_FERMA, daScheda(async (_msg, _sender, wc) => ({ ok: AiutoDoc.ferma(wc) })));
  on(MSG.AIUTO_APRI_FILE, daScheda(async (msg, sender, wc) => AiutoDoc.apri(wc, msg.chiave, { chat: ctx.chatAiutoDi(sender), conversazione: true })));
  on(MSG.AIUTO_COPIA_PRONTA, daScheda(async (_msg, _sender, wc) => AiutoDoc.copiaPronta(wc)));
  on(MSG.AIUTO_MOSTRA_FILE, daScheda(async (msg, _sender, wc) => AiutoDoc.mostra(wc, msg.chiave)));
  // Il trascinamento parte dove l'utente ha preso il bottone: lo strato, se l'Aiuto sta lì.
  on(MSG.AIUTO_TRASCINA_FILE, daScheda(async (msg, sender, wc) => AiutoDoc.trascina(wc, msg.chiave, sender.strato || wc)));
  on(MSG.DOCUMENTI_SCEGLI_CARTELLA, soloFilo(async (msg, sender) => {
    const { dialog, BrowserWindow } = electron();
    const win = (sender && sender.win) || BrowserWindow.getFocusedWindow() || undefined;
    try {
      const r = await dialog.showOpenDialog(win, { title: 'Cartella da aggiungere ai documenti', properties: ['openDirectory'] });
      if (!r || r.canceled || !Array.isArray(r.filePaths) || !r.filePaths[0]) return { ok: false };
      return { ok: true, percorso: r.filePaths[0] };
    } catch (_) { return { ok: false }; }
  }));
  Indice.avviaInSottofondo();
  // Le prove lo raggiungono dal processo principale (app.evaluate), come gli altri servizi su globalThis.
  globalThis.SN_DOCUMENTI_INDICE = Indice;
};
