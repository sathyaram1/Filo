// L'ingresso senza invito (#3148 § 4), logica PURA: cosa fare con la risposta del server a walletRedeem {} e a
// walletState, quando ricontrollare, e le frasi di chi aspetta. Le chiamate e il disco li fa chi la usa
// (handlers/walletIngresso.js). Regole: tests/unit/ingressoLibero.test.mjs.

(function (global) {
  'use strict';

  const MINUTO_MS = 60 * 1000;
  const RICONTROLLO_MS = 15 * MINUTO_MS;
  // Un server che non risponde si riprova presto, poi ogni quarto d'ora: mai a ogni chiamata.
  const RITENTA_MS = Object.freeze([MINUTO_MS, 5 * MINUTO_MS, RICONTROLLO_MS]);
  // La chiave persa qui si richiede da sola al più una volta al giorno: il server ne conta trenta al mese. Conta la chiave
  // arrivata, o il no di chi le ha finite: un tentativo andato male non costa un giorno senza Filo.
  const RITIRA_OGNI_MS = 24 * 60 * MINUTO_MS;
  // I no che passano da soli in dieci minuti (#1503).
  const RITIRO_NON_ADESSO = Object.freeze(['busy', 'too_soon', 'conflict']);

  const intero = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 1 ? null : Math.floor(Number(v)));
  const istante = (v) => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? t : null; };

  function ritentaTra(tentativi) {
    const n = Math.max(0, Math.floor(Number(tentativi) || 0));
    return RITENTA_MS[Math.min(n, RITENTA_MS.length - 1)];
  }

  // Ogni quarto d'ora, anche in lista per la rete: il posto può arrivare prima dell'ora detta dal server, se l'owner alza
  // il tetto. Se quell'ora è più vicina, si aspetta quella.
  function attesaDa(r, ora) {
    const riapreIl = istante(r && r.riapreIl);
    const motivo = r && r.motivo === 'rete' ? 'rete' : 'pieno';
    const tra = motivo === 'rete' && riapreIl != null && riapreIl > ora
      ? Math.min(RICONTROLLO_MS, Math.max(MINUTO_MS, riapreIl - ora + 30 * 1000)) : RICONTROLLO_MS;
    return { azione: 'attesa', posizione: intero(r && r.posizione), motivo, riapreIl, ricontrollaTra: tra };
  }

  // La risposta di walletRedeem (con o senza codice) → { azione: 'salva'|'attesa'|'ritira'|'fermo'|'ritenta', … }.
  // 'ritira': il server ha la chiave di questa installazione ma qui non c'è (walletReissue).
  function dopoRiscatto(r, { tentativi = 0, ora = Date.now() } = {}) {
    const status = r && r.status;
    if (status === 'ok' && r.key) return { azione: 'salva' };
    if (status === 'attesa') return attesaDa(r, ora);
    if (status === 'already_in') return { azione: 'ritira' };
    if (status === 'disabled') return { azione: 'fermo' };
    return { azione: 'ritenta', ricontrollaTra: ritentaTra(tentativi), errore: String(status || 'internal') };
  }

  // La risposta di walletState mentre si aspetta → { azione: 'riscatta'|'ritira'|'attesa'|'fermo'|'ritenta', … }.
  function dopoStato(s, { tentativi = 0, ora = Date.now() } = {}) {
    if (!s || typeof s !== 'object') return { azione: 'ritenta', ricontrollaTra: ritentaTra(tentativi), errore: 'internal' };
    if (s.configured === false) return { azione: 'ritenta', ricontrollaTra: RICONTROLLO_MS, errore: 'not_configured' };
    if (s.posto === 'si') {
      if (s.disabled === true) return { azione: 'fermo' };
      return s.chiaveDaRitirare ? { azione: 'riscatta' } : { azione: 'ritira' };
    }
    if (s.posto === 'attesa') {
      const a = attesaDa(s, ora);
      // La rete si è riaperta: la richiesta va rifatta, il server non lo fa da sé.
      if (a.motivo === 'rete' && (a.riapreIl == null || a.riapreIl <= ora)) return { azione: 'riscatta' };
      return a;
    }
    return { azione: 'riscatta' };
  }

  // La risposta di walletState quando OpenRouter ha rifiutato la chiave personale (#3460): 'riscatta' se il posto fermo è
  // stato liberato e si richiede, 'fermo' se chi gestisce Filo l'ha spenta, 'ritira' se il posto c'è e la chiave buona si è
  // persa per strada, 'ritenta' se il server non sa dirlo.
  function dopoRifiuto(s) {
    if (!s || typeof s !== 'object' || s.configured === false) return { azione: 'ritenta' };
    if (s.disabled === true) return { azione: 'fermo' };
    if (s.posto === 'si') return { azione: s.chiaveDaRitirare ? 'riscatta' : 'ritira' };
    return { azione: ['no', 'attesa'].includes(s.posto) ? 'riscatta' : 'ritenta' };
  }

  function frasePosizione(posizione) {
    const p = intero(posizione);
    return p ? `sei in lista (posizione ${p})` : 'sei in lista';
  }
  // § 4: una frase sola, in chiaro, con la posizione e la strada della chiave propria. `ritorno`: aveva un posto e l'ha
  // perso stando fermo, e «Filo è al completo» da solo non spiegherebbe perché ieri rispondeva.
  function fraseAttesa(posizione, { ritorno = false } = {}) {
    const perche = ritorno ? 'Non usavi Filo da un po’ e il tuo posto si è liberato' : 'Filo è al completo in questo periodo';
    return `${perche}: ${frasePosizione(posizione)}, ti avviso appena c'è posto. Intanto puoi usare una tua chiave.`;
  }
  const FRASE_FERMO = 'L’accesso di questa installazione è stato sospeso da chi gestisce Filo. Intanto puoi usare una tua chiave OpenRouter.';
  const FRASE_PREPARA = 'Filo sta ancora preparando il tuo accesso: riprova fra qualche minuto. Intanto puoi usare una tua chiave OpenRouter.';
  // Il posto o la chiave non si riescono a richiedere adesso (#3460.1). `riprovaIl`: prima di quell'ora non serve.
  function fraseNonAdesso(riprovaIl = null, ora = Date.now()) {
    const t = istante(riprovaIl == null ? null : new Date(riprovaIl).toISOString());
    let quando = 'fra poco';
    if (t != null && t > ora) {
      const giorno = new Date(t).toDateString() === new Date(ora).toDateString() ? '' : 'domani ';
      quando = `${giorno}dopo le ${new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
    }
    return `Adesso Filo non riesce a richiedere il tuo posto: riprova ${quando}. Intanto puoi usare una tua chiave OpenRouter.`;
  }
  const FRASE_POSTO ='C’è posto: Filo è pronto.';
  const FRASE_BENVENUTO = 'L’invito ha funzionato: Filo è pronto.';

  // Perché Filo non risponde senza chiave, detto a chi scrive: in lista, sospeso, o l'accesso non è ancora pronto.
  function fraseSenzaChiave(posto) {
    if (posto && posto.stato === 'attesa') return fraseAttesa(posto.posizione, { ritorno: posto.ritorno === true });
    if (posto && posto.stato === 'fermo') return FRASE_FERMO;
    return FRASE_PREPARA;
  }

  global.SN_INGRESSO_LIBERO = {
    RICONTROLLO_MS, RITENTA_MS, RITIRA_OGNI_MS, RITIRO_NON_ADESSO, ritentaTra, dopoRiscatto, dopoStato, dopoRifiuto,
    fraseAttesa, fraseSenzaChiave, fraseNonAdesso, FRASE_FERMO, FRASE_PREPARA, FRASE_POSTO, FRASE_BENVENUTO,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
