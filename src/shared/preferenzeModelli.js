// Le voci di modelli, fornitori, chiavi e spesa, a parole, e come si trova la funzione a cui cambiare il modello
// («chat», «mazzi», «correttore»). Le usa preferences.js.

(function (global) {
  'use strict';

  const {
    parsePrefBool, parseItalianNumber, VOCE_AUTOMATICA, DI_SERIE, predefinito, partenzaDi, ritorno, pianoChiave,
  } = global.SN_PREFERENZE_COMUNI;

  // Maschera la chiave API nell'etichetta di conferma: i primi e gli ultimi caratteri bastano
  // a riconoscere QUALE chiave si sta impostando, senza stampare il segreto nel popup.
  function maskKey(k) {
    const s = String(k == null ? '' : k).trim();
    if (s.length <= 8) return '••••';
    return `${s.slice(0, 4)}…${s.slice(-4)}`;
  }

  // Le funzioni che hanno un modello scelto da chi usa Filo, coi nomi con cui si possono dire: quello delle Opzioni,
  // quello del censimento, l'id. «chat» da sola è la chat con Filo: è quella che si intende quasi sempre.
  function funzioniConModello() {
    if (!global.SN_MODEL_USAGE && typeof require === 'function') require('./modelUsage.js');
    const U = global.SN_MODEL_USAGE;
    if (!U || typeof U.list !== 'function') return [];
    const MC = global.SN_MODEL_CHAIN;
    const nascoste = typeof U.funzioniNascoste === 'function' ? U.funzioniNascoste() : new Set();
    return U.list().filter((e) => e.from === 'user' && e.ref && !nascoste.has(e.ref)).map((e) => {
      const griglia = MC && typeof MC.etichetta === 'function' ? MC.etichetta(e.ref) : '';
      const nome = griglia && griglia !== e.ref ? griglia : e.label;
      return { action: e.ref, nome, nomi: [nome, e.label, e.id, e.ref].filter(Boolean) };
    });
  }
  // I nomi con cui le persone dicono una funzione (#1602), in italiano e in inglese, per id del censimento (modelUsage.js).
  // Una famiglia (più id) cambia tutte le sue funzioni insieme: «i mazzi» sono le quattro «Mazzi — …».
  const ALIAS_FUNZIONI = [
    { nome: 'Chat con Filo', ids: ['filo-chat'], nomi: ['chat', 'chat con filo', 'chat di filo', 'chat della home', 'filo chat', 'chat with filo', 'home chat'] },
    {
      nome: 'Mazzi', ids: ['decks-chat', 'decks-opinion', 'decks-autotag', 'decks-search-filter'],
      nomi: ['mazzi', 'mazzo', 'deck builder', 'deckbuilder', 'deck', 'decks', 'costruttore di mazzi', 'magic', 'mtg', 'deck builder mtg'],
    },
    { nome: 'Correttore', ids: ['spellcheck-semantic', 'spellcheck-context'], nomi: ['correttore', 'correttore ortografico', 'correzione', 'spellcheck', 'spell check', 'spell checker', 'spelling', 'proofreader'] },
    { nome: 'Dettatura dal microfono', ids: ['transcribe-audio'], nomi: ['dettatura', 'dettare', 'microfono', 'trascrizione audio', 'dictation', 'speech to text', 'voice typing'] },
    { nome: 'Dettatura ripulita', ids: ['dictation-cleanup'], nomi: ['dettatura ripulita', 'ripulitura della dettatura', 'pulizia della dettatura', 'dictation cleanup'] },
    { nome: 'Lettura ad alta voce', ids: ['tts'], nomi: ['lettura ad alta voce', 'leggi ad alta voce', 'voce', 'sintesi vocale', 'read aloud', 'text to speech', 'tts', 'voice'] },
  ];
  const ARTICOLO = /^(?:(?:il|lo|la|i|gli|le|l|del|dello|della|dei|degli|delle|dell|per|per il|per la|per i|per le|the|of|for)\s+)+/;
  function aliasDetto(pk) {
    const senza = pk.replace(/[«»"']/g, ' ').replace(/\s+/g, ' ').trim().replace(ARTICOLO, '');
    return ALIAS_FUNZIONI.find((a) => a.nomi.some((n) => n === senza)) || null;
  }
  // Tutti i nomi detti dalle persone, per chi cerca il modello di una funzione (la lettura delle impostazioni).
  const nomiDetti = () => ALIAS_FUNZIONI.flatMap((a) => a.nomi);
  const TORNA_AL_PREDEFINITO = /^(?:(?:quello|il modello|il) )?(?:predefinit[oa]|di serie|default|standard|come (?:prima|gli altri|le altre))$/;
  function funzioneDetta(raw) {
    const pk = pianoChiave(raw);
    if (!pk) return { nessuna: true };
    const tutte = funzioniConModello();
    const alias = aliasDetto(pk);
    if (alias) {
      const fs = alias.ids.map((id) => tutte.find((x) => x.nomi.includes(id))).filter(Boolean);
      if (fs.length === 1) return { f: fs[0] };
      if (fs.length > 1) return { famiglia: { nome: alias.nome, funzioni: fs } };
    }
    const esatte = tutte.filter((x) => x.nomi.some((n) => pianoChiave(n) === pk));
    if (esatte.length === 1) return { f: esatte[0] };
    const dentro = tutte.filter((x) => x.nomi.some((n) => pianoChiave(n).includes(pk)));
    if (dentro.length === 1) return { f: dentro[0] };
    if (dentro.length > 1) return { ambigue: dentro };
    return { nessuna: true };
  }
  // Dove va il modello scelto per una funzione: coi Modelli predefiniti sopra di loro, per quella funzione sola (il resto
  // resta dell'owner); senza, nella configurazione personale. Una regola per la chat e per l'avviso dei crediti.
  function doveModelloScelto(settings) {
    return settings && settings.useDefaultModels === false ? 'models' : 'modelliScelti';
  }
  // «Chat con Filo: claude, deepseek» → { action, actions, nomi, nome, refs, diSerie }, { rifiuto } o null. Il separatore è il
  // primo «→», «=» o «:» che ha a sinistra una funzione: gli id di OpenRouter possono contenere i due punti.
  // «Mazzi: haiku» cambia la famiglia intera; «<funzione>: di serie» rimette il modello dei Modelli predefiniti.
  function modelloDiFunzione(v) {
    const testo = String(v == null ? '' : v).trim();
    if (!testo) return null;
    let ambigue = null;
    for (const sep of ['→', '=>', '=', ':']) {
      let idx = testo.indexOf(sep);
      while (idx > 0) {
        const f = funzioneDetta(testo.slice(0, idx));
        if (f.f || f.famiglia) {
          const resto = testo.slice(idx + sep.length).trim();
          const fs = f.f ? [f.f] : f.famiglia.funzioni;
          const corto = (x) => (x.nome.startsWith(`${f.famiglia.nome} — `) ? x.nome.slice(f.famiglia.nome.length + 3) : x.nome);
          const nomi = f.f ? [f.f.nome] : fs.map(corto);
          const nome = f.f ? f.f.nome : `${f.famiglia.nome}: ${nomi.join(', ')}`;
          const base = { action: fs[0].action, actions: fs.map((x) => x.action), nomi, nome };
          const pr = pianoChiave(resto);
          if (DI_SERIE.test(pr.replace(/^quell[oa]\s+/, '')) || TORNA_AL_PREDEFINITO.test(pr) || VOCE_AUTOMATICA.test(pr)) {
            return { ...base, refs: [], diSerie: true };
          }
          const refs = resto.split(',').map((x) => x.trim()).filter(Boolean);
          if (!refs.length) return null;
          if (refs.some((x) => x.length > 200)) return null;
          return { ...base, refs };
        }
        if (f.ambigue && !ambigue) ambigue = f.ambigue;
        idx = testo.indexOf(sep, idx + sep.length);
      }
    }
    const elenco = `Le funzioni sono: ${funzioniConModello().map((x) => `«${x.nome}»`).join(', ')}. Riprova col nome di quella che l'utente intende, o chiediglielo.`;
    if (ambigue) {
      return { rifiuto: `la funzione detta può essere più d'una: ${ambigue.map((x) => `«${x.nome}»`).join(', ')}`, perModello: elenco };
    }
    if (/[→=:]/.test(testo)) return { rifiuto: 'non trovo la funzione di cui cambiare il modello', perModello: elenco };
    return null;
  }

  // Il rifiuto dell'interruttore dei fornitori esclusi chiesto senza una chiave propria (#962): lo legge l'utente.
  const SENZA_CHIAVE_PROPRIA = 'serve una tua chiave OpenRouter, da mettere nella pagina Uso di Filo. Senza, le richieste '
    + 'passano dalla chiave di Filo, e lì i fornitori esclusi restano esclusi';

  const VOCI_SCELTA = [
    // ── Modelli / provider / chiavi / costi — costo 2; cambiare chi elabora i dati o alzare la spesa abbassa una difesa ──
    {
      scrive: ['useDefaultModels'],
      aiuto: 'true | false',
      keys: ['modelli_predefiniti', 'modelli predefiniti', 'usa modelli predefiniti', 'modelli di default', 'configurazione predefinita modelli'],
      costo: 2,
      allenta: (r) => r.partial.useDefaultModels === false,
      risk: 'Decide se Filo usa i modelli AI predefiniti o la tua configurazione personalizzata. '
        + 'Cambia quali modelli elaborano le tue richieste, con effetti su qualità e costi.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { useDefaultModels: b }, label: `Modelli predefiniti → ${b ? 'attivi' : 'disattivati'}` };
      },
    },
    {
      // Il modello di una funzione (#819), come la griglia di Opzioni → Modelli. Che esista, che sia adatto e quanto
      // costa lo controlla il main prima della conferma: qui c'è solo la lettura della frase.
      // Coi modelli predefiniti accesi cambia solo quella funzione, sopra i predefiniti (#1346); «predefinito» la riporta.
      scrive: ['models.*', 'modelliScelti.*'],
      aiuto: '"<funzione>: <modello>[, <ripiego>…]" (es. "Chat con Filo: kimi"), la funzione anche come la dice l\'utente («deck builder», «correttore», «dettatura», «voce»: un nome che copre più funzioni le cambia tutte), modello del registro o id di OpenRouter; "<funzione>: predefinito" la rimette',
      keys: ['modello_funzione', 'modello di una funzione', 'modello della funzione', 'modello per la funzione',
        'modello per una funzione', 'cambia modello', 'modello per'],
      // I fornitori esclusi restano esclusi con qualunque modello: cambiarlo cambia costo e qualità, non abbassa difese.
      costo: 2,
      risk: 'Cambia il modello che elabora le richieste di questa funzione: qualità, velocità e costo cambiano, '
        + 'e i dati vanno al fornitore di quel modello.',
      build(v, attuali) {
        const r = modelloDiFunzione(v);
        if (!r) return null;
        if (r.rifiuto) return r;
        // Senza le impostazioni di adesso (il popup, il controllo prima dell'OK) vale la griglia; chi applica le passa.
        const dove = attuali ? doveModelloScelto(attuali) : 'models';
        const catena = r.refs.join(', ');
        const detto = r.diSerie ? 'quello predefinito' : catena;
        // «Predefinito» coi modelli propri: la catena dei predefiniti la mette il main, che la conosce (costoModelli).
        return {
          partial: { [r.diSerie ? (attuali ? dove : 'modelliScelti') : dove]: Object.fromEntries(r.actions.map((a) => [a, catena])) },
          label: `Modello per «${r.nome}» → ${detto}`,
          campo: `Modello per «${r.nome}»`,
          valore: detto,
          modelloFunzione: { action: r.action, actions: r.actions, nomi: r.nomi, refs: r.refs, nome: r.nome, ...(r.diSerie ? { diSerie: true } : {}) },
        };
      },
    },
  ];

  const VOCI_FORNITORI = [
    {
      scrive: ['openWeightsOnly'],
      aiuto: 'true | false (spegne tutti i modelli proprietari, Anthropic compresa, e lascia solo modelli a pesi aperti serviti da fornitori indipendenti)',
      keys: ['solo_pesi_aperti', 'solo pesi aperti', 'modelli a pesi aperti', 'solo modelli a pesi aperti',
        'solo modelli aperti', 'modelli aperti', 'modelli proprietari', 'niente modelli proprietari',
        'disattiva modelli proprietari', 'open weights'],
      costo: 2,
      allenta: (r) => r.partial.openWeightsOnly === false,
      risk: 'Spegne tutti i modelli proprietari (Anthropic compresa) e lascia lavorare solo modelli '
        + 'a pesi aperti serviti da fornitori indipendenti. Alcune funzioni cambiano modello e quelle '
        + 'senza equivalente aperto smettono di funzionare finché non lo rispegni.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return {
          partial: { openWeightsOnly: b },
          label: `Solo modelli a pesi aperti → ${b ? 'attivo' : 'disattivato'}`,
        };
      },
    },
    {
      // Vale solo con una chiave OpenRouter propria: senza, il main lo rifiuta prima della conferma (SENZA_CHIAVE_PROPRIA).
      scrive: ['ownKeyAllProviders'],
      aiuto: 'true | false (con una chiave OpenRouter propria, le richieste pagate con lei possono andare anche ai fornitori che Filo esclude perché producono modelli; restano esclusi quelli che servono male, e con «solo pesi aperti» acceso non cambia niente; con la chiave di Filo l\'esclusione vale sempre)',
      keys: ['fornitori_esclusi', 'fornitori esclusi', 'usa anche i fornitori esclusi', 'con la mia chiave usa anche i fornitori esclusi',
        'fornitori esclusi con la mia chiave', 'lista di esclusione', 'lista dei fornitori esclusi', 'esclusione dei fornitori'],
      costo: 2,
      allenta: (r) => r.partial.ownKeyAllProviders === true,
      risk: 'Le richieste pagate con la tua chiave OpenRouter potranno andare anche ai fornitori che Filo esclude '
        + 'perché producono modelli (come Google, OpenAI o xAI), che riceveranno i testi che mandi. Quelli che servono male '
        + 'restano esclusi, e con «Solo modelli a pesi aperti» acceso anche chi produce i modelli. Con la chiave di Filo restano esclusi tutti.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return {
          partial: { ownKeyAllProviders: b },
          label: `Fornitori esclusi con la tua chiave → ${b ? 'usati' : 'esclusi'}`,
        };
      },
    },
    {
      scrive: ['ordineHost'],
      aiuto: '"velocità" | "latenza" | "prezzo" | "filo" (come si sceglie chi serve ogni modello: "velocità"=la risposta intera arriva prima, dai tempi misurati su questo computer e finché sono pochi dai token al secondo, "latenza"=prima parola più rapida, "prezzo"=il più economico, "filo"=torna alla scelta di Filo; vale anche per i modelli predefiniti, e i fornitori esclusi restano esclusi)',
      keys: ['ordine_host', 'ordine host', 'host dei modelli', 'host', 'ordinamento host', 'host più veloci',
        'velocità dei modelli', 'modelli più veloci', 'chat più veloce', 'host più economici', 'provider sort'],
      costo: 2,
      risk: 'Cambia quali host servono i modelli: più veloci di solito costano di più, più economici rispondono più lentamente.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        if (!s) return null;
        let sort = null;
        if (/(filo|auto|predefinit|default|standard|ripristin|reset|nessun)/.test(s)) sort = '';
        else if (/(latenz|latency|pront|prima parola|reattiv)/.test(s)) sort = 'latency';
        else if (/(prezz|price|econom|costo|cost|risparm|meno car)/.test(s)) sort = 'price';
        else if (/(veloc|throughput|rapid|svelt|token)/.test(s)) sort = 'throughput';
        if (sort === null) return null;
        const nomi = { '': 'scelti da Filo', throughput: 'più veloci', latency: 'risposta più pronta', price: 'più economici' };
        return { partial: { ordineHost: sort }, label: `Host dei modelli → ${nomi[sort]}` };
      },
    },
    {
      scrive: ['provider'],
      aiuto: '"openrouter"',
      keys: ['provider', 'fornitore', 'provider ai', 'provider modelli'],
      costo: 2,
      allenta: () => true,
      risk: 'Cambia il fornitore AI che elabora le tue richieste. '
        + 'Le richieste e i relativi costi passeranno dal nuovo provider, con la sua chiave API.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const map = { openrouter: 'openrouter', 'open router': 'openrouter', or: 'openrouter' };
        const provider = map[s];
        if (!provider) return null;
        return { partial: { provider }, label: 'Provider → OpenRouter' };
      },
    },
    {
      scrive: ['apiKeys.openrouter'],
      aiuto: 'la chiave API di OpenRouter come testo',
      keys: ['chiave_openrouter', 'chiave openrouter', 'api key openrouter', 'chiave api openrouter', 'openrouter key'],
      costo: 2,
      allenta: () => true,
      risk: 'Imposta la chiave API di OpenRouter. È una credenziale che autorizza spese sul tuo '
        + 'account: confermala solo se questa chiave arriva davvero da te.',
      build(v) {
        const s = String(v == null ? '' : v).trim();
        if (!s) return null;
        return { partial: { apiKeys: { openrouter: s } }, label: `Chiave OpenRouter → ${maskKey(s)}` };
      },
    },

    {
      scrive: ['apiKeys.tavily'],
      aiuto: 'la chiave API di Tavily come testo',
      keys: ['chiave_tavily', 'chiave tavily', 'api key tavily', 'chiave ricerca', 'chiave api tavily', 'tavily key'],
      costo: 2,
      allenta: () => true,
      risk: 'Imposta la chiave API di Tavily, il servizio di ricerca web. È una credenziale '
        + 'collegata al tuo account Tavily: confermala solo se arriva davvero da te.',
      build(v) {
        const s = String(v == null ? '' : v).trim();
        if (!s) return null;
        return { partial: { apiKeys: { tavily: s } }, label: `Chiave Tavily → ${maskKey(s)}` };
      },
    },
    {
      scrive: ['monthlyLimitEur'],
      aiuto: 'numero in euro (limite di spesa mensile di quello che paghi con le tue chiavi, non con la chiave di Filo; 0 = nessun limite)',
      keys: ['limite_spesa', 'limite di spesa', 'limite spesa', 'limite di spesa mensile', 'limite mensile', 'budget mensile', 'spesa massima', 'limite costi', 'budget', 'tetto di spesa', 'tetto spesa'],
      costo: 2,
      allenta: (r, at) => {
        const tetto = (v) => (Number(v) > 0 ? Number(v) : Infinity);
        const prima = at && at.monthlyLimitEur;
        return prima == null || tetto(r.partial.monthlyLimitEur) > tetto(prima);
      },
      risk: 'Imposta il tetto di spesa mensile per le richieste AI pagate con le tue chiavi (la chiave di Filo non conta; '
        + '0 lo spegne). Alzarlo può far aumentare i costi; abbassarlo può bloccare le richieste una volta raggiunto il limite.',
      build(v) {
        let n = parseItalianNumber(v);
        if (!Number.isFinite(n) || n < 0) return null;
        n = Math.min(10000, n);
        const eur = n.toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
        return { partial: { monthlyLimitEur: n }, label: `Limite di spesa mensile → ${eur} €` };
      },
    },
    {
      // #575 — quanto può costare un acquisto che Filo fa dentro una pagina: oltre, il motore non clicca nemmeno col sì.
      scrive: ['acquistiPagina.tettoPerAcquisto'],
      aiuto: 'numero in euro (quanto può costare al massimo un acquisto che Filo fa per te dentro un sito; con un tetto Filo non compra nemmeno quando il prezzo non è in euro o non si legge; 0 = nessun tetto, ogni acquisto chiede comunque conferma)',
      keys: ['tetto_acquisti', 'tetto acquisti', 'tetto per acquisto', 'tetto di spesa per acquisto', 'limite acquisti', 'limite per acquisto',
        'spesa massima per acquisto', 'tetto degli acquisti'],
      costo: 2,
      allenta: (r, at) => {
        const tetto = (v) => (Number(v) > 0 ? Number(v) : Infinity);
        const prima = at && at.acquistiPagina ? at.acquistiPagina.tettoPerAcquisto : null;
        return tetto(r.partial.acquistiPagina.tettoPerAcquisto) > tetto(prima);
      },
      risk: 'Decide quanto può costare al massimo un acquisto che Filo fa per te dentro un sito (0 lo toglie). Alzarlo lascia passare '
        + 'acquisti più cari; ogni acquisto chiede comunque la tua conferma con lo scontrino.',
      build(v) {
        // La regola del tetto sta con quelle degli acquisti: nel main la carica il loader, caricato da solo la chiede qui.
        const A = global.SN_AGIRE_PAGINA || (require('./agirePagina.js'), global.SN_AGIRE_PAGINA);
        const n = A.tettoValido(parseItalianNumber(v));
        if (n == null) return null;
        const eur = n.toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
        return { partial: { acquistiPagina: { tettoPerAcquisto: n } }, label: n > 0 ? `Tetto per acquisto → ${eur} €` : 'Tetto per acquisto → nessuno' };
      },
    },
    {
      scrive: ['costoModelli.soglia'],
      aiuto: 'numero di volte (0-1000): avvisa quando il modello scelto per una funzione costa almeno tante volte il predefinito; 0 o "mai" per non avvisare',
      keys: ['avviso_modelli_costosi', 'avviso modelli costosi', 'avviso sui modelli costosi', 'soglia avviso costo modelli',
        'avviso costo modello', 'avviso costo modelli', 'modelli costosi', 'soglia modelli costosi'],
      costo: 1,
      risk: 'Decide quando Filo ti avvisa che il modello scelto per una funzione costa molto più del predefinito.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = ['mai', 'spento', 'spenta', 'off', 'no', 'nessuno', 'disattiva', 'disattivato'].includes(s) ? 0 : parseItalianNumber(s);
        const torna = predefinito(v);
        if (torna) n = partenzaDi('costoModelli.soglia');
        if (!Number.isFinite(n) || n < 0) return null;
        n = Math.min(1000, n);
        const volte = n.toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 1 });
        const label = n > 0 ? `Avviso sui modelli costosi → oltre ${volte} volte il predefinito` : 'Avviso sui modelli costosi → mai';
        return torna ? ritorno(['costoModelli.soglia'], label) : { partial: { costoModelli: { soglia: n } }, label };
      },
    },
  ];

  global.SN_PREFERENZE_MODELLI = {
    VOCI_SCELTA, VOCI_FORNITORI, funzioneDetta, nomiDetti, doveModelloScelto, SENZA_CHIAVE_PROPRIA,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
