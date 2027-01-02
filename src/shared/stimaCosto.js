// Quanto costa un uso tipico di una funzione con un modello (#819): listino di OpenRouter per i token medi della funzione.
// Pura (niente rete, niente Electron): la usano Opzioni, Modelli predefiniti e la chat; il contesto lo compone il main.
// Regole: tests/unit/stimaCosto.test.mjs.

(function (global) {
  'use strict';

  const A = (global.SN_CONST && global.SN_CONST.ACTIONS) || {};

  // Medie prudenti, quando l'utente non ha ancora usato la funzione: stanno sul lato alto di un uso vero, così un
  // modello caro non sembra economico prima del primo uso. `voce`: si paga a durata, non a token.
  const TIPI = Object.freeze({
    conversazione: { prompt: 16000, completion: 900 },
    documento: { prompt: 8000, completion: 800 },
    // I token li calcola la compattazione stessa (SN_FILO_COMPATTAZIONE.usoTipico), dalla soglia di serie.
    compattazione: null,
    traduzione: { prompt: 5000, completion: 5000 },
    testo: { prompt: 3000, completion: 500 },
    breve: { prompt: 1500, completion: 150 },
    immagine: { prompt: 3000, completion: 500 },
    // La foto, gli strumenti e cosa c'è già sopra; il modello ragiona sulle posizioni prima di rispondere.
    foto: { prompt: 5000, completion: 1200 },
    vettori: { prompt: 2000, completion: 0 },
    // Un'immagine creata: i modelli che disegnano la contano come circa 1.300 token d'uscita al prezzo delle immagini.
    generazione: { prompt: 400, completion: 100, immagini: 1300 },
    voce: null,
    // Scacchissimi: regole del gioco più stato della partita e mosse possibili; i modelli ragionano prima di muovere.
    mossa: { prompt: 8000, completion: 2500 },
    // Un pezzo da 60.000 caratteri di commenti; una raccolta da 1.700 commenti ne ha quattro o cinque.
    commenti: { prompt: 17000, completion: 1500 },
    // Una chiamata della riflessione: la giornata letta e un modello che ragiona a lungo prima di decidere.
    riflessione: { prompt: 14000, completion: 3000 },
    // Una chiamata di un compito ricorrente: le pagine lette restano nella conversazione, e a metà giro sono due o tre.
    compito: { prompt: 20000, completion: 800 },
    // Una mail letta in sottofondo: le regole e gli strumenti, uguali per tutte, più il testo della mail.
    mail: { prompt: 5000, completion: 400 },
    // La salute del computer: le regole e l'elenco dei programmi, e un modello che ragiona prima di scrivere due frasi.
    salute: { prompt: 5000, completion: 1500 },
    // La corsia veloce: le domande chiuse pesano più del messaggio, e un modello di decisione non scrive. Fra 3.100 e
    // 3.900 token sul banco (patterns/il-ricordo-si-stacca-dal-rumore.md).
    decisione: { prompt: 3800, completion: 0 },
    // Il guardiano: le sue istruzioni più la conversazione, e poche righe di ragionamento.
    guardiano: { prompt: 2600, completion: 250 },
    // Uno script di un paio di centinaia di righe, con la richiesta.
    script: { prompt: 6000, completion: 400 },
    // Un'app di Gestione: le istruzioni, e un modello che ragiona prima di scrivere qualche decina di righe.
    app: { prompt: 2500, completion: 4000 },
    // Un feedback da classificare: il suo testo, e il nome di una categoria.
    giudizio: { prompt: 2000, completion: 15 },
  });

  const U = (s, p) => ({ s, p });
  const FUNZIONI = {
    [A.FILO_CHAT]: ['conversazione', U('messaggio', 'messaggi')],
    [A.DECKS_CHAT]: ['documento', U('messaggio', 'messaggi')],
    // Senza il contesto di Filo: la conversazione sola, come un documento.
    [A.CHAT_PURA]: ['documento', U('risposta', 'risposte')],
    [A.SCACCHISSIMI]: ['mossa', U('mossa', 'mosse')],
    [A.COMMENTI_RIASSUNTO]: ['commenti', U('pezzo di commenti', 'pezzi di commenti')],
    [A.HELP]: ['documento', U('passo', 'passi')],
    [A.FILO_DASHBOARD]: ['documento', U('aggiornamento', 'aggiornamenti')],
    [A.FILO_COMPATTAZIONE]: ['compattazione', U('compattazione', 'compattazioni')],
    [A.FILO_TAB_TRIAGE]: ['documento', U('riordino', 'riordini')],
    [A.FILO_TAB_SUMMARY]: ['documento', U('scheda', 'schede')],
    [A.EDITOR_SUMMARY]: ['documento', U('riassunto', 'riassunti')],
    [A.TRANSLATE_PAGE]: ['traduzione', U('pagina', 'pagine')],
    [A.EXPLAIN]: ['testo', U('spiegazione', 'spiegazioni')],
    [A.EXPLAIN_DEEP]: ['testo', U('spiegazione', 'spiegazioni')],
    [A.EXPLAIN_LINK]: ['testo', U('spiegazione', 'spiegazioni')],
    [A.TRANSLATE_SELECTION]: ['testo', U('traduzione', 'traduzioni')],
    [A.EDIT_TEXT]: ['testo', U('riscrittura', 'riscritture')],
    [A.SPELLCHECK_SEMANTIC]: ['testo', U('controllo', 'controlli')],
    [A.SPELLCHECK_CONTEXT]: ['testo', U('controllo', 'controlli')],
    [A.DECKS_OPINION]: ['testo', U('parere', 'pareri')],
    [A.HELP_INTENT_GUESS]: ['testo', U('controllo', 'controlli')],
    [A.HELP_INTENT_JUDGE]: ['testo', U('controllo', 'controlli')],
    [A.FILO_TAB_SEARCH]: ['testo', U('ricerca', 'ricerche')],
    [A.MANAGE_SEARCH]: ['testo', U('ricerca', 'ricerche')],
    [A.FILO_CHAT_TRIAGE]: ['breve', U('chat', 'chat')],
    [A.EDITOR_TITLE]: ['breve', U('titolo', 'titoli')],
    [A.FEEDBACK_TITLE]: ['breve', U('segnalazione', 'segnalazioni')],
    [A.FEEDBACK_L0]: ['breve', U('rilettura', 'riletture')],
    [A.FEEDBACK_L0_IMMAGINI]: ['immagine', U('rilettura', 'riletture')],
    [A.DECKS_AUTOTAG]: ['breve', U('giro', 'giri')],
    [A.DECKS_SEARCH_FILTER]: ['breve', U('giro', 'giri')],
    [A.SAFEBROWSE_JUDGE]: ['breve', U('sito', 'siti')],
    [A.GUARDIANO]: ['guardiano', U('controllo', 'controlli')],
    [A.GUARDIANO_SCRIPT]: ['script', U('script', 'script')],
    [A.GEOBLOCK_CLASSIFY]: ['breve', U('pagina', 'pagine')],
    [A.CATEGORIA_SITI]: ['breve', U('categoria', 'categorie')],
    [A.CATEGORIA_PAGINA]: ['breve', U('sito', 'siti')],
    [A.PROVIDER_TEST]: ['breve', U('prova', 'prove')],
    [A.MANAGE_SEARCH_CLASSIFY]: ['breve', U('giro', 'giri')],
    [A.GESTIONE_APP]: ['app', U('app scritta', 'app scritte')],
    [A.GESTIONE_GIUDIZIO]: ['giudizio', U('feedback', 'feedback')],
    [A.FILO_CHAT_CORSIA]: ['decisione', U('messaggio', 'messaggi')],
    [A.DESCRIBE_IMAGE]: ['immagine', U('immagine', 'immagini')],
    [A.TRANSCRIBE_IMAGE]: ['immagine', U('immagine', 'immagini')],
    [A.PHOTO_DATA]: ['immagine', U('foto', 'foto')],
    [A.PHOTO_EDIT]: ['foto', U('passo', 'passi')],
    [A.FILE_NAME]: ['immagine', U('file', 'file')],
    [A.BT_DISPOSITIVO]: ['breve', U('dispositivo', 'dispositivi')],
    [A.WIFI_RETE]: ['breve', U('rete', 'reti')],
    [A.BATTERIA_CONSIGLIO]: ['breve', U('suggerimento', 'suggerimenti')],
    [A.SALUTE_COMPUTER]: ['salute', U('giro', 'giri')],
    [A.PRECARICO_LINK]: ['breve', U('pagina', 'pagine')],
    [A.RIFLESSIONE]: ['riflessione', U('passo', 'passi')],
    [A.COMPITO_RICORRENTE]: ['compito', U('passo', 'passi')],
    [A.POSTA_GIRO]: ['mail', U('mail', 'mail')],
    [A.SCHEDA_PAGINA]: ['breve', U('scheda', 'schede')],
    [A.EMBED_COOKIE_CHECK]: ['immagine', U('riquadro', 'riquadri')],
    [A.IMAGE_GEN]: ['generazione', U('immagine', 'immagini')],
    [A.ARCHIVE_EMBED]: ['vettori', U('scheda', 'schede')],
    [A.TTS]: ['voce', U('lettura', 'letture')],
    [A.TRANSCRIBE_AUDIO]: ['voce', U('dettatura', 'dettature')],
    [A.DICTATION_CLEANUP]: ['breve', U('frase', 'frasi')],
  };
  const FUNZIONE_IGNOTA = ['testo', U('uso', 'usi')];

  // Sotto questi campioni la media dell'utente è rumore: vale quella prudente.
  const CAMPIONI_MINIMI = 3;
  // La media corre sugli ultimi usi: ogni campione nuovo pesa almeno 1/FINESTRA.
  const FINESTRA = 50;
  const SOGLIA_PREDEFINITA = 5;
  const SOGLIA_MAX = 1000;

  function funzione(action) {
    const f = FUNZIONI[action] || FUNZIONE_IGNOTA;
    return { tipo: f[0], unita: f[1] };
  }
  function aConsumo(action) {
    return funzione(action).tipo === 'voce';
  }

  // ── Listino ──────────────────────────────────────────────────────────────
  // OpenRouter dà i prezzi in dollari per token, come stringhe; «-1» vuol dire «variabile» (il router automatico).
  function numeroListino(v) {
    const n = typeof v === 'number' ? v : parseFloat(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  function prezzoDaCatalogo(pricing) {
    if (!pricing || typeof pricing !== 'object') return null;
    const prompt = numeroListino(pricing.prompt);
    const completion = numeroListino(pricing.completion);
    if (prompt == null || completion == null) return null;
    const out = { prompt, completion };
    const req = numeroListino(pricing.request);
    if (req) out.request = req;
    const cache = numeroListino(pricing.input_cache_read);
    if (cache != null) out.cacheRead = cache;
    const immagini = numeroListino(pricing.image_output);
    if (immagini) out.immagineUscita = immagini;
    // Il listino a scaglioni (Haiku 5.5 sopra 100.000 token di prompt costa cinque volte tanto, su tutta la richiesta).
    const sopra = (Array.isArray(pricing.overrides) ? pricing.overrides : [])
      .map((o) => ({ da: numeroListino(o && o.min_prompt_tokens), p: prezzoDaCatalogo({ ...o, overrides: null }) }))
      .filter((o) => o.da && o.p).sort((a, b) => a.da - b.da);
    if (sopra.length) out.oltre = sopra.map((o) => ({ da: o.da, ...o.p }));
    return out;
  }
  // Il prezzo che vale per una richiesta di `token` token di prompt.
  function prezzoPer(prezzo, token) {
    if (!prezzo || !Array.isArray(prezzo.oltre)) return prezzo;
    let p = prezzo;
    for (const o of prezzo.oltre) if (token >= o.da) p = o;
    return p;
  }
  // Il catalogo intero (le voci di `/api/v1/models`) → { id: prezzo }. Le voci senza prezzo leggibile restano fuori.
  function listinoDaCatalogo(voci) {
    const out = Object.create(null);
    for (const m of Array.isArray(voci) ? voci : []) {
      const id = m && typeof m.id === 'string' ? m.id : '';
      const p = id ? prezzoDaCatalogo(m.pricing) : null;
      if (p) out[id] = p;
    }
    return out;
  }
  // `:nitro`, `:floor`, `:online` sono scorciatoie di smistamento che il catalogo non elenca: vale il modello base.
  function prezzoDi(listino, model) {
    if (!listino || !model) return null;
    const id = String(model).trim();
    if (Object.prototype.hasOwnProperty.call(listino, id)) return listino[id];
    const base = id.replace(/:(nitro|floor|online)$/i, '');
    return base !== id && Object.prototype.hasOwnProperty.call(listino, base) ? listino[base] : null;
  }

  // ── Registro d'uso (token medi per funzione) ─────────────────────────────
  // Un campione per uso: token in entrata (di cui letti dalla cache del fornitore), in uscita, dollari se il router
  // li ha detti. Le funzioni a consumo (voce, dettatura) tengono la spesa media per modello: lì i token non dicono niente.
  function aggiungiCampione(registro, action, { prompt = 0, completion = 0, cached = 0, usd = 0, model = '' } = {}) {
    const reg = registro && typeof registro === 'object' ? registro : {};
    if (!action) return reg;
    const r = reg[action] && typeof reg[action] === 'object' ? reg[action] : { n: 0, prompt: 0, completion: 0, cached: 0 };
    const p = Math.max(0, Number(prompt) || 0);
    const c = Math.max(0, Number(completion) || 0);
    const k = Math.min(p, Math.max(0, Number(cached) || 0));
    if (p + c > 0) {
      const n = Math.min((Number(r.n) || 0) + 1, FINESTRA);
      r.prompt = (Number(r.prompt) || 0) + (p - (Number(r.prompt) || 0)) / n;
      r.completion = (Number(r.completion) || 0) + (c - (Number(r.completion) || 0)) / n;
      r.cached = (Number(r.cached) || 0) + (k - (Number(r.cached) || 0)) / n;
      r.n = n;
    }
    const spesa = Number(usd) || 0;
    if (aConsumo(action) && spesa > 0 && model) {
      const modelli = r.modelli && typeof r.modelli === 'object' ? r.modelli : {};
      const m = modelli[model] || { n: 0, usd: 0 };
      const n = Math.min((Number(m.n) || 0) + 1, FINESTRA);
      // In coda l'ultimo usato: oltre dieci modelli esce quello usato meno di recente.
      delete modelli[model];
      modelli[model] = { n, usd: (Number(m.usd) || 0) + (spesa - (Number(m.usd) || 0)) / n };
      const nomi = Object.keys(modelli);
      if (nomi.length > 10) delete modelli[nomi[0]];
      r.modelli = modelli;
    }
    reg[action] = r;
    return reg;
  }

  // I token di un uso tipico: la media dell'utente se ce n'è abbastanza, altrimenti quella prudente del tipo.
  // `parteFissaChat`: quella che il main ha misurato, per la compattazione stimata in una pagina.
  function tokenTipici(action, registro, parteFissaChat) {
    const tipo = funzione(action).tipo;
    const r = registro && registro[action];
    // I token d'uscita di un'immagine creata hanno il loro prezzo, che il registro non separa: vale la media prudente.
    if (tipo !== 'generazione' && r && Number(r.n) >= CAMPIONI_MINIMI && (Number(r.prompt) + Number(r.completion)) > 0) {
      return { prompt: Number(r.prompt) || 0, completion: Number(r.completion) || 0, cached: Number(r.cached) || 0, fonte: 'registro' };
    }
    const LC = global.SN_FILO_COMPATTAZIONE;
    const t = tipo === 'compattazione' ? (LC && global.SN_FILO_CONTESTO ? LC.usoTipico(parteFissaChat) : null) : TIPI[tipo];
    return t ? { prompt: t.prompt, completion: t.completion, ...(t.immagini ? { immagini: t.immagini } : {}), cached: 0, fonte: 'prudente' } : null;
  }

  function costoUsd(prezzo, token) {
    if (!prezzo || !token) return null;
    const cached = Math.min(token.prompt, token.cached || 0);
    const leggeCache = prezzo.cacheRead != null ? prezzo.cacheRead : prezzo.prompt;
    const immagini = (token.immagini || 0) * (prezzo.immagineUscita != null ? prezzo.immagineUscita : prezzo.completion);
    return (token.prompt - cached) * prezzo.prompt + cached * leggeCache + token.completion * prezzo.completion + immagini + (prezzo.request || 0);
  }

  // ── Numeri in parole ─────────────────────────────────────────────────────
  function it(n, decimali) {
    return Number(n).toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 0, maximumFractionDigits: decimali });
  }
  function cifraDollari(v) {
    if (v < 0.0001) return { testo: 'meno di 0,0001 $', circa: false };
    const r = Number(v.toPrecision(2));
    return { testo: `${it(r, 6)} $`, circa: true };
  }
  // Una stima per uso moltiplicata per gli usi di un mese: «circa 0,12 $ al mese». null senza stima.
  function alMese(s, usi) {
    if (!s || !s.ok || !(Number(usi) > 0)) return null;
    return `${quanto(Number(s.usd) * Number(usi))} al mese`;
  }
  // Una cifra in dollari a parole: «circa 0,12 $».
  function quanto(usd) {
    const c = cifraDollari(usd);
    return `${c.circa ? 'circa ' : ''}${c.testo}`;
  }

  // Con la chiave di Filo un modello fuori politica non parte (#830.3), con gli stessi giudizi dell'avviso sotto la catena
  // (#1694.1): `pagaFilo` lo decide nel main modelloParte.pagaFiloPer; i pesi valgono se il registro condiviso li
  // conferma (SN_CONST.pesiConfermati); `catalogoPesi` è il catalogo letto dal main.
  let catalogoVisto = null;
  function filoNonLoPaga(entry, c) {
    const C = global.SN_CONST;
    if (c.pagaFilo !== true || !C || typeof C.creditsAllowModel !== 'function') return false;
    if (Array.isArray(c.catalogoPesi) && c.catalogoPesi !== catalogoVisto && typeof C.registraCatalogoPesi === 'function') {
      C.registraCatalogoPesi(c.catalogoPesi);
      catalogoVisto = c.catalogoPesi;
    }
    return !C.creditsAllowModel(entry.model, C.pesiConfermati(entry, c.pesiCondivisi));
  }

  // Una al giorno: nessuno le ha ancora contate, e il conto al mese serve a confrontare due modelli.
  const IMMAGINI_AL_MESE = 30;
  // Gli sfondi creati si chiedono più di rado delle immagini in chat (#3498).
  const SFONDI_AL_MESE = 10;

  // La corsia veloce (#3271): 30 messaggi al giorno, e un messaggio scritto nella home con la bozza accesa è letto a
  // ogni pausa, circa cinque volte. Preferenze e Opzioni prendono il conto da qui.
  const MESSAGGI_AL_MESE = 900;
  const LETTURE_CON_BOZZA = 5;
  // Il guardiano: 60 controlli al giorno fra azioni, indirizzi e ricordi; il tempo è quello misurato con Haiku 5.5 in una
  // conversazione lunga.
  const CONTROLLI_AL_MESE = 1800;
  const SCRIPT_AL_MESE = 60;
  // `s`: la stima di un messaggio, con dentro le letture che la pagina ha contato (`s.chiamate`).
  function corsiaAlMese(s, { bozza }) {
    return alMese(s, (MESSAGGI_AL_MESE * (bozza ? LETTURE_CON_BOZZA : 1)) / ((s && s.chiamate) || 1));
  }

  // ── La stima ─────────────────────────────────────────────────────────────
  // ctx: { pagaFilo, listino: {id: prezzo}|null, registro, parteFissaChat, prompt?: token della richiesta, risoluzione?,
  // chiamatePerUso?: { [action]: n } per una funzione che a ogni uso chiama il modello più volte }
  // entry: la voce del registro dei modelli ({ provider, model }).
  // → { ok: true, usd, pagaFilo, unita, fonte, breve, perUso, testo } oppure { ok: false, motivo, breve, testo }.
  function stima(action, entry, ctx) {
    const c = ctx || {};
    const { unita } = funzione(action);
    const model = entry && entry.model ? String(entry.model) : '';
    const provider = entry && entry.provider ? String(entry.provider) : 'openrouter';
    const BREVI = { listino: 'listino non disponibile', consumo: 'costo da misurare' };
    const nonNota = (motivo, testo) => ({ ok: false, motivo, unita, breve: BREVI[motivo] || 'prezzo non noto', testo });
    if (!model) return null;
    if (provider !== 'openrouter') return nonNota('fornitore', 'Questo fornitore non pubblica un listino: Filo non stima il costo.');
    if (filoNonLoPaga(entry, c)) {
      return { ok: false, motivo: 'politica', unita, breve: 'solo con la tua chiave', testo: 'Con la chiave di Filo questo modello non si usa: per usarlo metti una tua chiave OpenRouter nella pagina Uso di Filo.' };
    }
    let usd = null;
    let fonte = '';
    const chiamate = Math.max(1, Number(c.chiamatePerUso && c.chiamatePerUso[action]) || 1);
    if (aConsumo(action)) {
      const m = c.registro && c.registro[action] && c.registro[action].modelli && c.registro[action].modelli[model];
      if (!m || !(Number(m.usd) > 0)) {
        return nonNota('consumo', 'Questa funzione si paga a durata, non a token: Filo dice il costo di questo modello dopo che l\'hai usato.');
      }
      usd = Number(m.usd);
      fonte = 'misura';
    } else {
      if (!c.listino) return nonNota('listino', 'Listino di OpenRouter non disponibile adesso: Filo non stima il costo senza.');
      const prezzo = prezzoDi(c.listino, model);
      const IM = global.SN_IMMAGINI_MODELLI;
      const C = global.SN_CONST;
      if (funzione(action).tipo === 'generazione' && IM && ((prezzo && prezzo.immagini) || (C && C.imageProducerRule && C.imageProducerRule(model)))) {
        // Si paga a immagine: il prezzo a token del catalogo è quello della variante più economica, e mentirebbe.
        usd = IM.prezzoImmagine(prezzo && prezzo.immagini, IM.qualitaPer(model, entry.quality), c.risoluzione);
        if (usd == null) return nonNota('modello', 'Il prezzo per immagine di questo modello non è arrivato da OpenRouter: Filo non stima il costo senza.');
        fonte = 'immagine';
      } else {
        if (!prezzo) return nonNota('modello', 'OpenRouter non elenca un prezzo per questo modello: Filo non stima il costo senza.');
        const tipici = tokenTipici(action, c.registro, c.parteFissaChat);
        if (!tipici) return nonNota('consumo', 'Filo non sa ancora quanti token usa questa funzione: non stima il costo senza.');
        // La richiesta vera, quando si sa: sue la grandezza e lo scaglione del listino; la risposta resta quella tipica.
        const token = c.prompt > 0 ? { ...tipici, prompt: c.prompt } : tipici;
        usd = costoUsd(c.prompt > 0 ? prezzoPer(prezzo, c.prompt) : prezzo, token) * chiamate;
        fonte = tipici.fonte;
      }
    }
    const cifra = cifraDollari(usd);
    const perUso = `${cifra.circa ? 'circa ' : ''}${cifra.testo} per ${unita.s}`;
    const da = fonte === 'registro' ? `dal listino di OpenRouter e dai token medi dei tuoi ultimi ${unita.p}`
      : fonte === 'misura' ? 'da quanto è costato in media con questo modello'
        : fonte === 'immagine' ? 'dal prezzo di oggi su OpenRouter'
          : 'dal listino di OpenRouter e da una media prudente per questa funzione (non l\'hai ancora usata abbastanza)';
    const s = {
      ok: true, usd, pagaFilo: c.pagaFilo === true, unita, fonte,
      breve: `${cifra.circa ? '≈ ' : ''}${cifra.testo}`,
      perUso,
      testo: `${perUso.charAt(0).toUpperCase()}${perUso.slice(1)}, ${da}.`,
    };
    if (action === A.FILO_CHAT_CORSIA) {
      const letture = { ...s, chiamate };
      const bozza = chiamate > 1;
      return { ...letture, testo: `${s.testo}${bozza ? ` Un messaggio scritto nella home è letto circa ${chiamate} volte, perché Filo si prepara mentre scrivi.` : ''} Con 30 messaggi al giorno, ${corsiaAlMese(letture, { bozza })}.` };
    }
    if (action === A.GUARDIANO) {
      const tempo = /claude-haiku-5\.5/.test(model) ? ', in circa 2,5 secondi l\'uno' : '';
      return { ...s, testo: `${s.testo} Con 60 controlli al giorno, ${alMese(s, CONTROLLI_AL_MESE)}${tempo}.` };
    }
    if (action === A.GUARDIANO_SCRIPT) {
      return { ...s, testo: `${s.testo} Con 2 script al giorno, ${alMese(s, SCRIPT_AL_MESE)}. Più lo script è lungo, più costa e più si aspetta.` };
    }
    if (fonte !== 'immagine') return s;
    const attesa = global.SN_IMMAGINI_MODELLI.attesa(model, c.risoluzione);
    return {
      ...s,
      attesa,
      breve: `${s.breve}${attesa ? ` · ${attesa}` : ''}`,
      testo: `${s.testo} Con ${IMMAGINI_AL_MESE} immagini, ${alMese(s, IMMAGINI_AL_MESE)}.${attesa ? ` Ognuna arriva in ${attesa}.` : ''}`,
    };
  }

  // La soglia dell'avviso dalle impostazioni: assente = 5 volte; 0 = mai.
  function soglia(settings) {
    const raw = settings && settings.costoModelli ? settings.costoModelli.soglia : undefined;
    if (raw === undefined || raw === null || raw === '') return SOGLIA_PREDEFINITA;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return SOGLIA_PREDEFINITA;
    return Math.min(SOGLIA_MAX, n);
  }

  // L'avviso accanto a una scelta: solo se paga Filo (il limite della settimana finisce prima), solo se il modello costa
  // più di `soglia` volte quello predefinito per la funzione. Informa e basta: la scelta resta salvata.
  // `scelta` e `predefinita` sono esiti di `stima`; `nome` è come l'utente chiama il modello.
  function avviso({ scelta, predefinita, soglia: s, nome } = {}) {
    if (!scelta || !scelta.ok || !scelta.pagaFilo) return '';
    if (!predefinita || !predefinita.ok || !(predefinita.usd > 0)) return '';
    const limite = Number(s);
    if (!(limite > 0)) return '';
    const volte = scelta.usd / predefinita.usd;
    if (!(volte > limite)) return '';
    const chi = nome ? `Con ${nome}` : 'Con questo modello';
    return `${chi} il limite della settimana finisce prima: ogni ${scelta.unita.s} costa circa ${it(Math.round(volte), 0)} volte quello del modello predefinito.`;
  }

  // Il modello dietro un nome della catena: la voce del registro, o un id grezzo del router (con «/» o «:»).
  function voceDi(ref, registry) {
    const nick = String(ref == null ? '' : ref).trim();
    if (!nick) return null;
    const e = registry && Object.prototype.hasOwnProperty.call(registry, nick) ? registry[nick] : null;
    if (e && e.provider && e.model) {
      return {
        provider: String(e.provider), model: String(e.model),
        ...(e.weights != null ? { weights: String(e.weights) } : {}), ...(e.quality ? { quality: String(e.quality) } : {}),
      };
    }
    if (e && e.openrouter) return { provider: 'openrouter', model: String(e.openrouter) };
    if (!e && /[/:]/.test(nick)) return { provider: 'openrouter', model: nick };
    return null;
  }

  // Stima e avviso di un nome della catena, contro il modello predefinito della funzione (`ctx.predefiniti[action]`).
  // `nome` è come l'avviso chiama il modello; '' vale «questo modello».
  function valuta(action, ref, registry, ctx, nome = String(ref).trim()) {
    const c = ctx || {};
    const s = stima(action, voceDi(ref, registry), c);
    if (!s) return null;
    const p = c.predefiniti && c.predefiniti[action] ? stima(action, c.predefiniti[action], c) : null;
    return { ...s, avviso: avviso({ scelta: s, predefinita: p, soglia: c.soglia, nome }) };
  }

  // Il modello nuovo contro quello che la funzione usa adesso, per il primo della catena (#1346): la frase che l'OK
  // della chat mostra. `nuovo` e `adesso` sono { ref, registry }. '' se sono lo stesso modello.
  const PARI = 0.1;
  function confronto(action, nuovo, adesso, ctx) {
    const voceN = nuovo ? voceDi(nuovo.ref, nuovo.registry) : null;
    const voceA = adesso ? voceDi(adesso.ref, adesso.registry) : null;
    if (!voceA) return 'Adesso questa funzione non ha un modello: non c\'è un costo con cui confrontarlo.';
    if (voceN && voceN.model === voceA.model && (voceN.quality || '') === (voceA.quality || '')) return '';
    const sN = voceN ? stima(action, voceN, ctx) : null;
    const sA = stima(action, voceA, ctx);
    const chi = `quello che usa adesso («${String(adesso.ref).trim()}»)`;
    if (!sN || !sN.ok || !sA || !sA.ok || !(sA.usd > 0)) return `Non so dire se costa più o meno di ${chi}: manca il prezzo di uno dei due.`;
    const volte = sN.usd / sA.usd;
    const cifre = `${sN.perUso} contro ${sA.perUso}`;
    if (Math.abs(volte - 1) <= PARI) return `Costa più o meno come ${chi}: ${cifre}.`;
    if (volte > 1) return `Costa di più di ${chi}${volte >= 2 ? `, circa ${it(Math.round(volte), 0)} volte` : ''}: ${cifre}.`;
    return `Costa di meno di ${chi}${volte <= 0.5 ? `, circa ${it(Math.round(1 / volte), 0)} volte meno` : ''}: ${cifre}.`;
  }

  global.SN_STIMA_COSTO = {
    TIPI, CAMPIONI_MINIMI, FINESTRA, SOGLIA_PREDEFINITA, SOGLIA_MAX, IMMAGINI_AL_MESE, SFONDI_AL_MESE, LETTURE_CON_BOZZA, corsiaAlMese,
    funzione, aConsumo, listinoDaCatalogo, prezzoDaCatalogo, prezzoDi, prezzoPer, aggiungiCampione, tokenTipici, costoUsd,
    stima, soglia, avviso, voceDi, valuta, confronto, alMese, quanto, cifraDollari,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
