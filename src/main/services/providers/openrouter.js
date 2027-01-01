// Provider OpenRouter — client minimale con supporto streaming SSE.
//
// Oltre alle chat, dal router passano anche le tre funzioni che prima avevano
// bisogno dell'API diretta di un produttore: lettura ad alta voce
// (/audio/speech), dettatura (/audio/transcriptions) e indicizzazione
// (/embeddings). Stessa chiave, stessa lista di esclusione dei fornitori, e —
// dove il router non lo dice nella risposta — lo stesso riscontro su chi ha
// davvero servito, chiesto a posteriori (lookupServedBy). I classificatori
// (decisioni a domande chiuse) hanno il loro endpoint: `decisions`.

(function (global) {
  'use strict';

  const Ragionamento = require('./ragionamentoRimandato');
  const {
    costoDichiarato, costoDaUsage, costUsdOf, cachedPromptTokens, cacheDetta, reasoningTokensOf, cacheWriteTokens, extractServedBy,
  } = require('./usoOpenRouter');
  require('../../../shared/filoContesto.js');

  const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
  const MODELS_ENDPOINT = 'https://openrouter.ai/api/v1/models';
  const SPEECH_ENDPOINT = 'https://openrouter.ai/api/v1/audio/speech';
  const TRANSCRIPTIONS_ENDPOINT = 'https://openrouter.ai/api/v1/audio/transcriptions';
  const EMBEDDINGS_ENDPOINT = 'https://openrouter.ai/api/v1/embeddings';
  // I classificatori (Jev) non passano dalla chat: hanno un endpoint loro, ancora in alfa sul router.
  const DECISIONS_ENDPOINT = 'https://openrouter.ai/api/alpha/decisions';
  const GENERATION_ENDPOINT = 'https://openrouter.ai/api/v1/generation';
  const AUTH_KEY_ENDPOINT = 'https://openrouter.ai/api/v1/auth/key';
  const CREDITS_ENDPOINT = 'https://openrouter.ai/api/v1/credits';

  function buildHeaders(apiKey) {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      // Header raccomandati da OpenRouter: opzionali, utili per la fairness dei rate limit.
      'HTTP-Referer': 'https://filo.local',
      'X-Title': 'Filo',
    };
  }

  // Il punto unico in cui la chiave entra in una chiamata (#629). Ogni
  // funzione qui sotto passa di qua, così il ripiego vale per tutte: chat,
  // spiega, traduci, voce, dettatura, vettori. Se OpenRouter rifiuta la
  // CHIAVE (401, 402, 403) e chi tiene le chiavi (SN_WALLET_MAIN, nel main)
  // ne conosce una di riserva per quella con cui si è partiti — la chiave
  // personale del portafoglio, quando la chiamata era partita con la chiave
  // scritta dall'utente — si rifà subito la stessa richiesta con la riserva,
  // nella stessa risposta. Rete, 429, 5xx e gli errori di modello non
  // c'entrano con la chiave e non passano di qui. Torna la risposta da
  // leggere più:
  //   keyUsed    la chiave che ha servito davvero (per le letture a posteriori,
  //              che vogliono la stessa chiave della generazione);
  //   keySource  'own' | 'personal' | 'factory' | '' — chi la registra decide
  //              da qui se la riga d'uso va scritta;
  //   keyFallback { status } se il ripiego è avvenuto, altrimenti null.
  // Se anche la riserva rifiuta, l'errore che risale è il SUO (con la
  // personale un 402 è il limite della settimana), e il rifiuto della chiave
  // propria resta comunque registrato: la pagina dell'uso lo mostra.
  // La prova di una chiave non ripiega (SN_WALLET_MAIN.senzaRipiego).
  // `makeInit(chiave, { own })` riceve anche se quella chiave è la propria: con l'interruttore della chiave propria
  // (#962) il corpo cambia lista di esclusione, e il ripiego sulla personale riparte con l'intera. `ripiegoAmmesso`, se
  // c'è, decide prima del ripiego se la personale ammette la chiamata: dove il router non applica la lista (voce,
  // dettatura) la si controlla qui, e se non la ammette il rifiuto della chiave propria risale com'è.
  // `model` e `providerRouting` servono alla politica (#830): con la chiave di Filo la richiesta di un modello fuori
  // politica non parte, e la chiave propria rifiutata non ripiega su quella.
  // `tettoPagabile`: la chiamata ha un tetto della risposta (`makeInit` riceve anche `tetto`), e un 402 «can only afford N»
  // la rifà con la stessa chiave a N prima di qualunque ripiego: il credito regge una risposta normale (#1302.2).
  async function fetchWithKey(url, apiKey, makeInit, { ripiegoAmmesso = null, model = '', providerRouting = null, tettoPagabile = false, tettoChiesto = null } = {}) {
    const startSource = await keySourceOf(apiKey);
    if (PAGA_FILO.has(startSource) && !(await ammessoDallaPolitica(model, providerRouting))) throw erroreFuoriPolitica(model);
    let tettoSceso = null;
    let keyUsed = apiKey;
    // Un 401 sulla chiave personale: è stata spenta mentre Filo stava fermo. Chi tiene le chiavi ne chiede una nuova e
    // la stessa richiesta riparte; se per adesso non c'è, l'errore dice perché (#3460).
    const invia = async (key, own) => {
      const r = await inviaCon(key, own);
      const K401 = global.SN_WALLET_MAIN;
      if (r.status !== 401 || own || typeof K401?.chiaveRifiutata !== 'function') return r;
      let esito = null;
      try { esito = await K401.chiaveRifiutata(key); } catch (_) {}
      if (esito && esito.key) { keyUsed = esito.key; return inviaCon(esito.key, own); }
      if (esito && esito.frase) throw Object.assign(new Error(esito.frase), { code: 'NO_API_KEY', provider: 'openrouter' });
      return r;
    };
    const inviaCon = async (key, own) => {
      const r = await fetch(url, makeInit(key, { own }));
      if (r.ok || r.status !== 402 || !tettoPagabile) return r;
      const n = tettoDelCredito(await r.clone().text().catch(() => ''), tettoChiesto);
      if (n == null) return r;
      const r2 = await fetch(url, makeInit(key, { own, tetto: n }));
      if (r2.ok) tettoSceso = { chiesto: tettoChiesto || null, usato: n };
      return r2;
    };
    let res = await invia(apiKey, startSource === 'own');
    let keyFallback = null;
    const W = global.SN_WALLET;
    const K = global.SN_WALLET_MAIN;
    if (!res.ok && W && W.isKeyRefusalStatus(res.status) && K && typeof K.alternativeKeyFor === 'function') {
      // Un 403 è un rifiuto della chiave solo se il corpo non parla di
      // moderazione: un testo segnalato lo è con qualunque chiave, e la
      // risposta deve risalire com'è (il corpo resta da leggere per chi la
      // racconta all'utente).
      const detail = (await res.clone().text().catch(() => '')).slice(0, 300);
      let alt = null;
      if (W.isKeyRefusal(res.status, detail)) {
        try { alt = await K.alternativeKeyFor(apiKey); } catch (_) { alt = null; }
      }
      if (alt && alt.key && !(await ammessoDallaPolitica(model, providerRouting))) {
        try { await K.noteOwnKeyRefusal({ status: res.status, detail, served: false }); } catch (_) {}
        contaRipiego(res.status, 'non_ammesso');
        throw erroreFuoriPolitica(model, { chiaveRifiutata: res.status });
      }
      if (alt && alt.key && typeof ripiegoAmmesso === 'function') {
        let ammesso = false;
        try { ammesso = await ripiegoAmmesso(); } catch (_) { ammesso = false; }
        if (!ammesso) {
          try { await K.noteOwnKeyRefusal({ status: res.status, detail, served: false }); } catch (_) {}
          contaRipiego(res.status, 'non_ammesso');
          alt = null;
        }
      }
      if (alt && alt.key) {
        const refused = { status: res.status, detail };
        // Il rifiuto si annota DOPO il ripiego: la pagina dell'uso dice che ha
        // risposto la chiave di Filo solo se la personale ha risposto davvero.
        let ripiego = null;
        keyUsed = alt.key;
        try {
          ripiego = await invia(alt.key, false);
        } catch (e) {
          try { await K.noteOwnKeyRefusal({ ...refused, served: false }); } catch (_) {}
          contaRipiego(refused.status, 'fallito');
          // Nessun posto su cui ripiegare: il guasto da dire è quello della chiave propria, che l'utente può curare.
          if (!e || e.code !== 'NO_API_KEY') throw e;
          keyUsed = apiKey;
        }
        if (ripiego) {
          res = ripiego;
          try { await K.noteOwnKeyRefusal({ ...refused, served: res.ok }); } catch (_) {}
          contaRipiego(refused.status, res.ok ? 'riuscito' : 'fallito');
          keyFallback = { status: refused.status, from: 'own', to: alt.source || 'personal' };
          if (!res.ok) keyFallback.failed = res.status;
        }
      }
    }
    const keySource = keyUsed === apiKey ? startSource : await keySourceOf(keyUsed);
    // La chiave propria ha appena servito una chiamata: il rifiuto ricordato
    // nella pagina dell'uso (se c'era) non vale più, e spesa e residuo sono cambiati.
    if (res.ok && keySource === 'own' && K && typeof K.noteOwnKeySuccess === 'function') {
      try { K.noteOwnKeySuccess().catch(() => {}); } catch (_) {}
    }
    // Anche sulla risposta: così l'errore che httpError costruisce da un
    // rifiuto sa con quale chiave si era partiti e se il ripiego c'è stato
    // (e ha fallito), e chi lo racconta all'utente può dirlo per esteso.
    try { res.keySource = keySource; res.keyFallback = keyFallback; } catch (_) {}
    return { res, keyUsed, keySource, keyFallback, ...(tettoSceso && res.ok ? { tettoSceso } : {}) };
  }

  // Il tetto che il credito rimasto paga, dal 402 del router («can only afford 20000»); null se non lo dice, se non è
  // sotto il tetto chiesto o se è sotto il minimo utile: lì il limite della settimana è raggiunto davvero (#3148).
  const PUO_PAGARE = /can only afford\s+([\d.,]+)/i;
  function tettoDelCredito(errText, chiesto) {
    const n = numeroIn(String(errText || ''), PUO_PAGARE);
    if (!n || n < TETTO_MINIMO) return null;
    return Number(chiesto) > 0 && n >= Number(chiesto) ? null : Math.floor(n);
  }

  // Il ripiego dalla chiave propria alla personale, per status ed esito: lo contano i contatori del servizio (#1472).
  function contaRipiego(status, esito) {
    try { require('../contatoriServizio').misura('ripiegoChiave', status, esito); } catch (_) {}
  }

  // Chiavi che paga Filo. Una chiave di provenienza ignota ('') è quella dei test senza portafoglio.
  const PAGA_FILO = new Set(['personal', 'factory']);
  async function ammessoDallaPolitica(model, routing) {
    const C = global.SN_CONST;
    if (!model || !C || typeof C.creditsAllowModelLetto !== 'function') return true;
    return C.creditsAllowModelLetto(model, routing && routing.weights);
  }
  // Il codice e la frase del «nessun host ammesso» (#828); chi conosce la funzione la ricompone (modelGate).
  function erroreFuoriPolitica(model, { chiaveRifiutata = 0 } = {}) {
    const CE = global.SN_CHAT_ERRORS;
    const err = new Error(`NO_ALLOWED_HOST ${model}`);
    err.code = 'NO_ALLOWED_HOST';
    err.reason = 'crediti';
    err.provider = 'openrouter';
    err.model = model;
    err.hosts = [];
    if (chiaveRifiutata) err.chiaveRifiutata = chiaveRifiutata;
    if (CE && typeof CE.motivoChiaveDiFilo === 'function') {
      err.motivo = CE.motivoChiaveDiFilo(!!chiaveRifiutata);
      err.message = CE.fraseNessunHost({ modello: model, motivo: err.motivo, rimedio: CE.rimedioChiaveDiFilo('opzioni', !!chiaveRifiutata) });
    }
    console.warn(`[Filo policy] "${model}" non è fra i modelli che la chiave di Filo paga: ${chiaveRifiutata ? 'niente ripiego dalla chiave propria' : 'richiesta non partita'}`);
    return err;
  }

  // Da dove viene una chiave ('own' | 'personal' | 'factory'), per chi tiene le chiavi; '' se non c'è chi lo sa.
  async function keySourceOf(apiKey) {
    const K = global.SN_WALLET_MAIN;
    if (!K || typeof K.keySourceOf !== 'function') return '';
    try { return (await K.keySourceOf(apiKey)) || ''; } catch (_) { return ''; }
  }

  // La lista di esclusione di una chiamata (#962): pagata con la chiave propria a interruttore acceso vale la sua
  // (`ownKeyIgnore`), pagata con la chiave di Filo, anche dopo un ripiego, sempre l'intera.
  function excludedFor(routing, ownKey) {
    const r = routing && typeof routing === 'object' ? routing : {};
    const list = ownKey && Array.isArray(r.ownKeyIgnore) ? r.ownKeyIgnore : r.ignore;
    return Array.isArray(list) ? list.filter(Boolean) : [];
  }

  // Parte con la chiave propria e una lista sua? Chi tiene le chiavi si interroga solo se la lista c'è.
  async function startsOwn(apiKey, routing) {
    if (!routing || !Array.isArray(routing.ownKeyIgnore)) return false;
    return (await keySourceOf(apiKey)) === 'own';
  }

  // Traduce il livello di reasoning scelto dall'owner (#369) nel campo
  // `reasoning` che OpenRouter capisce. `wantThoughts` = il caller vuole anche i
  // token di ragionamento in streaming (onReasoning). Ritorna null se non c'è
  // nulla da chiedere (auto senza streaming = comportamento di prima).
  //   - 'off'  → { enabled: false }         (chiede al modello di non ragionare)
  //   - low/medium/high → { effort: <lvl> } (sforzo esplicito, quando supportato)
  // I modelli che non ragionano ignorano il campo: è best-effort.
  function reasoningField(level, wantThoughts) {
    if (level === 'off') return { enabled: false };
    const out = {};
    if (level === 'low' || level === 'medium' || level === 'high') out.effort = level;
    if (wantThoughts) out.enabled = true;
    return Object.keys(out).length ? out : null;
  }

  // Blocco `provider` per il routing (politica sui fornitori, #421). OpenRouter
  // di suo sceglie l'host col prezzo migliore, che può essere il produttore del
  // modello — escluso dalla politica di Filo. Con `ignore` gli diciamo quali NON
  // usare (forme base dei produttori); se dopo l'esclusione non resta nessun host
  // ammesso OpenRouter risponde con un errore, che risale come un normale errore
  // provider: la richiesta FALLISCE in modo evidente invece di passare da un host
  // escluso. `sort` sceglie l'ordine fra gli ammessi (latency/throughput) invece
  // del prezzo. `allow_fallbacks` resta acceso: fra gli host AMMESSI il ripiego
  // serve. Un modello da comprare solo dal produttore (#904) porta `only` anche senza `routing`, e
  // nessun ripiego: se il produttore non risponde l'errore deve vedersi (#1059).
  // Per lui anche `order` con il produttore primo, e niente `sort` che lo scavalchi (#1583): col solo `only` il router
  // ha servito Claude da AWS coi suoi crediti, e la chiave Anthropic dell'owner data a OpenRouter (BYOK) restava ferma.
  // `ownKey`: la chiamata è pagata con la chiave propria (la lista la sceglie excludedFor).
  function providerBlock(routing, model, { tools = false, ownKey = false } = {}) {
    const p = {};
    const r = routing && typeof routing === 'object' ? routing : {};
    const ignore = excludedFor(r, ownKey);
    if (ignore.length) p.ignore = ignore;
    if (r.sort === 'latency' || r.sort === 'throughput' || r.sort === 'price') {
      p.sort = r.sort;
    }
    const order = ordineAmmesso(r, model, ignore);
    if (order.length) {
      p.order = order;
      delete p.sort;
    }
    if (r.allowFallbacks === false) p.allow_fallbacks = false;
    // Strumenti in richiesta → solo host che li supportano davvero (#700): un host che li ignora o
    // ne rompe il JSON fa fallire il turno senza che si capisca perché. Vale per OGNI chiamata con strumenti.
    if (tools) p.require_parameters = true;
    const C = global.SN_CONST;
    const rule = C && typeof C.producerOnlyRule === 'function' ? C.producerOnlyRule(model) : null;
    if (rule) {
      p.only = rule.only.slice();
      p.order = rule.only.slice();
      delete p.sort;
      p.allow_fallbacks = false;
    }
    // `zdr` chiesta da chi chiama (i dati del cerca bonus, #3452): vale anche con la chiave propria.
    if (r.zdr === true || zdrApplies(model, ownKey)) p.zdr = true;
    return Object.keys(p).length ? p : null;
  }

  // L'ordine misurato (#1371) come slug, senza gli esclusi per la chiave che paga; sotto due host non è più un ordine
  // e resta `sort`. Gli host che non ci sono li raggiunge il ripiego del router.
  function ordineAmmesso(r, model, ignore) {
    if (r.sort !== 'throughput' || !Array.isArray(r.order)) return [];
    const C = global.SN_CONST;
    if (!C || typeof C.hostPolicyViolation !== 'function') return [];
    const slug = r.order.filter((h) => h && h.tag && !C.hostPolicyViolation(h, model, ignore)).map((h) => h.tag.split('/')[0]);
    const unici = [...new Set(slug)];
    return unici.length > 1 ? unici : [];
  }

  // Ritenzione zero (#831): quando paga Filo, cioè con ogni chiave che non è la propria, solo host che non conservano
  // domanda e risposta. I modelli da comprare solo dal produttore hanno già `only` (#904) e restano fuori.
  function zdrApplies(model, ownKey) {
    if (ownKey) return false;
    const C = global.SN_CONST;
    return !(C && typeof C.ritenzioneZeroRichiesta === 'function') || C.ritenzioneZeroRichiesta(model);
  }

  // Il corpo serializzato per la chiave con cui parte, col suo blocco `provider`.
  function payloadFor(body, routing, model, own, opts = {}) {
    const pb = providerBlock(routing, model, { ...opts, ownKey: own });
    return JSON.stringify(pb ? { ...body, provider: pb } : body);
  }

  // Le definizioni degli strumenti nel corpo della richiesta, se ci sono.
  // `toolChoice` ('auto' | 'none' | 'required') è facoltativo.
  function toolsFields(tools, toolChoice) {
    const out = {};
    if (Array.isArray(tools) && tools.length) {
      out.tools = tools;
      if (toolChoice) out.tool_choice = toolChoice;
    }
    return out;
  }

  // Il 404 «nessun host» del router ha più cause, e solo quella sui parametri chiesti riguarda strumenti e
  // ragionamento: le altre hanno un rimedio diverso e non si ritentano. Prove: tests/unit/openrouterTools.test.mjs.
  function routerRefusal(text) {
    const t = String(text || '');
    if (/data policy|settings\/privacy/i.test(t)) return 'DATA_POLICY';
    // Il modello non legge quel contenuto (#1345): non c'entrano né i fornitori ammessi né gli strumenti.
    if (ingressoDi(t)) return 'INGRESSO_NON_LETTO';
    if (/requested parameters|tool/i.test(t)) return 'PARAMS';
    if (/no endpoints found for\b/i.test(t)) return 'MODEL_UNAVAILABLE';
    if (/no allowed providers|no endpoints (found|available)/i.test(t)) return 'NO_PROVIDER_ALLOWED';
    return null;
  }
  const isParamsRefusal = (text) => routerRefusal(text) === 'PARAMS';
  // La regola sta in SN_CHAT_ERRORS, che la usa anche per gli errori senza codice.
  function ingressoDi(text) {
    const CE = global.SN_CHAT_ERRORS;
    return CE && typeof CE.ingressoRifiutato === 'function' ? CE.ingressoRifiutato(text) : '';
  }

  // Una chiamata di chat (con o senza streaming). `require_parameters` scarta anche gli host che non
  // conoscono `reasoning`, e per un modello che non ragiona non ne resterebbe nessuno: il ragionamento
  // è facoltativo, gli strumenti no, quindi a quel rifiuto si rifà la richiesta senza.
  // Il rifiuto si ricorda per modello e vincoli: senza, ogni messaggio e ogni giro di strumenti lo ripaga in attesa.
  // Scade perché gli host di un modello cambiano, e uno nuovo che regge il ragionamento va ritrovato.
  const REASONING_REFUSED_MS = 60 * 60 * 1000;
  const reasoningRefused = new Map();
  function forgetReasoningRefusals() { reasoningRefused.clear(); ragionaSempre.clear(); }

  // Un modello che non lascia spegnere il ragionamento (#3445): «spento» diventa lo sforzo più basso, senza errore.
  // Si ricorda fino al riavvio, senza scadenza: lo sforzo basso al posto dello spento costa poco, e le pagine lo mostrano.
  const SFORZO_MINIMO = Object.freeze({ effort: 'low' });
  const ragionaSempre = new Set();
  function modelliCheRagionanoSempre() { return [...ragionaSempre]; }
  const chiedeSpento = (body) => !!(body.reasoning && body.reasoning.enabled === false);

  // `body` arriva senza `provider`: il blocco dipende dalla chiave con cui ogni invio parte (#962).
  async function postChat(body, apiKey, signal, routing) {
    if (chiedeSpento(body) && ragionaSempre.has(body.model)) return postChatConRagionamento({ ...body, reasoning: SFORZO_MINIMO }, apiKey, signal, routing);
    const first = await postChatConRagionamento(body, apiKey, signal, routing);
    if (first.res.ok || !chiedeSpento(body) || (signal && signal.aborted)) return first;
    const detail = await first.res.clone().text().catch(() => '');
    const CE = global.SN_CHAT_ERRORS;
    if (!(CE && typeof CE.spegnimentoRifiutato === 'function' && CE.spegnimentoRifiutato(first.res.status, detail))) return first;
    const second = await postChatConRagionamento({ ...body, reasoning: SFORZO_MINIMO }, first.keyUsed || apiKey, signal, routing);
    // Il contatore del ragionamento cambiato (#1464): una richiesta in più.
    second.ragionamentoTolto = true;
    if (second.res.ok) ragionaSempre.add(body.model);
    if (!second.keyFallback && first.keyFallback) {
      second.keyFallback = first.keyFallback;
      try { second.res.keyFallback = first.keyFallback; } catch (_) {}
    }
    return second;
  }

  async function postChatConRagionamento(body, apiKey, signal, routing) {
    const tools = !!body.tools;
    const send = (b, key) => fetchWithKey(ENDPOINT, key, (k, { own, tetto } = {}) => ({
      method: 'POST', headers: buildHeaders(k), body: payloadFor(tetto ? { ...b, max_tokens: tetto } : b, routing, b.model, own, { tools }), signal,
    }), { model: b.model, providerRouting: routing, tettoPagabile: true, tettoChiesto: b.max_tokens || null });
    const { reasoning: _omesso, ...senzaRagionamento } = body;
    // L'ordine non cambia chi può servire: nella chiave farebbe ripagare lo stesso rifiuto a ogni sorpasso fra host.
    const vincoli = routing && { ...routing, order: undefined };
    const refusalKey = tools && body.reasoning
      ? JSON.stringify([body.model, providerBlock(vincoli, body.model, { tools }), providerBlock(vincoli, body.model, { tools, ownKey: true })])
      : null;
    if (refusalKey) {
      if ((reasoningRefused.get(refusalKey) || 0) > Date.now()) return send(senzaRagionamento, apiKey);
      reasoningRefused.delete(refusalKey);
    }
    const first = await send(body, apiKey);
    if (first.res.ok || first.res.status !== 404 || !refusalKey) return first;
    const detail = await first.res.clone().text().catch(() => '');
    if (!isParamsRefusal(detail)) return first;
    const second = await send(senzaRagionamento, first.keyUsed);
    // I contatori (#1464) la contano: una richiesta in più, e una risposta senza ragionamento.
    second.ragionamentoTolto = true;
    if (second.res.ok) reasoningRefused.set(refusalKey, Date.now() + REASONING_REFUSED_MS);
    if (!second.keyFallback && first.keyFallback) {
      second.keyFallback = first.keyFallback;
      try { second.res.keyFallback = first.keyFallback; } catch (_) {}
    }
    return second;
  }

  // Le chiamate agli strumenti di una risposta NON in streaming, nella forma
  // piatta che usa il resto di Filo: { id, name, arguments (stringa JSON) }.
  function flatToolCalls(list) {
    const out = [];
    for (const c of Array.isArray(list) ? list : []) {
      if (!c || !c.function) continue;
      out.push({
        id: String(c.id || ''),
        name: String(c.function.name || ''),
        arguments: typeof c.function.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function.arguments || {}),
      });
    }
    return out;
  }

  // In streaming le chiamate arrivano a pezzi: indice, poi id e nome, poi i frammenti da
  // accodare. `onStart` avvisa appena si conosce il NOME, per dire subito «Cerco sul web…».
  function createToolCallAccumulator(onStart) {
    const calls = [];
    const byIndex = new Map();
    return {
      push(deltas) {
        for (const d of Array.isArray(deltas) ? deltas : []) {
          if (!d) continue;
          const idx = Number.isInteger(d.index) ? d.index : calls.length;
          let call = byIndex.get(idx);
          if (!call) {
            call = { id: '', name: '', arguments: '', _started: false };
            byIndex.set(idx, call);
            calls.push(call);
          }
          if (d.id) call.id = String(d.id);
          const fn = d.function || {};
          if (fn.name) call.name += String(fn.name);
          if (typeof fn.arguments === 'string') call.arguments += fn.arguments;
          if (call.name && !call._started) {
            call._started = true;
            try { onStart && onStart({ id: call.id, name: call.name }); } catch (_) {}
          }
        }
      },
      list() {
        return calls.filter((c) => c.name).map(({ id, name, arguments: args }) => ({ id, name, arguments: args }));
      },
    };
  }

  // I `reasoning_details` si ricompongono per indice per RIMANDARLI tali e quali al giro dopo:
  // il fornitore li reinserisce e il modello riprende invece di ripensare tutto.
  function createReasoningDetailsAccumulator() {
    const items = [];
    const byIndex = new Map();
    const TEXT_FIELDS = ['text', 'summary', 'data'];
    return {
      push(deltas) {
        for (const d of Array.isArray(deltas) ? deltas : []) {
          if (!d || typeof d !== 'object') continue;
          const idx = Number.isInteger(d.index) ? d.index : items.length;
          let it = byIndex.get(idx);
          if (!it) {
            it = { ...d };
            byIndex.set(idx, it);
            items.push(it);
            continue;
          }
          for (const k of Object.keys(d)) {
            if (TEXT_FIELDS.includes(k) && typeof d[k] === 'string') it[k] = (typeof it[k] === 'string' ? it[k] : '') + d[k];
            else if (d[k] != null && k !== 'index') it[k] = d[k];
          }
        }
      },
      list() { return items.slice(); },
    };
  }

  function daAnthropic(model) {
    return String(model == null ? '' : model).trim().toLowerCase().replace(/^~/, '').startsWith('anthropic/');
  }

  // I punti di cache del piano (SN_FILO_CONTESTO.pianoDellaCache) li vogliono espliciti solo i modelli Anthropic: gli
  // altri riconoscono da soli il prefisso ripetuto e ricevono i messaggi tali e quali. Anthropic ne accetta al più 4.
  const MAX_PUNTI_CACHE = 4;
  const vuoleCacheEsplicita = daAnthropic;

  // I messaggi che partono: punti di cache e, per Claude, solo il ragionamento col prefisso intatto (ragionamentoRimandato.js).
  function messaggiDaMandare(model, messages, cache, tools) {
    return Ragionamento.daRimandare(conPuntiDiCache(model, messages, cache), { strumenti: tools, controlla: daAnthropic(model) });
  }

  // `caratteri` conta sul testo intero del messaggio: su un messaggio già diviso da un punto prima (la parte fissa e il
  // CONTESTO dell'utente stanno nello stesso system) si divide la parte in cui cade.
  function partiConPunto(content, caratteri, cacheControl) {
    if (typeof content === 'string') {
      const n = Number.isInteger(caratteri) && caratteri > 0 && caratteri < content.length ? caratteri : content.length;
      if (!content.slice(0, n).trim()) return null;
      const parti = [{ type: 'text', text: content.slice(0, n), cache_control: cacheControl }];
      if (n < content.length) parti.push({ type: 'text', text: content.slice(n) });
      return parti;
    }
    if (!Array.isArray(content)) return null;
    if (Number.isInteger(caratteri) && caratteri > 0 && content.every((p) => p && p.type === 'text')) {
      let fatti = 0;
      for (let i = 0; i < content.length; i++) {
        const t = String(content[i].text || '');
        if (fatti + t.length < caratteri) { fatti += t.length; continue; }
        const n = caratteri - fatti;
        if (!content.slice(0, i).map((p) => p.text).join('').concat(t.slice(0, n)).trim()) return null;
        if (n === t.length) return content.map((p, j) => (j === i ? { ...p, cache_control: cacheControl } : p));
        if (n === 0) return null;
        return [...content.slice(0, i), { ...content[i], text: t.slice(0, n), cache_control: cacheControl }, { type: 'text', text: t.slice(n) }, ...content.slice(i + 1)];
      }
    }
    let k = -1;
    content.forEach((p, i) => { if (p && p.type === 'text' && String(p.text || '').trim()) k = i; });
    return k < 0 ? null : content.map((p, i) => (i === k ? { ...p, cache_control: cacheControl } : p));
  }

  // Il testo resta lo stesso, carattere per carattere: cambia solo la forma (parti di testo) dei messaggi col punto.
  function conPuntiDiCache(model, messages, piano) {
    const punti = piano && Array.isArray(piano.punti) ? piano.punti : [];
    if (!punti.length || !Array.isArray(messages) || !vuoleCacheEsplicita(model)) return messages;
    const out = messages.slice();
    // Sullo stesso messaggio le divisioni si fanno da sinistra: ognuna conta sul testo intero.
    const ordinati = punti.slice(0, MAX_PUNTI_CACHE).map((p, i) => ({ p, i }))
      .sort((a, b) => ((a.p && a.p.indice) - (b.p && b.p.indice)) || ((Number.isInteger(a.p && a.p.caratteri) ? a.p.caratteri : Infinity) - (Number.isInteger(b.p && b.p.caratteri) ? b.p.caratteri : Infinity)) || (a.i - b.i))
      .map((x) => x.p);
    for (const p of ordinati) {
      const m = out[p && p.indice];
      if (!m || typeof m !== 'object') continue;
      const cc = p.durata === '1h' ? { type: 'ephemeral', ttl: '1h' } : { type: 'ephemeral' };
      const parti = partiConPunto(m.content, p.caratteri, cc);
      if (parti) out[p.indice] = { ...m, content: parti };
    }
    return out;
  }

  async function listModels(apiKey) {
    const res = await fetch(MODELS_ENDPOINT, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) throw new Error(`OpenRouter models: ${res.status}`);
    const data = await res.json();
    return (data.data || []).map((m) => ({
      id: m.id,
      name: m.name,
      pricing: m.pricing && {
        // OpenRouter espone i prezzi in USD per token: si riconverte in USD per 1M.
        input: parseFloat(m.pricing.prompt) * 1_000_000,
        output: parseFloat(m.pricing.completion) * 1_000_000,
      },
    }));
  }

  // Un 'length' speso quasi tutto nel ragionamento si dice a parte (#1302): la regola sta in SN_CHAT_ERRORS.
  const motivoFine = (fr, usage) => {
    const CE = global.SN_CHAT_ERRORS;
    return CE && typeof CE.motivoFine === 'function' ? CE.motivoFine(fr, usage) : fr;
  };

  // Il tetto della risposta (#1097.3): un modello che si incarta si ferma lì, e `finish_reason: 'length'` lo dice.
  function maxTokensField(maxTokens) {
    const n = Math.round(Number(maxTokens));
    return Number.isFinite(n) && n > 0 ? { max_tokens: n } : {};
  }

  // L'invio con l'errore già tradotto. Un rifiuto per il tetto non fa fallire: si rifà una volta col tetto che regge, o
  // senza, e la risposta porta `tettoSceso` (#1302). Il rifiuto arriva prima di qualunque token: non costa niente.
  async function postOppureErrore(body, apiKey, signal, providerRouting, { stream = false } = {}) {
    const opts = { tools: !!body.tools, apiKey, model: body.model, providerRouting };
    const first = await postChat(body, apiKey, signal, providerRouting);
    if (first.res.ok && (!stream || first.res.body)) return first;
    const err = await httpError(first.res, { ...opts, maxTokens: body.max_tokens });
    if (err.tettoRetto == null || !body.max_tokens || (signal && signal.aborted)) throw err;
    const { max_tokens: tettoChiesto, ...senza } = body;
    const b2 = err.tettoRetto ? { ...senza, max_tokens: err.tettoRetto } : senza;
    const second = await postChat(b2, first.keyUsed || apiKey, signal, providerRouting);
    if (second.res.ok && (!stream || second.res.body)) {
      const usato = second.tettoSceso ? second.tettoSceso.usato : (err.tettoRetto || null);
      return { ...second, tettoSceso: { chiesto: tettoChiesto, usato } };
    }
    throw await httpError(second.res, { ...opts, maxTokens: b2.max_tokens, tettoProvato: tettoChiesto });
  }

  // I modelli che fanno solo immagini rispondono a un indirizzo loro (#3497).
  const Immagini = require('./openrouterImmagini')({ fetchWithKey, buildHeaders, payloadFor, httpError });

  // `modalities`: ['image', 'text'] per un modello che disegna (#2272); le immagini tornano in `images` come data: URL.
  // `quality`, `proporzioni` e `risoluzione` valgono solo per chi fa solo immagini.
  async function complete({ apiKey, model, messages, cache, reasoning, maxTokens, providerRouting, tools, toolChoice, signal, modalities, quality, proporzioni, risoluzione }) {
    if (Array.isArray(modalities) && modalities.includes('image') && await Immagini.soloImmagini(model)) {
      return Immagini.disegna({ apiKey, model, messages, providerRouting, signal, quality, proporzioni, risoluzione });
    }
    // usage.include: OpenRouter aggiunge alla risposta il costo in dollari
    // della chiamata (`usage.cost`), quello che conta sul tetto della chiave
    // personale (#598). Senza, il costo si stima dal listino.
    const inviati = messaggiDaMandare(model, messages, cache, tools);
    const body = { model, messages: inviati.messaggi, stream: false, usage: { include: true }, ...maxTokensField(maxTokens), ...toolsFields(tools, toolChoice) };
    if (Array.isArray(modalities) && modalities.length) body.modalities = modalities.map(String);
    const r = reasoningField(reasoning, false);
    if (r) body.reasoning = r;
    // status/provider strutturati sull'errore: chi lo mostra all'utente può
    // tradurlo in una frase comprensibile invece del codice HTTP nudo (#331).
    const { res, keyUsed, keySource, keyFallback, ragionamentoTolto, tettoSceso } = await postOppureErrore(body, apiKey, signal, providerRouting);
    const data = await res.json();
    const message = data.choices?.[0]?.message || {};
    const text = message.content || '';
    const usage = data.usage || {};
    const fine = motivoFine(data.choices?.[0]?.finish_reason || null, { reasoningTokens: reasoningTokensOf(usage), completionTokens: usage.completion_tokens });
    const images = (Array.isArray(message.images) ? message.images : [])
      .map((i) => (i && i.image_url && typeof i.image_url.url === 'string' ? i.image_url.url : ''))
      .filter((u) => /^data:image\//i.test(u));
    return {
      text,
      ...(images.length ? { images } : {}),
      toolCalls: flatToolCalls(message.tool_calls),
      reasoningDetails: Ragionamento.conImpronta(message.reasoning_details, inviati.impronta),
      finishReason: fine,
      servedBy: extractServedBy(data),
      keyUsed, keyFallback,
      ...(ragionamentoTolto ? { ragionamentoTolto: true } : {}),
      ...(tettoSceso ? { tettoSceso } : {}),
      usage: {
        promptTokens: usage.prompt_tokens || 0,
        completionTokens: usage.completion_tokens || 0,
        cachedPromptTokens: cachedPromptTokens(usage),
        cacheDetta: cacheDetta(usage),
        reasoningTokens: reasoningTokensOf(usage),
        cacheWriteTokens: cacheWriteTokens(usage),
        costUsd: costUsdOf(usage),
        servedBy: extractServedBy(data),
        keySource, keyFallback,
      },
    };
  }

  // Streaming SSE — onDelta(textChunk) chiamato per ogni delta di testo,
  // onReasoning(chunk) per il ragionamento, onToolCall({ id, name }) appena si
  // conosce il nome di una chiamata a uno strumento. Ritorna
  // { text, toolCalls, reasoningDetails, finishReason, servedBy, usage }.
  async function streamComplete({ apiKey, model, messages, cache, reasoning, maxTokens, providerRouting, tools, toolChoice, onDelta, onReasoning, onToolCall, signal }) {
    const inviati = messaggiDaMandare(model, messages, cache, tools);
    const reqBody = { model, messages: inviati.messaggi, stream: true, usage: { include: true }, ...maxTokensField(maxTokens), ...toolsFields(tools, toolChoice) };
    // Reasoning: unisce il livello scelto dall'owner (#369) e la richiesta del
    // caller di STREAMARE i token di ragionamento (onReasoning). I modelli che
    // non ragionano semplicemente non ne emettono — best-effort.
    const r = reasoningField(reasoning, !!onReasoning);
    if (r) reqBody.reasoning = r;
    // Il rifiuto della chiave arriva con lo status, prima di qualunque delta:
    // il ripiego qui non ha ancora niente da azzerare nel chiamante.
    const { res, keyUsed, keySource, keyFallback, ragionamentoTolto, tettoSceso } = await postOppureErrore(reqBody, apiKey, signal, providerRouting, { stream: true });

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';
    let servedBy = null;
    let finishReason = null;
    const calls = createToolCallAccumulator(onToolCall);
    const details = createReasoningDetailsAccumulator();
    let usage = { promptTokens: 0, completionTokens: 0, cachedPromptTokens: 0, cacheWriteTokens: 0, cacheDetta: false, reasoningTokens: null };
    let generationId = null;

    // Una risposta rotta a metà si paga per quanto il modello aveva scritto: l'errore porta con sé l'id per chiederne il costo.
    const read = () => reader.read().catch((err) => {
      if (generationId && err && typeof err === 'object') {
        err.generationId = generationId;
        err.keySource = keySource;
        // La chiave serve a rileggere la generazione, ma un errore si stampa e si serializza: non enumerabile.
        Object.defineProperty(err, 'keyUsed', { value: keyUsed, enumerable: false, configurable: true });
      }
      throw err;
    });
    while (true) {
      const { done, value } = await read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line || !line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          if (!generationId && typeof obj.id === 'string') generationId = obj.id;
          // Chi ha servito arriva in streaming insieme ai chunk (di norma con
          // l'ultimo): teniamo l'ultimo valore visto.
          const sb = extractServedBy(obj);
          if (sb) servedBy = sb;
          const choice = obj.choices?.[0] || {};
          const choiceDelta = choice.delta || {};
          if (choice.finish_reason) finishReason = choice.finish_reason;
          const reasoning = choiceDelta.reasoning;
          if (reasoning) {
            try { onReasoning && onReasoning(reasoning); } catch (_) {}
          }
          if (choiceDelta.reasoning_details) details.push(choiceDelta.reasoning_details);
          if (choiceDelta.tool_calls) calls.push(choiceDelta.tool_calls);
          const delta = choiceDelta.content;
          if (delta) {
            fullText += delta;
            try { onDelta && onDelta(delta); } catch (_) {}
          }
          if (obj.usage) {
            usage = {
              promptTokens: obj.usage.prompt_tokens || 0,
              completionTokens: obj.usage.completion_tokens || 0,
              cachedPromptTokens: cachedPromptTokens(obj.usage),
              cacheDetta: cacheDetta(obj.usage),
              reasoningTokens: reasoningTokensOf(obj.usage),
              cacheWriteTokens: cacheWriteTokens(obj.usage),
              costUsd: costUsdOf(obj.usage),
              servedBy: servedBy || extractServedBy(obj),
            };
          }
        } catch (_) {
        }
      }
    }
    // Fermato da un errore prima di scrivere qualcosa: è un guasto del servizio, che si riprova o passa al ripiego.
    if (finishReason === 'error' && !fullText && !calls.list().length) {
      const err = new Error('OpenRouter 502: il fornitore si è fermato a metà flusso');
      err.status = 502;
      err.provider = 'openrouter';
      if (servedBy) err.hostFallito = servedBy;
      // Il ragionamento scritto prima dell'errore si paga lo stesso: senza l'id il suo costo spariva dai conti (#1302).
      if (generationId) {
        err.generationId = generationId;
        err.keySource = keySource;
        Object.defineProperty(err, 'keyUsed', { value: keyUsed, enumerable: false, configurable: true });
      }
      produttoreNonRisponde(err, model);
      throw err;
    }
    // Senza usage (interrotta dopo aver scritto, #1302) il costo si chiede dopo con l'id, come per i tentativi rotti.
    const senzaConto = !(usage.costUsd > 0) && !usage.promptTokens && !usage.completionTokens;
    return {
      text: fullText, toolCalls: calls.list(), reasoningDetails: Ragionamento.conImpronta(details.list(), inviati.impronta), finishReason: motivoFine(finishReason, usage), servedBy,
      ...(senzaConto && generationId ? { generationId } : {}),
      keyUsed, keyFallback, usage: { ...usage, keySource, keyFallback },
      ...(ragionamentoTolto ? { ragionamentoTolto: true } : {}),
      ...(tettoSceso ? { tettoSceso } : {}),
    };
  }

  // Errore HTTP con status e provider strutturati (come per le chat, #331).
  // Porta con sé anche da quale chiave si era partiti e se il ripiego sulla
  // personale c'è stato e ha fallito (fetchWithKey li lascia sulla risposta):
  // un 402 «la tua chiave» e un 402 «anche quella di Filo» sono due frasi
  // diverse per l'utente.
  // Quanto chiede di aspettare un 429 o un 5xx: Retry-After in secondi o come data, o l'istante in cui il tetto riparte.
  function attesaChiesta(res, ora = Date.now()) {
    const h = (n) => { try { return res && res.headers && typeof res.headers.get === 'function' ? res.headers.get(n) : null; } catch (_) { return null; } };
    const ra = String(h('retry-after') || '').trim();
    if (/^\d+(\.\d+)?$/.test(ra)) return Math.round(Number(ra) * 1000);
    if (ra) { const t = Date.parse(ra); if (Number.isFinite(t)) return Math.max(0, t - ora); }
    const reset = Number(h('x-ratelimit-reset'));
    if (Number.isFinite(reset) && reset > 0) return Math.max(0, (reset < 1e12 ? reset * 1000 : reset) - ora);
    return null;
  }

  // Un rifiuto per il tetto della risposta: nessun host ammesso regge quel `max_tokens`. Si dice, col numero (#1097.3).
  const RIFIUTO_TETTO = /max[_ ]?(?:new[_ ])?tokens|max(?:imum)?[_ ](?:output|completion)[_ ]tokens|output token limit/i;
  const numeroIn = (s, re) => {
    const m = re.exec(s);
    const n = m ? Number(String(m[1]).replace(/[.,]/g, '')) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  // Finestra sforata: { finestra, testo, soloTesto } con le misure che il rifiuto dice, null se è un altro errore. Il
  // riconoscitore è quello della chat che accorcia (filoContesto.js): con due, un rifiuto restava al vecchio errore (#1596.3).
  function sforoDiFinestra(errText, maxTokens) {
    const m = global.SN_FILO_CONTESTO.finestraPiena(errText);
    if (!m) return null;
    // Il chiesto conta anche il tetto, salvo nelle forme in cui sfora il solo testo.
    const testo = m.ingresso || (m.soloTesto ? m.chiesti : (m.chiesti && m.chiesti > maxTokens ? m.chiesti - maxTokens : null));
    return { finestra: m.max, testo, soloTesto: !!m.soloTesto };
  }
  // Il tetto più alto che l'host dice di reggere, quando lo scrive («max_tokens > 8192», «must be <= 4096»).
  const LIMITE_DICHIARATO = /max[_ ]?(?:new[_ ])?tokens`?[^0-9]{0,40}?(?:>|<=|≤|at most|less than or equal to|up to|maximum (?:is|of)|limit (?:is|of))\s*([\d.,]+)/i;
  // Un testo che da solo non ci sta è un rifiuto di contesto, qualunque sia il tetto. `memoria`: testo più tetto superano
  // la memoria, anche senza le misure. `stringibile`: la chat accorcia la conversazione; non quando il tetto ne prende più
  // di metà finestra e sotto il testo resta posto per una risposta: lì la cura è il tetto (#1302).
  function causaTetto(status, errText, maxTokens) {
    if (!maxTokens || ![400, 404, 413, 422].includes(status)) return null;
    const s = String(errText || '');
    if (/unsupported (?:parameter|value)/i.test(s)) return null;
    const sforo = sforoDiFinestra(s, maxTokens);
    if (!sforo) {
      if (!RIFIUTO_TETTO.test(s)) return null;
      const limite = numeroIn(s, LIMITE_DICHIARATO);
      return { ...(limite && limite < maxTokens ? { limite } : {}), ...(/\btools?\b/i.test(s) ? { strumenti: true } : {}) };
    }
    const { finestra, testo } = sforo;
    if (sforo.soloTesto) return null;
    if (!finestra) return { memoria: true, stringibile: true };
    if (testo && testo >= finestra) return null;
    if (maxTokens > finestra / 2) {
      const senzaPosto = testo && finestra - testo - MARGINE_FINESTRA < TETTO_MINIMO;
      return { finestra, memoria: true, ...(testo ? { testo } : {}), ...(senzaPosto ? { stringibile: true } : {}) };
    }
    if (testo) return { finestra, testo, memoria: true, stringibile: true };
    return null;
  }

  // Sotto questo tetto una risposta non vale la richiesta: meglio dirlo che rispondere a metà frase.
  const TETTO_MINIMO = 1024;
  // Quello che si toglie alla finestra oltre al testo: la stima del router e quella dell'host non coincidono al token.
  const MARGINE_FINESTRA = 256;
  // Il tetto con cui rifare una richiesta rifiutata per il tetto (#1302): il massimo che regge, invece di fallire.
  // 0 = senza tetto (l'host usa il suo massimo); null = non si rifà. `hostMax`: il più alto degli host utili, se noto.
  function tettoDaRiprovare(perTetto, maxTokens, hostMax) {
    const sotto = (n) => (Number.isFinite(n) && n >= TETTO_MINIMO && n < maxTokens ? Math.floor(n) : null);
    if (perTetto.limite) return sotto(perTetto.limite);
    if (perTetto.memoria) {
      if (perTetto.finestra && perTetto.testo) return sotto(perTetto.finestra - perTetto.testo - MARGINE_FINESTRA);
      if (perTetto.finestra) return sotto(perTetto.finestra / 2);
      return sotto(maxTokens / 4);
    }
    if (hostMax != null) return Number.isFinite(hostMax) ? sotto(hostMax) : null;
    return 0;
  }

  // Gli host ammessi e utili (con gli strumenti, se servono) e cosa dicono di sé; null se l'elenco non si legge.
  async function hostUtili({ apiKey, model, providerRouting, tools, ownKey = false }) {
    let hosts = null;
    try { hosts = await modelHosts({ apiKey, model }); } catch (_) { hosts = null; }
    if (!Array.isArray(hosts) || !hosts.length) return null;
    const C = global.SN_CONST;
    const excluded = excludedFor(providerRouting, ownKey);
    const ammessi = C && typeof C.hostPolicyViolation === 'function'
      ? hosts.filter((h) => !C.hostPolicyViolation(h, model, excluded)) : hosts;
    const noti = ammessi.filter((h) => h.tools != null && h.maxOut != null);
    const utili = tools ? noti.filter((h) => h.tools) : noti;
    const maxOut = utili.length ? Math.max(...utili.map((h) => h.maxOut)) : null;
    return { ammessi, utili, maxOut, tuttiNoti: noti.length === ammessi.length };
  }

  // Un «nessun host per i parametri chiesti» con un tetto: gli host dichiarati dicono di chi è la colpa.
  // 'strumenti': nessun ammesso li regge; 'tetto': li reggono, ma nessuno fino a quel tetto; 'altro': uno regge
  // strumenti e tetto, quindi il router rifiuta per un altro parametro; null: non si sa (elenco illeggibile, o un host
  // che non dichiara cosa regge), e lo dice il tentativo senza tetto (#1302).
  async function tettoFraLeCause({ apiKey, model, maxTokens, providerRouting, tools, ownKey = false }) {
    const h = await hostUtili({ apiKey, model, providerRouting, tools, ownKey });
    if (!h) return { colpa: null, maxOut: null };
    const reggono = h.utili.some((x) => x.maxOut >= maxTokens);
    if (reggono) return { colpa: 'altro', maxOut: h.maxOut };
    if (!h.tuttiNoti) return { colpa: null, maxOut: null };
    if (!h.utili.length) return { colpa: tools ? 'strumenti' : null, maxOut: null };
    return { colpa: 'tetto', maxOut: h.maxOut };
  }

  // L'host che ha dato l'errore, quando il router lo dice (`error.metadata.provider_name`): lo contano i contatori (#969).
  function hostDelGuasto(errText) {
    try {
      const j = JSON.parse(String(errText || ''));
      const n = j && j.error && j.error.metadata && j.error.metadata.provider_name;
      return typeof n === 'string' ? n.trim().slice(0, 60) : '';
    } catch (_) { return ''; }
  }

  // `tettoProvato`: la richiesta è già il secondo tentativo, col tetto sceso o senza; se il router rifiuta ancora per i
  // parametri, il tetto non c'entra. Sull'errore `tettoRetto` è il tetto con cui rifarla (vedi tettoDaRiprovare).
  async function httpError(res, { tools = false, maxTokens = null, apiKey = '', model = '', providerRouting = null, tettoProvato = null } = {}) {
    const errText = await res.text().catch(() => '');
    // Un rifiuto può ripetere la richiesta (`flagged_input` della moderazione). L'errore finisce nei log e nella diagnosi di un
    // feedback: di una richiesta a ritenzione zero chiesta da chi chiama (i dati del cerca bonus, #3452) resta il numero.
    const riservata = !!providerRouting && providerRouting.zdr === true;
    const err = new Error(`OpenRouter ${res.status}: ${riservata ? 'risposta non riportata, la richiesta era riservata' : errText.slice(0, 300)}`);
    err.status = res.status;
    err.provider = 'openrouter';
    const host = hostDelGuasto(errText);
    if (host) err.hostFallito = host;
    const attesa = attesaChiesta(res);
    if (attesa != null) err.retryAfterMs = attesa;
    if (res.keySource) err.keySource = res.keySource;
    if (res.keyFallback) err.keyFallback = res.keyFallback;
    // Gli host si giudicano con la lista con cui è partita la risposta arrivata (#962).
    const ownKey = res.keySource === 'own';
    if (res.status === 404 && model && await nessunHostAmmesso(err, { apiKey, model, providerRouting, ownKey })) return err;
    if (res.status === 404 && model && await nessunHostZdr(err, { apiKey, model, providerRouting, ownKey, errText })) return err;
    // Con gli strumenti il router cerca solo host che li reggono: il suo 404 vuol dire che fra gli
    // ammessi non ce n'è, e chi lo racconta deve dire questo, non «riprova».
    const refusal = res.status === 404 ? routerRefusal(errText) : null;
    // La frase nomina il tetto delle Preferenze, anche quando l'ultimo tentativo è partito con uno più basso.
    const tetto = tettoProvato || maxTokens;
    const perTetto = causaTetto(res.status, errText, maxTokens || tettoProvato || 0);
    if (perTetto && refusal !== 'PARAMS') {
      // Un host che nomina insieme strumenti e tetto («tools are not supported with max_tokens > 8192») lo dice la frase.
      err.code = perTetto.strumenti && tools ? 'NO_TOOL_HOST' : 'TETTO_RISPOSTA';
      err.maxTokens = tetto;
      if (perTetto.finestra) err.finestra = perTetto.finestra;
      if (perTetto.memoria) err.memoria = true;
      if (perTetto.stringibile) err.stringibile = true;
      if (maxTokens && !tettoProvato) {
        let hostMax = null;
        if (!perTetto.limite && !perTetto.memoria) {
          const h = await hostUtili({ apiKey, model, providerRouting, tools, ownKey });
          hostMax = h && h.tuttiNoti ? h.maxOut : null;
        }
        const n = tettoDaRiprovare(perTetto, maxTokens, hostMax);
        if (n != null) err.tettoRetto = n;
      }
    } else if (refusal === 'PARAMS' && tettoProvato) {
      // Rifiutata anche col tetto sceso o senza: la causa è un'altra, e la frase non dice di abbassarlo.
      err.code = tools ? 'NO_TOOL_HOST' : 'PARAMETRI_HOST';
    } else if (refusal === 'PARAMS' && !maxTokens) {
      if (tools) err.code = 'NO_TOOL_HOST';
    } else if (refusal === 'PARAMS') {
      // Il tetto è uno dei parametri che il router fa reggere agli host: il suo «nessun host» può venire da lì.
      const { colpa, maxOut } = await tettoFraLeCause({ apiKey, model, maxTokens, providerRouting, tools, ownKey });
      if (colpa === 'altro') err.code = 'PARAMETRI_HOST';
      else if (colpa === 'strumenti') err.code = 'NO_TOOL_HOST';
      else {
        err.code = tools ? 'NO_TOOL_HOST' : 'TETTO_RISPOSTA';
        err.maxTokens = maxTokens;
        const n = colpa === 'tetto' ? tettoDaRiprovare({}, maxTokens, maxOut) : 0;
        if (n != null) err.tettoRetto = n;
      }
    } else if (refusal) err.code = refusal;
    const CE = global.SN_CHAT_ERRORS;
    if (err.code === 'INGRESSO_NON_LETTO') err.ingresso = ingressoDi(errText);
    // Un host che dice di non leggere quel contenuto è lo stesso rifiuto del router (#1345); quello di un file preciso no.
    const contenuto = !err.code && CE && typeof CE.rifiutoDelContenuto === 'function' ? CE.rifiutoDelContenuto(res.status, errText) : null;
    if (contenuto) Object.assign(err, contenuto);
    produttoreNonRisponde(err, model, errText);
    // Credito finito detto con un 400, parametro rifiutato, altro 4xx (#3444): sul testo intero, non sui 300 caratteri.
    const rifiuto = !err.code && CE && typeof CE.rifiutoDelFornitore === 'function' ? CE.rifiutoDelFornitore(res.status, errText) : '';
    if (rifiuto) err.code = rifiuto;
    // La riga del servizio va nella diagnosi dei feedback anche quando chi la riceve non la scrive nei log.
    try {
      const D = global.SN_FEEDBACK_DIAGNOSI;
      if (D && typeof D.erroreDelPrincipale === 'function') { D.erroreDelPrincipale(err.message); err.inDiagnosi = true; }
    } catch (_) {}
    return err;
  }

  // Un modello da comprare solo dal produttore (#904) non ripiega su altri host: se il produttore non risponde, a catena
  // finita la richiesta fallisce con la frase del #828 e questo motivo (#829). Il 500 è del router, non dell'host.
  const PRODUTTORE_GIU = new Set([408, 502, 503, 504, 529]);
  const NESSUN_AMMESSO = /no allowed providers|provider restrictions/i;
  function produttoreNonRisponde(err, model, errText = '') {
    const C = global.SN_CONST;
    const rule = model && C && typeof C.producerOnlyRule === 'function' ? C.producerOnlyRule(model) : null;
    if (!rule || (err.code && err.code !== 'NO_PROVIDER_ALLOWED' && err.code !== 'DATA_POLICY')) return false;
    const filtrati = err.status === 404 && NESSUN_AMMESSO.test(errText) && !/settings\/privacy/i.test(errText);
    if (!PRODUTTORE_GIU.has(err.status) && !filtrati) return false;
    const CE = global.SN_CHAT_ERRORS;
    const motivo = CE && typeof CE.motivoProduttoreGiu === 'function' ? CE.motivoProduttoreGiu(rule.nome) : '';
    console.warn(`[Filo policy] "${model}" lo serve solo ${rule.nome || rule.only.join(', ')}, che non risponde: ${err.message}`);
    err.dettaglio = err.message;
    err.message = CE ? CE.fraseNessunHost({ modello: model, motivo }) : `NO_ALLOWED_HOST ${model}`;
    err.code = 'NO_ALLOWED_HOST';
    err.reason = 'produttore';
    err.motivo = motivo;
    err.model = model;
    err.hosts = [];
    return true;
  }

  // Un 404 del router su un modello che servono solo host esclusi (#828). Lo dicono gli host dichiarati, non il testo
  // dell'errore, che il router può cambiare; e vince sugli altri motivi del 404, perché strumenti e tetto non contano più.
  async function nessunHostAmmesso(err, { apiKey, model, providerRouting, ownKey }) {
    let v = null;
    try { v = await hostVerdict({ apiKey, model, providerRouting, ownKey, filoPays: false }); } catch (_) { v = null; }
    if (!v || v.ok || v.reason !== 'excluded') return false;
    console.warn(`[Filo policy] "${model}" lo servono solo host esclusi (${v.excluded.join(', ')}): ${err.message}`);
    const CE = global.SN_CHAT_ERRORS;
    err.dettaglio = err.message;
    err.message = CE ? CE.fraseNessunHost({ modello: model, motivo: CE.motivoHostEsclusi(v.excluded) }) : `NO_ALLOWED_HOST ${model}`;
    err.code = 'NO_ALLOWED_HOST';
    err.reason = 'excluded';
    err.model = model;
    err.hosts = v.excluded;
    return true;
  }

  // Lo stesso 404 quando a svuotare la lista è la ritenzione zero (#831): nessun host che la dichiara è fra gli ammessi.
  // Lo dice il catalogo; senza, solo un rifiuto che la nomina. Il codice è quello di #828: la frase ha un punto solo.
  const RIFIUTI_SENZA_HOST = ['DATA_POLICY', 'NO_PROVIDER_ALLOWED', 'PARAMS'];
  async function nessunHostZdr(err, { apiKey, model, providerRouting, ownKey, errText }) {
    if (!(providerRouting && providerRouting.zdr === true) && !zdrApplies(model, ownKey)) return false;
    const nomina = /zero data retention|\bzdr\b/i.test(String(errText || ''));
    if (!nomina && !RIFIUTI_SENZA_HOST.includes(routerRefusal(errText))) return false;
    let zdr = null;
    try { zdr = await zdrHostsOf({ apiKey, model }); } catch (_) { zdr = null; }
    const C = global.SN_CONST;
    const excluded = excludedFor(providerRouting, ownKey);
    const colpa = Array.isArray(zdr) && C && typeof C.hostPolicyViolation === 'function'
      ? !zdr.some((z) => !C.hostPolicyViolation(z, model, excluded)) : nomina;
    if (!colpa) return false;
    console.warn(`[Filo policy] "${model}": nessun host ammesso a ritenzione zero: ${err.message}`);
    const CE = global.SN_CHAT_ERRORS;
    err.dettaglio = err.message;
    err.code = 'NO_ALLOWED_HOST';
    err.reason = 'zdr';
    err.model = model;
    err.hosts = [];
    err.message = CE ? CE.fraseNessunHost({ modello: model, motivo: CE.motivoNessunHost(err) }) : `NO_ALLOWED_HOST ${model}`;
    return true;
  }

  // ─── Chi può servire un modello, prima di chiamarlo ───────────────────────
  // Sugli endpoint audio il router ignora il blocco `provider` (#713): l'esclusione si applica qui, sugli host
  // dichiarati. Regole: patterns/voce-dettatura-e-vettori-passano-dal-router-come-le-chat.md.
  const HOSTS_FRESH_MS = 60 * 60 * 1000;
  // Host ignoti fermano la voce (#1141): si rilegge presto, ma non a ogni frase di una dettatura.
  const HOSTS_RETRY_MS = 15 * 1000;
  const HOSTS_TIMEOUT_MS = 10 * 1000;
  const HOSTS_MAX_MODELS = 500;
  const hostsCache = new Map(); // id → { until, hosts, pending }

  function endpointsUrl(model) {
    const id = String(model == null ? '' : model).trim();
    const parts = id.split('/');
    if (parts.length !== 2 || parts.some((p) => !p || p === '.' || p === '..')) return '';
    return `${MODELS_ENDPOINT}/${parts.map(encodeURIComponent).join('/')}/endpoints`;
  }

  async function fetchModelHosts(apiKey, model) {
    const url = endpointsUrl(model);
    if (!url) return null;
    const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(HOSTS_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`OpenRouter endpoints ${res.status}`);
    const data = (await res.json()) || {};
    const list = data.data && Array.isArray(data.data.endpoints) ? data.data.endpoints : [];
    const hosts = [];
    for (const e of list) {
      const name = e && typeof e.provider_name === 'string' ? e.provider_name.trim() : '';
      const tag = e && typeof e.tag === 'string' ? e.tag.trim() : '';
      // Strumenti e tetto della risposta che l'host regge: dicono perché il router non ne ha trovato uno (#1097.3).
      const params = e && Array.isArray(e.supported_parameters) ? e.supported_parameters : null;
      const max = Number(e && e.max_completion_tokens);
      if (name || tag) {
        hosts.push({
          name, tag,
          tools: params ? params.includes('tools') : null,
          maxOut: Number.isFinite(max) && max > 0 ? max : (e && e.max_completion_tokens === null ? Infinity : null),
        });
      }
    }
    return hosts;
  }

  // [{ name, tag }] o null se non si sa. Un elenco scaduto si usa mentre si rilegge.
  async function modelHosts({ apiKey, model } = {}) {
    const key = String(model == null ? '' : model).trim();
    if (!key) return null;
    const hit = hostsCache.get(key);
    if (hit && hit.pending) return hit.hosts || hit.pending;
    if (hit && Date.now() < hit.until) return hit.hosts;
    const entry = { until: 0, hosts: hit ? hit.hosts : null, pending: null };
    entry.pending = fetchModelHosts(apiKey, key)
      .then((hosts) => {
        entry.hosts = hosts;
        entry.until = Date.now() + (hosts ? HOSTS_FRESH_MS : HOSTS_RETRY_MS);
        return entry.hosts;
      })
      .catch((e) => {
        console.warn(`[Filo policy] host di "${key}" non letti:`, (e && e.message) || e);
        entry.until = Date.now() + HOSTS_RETRY_MS;
        return entry.hosts;
      })
      .finally(() => { entry.pending = null; });
    hostsCache.delete(key);
    hostsCache.set(key, entry);
    while (hostsCache.size > HOSTS_MAX_MODELS) hostsCache.delete(hostsCache.keys().next().value);
    return entry.hosts || entry.pending;
  }

  // Lo stesso elenco senza aspettarlo: null se non è ancora letto, e intanto la lettura parte (non con `soloMemoria`).
  function hostGiaLetti({ apiKey, model, soloMemoria = false } = {}) {
    if (!soloMemoria) modelHosts({ apiKey, model }).catch(() => {});
    const hit = hostsCache.get(String(model == null ? '' : model).trim());
    return (hit && hit.hosts) || null;
  }

  // Gli host che dichiarano la ritenzione zero, dal catalogo del router: Map(id → [{ name, tag }]) o null se non si sa.
  // Serve dove il corpo non basta: l'audio, che ignora il blocco `provider`, e il perché di un «nessun host».
  const ZDR_ENDPOINT = `${MODELS_ENDPOINT.replace(/\/models$/, '')}/endpoints/zdr`;
  let zdrCache = { until: 0, map: null, pending: null };

  function zdrCatalog({ apiKey } = {}) {
    if (zdrCache.pending) return zdrCache.map || zdrCache.pending;
    if (Date.now() < zdrCache.until) return Promise.resolve(zdrCache.map);
    const entry = zdrCache;
    const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    entry.pending = fetch(ZDR_ENDPOINT, { headers, signal: AbortSignal.timeout(HOSTS_TIMEOUT_MS) })
      .then(async (res) => {
        if (!res.ok) throw new Error(`OpenRouter zdr ${res.status}`);
        const C = global.SN_CONST;
        return C && typeof C.zdrCatalogFrom === 'function' ? C.zdrCatalogFrom(await res.json()) : null;
      })
      .then((map) => {
        entry.map = map || entry.map;
        entry.until = Date.now() + (map ? HOSTS_FRESH_MS : HOSTS_RETRY_MS);
        return entry.map;
      })
      .catch((e) => {
        console.warn('[Filo policy] host a ritenzione zero non letti:', (e && e.message) || e);
        entry.until = Date.now() + HOSTS_RETRY_MS;
        return entry.map;
      })
      .finally(() => { entry.pending = null; });
    return entry.map || entry.pending;
  }

  async function zdrHostsOf({ apiKey, model } = {}) {
    const map = await zdrCatalog({ apiKey });
    if (!map) return null;
    return map.get(String(model == null ? '' : model).trim().toLowerCase().replace(/^~/, '')) || [];
  }

  function forgetModelHosts() { hostsCache.clear(); zdrCache = { until: 0, map: null, pending: null }; }

  function joinNames(names) {
    if (names.length < 2) return names.join('');
    return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
  }

  function uniqueNames(hosts) {
    const names = [];
    for (const h of hosts) {
      const n = h.name || h.tag;
      if (!names.some((x) => x.toLowerCase() === n.toLowerCase())) names.push(n);
    }
    return names;
  }

  // Voce e dettatura partono solo se chi serve il modello è noto e TUTTO ammesso (#1141): con host misti il
  // router sceglie per prezzo e può dare l'audio proprio a quello escluso.
  // { ok: true } | { ok: false, reason: 'unknown' | 'mixed' | 'excluded', excluded: [nomi] }
  // Senza `ownKey` la lista la sceglie la chiave data (#962).
  // Quando paga Filo (`filoPays`; senza, lo dice la chiave data) vale anche la ritenzione zero (#831), con la stessa
  // regola: TUTTI gli host ammessi la dichiarano, perché anche qui la scelta fra loro la fa il router.
  async function hostVerdict({ apiKey, model, providerRouting, ownKey, filoPays }) {
    const C = global.SN_CONST;
    if (!C || typeof C.hostPolicyViolation !== 'function') return { ok: true };
    const own = ownKey === undefined ? await startsOwn(apiKey, providerRouting) : ownKey;
    const excluded = excludedFor(providerRouting, own);
    const paga = filoPays === undefined ? (own ? false : (await keySourceOf(apiKey)) !== 'own') : filoPays;
    const zdr = paga && zdrApplies(model, false);
    if (!excluded.length && !C.producerOnlyRule(model) && !zdr) return { ok: true };
    const hosts = await modelHosts({ apiKey, model });
    if (!Array.isArray(hosts) || !hosts.length) return { ok: false, reason: 'unknown', excluded: [] };
    const bad = hosts.filter((h) => C.hostPolicyViolation(h, model, excluded));
    if (bad.length) return { ok: false, reason: bad.length === hosts.length ? 'excluded' : 'mixed', excluded: uniqueNames(bad) };
    if (!zdr) return { ok: true };
    const dichiarati = await zdrHostsOf({ apiKey, model });
    if (!Array.isArray(dichiarati)) return { ok: false, reason: 'zdrunknown', excluded: [] };
    const senza = C.hostSenzaRitenzione({ hosts, model, excluded, zdr: dichiarati });
    if (!senza.length) return { ok: true };
    return { ok: false, reason: senza.length === hosts.length ? 'zdr' : 'zdrmixed', excluded: uniqueNames(senza) };
  }

  const NO_HOST_KEYS = {
    unknown: ['err_audio_hosts_unknown', 'err_audio_hosts_unknown'],
    mixed: ['err_audio_mixed_host', 'err_audio_mixed_host_many'],
    excluded: ['err_audio_no_allowed_host', 'err_audio_no_allowed_host_many'],
    zdrunknown: ['err_audio_zdr_unknown', 'err_audio_zdr_unknown'],
    zdr: ['err_audio_zdr_host', 'err_audio_zdr_host_many'],
    zdrmixed: ['err_audio_zdr_mixed', 'err_audio_zdr_mixed_many'],
  };

  async function ensureAllowedHost({ apiKey, model, providerRouting, ownKey, filoPays }) {
    const v = await hostVerdict({ apiKey, model, providerRouting, ownKey, filoPays });
    if (v.ok) return;
    const I18n = global.SN_I18N;
    const [one, many] = NO_HOST_KEYS[v.reason];
    const chiave = v.excluded.length > 1 ? many : one;
    const err = new Error(I18n ? I18n.t(chiave, model, joinNames(v.excluded)) : `NO_ALLOWED_HOST ${model}`);
    err.code = 'NO_ALLOWED_HOST';
    err.reason = v.reason;
    err.provider = 'openrouter';
    err.model = model;
    err.hosts = v.excluded;
    throw err;
  }

  // Voce, dettatura e classificatori: il controllo degli host con la lista della chiave di partenza, e il ripiego sulla
  // personale solo se chi serve il modello lo ammette anche la sua (#962).
  async function hostCheckedFetch(url, { apiKey, model, providerRouting, body, signal }) {
    const source = await keySourceOf(apiKey);
    // Prima degli host: un modello che la chiave di Filo non paga non arriva a chiedere chi lo serve.
    if (PAGA_FILO.has(source) && !(await ammessoDallaPolitica(model, providerRouting))) throw erroreFuoriPolitica(model);
    const own = source === 'own' && !!providerRouting && Array.isArray(providerRouting.ownKeyIgnore);
    await ensureAllowedHost({ apiKey, model, providerRouting, ownKey: own, filoPays: source !== 'own' });
    // Il ripiego cambia chi paga: lista intera e ritenzione zero.
    const ripiegoAmmesso = source === 'own'
      ? async () => (await hostVerdict({ apiKey, model, providerRouting, ownKey: false, filoPays: true })).ok
      : null;
    return fetchWithKey(url, apiKey, (key, { own: o } = {}) => ({
      method: 'POST', headers: buildHeaders(key), body: payloadFor(body, providerRouting, model, o), signal,
    }), { ripiegoAmmesso, model, providerRouting });
  }

  // ─── Lettura ad alta voce ──────────────────────────────────────────────────
  // Chiede l'audio in PCM grezzo (16 bit, mono): il content script lo incapsula
  // in un WAV e lo suona, lo stesso formato che usava prima. Il router risponde
  // con i byte e basta: chi ha servito non è nella risposta, ma l'id della
  // generazione sì (header), e con quello si chiede dopo (lookupServedBy).
  async function synthesizeSpeech({ apiKey, model, text, voice, speed, providerRouting, signal }) {
    const body = { model, input: String(text == null ? '' : text), response_format: 'pcm' };
    if (voice) body.voice = voice;
    const sp = Number(speed);
    if (Number.isFinite(sp) && sp > 0 && sp !== 1) body.speed = sp;
    const { res, keyUsed, keySource, keyFallback } = await hostCheckedFetch(SPEECH_ENDPOINT, { apiKey, model, providerRouting, body, signal });
    if (!res.ok) throw await httpError(res);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) {
      const err = new Error('OpenRouter: audio vuoto');
      err.provider = 'openrouter';
      throw err;
    }
    const ct = String(res.headers.get('content-type') || '');
    const mimeType = /rate=\d+/.test(ct) ? ct : 'audio/pcm;rate=24000';
    return {
      audioBase64: buf.toString('base64'),
      mimeType,
      generationId: res.headers.get('x-generation-id') || null,
      keyUsed, keySource, keyFallback,
    };
  }

  // `audioBase64` sono i byte grezzi, niente data URI; senza `language` il modello riconosce
  // la lingua da sé.
  async function transcribe({ apiKey, model, audioBase64, format, language, providerRouting, signal }) {
    const body = { model, input_audio: { data: audioBase64, format: format || 'wav' } };
    if (language) body.language = language;
    const { res, keyUsed, keySource, keyFallback } = await hostCheckedFetch(TRANSCRIPTIONS_ENDPOINT, { apiKey, model, providerRouting, body, signal });
    if (!res.ok) throw await httpError(res);
    const data = await res.json();
    const usage = data.usage || {};
    return {
      text: typeof data.text === 'string' ? data.text : '',
      servedBy: extractServedBy(data),
      generationId: res.headers.get('x-generation-id') || data.id || null,
      keyUsed, keyFallback,
      usage: {
        promptTokens: 0,
        completionTokens: 0,
        cachedPromptTokens: 0,
        seconds: Number(usage.seconds) || 0,
        // Per l'audio non ci sono token: l'unico numero sensato è il costo in dollari del router.
        costUsd: costoDaUsage(usage),
        keySource, keyFallback,
      },
    };
  }

  // `dim` chiede vettori accorciati; se ne arrivano di più lunghi si tagliano qui: contano le
  // prime componenti, e la ricerca vuole vettori tutti della stessa lunghezza.
  async function embed({ apiKey, model, texts, dim, providerRouting, signal }) {
    const input = (texts || []).map((t) => String(t == null ? '' : t));
    const body = { model, input };
    const d = Number(dim);
    if (Number.isInteger(d) && d > 0) body.dimensions = d;
    const { res, keyUsed, keySource, keyFallback } = await fetchWithKey(EMBEDDINGS_ENDPOINT, apiKey, (key, { own } = {}) => ({
      method: 'POST', headers: buildHeaders(key), body: payloadFor(body, providerRouting, model, own), signal,
    }), { model, providerRouting });
    if (!res.ok) throw await httpError(res, { apiKey, model, providerRouting });
    const data = await res.json();
    const rows = Array.isArray(data.data) ? data.data.slice() : [];
    rows.sort((a, b) => (Number(a.index) || 0) - (Number(b.index) || 0));
    const vectors = rows.map((r) => {
      const v = Array.isArray(r.embedding) ? r.embedding : [];
      return (Number.isInteger(d) && d > 0 && v.length > d) ? v.slice(0, d) : v;
    });
    const usage = data.usage || {};
    return {
      vectors,
      servedBy: extractServedBy(data),
      generationId: res.headers.get('x-generation-id') || data.id || null,
      keyUsed, keyFallback,
      usage: {
        promptTokens: usage.prompt_tokens || 0,
        completionTokens: 0,
        cachedPromptTokens: 0,
        costUsd: costoDaUsage(usage),
        keySource, keyFallback,
      },
    };
  }

  // ─── Decisioni (classificatori) ───────────────────────────────────────────
  // Un classificatore non scrive: a ogni domanda chiusa di `questions` (per nome) risponde con una probabilità,
  // dopo aver letto `state`. Le risposte tornano per nome in `answers`, tali e quali; il costo lo dice il router.
  // `retryAfterMs` sull'errore è l'attesa chiesta da un 429, per chi rimette la richiesta in coda.
  async function decisions({ apiKey, model, state, questions, providerRouting, signal }) {
    const body = { model, state, questions };
    const { res, keyUsed, keySource, keyFallback } = await hostCheckedFetch(DECISIONS_ENDPOINT, { apiKey, model, providerRouting, body, signal });
    if (!res.ok) {
      const err = await httpError(res);
      const attesa = Number(res.headers && typeof res.headers.get === 'function' ? res.headers.get('retry-after') : NaN);
      if (Number.isFinite(attesa) && attesa >= 0) err.retryAfterMs = attesa * 1000;
      throw err;
    }
    const data = (await res.json()) || {};
    const usage = data.usage || {};
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    return {
      answers: data.answers && typeof data.answers === 'object' ? data.answers : {},
      model: typeof data.model === 'string' && data.model ? data.model : model,
      servedBy: extractServedBy(data),
      keyUsed, keyFallback,
      usage: {
        promptTokens: num(usage.input_tokens != null ? usage.input_tokens : usage.prompt_tokens),
        completionTokens: num(usage.output_tokens != null ? usage.output_tokens : usage.completion_tokens),
        cachedPromptTokens: cachedPromptTokens(usage),
        cacheDetta: cacheDetta(usage),
        costUsd: costoDaUsage(usage),
        keySource, keyFallback,
      },
    };
  }

  // Per voce e dettatura il fornitore non è nella risposta: si chiede con l'id della
  // generazione, consultabile qualche secondo dopo. Torna { servedBy, costUsd } o null.
  async function lookupServedBy({ apiKey, generationId, signal }) {
    if (!generationId) return null;
    const res = await fetch(`${GENERATION_ENDPOINT}?id=${encodeURIComponent(generationId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    });
    if (res.status === 404) return null;
    if (!res.ok) throw await httpError(res);
    const data = (await res.json()).data || {};
    const name = typeof data.provider_name === 'string' ? data.provider_name.trim() : '';
    return { servedBy: name || null, costUsd: costoDichiarato(data.total_cost, data.is_byok, data.upstream_inference_cost) };
  }

  // ─── Cosa sa OpenRouter di una chiave ─────────────────────────────────────
  // `GET /auth/key` con la chiave come Bearer: etichetta, tetto (null = nessun
  // tetto), spesa, residuo. La pagina dell'uso lo mostra per la chiave propria.
  // Nessun ripiego qui: la domanda è proprio su QUELLA chiave.
  //
  // Il tetto su una chiave è facoltativo e di solito non c'è: allora quello
  // che resta da spendere è il credito dell'ACCOUNT (comprato meno consumato),
  // che OpenRouter dice a `GET /credits` con la stessa chiave. Si chiede solo
  // in quel caso, e se non risponde resta la sola spesa (primo giro di
  // verifica del ramo).
  async function keyInfo({ apiKey, signal }) {
    const res = await fetch(AUTH_KEY_ENDPOINT, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    });
    if (!res.ok) throw await httpError(res);
    const data = (await res.json()).data || {};
    const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
    const out = {
      label: typeof data.label === 'string' ? data.label : '',
      limit: num(data.limit),
      usage: num(data.usage) || 0,
      limit_remaining: num(data.limit_remaining),
      account: null,
    };
    // Il credito del conto serve sempre: è quello che resta a una chiave
    // senza tetto, e con un tetto è il numero che conta quando il conto ha
    // meno del residuo del tetto (secondo giro di verifica del ramo).
    try {
      const r2 = await fetch(CREDITS_ENDPOINT, { headers: { Authorization: `Bearer ${apiKey}` }, signal });
      if (r2.ok) {
        const d2 = (await r2.json()).data || {};
        const credits = num(d2.total_credits);
        const used = num(d2.total_usage);
        if (credits != null) out.account = { credits, usage: used || 0 };
      }
    } catch (_) { out.account = null; }
    return out;
  }

  // Un aggiornamento a computer fermo non parte mentre una funzione aspetta un modello (#4296).
  const { segui } = require('../chiamateInCorso');
  global.SN_PROVIDER_OPENROUTER = {
    listModels, complete: segui(complete), streamComplete: segui(streamComplete), reasoningField, providerBlock, extractServedBy,
    cachedPromptTokens, cacheDetta, reasoningTokensOf, cacheWriteTokens, conPuntiDiCache, vuoleCacheEsplicita, synthesizeSpeech: segui(synthesizeSpeech), transcribe: segui(transcribe), embed: segui(embed), decisions: segui(decisions), lookupServedBy, keyInfo, fetchWithKey,
    modelHosts, hostGiaLetti, forgetModelHosts, hostVerdict, forgetReasoningRefusals, modelliCheRagionanoSempre, zdrApplies, zdrHostsOf,
    createToolCallAccumulator, createReasoningDetailsAccumulator, toolsFields, maxTokensField, attesaChiesta, httpError,
    ENDPOINT, MODELS_ENDPOINT, SPEECH_ENDPOINT, TRANSCRIPTIONS_ENDPOINT, EMBEDDINGS_ENDPOINT, DECISIONS_ENDPOINT,
    GENERATION_ENDPOINT, AUTH_KEY_ENDPOINT, CREDITS_ENDPOINT, ZDR_ENDPOINT,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
