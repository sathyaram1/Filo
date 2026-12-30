// La trascrizione di un audio o di un video intero (#1815): dal tasto destro (#1660, in streaming nel riquadro della
// risposta) e dalla chat (#519, TRASCRIVI_MEDIA). Il media lo decodifica decodificaMedia.js; ogni pezzo va al modello della
// dettatura, con la sua politica.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
require('../../shared/dictationSegmenter.js');
require('../../shared/trascriviMedia.js');
const { MONDO: MONDO_CONTENT_SCRIPT } = require('../../preload/mondo-esente.js');
const { safeFetch, leggiTesto, conSegnale } = require('./safe-fetch');
const { sorveglia, INATTIVITA_MS } = require('./scaricoSorvegliato');
const Decodifica = require('./decodificaMedia');

const { entro } = Decodifica;
const T = globalThis.SN_TRASCRIVI_MEDIA;
const A = () =>globalThis.SN_CONST.ACTIONS;

// Due pezzi insieme dimezzano l'attesa senza costare di più (il modello si paga a secondo d'audio); dopo un «troppe
// richieste» si va avanti uno alla volta.
const PARALLELI = 2;
const RITENTA_429 = 3;
// Il riquadro chiede la sorgente subito dopo il clic: un'ora basta anche a uno strato freddo, e libera la memoria.
const SCADENZA_MS = 60 * 60 * 1000;
const IN_ATTESA_MAX = 4;
const RICORDATE_MAX = 5;
const HTML_MAX = 2 * 1024 * 1024;
// Il file più grande che si trascrive arriva in tre ore a 3,2 Mbit/s: oltre, chi manda sta gocciolando.
const SCARICO_MS = 3 * 60 * 60 * 1000;
const AVANZA_MS = 250;

