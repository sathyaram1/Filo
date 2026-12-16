// Il profilo della modalità leggera (#3148 § 6): per ogni funzione il modello da usare vicino al limite, o «spenta».
// È un DATO: quello vero sta in config/models.profiloLeggero (lo legge anche il server, quindi slug veri); qui solo la
// partenza e la risoluzione, pure. Regole: tests/unit/profiloLeggero.test.mjs.

(function (global) {
  'use strict';

  const A = (global.SN_CONST && global.SN_CONST.ACTIONS) || {};
  const SPENTA = 'spenta';
  const HAIKU = 'anthropic/claude-haiku-4.5';
  // Chi usa già un modello piccolo tiene il suo, col ragionamento più basso che esiste.
  const MENO = Object.freeze({ reasoning: 'off' });
  // La forma di un valore la tiene la politica, che il server incorpora: il server scrive solo ciò che qui si legge.
  const P = global.SN_POLITICA_MODELLI;
  if (!P || typeof P.valoreLeggero !== 'function') throw new Error('profiloLeggero.js vuole politicaModelli.js caricato prima');

  // Assente = come il profilo normale: sicurezza, protezione dei dati e modelli speciali (voce, immagini create).
  const PARTENZA = Object.freeze({
    // Chiesto di persona: Haiku.
    [A.FILO_CHAT]: HAIKU,
    [A.CHAT_PURA]: HAIKU,
    [A.EXPLAIN]: HAIKU,
    [A.EXPLAIN_DEEP]: HAIKU,
    [A.EXPLAIN_LINK]: HAIKU,
    [A.TRANSLATE_SELECTION]: HAIKU,
    [A.TRANSLATE_PAGE]: HAIKU,
    [A.EDIT_TEXT]: HAIKU,
    [A.HELP]: HAIKU,
    [A.DESCRIBE_IMAGE]: HAIKU,
    [A.TRANSCRIBE_IMAGE]: HAIKU,
    [A.FILO_TAB_SEARCH]: HAIKU,
    [A.DECKS_CHAT]: HAIKU,
    [A.DECKS_OPINION]: HAIKU,
    [A.SCACCHISSIMI]: HAIKU,
    [A.FILE_NAME]: HAIKU,
    // Partono da sole solo all'apertura (fermate come precalcolo); «Rigenera» è una richiesta.
    [A.EDITOR_TITLE]: HAIKU,
    [A.EDITOR_SUMMARY]: HAIKU,
    // Tiene la chat sotto la soglia del prezzo alto: spenta, ogni messaggio costerebbe di più.
    [A.FILO_COMPATTAZIONE]: HAIKU,
    // Modelli piccoli già oggi.
    [A.FILO_CHAT_CORSIA]: MENO,
    [A.SPELLCHECK_SEMANTIC]: MENO,
    [A.SPELLCHECK_CONTEXT]: MENO,
    [A.DICTATION_CLEANUP]: MENO,
    [A.DECKS_SEARCH_FILTER]: MENO,
    // Partono da sole e non servono a rispondere.
    [A.FILO_TAB_TRIAGE]: SPENTA,
    [A.FILO_TAB_SUMMARY]: SPENTA,
    [A.ARCHIVE_EMBED]: SPENTA,
    [A.FILO_DASHBOARD]: SPENTA,
    [A.FILO_CHAT_TRIAGE]: SPENTA,
    [A.BT_DISPOSITIVO]: SPENTA,
    [A.WIFI_RETE]: SPENTA,
    [A.FEEDBACK_TITLE]: SPENTA,
    [A.HELP_INTENT_GUESS]: SPENTA,
    [A.HELP_INTENT_JUDGE]: SPENTA,
    [A.DECKS_AUTOTAG]: SPENTA,
  });

  function slug(v) {
    const s = typeof v === 'string' ? v.trim() : '';
    return SLUG_RE.test(s) ? s : '';
  }

  // Un valore della config → la forma pulita, o null se non si capisce (e allora vale il normale).
  function valore(v) {
    if (typeof v === 'string') {
      if (v.trim().toLowerCase() === SPENTA) return SPENTA;
      return slug(v) || null;
    }
    if (!v || typeof v !== 'object') return null;
    const out = {};
    if (slug(v.model)) out.model = slug(v.model);
    const r = typeof v.reasoning === 'string' ? v.reasoning.trim().toLowerCase() : '';
    if (LIVELLI.includes(r)) out.reasoning = r;
    return Object.keys(out).length ? out : null;
  }

  function normalizza(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [azione, v] of Object.entries(raw)) {
      const n = valore(v);
      if (azione && n) out[azione] = n;
    }
    return out;
  }

  // Il profilo che vale: quello di config/models se lo dichiara (anche vuoto: tutto come il normale), se no la partenza.
  function profiloDa(raw) {
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? normalizza(raw) : { ...PARTENZA };
  }

  // null = come il normale; { spenta: true }; { model?, reasoning? }.
  function voce(profilo, azione) {
    const v = valore((profilo || {})[azione]);
    if (!v) return null;
    if (v === SPENTA) return { spenta: true };
    if (typeof v === 'string') return { model: v };
    return { ...v };
  }

  // La catena di tentativi in modalità leggera. Un modello diverso passa da OpenRouter con la stessa chiave, da solo: i
  // ripieghi del normale sono i modelli cari che la modalità evita. Lo stesso modello del normale (o nessun modello
  // detto) tiene la catena col ragionamento abbassato.
  function applica(attempts, v) {
    const lista = Array.isArray(attempts) ? attempts : [];
    if (!v || v.spenta || !lista.length) return lista;
    const or = lista.find((a) => a && a.provider === 'openrouter');
    if (v.model && or && v.model !== lista[0].model) {
      const a = { provider: 'openrouter', apiKey: or.apiKey, model: v.model };
      if (v.reasoning && v.reasoning !== 'auto') a.reasoning = v.reasoning;
      return [a];
    }
    const r = v.reasoning || 'off';
    return lista.map((a) => {
      const { reasoning, ...resto } = a;
      return r === 'auto' ? resto : { ...resto, reasoning: r };
    });
  }

  // Per la pagina dei Modelli predefiniti: il valore di una riga come lo mostra il select.
  // '' = come il normale, 'spenta', '<slug>', 'meno' = stesso modello col ragionamento più basso.
  function sceltaDi(profilo, azione) {
    const v = voce(profilo, azione);
    if (!v) return '';
    if (v.spenta) return SPENTA;
    if (v.model) return v.model;
    return 'meno';
  }
  function daScelta(s) {
    if (!s) return null;
    if (s === SPENTA) return SPENTA;
    if (s === 'meno') return { ...MENO };
    return slug(s) || null;
  }

  global.SN_PROFILO_LEGGERO = Object.freeze({
    SPENTA, HAIKU, PARTENZA, normalizza, profiloDa, voce, applica, sceltaDi, daScelta, slug,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
