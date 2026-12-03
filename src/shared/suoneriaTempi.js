// La suoneria di timer e sveglie che si calma da sola (#1267): suona `minuti`, poi un bip al minuto per
// `bipMinuti`, poi tace. Le fasi e la regia che le esegue; i suoni veri li passa chi la usa (la shell).
// Sentinella: tests/unit/suoneriaTempi.test.mjs.

(function (global) {
  'use strict';

  const MINUTO = 60000;
  const LIMITI = Object.freeze({ minuti: [1, 120], bipMinuti: [0, 600] });
  const DI_SERIE = { minuti: 10, bipMinuti: 60 };

  function diSerie() {
    const d = global.SN_CONST && global.SN_CONST.DEFAULT_SETTINGS && global.SN_CONST.DEFAULT_SETTINGS.suoneriaDurata;
    return d && typeof d === 'object' ? d : DI_SERIE;
  }

  // Un valore fuori scala si porta al limite più vicino; uno rotto o vuoto vale quello di serie.
  function intero(v, campo) {
    const [min, max] = LIMITI[campo];
    if (v === null || v === undefined || v === '') return diSerie()[campo];
    const n = Math.round(Number(String(v).replace(',', '.')));
    if (!Number.isFinite(n)) return diSerie()[campo];
    return Math.max(min, Math.min(max, n));
  }

  function durate(settings) {
    const d = settings && settings.suoneriaDurata && typeof settings.suoneriaDurata === 'object' ? settings.suoneriaDurata : {};
    return { minuti: intero(d.minuti, 'minuti'), bipMinuti: intero(d.bipMinuti, 'bipMinuti') };
  }

  // Da quando suona: l'ora in cui è scaduto. Una sveglia che si ripete ha già `endsAt` sulla volta dopo, per
  // questo gcTimers scrive `suonaDa`; quelle scadute prima che esistesse valgono da adesso.
  function scadutoDa(t, ora) {
    const da = Date.parse((t && (t.suonaDa || t.endsAt)) || '');
    return Number.isFinite(da) ? Math.min(da, ora) : ora;
  }

  // 'suona' finché dura la suoneria, 'bip' nell'ora dei bip, 'quieta' dopo. `cambio`: quando cambia la fase.
  // I bip cadono a ogni minuto pieno dalla fine della suoneria, il primo subito: `bip` è l'ultimo già caduto,
  // `prossimo` quello dopo (null se la fase finisce prima).
  function fase(scaduto, ora, d) {
    const dd = d || durate(null);
    const passati = Math.max(0, ora - scaduto);
    const fineSuona = dd.minuti * MINUTO;
    const fineBip = fineSuona + dd.bipMinuti * MINUTO;
    if (passati < fineSuona) return { fase: 'suona', cambio: scaduto + fineSuona, bip: null, prossimo: null };
    if (passati < fineBip) {
      const bip = scaduto + fineSuona + Math.floor((passati - fineSuona) / MINUTO) * MINUTO;
      const prossimo = bip + MINUTO < scaduto + fineBip ? bip + MINUTO : null;
      return { fase: 'bip', cambio: scaduto + fineBip, bip, prossimo };
    }
    return { fase: 'quieta', cambio: null, bip: null, prossimo: null };
  }

  // La fase di quello che suona adesso: conta l'ultima scadenza, così un timer nuovo fa ripartire la suoneria intera.
  function faseDi(timers, ora, d) {
    const accesi = (Array.isArray(timers) ? timers : []).filter((t) => t && t.ringing);
    if (!accesi.length) return null;
    const scaduto = Math.max(...accesi.map((t) => scadutoDa(t, ora)));
    return { scaduto, ...fase(scaduto, ora, d) };
  }

  // Esegue le fasi con i suoni che riceve: `ring(tono, volume)` idempotente, `bip(tono, volume)`, `silenzio()`.
  // `applica` si chiama a ogni aggiornamento (anche ripetuto); null zittisce tutto.
  function regia({ ring, bip, silenzio, setTimeout: st = global.setTimeout, clearTimeout: ct = global.clearTimeout, now = () => Date.now() }) {
    let attesa = null;
    let stato = null;

    function pulisci() {
      if (attesa) ct(attesa);
      attesa = null;
    }

    function passo() {
      attesa = null;
      if (!stato) return;
      const f = fase(stato.scaduto, now(), stato.durate);
      if (f.fase === 'suona') {
        ring(stato.tono, stato.volume);
        attesa = st(passo, Math.max(50, f.cambio - now()));
        return;
      }
      if (stato.fase === 'suona' || stato.fase === null) silenzio();
      if (f.fase === 'bip') {
        // Il bip suona al minuto pieno: un passo arrivato in ritardo (pagina nascosta) non ne fa due di fila.
        if (stato.ultimoBip !== null && now() >= stato.ultimoBip + MINUTO - 1000 && stato.fase === 'bip') {
          bip(stato.tono, stato.volume);
          stato.ultimoBip = f.bip - MINUTO;
        } else if (stato.ultimoBip === null) {
          stato.ultimoBip = f.bip - MINUTO;
        }
        stato.fase = 'bip';
        attesa = st(passo, Math.max(50, f.bip - now()));
        return;
      }
      stato.fase = 'quieta';
    }

    function applica(scaduto, durate, tono, volume) {
      if (scaduto === null || scaduto === undefined) {
        const c = stato !== null;
        stato = null;
        pulisci();
        if (c) silenzio();
        return;
      }
      const chiave = `${scaduto}|${durate.minuti}|${durate.bipMinuti}|${tono}|${volume}`;
      if (stato && stato.chiave === chiave) return;
      const prima = stato;
      pulisci();
      stato = { chiave, scaduto, durate, tono, volume, fase: null, ultimoBip: null };
      // Stessa scadenza con tono o durate nuove: la fase già raggiunta non riparte e i bip non si ripetono.
      if (prima && prima.scaduto === scaduto) { stato.fase = prima.fase; stato.ultimoBip = prima.ultimoBip; }
      if (prima && prima.fase === 'suona' && fase(scaduto, now(), durate).fase !== 'suona') silenzio();
      passo();
    }

    return { applica, fase: () => (stato ? stato.fase : null) };
  }

  global.SN_SUONERIA_TEMPI = { MINUTO, LIMITI, durate, scadutoDa, fase, faseDi, regia };
})(typeof globalThis !== 'undefined' ? globalThis : self);
