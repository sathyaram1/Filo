// La trascrizione di un audio o di un video intero (#1815): decodifica a 16 kHz mono, pezzi contigui per il modello della
// dettatura, tetti col loro numero. Gira dove c'è WebAudio (la finestra nascosta del main); i pezzi sono logica pura,
// sentinella in tests/unit/trascriviMedia.test.mjs. Chi chiama il modello è src/main/services/trascriviMedia.js.

(function (global) {
  'use strict';

  const RATE = 16000;
  // La finestra su cui lavorano i modelli tipo Whisper: un pezzo più lungo lo taglierebbero loro, a caso.
  const PEZZO_S = 30;
  // Il taglio cade sul tratto più silenzioso degli ultimi secondi del pezzo, così una parola non resta a metà.
  const CERCA_S = 5;
  const FINESTRA_S = 0.2;
  // Un resto più corto si attacca al pezzo prima: da solo sarebbe una chiamata per un respiro.
  const RESTO_MIN_S = 2;
  // Di un MP4 si legge solo la traccia audio, a tratti (tracciaAudio.js): i 4 GB sono tre ore in alta definizione a
  // 3 Mbit/s. Gli altri formati si aprono interi (un webm da 1 GB: 2 GB di memoria), e un blob: attraversa la pagina.
  const MAX_BYTE = 4 * 1024 * 1024 * 1024;
  const MAX_BYTE_INTERO = 1024 * 1024 * 1024;
  const MAX_BYTE_PAGINA = 150 * 1024 * 1024;
  const MAX_S = 3 * 3600;

  function energia(c, da, a) {
    let s = 0;
    for (let i = da; i < a; i++) s += c[i] * c[i];
    return s;
  }

  // [{ da, a }] in campioni: contigui, dal primo all'ultimo, ognuno al più PEZZO_S + RESTO_MIN_S secondi.
  function pezzi(campioni, rate = RATE, opz = {}) {
    const n = campioni ? campioni.length : 0;
    if (!n || !(rate > 0)) return [];
    const passo = Math.max(1, Math.round((opz.pezzoS || PEZZO_S) * rate));
    const cerca = Math.min(passo - 1, Math.round((opz.cercaS ?? CERCA_S) * rate));
    const fin = Math.max(1, Math.round(FINESTRA_S * rate));
    const restoMin = Math.round((opz.restoMinS ?? RESTO_MIN_S) * rate);
    const out = [];
    let da = 0;
    while (n - da > passo) {
      // A parità di silenzio vince il taglio più tardi: un audio senza pause si taglia ogni PEZZO_S esatti.
      let taglio = da + passo;
      let minima = Infinity;
      for (let fine = da + passo; fine - fin >= da + passo - cerca; fine -= Math.max(1, fin >> 1)) {
        const e = energia(campioni, fine - fin, fine);
        if (e < minima) { minima = e; taglio = fine; }
      }
      if (n - taglio < restoMin) break;
      out.push({ da, a: taglio });
      da = taglio;
    }
    out.push({ da, a: n });
    return out;
  }

  // Il WAV PCM 16 bit di un pezzo, in base64: lo stesso formato degli spezzoni della dettatura.
  function wavDelPezzo(campioni, rate, pezzo) {
    const Seg = global.SN_DICTATION_SEGMENTER;
    const parte = campioni.subarray(pezzo.da, pezzo.a);
    return Seg.bytesToBase64(Seg.pcm16ToWav(Seg.floatToInt16(parte), rate));
  }

  function errore(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }

  const cifra = (n) => n.toLocaleString('it-IT', { maximumFractionDigits: 1, useGrouping: true });
  const peso = (b) => (b >= 1024 ** 3 ? `${cifra(b / 1024 ** 3)} GB` : `${cifra(Math.round(b / 1024 ** 2))} MB`);
  const ore = (s) => cifra(s / 3600);
  // Chi parte da un indirizzo il file non ce l'ha: tagliarlo non può essere l'unica strada.
  const COSA_FARE = 'Se il file è tuo, taglialo in parti più corte. Se sta su un sito, apri la pagina e chiedi a Filo di leggerne i sottotitoli o la trascrizione, se ci sono.';

  // I messaggi arrivano a chi usa Filo così come sono (SN_CHAT_ERRORS li lascia passare): dicono il numero e cosa fare.
  function troppoGrande(byte, max) {
    return errore('MEDIA_TROPPO', `Il file è di ${peso(byte)}: Filo ne trascrive fino a ${peso(max)} alla volta. ${COSA_FARE}`);
  }
  function troppoLungo(secondi, maxS = MAX_S) {
    return errore('MEDIA_TROPPO', `L'audio dura ${ore(secondi)} ore: Filo ne trascrive fino a ${ore(maxS)} ore alla volta. ${COSA_FARE}`);
  }

  // Quanto può pesare un file da scaricare, dal tipo dichiarato o dall'estensione: il rifiuto arriva prima dello scarico.
  function tettoByte(tipo, indirizzo = '') {
    const T = global.SN_TRASCRIVI_MEDIA;
    const eMp4 = /^(video|audio)\/(mp4|quicktime|x-m4v|x-m4a|m4a)\b/i.test(String(tipo || '')) || /\.(mp4|m4v|mov|m4a)(?:$|[?#])/i.test(String(indirizzo || ''));
    return eMp4 ? T.MAX_BYTE : Math.min(T.MAX_BYTE, T.MAX_BYTE_INTERO);
  }

  // Un file audio (o la traccia di un video) → campioni mono a 16 kHz.
  async function campioni(byte) {
    const Ctx = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    const buf = await new Ctx(1, 1, RATE).decodeAudioData(byte.byteLength === byte.buffer.byteLength ? byte.buffer : byte.slice().buffer);
    const canali = buf.numberOfChannels;
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < canali; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i++) mono[i] += d[i] / canali;
    }
    return mono;
  }

  // `lunghezza` del file, `leggi(tratti)` e `intero()` per averne i byte. In Chromium decodeAudioData legge ogg/opus, mp3,
  // aac/mp4, webm e wav. `tetto` (secondi) lo passa il main, che decide (e nelle prove lo abbassa).
  async function decodifica({ lunghezza, leggi, intero }, tetto = MAX_S) {
    // Una registrazione «di tre ore» dura qualche secondo di più: rifiutarla direbbe che 3 è oltre 3.
    const maxS = tetto * 1.01;
    let traccia = null;
    try { traccia = await global.SN_TRACCIA_AUDIO.apri(leggi, lunghezza); } catch (_) { traccia = null; }
    if (traccia) {
      if (traccia.secondi > maxS) throw troppoLungo(traccia.secondi, tetto);
      const fatti = [];
      let n = 0;
      let rotta = false;
      for (const [k, parte] of traccia.parti.entries()) {
        try { fatti.push(await campioni(await parte())); } catch (_) { rotta = true; break; }
        n += fatti[k].length;
        // Di un MP3 la durata non si sa prima: la dicono i tratti già letti.
        if (n / RATE > maxS) throw troppoLungo(((n / RATE) * traccia.parti.length) / (k + 1), tetto);
      }
      if (!rotta && n) {
        const tutti = new Float32Array(n);
        let o = 0;
        for (const c of fatti) { tutti.set(c, o); o += c.length; }
        return tutti;
      }
    }
    if (lunghezza > MAX_BYTE_INTERO) throw troppoGrande(lunghezza, MAX_BYTE_INTERO);
    let c;
    try { c = await campioni(await intero()); } catch (_) {
      throw errore('MEDIA_ILLEGGIBILE', 'Il file non contiene un audio che si possa leggere: forse non è un audio o un video, o il formato non è supportato.');
    }
    if (c.length / RATE > maxS) throw troppoLungo(c.length / RATE, tetto);
    return c;
  }

  global.SN_TRASCRIVI_MEDIA = {
    RATE, PEZZO_S, RESTO_MIN_S, MAX_BYTE, MAX_BYTE_INTERO, MAX_BYTE_PAGINA, MAX_S, COSA_FARE,
    pezzi, wavDelPezzo, decodifica, tettoByte, troppoGrande, troppoLungo, errore,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
