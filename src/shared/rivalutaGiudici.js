// Perché un giudice non ha votato e com'è andata una ri-valutazione, in parole per l'owner. Le cause le scrive il server
// (classifyJudgeError). PURO: niente DOM, niente altri SN_*. Prove: tests/unit/manageReview.test.mjs.

(function (global) {
  'use strict';

  // Ri-valutazione dei «non filtrati», un id per chiamata: `recovered` (un giudice mancante ha
  // votato), `wasted` (crediti spesi a vuoto), `budget` (riprovare), `noop`, `error`.
  function classifyReevalResult(r) {
    if (!r || r.ok === false) return { outcome: 'error', recovered: 0 };
    if (r.remaining) return { outcome: 'budget', recovered: 0 };
    const det = (Array.isArray(r.results) && r.results[0]) || r;
    if (det && det.ok === false) return { outcome: 'error', recovered: 0 };
    const recovered = Math.max(0, Number(det && det.recovered) || 0);
    const errorKind = (det && det.errorKind) || null;
    // Run completa (mai giudicato / L1 sbloccato): produce un pipeline nuovo, non ha il
    // concetto di «recuperati» → è sempre progresso reale.
    if (det && det.fullRun) return { outcome: 'recovered', recovered: recovered || 1, errorKind };
    if (recovered > 0) return { outcome: 'recovered', recovered, errorKind };
    // Ha ritentato dei giudici senza recuperarne nessuno: crediti spesi, feedback ancora
    // bianco. `errorKind` dice PERCHÉ.
    if (Number(det && det.attempted) > 0) return { outcome: 'wasted', recovered: 0, errorKind };
    return { outcome: 'noop', recovered: 0, errorKind };
  }

  // Traduce la causa tecnica del fallimento dei giudici in una frase per l'owner.
  // null/'other' → null (nessun messaggio specifico, resta quello generico).
  function reevalErrorHint(errorKind) {
    switch (errorKind) {
      case 'credit':
        return 'Il credito OpenRouter della chiave dei giudici è esaurito: ricaricalo per far girare i giudici.';
      case 'key_limit':
        return 'La chiave dei giudici ha raggiunto il suo tetto di spesa: alzalo su OpenRouter per far girare i giudici.';
      case 'auth':
        return 'La chiave OpenRouter dei giudici è assente o non valida: reimpostala in Automazioni, fra i Modelli di supporto.';
      case 'rate_limit':
        return 'Il provider dei giudici è sovraccarico (limite di richieste): riprova tra poco.';
      case 'bad_request':
        return 'Un modello dei giudici non è valido o non esiste più: controlla i modelli in Automazioni, fra i Modelli di supporto.';
      case 'zdr':
        return 'Un modello dei giudici non ha host che promettono di non conservare i dati, e i giudici non ripiegano su chi li conserva: cambialo in Automazioni, fra i Modelli di supporto.';
      case 'no_host':
        return 'Un modello dei giudici non ha host ammessi dalla politica sui modelli: cambialo in Automazioni, fra i Modelli di supporto.';
      case 'timeout':
        return 'I giudici non hanno risposto in tempo: alza il "Timeout dei giudici" in Automazioni se usi modelli lenti.';
      case 'non_decifrabile':
        return 'Il server non riesce ancora a decifrare il feedback: l’allarme dice cosa riparare.';
      case 'allegato_non_visto':
        return 'Un allegato non si apre ancora: nessun giudice è ripartito e non si è speso niente.';
      case 'testo_rovinato':
        return 'Il testo è arrivato rovinato: non c’è niente da rileggere.';
      default:
        return null;
    }
  }

  // Perché un giudice non ha votato, dalla causa che il server scrive nel pipeline (#851); '' se non c'è. Il modello
  // lo legge solo l'owner, come nel titolo di un verdetto.
  function judgeFailureText(fb, judgeName, { owner = false } = {}) {
    const p = fb && fb.pipeline;
    const l = p && typeof p === 'object' && Array.isArray(p.judgeFailures) ? p.judgeFailures : [];
    const f = l.find((x) => x && typeof x === 'object' && x.judge === judgeName);
    if (!f) return '';
    const model = owner && typeof f.model === 'string' ? f.model.trim() : '';
    const di = model ? `di «${model}»` : 'del modello di questo giudice';
    const rimedio = owner ? ' Cambia modello in Automazioni, fra i Modelli di supporto.' : '';
    if (f.kind === 'zdr') return `Nessun host ${di} promette di non conservare i dati: il giudizio è fallito invece di ripiegare su chi li conserva.${rimedio}`;
    if (f.kind === 'no_host') return `Nessun host ${di} è ammesso dalla politica sui modelli: il giudizio è fallito invece di ripiegare.${rimedio}`;
    const hint = reevalErrorHint(f.kind);
    if (hint) return hint;
    const msg = owner && typeof f.message === 'string' ? f.message.trim() : '';
    return msg ? `Il giudice non ha risposto: ${msg}` : '';
  }

  // Quanti 'wasted' di fila tollerare prima di fermare tutto: se i giudici falliscono a vuoto
  // è quasi certo un problema di configurazione o di credito, e bruciare crediti non serve.
  const REEVAL_WASTE_LIMIT = 3;

  const api = { classifyReevalResult, reevalErrorHint, judgeFailureText, REEVAL_WASTE_LIMIT };
  global.SN_RIVALUTA_GIUDICI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
