// Handler di dominio: cattura schermo, salvataggio immagini su disco, box
// feedback (annotazione/invio) e fetch dei metadati Open Graph di un link.

const siteBlock = require('../siteBlock');
require('../../../shared/linkSospetto.js'); // SN_LINK_SOSPETTO su globalThis: l'avviso sui link, lo stesso del menu
const { perContoDellaScheda, perUnSitoDopoIlMenu, perConto, contestoDi, opzioniPerByte } = require('../perContoDellaScheda');
const { avvisoNellaFinestra, avvisoQuandoPronta } = require('../avvisoFinestra');
const { luogoDownload } = require('../contatoriFinestra');
const Rimessa = require('../segnalazioneRimessa');
const Foto = require('../fotoDellaPagina');
const { rispostaDalFrame } = require('../domandeAiFrame');
const Contagocce = require('../../contagocce');
const Mittente = require('../feedbackMittente');
const Diagnosi = require('../diagnosiFeedback');
// L'identità da allegare a un invio che il server limita per identità: la
// chiede la coda dei percorsi condivisi, al momento in cui spedisce.
const identitaInvio = require('../../auth/identita-invio');
// Serve ownerize(), per marcare gli invii dell'owner. Idempotente se già caricato.
require('../../../shared/feedbackThread.js');

// ── "Salva immagine/video/audio come…" (#274, #400): byte scaricati nel main ─

// Scarica i byte di un'immagine o di un filmato per conto della scheda: dalla sua sessione (proxy, cache, cookie),
// col Referer che le presenterebbe la pagina ridotto all'origine (#1272). Un download di Electron il Referer lo perde
// sempre, e senza i siti con la protezione dai collegamenti esterni rispondono 403.
// #436: i byte vanno su disco mentre arrivano, mai tutti in memoria; i ricevuti diventano l'avanzamento.
// Risolve { partPath, filename, totalBytes, receivedBytes } o rigetta con un errore leggibile.

// `perUnSito`: le regole più strette che valgono quando a chiedere è un sito (vedi IMAGE_BYTES qui sotto). `contesto`:
// quello della scheda già letto (contestoDi), che «Riprova» riusa. `signal` ferma subito, anche se il sito tace
// (`shouldStop` si guarda a ogni pezzo); `totaleMs`: solo per chi fa aspettare qualcuno, un salvataggio dura quanto serve.
// `file`: il video del computer che la scheda mostra (lettoreVideo.fileDellaScheda), letto dal disco al posto della rete.
async function fetchToFile({ sender, contesto = null, url, file = '', politiche, kind = 'image', onHeaders, onProgress, shouldStop, perUnSito = null, signal = null, totaleMs = 0 }) {
  const fs = require('node:fs');
  const { Readable, Transform } = require('node:stream');
  const { pipeline } = require('node:stream/promises');
  const sorveglianza = require('../scaricoSorvegliato').sorveglia({ signal, totaleMs });
  const interrotto = () => (sorveglianza.motivo() === 'fermato' ? 'annullato' : sorveglianza.motivo() && 'timeout');
  try {
    let res;
    try {
      res = file ? await require('../rispostaAPezzi').risposta(null, file, { tipo: 'video/mp4' })
        : await sorveglianza.entro(perConto(contesto || contestoDi(sender), url, { ...opzioniPerByte({ kind, politiche, perUnSito }), signal: sorveglianza.signal }));
      if (!res) throw new Error('il file non c’è più');
    } catch (e) {
      throw new Error(interrotto() || (e && e.message) || 'richiesta fallita');
    }
    if (!res.ok) {
      try { await res.body?.cancel?.(); } catch (_) {}
      throw new Error('HTTP ' + res.status);
    }
    // Content-Length rende l'avanzamento una percentuale; senza (chunked) la barra resta indeterminata.
    const expected = parseInt(res.headers.get('content-length'), 10);
    const total = Number.isFinite(expected) && expected > 0 ? expected : 0;
    const filename = filenameFromHeaders({ 'content-disposition': res.headers.get('content-disposition') || '' }, res.url || url);
    let partPath;
    try {
      // Di un corpo compresso in viaggio i byte su disco sono altri: quella versione non si può continuare.
      const intero = !res.headers.get('content-encoding');
      partPath = onHeaders({
        filename, totalBytes: total, contentType: res.headers.get('content-type') || '', servito: res.url || url,
        etag: (intero && res.headers.get('etag')) || '', lastModified: (intero && res.headers.get('last-modified')) || '',
      });
    } catch (e) {
      try { await res.body?.cancel?.(); } catch (_) {}
      throw e instanceof Error ? e : new Error('destinazione non disponibile');
    }
    if (!res.body) throw new Error('file vuoto');
    let received = 0;
    const conta = new Transform({
      transform(chunk, _enc, cb) {
        sorveglianza.vivo();
        received += chunk.length;
        try { if (onProgress) onProgress(received, total); } catch (_) {}
        // "Annulla" nella barra: si chiude la connessione invece di continuare a consumare rete e disco.
        if (shouldStop && shouldStop()) { cb(new Error('annullato')); return; }
        cb(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(res.body), conta, fs.createWriteStream(partPath), { signal: sorveglianza.signal });
    } catch (e) {
      throw new Error(interrotto() || (e && e.message === 'annullato' ? 'annullato' : 'download interrotto'), { cause: e });
    }
    // Un Content-Length dichiarato e non raggiunto è una risposta troncata, non un file valido.
    if (total && received < total) throw new Error('download interrotto');
    if (!received) throw new Error('file vuoto');
    return { partPath, filename, totalBytes: total || received, receivedBytes: received };
  } finally {
    sorveglianza.chiudi();
  }
}

// #4307 — un errore che passa da sé (la rete, il sito sovraccarico) o con un po' di spazio: il file si aspetta, non si
// dà per perso. null per un rifiuto: quali passano da sé lo dice la stessa regola degli altri download. «Vietato» lì si
// richiede per un giorno, qui no: l'utente non ha ancora una riga né un posto, e non gli si chiede dove mettere un file negato.
function passeggero(e) {
  const detto = String((e && e.message) || '');
  if (e && e.cause && e.cause.code === 'ENOSPC') return { causa: 'spazio' };
  const stato = Number((/^HTTP (\d+)$/.exec(detto) || [])[1]) || 0;
  if (stato) return ['rete', 'sito', 'occupato'].includes(require('../ripresaRegole').verdettoStato(stato).motivo) ? { stato } : null;
  return /^(download interrotto|timeout|richiesta fallita)$|net::|^dns-/.test(detto) ? {} : null;
}

const { moveInto, filenameFromHeaders, filenameFromUrl } = require('../riprovaConPagina');

// #711 — i byte attraversano il canale e il thread di lettura: il tetto è largo (un PNG
// da 60 megapixel ci sta dentro), e oltre il chiamante riceve un rifiuto col motivo, mai un silenzio.
const MAX_BYTE_PROVENIENZA = 64 * 1024 * 1024;

// Il tipo di un'immagine dai suoi primi byte, o '' se non è un'immagine: il download per
// conto della scheda, coi cookie dell'utente, non restituisce nient'altro (#946).
function tipoImmagine(b) {
  const fourcc = (i) => b.toString('latin1', i, i + 4);
  if (b.length < 4) return '';
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (fourcc(0) === 'RIFF' && fourcc(8) === 'WEBP') return 'image/webp';
  if (fourcc(0) === 'GIF8') return 'image/gif';
  if (fourcc(4) === 'ftyp') {
    const marca = fourcc(8);
    if (/^avi[fs]$/.test(marca)) return 'image/avif';
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(marca)) return 'image/heic';
    return '';
  }
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
  if ((fourcc(0) === 'II*\u0000') || (fourcc(0) === 'MM\u0000*')) return 'image/tiff';
  if ((b[0] === 0xff && b[1] === 0x0a) || fourcc(4) === 'JXL ') return 'image/jxl';
  if (fourcc(4) === 'jP  ') return 'image/jp2';
  return eSvg(b) ? 'image/svg+xml' : '';
}

// Un SVG comincia con <svg, dopo al più dichiarazione XML, commenti e doctype: una pagina
// HTML con un'icona SVG dentro non lo è.
function eSvg(b) {
  let t = b.toString('utf8', 0, Math.min(b.length, 4096)).replace(/^\uFEFF/, '');
  for (;;) {
    t = t.replace(/^\s+/, '');
    const preambolo = /^(<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)/i.exec(t);
    if (!preambolo) break;
    t = t.slice(preambolo[0].length);
  }
  return /^<svg[\s>]/i.test(t);
}

// Le politiche del Referer che il content script ha letto nella pagina: possono solo stringerlo.
function politicheDi(msg) {
  const p = msg && msg.politiche;
  return (Array.isArray(p) ? p : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 200)).slice(0, 4);
}

