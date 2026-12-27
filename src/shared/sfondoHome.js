// Le regole dello sfondo della home chiesto a parole (#3498): quali immagini bastano per lo schermo, i tetti delle foto
// guardate, il giro del carosello. Pura: chi scarica, disegna e salva sta in src/main/services/sfondoHome.js e accanto.
// Prove: tests/unit/sfondiDalWeb.test.mjs, tests/unit/caroselloSfondo.test.mjs.

(function (global) {
  'use strict';

  const TOKEN = 'home.sfondo';
  // Quella messa subito più le alternative sotto la risposta.
  const QUANTE = 5;
  // Oltre il 4K nessun catalogo ha abbastanza foto, e su quegli schermi un 4K riempie bene.
  const LATO_MAX = 3840;

  // Cosa fare delle immagini trovate: 'metti' la prima diventa lo sfondo; 'alternative' si mostrano soltanto (un clic la
  // mette); 'carosello' girano tutte. Un valore non previsto vale 'metti': l'ha chiesto per lo sfondo.
  function modo(action) {
    const v = action && action.sfondo;
    if (v === true) return 'metti';
    const t = String(v == null ? '' : v).trim().toLowerCase();
    if (!t || /^(no|false|0|nessuno|niente)$/.test(t)) return '';
    if (/^altern|^mostra/.test(t)) return 'alternative';
    if (/^(caros|giro)/.test(t)) return 'carosello';
    return 'metti';
  }

  function schermoUtile(s) {
    const w = Math.round(Number(s && s.larghezza)) || 1920;
    const h = Math.round(Number(s && s.altezza)) || 1080;
    const k = Math.min(1, LATO_MAX / Math.max(w, h));
    return { larghezza: Math.round(w * k), altezza: Math.round(h * k) };
  }

  // Riempie lo schermo senza sgranare e senza perdere più di un terzo della foto nel taglio.
  function vaBene(foto, schermo) {
    const s = schermoUtile(schermo);
    const w = Number(foto && foto.larghezza);
    const h = Number(foto && foto.altezza);
    if (!(w >= s.larghezza && h >= s.altezza)) return false;
    const r = (w / h) / (s.larghezza / s.altezza);
    return r >= 0.7 && r <= 1.7;
  }

  // Le candidate buone, una volta sola, senza quelle già mostrate (`gia`, indirizzi): se restano solo quelle, tornano.
  function scegli(candidate, schermo, gia) {
    const viste = new Set();
    const buone = (Array.isArray(candidate) ? candidate : []).filter((c) => {
      if (!c || !c.immagine || viste.has(c.immagine) || !vaBene(c, schermo)) return false;
      viste.add(c.immagine);
      return true;
    });
    const nuove = buone.filter((c) => !(gia && gia.has(c.immagine)));
    return nuove.length ? nuove : buone;
  }

  // ── Le foto dell'utente ──────────────────────────────────────────────────

  // Quante foto guarda il modello in una richiesta prima di fermarsi e chiedere se continuare.
  const FOTO_AL_MASSIMO = 300;
  const FOTO_A_GRUPPO = 12;
  // Trovate queste si smette: una per lo sfondo e le alternative.
  const FOTO_BASTANO = QUANTE;
  const LATO_MINIATURA = 512;

  // ── Il carosello ─────────────────────────────────────────────────────────

  const ORA = 3600000;
  const OGNI = Object.freeze([
    { id: '30m', nome: '30 minuti', ms: ORA / 2 },
    { id: '1h', nome: 'ora', ms: ORA },
    { id: '6h', nome: '6 ore', ms: 6 * ORA },
    { id: 'giorno', nome: 'giorno' },
    { id: 'settimana', nome: 'settimana' },
  ]);
  const OGNI_DI_SERIE = 'giorno';
  const MAX_CAROSELLO = 60;
  const ogniValido = (v) => {
    const t = String(v == null ? '' : v).trim().toLowerCase();
    return OGNI.some((o) => o.id === t) ? t : '';
  };
  const nomeOgni = (id) => (OGNI.find((o) => o.id === id) || OGNI.find((o) => o.id === OGNI_DI_SERIE)).nome;

  const giornoDi = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  // Quando tocca alla prossima. «Ogni giorno» è al cambio di data, non 24 ore dopo: chi accende il computer la mattina
  // trova la foto nuova.
  function quandoCambia(ogni, ultimo) {
    const o = OGNI.find((x) => x.id === ogni) || OGNI.find((x) => x.id === OGNI_DI_SERIE);
    if (o.ms) return ultimo + o.ms;
    const g = giornoDi(ultimo);
    g.setDate(g.getDate() + (o.id === 'settimana' ? 7 : 1));
    return g.getTime();
  }

  // Quali immagini fanno da sfondo lo dice il token, per lo sfondo e per il carosello.
  function eSfondo(v) {
    if (!global.SN_THEME_TOKENS && typeof require === 'function') require('./themeTokens.js');
    return global.SN_THEME_TOKENS.eImmagine(v);
  }
  const riga = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  // Il giro come si conserva: solo copie di Filo, una volta sola, coi campi che servono a dire cos'è.
  function giro(valore) {
    const v = valore && typeof valore === 'object' ? valore : {};
    const visti = new Set();
    const immagini = [];
    for (const i of Array.isArray(v.immagini) ? v.immagini : []) {
      const src = i && typeof i.src === 'string' && RIF.test(i.src) ? i.src : '';
      if (!src || visti.has(src) || immagini.length >= MAX_CAROSELLO) continue;
      visti.add(src);
      const out = { src };
      for (const [k, max] of [['titolo', 200], ['autore', 120], ['licenza', 60], ['sito', 80], ['file', 1000]]) {
        const t = riga(i[k], max);
        if (t) out[k] = t;
      }
      if (i.generata === true) out.generata = true;
      immagini.push(out);
    }
    return { immagini, ogni: ogniValido(v.ogni) || OGNI_DI_SERIE };
  }
  const sfondoDi = (settings) => {
    const v = settings && settings.themeTokens && settings.themeTokens[TOKEN];
    return typeof v === 'string' ? v : '';
  };
  // Il giro cammina se ha almeno due immagini e lo sfondo di adesso è una di loro: chi ne mette un'altra a mano lo ferma,
  // e annullando riparte, senza un interruttore da tenere d'accordo.
  function inMoto(settings) {
    const g = giro(settings && settings.caroselloSfondo);
    return g.immagini.length > 1 && g.immagini.some((i) => i.src === sfondoDi(settings));
  }
  function prossima(settings) {
    if (!inMoto(settings)) return '';
    const l = giro(settings.caroselloSfondo).immagini;
    return l[(l.findIndex((i) => i.src === sfondoDi(settings)) + 1) % l.length].src;
  }

  global.SN_SFONDO_HOME = Object.freeze({
    TOKEN, QUANTE, LATO_MAX, modo, schermoUtile, vaBene, scegli,
    FOTO_AL_MASSIMO, FOTO_A_GRUPPO, FOTO_BASTANO, LATO_MINIATURA,
    OGNI, OGNI_DI_SERIE, MAX_CAROSELLO, ogniValido, nomeOgni, quandoCambia, giro, inMoto, prossima, sfondoDi, RIF,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
