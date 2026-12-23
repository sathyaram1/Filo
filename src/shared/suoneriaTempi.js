// La suoneria di timer e sveglie che si calma da sola (#1267): suona `minuti`, poi un bip al minuto per
// `bipMinuti`, poi tace. Le fasi, la regia che le esegue e le scelte del tasto destro su chi suona; i suoni veri li
// passa chi la usa (la shell).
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
  // Un passo che arriva tardi (una pagina nascosta strozza i setTimeout a uno al minuto) suona ancora il bip
  // caduto da meno di così; uno più vecchio si salta, e un bip non si ripete.
  const BIP_IN_RITARDO_MS = 55000;

  function regia({ ring, bip, silenzio, setTimeout: st = global.setTimeout, clearTimeout: ct = global.clearTimeout, now = () => Date.now() }) {
    let attesa = null;
    let stato = null;
    let suonando = false;

    function pulisci() {
      if (attesa) ct(attesa);
      attesa = null;
    }
    function zitto() {
      if (suonando) silenzio();
      suonando = false;
    }

    function passo() {
      attesa = null;
      if (!stato) return;
      const ora = now();
      const f = fase(stato.scaduto, ora, stato.durate);
      stato.fase = f.fase;
      if (f.fase === 'suona') {
        ring(stato.tono, stato.volume);
        suonando = true;
        attesa = st(passo, Math.max(50, f.cambio - ora));
        return;
      }
      zitto();
      if (f.fase !== 'bip') return;
      if (stato.ultimoBip !== f.bip && ora - f.bip < BIP_IN_RITARDO_MS) bip(stato.tono, stato.volume);
      stato.ultimoBip = f.bip;
      const dopo = f.prossimo !== null ? f.prossimo : f.cambio;
      attesa = st(passo, Math.max(50, dopo - ora));
    }

    function applica(scaduto, durate, tono, volume) {
      if (scaduto === null || scaduto === undefined) {
        stato = null;
        pulisci();
        zitto();
        return;
      }
      const chiave = `${scaduto}|${durate.minuti}|${durate.bipMinuti}|${tono}|${volume}`;
      if (stato && stato.chiave === chiave) return;
      // Stessa scadenza con tono o durate nuove: un bip già suonato non si ripete.
      const ultimoBip = stato && stato.scaduto === scaduto ? stato.ultimoBip : null;
      pulisci();
      stato = { chiave, scaduto, durate, tono, volume, fase: null, ultimoBip };
      passo();
    }

    return { applica, fase: () => (stato ? stato.fase : null) };
  }

  // Le scelte su chi suona oltre a Ferma, le stesse sull'avviso in cima alla finestra e sulla carta nella home (#2097).
  // `cosa` la esegue chi le mostra; «Ripeti» solo se c'è un timer: una sveglia ha un orario, non una durata.
  const PREFERENZA_SUONERIA = 'filo://preferences/preferences.html#timerRingtone';
  function scelte({ timer = true } = {}) {
    return [
      ...[5, 10].map((minuti) => ({ cosa: 'posponi', minuti, label: `Posponi di ${minuti} minuti`, verbo: 'later', icona: `posponi${minuti}` })),
      ...(timer ? [{ cosa: 'ripeti', label: 'Ripeti con la stessa durata', verbo: 'loop' }] : []),
      { cosa: 'preferenze', label: 'Cambia suoneria', verbo: 'settings' },
    ];
  }

  global.SN_SUONERIA_TEMPI = { MINUTO, LIMITI, durate, scadutoDa, fase, faseDi, regia, scelte, PREFERENZA_SUONERIA };
})(typeof globalThis !== 'undefined' ? globalThis : self);
