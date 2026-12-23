// Mappa "linguaggio naturale → preferenza dell'app" per IMPOSTA_PREFERENZA: quale voce indica una chiave detta in chat,
// cosa si salva, costo e difesa abbassata (#530). Le voci stanno in preferenze<Area>.js: qui si uniscono, nel loro ordine.
// Regole: tests/unit/preferences.test.mjs (rischio obbligatorio, testo libero mai tagliato) e vociImpostazioni.test.mjs (`scrive`, `aiuto`).

(function (global) {
  'use strict';

  // Nel main le carica il loader; negli unit test che caricano solo questo file le porta require.
  const PARTI = ['Comuni', 'Elenchi', 'Aspetto', 'Autonomia', 'Bluetooth', 'Bordi', 'Campi', 'Cartelle', 'Categorie', 'Chat', 'Computer',
    'Correttore', 'Modelli', 'Pagine', 'Privacy', 'Schede', 'Sicurezza', 'Siti', 'Suoni', 'Tasti', 'Voce'];
  for (const parte of PARTI) {
    if (!global[`SN_PREFERENZE_${parte.toUpperCase()}`] && typeof require === 'function') require(`./preferenze${parte}.js`);
  }

  const {
    parsePrefBool, testoVisibile, parseItalianNumber, cifre, conVirgola, ritorno, nidifica, dentro, durataDetta, pianoChiave,
  } = global.SN_PREFERENZE_COMUNI;
  const { vocePer, sitoLeggibile } = global.SN_PREFERENZE_ELENCHI;
  const { nomeCartella } = global.SN_PREFERENZE_CARTELLE;
  const { tonoDa, TONI_ETICHETTE } = global.SN_PREFERENZE_SUONI;
  const { PARAMETRI_COLORE_TAB } = global.SN_PREFERENZE_SCHEDE;
  const {
    funzioneDetta, nomiDetti, doveModelloScelto, SENZA_CHIAVE_PROPRIA,
  } = global.SN_PREFERENZE_MODELLI;

  // Maschera la chiave API nell'etichetta di conferma: i primi e gli ultimi caratteri bastano
  // a riconoscere QUALE chiave si sta impostando, senza stampare il segreto nel popup.
  function maskKey(k) {
    const s = String(k == null ? '' : k).trim();
    if (s.length <= 8) return '••••';
    return `${s.slice(0, 4)}…${s.slice(-4)}`;
  }

  // Un testo libero che finisce in un popup di conferma, ridotto a quello che si
  // legge: quello che l'utente conferma è quello che si salva (#592).
  function testoVisibile(v) {
    return global.SN_CONST.testoLeggibile(v);
  }
  const NESSUNO_STILE = ['nessuno', 'nessuna', 'niente', 'predefinito', 'default', 'togli', 'toglilo', 'rimuovi',
    'cancella', 'azzera', 'reset', 'nessuno stile', 'nessuno (predefinito)'];

  // Interpreta un numero scritto in linguaggio naturale tollerando il formato
  // italiano (punto = separatore delle migliaia, virgola = decimale) SENZA
  // rompere il formato inglese (punto decimale). Nasce dal bug: "2.500 euro"
  // veniva letto come 2,50 perché il punto delle migliaia finiva per fare da
  // separatore decimale. Regole di disambiguazione (nell'ordine):
  //   • se c'è una virgola → è SEMPRE il decimale, e ogni punto è migliaia:
  //       "2.500,50" → 2500.50   "1.234,5" → 1234.5   "2,50" → 2.5
  //   • se ci sono SOLO punti e la stringa è fatta di gruppi da 3 cifre
  //     (es. "2.500", "1.000", "1.234.567") → sono separatori di migliaia:
  //       "2.500" → 2500   "1.000" → 1000
  //   • altrimenti il punto è decimale (formato inglese), invariato:
  //       "1.5" → 1.5   "2.50" → 2.5   "0.9" → 0.9
  // Ritorna un numero finito oppure NaN.
  function parseItalianNumber(raw) {
    let s = String(raw == null ? '' : raw).trim().replace(/[^0-9.,-]/g, '');
    if (!s) return NaN;
    if (s.includes(',')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      if (!global.SN_NUMERI && typeof require === 'function') { try { require('./numeri.js'); } catch (_) {} }
      const m = global.SN_NUMERI.migliaia(s);
      if (Number.isFinite(m)) return m;
    }
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : NaN;
  }
  // Il verso opposto, per i numeri interi che l'utente legge: 1.500 ms, 1.200 caratteri.
  const cifre = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 0 });
  const conVirgola = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 2 });
  const decimali = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 1, maximumFractionDigits: 2 });

  // I toni della suoneria e degli avvisi: gli id sono quelli di SN_SOUNDS (sounds.js).
  const TONI = {
    standard: 'default', default: 'default', normale: 'default',
    delicata: 'gentle', gentle: 'gentle', dolce: 'gentle', morbida: 'gentle',
    urgente: 'urgent', urgent: 'urgent', forte: 'urgent', acuto: 'urgent',
    carillon: 'chime', chime: 'chime',
    campanello: 'bell', campana: 'bell', bell: 'bell', calda: 'bell', caldo: 'bell',
  };
  const TONI_ETICHETTE = { default: 'Standard', gentle: 'Delicata', urgent: 'Urgente', chime: 'Carillon', bell: 'Campanello' };
  function tonoDa(v) {
    return TONI[String(v == null ? '' : v).trim().toLowerCase()] || null;
  }
  // Chiedere un suono vuol dire volerlo sentire (#1267): col suo volume a zero torna a quello di serie, e la
  // conferma lo dice. `attuale`: il volume salvato di quel suono.
  function volumeUdibile(attuale, diSerie) {
    if (attuale === undefined || attuale === null || Number(attuale) !== 0) return null;
    return { volume: diSerie, frase: `; il volume era a zero, ora è al ${diSerie}%` };
  }
  function suoneriaTempi() {
    if (!global.SN_SUONERIA_TEMPI && typeof require === 'function') require('./suoneriaTempi.js');
    return global.SN_SUONERIA_TEMPI;
  }
  // «Torna com'era di serie» detto per una voce: non è il nome di una voce, né lo è un sì/no.
  const VOCE_AUTOMATICA = /^(?:auto|automatic[ao]|nessun[ao]?|niente|default|predefinit[ao]|di serie|standard|originale|normale|quella di serie)$/;
  function voceAutomatica(v) {
    if (typeof v === 'boolean' || typeof v === 'number') return true;
    const s = String(v == null ? '' : v).trim().toLowerCase().replace(/[.!]+$/, '');
    return VOCE_AUTOMATICA.test(s) || parsePrefBool(s) !== null;
  }
  // Il tetto delle durate degli avvisi sta nella loro regola: lo stesso del campo nelle Preferenze.
  function avvisiTempo() {
    if (!global.SN_AVVISI && typeof require === 'function') require('./avvisiTempo.js');
    return global.SN_AVVISI;
  }
  const NOTIF_SEC_MAX = avvisiTempo().MAX_SEC;
  function limitiOsserva(campo) {
    const [min, max] = global.SN_CONST.OSSERVA_LIMITI[campo];
    return `${cifre(min)}-${cifre(max)}`;
  }
  const VOCE_MAX = 200;

  function tettoStile() {
    const C = global.SN_CONST;
    return C && C.AGENT_STYLE_MAX ? `al massimo ${C.AGENT_STYLE_MAX} caratteri` : 'con un tetto di lunghezza';
  }

  // Una voce che vale solo con un interruttore principale acceso: chiesta con quello spento, Filo lo dice (#835),
  // così «blocca x.com» non promette un blocco che non c'è.
  const PRINCIPALI = {
    bloccoSiti: { percorso: 'security.siteBlock.enabled', nome: 'il blocco dei siti in blacklist', chiave: 'blocco_siti' },
    sitiPericolosi: { percorso: 'security.safeBrowse.enabled', nome: 'l\'avviso sui siti pericolosi', chiave: 'navigazione_sicura' },
    pubblicita: { percorso: 'security.adblock.enabled', nome: 'il blocco di pubblicità e tracker', chiave: 'blocco_pubblicita' },
    popup: { percorso: 'security.blockPopups', nome: 'il blocco dei popup', chiave: 'blocco_popup' },
  };
  function principaleSpento(sotto, attuali) {
    const m = sotto && PRINCIPALI[sotto];
    if (!m || !attuali || dentro(attuali, m.percorso) !== false) return '';
    return `${m.nome} è spento: finché non si riaccende (chiave ${m.chiave}) questo cambio non ha effetto`;
  }

  // Un interruttore della pagina Sicurezza: a parole sì/no, costo 2 col rischio in chiaro (#949). Spegnerlo
  // abbassa una difesa (#530), tranne dove `spentoAllenta` è falso.
  function interruttore({ keys, percorso, nome, risk, aiuto, stati = ['attivo', 'disattivato'], spentoAllenta = true, sotto = '' }) {
    return {
      keys,
      scrive: [percorso],
      aiuto: aiuto || 'true | false',
      costo: 2,
      // Senza un verso che abbassa una difesa non è un freno: spegnerlo manda fuori meno, quindi stringe (costo 1).
      ...(spentoAllenta ? { allenta: (r) => dentro(r.partial, percorso) === false } : { stringe: (r) => dentro(r.partial, percorso) === false }),
      avviso: (r, at) => (dentro(r.partial, percorso) === true ? principaleSpento(sotto, at) : ''),
      risk,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: nidifica(percorso, b), label: `${nome} → ${b ? stati[0] : stati[1]}` };
      },
    };
  }

  // I limiti dei due tetti stanno con la loro regola (filoContesto.js), che nel main è già caricata.
  function contestoFilo() {
    if (!global.SN_FILO_CONTESTO && typeof require === 'function') require('./filoContesto.js');
    return global.SN_FILO_CONTESTO;
  }

  // Un tetto del contesto chiesto a parole («50 mila», «2 milioni»): i limiti e l'arrotondamento sono quelli dei campi
  // di Preferenze e Modelli predefiniti (numeroDelTetto). null se non è un numero.
  function tettoAParole(k, v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    let n = parseItalianNumber(s);
    if (!Number.isFinite(n)) return null;
    if (/\d\s*(k|mila)\b/.test(s)) n *= 1000;
    else if (/\d\s*(m|milion[ei])\b/.test(s)) n *= 1000000;
    return contestoFilo().numeroDelTetto(k, n);
  }
  // Il cambio a parole di un tetto in token e la sua riga nella cronologia: uno per tutti i tetti, come i campi.
  const cambioDelTetto = (k, nome) => (v) => {
    if (predefinito(v)) return { partial: { contestoFilo: { [k]: null } }, label: `${nome} → come i predefiniti` };
    const n = tettoAParole(k, v);
    if (n == null) return null;
    return { partial: { contestoFilo: { [k]: n } }, label: `${nome} → ${n.toLocaleString('it-IT', { useGrouping: true })}` };
  };
  const limitiDelTetto = (k) => contestoFilo().LIMITI[k].map((n) => n.toLocaleString('it-IT', { useGrouping: true })).join('-');

  function lunghezzaRisposte() {
    if (!global.SN_LUNGHEZZA_RISPOSTE && typeof require === 'function') require('./lunghezzaRisposte.js');
    return global.SN_LUNGHEZZA_RISPOSTE;
  }

  // Il tetto delle risposte di una famiglia di funzioni (#1097.3): «16 mila», «32k», «predefinito».
  function setterLunghezza(famiglia, nome, keys) {
    return {
      scrive: [`lunghezzaRisposte.${famiglia}`],
      aiuto: `token 1.024-262.144, o "predefinito" (quanto può essere lunga una risposta per ${nome}; oltre si ferma e lo dice)`,
      keys,
      costo: 2,
      risk: 'Un tetto più alto lascia finire le risposte lunghe, ma un modello che si incarta costa di più prima di fermarsi, e qualche fornitore che non regge il tetto viene scartato; uno più basso costa meno e interrompe prima le risposte lunghe.',
      build(v) {
        const nomeTetto = `Lunghezza massima delle risposte per ${nome}`;
        if (predefinito(v)) return { partial: { lunghezzaRisposte: { [famiglia]: null } }, label: `${nomeTetto} → come i predefiniti` };
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = parseItalianNumber(s);
        if (!Number.isFinite(n)) return null;
        if (/\d\s*(k|mila)\b/.test(s)) n *= 1000;
        const token = lunghezzaRisposte().numeroIn(n);
        return { partial: { lunghezzaRisposte: { [famiglia]: token } }, label: `${nomeTetto} → ${token.toLocaleString('it-IT', { useGrouping: true })} token` };
      },
    };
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

  // Le scorciatoie di Spiega, Traduci, Salva per dopo e Aiuto (#842), come le cambiano le Preferenze: lettura e
  // controlli stanno in SN_TASTI. «Traduci: Ctrl+Maiusc+Y», «Aiuto: di serie», «tutte di serie».
  const NOMI_AZIONE_FILO = {
    'explain-selection': ['spiega', 'spiegazione', 'spiegare', 'approfondisci', 'approfondimento'],
    'translate-selection': ['traduci', 'traduzione', 'tradurre'],
    'save-for-later': ['salva per dopo', 'salvare per dopo', 'salva'],
    'open-help-sidebar': ['aiuto', 'chiedi a filo', 'assistente laterale', 'barra dell aiuto'],
  };
  const DI_SERIE = /^(?:(?:tutte|tutti|le scorciatoie|scorciatoie)\s+)?(?:di serie|come di serie|predefinit[aeio]|default|originali?|standard|come prima|ripristina(?:te)?|azzera(?:te)?|reset)$/;
  function azioneFiloDetta(testo) {
    const t = pianoChiave(testo).replace(/[«»"']/g, ' ').replace(/\s+/g, ' ').trim();
    const trovate = Object.keys(NOMI_AZIONE_FILO).filter((id) => NOMI_AZIONE_FILO[id].some((n) => (` ${t} `).includes(` ${n} `)));
    return trovate.length === 1 ? trovate[0] : null;
  }
  function tastiDiFilo() {
    if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
    return global.SN_TASTI;
  }
  function tastieraSchermo() {
    if (!global.SN_TASTIERA_SCHERMO && typeof require === 'function') require('./tastieraSchermo.js');
    return global.SN_TASTIERA_SCHERMO;
  }
  function combinazioniDiFilo() {
    tastiDiFilo();
    if (!global.SN_COMBINAZIONI && typeof require === 'function') {
      if (!global.SN_DISPOSIZIONE_ICONE) require('./disposizioneIcone.js');
      require('./combinazioni.js');
    }
    return global.SN_COMBINAZIONI;
  }
  // La combinazione di un'icona del tasto destro (#2556): «Copia: Ctrl+Shift+C», «Condividi: G poi I», «Copia: nessuna».
  function combinazioneDetta(v, attuali) {
    const C = combinazioniDiFilo();
    const testo = String(v == null ? '' : v).trim();
    const sep = testo.search(/[:=→]/);
    if (!C || sep <= 0 || testo.length > 200) return null;
    const id = C.risolvi(testo.slice(0, sep));
    if (!id) {
      return {
        rifiuto: `non trovo «${testo.slice(0, sep).trim().slice(0, 40)}» fra le icone del tasto destro`,
        perModello: `Le azioni sono ${Object.keys(global.SN_DISPOSIZIONE_ICONE.VERBI).map((k) => C.nome(k)).join(', ')}.`,
      };
    }
    const tasti = testo.slice(sep + 1).replace(/^>/, '').trim();
    if (/^(?:nessun[ao]?|niente|vuot[ao]|togli(?:la|erla)?|rimuovi|via|no|off)$/.test(pianoChiave(tasti))) {
      return { partial: { combinazioni: { [id]: '' } }, label: `Combinazione di «${C.nome(id)}» → nessuna` };
    }
    const d = C.daScritta(tasti);
    if (!d) return null;
    const no = d.rifiuto || C.rifiuto(id, d.valore, attuali && attuali.combinazioni);
    if (no) return { rifiuto: C.testoRifiuto(no) };
    return { partial: { combinazioni: { [id]: d.valore } }, label: `Combinazione di «${C.nome(id)}» → ${C.etichetta(d.valore)}` };
  }
  function scorciatoiaFiloDetta(v, attuali) {
    const T = tastiDiFilo();
    const testo = String(v == null ? '' : v).trim();
    if (!T || !testo || testo.length > 200) return null;
    const nomeDi = (id) => T.AZIONI_FILO.find((a) => a.id === id).nome;
    if (DI_SERIE.test(pianoChiave(testo)) || VOCE_AUTOMATICA.test(pianoChiave(testo))) {
      // Quella il cui tasto di serie è ormai di un modulo dell'Editor resta com'è, e si dice perché: anche di quella
      // che resta perché il suo tasto lo tiene la prima.
      const esito = T.applicaScorciatoieFilo(Object.fromEntries(T.AZIONI_FILO.map((a) => [a.id, ''])));
      const no = esito.rifiutate.map(([id, r]) => `«${nomeDi(id)}»: ${T.testoRifiutoFilo(r)}`).join(' ');
      if (!esito.buone.length) return { rifiuto: no };
      return {
        partial: { scorciatoie: esito.valori },
        label: `Scorciatoie di ${esito.buone.map(nomeDi).join(', ').replace(/, ([^,]*)$/, ' e $1')} → di serie${no ? ` (tranne ${no})` : ''}`,
      };
    }
    const sep = testo.search(/[:=→]/);
    if (sep <= 0) return null;
    const id = azioneFiloDetta(testo.slice(0, sep));
    if (!id) {
      // «Scorciatoia di Copia»: la persona non sa che le icone del tasto destro si chiamano combinazioni (#2556).
      if (combinazioniDiFilo().risolvi(testo.slice(0, sep))) return combinazioneDetta(testo, attuali);
      return {
        rifiuto: 'non capisco di quale azione cambiare la scorciatoia',
        perModello: `Le azioni sono ${T.AZIONI_FILO.map((a) => `«${a.nome}»`).join(', ')}: scrivi "<azione>: <combinazione>". Le icone del tasto destro con combinazione_tasto_destro.`,
      };
    }
    const combo = testo.slice(sep + 1).replace(/^>/, '').trim();
    if (DI_SERIE.test(pianoChiave(combo)) || VOCE_AUTOMATICA.test(pianoChiave(combo))) {
      const serie = T.AZIONI_FILO.find((a) => a.id === id).serie;
      const esito = T.applicaScorciatoieFilo({ [id]: '' });
      if (esito.rifiutate.length) return { rifiuto: T.testoRifiutoFilo(esito.rifiutate[0][1]) };
      return { partial: { scorciatoie: esito.valori }, label: `Scorciatoia di «${nomeDi(id)}» → ${T.etichettaFilo(serie)}, quella di serie` };
    }
    const d = T.scorciatoiaDaScritta(combo);
    if (!d) return null;
    if (d.rifiuto) return { rifiuto: T.testoRifiutoFilo(d.rifiuto) };
    const esito = T.applicaScorciatoieFilo({ [id]: d.accel });
    if (esito.rifiutate.length) return { rifiuto: T.testoRifiutoFilo(esito.rifiutate[0][1]) };
    return {
      partial: { scorciatoie: esito.valori },
      label: `Scorciatoia di «${nomeDi(id)}» → ${T.etichettaFilo(d.accel)}`,
    };
  }

  // «predefinito», «di serie», «come prima»: torna al valore dei Modelli predefiniti.
  function predefinito(v) {
    if (v === null) return true;
    const s = String(v == null ? '' : v).trim().toLowerCase();
    return ['predefinito', 'predefiniti', 'di serie', 'default', 'come i predefiniti', 'automatico', 'azzera', 'reset'].includes(s);
  }

  function nidifica(percorso, valore) {
    const seg = String(percorso).split('.');
    const out = {};
    let nodo = out;
    for (let i = 0; i < seg.length - 1; i++) { nodo[seg[i]] = {}; nodo = nodo[seg[i]]; }
    nodo[seg[seg.length - 1]] = valore;
    return out;
  }
  function dentro(o, percorso) {
    return String(percorso).split('.').reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), o);
  }

  // ── Elenchi di siti (#949) ─────────────────────────────────────────────────
  // Il setter dice cosa fare all'elenco («aggiungi x.it», «togli y.com», «solo …», «svuota»); chi
  // conosce l'elenco di adesso (il main) lo applica con applicaElenco. Un dominio non valido è un
  // rifiuto col suo nome, mai una voce scartata in silenzio.
  const OP_ELENCO = [
    ['aggiungi', /^(?:\+|(?:aggiungi|aggiungere|aggiungo|metti|inserisci|includi|blocca)\b)\s*:?\s*/i],
    ['togli', /^(?:-|(?:togli|togliere|tolgo|rimuovi|rimuovere|leva|elimina|cancella|sblocca|escludi)\b)\s*:?\s*/i],
    ['sostituisci', /^(?:=|(?:solo|soltanto|sostituisci(?:\s+con)?|imposta|elenco)\b)\s*:?\s*/i],
  ];
  const SVUOTA = /^(?:svuota(?:\s+l'?elenco)?|nessuno|nessuna|niente|vuoto|vuota|azzera|togli\s+tutt[oi]|rimuovi\s+tutt[oi]|cancella\s+tutt[oi])[.!]?$/i;
  const CONGIUNZIONI = new Set(['e', 'ed', 'and', 'poi', 'anche', 'il', 'lo', 'la', 'sito', 'siti', 'dominio', 'domini']);
  function nomiSito() {
    return global.SN_NOMI_SITO || (typeof require === 'function' ? require('./nomiSito.js') : null);
  }
  function testoCampi() {
    return global.SN_TESTO_CAMPI || (typeof require === 'function' ? require('./testoDeiCampi.js') : null);
  }
  // La riduzione delle pagine (Sicurezza, Altro): «https://www.Sito.it/x» → «sito.it» (#843).
  function dominioDa(raw) {
    const N = nomiSito();
    return N ? N.daScritto(raw) : '';
  }
  function stessoSito() {
    return global.SN_STESSO_SITO || (typeof require === 'function' ? require('./stessoSito.js') : null);
  }
  function dominiGoogle() {
    return global.SN_DOMINI_GOOGLE || (typeof require === 'function' ? require('./dominiGoogle.js') : null);
  }
  function eseguibili() {
    if (!global.SN_ESEGUIBILI && typeof require === 'function') require('./eseguibili.js');
    return global.SN_ESEGUIBILI || null;
  }
  // #876 — i siti fidati si salvano come li usa Filo, uguali alla pagina Sicurezza: mail.google.com vale google.com, e fra
  // i programmi fidati una piattaforma che ospita i siti di chiunque (github.io) non entra, col perché.
  // Come la voce del menu della scheda e del tasto destro: il sito intero dei cookie (services/cookies.js, registrableOf).
  const sitoIntero = (d) => {
    const S = stessoSito();
    return { sito: (S && S.sitoDellaVoce(d)) || d };
  };
  const RIDUZIONI = {
    'security.cookies.bannerSites': sitoIntero,
    'security.adblock.eccezioni': sitoIntero,
    'security.popupConsentiti': sitoIntero,
    'security.cookies.trustedSites': (d) => {
      const S = stessoSito();
      const E = eseguibili();
      const G = dominiGoogle();
      if (S && E && S.piattaforma(d)) return { piattaforma: d, rifiuto: E.testoPiattaforma(d) };
      return { sito: (G && G.sitiDeiFidati([d])[0]) || (S && S.sitoDellaVoce(d)) || d };
    },
    'security.downloads.trustedSites': (d) => {
      const E = eseguibili();
      const v = E ? E.sitoFidabile(d) : null;
      if (v && v.piattaforma) return { piattaforma: v.piattaforma, rifiuto: E.testoPiattaforma(v.piattaforma) };
      return { sito: (v && v.sito) || d };
    },
  };
  // La voce che un elenco salva per `x`: per chi toglie o confronta una voce salvata prima della riduzione.
  function vocePer(percorso, x) {
    const riduci = RIDUZIONI[percorso];
    const d = dominioDa(x);
    if (!riduci || !d) return x;
    const r = riduci(d);
    return (r && r.sito) || d;
  }
  // `voceDi`: come un pezzo scritto diventa la voce dell'elenco ('' se non è un sito).
  function opElenco(v, riduci, voceDi = dominioDa) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return null;
    if (SVUOTA.test(s)) return { op: 'sostituisci', voci: [] };
    let op = 'aggiungi';
    let resto = s;
    for (const [nome, re] of OP_ELENCO) {
      const m = s.match(re);
      if (m) { op = nome; resto = s.slice(m[0].length); break; }
    }
    const N = nomiSito();
    const pezzi = N ? N.pezziDi(resto, CONGIUNZIONI) : [];
    if (!pezzi.length) return null;
    const voci = [];
    const errati = [];
    const rifiuti = [];
    for (const p of pezzi) {
      let d = voceDi(p);
      // Togliere una piattaforma salvata prima che la si rifiutasse deve riuscire: lì resta com'è.
      const r = d && riduci ? riduci(d) : null;
      if (r && r.rifiuto && op !== 'togli') { if (!rifiuti.includes(r.rifiuto)) rifiuti.push(r.rifiuto); continue; }
      if (r && r.sito) d = r.sito;
      if (!d) errati.push(p);
      else if (!voci.includes(d)) voci.push(d);
    }
    if (errati.length) {
      const mostra = (x) => `«${x.length > 60 ? `${x.slice(0, 59)}…` : x}»`;
      return { rifiuto: `${errati.map(mostra).join(', ')} non ${errati.length > 1 ? 'sono domini' : 'è un dominio'}: scrivi il sito con la sua estensione, come facebook.com` };
    }
    if (rifiuti.length) return { rifiuto: rifiuti.join(' ') };
    return { op, voci };
  }
  // `allentaSe` (#530): il verso che abbassa una difesa. 'togli' per un elenco che protegge (un sito tolto
  // torna libero), 'aggiungi' per un elenco di eccezioni; senza l'elenco di adesso «solo …» vale come abbassare.
  function elenco({ keys, percorso, nome, risk, aiuto, allentaSe = null, sotto = '' }) {
    return {
      keys,
      scrive: [percorso],
      aiuto: `"aggiungi <siti>" | "togli <siti>" | "solo <siti>" | "svuota" (${aiuto}; più siti separati da virgole)`,
      costo: 2,
      avviso: (r, at) => (r.elenco && r.elenco.op !== 'togli' && r.elenco.voci.length ? principaleSpento(sotto, at) : ''),
      ...(allentaSe ? {
        allenta: (r, at) => {
          const e = r.elenco;
          if (!e) return false;
          if (e.op !== 'sostituisci') return e.op === allentaSe;
          const prima = at ? dentro(at, percorso) : null;
          if (!Array.isArray(prima)) return true;
          return allentaSe === 'togli' ? prima.some((x) => !e.voci.includes(x)) : e.voci.some((x) => !prima.includes(x));
        },
      } : {}),
      risk,
      build(v) {
        const o = opElenco(v, RIDUZIONI[percorso]);
        if (!o || o.rifiuto) return o;
        const lista = o.voci.map(sitoLeggibile).join(', ');
        const label = o.op === 'aggiungi' ? `${nome} → aggiungi ${lista}`
          : o.op === 'togli' ? `${nome} → togli ${lista}`
            : (o.voci.length ? `${nome} → solo ${lista}` : `${nome} → svuota l'elenco`);
        return { partial: nidifica(percorso, o.voci), label, elenco: { percorso, op: o.op, voci: o.voci, nome } };
      },
    };
  }
  // #576.2 — i riquadri nascosti nascono dal tasto destro (serve l'elemento); dalla chat si tolgono per sito o tutti.
  function riquadriNascostiDallaChat() {
    const percorso = 'security.riquadriNascosti';
    const R = () => global.SN_RIQUADRI_NASCOSTI || (typeof require === 'function' ? require('./riquadriNascosti.js') : null);
    return {
      keys: ['riquadri_nascosti', 'riquadri nascosti', 'nascondi questo riquadro', 'elementi nascosti', 'annunci nascosti',
        'riquadri nascosti sui siti'],
      scrive: [percorso],
      aiuto: '"togli <siti>" | "svuota" (i riquadri nascosti col tasto destro, «Nascondi questo riquadro»; si tolgono per sito)',
      costo: 1,
      risk: 'Cambia i riquadri che hai nascosto sulle pagine: uno tolto ricompare alla prossima apertura del sito.',
      build(v, attuali) {
        if (!attuali || typeof attuali !== 'object') return null;
        const o = opElenco(v, null);
        if (!o || o.rifiuto) return o;
        if (o.op !== 'togli' && o.voci.length) {
          return { rifiuto: 'un riquadro si nasconde dal tasto destro sulla pagina, con «Nascondi questo riquadro»: dalla chat si tolgono (togli <sito>) o si svuotano' };
        }
        const prima = Array.isArray(dentro(attuali, percorso)) ? dentro(attuali, percorso) : [];
        const dopo = o.op === 'togli' ? R().senzaSiti(prima, o.voci) : [];
        const lista = o.voci.map(sitoLeggibile).join(', ');
        if (o.op === 'togli' && dopo.length === prima.length) return { rifiuto: `nessun riquadro nascosto su ${lista}` };
        const label = o.op === 'togli' ? `Riquadri nascosti → togli quelli di ${lista}` : 'Riquadri nascosti → svuota l\'elenco';
        return { partial: nidifica(percorso, dopo), label };
      },
    };
  }

  // #843 — spegnere Filo su un sito si disfa con una parola e non spegne protezioni (lì tacciono menu, correttore e
  // azioni sulla pagina): costo 1 nei due versi. Un sito alla volta: a costo 1 l'elenco intero non si riscrive.
  function sitiFiloSpento() {
    const base = elenco({
      keys: ['siti_filo_spento', 'domini_esclusi', 'siti dove filo è spento', 'spegni filo sul sito', 'riaccendi filo sul sito',
        'filo spento sul sito', 'domini esclusi', 'siti esclusi', 'blocklist', 'siti dove filo non interviene'],
      percorso: 'blocklist',
      nome: 'Siti dove Filo è spento',
      aiuto: 'siti dove Filo non mette il suo menu del tasto destro, il correttore e le sue azioni sulla pagina; «aggiungi» spegne '
        + 'Filo su quel sito e sui suoi sottodomini, «togli» lo riaccende. Per il sito aperto: «questo sito» (la scheda web davanti)',
      risk: 'Cambia i siti dove Filo si spegne: lì il tasto destro apre il menu del sito, e non ci sono il correttore né le '
        + 'azioni di Filo sulla pagina.',
    });
    return {
      ...base,
      aiuto: base.aiuto.replace(' | "solo <siti>" | "svuota"', ''),
      costo: 1,
      build(v) {
        const o = opElenco(v);
        if (!o || o.rifiuto) return o;
        if (o.op === 'sostituisci') {
          return {
            rifiuto: 'l\'elenco dei siti dove Filo è spento si cambia un sito alla volta',
            perModello: 'Usa «aggiungi <sito>» per spegnere Filo su un sito e «togli <sito>» per riaccenderlo (più siti separati da '
              + 'virgole): l\'elenco intero non si riscrive. Per svuotarlo togli i siti che contiene.',
          };
        }
        const lista = o.voci.map(sitoLeggibile).join(', ');
        const label = o.op === 'aggiungi' ? `Filo spento su ${lista}` : `Filo riacceso su ${lista}`;
        return { partial: nidifica('blocklist', o.voci), label, elenco: { percorso: 'blocklist', op: o.op, voci: o.voci, nome: 'Siti dove Filo è spento' } };
      },
    };
  }

  // #967 — i siti di cui l'utente si fida: lì l'avviso «sospetto» non torna. Aggiungerne uno abbassa una difesa (costo 3
  // e la parola «conferma», decisione dell'owner D48); toglierlo la rialza (costo 1). La voce è quella del «Continua»
  // (SN_SAFEBROWSE.voceFidata, nel main): il sito, o la pagina su una piattaforma dove chiunque pubblica.
  function voceFidataDa(p) {
    const SB = global.SN_SAFEBROWSE;
    if (!SB || !SB.voceFidata) return dominioDa(p);
    try { return SB.voceFidata(p) || ''; } catch (_) { return ''; }
  }
  function voceFidataLeggibile(x) {
    const s = String(x || '');
    const i = s.indexOf('/');
    return i < 0 ? sitoLeggibile(s) : sitoLeggibile(s.slice(0, i)) + s.slice(i);
  }
  function sitiFidatiAvviso() {
    const percorso = 'security.safeBrowse.trustedSites';
    const nome = 'Siti di cui ti fidi';
    const base = elenco({
      keys: ['siti_di_cui_ti_fidi', 'siti di cui ti fidi', 'siti di cui mi fido', 'siti fidati per gli avvisi',
        'siti fidati avviso sospetto', 'siti senza avviso sospetto', 'fidati del sito', 'mi fido del sito'],
      percorso,
      allentaSe: 'aggiungi',
      nome,
      aiuto: 'siti dove Filo non mostra più l\'avviso «sospetto» né «Non trovo questo indirizzo»; l\'avviso «pericoloso» resta. '
        + 'Aggiungere chiede all\'utente la parola «conferma», togliere no. Per il sito aperto: «questo sito» (la scheda web davanti)',
      risk: 'Su un sito di cui ti fidi Filo non ti mostra più l\'avviso «sospetto»: un nome che somiglia a un marchio, un dominio '
        + 'nato da poco, una password chiesta senza connessione protetta. Restano l\'avviso «pericoloso» e la lista nera di Google.',
    });
    // Il costo dichiarato è quello dell'annullo, che può rimettere un sito tolto; il cambio costa secondo il verso (freno).
    return {
      ...base,
      costo: 2,
      build(v) {
        const o = opElenco(v, null, voceFidataDa);
        if (!o || o.rifiuto) return o;
        const lista = o.voci.map(voceFidataLeggibile).join(', ');
        const label = o.op === 'aggiungi' ? `${nome} → aggiungi ${lista}`
          : o.op === 'togli' ? `${nome} → togli ${lista}`
            : (o.voci.length ? `${nome} → solo ${lista}` : `${nome} → svuota l'elenco`);
        return { partial: nidifica(percorso, o.voci), label, elenco: { percorso, op: o.op, voci: o.voci, nome } };
      },
    };
  }

  // #984 — le categorie di siti bloccate a parole. Aggiungerne o riaccenderne una alza una difesa (costo 1); toglierla o
  // spegnerla la abbassa (costo 4, la parola «conferma»): decisione dell'owner D48. Le forme: src/shared/categorieSiti.js.
  const VERSI_CATEGORIE = Object.freeze({
    aggiungi: 'aggiungi', blocca: 'aggiungi', togli: 'togli', rimuovi: 'togli', sblocca: 'togli',
    spegni: 'spegni', disattiva: 'spegni', accendi: 'accendi', riaccendi: 'accendi', attiva: 'accendi',
  });
  function categorieBloccate() {
    const P = 'security.siteBlock.categorie';
    const S = 'security.siteBlock.categorieSpente';
    const nome = 'Categorie di siti bloccate';
    const CS = () => {
      if (!global.SN_CATEGORIE_SITI && typeof require === 'function') require('./categorieSiti.js');
      return global.SN_CATEGORIE_SITI;
    };
    return {
      keys: ['categorie_bloccate', 'categorie bloccate', 'categorie di siti bloccate', 'categorie di siti', 'blocca categorie',
        'blocco per categorie', 'siti per categoria', 'categorie di siti da bloccare'],
      scrive: [P, S],
      aiuto: '"aggiungi <categorie>" | "togli <categorie>" | "spegni <categorie>" | "accendi <categorie>" (categorie di siti che '
        + 'Filo non apre, scritte a parole come «scommesse» o «siti porno»; più categorie separate da virgole)',
      costo: 2,
      allenta: (r) => !!r.categorie && (r.categorie.op === 'togli' || r.categorie.op === 'spegni'),
      // Una categoria che le parole non riconoscono si dice subito: l'elenco lo cerca un modello, e forse non c'è.
      // Senza il riconoscimento delle pagine una categoria senza elenco non ferma niente: si dice, col modo di accenderlo.
      avviso: (r, attuali) => {
        const ignote = r.categorie && r.categorie.op === 'aggiungi' ? r.categorie.voci.filter((x) => !CS().riconosci(x)) : [];
        const pagine = dentro(attuali, 'security.siteBlock.categoriePagine') !== false;
        const senzaElenco = pagine
          ? 'se non c\'è la riconosce pagina per pagina'
          : 'se non c\'è oggi non la sa riconoscere, perché «Riconosci anche i siti che nessun elenco conosce» è spento';
        return ignote.length
          ? `${ignote.map((x) => `«${x}»`).join(', ')}: Filo non la riconosce dalle parole; cerca con un modello un elenco di siti che le corrisponde, e ${senzaElenco} (lo dice la pagina Sicurezza sotto la categoria)`
          : '';
      },
      risk: 'Cambia le categorie di siti che Filo non apre. Una categoria tolta o spenta fa riaprire i suoi siti da ogni '
        + 'strada; una aggiunta li ferma finché non scegli «Apri comunque».',
      build(v, attuali) {
        const m = String(v == null ? '' : v).trim().match(/^(\S+)\s+([\s\S]+)$/);
        const op = m && VERSI_CATEGORIE[m[1].toLowerCase()];
        if (!op) return null;
        const voci = CS().normalizza(m[2].split(/[,;\n]/));
        if (!voci.length) return { rifiuto: 'Scrivi la categoria di siti, per esempio «scommesse».' };
        const label = `${nome} → ${op} ${voci.join(', ')}`;
        // Le categorie le scrive il modello: stanno nel riquadro del valore, mai fra le parole di Filo (#592.21).
        const scritto = { categorie: { op, voci }, campo: `${nome} (${op})`, valore: voci.join(', ') };
        // Senza le impostazioni di adesso (il controllo prima dell'OK) il verso basta: il cambio si calcola eseguendo.
        if (!attuali) return { partial: {}, label, ...scritto };
        let cat = CS().normalizza(dentro(attuali, P));
        let off = CS().normalizza(dentro(attuali, S));
        const k = CS().chiave;
        const ha = (l, x) => l.some((y) => k(y) === k(x));
        const senza = (l, x) => l.filter((y) => k(y) !== k(x));
        const ora = () => (cat.length ? `adesso sono: ${cat.join(', ')}` : 'adesso non ce n\'è nessuna');
        const prima = JSON.stringify([cat, off]);
        for (const x of voci) {
          if (op === 'aggiungi') {
            if (ha(cat, x)) { off = senza(off, x); continue; }
            const n = CS().nuova(x, cat);
            if (n.rifiuto) return { rifiuto: n.rifiuto };
            cat = cat.concat(n.testo);
          } else {
            if (!ha(cat, x)) return { rifiuto: `«${x}» non è fra le categorie bloccate (${ora()})` };
            if (op === 'togli') { cat = senza(cat, x); off = senza(off, x); } else if (op === 'spegni') { if (!ha(off, x)) off = off.concat(cat.find((y) => k(y) === k(x))); } else off = senza(off, x);
          }
        }
        if (JSON.stringify([cat, off]) === prima) {
          const gia = { aggiungi: 'già fra le categorie bloccate e accese', spegni: 'già spente', accendi: 'già accese' }[op] || 'invariate';
          return { rifiuto: `${voci.map((x) => `«${x}»`).join(', ')}: ${gia} (${ora()})` };
        }
        return { partial: nidifica('security.siteBlock', { categorie: cat, categorieSpente: off }), label, ...scritto };
      },
    };
  }

  // Si salva la forma «xn--» con cui il sito si confronta; a una persona si mostra münchen.de, come fa la pagina.
  function sitoLeggibile(x) {
    const N = nomiSito();
    return N && N.leggibile ? N.leggibile(x) : x;
  }
  const sitoLeggibileDi = sitoLeggibile;
  // In Automatico un sito dove Filo ti ha visto entrare è «connesso» come un fidato: «non restare connesso su X»
  // in chat lo toglie da tutti e due gli elenchi, come la voce del menu della scheda (#759).
  const TOGLIE_ANCHE = {
    'security.cookies.trustedSites': (correnti) => {
      const m = dentro(correnti, 'security.cookies.mode');
      return m === 'privacy' || m === 'manual' ? null : 'security.cookies.loggedSites';
    },
  };
  // L'elenco nuovo a partire da quello di adesso: { partial } da salvare, o { invariato } col perché.
  function applicaElenco(e, correnti) {
    const sitoLeggibile = e.percorso === 'documenti.cartelle' ? nomeCartella : sitoLeggibileDi;
    const attuale = (Array.isArray(dentro(correnti, e.percorso)) ? dentro(correnti, e.percorso) : [])
      .filter((x) => typeof x === 'string' && x.trim());
    // Una voce salvata prima della riduzione (mail.google.com) è la stessa di quella ridotta (google.com).
    const presente = (voci, x) => voci.includes(x) || voci.includes(vocePer(e.percorso, x));
    let nuovo;
    if (e.op === 'aggiungi') nuovo = attuale.concat(e.voci.filter((x) => !attuale.some((a) => a === x || vocePer(e.percorso, a) === x)));
    else if (e.op === 'togli') nuovo = attuale.filter((x) => !presente(e.voci, x));
    else nuovo = e.voci.slice();
    const abbinato = e.op === 'togli' && TOGLIE_ANCHE[e.percorso] ? TOGLIE_ANCHE[e.percorso](correnti) : null;
    const primaAbbinato = abbinato && Array.isArray(dentro(correnti, abbinato)) ? dentro(correnti, abbinato) : [];
    const dopoAbbinato = primaAbbinato.filter((x) => !presente(e.voci, x));
    if (abbinato && dopoAbbinato.length !== primaAbbinato.length) {
      const partial = nidifica(e.percorso, nuovo);
      const seg = abbinato.split('.');
      const padre = seg.slice(0, -1).reduce((o, k) => { o[k] = o[k] || {}; return o[k]; }, partial);
      padre[seg[seg.length - 1]] = dopoAbbinato;
      return { partial, lista: nuovo };
    }
    if (nuovo.length === attuale.length && nuovo.every((x, i) => x === attuale[i])) {
      const ha = attuale.length ? `adesso contiene: ${attuale.map(sitoLeggibile).join(', ')}` : 'adesso è vuoto';
      const voci = e.voci.map(sitoLeggibile).join(', ');
      const perche = e.op === 'aggiungi' ? `${voci} ${e.voci.length > 1 ? 'ci sono' : 'c\'è'} già`
        : e.op === 'togli' ? `${voci} non ${e.voci.length > 1 ? 'ci sono' : 'c\'è'}` : 'è già così';
      return { invariato: `nell'elenco «${e.nome}» ${perche} (${ha})` };
    }
    return { partial: nidifica(e.percorso, nuovo), lista: nuovo };
  }

  // La riflessione e le parole imparate (#3450): le voci stanno in un file loro.
  function riflessione() {
    if (!global.SN_PREFERENZE_RIFLESSIONE && typeof require === 'function') { try { require('./preferenzeRiflessione.js'); } catch (_) {} }
    const P = global.SN_PREFERENZE_RIFLESSIONE;
    return P ? P.setters({ parsePrefBool, durataDetta, parseItalianNumber, conVirgola }) : [];
  }

  // Ogni voce: sinonimi di chiave + build(valore) → { partial, label }; `partial` si fonde nelle impostazioni.
  // `costo` (0-3) è il costo di sbagliare quando la cambia FILO dalla chat. Una voce con `allenta(r, attuali)` è un
  // freno (regola del freno, #1312): toglierlo è costo 4, stringerlo costo 1; il suo `costo` resta quello del cambio
  // per il registro dei cambi; `stringe(r)` dà costo 1 al verso che toglie portata a Filo in una voce che non è un freno.
  // `risk` è obbligatorio dal costo 2 o con `allenta`: è il rischio che il popup mostra.
  // L'ordine dei gruppi conta: una chiave vaga resta della prima voce che la prende, e il modello legge le voci così.
  const PREF_SETTERS = [
    ...global.SN_PREFERENZE_ASPETTO.VOCI,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_ARCHIVIO,
    ...global.SN_PREFERENZE_BORDI.VOCI,
    ...global.SN_PREFERENZE_CHAT.VOCI_OSSERVA,
    ...global.SN_PREFERENZE_TASTI.VOCI_DOPPIE,
    ...global.SN_PREFERENZE_CHAT.VOCI_RICERCA,
    ...riflessione(),
    ...global.SN_PREFERENZE_COMPUTER.VOCI,
    ...global.SN_PREFERENZE_CAMPI.VOCI_EMAIL,
    ...global.SN_PREFERENZE_AUTONOMIA.VOCI_CONSIGLIO,
    ...global.SN_PREFERENZE_CAMPI.VOCI,
    ...global.SN_PREFERENZE_COMPUTER.VOCI_SHELL,
    ...global.SN_PREFERENZE_VOCE.VOCI_LETTURA,
    ...global.SN_PREFERENZE_CORRETTORE.VOCI,
    ...global.SN_PREFERENZE_PAGINE.VOCI_AIUTO,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_INATTIVO,
    ...global.SN_PREFERENZE_SICUREZZA.VOCI,
    ...global.SN_PREFERENZE_MODELLI.VOCI_SCELTA,
    ...global.SN_PREFERENZE_TASTI.VOCI_SCORCIATOIE,
    ...global.SN_PREFERENZE_MODELLI.VOCI_FORNITORI,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_COLORE,
    ...global.SN_PREFERENZE_SUONI.VOCI,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_ANTEPRIMA,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_PARAMETRI_COLORE,
    ...global.SN_PREFERENZE_SITI.VOCI_BLOCCHI,
    ...global.SN_PREFERENZE_CATEGORIE.VOCI,
    ...global.SN_PREFERENZE_SITI.VOCI_FIDATI,
    ...global.SN_PREFERENZE_CARTELLE.VOCI,
    ...global.SN_PREFERENZE_SITI.VOCI_FILO,
    ...global.SN_PREFERENZE_BLUETOOTH.VOCI_PREFERITI,
    ...global.SN_PREFERENZE_VOCE.VOCI_MICROFONO,
    ...global.SN_PREFERENZE_CHAT.VOCI_CONTESTO,
    ...global.SN_PREFERENZE_PAGINE.VOCI_LETTURA,
    ...global.SN_PREFERENZE_BLUETOOTH.VOCI_VICINI,
    ...global.SN_PREFERENZE_PAGINE.VOCI_COPIE,
    ...global.SN_PREFERENZE_PRIVACY.VOCI,
    ...global.SN_PREFERENZE_AUTONOMIA.VOCI,
  ];

  // Una voce con `nascosta()` vera non può ancora funzionare: la chat non la vede e non la risolve.
  const offerti = () => PREF_SETTERS.filter((s) => !(typeof s.nascosta === 'function' && s.nascosta()));

  // Il nome con cui la pagina mostra la voce di un setter: è quello che legge l'utente, la chiave è per il modello.
  function nomeVoce(setter) {
    const K = global.SN_CAMBI;
    const v = K && K.voce && Array.isArray(setter.scrive) ? K.voce(setter.scrive[0]) : null;
    return v && v.nome ? v.nome : setter.keys[0].replace(/_/g, ' ');
  }
  const PAROLE_VUOTE = new Set(['per', 'dei', 'del', 'della', 'delle', 'degli', 'gli', 'con', 'nei', 'nel', 'nella', 'sui', 'sul', 'che', 'una', 'uno']);
  // Quante delle parole dette oltre la chiave che ha vinto («download» in «siti fidati per i download») toccano
  // questa voce, fra le sue chiavi e il nome con cui la pagina la mostra.
  function quanteNeTocca(setter, parole, tolta) {
    const testi = setter.keys.map(pianoChiave).filter((pk) => pk !== tolta).concat(pianoChiave(nomeVoce(setter)));
    return parole.filter((w) => {
      const r = w.length > 5 ? w.slice(0, w.length - 2) : w;
      return testi.some((t) => t.includes(r));
    }).length;
  }
  // Le voci che le parole toccano di più: una sola, o le pari merito.
  function piuToccate(setters, parole, tolta) {
    let punti = 0;
    let scelte = [];
    for (const s of setters) {
      const n = quanteNeTocca(s, parole, tolta);
      if (n > punti) { punti = n; scelte = [s]; } else if (n === punti && n) scelte.push(s);
    }
    return { punti, scelte };
  }

  // La voce indicata da una chiave: { setter }, { ambigui: [setter…] } se ne indica più d'una, o null.
  // Esatta prima; detta a metà vale solo se indica una voce sola: «pubblicità» è sia il blocco sia il salto dei
  // video. Vince la chiave più lunga contenuta in quella detta («adblocker» → adblock), ma se è il nome comune di
  // più voci («siti fidati»: programmi e cookie) decidono le altre parole dette; se non bastano, è ambigua.
  function risolviChiave(rawKey) {
    const key = String(rawKey == null ? '' : rawKey).trim().toLowerCase();
    if (!key) return null;
    const SETTERS = offerti();
    const diretto = SETTERS.find((s) => s.keys.includes(key));
    if (diretto) return { setter: diretto };
    const nk = pianoChiave(key);
    const esatto = SETTERS.find((s) => s.keys.some((k) => pianoChiave(k) === nk));
    if (esatto) return { setter: esatto };
    // Il nome che la lettura delle impostazioni mostra («blocco di pubblicità e tracker») vale come la chiave.
    const perNome = SETTERS.filter((s) => pianoChiave(nomeVoce(s)) === nk);
    if (perNome.length === 1) return { setter: perNome[0] };
    let migliore = null;
    let vinta = '';
    let pari = false;
    for (const setter of SETTERS) {
      for (const k of setter.keys) {
        const pk = pianoChiave(k);
        if (!pk || !nk.includes(pk)) continue;
        if (pk.length > vinta.length) { migliore = setter; vinta = pk; pari = false; } else if (pk.length === vinta.length && setter !== migliore) pari = true;
      }
    }
    if (migliore && !pari) {
      const fratelli = SETTERS.filter((s) => s !== migliore && s.keys.some((k) => { const pk = pianoChiave(k); return pk !== vinta && pk.includes(vinta); }));
      if (!fratelli.length) return { setter: migliore };
      const resto = nk.replace(vinta, ' ').split(' ').filter((w) => w.length >= 3 && !PAROLE_VUOTE.has(w));
      const tutti = [migliore, ...fratelli];
      const { scelte } = piuToccate(tutti, resto, vinta);
      return scelte.length === 1 ? { setter: scelte[0] } : { ambigui: scelte.length ? scelte : tutti };
    }
    const candidati = migliore
      ? SETTERS.filter((s) => s.keys.some((k) => pianoChiave(k).length === vinta.length && nk.includes(pianoChiave(k))))
      : SETTERS.filter((s) => s.keys.some((k) => pianoChiave(k).includes(nk)));
    if (candidati.length === 1) return { setter: candidati[0] };
    if (candidati.length) return { ambigui: candidati };
    // Nessuna chiave combacia per intero: decidono le parole («siti fidati dei programmi»), almeno due, e una voce sola.
    const parole = nk.split(' ').filter((w) => w.length >= 3 && !PAROLE_VUOTE.has(w));
    const { punti, scelte } = piuToccate(SETTERS, parole, '');
    if (punti < 2) return null;
    return scelte.length === 1 ? { setter: scelte[0] } : { ambigui: scelte };
  }

  // «Torna alla partenza» chiesto a parole (#3072), come nel tasto destro: le stesse parole per ogni voce aperta. Senza
  // l'elenco delle impostazioni (alcune pagine) decide il setter.
  const PAROLE_PARTENZA = /^(?:(?:torna|riporta|rimetti|metti|segui|ripristina)(?:l[aoie])? )?(?:(?:a|al|alla|ai|alle|il|lo|la|i|le|come|di|quell[oaie]) )*(?:valor[ei] )?(?:di )?(?:partenza|predefinit[oaie]|serie|default|original[ei]|inizial[ei]|azzera|reset|ripristina(?:l[aoie])?)$/;
  // Queste per qualche voce sono un valore suo (il testo «normale», il suono «standard»): vince il valore.
  const PAROLE_AMBIGUE = /^(?:(?:torna|riporta|rimetti|metti)(?:l[aoie])? )?(?:(?:a|al|alla|il|la|come|quell[oa]) )*(?:normal[ei]|standard)$/;
  const chiedeLaPartenza = (v) => PAROLE_PARTENZA.test(pianoChiave(v));
  function applicaSetter(setter, rawVal, attuali) {
    const E = global.SN_ELENCO_IMPOSTAZIONI;
    const percorsi = Array.isArray(setter.scrive) ? setter.scrive : [];
    const segue = !!E && percorsi.length > 0 && percorsi.every((p) => E.aperta(p));
    if (segue && chiedeLaPartenza(rawVal)) return ritorno(percorsi, setter.tornaDetto);
    return setter.build(rawVal, attuali) || (segue && PAROLE_AMBIGUE.test(pianoChiave(rawVal)) ? ritorno(percorsi, setter.tornaDetto) : null);
  }

  // Trova il setter giusto per una chiave e costruisce il partial. Ritorna { partial, label, costo, allenta, dove,
  // risk, testo?, avviso?, avvisoUtente?, partenza? }; `attuali` = le impostazioni correnti, se note: senza, un cambio di rigore vale come abbassare.
  // Oppure { rifiuto, perModello? } se va rifiutato spiegando perché (`rifiuto` lo legge l'utente, `perModello` dice al
  // modello come rimediare), o null se chiave/valore non validi (il perché lo dà spiegaNonValida).
  function buildPreferencePartial(rawKey, rawVal, { attuali = null } = {}) {
    const r = risolviChiave(rawKey);
    if (!r) return null;
    if (r.ambigui) {
      return {
        rifiuto: `«${String(rawKey).trim().slice(0, 60)}» può voler dire più impostazioni: ${[...new Set(r.ambigui.map(nomeVoce))].map((n) => `«${n}»`).join(', ')}`,
        perModello: `Le chiavi sono ${r.ambigui.map((s) => s.keys[0]).join(', ')}: usa quella che l'utente ha chiesto, o chiedigli quale.`,
      };
    }
    const setter = r.setter;
    const b = applicaSetter(setter, rawVal, attuali);
    if (b && b.rifiuto) return b.perModello ? { rifiuto: b.rifiuto, perModello: b.perModello } : { rifiuto: b.rifiuto };
    if (!b) return null;
    let allenta = false;
    try { allenta = typeof setter.allenta === 'function' ? !!setter.allenta(b, attuali) : false; } catch (_) { allenta = true; }
    let chiede = false;
    try { chiede = typeof setter.chiede === 'function' ? !!setter.chiede(b, attuali) : false; } catch (_) { chiede = true; }
    let avvisi = [];
    try { avvisi = attuali && typeof setter.avviso === 'function' ? [].concat(setter.avviso(b, attuali)).filter(Boolean) : []; } catch (_) { avvisi = []; }
    // Al modello con la chiave per rimediare; all'utente (il riquadro prima dell'OK) solo le frasi scritte per intero da Filo.
    const avviso = avvisi.map((x) => (typeof x === 'string' ? x : `${x.frase} (chiave ${x.chiave})`)).join('. ');
    const avvisoUtente = avvisi.filter((x) => typeof x !== 'string').map((x) => `${x.frase[0].toUpperCase()}${x.frase.slice(1)}.`).join(' ');
    // Un freno costa 4 tolto e 1 stretto, nei due versi di un elenco come di un interruttore (#1312, #967).
    const freno = typeof setter.allenta === 'function';
    let stringe = false;
    try { stringe = !freno && typeof setter.stringe === 'function' && !!setter.stringe(b, attuali); } catch (_) { stringe = false; }
    let finale = freno ? (allenta ? 4 : 1) : (stringe ? 1 : setter.costo);
    // `costoDi(r, attuali)`: una voce con più di due versi (#1007) dà il costo da sé; il 4 è un freno tolto.
    if (typeof setter.costoDi === 'function') {
      try { finale = setter.costoDi(b, attuali); } catch (_) { finale = 4; }
      if (![1, 2, 3, 4].includes(finale)) finale = 4;
      allenta = finale === 4;
    }
    return {
      ...b,
      costo: finale,
      allenta,
      ...(chiede ? { chiede: true } : {}),
      ...(avviso ? { avviso } : {}),
      ...(avvisoUtente ? { avvisoUtente } : {}),
      dove: setter.dove || (finale === 4 ? doveAMano(setter) : ''),
      risk: setter.risk || '',
    };
  }
  // La strada a mano che il «no» del costo 4 dice dopo una lettura (#1312, #835.1): la pagina dove sta la voce.
  // La pagina la sa il catalogo delle voci (src/shared/vociImpostazioni.js), una fonte sola.
  const INDIRIZZO_PAGINA = Object.freeze({
    preferences: 'filo://preferences/preferences.html', security: 'filo://security/security.html',
    options: 'filo://options/options.html', altro: 'filo://options/altro.html',
  });
  function doveAMano(setter) {
    const scrive = new Set(Array.isArray(setter && setter.scrive) ? setter.scrive.map(String) : []);
    const voce = (global.SN_VOCI_IMPOSTAZIONI && global.SN_VOCI_IMPOSTAZIONI.voci ? global.SN_VOCI_IMPOSTAZIONI.voci() : [])
      .find((v) => v.pagina && scrive.has(v.percorso));
    return voce && INDIRIZZO_PAGINA[voce.pagina]
      ? `Si cambia a mano nella pagina ${voce.titolo} (${INDIRIZZO_PAGINA[voce.pagina]}).`
      : 'Si cambia a mano nelle impostazioni di Filo, dove sta la voce.';
  }

  // Perché una chiave o un valore non si applicano (buildPreferencePartial ha reso null): { rifiuto, perModello }.
  function spiegaNonValida(rawKey, rawVal) {
    const r = risolviChiave(rawKey);
    const detta = String(rawKey == null ? '' : rawKey).trim().slice(0, 60);
    if (!r || !r.setter) {
      return {
        rifiuto: `«${detta}» non è un'impostazione che Filo conosce`,
        perModello: 'Cerca la chiave giusta con impostazioni(leggi): ogni voce porta la sua chiave e i valori ammessi.',
      };
    }
    const aiuto = typeof r.setter.aiuto === 'function' ? r.setter.aiuto({}) : r.setter.aiuto;
    const valore = typeof rawVal === 'string' ? rawVal.trim().slice(0, 60) : String(rawVal);
    return {
      rifiuto: `«${valore}» non è un valore che «${nomeVoce(r.setter)}» accetta`,
      perModello: `Valori ammessi per ${r.setter.keys[0]}: ${aiuto || 'li dice impostazioni(leggi) con la chiave'}. Riprova con uno di questi se è chiaro quale vuole l'utente, altrimenti chiediglielo.`,
    };
  }

  // Una lezione è la sorella dello stile (#592): il popup mostra il testo che si
  // salva, e oltre il tetto torna un rifiuto col perché, mai un taglio.
  // `cosa`: come il rifiuto chiama il testo, perché una correzione di una riga del profilo non è una lezione.
  // `max`: una riga del diario può essere più lunga di una lezione.
  function lezioneDaAzione(a, { cosa = 'la lezione', max = global.SN_CONST.LESSON_MAX } = {}) {
    const testo = testoVisibile(a && (a.testo ?? a.text ?? a.lezione));
    if (!testo) return { testo: '' };
    const n = global.SN_CONST.agentStyleLength(testo);
    if (n > max) return { testo, rifiuto: `${cosa} è lunga ${cifre(n)} caratteri e il massimo è ${cifre(max)}` };
    return { testo };
  }

  // Il setter di un'impostazione, dal percorso che scrive: è la chiave con cui la chat la cambia.
  // Anche una voce di un percorso jolly: «models.filo_chat» la scrive chi scrive «models.*».
  function setterDi(percorso) {
    const p = String(percorso || '');
    const sotto = (x) => x.endsWith('.*') && p.length > x.length - 1 && p.startsWith(x.slice(0, -1));
    // Chi scrive ogni voce di una mappa (`x.*`) è anche il setter della mappa intera, che una pagina mostra come elenco.
    const buoni = PREF_SETTERS.filter((s) => Array.isArray(s.scrive) && (s.scrive.includes(p) || s.scrive.includes(`${p}.*`) || s.scrive.some(sotto)));
    // Chi scrive un gruppo intero (il colore delle tab) cede a chi scrive quella voce sola.
    return buoni.find((s) => !s.tornaDetto) || buoni[0] || null;
  }

  // Il setter che una chiave detta in chat sceglie, o null (anche quando è ambigua).
  function setterDellaChiave(rawKey) {
    const r = risolviChiave(rawKey);
    return (r && r.setter) || null;
  }

  // Un pezzo di impostazioni scritto per intero, come l'annullo di un cambio (#1840): abbassa una difesa se uno dei freni
  // che tocca, giudicato dal suo setter come una richiesta in chat, la allenta. Un freno che non si sa giudicare la abbassa.
  // La prima voce che `partial` allenterebbe: { setter }, { setter: null } se non si sa giudicare (vale allentata), o null.
  function freniAllentati(partial, attuali) {
    for (const s of PREF_SETTERS) {
      if (typeof s.allenta !== 'function' || !Array.isArray(s.scrive)) continue;
      for (const p of s.scrive) {
        const percorso = String(p).replace(/\.\*$/, '');
        const v = dentro(partial, percorso);
        if (v === undefined) continue;
        const r = Array.isArray(v) ? { partial, elenco: { percorso, op: 'sostituisci', voci: v } } : { partial };
        try { if (s.allenta(r, attuali)) return { setter: s }; } catch (_) { return { setter: null }; }
      }
    }
    return null;
  }
  function allentaParziale(partial, attuali) { return !!freniAllentati(partial, attuali); }
  // La strada a mano per un cambio di più voci che toglie un freno («rimetti com'era», il ripristino di serie): '' se non ne toglie.
  function doveSeAllenta(partial, attuali) {
    const f = freniAllentati(partial, attuali);
    if (!f) return '';
    return (f.setter && f.setter.dove) || doveAMano(f.setter);
  }

  global.SN_PREF = {
    buildPreferencePartial, allentaParziale, doveSeAllenta, parsePrefBool, parseItalianNumber, PREF_SETTERS, lezioneDaAzione,
    applicaElenco, setterDi, setterDellaChiave, spiegaNonValida, chiedeLaPartenza, PARAMETRI_COLORE_TAB,
    SENZA_CHIAVE_PROPRIA, tonoDa, TONI_ETICHETTE, funzioneDetta, nomiDetti, doveModelloScelto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
