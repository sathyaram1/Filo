// La registrazione di schermo, microfono e telecamera (#2373), logica pura: dalla scelta delle tracce ai file da
// salvare, i nomi, il tempo, il conto del disco. La finestra e i registratori stanno in src/main/registrazione.js e
// src/pages/registra/; prove: tests/unit/registrazione.test.mjs.
(function (global) {
  'use strict';

  const TRACCE = Object.freeze(['schermo', 'microfono', 'telecamera']);
  // Si registrano tre file: lo schermo e la telecamera portano già l'audio del microfono, il terzo è il solo microfono.
  // Alla fine si tiene un file per lo schermo e uno per la telecamera; l'audio da solo solo se si tiene solo lui.
  const SORGENTI = Object.freeze(['schermo', 'telecamera', 'microfono']);
  const BITRATE = Object.freeze({ schermo: 4_000_000, telecamera: 1_500_000, audio: 128_000 });

  const TUTTO = Object.freeze({ schermo: true, microfono: true, telecamera: true });
  // Il disco: sotto questa riserva la registrazione si ferma e salva. La riserva conta anche le copie che il riquadro
  // salva di serie, perché salvare riscrive ogni file tenuto nei Download prima di togliere quelli di lavoro.
  const MARGINE_BYTE = 300 * 1024 * 1024;
  // Quanti minuti prima della fermata Filo lo dice.
  const AVVISO_MINUTI = 10;

  const vero = (v) => v === true;

  // `scelta`: { schermo, microfono, telecamera } come li ha spuntati l'utente. `presenti`: le tracce registrate davvero
  // ({ schermo, microfono, telecamera }). → { file: [{ sorgente, video, audio }] } | { rifiuto }
  function piano(scelta, presenti) {
    const s = scelta && typeof scelta === 'object' ? scelta : {};
    const p = presenti && typeof presenti === 'object' ? presenti : {};
    const tieni = Object.fromEntries(TRACCE.map((t) => [t, vero(s[t]) && vero(p[t])]));
    const file = [];
    if (tieni.schermo) file.push({ sorgente: 'schermo', video: true, audio: tieni.microfono });
    if (tieni.telecamera) file.push({ sorgente: 'telecamera', video: true, audio: tieni.microfono });
    if (!file.length && tieni.microfono) file.push({ sorgente: 'microfono', video: false, audio: true });
    if (!file.length) return { rifiuto: 'Scegli almeno una cosa da tenere.' };
    return { file };
  }

  // Le tracce che si possono salvare davvero, dai byte dei file di lavoro ({ sorgente: byte }): schermo e telecamera col
  // loro file non vuoto, il microfono dentro un video tenuto o col suo file. `vuote`: offerte ma senza niente sul disco.
  function sulDisco(presenti, byte) {
    const p = presenti && typeof presenti === 'object' ? presenti : {};
    const c = (s) => Number(byte && byte[s]) > 0;
    const ci = { schermo: vero(p.schermo) && c('schermo'), telecamera: vero(p.telecamera) && c('telecamera') };
    ci.microfono = vero(p.microfono) && (ci.schermo || ci.telecamera || c('microfono'));
    return { presenti: ci, vuote: TRACCE.filter((t) => vero(p[t]) && !ci[t]) };
  }

  // Il conto unico dei file da scrivere nei Download: il riquadro finale, la pagina morta e il recupero dopo una chiusura.
  function daTenere(scelta, presenti, byte) {
    return piano(scelta, sulDisco(presenti, byte).presenti);
  }

  // I byte che il salvataggio di serie (tutto spuntato) scriverebbe nei Download.
  function byteDaSalvare(byte) {
    const p = daTenere(TUTTO, TUTTO, byte);
    return p.file ? p.file.reduce((s, f) => s + Math.max(0, Number(byte[f.sorgente]) || 0), 0) : 0;
  }

  const due = (n) => String(n).padStart(2, '0');
  // «Registrazione schermo 2026-12-04 16.30.05.webm»: i due punti non stanno nei nomi di file di Windows.
  function nomeFile(sorgente, data) {
    const d = data instanceof Date && !Number.isNaN(data.getTime()) ? data : new Date();
    const cosa = sorgente === 'telecamera' ? 'telecamera' : sorgente === 'microfono' ? 'audio' : 'schermo';
    const quando = `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())} ${due(d.getHours())}.${due(d.getMinutes())}.${due(d.getSeconds())}`;
    return `Registrazione ${cosa} ${quando}.webm`;
  }

  // 3_000 → «0:03», 3_723_000 → «1:02:03». Un tempo che non si conosce è un trattino.
  function durata(ms) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n < 0) return '–';
    const tot = Math.floor(n / 1000);
    const h = Math.floor(tot / 3600);
    const m = Math.floor((tot % 3600) / 60);
    const sec = tot % 60;
    return h ? `${h}:${due(m)}:${due(sec)}` : `${m}:${due(sec)}`;
  }

  // `liberi`: byte liberi sul disco. `scritti`: { sorgente: byte } dei file di lavoro. `byteAlSecondo`: quanto crescono.
  // → { stato: 'ok' | 'avviso' | 'ferma', secondi } (secondi: quanto manca alla fermata, null se non si stima).
  function disco({ liberi, scritti, byteAlSecondo } = {}) {
    const l = Number(liberi);
    if (!Number.isFinite(l)) return { stato: 'ok', secondi: null };
    const resta = l - MARGINE_BYTE - byteDaSalvare(scritti && typeof scritti === 'object' ? scritti : {});
    if (resta <= 0) return { stato: 'ferma', secondi: 0 };
    const v = Number(byteAlSecondo);
    // Anche i file da salvare crescono: lo spazio che resta cala al più col doppio della velocità di scrittura.
    const secondi = Number.isFinite(v) && v > 0 ? Math.floor(resta / (v * 2)) : null;
    if (secondi !== null && secondi <= AVVISO_MINUTI * 60) return { stato: 'avviso', secondi };
    return { stato: 'ok', secondi };
  }

  // Prima di partire non c'è una velocità misurata: si stima dai tetti dei registratori.
  function byteAlSecondoStimati() {
    return (BITRATE.schermo + BITRATE.telecamera + 3 * BITRATE.audio) / 8;
  }

  // La frase dell'avviso, detta prima che succeda. `prima`: la registrazione non è ancora partita.
  function fraseDisco(esito, { prima = false } = {}) {
    if (!esito || esito.stato === 'ok') return '';
    if (esito.stato === 'ferma') {
      return prima ? 'Il disco è quasi pieno: libera un po\' di spazio e riprova.'
        : 'Il disco è quasi pieno: ho fermato la registrazione e tengo quello che c\'è.';
    }
    const min = Math.max(1, Math.round((Number(esito.secondi) || 0) / 60));
    return `Il disco è quasi pieno: fra circa ${min} ${min === 1 ? 'minuto' : 'minuti'} fermo la registrazione e tengo quello che c'è.`;
  }

  // Perché una traccia manca, in parole, e se c'è un posto dove concederla. `motivo`: 'permesso' | 'assente' | 'errore'
  // | 'vuota' (fermata prima del primo pezzo).
  function fraseTraccia(traccia, motivo, piattaforma) {
    const nome = traccia === 'telecamera' ? 'la telecamera' : traccia === 'microfono' ? 'il microfono' : 'lo schermo';
    if (motivo === 'vuota') return `${nome[0].toUpperCase()}${nome.slice(1)} non ha fatto in tempo a registrare niente.`;
    if (motivo === 'assente') return traccia === 'schermo' ? 'Non trovo uno schermo da registrare.' : `Non trovo ${nome}: registro senza.`;
    if (motivo === 'permesso') {
      const dove = piattaforma === 'darwin' ? ' Si concede in Impostazioni di sistema → Privacy e sicurezza.'
        : piattaforma === 'win32' ? ' Si concede in Impostazioni → Privacy e sicurezza.'
          : ' Si concede nelle impostazioni del sistema.';
      return traccia === 'schermo'
        ? `Il sistema non lascia registrare lo schermo a Filo.${dove}`
        : `Il sistema non dà ${nome} a Filo: registro senza.${dove}`;
    }
    return traccia === 'schermo' ? 'Lo schermo non si è lasciato registrare.' : `${nome[0].toUpperCase()}${nome.slice(1)} non ha risposto: registro senza.`;
  }

  // L'errore di getUserMedia/getDisplayMedia → il motivo.
  function motivoErrore(nome) {
    const n = String(nome || '');
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'permesso';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'assente';
    return 'errore';
  }

  global.SN_REGISTRAZIONE = {
    TRACCE, SORGENTI, BITRATE, MARGINE_BYTE, AVVISO_MINUTI, TUTTO,
    piano, sulDisco, daTenere, byteDaSalvare, nomeFile, durata, disco, byteAlSecondoStimati, fraseDisco, fraseTraccia, motivoErrore,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
