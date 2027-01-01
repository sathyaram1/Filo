// Il profilo della modalità leggera (#3148 § 6): per ogni funzione il modello da usare vicino al limite, o «spenta».
// È un DATO: quello vero sta in config/models.profiloLeggero (lo legge anche il server, quindi slug veri); qui solo la
// partenza e la risoluzione, pure. Regole: tests/unit/profiloLeggero.test.mjs.

(function (global) {
  'use strict';

  const A = (global.SN_CONST && global.SN_CONST.ACTIONS) || {};
  // La forma di un valore la tiene la politica, che il server incorpora: il server scrive solo ciò che qui si legge.
  const P = global.SN_POLITICA_MODELLI;
  if (!P || typeof P.valoreLeggero !== 'function') throw new Error('profiloLeggero.js vuole politicaModelli.js caricato prima');
  const SPENTA = P.LEGGERA_SPENTA;
  // A credito finito il server ammette solo i modelli della sua partenza (MODELLI_LEGGERI_DEFAULT in
  // functions/src/wallet/limite.js di filo-security): un modello nuovo qui va aggiunto anche lì, prima dell'uscita.
  const HAIKU = 'anthropic/claude-haiku-5.5';
  const NOME_HAIKU = `Haiku ${HAIKU.split('-').pop()}`;
  // Chi usa già un modello piccolo tiene il suo, col ragionamento più basso che esiste.
  const MENO = Object.freeze({ reasoning: 'off' });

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
    [A.PHOTO_DATA]: HAIKU,
    [A.PHOTO_EDIT]: HAIKU,
    [A.FILO_TAB_SEARCH]: HAIKU,
    [A.DECKS_CHAT]: HAIKU,
    [A.DECKS_OPINION]: HAIKU,
    [A.SCACCHISSIMI]: HAIKU,
    [A.COMMENTI_RIASSUNTO]: HAIKU,
    [A.FILE_NAME]: HAIKU,
    [A.COMPITO_RICORRENTE]: HAIKU,
    [A.POSTA_GIRO]: HAIKU,
    [A.SALUTE_COMPUTER]: HAIKU,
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
    [A.RIFLESSIONE]: SPENTA,
    [A.BATTERIA_CONSIGLIO]: SPENTA,
    [A.FEEDBACK_TITLE]: SPENTA,
    [A.HELP_INTENT_GUESS]: SPENTA,
    [A.HELP_INTENT_JUDGE]: SPENTA,
    [A.DECKS_AUTOTAG]: SPENTA,
  });

  const slug = P.slugDelRouter;
  // Un valore della config → la forma pulita, o null se non si capisce (e allora vale il normale).
  const valore = P.valoreLeggero;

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

  const NOMI = Object.freeze({ '': 'Come il normale', meno: 'Stesso modello, meno ragionamento', [SPENTA]: 'Spenta', [HAIKU]: NOME_HAIKU });
  const nomeDi = (scelta) => NOMI[scelta] || scelta;

  global.SN_PROFILO_LEGGERO = Object.freeze({
    SPENTA, HAIKU, NOME_HAIKU, PARTENZA, normalizza, profiloDa, voce, applica, sceltaDi, daScelta, slug, NOMI, nomeDi,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