// I byte di un'immagine che la pagina mostra ma che il suo script non può leggere
// (altra origine): stessa strada di «Salva immagine come…», in un file temporaneo.
async function byteImmagineRemota({ sender, url, politiche, perUnSito = null }) {
  const fs = require('node:fs');
  const path = require('node:path');
  const { app } = require('electron');
  let tmp = '';
  let tipo = '';
  let troppo = false;
  try {
    await fetchToFile({
      sender, url, politiche, kind: 'image', perUnSito,
      onHeaders: ({ totalBytes, contentType }) => {
        if (totalBytes > MAX_BYTE_PROVENIENZA) { troppo = true; throw new Error('troppo grande'); }
        tipo = contentType;
        tmp = path.join(app.getPath('temp'), `filo-immagine-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        return tmp;
      },
      onProgress: (ricevuti) => { if (ricevuti > MAX_BYTE_PROVENIENZA) troppo = true; },
      shouldStop: () => troppo,
    });
    const byte = await fs.promises.readFile(tmp);
    if (byte.length > MAX_BYTE_PROVENIENZA) troppo = true;
    if (troppo) throw new Error('troppo grande');
    const tipoVero = tipoImmagine(byte);
    if (!tipoVero) return { ok: false, notImage: true, error: `non è un’immagine (${String(tipo || 'tipo ignoto').split(';')[0]})` };
    return { ok: true, dataUrl: `data:${tipoVero};base64,${byte.toString('base64')}` };
  } catch (e) {
    if (troppo) return { ok: false, tooBig: true, error: `immagine oltre ${MAX_BYTE_PROVENIENZA / (1024 * 1024)} MB` };
    return { ok: false, error: e?.message || 'immagine non scaricabile' };
  } finally {
    if (tmp) fs.promises.unlink(tmp).catch(() => {});
  }
}

function bytesDaDataUrl(dataUrl) {
  const m = /^data:[^,]*;base64,(.*)$/s.exec(String(dataUrl || ''));
  if (!m) return null;
  try {
    const b = Buffer.from(m[1], 'base64');
    return b.length ? b : null;
  } catch (_) { return null; }
}

const { scegliDestinazione } = require('../destinazioneFile');

module.exports = function register(on, ctx) {
  const { MSG, winOf, modelGate, controllaUscita: portaUscite, apriDaFilo, contattabilePrimaDelClic } = ctx;
  // Ogni blocco della porta si conta fra le uscite fermate (#1474), qualunque porta arrivi da ctx.
  const controllaUscita = require('../contatoriSicurezza').contaUscite(portaUscite);
  const ACTIONS = globalThis.SN_CONST.ACTIONS;
  const L0 = require('../feedbackL0').crea({
    gate: modelGate,
    azioni: ACTIONS,
    impostazioni: () => ctx.getEffectiveSettings(),
    segreti: async () => (typeof ctx.segretiCustoditi === 'function' ? ctx.segretiCustoditi() : []),
    redTeam: () => require('../redteamGate').visibile(),
  });
  require('../feedbackL0').usa(L0);

  // Titolo generato da un LLM economico: best-effort, si ripiega sulle prime parole del testo
  // — l'invio non deve MAI fallire per colpa del titolo.
  async function generateFeedbackName(text) {
    const fallback = globalThis.SN_FEEDBACK?.fallbackName?.(text) || '';
    // Il titolo va in bacheca (#3790): le email si tolgono prima dei tagli, nomi e numeri li lascia fuori il modello.
    const { redigiEmail } = globalThis.SN_PATHS_SAFETY;
    const t = redigiEmail(String(text || '')).trim();
    if (!t) return fallback;
    try {
      const messages = [{
        role: 'user',
        content: 'Genera un titolo brevissimo (2-6 parole, nella stessa lingua del testo) che riassuma questo feedback su un\'app. Il titolo sarà pubblico: non riportare nomi di persone, indirizzi email né numeri presi dal testo. Rispondi SOLO col titolo, senza virgolette e senza punto finale.\n\nFeedback:\n' + t.slice(0, 1500),
      }];
      const r = await Promise.race([
        modelGate.text({ action: ACTIONS.FEEDBACK_TITLE, messages }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout titolo (8s)')), 8000)),
      ]);
      const name = redigiEmail(String(r || '').trim().split('\n')[0])
        .replace(/^["'«\s]+|["'»\s.]+$/g, '')
        .slice(0, 120);
      return name || fallback;
    } catch (e) {
      console.warn('[Filo feedback] titolo LLM non disponibile:', e?.message || e);
      return fallback;
    }
  }

  on(MSG.CONTAGOCCE, async (_msg, sender) => Contagocce.scegli(sender));

  on(MSG.CAPTURE_VISIBLE_TAB, async (msg, sender) => {
    const wc = Foto.paginaDaFotografare(sender);
    if (!wc) return { ok: false, code: 'fuori_vista', error: 'la pagina non è in vista' };
    // Per un modello la foto è già coperta, e leggera (#1721): una che non si può coprire non parte, e `motivo` lo dice.
    // Lo screenshot del feedback (`perSegnalazione`) esce dal computer anche lui, a piena risoluzione (#2116), ma mostra i
    // riquadri di altri siti: lì spesso sta il difetto segnalato (#2116.3).
    if (msg && (msg.perModello || msg.perSegnalazione)) {
      const r = await (msg.perModello ? Foto.fotoPerModello(wc) : Foto.fotoPerSegnalazione(wc));
      if (!r.ok) {
        return r.code === 'vuota' ? { ok: false, code: 'vuota', error: 'la foto della pagina è vuota' }
          : { ok: false, code: 'coperture', motivo: r.code, error: Foto.perche(r.code) };
      }
      if (!msg.perModello) return { ok: true, dataUrl: r.img.toDataURL() };
      const dataUrl = Foto.fotoLeggera(r.img, Foto.fattoreDiScala(sender, require('electron').screen));
      return dataUrl ? { ok: true, dataUrl } : { ok: false, code: 'vuota', error: 'la foto della pagina è vuota' };
    }
    // Lo Screenshot: l'utente tiene la foto intera, il modello che sceglie il nome del file la copia coperta dello
    // stesso scatto, o niente.
    if (msg && msg.copiaPerModello) {
      const r = await Foto.fotoPerModello(wc);
      if (!r.piena) return { ok: false, code: 'vuota', error: 'la foto della pagina è vuota' };
      return { ok: true, dataUrl: r.piena.toDataURL(), perModello: r.ok ? r.img.toDataURL() : null };
    }
    const img = await Foto.fotoPiena(wc);
    if (!msg || msg.leggera !== true) return { ok: true, dataUrl: img.toDataURL() };
    const dataUrl = Foto.fotoLeggera(img, Foto.fattoreDiScala(sender, require('electron').screen));
    return dataUrl ? { ok: true, dataUrl } : { ok: false, code: 'vuota', error: 'la foto della pagina è vuota' };
  });

  // Vale solo la risposta del riquadro interrogato, una volta: chiunque altro scriva non cambia la foto.
  on(MSG.RIQUADRO_SEGRETI_QUI, async (msg, sender) => ({ ok: rispostaDalFrame(sender, msg) }));

  // "Salva immagine/video/audio come…" (#274, #400): i byte li scarica il main per conto della scheda (fetchToFile),
  // perché Chromium ignora `download` su un'altra origine e un download di Electron perde il Referer. Il trasferimento
  // sta nella barra degli scaricamenti come gli altri (#436) e l'utente sceglie dove salvare col dialogo nativo.
  const handleDownload = async (msg, sender) => {
    const chiesto = String(msg.url || '').trim();
    const file = /^https?:/i.test(chiesto) ? '' : require('../lettoreVideo').fileDellaScheda(sender);
    if (!file && !/^https?:/i.test(chiesto)) return { ok: false, error: 'URL non scaricabile' };
    const url = file ? require('../fileDelComputer').indirizzoDi(file) : chiesto;
    const kind = ['image', 'video', 'audio'].includes(msg.kind) ? msg.kind : 'image';
    const wc = sender && sender.wc;
    if (!wc || wc.isDestroyed?.()) return { ok: false, error: 'no sender' };
    const path = require('node:path');
    const fs = require('node:fs');
    const downloads = require('../downloads');
    const fallbackName = kind === 'video' ? 'video' : (kind === 'audio' ? 'audio' : 'immagine');

    const pickDestination = (filename) => scegliDestinazione(wc, sender, winOf, filename);

    let entry = null;        // voce nella barra scaricamenti
    let partPath = '';       // file che cresce mentre i byte arrivano
    let destPromise = null;  // scelta della destinazione (una volta sola)
    let askDest = null;      // come aprirla, quando serve
    let askTimer = null;
    // Il dialogo si apre alla prima delle due: trasferimento finito, o passato un attimo senza
    // che finisca. Così un file grosso non tiene ferma la connessione aspettando una risposta.
    const ASK_AFTER_MS = 1200;
    const ensureDest = () => {
      if (!destPromise && askDest) destPromise = askDest();
      return destPromise;
    };
    const dropPart = async () => {
      if (!partPath) return;
      try { await fs.promises.unlink(partPath); } catch (_) {}
    };

    let result = null;
    let downloadError = null;
    const politiche = politicheDi(msg);
    let contesto;
    try { contesto = contestoDi(sender); } catch (_) { return { ok: false, error: 'no sender' }; }
    // «Riprova» rifà la richiesta con lo stesso contesto (#1886.1); la sessione la sceglie lui.
    const daRifare = { ...contesto };
    delete daRifare.ses;
    const apriVoce = ({ filename = '', totalBytes = 0, servito = url } = {}) => {
      // Il nome dal server è dato ostile: la regola è quella dei download da link, e dialogo, file
      // parziale e voce nella barra mostrano lo stesso nome (#1510).
      const name = downloads.safeName(filename || filenameFromUrl(url) || fallbackName, fallbackName);
      // La voce nella barra in alto: percentuale, peso e "Annulla", gli
      // stessi di un download partito da un link.
      entry = downloads.beginManual({
        url, filename: name, totalBytes, scope: downloads.scopeOfWindow(sender.win), servedFrom: servito, webContents: wc,
        ...(file ? {} : { perConto: { ...daRifare, politiche, kind } }),
      });
      // #1311 — un programma passa dalla domanda di Filo PRIMA del dialogo di sistema, che non dice né cos'è né da dove arriva.
      const via = entry.permesso(name);
      // Il nome da proporre lo sa solo il server (Content-Disposition):
      // per questo la destinazione si chiede da qui in poi, mai prima.
      // Un no l'ha già chiuso la voce; un trasferimento caduto durante la domanda resta un errore, non un annullamento.
      askDest = () => via.then((si) => (si ? pickDestination(name).then((d) => {
        // Chi annulla il dialogo non vuole più il file: ferma anche i byte.
        if (d && (d.cancelled || d.error)) { try { entry.cancel(); } catch (_) {} }
        else entry.cartellaScelta(d);
        return d;
      }) : null));
      return name;
    };
    try {
      result = await fetchToFile({
        sender,
        contesto,
        url,
        file,
        politiche,
        kind,
        // Arrivati gli header sappiamo nome e peso: da qui in poi il
        // salvataggio non è più cieco.
        onHeaders: ({ filename, totalBytes, servito, etag, lastModified }) => {
          const name = apriVoce({ filename, totalBytes, servito });
          askTimer = setTimeout(ensureDest, ASK_AFTER_MS);
          // Il file parziale cresce nella cartella dove atterrerebbe un download
          // nativo: se la destinazione è lì (quasi sempre) la consegna finale è
          // una rinomina istantanea invece della copia di un filmato intero.
          partPath = entry.nuovoPezzo(name);
          if (!file) entry.pezzo(partPath, { etag, lastModified, totale: totalBytes });
          return partPath;
        },
        onProgress: (received, total) => { if (entry) entry.progress(received, total); },
        shouldStop: () => !!entry && entry.cancelled(),
      });
    } catch (e) {
      downloadError = e;
    }
    if (askTimer) { clearTimeout(askTimer); askTimer = null; }

    const attesa = downloadError && !file && !(entry && entry.cancelled()) ? passeggero(downloadError) : null;
    // Mai arrivati agli header: nessuna voce aperta, nessun file da ripulire.
    if (!entry && !attesa) return { ok: false, error: downloadError?.message || 'download fallito' };
    // #4307 — la riga aspetta la rete e finisce da sola, nel posto che l'utente sceglie adesso o ha già scelto.
    if (attesa) {
      if (!entry) apriVoce();
      const scelta = await ensureDest();
      if (entry.cancelled() || !scelta || !scelta.filePath) { if (!entry.cancelled()) entry.fail(); await dropPart(); return { ok: false, cancelled: true }; }
      if (await entry.permesso(path.basename(scelta.filePath))) entry.attende({ posto: scelta.filePath, ...attesa });
      else await dropPart();
      return { ok: false, annunciato: true };
    }
    entry.trasferito();
    const esito = (r) => ({ ...r, annunciato: entry.annunciato() });

    // Se il trasferimento è fallito NON chiediamo dove salvare: sarebbe un
    // dialogo per un file che non c'è. Se invece era già aperto lo si aspetta
    // (non c'è modo di richiuderlo da qui). La voce si chiude subito: una domanda
    // ancora aperta sul programma si ritira invece di aspettare per sempre.
    if (downloadError && !entry.cancelled()) entry.fail();
    if (!downloadError && !entry.cancelled()) ensureDest();
    const dest = destPromise ? await destPromise : null;
    const cancelled = entry.cancelled() || !!(dest && dest.cancelled);

    if (cancelled) { await dropPart(); return { ok: false, cancelled: true }; }
    if (downloadError) { entry.fail(); await dropPart(); return esito({ ok: false, error: downloadError.message || 'download fallito' }); }
    if (!dest || dest.error || !dest.filePath) {
      entry.fail(); await dropPart();
      return esito({ ok: false, error: (dest && dest.error) || 'destinazione non disponibile' });
    }
    // Conta il nome scelto nel dialogo: un nome da programma scritto lì chiede anche lui, e un sì già dato vale.
    if (!(await entry.permesso(path.basename(dest.filePath)))) { await dropPart(); return { ok: false, cancelled: true }; }

    try {
      await moveInto(result.partPath, dest.filePath);
    } catch (e) {
      entry.fail(); await dropPart();
      return esito({ ok: false, error: e?.message || 'scrittura fallita' });
    }
    await entry.done(dest.filePath);
    return esito({ ok: true, path: dest.filePath, filename: path.basename(dest.filePath) });
  };

  on(MSG.DOWNLOAD_IMAGE, handleDownload);
  on(MSG.DOWNLOAD_MEDIA, handleDownload);
  const TrascriviMedia = require('../trascriviMedia');
  on(MSG.TRASCRIVI_MEDIA_PREPARA, (msg, sender) => TrascriviMedia.prepara(msg, sender));

  // #1488 — un video in streaming non ha un file: lo salva yt-dlp dalla pagina. L'indirizzo è quello del riquadro
  // che chiede, o quello del video cliccato se è dello stesso sito; una build da negozio non ha la funzione
  // (funzioniBuild.js).
  const Streaming = require('../salvaVideoStreaming');
  setImmediate(() => { try { Streaming.pulisciAvanzi(); } catch (_) {} });
  on(MSG.SAVE_STREAMING_VIDEO, async (msg, sender) => {
    if (!require('../funzioniBuild').salvaVideoInStreaming) return { ok: false, spento: true };
    const wc = sender && sender.wc;
    if (!wc || wc.isDestroyed?.()) return { ok: false, error: 'no sender' };
    const url = Streaming.indirizzoPerScheda(sender, msg.indirizzo);
    if (!url) return { ok: false, motivo: 'sito', frase: Streaming.frase('sito') };
    return Streaming.salva({
      url,
      titolo: typeof msg.titolo === 'string' ? msg.titolo.slice(0, 400) : '',
      audio: msg.kind === 'audio',
      scope: require('../downloads').scopeOfWindow(sender.win),
      webContents: wc,
      scegli: (nome) => scegliDestinazione(wc, sender, winOf, nome),
      sposta: moveInto,
    });
  });
  require('../downloads').quandoRiprovaStreaming(({ id, url, filename, scope, sessione, paese, posto }) => {
    if (!require('../funzioniBuild').salvaVideoInStreaming) return;
    const audio = /\.(m4a|opus|mp3|ogg|weba)$/i.test(String(filename || ''));
    Streaming.salva({
      url, titolo: String(filename || '').replace(/\.[a-z0-9]{2,5}$/i, ''), audio, scope, riusa: id, sessione, paese,
      scegli: (nome) => (posto ? Promise.resolve({ filePath: posto }) : scegliDestinazione(null, null, winOf, nome)), sposta: moveInto,
    }).catch((e) => console.warn('[Filo video] «Riprova» non riuscito:', e?.message || e));
  });
  // #3076 — «Riprova» o «Ri-scarica» su una clip la ritagliano dal video, coi suoi tempi e il suo formato.
  require('../downloads').quandoRiprovaClip((o) => {
    require('../clipVideo').riprova(o).catch((e) => console.warn('[Filo video] «Riprova» della clip non riuscito:', e?.message || e));
  });

  // #711 — le etichette di origine di un'immagine, lette dai suoi byte. Nessun
  // gate d'origine: la risposta parla solo dei byte che il chiamante ha mandato.
  on(MSG.IMAGE_PROVENANCE, async (msg) => {
    const byte = bytesDaDataUrl(msg && msg.dataUrl);
    if (!byte) return { ok: false, error: 'immagine non leggibile' };
    if (byte.length > MAX_BYTE_PROVENIENZA) {
      return { ok: false, error: 'immagine troppo grande per il controllo delle etichette', tooBig: true };
    }
    const P = globalThis.SN_PROVENIENZA;
    if (!P) return { ok: false, error: 'controllo non disponibile' };
    try {
      const res = await require('../firmatariC2pa').analizzaImmagine(byte);
      const forte = res.prova === 'firmata' && (res.firmatario === 'riconosciuto' || res.firmatario === 'provvisorio');
      return { ok: true, frase: P.frase(res), forte, ...res };
    } catch (e) {
      return { ok: false, error: e?.message || 'controllo fallito' };
    }
  });

  on(MSG.IMAGE_COPIED, async (msg) => {
    const originale = bytesDaDataUrl(msg && msg.originale);
    const copia = bytesDaDataUrl(msg && msg.copia);
    if (!originale || !copia) return { ok: false, error: 'immagine non leggibile' };
    if (originale.length > MAX_BYTE_PROVENIENZA || copia.length > MAX_BYTE_PROVENIENZA) {
      return { ok: false, error: 'immagine troppo grande per il controllo delle etichette', tooBig: true };
    }
    let negliAppunti = null;
    try { negliAppunti = await require('../immagineAppunti').leggi({ max: MAX_BYTE_PROVENIENZA }); } catch (_) {}
    try {
      const ricordata = await require('../firmatariC2pa').ricordaCopia(originale, [copia, negliAppunti]);
      return { ok: true, ricordata };
    } catch (e) {
      return { ok: false, error: e?.message || 'controllo fallito' };
    }
  });

  // Per un sito le regole di perUnSitoDopoIlMenu; dalla pagina d'aiuto la domanda arriva da sola, il menu può arrivare
  // un attimo dopo la domanda: un no senza i diritti del menu si riprova quando il menu c'è (#589.1, #1527).
  on(MSG.IMAGE_BYTES, async (msg, sender, origin) => {
    const url = String((msg && msg.url) || '').trim();
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'URL non scaricabile' };
    const wc = sender && sender.wc;
    if (!wc || wc.isDestroyed?.()) return { ok: false, error: 'no sender' };
    const politiche = politicheDi(msg);
    if (!require('./origine').daUnSito(origin, sender)) return byteImmagineRemota({ sender, url, politiche });
    const A = require('../appuntiDaiSiti');
    const dalMenu = () => A.mittenteInVista(sender) && A.menuApertoQui(sender);
    const scarica = (menu) => byteImmagineRemota({ sender, url, politiche, perUnSito: perUnSitoDopoIlMenu(sender, menu) });
    if (dalMenu()) return scarica(true);
    const r = await scarica(false);
    if (r.ok || r.tooBig || r.notImage) return r;
    return (await A.menuEntro(sender, A.ATTESA_DEL_MENU_MS)) && dalMenu() ? scarica(true) : r;
  });
  // #1623.1 — un'immagine presa da una pagina e lasciata in una chat: per conto della scheda da cui è partita. Chiesta da
  // un sito (l'Aiuto dentro la pagina) vale la regola dei byte senza menu: per conto suo, niente cookie né rete di casa (#1822).
  on(MSG.IMMAGINE_TRASCINATA, async (msg, sender, origin) => {
    const url = String((msg && msg.url) || '').trim();
    const perUnSito = require('./origine').daUnSito(origin, sender) ? perUnSitoDopoIlMenu(sender, false) : null;
    return require('../../immagineTrascinata').scarica(url, sender, { perUnSito });
  });

  // `downloadURL` non dice da dove si arriva né il nome che la pagina dà al file: il clic sì, e certi siti danno il file
  // solo così. Il nome vale come per il clic, solo da una pagina della stessa origine del file.
  const salvaComeIlClic = (sender, url, msg) => {
    const P = require('../perContoDellaScheda');
    const pagina = P.paginaDi(sender);
    const politiche = [P.politicaDocumento(sender.wc.id, pagina), ...politicheDi(msg)];
    let stessa = false;
    try { stessa = new URL(pagina).origin === new URL(url).origin; } catch (_) {}
    DL().salvaDalMenu(sender.wc, url, {
      scope: ambito(sender),
      nome: stessa && typeof msg.nome === 'string' ? msg.nome.slice(0, 1000) : '',
      referer: (verso) => P.refererDiUnClic(pagina, verso, politiche),
    });
  };

  // "Salva file" su un link a un file (#410.2). A differenza di
  // DOWNLOAD_IMAGE/MEDIA (byte scaricati a mano nel main), qui facciamo partire
  // il download NATIVO della scheda: webContents.downloadURL emette
  // will-download sulla sessione della scheda, che services/downloads.js (#410.1)
  // già intercetta e segue. Risultato IDENTICO al clic sul link — avanzamento in
  // barra, salvataggio in cartella Download, toast finale, cronologia — così i
  // due cammini (menu e clic) producono lo stesso effetto visibile. Il nome-file
  // ostile del server è neutralizzato a valle da downloads.js (safeName), come
  // per il salvataggio immagini. Non serve il gate "solo superfici interne": far
  // partire uno scaricamento di un URL è esattamente ciò che il clic sul link fa
  // già, e non espone cronologia né percorsi su disco (quelli restano riservati).
  on(MSG.DOWNLOAD_LINK, async (msg, sender, origin) => {
    const url = String(msg.url || '').trim();
    if (!/^https?:/i.test(url)) return { ok: false, error: 'URL non scaricabile' };
    const wc = sender && sender.wc;
    if (!wc || wc.isDestroyed?.()) return { ok: false, error: 'no sender' };
    const scarica = () => {
      try {
        if (msg.diFilo) { require('../fogli').soloSalvare(url); wc.downloadURL(url); } else salvaComeIlClic(sender, url, msg);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e?.message || 'download non avviato' };
      }
    };
    // Scaricare un collegamento scritto da un modello lo chiede al suo sito: passa dalla porta delle uscite (#810).
    if (msg.diFilo) {
      const parole = (Array.isArray(msg.parole) ? msg.parole : []).filter((x) => typeof x === 'string').join('\n');
      let esito = { ok: false, error: 'download non avviato' };
      const avvisato = String(origin || '').startsWith('filo://');
      const r = await apriDaFilo(url, {
        wc, parole, avvisa: avvisato, tipo: 'SCARICA_COLLEGAMENTO', confermato: msg.confermato === true,
        proposta: avvisato && msg.proposta === true, apri: () => { esito = scarica(); },
      });
      if (r.aperto) return esito;
      // Un collegamento che al clic chiede l'OK lo chiede anche per scaricarlo: la pagina lo mostra e riprova.
      if (r.conferma) return { ok: false, conferma: r.conferma, parti: r.parti, avvisato };
      return { ok: false, error: 'segreto', frase: r.frase, avvisato };
    }
    return scarica();
  });

  // Senza gate un sito leggerebbe la cronologia degli scaricamenti (URL e percorsi con lo
  // username) o farebbe aprire un file scaricato. Confine: vedi handlers/origine.js.
  const DL = () => require('../downloads');
  const isFilo = (origin) => String(origin || '').startsWith('filo://');
  // `sender.isShell` copre le finestre interne senza URL filo://, fuori da isFilo.
  const internalOnly = (fn) => async (msg, sender, origin) => {
    if (!isFilo(origin) && !sender?.isShell) return { ok: false, error: 'forbidden' };
    return fn(msg, sender, origin);
  };
  // #588.2 — ogni finestra vede e comanda solo le voci del suo ambito: una
  // finestra incognito le sue, quella normale la cronologia.
  const ambito = (sender) => DL().scopeOfWindow(sender && sender.win);
  // Ogni azione su uno scaricamento si conta col luogo da cui arriva (#1470), mai col nome del file.
  const contata = (azione, fn) => async (msg, s, o) => {
    require('../contatoriFinestra').misura('download', luogoDownload(msg, s), azione, { incognito: !!ambito(s) });
    return fn(msg, s, o);
  };
  // L'elenco viaggia col suo numero (`rev`): la shell non lo lascia riscrivere un evento arrivato dopo la foto (#2307).
  on(MSG.DOWNLOADS_LIST, internalOnly(async (_m, s) => ({ ok: true, ...DL().elenco(ambito(s)) })));
  on(MSG.DOWNLOADS_CLEAR, internalOnly(contata('svuota', async (_m, s) => { DL().clearCompleted(ambito(s)); return { ok: true, ...DL().elenco(ambito(s)) }; })));
  on(MSG.DOWNLOAD_REMOVE, internalOnly(contata('rimuovi', async (msg, s) => { DL().remove(msg.id, ambito(s)); return { ok: true, ...DL().elenco(ambito(s)) }; })));
  on(MSG.DOWNLOAD_RIMETTI, internalOnly(async (msg, s) => DL().rimetti(msg.id, ambito(s))));
  // #588 — `confirmed` viaggia dalla superficie che ha MOSTRATO la conferma:
  // senza, il main risponde needsConfirm e non tocca shell.openPath. Il sì alla conferma è lo stesso gesto: non conta.
  on(MSG.DOWNLOAD_OPEN_FILE, internalOnly(async (msg, s) => {
    if (!msg.confirmed) require('../contatoriFinestra').misura('download', luogoDownload(msg, s), 'apri_file', { incognito: !!ambito(s) });
    const inScheda = (percorso) => {
      const schede = s.win && s.win._filoTabs;
      const Foto = require('../fotoFile');
      const id = schede && Foto.registra(percorso, { privata: !!ambito(s) });
      return !!id && !!schede.openTab(Foto.indirizzo(id), {});
    };
    return DL().openFile(msg.id, { confirmed: !!msg.confirmed, inScheda, win: winOf(s) }, ambito(s));
  }));
  on(MSG.DOWNLOAD_CONFIRM, internalOnly(async (msg, s) => DL().confirmDownload(msg.id, !!msg.allow, ambito(s))));
  on(MSG.DOWNLOAD_OPEN_FOLDER, internalOnly(contata('apri_cartella', async (msg, s) => DL().openFolder(msg.id, ambito(s)))));
  on(MSG.DOWNLOAD_CANCEL, internalOnly(contata('annulla', async (msg, s) => DL().cancel(msg.id, ambito(s)))));
  on(MSG.DOWNLOAD_PAUSE, internalOnly(contata('pausa', async (msg, s) => DL().pause(msg.id, ambito(s)))));
  on(MSG.DOWNLOAD_RESUME, internalOnly(contata('riprendi', async (msg, s) => DL().resume(msg.id, ambito(s)))));
  on(MSG.DOWNLOAD_RIPROVA, internalOnly(async (msg, s) => DL().riprova(msg.id, ambito(s))));
  on(MSG.DOWNLOAD_RIMEDIA, internalOnly(async (msg, s) => DL().rimedia(msg.id, ambito(s), winOf(s))));
  on(MSG.DOWNLOAD_RISCARICA,internalOnly(async (msg, s) => DL().riscarica(msg.id, ambito(s))));
  on(MSG.DOWNLOAD_TRASCINA, internalOnly(async (msg, s) => {
    if (!s || !s.wc || s.wc.isDestroyed?.()) return { ok: false, error: 'no sender' };
    return DL().trascina(s.wc, msg.id, ambito(s));
  }));
  // Chiudere la finestra lo decide solo la sua barra: una scheda interna non risponde per lei.
  on(MSG.DOWNLOAD_CHIUSURA, async (msg, s) => {
    if (!s || !s.isShell || !s.win) return { ok: false, error: 'forbidden' };
    return DL().rispondiChiusura(s.win, msg.scelta === 'annulla' ? 'annulla' : 'finire');
  });

  on(MSG.FEEDBACK_ANNOTATE, async (msg, sender) => {
    // Alla shell, così l'ombra dell'annotazione copre tutto Filo e non la sola area pagina.
    const win = winOf(sender);
    try { win?.webContents?.send('shell:feedback-dim', { on: !!msg.on }); } catch (_) {}
    return { ok: true };
  });

  on(MSG.FEEDBACK_CLEAR_DRAW, async (msg, sender) => {
    // I tratti sulla barra vivono nella shell: «Cancella disegno» deve togliere anche quelli.
    const win = winOf(sender);
    try { win?.webContents?.send('shell:feedback-clear-draw'); } catch (_) {}
    return { ok: true };
  });

  on(MSG.CAPTURE_FEEDBACK_TOPBAR, async (msg, sender) => {
    // Scatto annotato della SOLA barra in alto di Filo (shell): il box lo
    // impila sopra lo screenshot della pagina per ottenere un'immagine di
    // tutta l'app col disegno. I tratti sono già parte del DOM della shell
    // (canvas di disegno), quindi vengono catturati direttamente.
    const win = Foto.barraDaFotografare(sender);
    if (!win) return { ok: false, code: 'fuori_vista', error: 'la pagina non è in vista' };
    try {
      const barH = win._filoTabs.topChromeHeight();
      if (barH <= 0) return { ok: false, error: 'no topbar' };
      const img = await Foto.fotoDellaBarra(win, barH);
      return { ok: true, dataUrl: img.toDataURL(), barHeight: barH };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  });

  // «Invia» non aspetta la rete: il main consegna in background e ritenta. È idempotente lato
  // server e la coda è persistita: niente duplicati, e riparte al riavvio.
  const Outbox = globalThis.SN_FEEDBACK_OUTBOX;
  if (Outbox?.init) {
    Outbox.init({
      // Titolo breve generato al momento reale dell'invio (offline → fallback).
      prepare: (payload) => generateFeedbackName(payload?.text),
      // Allegato non caricato: il feedback è partito col resto, e quale file è saltato e perché lo dice la cornice della
      // finestra (#1667), dove resta finché non lo si chiude; il toast di una pagina lo vede solo quella a fuoco.
      onDone: (_item, result) => {
        // #678 — l'id resta scritto qui: è così che il popup delle ricompense
        // può chiedere LE PROPRIE schede invece di scaricare la bacheca intera
        // per cercarsi dentro. Best-effort: un registro mancato costa una
        // ricompensa in ritardo, non un feedback perso.
        try { globalThis.SN_FEEDBACK_MINE?.ricordaId?.(result?.id); } catch (_) {}
        Mittente.segno(result).then((mittente) => globalThis.SN_SEGNALAZIONI_MIE?.inviata?.(_item?.id, {
          feedbackId: result?.id,
          num: globalThis.SN_FEEDBACK?.formatNum?.(result?.seq, 0) || '',
          titolo: _item?.name || '',
          mittente,
        })).catch(() => {});
        const failed = Array.isArray(result?.failed) ? result.failed : [];
        if (!failed.length) return;
        const elenco = globalThis.SN_FEEDBACK?.fraseAllegatiSaltati?.(failed) || failed.map((f) => f?.name || 'allegato').join(', ');
        const testo = `Il tuo feedback è partito, ma senza ${failed.length === 1 ? 'un allegato' : `${failed.length} allegati`}: ${elenco}.`;
        avvisoQuandoPronta(testo, { chiave: `feedback-allegati-saltati-${String(_item?.id || '')}`, errore: 'allegati_non_caricati' });
      },
      // #602 — la coda rinuncia perché non si può cifrare. Chi ha mandato la
      // segnalazione ha già letto «inviato»: se non glielo diciamo, quella segnalazione sparisce e non lo sa nessuno. Il
      // motivo arriva già scritto per chi legge (dice cosa manca e che non è
      // partito niente).
      //
      // Non passa dagli avvisi delle pagine: quelli li mostra solo una pagina
      // web che in quel momento è davanti E a fuoco, quindi con Filo in
      // secondo piano, su una pagina interna o appena avviato non li vedeva
      // nessuno, e la segnalazione spariva in silenzio lo stesso. Va nella
      // cornice della finestra, dove resta finché non la si chiude.
      // Il riquadro aveva già svuotato il campo: il testo torna lì, e l'avviso dice dove ritrovarlo (#602.1).
      onGiveUp: (item, motivo) => {
        try { globalThis.SN_SEGNALAZIONI_MIE?.nonPartita?.(item?.id, motivo)?.catch?.(() => {}); } catch (_) {}
        const payload = item?.payload || {};
        Rimessa.rimetti(payload).catch((e) => console.warn('[Filo feedback] testo non rimesso nel riquadro:', e?.message || e));
        const dove = Rimessa.fraseRimessa(payload);
        return avvisoNellaFinestra(`${String(motivo || 'La tua segnalazione non è partita.')}${dove ? ` ${dove}` : ''}`, { errore: 'segnalazione_non_partita' });
      },
      // Dopo un mese di soli tentativi la coda rinuncia: nell'elenco locale non resta «in partenza».
      onScaduta: (item) => {
        try { globalThis.SN_SEGNALAZIONI_MIE?.nonPartita?.(item?.id, Rimessa.fraseScaduta())?.catch?.(() => {}); } catch (_) {}
        Rimessa.rimetti(item?.payload).catch((e) => console.warn('[Filo feedback] testo non rimesso nel riquadro:', e?.message || e));
        return avvisoNellaFinestra(Rimessa.fraseScaduta(item?.payload), { errore: 'segnalazione_non_partita' });
      },
      // Chiesto al momento della spedizione: fra l'accodamento e l'invio
      // possono passare ore (offline), e l'owner può aver chiuso la sessione.
      // '' = l'accesso non c'è; un errore con la sessione ancora aperta è la rete, e la coda riprova senza dire niente.
      tokenOwner: Mittente.tokenOwner,
      onAttesaOwner: (_item, perche) => avvisoNellaFinestra(
        perche === 'rifiutato'
          ? 'Il tuo feedback aspetta la tua firma da owner: il server non accetta il tuo accesso. Riparte quando rientri, o al prossimo avvio di Filo.'
          : 'Il tuo feedback aspetta il tuo accesso da owner: parte con la tua firma appena rientri.',
        { chiave: 'feedback-attesa-accesso-owner', tipo: 'segnalazione_in_attesa' },
      ),
      log: (...a) => { try { console.log('[Filo feedback]', ...a); } catch (_) {} },
    });
  }

  // Coda dei percorsi condivisi dell'Aiuto (#584). Ritarda apposta l'invio
  // perché l'ora in cui Firestore riceve un percorso è pubblica e, se fosse
  // quella della sessione, ricucirebbe i percorsi di una persona su domini
  // diversi. Qui si riprende quello che era rimasto in coda alla chiusura; a
  // raccolta spenta (#897) lo si butta senza spedirlo.
  //
  // L'identità va chiesta AL MOMENTO DELL'INVIO, non quando il percorso viene
  // raccolto: in mezzo passano ore e un token di allora sarebbe scaduto. Chi
  // sia, e perché il mittente resti anonimo lo stesso, sta in
  // src/main/auth/identita-invio.js.
  try {
    globalThis.SN_PATHS_COLLECTOR?.init?.({
      ottieniIdToken: identitaInvio.ottieniIdToken,
    });
  } catch (_) {}

  // Il primo tentativo di solito chiude in pochi secondi (titolo, allegati, scrittura): oltre, il riquadro si chiude
  // dicendo «in partenza» e la coda finisce da sola.
  const ATTESA_CONSEGNA_MS = 12000;
  // Un tetto alle riletture anticipate: oltre, si rilegge solo all'invio. Chi scrive davvero fa una pausa ogni tanto.
  const ANTICIPI_ORA = 120;
  let anticipi = [];
  on(MSG.FEEDBACK_L0_ANTICIPA, async (msg) => {
    const ora = Date.now();
    anticipi = anticipi.filter((t) => ora - t < 3600000);
    if (anticipi.length >= ANTICIPI_ORA) {
      console.warn('[Filo L0] riletture anticipate oltre', ANTICIPI_ORA, 'in un\'ora: si rilegge all\'invio');
      return { ok: true, partita: false };
    }
    const testo = String((msg && msg.testo) || '').trim();
    const partita = await L0.anticipa(testo);
    if (partita) anticipi.push(ora);
    return { ok: true, partita };
  });
  // L'anteprima di versione ed errori nel riquadro (#2117). Un riquadro dentro il documento di un sito (lo strato non
  // c'era) non ne riceve il testo: la pagina lo leggerebbe, e gli errori del main parlano anche delle altre schede.
  on(MSG.FEEDBACK_DIAGNOSI, async (msg, sender, origin) => {
    const d = await Diagnosi.componi({ wc: sender?.wc || null });
    const nelSito = require('./origine').daUnSito(origin, sender) && !sender?.strato;
    return { ok: true, versioni: d.versioni, errori: d.errori, testo: nelSito ? '' : d.testo };
  });
  // Il segno dell'installazione si crea solo qui: il riquadro del feedback non lo legge né lo scrive, in nessuna pagina.
  async function segnoDellInstallazione() {
    const S = globalThis.SN_STORAGE;
    let id = await S.getRaw('sn_feedback_client_id', null);
    if (typeof id !== 'string' || !id) {
      id = require('node:crypto').randomUUID();
      await S.setRaw('sn_feedback_client_id', id);
    }
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    let clientIdHash = '';
    try { if (H && H.hashClientId) clientIdHash = await H.hashClientId(id); } catch (_) {}
    return { clientId: id, clientIdHash };
  }

  // `senzaRiquadro`: la pagina se n'è andata fra «Invia» e la partenza (#1664.2). L'esito lo dice la finestra; se non
  // c'è una finestra a dirlo (Filo che si chiude) non parte niente, e il testo resta in bozza.
  on(MSG.SUBMIT_FEEDBACK, async (msg, sender, origin) => {
    const r = await mandaFeedback(msg, sender, origin);
    if (msg.senzaRiquadro && !r.ok && !r.detto) {
      avvisoNellaFinestra(r.cifratura ? r.error : 'Il tuo feedback non è partito: hai lasciato la pagina mentre preparavo gli allegati. Riapri il riquadro e rimettili.',
        { errore: 'segnalazione_non_partita' });
    }
    return r;
  });
  let inUscita = false;
  try { require('electron').app.on('before-quit', () => { inUscita = true; }); } catch (_) {}

  // La coda ha detto no mentre qualcuno aspettava: il riquadro, se c'è ancora, lo dice e resta aperto (niente voce «non
  // partita» nell'elenco); se la sua pagina non c'è più, lo dice la cornice.
  function nonParte(payload, riquadroVivo, motivo) {
    const id = String(payload.submissionId);
    try {
      const Mie = globalThis.SN_SEGNALAZIONI_MIE;
      (riquadroVivo ? Mie?.togli?.(id) : Mie?.nonPartita?.(id, motivo))?.catch?.(() => {});
    } catch (_) {}
    if (!riquadroVivo) avvisoNellaFinestra(motivo, { errore: 'segnalazione_non_partita' });
    return { ok: false, detto: true, frase: true, error: motivo };
  }

  async function mandaFeedback(msg, sender, origin) {
    try {
      if (!globalThis.SN_FEEDBACK?.submit) {
        throw new Error('SN_FEEDBACK non caricato nel main process');
      }
      if (!Outbox?.enqueue) {
        throw new Error('SN_FEEDBACK_OUTBOX non caricato nel main process');
      }
      // #602 — la cifratura si controlla PRIMA di accodare. La coda risponde
      // «ricevuto» appena il feedback è al sicuro sul disco e spedisce dopo:
      // se la cifratura non si potesse fare, chi manda avrebbe già letto
      // «grazie, inviato» e la segnalazione riproverebbe per giorni senza
      // partire mai. Qui invece la risposta è un no, con il motivo.
      const motivoCifratura = globalThis.SN_FEEDBACK.encryptionUnavailable?.() || '';
      if (motivoCifratura) {
        // `cifratura: true` dice al riquadro che questa frase è già la frase
        // per l'utente: non va incorniciata in un «Errore invio:».
        return {
          ok: false,
          cifratura: true,
          error: globalThis.SN_FEEDBACK.encryptionBlockedMessage(motivoCifratura),
        };
      }
      const payload = msg.payload || {};
      // Un sito non sceglie il segno (impostazioniPerOrigine.js); una pagina di Filo che non lo porta lo prende qui.
      if (require('./origine').daUnSito(origin, sender) || !payload.clientId) Object.assign(payload, await segnoDellInstallazione());
      // Versione ed errori li compone il main, con la pagina da cui parte (nello strato, quella sotto), mai il payload.
      // Si compongono mentre la voce è già salvata e trattenuta: la prima pulizia dei segreti chiede un paio di secondi.
      delete payload.diagnosi;
      const diagnosi = Diagnosi.componi({ wc: sender?.wc || null }).then((d) => d.testo, () => '');
      let allApertura = '';
      try { allApertura = (sender?.strato || sender?.wc)?.getURL?.() || ''; } catch (_) {}
      // Il mittente lo decide il main, non il payload: il content script non sa di essere dell'owner (#595).
      // Dal documento di un sito, senza lo strato di Filo, il gesto può essere della pagina (#3790): non fidato.
      let dallOwner = false;
      try {
        const nelSito = require('./origine').daUnSito(origin, sender) && !sender?.strato;
        const firmato = Mittente.firma(payload.clientId, { perConto: nelSito });
        payload.clientId = firmato.clientId;
        dallOwner = firmato.dallOwner;
      } catch (_) {}
      console.log('[Filo feedback] submit start', {
        textLen: (payload.text || '').length,
        images: (payload.images || []).length,
        url: payload.url,
      });
      // Un feedback che partirebbe vuoto non si accoda (#1667): il riquadro resta aperto e dice cosa non sale e perché.
      const saltati = globalThis.SN_FEEDBACK.vuotoInPartenza?.(payload);
      if (saltati) return { ok: false, frase: true, error: globalThis.SN_FEEDBACK.messaggioVuoto(saltati) };
      const manca = msg.senzaRiquadro ? Rimessa.fraseSenzaRiquadro(msg.senzaRiquadro) : '';
      if (msg.senzaRiquadro && (inUscita || (manca && !avvisoNellaFinestra(manca, { errore: 'allegati_non_caricati' })))) return { ok: false, detto: true };
      if (!payload.submissionId) payload.submissionId = globalThis.crypto?.randomUUID?.() || `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      // #986 — la copia per chi l'ha mandata nasce «in partenza» prima del primo tentativo, che la trova già scritta;
      // dall'incognito non nasce.
      try {
        const Mie = globalThis.SN_SEGNALAZIONI_MIE;
        if (Mie) await Mie.registra({ id: String(payload.submissionId), testo: payload.text, allegati: Mie.nomiAllegati(payload) });
      } catch (e) { console.warn('[Filo feedback] copia locale non scritta:', e?.message || e); }
      // Accoda (persistito) e prova subito. Il riquadro dice «inviato» solo se il primo tentativo consegna entro
      // l'attesa (#1667); altrimenti la coda finisce da sola e ritenta. Il titolo lo genera la coda all'invio.
      // Con la rilettura L0 (#1403) la voce aspetta salvata: se Filo si chiude intanto, parte al prossimo avvio.
      const chi = sender?.strato || sender?.wc;
      const vivo = () => {
        try { return !!(chi && !msg.senzaRiquadro && !chi.isDestroyed() && chi.getURL() === allApertura); } catch (_) { return false; }
      };
      let r;
      try {
        r = await Outbox.enqueue(payload, { dallOwner, attendiMs: ATTESA_CONSEGNA_MS, trattieni: true });
      } catch (e) {
        if (!e?.codaPiena) throw e;
        return nonParte(payload, vivo(), e.message);
      }
      await Rimessa.togliBozza(payload).catch(() => {});
      ctx.broadcastToTabs({ type: MSG.FEEDBACK_BOZZA_PARTITA, testo: String(payload.text || '').trim() },
        { incognito: require('../../shim/storage').inIncognito(), soloFrame: Rimessa.stessaBozza(payload.url) });
      let tentativo = r?.tentativo;
      if (r?.trattenuta) {
        const letto = msg.rileggi === true
          ? await L0.controlla({ testo: payload.text, immagini: (payload.images || []).map((i) => i && i.dataUrl), allegati: payload.files })
          : { stato: 'saltata' };
        if (letto.stato === 'trovato' && await Outbox.ritira(r.id)) {
          const id = String(payload.submissionId);
          // Il riquadro si riapre col testo intatto; senza riquadro la segnalazione resta fra le non partite, da rimandare.
          if (vivo()) {
            try { globalThis.SN_SEGNALAZIONI_MIE?.togli?.(id)?.catch?.(() => {}); } catch (_) {}
          } else {
            const perche = 'Il tuo feedback non è partito: prima di mandarlo ci ho visto qualcosa da ricontrollare.';
            try { globalThis.SN_SEGNALAZIONI_MIE?.nonPartita?.(id, perche)?.catch?.(() => {}); } catch (_) {}
            avvisoNellaFinestra(`${perche} `
              + 'Lo ritrovi in «Le tue segnalazioni», da dove puoi rimandarlo.', { errore: 'segnalazione_non_partita' });
          }
          return { ok: false, detto: true, rilettura: letto.esito };
        }
        const testoDiagnosi = await diagnosi;
        if (testoDiagnosi) await Outbox.completa(r.id, { diagnosi: testoDiagnosi });
        tentativo = Outbox.rilascia(r.id, { attendiMs: ATTESA_CONSEGNA_MS }).tentativo;
      }
      const esito = tentativo ? await tentativo : { esito: 'in_coda' };
      if (esito.esito === 'rinuncia') return nonParte(payload, vivo(), String(esito.motivo || 'Il tuo feedback non è partito.'));
      const consegnato = esito.esito === 'consegnato';
      return {
        ok: true, queued: !consegnato, consegnato, id: r?.id,
        ...(esito.saltati ? { saltati: esito.saltati } : {}), ...(esito.manutenzione ? { manutenzione: true } : {}),
      };
    } catch (e) {
      console.error('[Filo feedback] submit failed', e);
      return { ok: false, error: e?.message || String(e) };
    }
  }

  // Recap delle versioni saltate: si calcola qui, dove ci sono sia la versione dell'app sia le
  // note.
  function appVersion() {
    try { return require('electron').app.getVersion(); } catch (_) { return '0.0.0'; }
  }

  on(MSG.GET_UPDATE_RECAP, async (_msg, sender) => {
    const PN = globalThis.SN_PATCH_NOTES;
    const KEYS = globalThis.SN_CONST.STORAGE_KEYS;
    const current = appVersion();
    if (require('../../chiusuraPerAggiornare').riquadroDaRimandare(sender?.tab?.id)) return { ok: true, current, lastSeen: null, punti: [] };
    if (!PN || !globalThis.SN_STORAGE) return { ok: true, current, lastSeen: current, punti: [] };
    const lastSeen = await globalThis.SN_STORAGE.getRaw(KEYS.LAST_SEEN_VERSION, null);
    // Primo avvio: niente recap a sorpresa, ma la versione corrente si marca come vista, così il
    // prossimo aggiornamento parte pulito.
    if (!lastSeen) {
      await markUpdateSeen(current);
      return { ok: true, current, lastSeen: null, punti: [] };
    }
    // Dopo un riavvio del computer la home racconta quello: le novità aspettano la volta dopo (#4308).
    if (await require('../riavvioPc').appenaRiavviato()) return { ok: true, current, lastSeen, punti: [] };
    // Niente da raccontare: la versione NON passa per vista, o i punti delle notti saltate prima di un'uscita immediata
    // non li vedrebbe più nessuno (#4295).
    const { punti, mese } = PN.riquadro(lastSeen, current);
    return { ok: true, current, lastSeen, punti: punti.map((p) => p.testo), mese };
  });

  async function markUpdateSeen(version) {
    const KEYS = globalThis.SN_CONST.STORAGE_KEYS;
    try { await globalThis.SN_STORAGE.setRaw(KEYS.LAST_SEEN_VERSION, version); } catch (_) {}
  }

  on(MSG.MARK_UPDATE_SEEN, async () => {
    await markUpdateSeen(appVersion());
    return { ok: true };
  });

  // Le note sono pubbliche, ma a un sito non servono: la porta resta di Filo.
  on(MSG.NOVITA_ELENCO, require('./origine').soloFilo(async () => {
    const current = appVersion();
    const N = globalThis.SN_NOVITA;
    if (!N || !globalThis.SN_PATCH_NOTES) return { ok: false, error: 'note non caricate', current, versioni: [] };
    return { ok: true, current, versioni: N.uscite(null, current) };
  }));

  // L'anteprima di un link è una visita al suo sito: mai a un indirizzo che l'avviso giudica sospetto, mai a un sito della
  // lista dei bloccati, nemmeno a metà dei rinvii (#1307). Per il bloccato si dice chi lo ferma, e il menu lo scrive.
  function anteprimaFerma(url) {
    const b = siteBlock.shouldBlockNavigation(url);
    if (b.block) return { bloccato: b.reason, host: b.host };
    if (globalThis.SN_LINK_SOSPETTO.analizza(url).length) return { sospetto: true };
    return null;
  }

  // La destinazione sospetta di un rinvio arriva al menu come la lista nera (#1307.1): il menu ha giudicato solo il primo
  // indirizzo, e senza questi codici taceva sul sosia a cui il link porta davvero.
  function rinvioFermo(arrivo) {
    const ferma = anteprimaFerma(arrivo);
    if (!ferma || !ferma.sospetto) return ferma;
    let host = '';
    try { host = new URL(arrivo).hostname; } catch (_) { return ferma; }
    const { codici, grave } = globalThis.SN_LINK_SOSPETTO.esame(arrivo);
    const tutti = ['rinvio:' + host, ...codici];
    return { sospetto: true, grave, codici: tutti, avviso: globalThis.SN_LINK_SOSPETTO.avviso(tutti) };
  }

  on(MSG.LINK_FERMATO, async (msg) => anteprimaFerma(String((msg && msg.url) || '')) || {});

  on(MSG.LINK_ESAME, async (msg) => {
    const LS = globalThis.SN_LINK_SOSPETTO;
    const { codici, grave } = LS.esame(String((msg && msg.url) || ''));
    return { codici, grave, avviso: LS.avviso(codici) };
  });

  on('fetch_link_meta', async (msg, sender, origin) => {
    let rinvio = null;
    try {
      const url = String(msg.url || '');
      if (!url) return { ok: false, error: 'url mancante' };
      const ferma = anteprimaFerma(url);
      if (ferma) return { ok: false, ...ferma };
      // Leggere un collegamento per descriverlo lo chiede al suo sito: un segreto nell'indirizzo uscirebbe col solo tasto
      // destro (#810), e un collegamento che al clic chiede l'OK uscirebbe prima dell'OK (#1505). Fermato, la
      // spiegazione parte senza titolo e descrizione.
      const porta = await controllaUscita({ type: 'NAVIGA', url }, { sender });
      if (porta.blocca) return { ok: false, error: 'segreto' };
      const contattabile = await contattabilePrimaDelClic(url, {
        sender, porta, daFilo: isFilo(origin), proposta: msg.proposta === true, delSito: msg.delSito === true,
      });
      if (!contattabile) return { ok: false, error: 'da_confermare' };
      // Il tempo copre anche il corpo: un sito che lo manda a gocce non tiene aperto il menu in attesa.
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 4000);
      let html = '';
      try {
        // Esce come uscirebbe dalla scheda (proxy compreso) e mai verso la rete interna; senza cookie né Referer:
        // chi passa sopra un link non l'ha ancora aperto.
        const r = await perContoDellaScheda(sender, String(url), {
          signal: controller.signal, accetta: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          redirectAmmesso: (_da, prossimo) => !(rinvio = rinvioFermo(prossimo.href)),
        });
        const reader = r.body?.getReader?.();
        if (reader) {
          const dec = new TextDecoder('utf-8', { fatal: false });
          let total = 0;
          while (total < 65536) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            html += dec.decode(value, { stream: true });
            if (html.includes('</head>')) break;
          }
          try { reader.cancel(); } catch (_) {}
        }
      } finally {
        clearTimeout(t);
      }
      const pick = (re) => { const m = html.match(re); return m ? m[1].trim() : ''; };
      const ogTitle = pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
                      pick(/<title[^>]*>([^<]+)<\/title>/i);
      const ogDescription = pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
                            pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
      return { ok: true, ogTitle, ogDescription };
    } catch (e) {
      if (rinvio) return { ok: false, ...rinvio };
      return { ok: false, error: e.message || String(e) };
    }
  });
};

// La trascrizione di un audio della pagina (src/main/services/trascriviMedia.js) scarica come «Salva audio come».
module.exports.fetchToFile = fetchToFile;
module.exports.byteImmagineRemota = byteImmagineRemota;
module.exports.politicheDi = politicheDi;