// I siti che mandano il video a segmenti (o protetto): il file non esiste, e scaricare la pagina non lo dà.
const STREAMING = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|twitch\.tv|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|netflix\.com|primevideo\.com|disneyplus\.com|raiplay\.it|mediasetinfinity\.mediaset\.it|spotify\.com|dailymotion\.com|x\.com|twitter\.com)$/i;
const ESTENSIONE_MEDIA = /\.(mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|weba|webm|mp4|m4v|mov|mkv|3gp|amr)(?:$|[?#])/i;

const MEDIA = new Map();
const RICORDATE = new Map();
// Le trascrizioni fermate a metà, dall'impronta dell'audio: richieste di nuovo ripartono dal primo pezzo che manca, e
// quelli già pagati non tornano al modello.
const A_META = new Map();

const errore = (code, message) => T.errore(code, message);
const vietato = () => errore('VIETATO', 'Hai chiesto di non mandare questo audio ai modelli: aprilo in Filo e togli «Non mandare ai modelli» dal tasto destro sul titolo.');
const FERMATA = () => errore('ABORTED', 'Trascrizione fermata.');
const seFermata = (signal) => { if (signal && signal.aborted) throw FERMATA(); };
const comeRisposta = (e) => ({ ok: false, code: e.code || 'UNKNOWN', error: e.message || String(e) });

function pulisci() {
  const ora = Date.now();
  for (const [id, v] of MEDIA) if (v.scade < ora) MEDIA.delete(id);
}

// Dal content script: i byte di un blob: letto nella pagina, o l'indirizzo da scaricare per conto della scheda.
function prepara(msg, sender) {
  pulisci();
  const m = msg || {};
  let voce = null;
  if (typeof m.base64 === 'string' && m.base64) {
    const byte = Buffer.from(m.base64, 'base64');
    if (byte.length > T.MAX_BYTE_PAGINA) return comeRisposta(T.troppoGrande(byte.length, T.MAX_BYTE_PAGINA));
    if (byte.length) voce = { byte };
  } else if (/^https?:\/\//i.test(String(m.url || '').trim()) && sender && sender.wc) {
    voce = { url: String(m.url).trim(), politiche: require('./handlers/misc').politicheDi(m), sender };
  } else if (m.url && sender && sender.wc) {
    const file = require('./lettoreVideo').fileDellaScheda(sender);
    if (file) voce = { file, sender };
  } else if (m.streaming === true && sender && sender.wc) {
    const url = require('./salvaVideoStreaming').indirizzoPerScheda(sender, m.indirizzo);
    if (url) voce = { streaming: url, sender };
  }
  if (!voce) return comeRisposta(errore('MEDIA_ILLEGGIBILE', 'Questo audio non si può leggere: la pagina non dà il file.'));
  const id = crypto.randomBytes(16).toString('hex');
  let incognito = false;
  try { incognito = !!(sender && require('./handlersComuni').winOf(sender)?._filoTabs?.incognito); } catch (_) {}
  MEDIA.set(id, { ...voce, incognito, scade: Date.now() + SCADENZA_MS });
  while (MEDIA.size > IN_ATTESA_MAX) MEDIA.delete(MEDIA.keys().next().value);
  return { ok: true, id };
}

// Un video del computer: si legge dov'è. Di uno pesante, o in un formato che Chromium non legge, si prende solo l'audio.
const LETTI_DA_CHROMIUM = /\.(mp4|m4v|mov|webm|ogv)$/i;
async function byteDelFile(file, { signal = null, avanza = () => {} } = {}) {
  try {
    const { size } = await fs.promises.stat(file);
    const voce = size > T.MAX_BYTE || !LETTI_DA_CHROMIUM.test(file) ? await require('./lettoreVideo').soloLaVoce(file, { signal, avanza }) : null;
    seFermata(signal);
    if (voce) return voce;
    if (size > T.MAX_BYTE) throw T.troppoGrande(size);
    return await fs.promises.readFile(file);
  } catch (e) {
    seFermata(signal);
    if (e && e.code === 'MEDIA_TROPPO') throw e;
    throw errore('MEDIA_ILLEGGIBILE', 'Il file del video non si apre più: forse è stato spostato o cancellato.');
  }
}

// Dalla chat si legge solo il video aperto in una scheda (come una pagina del computer, #1905.3): aprirne uno che l'utente
// non ha nominato chiede già il suo OK. → { byte, da } o { esito }.
async function delVideoAperto(url, schede, signal) {
  const FD = require('./fileDelComputer');
  const percorso = FD.percorsoDi(url) || '';
  if (!globalThis.SN_LETTORE_VIDEO.eVideo(percorso) || !require('./pageRead').trovaScheda(url, (schede || []).filter((x) => x && x.file))) {
    return { esito: { errore: 'file', frase: 'Un file del computer si trascrive solo se è un video aperto in una scheda.', alternativa: 'Se è un video, aprilo con scheda(apri) e richiedi la trascrizione.' } };
  }
  await require('./chiamateModello').controllaTrascrizione();
  return { byte: await byteDelFile(percorso, { signal }), da: 'scheda' };
}

// Scaricato come «Salva audio come» (sessione della scheda, Referer ridotto), su un file temporaneo e col tetto.
// → { file, lunghezza }: il file lo cancella conDecodificatore.
async function byteDallaScheda({ sender, url, politiche, massimo = Infinity }, signal, avanza = null) {
  const { fetchToFile } = require('./handlers/misc');
  const tmp = fileTemporaneo();
  let troppo = 0;
  let tetto = Math.min(massimo, T.tettoByte('', url));
  const conta = scarico(avanza);
  try {
    const r = await fetchToFile({
      sender, url, politiche, kind: 'audio',
      onHeaders: ({ totalBytes, contentType, servito }) => {
        tetto = Math.min(massimo, T.tettoByte(contentType, servito || url));
        if (totalBytes > tetto) { troppo = totalBytes; throw new Error('annullato'); }
        return tmp;
      },
      onProgress: (ricevuti, totale) => { if (ricevuti > tetto) troppo = ricevuti; conta(ricevuti, totale); },
      shouldStop: () => troppo > 0,
      signal,
      totaleMs: SCARICO_MS,
    });
    return { file: tmp, lunghezza: r.receivedBytes };
  } catch (e) {
    fs.promises.unlink(tmp).catch(() => {});
    seFermata(signal);
    if (troppo) throw T.troppoGrande(troppo, tetto);
    if (e && e.message === 'timeout') throw errore('MEDIA_ILLEGGIBILE', 'L\'audio non si scarica: il sito ha smesso di mandarlo, o lo manda troppo piano.');
    throw errore('MEDIA_ILLEGGIBILE', `L'audio non si scarica (${(e && e.message) || 'errore'}): forse è protetto o la pagina non è più aperta.`);
  }
}

// Lo stesso scarico in memoria, per il lettore audio, che ne tiene una copia sua.
async function inMemoriaDallaScheda(richiesta) {
  const { file } = await byteDallaScheda({ ...richiesta, massimo: T.MAX_BYTE_PAGINA });
  try { return await fs.promises.readFile(file); } finally { fs.promises.unlink(file).catch(() => {}); }
}

// Il corpo di una risposta, fermandosi al tetto: chi lo supera riceve il numero, non un file a metà. → { file, lunghezza }
async function byteDellaRisposta(res, sorveglianza, { url = '', avanza = null } = {}) {
  const dichiarati = parseInt(res.headers.get('content-length'), 10) || 0;
  const tetto = T.tettoByte(res.headers.get('content-type'), res.url || url);
  if (dichiarati > tetto) {
    Promise.resolve().then(() => res.body?.cancel?.()).catch(() => {});
    throw T.troppoGrande(dichiarati, tetto);
  }
  const reader = res.body && res.body.getReader ? res.body.getReader() : null;
  if (!reader) return Buffer.alloc(0);
  const conta = scarico(avanza);
  const tmp = fileTemporaneo();
  const fh = await fs.promises.open(tmp, 'w');
  let tot = 0;
  let finita = false;
  try {
    for (;;) {
      const { done, value } = await sorveglianza.entro(reader.read());
      if (done) { finita = true; break; }
      sorveglianza.vivo();
      tot += value.length;
      if (tot > tetto) throw T.troppoGrande(tot, tetto);
      await fh.writeFile(value);
      conta(tot, dichiarati);
    }
  } finally {
    // Senza aspettarlo: un corpo che tace può tacere anche alla chiusura.
    if (!finita) Promise.resolve().then(() => reader.cancel()).catch(() => {});
    await fh.close().catch(() => {});
    if (!finita) fs.promises.unlink(tmp).catch(() => {});
  }
  return { file: tmp, lunghezza: tot };
}

// Da qui passa ogni audio che va a un modello: il divieto messo nel lettore (#3492) vale da ogni strada. A `lavoro` arriva
// anche `improntaLettore`, quella con cui il lettore riconosce l'audio.
async function conDecodificatore(preso, lavoro, signal = null) {
  let improntaLettore;
  try {
    seFermata(signal);
    const Lettore = require('./lettoreAudio');
    improntaLettore = Buffer.isBuffer(preso) ? Lettore.improntaDeiByte(preso) : Lettore.improntaDelFile(preso.file);
    if (Lettore.vietato(null, '', improntaLettore)) throw vietato();
  } catch (e) {
    if (preso.file) fs.promises.unlink(preso.file).catch(() => {});
    throw e;
  }
  return Decodifica.conDecodificatore(preso, (audio) => lavoro({ ...audio, improntaLettore }), signal);
}

const troppeRichieste = (e) => Number(e && e.status) === 429 || /\b429\b|rate.?limit|too many requests/i.test(String((e && e.message) || ''));
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// I pezzi al modello, al più PARALLELI insieme; il testo esce in ordine. Un errore ferma: quello già uscito resta.
// `inizi` (secondi di ogni pezzo): ogni pezzo porta il suo «[m:ss]», come i sottotitoli di YouTube, così chi legge
// sa dove cade una frase nel video (#3076: per tagliarne i momenti).
// `testi`: i pezzi già fatti da una fermata di prima, che non tornano al modello; qui si aggiungono i nuovi.
// `onAvanzamento(usciti)`: quanti pezzi di seguito dall'inizio sono pronti, e quindi fin dove si legge.
async function trascriviPezzi({ totale, pezzo, origin, signal, onAvanzamento, onTesto, inizi = null, testi = new Array(totale) }) {
  const Modello = require('./chiamateModello');
  const colTempo = (t, i) => (t && Array.isArray(inizi) ? `[${require('./trascrizioneYoutube').tempo((Number(inizi[i]) || 0) * 1000)}] ${t}` : t);
  let prossimo = 0;
  let usciti = 0;
  let paralleli = PARALLELI;
  let costEur = 0;
  let fermo = null;
  const consegna = () => {
    const prima = usciti;
    while (usciti < totale && testi[usciti] !== undefined) {
      try { if (onTesto) onTesto(colTempo(testi[usciti], usciti), usciti); } catch (_) {}
      usciti++;
    }
    if (usciti > prima || !usciti) { try { if (onAvanzamento) onAvanzamento(usciti); } catch (_) {} }
  };
  // Le chiamate in volo non superano `paralleli`, anche i tentativi dopo un 429: chi era già partito si mette in fila.
  let inVolo = 0;
  const inFila = [];
  const entra = async () => {
    while (inVolo >= paralleli) await new Promise((r) => inFila.push(r));
    inVolo++;
  };
  const esce = () => {
    inVolo--;
    const r = inFila.shift();
    if (r) r();
  };
  const uno = async (i) => {
    const audioBase64 = await pezzo(i);
    for (let tentativo = 0; ; tentativo++) {
      await entra();
      try {
        seFermata(signal);
        return await conSegnale(Modello.handleAIRequest({ action: A().TRANSCRIBE_AUDIO, payload: { audioBase64, format: 'wav' }, origin, signal }), signal);
      } catch (e) {
        if (!troppeRichieste(e) || tentativo >= RITENTA_429 || (signal && signal.aborted)) throw e;
        paralleli = 1;
      } finally {
        esce();
      }
      await conSegnale(pausa(2000 * (tentativo + 1)), signal);
    }
  };
  const lavoratore = async (k) => {
    while (!fermo && prossimo < totale && k < paralleli) {
      if (signal && signal.aborted) { fermo = FERMATA(); return; }
      const i = prossimo++;
      if (testi[i] !== undefined) continue;
      try {
        const r = await uno(i);
        testi[i] = String((r && r.text) || '').trim();
        costEur += Number(r && r.costEur) || 0;
        consegna();
      } catch (e) {
        fermo = fermo || (signal && signal.aborted ? FERMATA() : e);
      }
    }
  };
  consegna();
  await Promise.all(Array.from({ length: PARALLELI }, (_, k) => lavoratore(k)));
  if (fermo) throw fermo;
  return { testo: testi.map(colTempo).filter(Boolean).join('\n\n'), costEur };
}

// Un audio decodificato → il suo testo, ripartendo da dove si era fermato. `avanza({ secondi, durata, testo })`: fin dove
// si legge, quanto dura, e il pezzo di testo nuovo ('' se in quel tratto non parla nessuno).
async function trascriviAudio({ secondi, pezzi, inizi, impronta, pezzo }, { incognito = false, coiTempi = false, origin, signal, avanza, onPezzo = null }) {
  const chiave = `${incognito ? 'incognito' : 'normale'}|${impronta}`;
  const testi = A_META.get(chiave) || new Array(pezzi);
  // Rimessa in coda: a uscire è la più vecchia.
  A_META.delete(chiave);
  A_META.set(chiave, testi);
  while (A_META.size > RICORDATE_MAX) A_META.delete(A_META.keys().next().value);
  let nuovo = '';
  const r = await trascriviPezzi({
    totale: pezzi, pezzo, origin, signal, testi, inizi: coiTempi ? inizi : null,
    onTesto: (t, i) => {
      if (onPezzo) onPezzo(t, i);
      if (t) nuovo += nuovo ? `\n\n${t}` : t;
    },
    onAvanzamento: (usciti) => {
      const testo = nuovo;
      nuovo = '';
      avanza({ secondi: usciti >= pezzi ? secondi : inizi[usciti], durata: secondi, testo });
    },
  });
  A_META.delete(chiave);
  return r;
}

// Le ultime trascrizioni del riquadro, coi loro byte: «Apri nel lettore» porta con sé il testo già pagato (#3492).
const FATTE = new Map();
const FATTE_MAX = 2;
function tieni(id, v) {
  FATTE.set(id, { ...v, scade: Date.now() + SCADENZA_MS });
  while (FATTE.size > FATTE_MAX) FATTE.delete(FATTE.keys().next().value);
  return FATTE.get(id);
}
function fatta(id) {
  const v = FATTE.get(String(id || ''));
  return v && v.scade > Date.now() ? v : null;
}
// Il file temporaneo sparisce col decodificatore. Oltre il tetto del lettore resta solo il peso, per dire perché non si apre.
async function daTenere(preso) {
  if (Buffer.isBuffer(preso)) return { byte: preso };
  if (preso.lunghezza > T.MAX_BYTE_PAGINA) return { byte: null, peso: preso.lunghezza };
  return { byte: await fs.promises.readFile(preso.file).catch(() => null) };
}
const fattaDi = (byte) => [...FATTE.keys()].map(fatta).find((v) => v && v.byte && Buffer.from(v.byte).equals(byte)) || null;
function nomeDaUrl(url) {
  try { return ESTENSIONE_MEDIA.test(url) ? decodeURIComponent(new URL(url).pathname.split('/').pop()) : ''; } catch (_) { return ''; }
}

// Il riquadro della risposta: `meta` porta modello e avanzamento, `delta` il testo pezzo dopo pezzo.
async function inStreaming({ payload, origin, signal, onDelta, onMeta }) {
  const voce = MEDIA.get(String((payload && payload.mediaId) || ''));
  if (!voce) throw errore('MEDIA_SCADUTO', 'Questa trascrizione non è più disponibile: chiedi di nuovo «Trascrivi» sull\'audio.');
  const meta = (m) => { try { if (onMeta) onMeta(m); } catch (_) {} };
  // Fin dove si era arrivati: se il lavoro si ferma, il riquadro lo scrive al posto dell'avanzamento.
  let dove = null;
  try {
    const wc = voce.sender && voce.sender.wc && !voce.sender.wc.isDestroyed() ? voce.sender.wc : null;
    if (voce.url && require('./lettoreAudio').vietato(null, voce.url)) throw vietato();
    if (voce.streaming) {
      const s = await sottotitoli(voce.streaming, wc, signal);
      if (s) {
        if (s.testo && onDelta) onDelta(s.testo);
        MEDIA.delete(payload.mediaId);
        return { costEur: 0, fonte: s.fonte, vuota: !s.testo };
      }
    }
    const { model, provider } = await require('./chiamateModello').controllaTrascrizione();
    meta({ model, provider, avanzamento: { fase: 'leggo' } });
    const avanza = (a) => meta({ avanzamento: a });
    const preso = voce.byte || (voce.streaming
      ? await audioDalloStreaming(voce.streaming, { wc, signal, avanza })
      : await byteDallaScheda(voce, signal, avanza));
    avanza({ fase: 'leggo' });
    const fine = await conDecodificatore(preso, async (audio) => {
      let primo = true;
      // Un video resta video: nel lettore audio va solo ciò che era un audio.
      const fatta = voce.streaming ? null : tieni(payload.mediaId, { ...await daTenere(preso), totale: audio.pezzi, pezzi: [], nome: nomeDaUrl(voce.url) });
      const r = await trascriviAudio(audio, {
        incognito: voce.incognito, origin, signal,
        onPezzo: (testo, i) => { if (fatta) fatta.pezzi.push({ i, da: audio.inizi[i], a: i + 1 < audio.pezzi ? audio.inizi[i + 1] : audio.secondi, testo }); },
        avanza: ({ secondi, durata: lunga, testo }) => {
          if (testo && onDelta) { onDelta(primo ? testo : `\n\n${testo}`); primo = false; }
          dove = { fatti: durata(secondi), durata: durata(lunga), qualcosa: secondi > 0 };
          meta({ avanzamento: { fatti: dove.fatti, durata: dove.durata } });
        },
      });
      return { costEur: r.costEur, model, provider, vuota: !r.testo, secondi: audio.secondi };
    }, signal);
    MEDIA.delete(payload.mediaId);
    return fine;
  } catch (e) {
    // Dopo un errore l'audio resta pronto per «Riprendi»; a riquadro chiuso non serve più.
    if (signal && signal.aborted) MEDIA.delete(payload.mediaId);
    voce.scade = Date.now() + SCADENZA_MS;
    if (!signal || !signal.aborted) meta({ avanzamento: { fermata: true, ...(dove && dove.qualcosa ? { fatti: dove.fatti, durata: dove.durata } : {}) } });
    throw e;
  }
  const { model, provider } = await require('./chiamateModello').controllaTrascrizione();
  meta({ model, provider, avanzamento: { fase: 'leggo' } });
  const byte = voce.byte || (voce.streaming
    ? await audioDalloStreaming(voce.streaming, { wc, signal, avanza: (a) => meta({ avanzamento: a }) })
    : voce.file ? await byteDelFile(voce.file, { signal, avanza: (a) => meta({ avanzamento: a }) }) : await byteDallaScheda(voce, signal));
  return conDecodificatore(byte, async ({ secondi, pezzi, pezzo }) => {
    const lunga = durata(secondi);
    meta({ avanzamento: { fatti: 0, totale: pezzi, durata: lunga } });
    let primo = true;
    const r = await trascriviPezzi({
      totale: pezzi, pezzo, origin, signal,
      onAvanzamento: (fatti, totale) => meta({ avanzamento: { fatti, totale, durata: lunga } }),
      onTesto: (t) => {
        if (!t || !onDelta) return;
        onDelta(primo ? t : `\n\n${t}`);
        primo = false;
      },
    });
    return { costEur: r.costEur, model, provider, vuota: !r.testo, secondi };
  }, signal);
}

// ── La chat (#519) ───────────────────────────────────────────────────────────

// Iniettabili nelle prove: lo scaricatore vero rifiuta gli indirizzi della rete locale, compreso il mini server; yt-dlp
// vero non gira nelle prove.
const _dip = {
  scarica: safeFetch,
  inattivitaMs: INATTIVITA_MS,
  totaleMs: SCARICO_MS,
  audioInStreaming: (o) => require('./salvaVideoStreaming').audioDaTrascrivere(o),
};

// Un video in streaming non ha un file (#1815). Su YouTube ci sono i sottotitoli della pagina, gratis e subito: dalla
// scheda coi suoi accessi, o dalla rete. → { testo, fonte } o null se non ci sono.
async function sottotitoli(url, wc = null, signal = null) {
  const Yt = require('./trascrizioneYoutube');
  if (!Yt.idVideo(url)) return null;
  // Le stesse intestazioni da browser della lettura della pagina: YouTube risponde ai due allo stesso modo.
  const fermabile = (o) => (signal ? { ...o, signal: o && o.signal ? AbortSignal.any([o.signal, signal]) : signal } : o);
  const scaricaGet = Yt.scaricatoreRete((u, o) => _dip.scarica(u, fermabile(o)), { headers: require('./pageRead').intestazioni() });
  let e = null;
  try { e = await conSegnale(wc ? Yt.perScheda(wc, url, { scaricaRete: scaricaGet }) : Yt.dallaRete(url, scaricaGet), signal); } catch (_) { e = null; }
  seFermata(signal);
  return e && e.stato === 'ok' ? { testo: String(e.testo || ''), fonte: Yt.comeTrascrizione(e) } : null;
}

// Altrove l'audio lo prende yt-dlp, come «Salva audio come…». Se non si può, l'errore dice perché e cosa fare.
async function audioDalloStreaming(url, { wc = null, signal = null, avanza = () => {} } = {}) {
  let r;
  try { r = await conSegnale(_dip.audioInStreaming({ url, webContents: wc, signal, avanza }), signal); } catch (e) { seFermata(signal); throw e; }
  if (r && r.byte) {
    if (r.byte.length > T.MAX_BYTE_INTERO) throw T.troppoGrande(r.byte.length, T.MAX_BYTE_INTERO);
    return r.byte;
  }
  if (r && r.annullato) throw FERMATA();
  const motivo = (r && r.motivo) || 'generico';
  // Il dettaglio resta nel log come per «Salva video come…»: senza, il perché vero di un fallimento si perdeva (#3076).
  if (r && r.dettaglio) console.warn('[Filo video] audio da trascrivere non preso:', motivo, String(r.dettaglio).slice(0, 400));
  const perche = motivo === 'spento'
    ? 'Questo video arriva a segmenti, e in questa versione di Filo il suo audio non si può prendere.'
    : `Non ho potuto prendere l'audio di questo video.${motivo === 'generico' ? '' : ` ${require('./salvaVideoStreaming').frase(motivo)}.`}`;
  const e = errore('MEDIA_STREAMING', `${perche} Se la pagina ha sottotitoli o una trascrizione scritta, chiedi a Filo di leggerla.`);
  e.perche = perche;
  e.causa = require('./ytdlp').causaBreve(r && r.dettaglio);
  throw e;
}

function durata(s) {
  const t = Math.round(Number(s) || 0);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// Un video in streaming per la chat: i sottotitoli di YouTube, o l'audio da yt-dlp; se non si può, il perché e
// l'alternativa per il modello.
async function dalloStreamingPerLaChat(url, wc = null, signal = null, avanza = undefined) {
  const s = await sottotitoli(url, wc, signal);
  if (s) return { sottotitoli: s };
  await require('./chiamateModello').controllaTrascrizione();
  try {
    return { byte: await audioDalloStreaming(url, { wc, signal, avanza }), da: wc ? 'scheda' : 'indirizzo' };
  } catch (e) {
    if (!e || e.code !== 'MEDIA_STREAMING') throw e;
    return {
      esito: {
        errore: 'streaming',
        frase: `${url} arriva in streaming a segmenti. ${e.perche || e.message}`,
        ...(e.causa ? { causa: e.causa } : {}),
        alternativa: 'Se la pagina ha sottotitoli o una trascrizione scritta, web(leggi) la può leggere: proponilo all\'utente.',
      },
    };
  }
}

const PERICOLOSO = (url, p) => ({
  errore: 'pericoloso',
  frase: `${url} è su un sito segnalato come pericoloso${p.motivo ? ` (${p.motivo})` : ''}: non l'ho scaricato.`,
});

const NON_MEDIA = (url) => ({
  errore: 'non_media',
  frase: `${url} non è un audio o un video, e la pagina non ne contiene uno che si possa scaricare.`,
  alternativa: 'Se l\'utente intendeva il testo della pagina, web(leggi) lo legge.',
});

// Il primo audio o video diretto che una pagina dichiara (og:audio/og:video, <audio>, <video>, <source>).
function mediaNellaPagina(html, base) {
  const trovati = [];
  const meta = /<meta\b[^>]*(?:property|name)\s*=\s*["'](?:og:(?:audio|video)(?::(?:url|secure_url))?|twitter:player:stream)["'][^>]*>/gi;
  for (const m of String(html).matchAll(meta)) {
    const c = /\bcontent\s*=\s*["']([^"']+)["']/i.exec(m[0]);
    if (c) trovati.push(c[1]);
  }
  for (const m of String(html).matchAll(/<(?:audio|video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) trovati.push(m[1]);
  for (const t of trovati) {
    try {
      const u = new URL(t.replace(/&amp;/g, '&'), base);
      if (/^https?:$/.test(u.protocol) && !/\.(m3u8|mpd)(?:$|[?#])/i.test(u.pathname)) return u.href;
    } catch (_) {}
  }
  return '';
}

// La scheda aperta su quell'indirizzo, con la regola della lettura delle pagine: le schede sono quelle che la finestra di
// chi chiede può leggere (mai l'incognito per una normale, né il contrario), e lo stesso indirizzo a meno di www.
// Le schede di un file del computer restano fuori (#1905.3): la loro pagina non legge i propri file.
function schedaConIndirizzo(url, schede) {
  const s = require('./pageRead').trovaScheda(url, (schede || []).filter((x) => x && !x.file));
  if (!s || !s.wc || s.wc.isDestroyed()) return null;
  const { BrowserWindow } = require('electron');
  const win = BrowserWindow.getAllWindows().find((w) => (w._filoTabs?.tabs || []).some((t) => t && t.view && t.view.webContents === s.wc));
  return win ? { wc: s.wc, win } : null;
}

// Il media della scheda: quello che suona, o il più lungo; i byte di un blob: li legge la pagina, un indirizzo il main.
const CODICE_SCHEDA = `(async () => {
  const els = Array.from(document.querySelectorAll('video, audio')).filter((e) => e.currentSrc || e.src || e.querySelector('source[src]'));
  if (!els.length) return null;
  const peso = (e) => (e.paused ? 0 : 1e12) + (isFinite(e.duration) ? e.duration * 1000 : 0) + e.clientWidth * e.clientHeight;
  const el = els.sort((a, b) => peso(b) - peso(a))[0];
  const src = el.currentSrc || el.src || el.querySelector('source[src]').src;
  if (/^https?:/i.test(src)) return { src };
  try {
    const r = await fetch(src);
    const b = new Uint8Array(await r.arrayBuffer());
    if (b.length > ${T.MAX_BYTE_PAGINA}) return { troppo: b.length };
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return { base64: btoa(s), sorgente: src };
  } catch (_) { return { streaming: true }; }
})()`;

// Il vocale di un lettore disegnato dal sito (WhatsApp Web) non sta nel documento: lo conosce solo il mondo dei content
// script, con la regola su quale e su quando cedere al documento (perLaChat di trascriviMediaPagina.js).
async function vocaleDellaScheda(wc, quale, signal = null) {
  // Senza un modello che trascriva il vocale non si fa partire: il sito lo segnerebbe come ascoltato per niente.
  const premi = await require('./chiamateModello').controllaTrascrizione().then(() => true, () => false);
  seFermata(signal);
  const codice = `globalThis.SN_ACTIONS ? SN_ACTIONS.vocaleDellaScheda(${JSON.stringify({ quale, premi, max: T.MAX_BYTE_PAGINA })}) : null`;
  try {
    return await require('./pageRead').conMisuraVera(wc, () => entro(
      wc.executeJavaScriptInIsolatedWorld(MONDO_CONTENT_SCRIPT, [{ code: codice }]), 120000, 'La pagina non ha dato il vocale in tempo.', signal));
  } catch (_) { return null; }
}

const VOCALE_PERSO = (url) => ({
  errore: 'vocale',
  frase: `Nella scheda ${url} c'è un vocale, ma il sito non ne ha dato il file.`,
  alternativa: 'L\'utente può farlo partire lui una volta e richiederlo.',
});

const VOCALE_MANCANTE = (quale, totale) => ({
  errore: 'vocale',
  frase: `Nella scheda si vedono ${totale} vocali: il numero ${quale} dal basso non c'è. Quelli più vecchi compaiono scorrendo la conversazione.`,
});

// → { byte, da, media?, sorgente?, vocale? } | { sottotitoli, da } | { esito } (il perché per il modello) | { gia: true }.
// `analizza`: il rilevatore della finestra di chi chiede, che ferma i siti pericolosi come la lettura delle pagine.
// `sorgenteNota`: il media già trascritto di questa scheda; se è ancora lui, non si riscarica.
async function byteDellIndirizzo(url, schede, analizza, { quale = 0, sorgenteNota = '', signal = null, avanza = undefined } = {}) {
  const PageRead = require('./pageRead');
  if (globalThis.SN_URL_NAV?.fileDiQuestoComputer?.(url)) return delVideoAperto(url, schede, signal);
  const fermo =(u) => { const p = PageRead.pericoloso(u, analizza); return p ? { esito: PERICOLOSO(u, p) } : null; };
  const subito = fermo(url);
  if (subito) return subito;
  const controlla = () => require('./chiamateModello').controllaTrascrizione();
  const aperta = schedaConIndirizzo(url, schede);
  // Una scheda che risponde senza media si tratta come l'indirizzo: forse è un file servito da una pagina che lo mostra.
  let perso = false;
  const niente = (e) => ({ esito: perso ? VOCALE_PERSO(url) : e });
  if (aperta) {
    const { wc } = aperta;
    let r = await vocaleDellaScheda(wc, quale, signal);
    seFermata(signal);
    if (r && r.mancano) return { esito: VOCALE_MANCANTE(quale, r.totale) };
    if (r && r.perso) { await controlla(); perso = true; r = null; }
    if (!r) {
      try { r = await entro(wc.executeJavaScriptInIsolatedWorld(1837, [{ code: CODICE_SCHEDA }]), 120000, 'La pagina non ha dato l\'audio in tempo.', signal); } catch (_) { r = null; }
      seFermata(signal);
    }
    if (r && r.streaming) return dalloStreamingPerLaChat(url, wc, signal, avanza);
    if (r && r.troppo) throw T.troppoGrande(r.troppo, T.MAX_BYTE_PAGINA);
    if (r && (r.base64 || r.src)) {
      const sorgente = r.sorgente || r.src;
      const preso = { da: 'scheda', sorgente, ...(r.vocale ? { vocale: r.vocale } : {}) };
      if (sorgente === sorgenteNota) return { ...preso, gia: true };
      await controlla();
      if (r.base64) return { ...preso, byte: Buffer.from(r.base64, 'base64') };
      return { ...preso, byte: await byteDallaScheda({ sender: { wc, url: wc.getURL(), win: aperta.win }, url: r.src, politiche: [] }, signal, avanza) };
    }
  }
  let host = '';
  try { host = new URL(url).hostname; } catch (_) { return { esito: { errore: 'indirizzo', frase: `«${url}» non è un indirizzo web.` } }; }
  // La pagina di un sito di video non dà il file: si va dritti ai sottotitoli o a yt-dlp.
  if (STREAMING.test(host) && !ESTENSIONE_MEDIA.test(url)) return dalloStreamingPerLaChat(url, null, signal, avanza);
  await controlla();
  const { inattivitaMs, totaleMs } = _dip;
  const sorveglianza = sorveglia({ signal, inattivitaMs, totaleMs });
  try {
    return await dallaRete(url, fermo, sorveglianza, niente, avanza);
  } catch (e) {
    seFermata(signal);
    const frase = {
      inattivo: `${url} ha smesso di mandare il file: per ${quanto(inattivitaMs)} non è arrivato niente.`,
      troppo_lento: `${url} manda il file troppo piano: dopo ${quanto(totaleMs)} non era ancora arrivato tutto.`,
    }[sorveglianza.motivo()];
    if (!frase) throw e;
    return niente({ errore: 'scaricamento', frase });
  } finally {
    sorveglianza.chiudi();
  }
}

const quanto = (ms) => (ms >= 60000 ? `${Math.round(ms / 60000)} minuti` : `${Math.round(ms / 1000)} secondi`);

async function dallaRete(url, fermo, sorveglianza, niente, avanza) {
  const scarica = (u) => sorveglianza.entro(_dip.scarica(u, { headers: { accept: 'audio/*,video/*,*/*;q=0.8' }, signal: sorveglianza.signal }));
  let res;
  try { res = await scarica(url); } catch (e) {
    if (sorveglianza.motivo()) throw e;
    return niente({ errore: 'scaricamento', frase: `${url} non si scarica (${(e && e.message) || 'errore di rete'}).` });
  }
  sorveglianza.vivo();
  const chiudi = async (r) => { try { await sorveglianza.entro(Promise.resolve(r?.body?.cancel?.())); } catch (_) {} };
  if (!res.ok) {
    await chiudi(res);
    return niente({ errore: 'scaricamento', frase: `${url} risponde ${res.status}: il file non si scarica.` });
  }
  // Un rimando può portare altrove: il sito d'arrivo passa dallo stesso controllo.
  const arrivo = res.url && res.url !== url ? fermo(res.url) : null;
  if (arrivo) { await chiudi(res); return arrivo; }
  const tipo = String(res.headers.get('content-type') || '').toLowerCase();
  const media = /^(audio|video)\//.test(tipo) || /^application\/(ogg|octet-stream)/.test(tipo) || (!tipo && ESTENSIONE_MEDIA.test(url));
  if (media) return { byte: await byteDellaRisposta(res, sorveglianza, { url, avanza }), da: 'indirizzo' };
  if (/html|xml/.test(tipo)) {
    const { testo } = await leggiTesto(res, HTML_MAX, { sorveglianza });
    const dentro = mediaNellaPagina(testo, res.url || url);
    if (dentro && dentro !== url) {
      const nascosto = fermo(dentro);
      if (nascosto) return nascosto;
      let r2;
      try { r2 = await scarica(dentro); } catch (e) { if (sorveglianza.motivo()) throw e; r2 = null; }
      const altrove = r2 && r2.ok && r2.url && r2.url !== dentro ? fermo(r2.url) : null;
      if (altrove) { await chiudi(r2); return altrove; }
      if (r2 && r2.ok) return { byte: await byteDellaRisposta(r2, sorveglianza, { url: dentro, avanza }), da: 'pagina', media: dentro };
      await chiudi(r2);
    }
    return niente(NON_MEDIA(url));
  }
  await chiudi(res);
  return niente(NON_MEDIA(url));
}

async function trascriviIndirizzo(url, { origin, schede = [], incognito = false, analizza = null, quale = 0, nota = null, signal = null, avanza = () => {} } = {}) {
  seFermata(signal);
  const preso = await byteDellIndirizzo(url, schede, analizza, { quale, sorgenteNota: nota ? nota.sorgente : '', signal, avanza });
  if (preso.esito) return preso.esito;
  if (preso.gia) return { ...nota, ...(preso.vocale ? { vocale: preso.vocale } : {}) };
  if (preso.sottotitoli) return { testo: preso.sottotitoli.testo, secondi: 0, pezzi: 0, da: 'sottotitoli', fonte: preso.sottotitoli.fonte };
  // Di un audio di tre ore la decodifica dura mezzo minuto: senza, resterebbe scritto lo scarico.
  avanza({ fase: 'leggo' });
  return conDecodificatore(preso.byte, async (audio) => {
    const r = await trascriviAudio(audio, { incognito, coiTempi: true, origin, signal, avanza });
    return {
      testo: r.testo, secondi: audio.secondi, pezzi: audio.pezzi, da: preso.da, impronta: audio.improntaLettore,
      ...(preso.media ? { media: preso.media } : {}),
      ...(preso.sorgente ? { sorgente: preso.sorgente } : {}),
      ...(preso.vocale ? { vocale: preso.vocale } : {}),
    };
  }, signal);
}

// L'esito di una trascrizione che non è arrivata in fondo: il perché e, se qualche pezzo c'era, il testo e fin dove arriva.
function interrotta(url, e, stato) {
  const ferma = e.code === 'ABORTED';
  const E = globalThis.SN_CHAT_ERRORS;
  const motivo = ferma ? '' : String((E && E.friendly(e)) || e.message || '').trim();
  return {
    errore: e.code || 'trascrizione',
    frase: ferma ? e.message : motivo || 'La trascrizione non è riuscita.',
    // Vietato mentre si trascriveva: nemmeno la parte già scritta torna al modello.
    ...(stato.secondi > 0 && e.code !== 'VIETATO' ? {
      trascritto: url, fermata: durata(stato.secondi), durata: durata(stato.durata), motivo, trascrizione: stato.testo,
    } : {}),
  };
}

// L'azione TRASCRIVI_MEDIA: { url, vocale, da } → l'esito per il modello. Il testo lungo torna a tratti, come una pagina.
// `schede`: quelle che la finestra di chi chiede può leggere; una trascrizione fatta in incognito non torna a una normale.
// `avanzamento(dettaglio, testo)`: a che punto è, a parole, e il testo appena arrivato.
async function perLaChat({ url, da = 0, vocale = 0, origin = '', schede = [], incognito = false, analizza = null, signal = null, avanzamento = null }) {
  const indirizzo = String(url || '').trim();
  if (!indirizzo) return { executed: false, kept: true, output: { errore: 'indirizzo', frase: 'Manca l\'indirizzo dell\'audio o del video da trascrivere.' } };
  const quale = Math.max(0, Math.trunc(Number(vocale)) || 0);
  const chiave = `${incognito ? 'incognito' : 'normale'}|${quale}|${indirizzo}`;
  let r = RICORDATE.get(chiave);
  // L'indirizzo di WhatsApp Web è sempre lo stesso e il vocale no: a una domanda nuova la scheda si riguarda.
  const daRivedere = !!(r && r.sorgente && !(Number(da) > 0) && schedaConIndirizzo(indirizzo, schede));
  // Il divieto messo dopo una trascrizione vale anche per il testo che Filo ricorda.
  const proibito = (impronta) => require('./lettoreAudio').vietato(null, indirizzo, impronta);
  const fermo = proibito(!daRivedere && r && r.impronta);
  if (!r || daRivedere || fermo) {
    // Qui e non nell'errore: lo Stop chiude l'azione subito, senza aspettare chi stava lavorando.
    const stato = { secondi: 0, durata: 0, testo: '' };
    const dillo = (dettaglio, testo = '') => { try { if (avanzamento && !(signal && signal.aborted)) avanzamento(dettaglio, testo); } catch (_) {} };
    const avanza = (a) => {
      if (signal && signal.aborted) return;
      if (a.fase) {
        if (a.fase === 'scarico') dillo(a.totale > 0 ? `scarico il file, ${Math.min(100, Math.floor((a.ricevuti / a.totale) * 100))}%` : 'scarico il file');
        else if (a.fase === 'leggo') dillo('preparo l\'audio');
        return;
      }
      stato.secondi = a.secondi;
      stato.durata = a.durata;
      const nuovo = a.testo ? (stato.testo ? `\n\n${a.testo}` : a.testo) : '';
      stato.testo += nuovo;
      dillo(`${durata(a.secondi)} di ${durata(a.durata)}`, nuovo);
    };
    try {
      if (fermo) throw vietato();
      r = await conSegnale(trascriviIndirizzo(indirizzo, { origin, schede, incognito, analizza, quale, nota: r, signal, avanza }), signal);
      if (proibito(r.impronta)) throw vietato();
    } catch (errata) {
      const e = signal && signal.aborted ? FERMATA() : errata;
      return { executed: false, kept: true, output: interrotta(url, e || {}, stato) };
    }
    if (r.errore) return { executed: false, kept: true, output: r };
    RICORDATE.set(chiave, r);
    while (RICORDATE.size > RICORDATE_MAX) RICORDATE.delete(RICORDATE.keys().next().value);
  }
  const inizio = Math.max(0, Math.min(r.testo.length, Number(da) || 0));
  // Per volta torna quanto una pagina letta; il seguito con `da`.
  const tratto = r.testo.slice(inizio, inizio + require('./pageRead').MAX_TEXT_CHARS);
  const seguito = inizio + tratto.length < r.testo.length ? inizio + tratto.length : null;
  const output = {
    // I sottotitoli non dicono la durata: un numero che non si sa è un trattino.
    trascritto: url, durata: r.secondi ? durata(r.secondi) : '-', pezzi: r.pezzi, fonte: r.da,
    ...(r.fonte ? { sottotitoli: r.fonte } : {}),
    ...(r.media ? { media: r.media } : {}),
    ...(r.vocale ? { vocale: r.vocale } : {}),
    ...(quale ? { chiesto: quale } : {}),
    trascrizione: tratto || '',
    // Chi legge la chat la vuole tutta, una volta: SN_ESITO.testoTrascritto.
    ...(inizio ? { da: inizio } : seguito !== null ? { intero: r.testo } : {}),
    ...(r.testo ? {} : { nota: 'Nell\'audio non si sente parlato.' }),
    ...(seguito !== null ? { seguito, nota: `Il testo continua: richiama con da: ${seguito}.` } : {}),
  };
  return { executed: true, kept: true, output };
}

const API = {
  prepara, inStreaming, perLaChat, trascriviPezzi, mediaNellaPagina, schedaConIndirizzo, PERICOLOSO, conDecodificatore, inMemoriaDallaScheda, fatta, fattaDi,
  _dip, _media: MEDIA, _ricordate: RICORDATE, _aMeta: A_META,
};
globalThis.SN_TRASCRIVI_MEDIA_MAIN = API;
module.exports = API;
