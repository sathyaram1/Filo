// La logica pura del lettore audio (#3492): formati, musica o parlato, onda, frasi col loro minuto, coda della cartella.
// La usano la pagina (src/pages/audio/), il main (services/lettoreAudio.js) e la chat.
// Sentinella: tests/unit/lettoreAudio.test.mjs.

(function (global) {
  'use strict';

  // Quello che Chromium decodifica; i formati in SENZA_SUONO si riconoscono come audio ma non si suonano.
  const ESTENSIONI = Object.freeze(['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'weba']);
  const SENZA_SUONO = Object.freeze(['wma', 'amr', 'aiff', 'aif', 'ape', 'ac3']);
  const TIPI = Object.freeze({
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac',
    ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', weba: 'audio/webm', webm: 'audio/webm',
  });
  // «Registra schermo» col solo microfono scrive un .webm, che altrove è un video.
  const REGISTRAZIONE_DI_FILO = /^registrazione audio .*\.webm$/i;

  const nomeDi = (p) => String(p || '').split(/[\\/]/).pop();
  const estensione = (p) => { const m = /\.([a-z0-9]{1,5})$/i.exec(nomeDi(p)); return m ? m[1].toLowerCase() : ''; };
  const senzaEstensione = (p) => nomeDi(p).replace(/\.[a-z0-9]{1,5}$/i, '');
  const eAudio = (p) => ESTENSIONI.includes(estensione(p)) || REGISTRAZIONE_DI_FILO.test(nomeDi(p));
  const eAudioMuto = (p) => SENZA_SUONO.includes(estensione(p));

  /** L'estensione per un tipo dichiarato («audio/ogg; codecs=opus»), o ''. */
  function estensioneDelTipo(tipo) {
    const t = String(tipo || '').toLowerCase().split(';')[0].trim();
    if (!/^audio\//.test(t)) return '';
    const noto = Object.entries(TIPI).find(([, v]) => v === t);
    if (noto) return noto[0];
    if (/^audio\/(mp3|x-mp3|mpeg3|mpg)$/.test(t)) return 'mp3';
    if (/^audio\/(x-m4a|m4a|mp4a-latm)$/.test(t)) return 'm4a';
    if (/^audio\/(x-wav|wave|vnd\.wave)$/.test(t)) return 'wav';
    if (t === 'audio/x-flac') return 'flac';
    if (/^audio\/(x-aac|aacp)$/.test(t)) return 'aac';
    if (t === 'audio/opus') return 'opus';
    return '';
  }

  function tempo(s) {
    if (!Number.isFinite(s)) return '-';
    const t = Math.max(0, Math.floor(s));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const ss = String(t % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  /** «2:10», «1:02:03», «95» → secondi, o null. */
  function secondi(v) {
    if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : null;
    const m = /^\s*(?:(\d+):)?(?:(\d+):)?(\d+(?:[.,]\d+)?)\s*$/.exec(String(v == null ? '' : v));
    if (!m) return null;
    const parti = [m[1], m[2], m[3]].filter((x) => x !== undefined).map((x) => Number(x.replace(',', '.')));
    return parti.reduce((t, x) => t * 60 + x, 0);
  }

  // ── L'onda ─────────────────────────────────────────────────────────────────

  const ONDA_AL_SECONDO = 10;
  // Un file di pochi secondi vuole più punti, o l'onda è fatta di gradini.
  const ONDA_PUNTI_MIN = 1200;
  const ONDA_AL_SECONDO_MAX = 100;
  const FONDO_DB = -60;

  function ondaDi(canali, rate) {
    const n = canali.length ? canali[0].length : 0;
    const durata = n / rate;
    const alSecondo = Math.max(ONDA_AL_SECONDO, Math.min(ONDA_AL_SECONDO_MAX, Math.ceil(ONDA_PUNTI_MIN / Math.max(durata, 1))));
    const punti = new Uint8Array(Math.ceil(durata * alSecondo));
    for (let i = 0; i < punti.length; i++) {
      const da = Math.floor((i * rate) / alSecondo);
      const a = Math.min(n, Math.floor(((i + 1) * rate) / alSecondo));
      let s = 0;
      for (const c of canali) for (let k = da; k < a; k++) s += c[k] * c[k];
      const db = 10 * Math.log10(s / Math.max(1, (a - da) * canali.length) + 1e-9);
      punti[i] = Math.round(255 * Math.max(0, Math.min(1, (db - FONDO_DB) / -FONDO_DB)));
    }
    return { alSecondo, punti, durata };
  }

  // ── Musica o parlato ───────────────────────────────────────────────────────

  // Nomi che danno i telefoni e i registratori a una voce registrata.
  const NOME_DI_REGISTRAZIONE = /^(?:nuova[ _-]?)?registrazione\b|^(?:new[ _-]?)?recording\b|^voice(?:[ _-]?(?:memo|note|recording|\d))|^whatsapp[ _-](?:audio|ptt)|^(?:ptt|aud)-\d|^memo[ _-]?vocal|^(?:nota[ _-]?)?vocale?\b|^intervista\b|^riunione\b|^lezione\b/i;
  const sembraRegistrazione = (nome) => NOME_DI_REGISTRAZIONE.test(senzaEstensione(nome).trim());

  const TRATTO_S = 0.01;

  // Quanto gli attacchi del suono tornano a intervalli uguali (0-1): una batteria sì, chi parla no.
  const RITMO_TRATTI = 12000;
  function ritmo(db, alto) {
    const n = Math.min(db.length, RITMO_TRATTI);
    const su = new Float32Array(n);
    let media = 0;
    for (let i = 1; i < n; i++) { su[i] = Math.max(0, Math.max(db[i], alto - 40) - Math.max(db[i - 1], alto - 40)); media += su[i] / n; }
    const q = su.map((_, i) => (su[i - 1] || 0) + su[i] + (su[i + 1] || 0) - 3 * media);
    let tutto = 0;
    for (const v of q) tutto += v * v;
    if (!(tutto > 0)) return 0;
    let meglio = 0;
    for (let l = 25; l <= 300 && l < n / 2; l++) {
      let s = 0;
      for (let i = l; i < n; i++) s += q[i] * q[i - l];
      meglio = Math.max(meglio, (s / tutto) * (n / (n - l)));
    }
    return meglio;
  }

  // Vento, traffico e ronzio stanno in basso; vocali, consonanti e note si riconoscono anche senza.
  const SOLO_SOPRA_HZ = 300;
  function senzaBassi(rate) {
    const a = Math.exp((-2 * Math.PI * SOLO_SOPRA_HZ) / rate);
    let x1 = 0; let y1 = 0; let y2 = 0;
    return (x) => {
      const y = a * (y1 + x - x1);
      y2 = a * (y2 + y - y1);
      x1 = x; y1 = y;
      return y2;
    };
  }

  // Un vento cupo, quasi tutto toni bassi, somiglia a una nota: a spettro spianato torna un rumore, e una nota resta nota.
  function spiana(y) {
    let r0 = 1e-12;
    let r1 = 0;
    for (let k = 1; k < y.length; k++) { r0 += y[k] * y[k]; r1 += y[k] * y[k - 1]; }
    for (let k = y.length - 1; k > 0; k--) y[k] -= (r1 / r0) * y[k - 1];
    y[0] = 0;
  }

  // Quanto è un brusio (0-1) il suono dei momenti più quieti: un rumore non si ripete mai uguale, una nota tenuta sì.
  const FINESTRA_S = 0.04;
  const FINESTRE_QUIETE = 60;
  function brusio(c, rate, db) {
    const w = Math.round(FINESTRA_S * rate);
    const passo = Math.round(FINESTRA_S / TRATTO_S);
    const tutte = [];
    for (let i = 1; (i + 1) * w <= c.length && (i + 1) * passo <= db.length; i++) {
      let e = 0;
      for (let k = i * passo; k < (i + 1) * passo; k++) e = Math.max(e, 10 ** (db[k] / 10));
      if (e > 1e-8) tutte.push([e, i]);
    }
    const quiete = tutte.sort((x, y) => x[0] - y[0]).slice(0, Math.max(5, Math.floor(tutte.length * 0.12)));
    const ogni = Math.max(1, Math.ceil(quiete.length / FINESTRE_QUIETE));
    const y = new Float32Array(w);
    const ripete = [];
    for (let q = 0; q < quiete.length; q += ogni) {
      const o = quiete[q][1] * w;
      const filtro = senzaBassi(rate);
      for (let k = o - w; k < o; k++) filtro(c[k]);
      for (let k = 0; k < w; k++) y[k] = filtro(c[o + k]);
      spiana(y);
      spiana(y);
      let meglio = 0;
      for (let l = Math.round(rate * 0.002); l <= rate * 0.02; l++) {
        let s = 0; let a = 1e-12; let b = 1e-12;
        for (let k = 0; k + l < w; k++) { s += y[k] * y[k + l]; a += y[k] * y[k]; b += y[k + l] * y[k + l]; }
        meglio = Math.max(meglio, s / Math.sqrt(a * b));
      }
      ripete.push(meglio);
    }
    if (!ripete.length) return 0;
    const mezzo = ripete.sort((x, z) => x - z)[Math.floor(ripete.length / 2)];
    return Math.max(0, Math.min(1, (0.29 - mezzo) / 0.05));
  }

  // Lo decide il codice e non un modello: serve nell'istante in cui il file si apre, e l'audio non deve uscire dal
  // computer solo per scegliere quale pagina mostrare. L'utente lo corregge dal tasto destro sul titolo.
  // La voce alterna vocali e consonanti (i passaggi per lo zero oscillano) e lascia pause; la musica tiene il suono.
  // Un brusio di fondo riempie le pause della voce: si toglie prima di misurarle.
  function musicaOParlato(canali, rate, { nome = '', artista = '', album = '' } = {}) {
    const c0 = canali[0];
    const h = Math.max(2, Math.round(rate * TRATTO_S));
    const n = Math.floor((c0 ? c0.length : 0) / h);
    const aSecondo = Math.round(1 / TRATTO_S);
    let voce = 0;
    let rumore = 0;
    if (artista && album) voce -= 3;
    if (sembraRegistrazione(nome)) voce += 2;
    if (n >= aSecondo) {
      const db = new Float32Array(n);
      const zeri = new Float32Array(n);
      let somma = 0;
      let diff = 0;
      const c1 = canali[1] || null;
      const filtro = senzaBassi(rate);
      let prima = 0;
      for (let i = 0; i < n; i++) {
        let e = 0;
        let z = 0;
        for (let k = i * h; k < (i + 1) * h; k++) {
          const x = c0[k];
          const v = filtro(x);
          e += v * v;
          if ((v >= 0) !== (prima >= 0)) z++;
          prima = v;
          if (c1) { somma += x * x; diff += (x - c1[k]) * (x - c1[k]); }
        }
        db[i] = 10 * Math.log10(e / h + 1e-9);
        zeri[i] = z / h;
      }
      const inOrdine = Float32Array.from(db).sort();
      const alto = inOrdine[Math.floor(n * 0.95)];
      // Un file muto non ha niente da misurare, e «suono tenuto, senza pause» lo farebbe passare per musica.
      if (alto < -70) return voce > 1.2 ? 'parlato' : 'incerto';
      const fondo = 10 ** (inOrdine[Math.floor(n * 0.08)] / 10) * 1.3;
      rumore = brusio(c0, rate, db);
      // Quanto oscilla una misura dentro un secondo, in media.
      const oscilla = (f) => {
        let m = 0;
        let tratti = 0;
        for (let i = 0; i + aSecondo <= n; i += aSecondo / 2) {
          let s = 0; let s2 = 0;
          for (let k = i; k < i + aSecondo; k++) { const v = f(k); s += v; s2 += v * v; }
          m += Math.sqrt(Math.max(0, s2 / aSecondo - (s / aSecondo) ** 2));
          tratti++;
        }
        return m / tratti;
      };
      const pause = oscilla((k) => Math.max(db[k], alto - 40));
      const sottoIlBrusio = rumore && oscilla((k) => Math.max(10 * Math.log10(Math.max(10 ** (db[k] / 10) - fondo, 0) + 1e-9), alto - 25));
      voce += (oscilla((k) => zeri[k]) - 0.09) / 0.02 + (pause + rumore * Math.max(0, sottoIlBrusio - pause) - 7) / 3;
      voce -= Math.max(0, Math.min(3, (ritmo(db, alto) - 0.15) / 0.03));
      voce += c1 && diff > somma * 0.01 ? -1.5 : 1;
    }
    // Col fondo rumoroso le misure valgono meno: parte da sola solo la musica chiara.
    return voce > 1.2 ? 'parlato' : voce < -0.8 - rumore * 1.5 ? 'musica' : 'incerto';
  }

  // ── Le frasi, col punto da cui suonano ─────────────────────────────────────

  function spezzaInFrasi(testo) {
    const t = String(testo || '').replace(/\s+/g, ' ').trim();
    if (!t) return [];
    const pezzi = t.match(/[^.!?…]+(?:[.!?…]+["»”')\]]*(?=\s|$)|[.!?…]+(?=\S)[^.!?…]*)*(?:[.!?…]+["»”')\]]*)?/g) || [t];
    const out = [];
    for (const p of pezzi.map((x) => x.trim()).filter(Boolean)) {
      // «Sì.» da sola resta una frase; un numero spezzato dal punto («3.» «5 metri») si ricuce.
      if (out.length && (/\d\.$/.test(out[out.length - 1]) && /^\d/.test(p))) out[out.length - 1] += p;
      else out.push(p);
    }
    return out;
  }

  // Il modello dà il testo di mezzo minuto senza tempi: le frasi si dividono il tratto in proporzione alle lettere,
  // contando solo dove si parla, e ogni confine va alla pausa più vicina.
  const PAUSA_VICINA_S = 2.5;
  function frasiConTempo(testo, da, a, onda = null) {
    const frasi = spezzaInFrasi(testo);
    if (!frasi.length) return [];
    const lettere = frasi.map((f) => f.length + 4);
    const totale = lettere.reduce((x, y) => x + y, 0);
    const giu = (s) => Math.round(s * 100) / 100;
    const punti = onda && onda.punti && onda.punti.length ? onda.punti : null;
    let doveParla = (quota) => da + (a - da) * quota;
    let pausa = (t) => t;
    if (punti) {
      const r = onda.alSecondo;
      const i0 = Math.max(0, Math.floor(da * r));
      const i1 = Math.min(punti.length, Math.ceil(a * r));
      const tratto = Array.from(punti.subarray ? punti.subarray(i0, i1) : punti.slice(i0, i1));
      if (tratto.length > 2) {
        const alto = [...tratto].sort((x, y) => x - y)[Math.floor(tratto.length * 0.9)];
        const soglia = alto * 0.6;
        const cumulo = [0];
        for (const v of tratto) cumulo.push(cumulo[cumulo.length - 1] + (v > soglia ? 1 : 0));
        const parlato = cumulo[cumulo.length - 1];
        if (parlato > 0) {
          doveParla = (quota) => {
            const vuole = quota * parlato;
            let i = 0;
            while (i < tratto.length && cumulo[i + 1] <= vuole) i++;
            return (i0 + i) / r;
          };
        }
        const raggio = Math.max(1, Math.round(0.1 * r));
        pausa = (t) => {
          const centro = Math.round(t * r) - i0;
          const largo = Math.round(PAUSA_VICINA_S * r);
          let meglio = centro;
          let min = Infinity;
          for (let i = Math.max(raggio, centro - largo); i <= Math.min(tratto.length - 1 - raggio, centro + largo); i++) {
            let e = 0;
            for (let k = i - raggio; k <= i + raggio; k++) e += tratto[k];
            // La distanza pesa: fra due pause simili vince la più vicina.
            const v = e / (2 * raggio + 1) + (Math.abs(i - centro) / largo) * alto * 0.35;
            if (v < min) { min = v; meglio = i; }
          }
          return (i0 + Math.max(0, meglio)) / r;
        };
      }
    }
    const inizi = [da];
    let fatte = 0;
    for (let i = 1; i < frasi.length; i++) {
      fatte += lettere[i - 1];
      const t = pausa(doveParla(fatte / totale));
      // Due frasi non partono mai insieme: chi ne corregge una la indica col suo inizio.
      inizi.push(Math.max(inizi[i - 1] + 0.01, Math.min(a, Math.max(inizi[i - 1] + 0.2, t))));
    }
    return frasi.map((f, i) => ({ da: giu(inizi[i]), a: giu(i + 1 < frasi.length ? inizi[i + 1] : a), testo: f }));
  }

  /** L'indice della frase che suona a `t`, o -1. */
  function fraseA(frasi, t) {
    let lo = 0;
    let hi = (frasi || []).length - 1;
    let r = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (frasi[m].da <= t + 0.05) { r = m; lo = m + 1; } else hi = m - 1;
    }
    return r;
  }

  // ── «Ripeti 2:10–2:24» ─────────────────────────────────────────────────────

  // Tre ritorni sullo stesso punto, ognuno dopo averne riascoltato un pezzo: lì sta studiando un passaggio.
  function pezzoRipetuto(ritorni) {
    const u = (ritorni || []).slice(-3);
    if (u.length < 3) return null;
    const inizi = u.map((r) => r.a).sort((x, y) => x - y);
    const fine = Math.max(...u.map((r) => r.da));
    if (inizi[2] - inizi[0] > 4 || u.some((r) => r.da - r.a < 2)) return null;
    const da = Math.max(0, Math.floor(inizi[0]));
    const a = Math.ceil(fine);
    return a - da >= 2 && a - da <= 120 ? { da, a } : null;
  }

  // ── Il punto, i segni, e ciò che si scarica ────────────────────────────────

  /** Dov'è arrivato un ascolto raccontato `alle` (ms) al punto `t`. Chi ripete un pezzo non passa la sua fine. */
  function puntoAdesso({ t = 0, alle = 0, suona = false, velocita = 1, durata = 0, ripeti = null }, ora = Date.now()) {
    if (!suona) return t;
    const fine = ripeti && t <= ripeti.a ? ripeti.a : Infinity;
    return Math.min(durata || Infinity, fine, t + ((ora - alle) / 1000) * (velocita || 1));
  }

  // Un segno si mette e si toglie da solo: chi salvasse l'elenco intero cancellerebbe quelli messi da un'altra scheda.
  const stessoSegno = (x, y) => x.t === y.t && x.nome === y.nome;
  function conSegni(segni, { togli = [], metti = [] } = {}) {
    const resto = (segni || []).filter((s) => !togli.some((x) => stessoSegno(x, s)));
    return [...resto, ...metti.filter((s) => !resto.some((x) => stessoSegno(x, s)))].sort((x, y) => x.t - y.t);
  }

  // Una diretta non dice quanto è lunga e non finisce mai: scaricarla per intero terrebbe aperta la connessione per sempre.
  const DIRETTA_MS = 5000;
  /** I byte interi di una risposta. Lancia un errore con `diretta` se in `attesa` ms non finisce e non dice quanto manca. */
  async function byteDi(risposta, attesa = DIRETTA_MS) {
    if (risposta.headers.get('content-length') || !risposta.body) return new Uint8Array(await risposta.arrayBuffer());
    const fonte = risposta.body.getReader();
    const pezzi = [];
    let tempo = null;
    const scaduto = new Promise((_, no) => { tempo = setTimeout(() => no(Object.assign(new Error('diretta'), { diretta: true })), attesa); });
    try {
      for (;;) {
        const { done, value } = await Promise.race([fonte.read(), scaduto]);
        if (done) break;
        pezzi.push(value);
      }
    } catch (e) { fonte.cancel().catch(() => {}); throw e; } finally { clearTimeout(tempo); }
    const tutto = new Uint8Array(pezzi.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of pezzi) { tutto.set(p, o); o += p.length; }
    return tutto;
  }

  // ── La cartella ────────────────────────────────────────────────────────────

  const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
  const perNome = (a, b) => collator.compare(nomeDi(a), nomeDi(b)) || (a < b ? -1 : 1);

  /** Il prossimo della coda: salta chi si è detto di saltare e il parlato, salvo `registrazioni`. null a fine coda. */
  function prossimo(coda, percorso, { salta = [], tipi = {}, registrazioni = false } = {}) {
    const i = (coda || []).indexOf(percorso);
    for (const p of (coda || []).slice(i + 1)) {
      if (salta.includes(p)) continue;
      const parla = tipi[p] === 'parlato' || (tipi[p] !== 'musica' && sembraRegistrazione(p));
      if (parla && !registrazioni) continue;
      return p;
    }
    return null;
  }

  // ── Il WAV di un pezzo, e i testi che escono ───────────────────────────────

  function wav(canali, rate, da, a) {
    const i0 = Math.max(0, Math.floor(da * rate));
    const i1 = Math.min(canali[0].length, Math.ceil(a * rate));
    const n = Math.max(0, i1 - i0);
    const c = canali.length;
    const buf = new ArrayBuffer(44 + n * c * 2);
    const v = new DataView(buf);
    const scrivi = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    scrivi(0, 'RIFF'); v.setUint32(4, 36 + n * c * 2, true); scrivi(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true);
    scrivi(36, 'data'); v.setUint32(40, n * c * 2, true);
    let o = 44;
    for (let i = i0; i < i1; i++) for (let k = 0; k < c; k++) { v.setInt16(o, Math.max(-1, Math.min(1, canali[k][i])) * 32767, true); o += 2; }
    return new Uint8Array(buf);
  }

  const testoDi = (frasi, { minuti = false } = {}) => (frasi || [])
    .map((f) => (minuti ? `[${tempo(f.da)}] ${f.testo}` : f.testo)).join(minuti ? '\n' : ' ');

  /** Il passaggio che si porta altrove: dice il minuto e da quale file viene. */
  const citazione = (frase, titolo) => `«${String(frase.testo).trim()}» (${titolo}, ${tempo(frase.da)})`;

  // Le proposte sopra la casella, nell'ordine in cui vincono quando sono vere insieme.
  const PROPOSTE = Object.freeze(['trascrivi', 'ripeti']);
  const PARTENZE = Object.freeze(['musica', 'sempre', 'mai']);

  /** Le scelte delle Preferenze come le legge chi le usa. I valori di partenza stanno solo in constants.js. */
  function opzioni(v) {
    const o = v && typeof v === 'object' ? v : {};
    const d = global.SN_CONST.DEFAULT_SETTINGS.lettoreAudio;
    const acceso = (k) => (typeof o[k] === 'boolean' ? o[k] : d[k]);
    return {
      attivo: acceso('attivo'),
      partenza: PARTENZE.includes(o.partenza) ? o.partenza : d.partenza,
      coda: acceso('coda'),
      pausaConAltri: acceso('pausaConAltri'),
      trascriviDaSolo: acceso('trascriviDaSolo'),
      spente: (Array.isArray(o.spente) ? o.spente : d.spente).filter((p) => PROPOSTE.includes(p)),
    };
  }

  global.SN_LETTORE_AUDIO = {
    PROPOSTE, PARTENZE, opzioni,
    ESTENSIONI, SENZA_SUONO, TIPI,
    get VELOCITA() { return global.SN_CONST.VELOCITA_MEDIA; },
    nomeVelocita: (v) => global.SN_CONST.nomeVelocita(v),
    nomeDi, estensione, senzaEstensione, eAudio, eAudioMuto, estensioneDelTipo, sembraRegistrazione,
    tempo, secondi, ondaDi, musicaOParlato, spezzaInFrasi, frasiConTempo, fraseA, pezzoRipetuto, puntoAdesso, conSegni, byteDi,
    perNome, prossimo, wav, testoDi, citazione,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
