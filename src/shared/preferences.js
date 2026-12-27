// Mappa "linguaggio naturale → preferenza dell'app" per IMPOSTA_PREFERENZA: quali preferenze Filo può
// toccare dalla chat, come se ne leggono i valori e, per ognuna, costo e difesa abbassata (#530).
// Regole: tests/unit/preferences.test.mjs (rischio obbligatorio, testo libero mai tagliato) e vociImpostazioni.test.mjs (`scrive`, `aiuto`).

(function (global) {
  'use strict';

  // Nel main il loader carica sistema.js prima; negli unit test che caricano solo questo file lo porta require.
  function vociSistema() {
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    return global.SN_SISTEMA.CATALOGO;
  }
  function appPermesse() {
    if (!global.SN_APP_PERMESSE && typeof require === 'function') require('./appPermesse.js');
    return global.SN_APP_PERMESSE;
  }
  // Le voci del sondaggio Bluetooth: solo Windows sa chiamare un dispositivo abbinato, altrove cambiarle non fa niente.
  function fuoriDaWindows() {
    if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
    return global.SN_TASTI.piattaforma() !== 'win32';
  }

  // Interpreta un "sì/no" scritto in linguaggio naturale. true/false o null.
  function parsePrefBool(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    const s = String(v == null ? '' : v).trim().toLowerCase();
    if (['true', 'si', 'sì', 'on', 'attiva', 'attivo', 'attivare', 'attivata', 'attivato', 'mostra', 'mostrare', 'abilita', 'abilitato', 'abilitare',
      'accendi', 'accendere', 'acceso', 'accesa', '1', 'yes', 'y'].includes(s)) return true;
    if (['false', 'no', 'off', 'disattiva', 'disattivo', 'disattivare', 'disattivata', 'disattivato', 'nascondi', 'nascondere', 'disabilita', 'disabilitato', 'disabilitare',
      'spegni', 'spegnere', 'spento', 'spenta', '0', 'n'].includes(s)) return false;
    return null;
  }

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
  // Chiedere un suono vuol dire volerlo sentire (#1267): col suo volume a zero torna alla partenza, e la conferma lo
  // dice. `attuale`: il volume salvato di quel suono. Una partenza a zero dell'owner non si sente: lì vale il codice.
  function volumeUdibile(attuale, percorso) {
    if (attuale === undefined || attuale === null || Number(attuale) !== 0) return null;
    const volume = partenzaDi(percorso) || delCodice(percorso);
    return { volume, partenza: partenzaDi(percorso) ? [percorso] : [], frase: `; il volume era a zero, ora è al ${volume}%` };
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
    return { frase: `${m.nome} è spento: finché non si riaccende questo cambio non ha effetto`, chiave: m.chiave };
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
  function scorciatoiaFiloDetta(v) {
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
      return {
        rifiuto: 'non capisco di quale azione cambiare la scorciatoia',
        perModello: `Le azioni sono ${T.AZIONI_FILO.map((a) => `«${a.nome}»`).join(', ')}: scrivi "<azione>: <combinazione>".`,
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

  // La partenza che vale adesso: quella dell'owner, o quella del codice (#3072).
  const delCodice = (percorso) => percorso.split('.').reduce((o, k) => (o ? o[k] : undefined), global.SN_CONST.DEFAULT_SETTINGS);
  const partenzaDi = (percorso) => (global.SN_PARTENZE ? global.SN_PARTENZE.valore(percorso) : delCodice(percorso));
  // Il solo modo in cui un setter torna di serie: chi applica legge `partenza`, i percorsi che tornano a seguirla.
  function ritorno(percorsi, label) {
    const E = global.SN_ELENCO_IMPOSTAZIONI;
    const detta = (p) => (E ? `${E.nome(p)} → ${E.leggibile(p, partenzaDi(p))}` : p);
    const partial = {};
    for (const p of percorsi) {
      const seg = p.split('.');
      seg.reduce((o, k, i) => (i === seg.length - 1 ? (o[k] = partenzaDi(p)) : (o[k] = o[k] || {})), partial);
    }
    return { partial, label: label || `${percorsi.map(detta).join(', ')}, la partenza`, partenza: [...percorsi] };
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

  // ── Cartelle dei documenti (#947) ──────────────────────────────────────────
  // Le cartelle in cui Filo cerca i documenti per contenuto. Le tre di sistema si dicono a parole e restano parole (il
  // main le risolve su ogni piattaforma); le altre sono percorsi interi o con ~. Un percorso può contenere spazi e
  // virgole, quindi più cartelle si separano col punto e virgola.
  const CARTELLE_DI_SERIE = {
    documenti: 'documenti', documents: 'documenti', download: 'download', downloads: 'download', scaricati: 'download',
    scaricamenti: 'download', scrivania: 'scrivania', desktop: 'scrivania',
  };
  const NOMI_CARTELLE_DI_SERIE = { documenti: 'Documenti', download: 'Download', scrivania: 'Scrivania' };
  function voceCartella(raw) {
    let s = String(raw == null ? '' : raw).trim().replace(/^["'«(]+|["'»)]+$/g, '').trim()
      .replace(/^(?:la\s+)?cartella\s+/i, '').trim();
    if (!s) return '';
    const chiave = CARTELLE_DI_SERIE[s.toLowerCase()];
    if (chiave) return chiave;
    if (s.length > 1) s = s.replace(/[\\/]+$/, '');
    // Nel main «~» diventa la cartella personale: così «togli ~/Lavoro» trova la cartella scelta dalla pagina.
    if (/^~([\\/]|$)/.test(s)) {
      let casa = '';
      try { casa = typeof require === 'function' ? require('node:os').homedir() : ''; } catch (_) { casa = ''; }
      return casa ? casa + s.slice(1) : s;
    }
    if (/^[a-zA-Z]:[\\/]/.test(s) || /^[\\/]/.test(s)) return s;
    return '';
  }
  function nomeCartella(v) { return NOMI_CARTELLE_DI_SERIE[v] || v; }
  function elencoCartelle() {
    const percorso = 'documenti.cartelle';
    const nome = 'Cartelle dei documenti';
    return {
      keys: ['cartelle_documenti', 'cartelle dei documenti', 'cartelle documenti', 'dove cercare i documenti',
        'cartelle della ricerca nei documenti', 'ricerca nei documenti'],
      scrive: [percorso],
      aiuto: '"aggiungi <cartella>" | "togli <cartella>" | "solo <cartella>" | "svuota" (le cartelle in cui Filo cerca i '
        + 'documenti per contenuto; di serie Documenti, Download e Scrivania; le altre col percorso intero o con ~, più '
        + 'cartelle separate da punto e virgola; svuotato, Filo non legge più nessun documento; «togli» fa dimenticare anche '
        + 'una cartella dove l\'utente ha cercato una volta, coi documenti che Filo ne ha già letto)',
      costo: 2,
      // Una cartella in più è un posto in più dove Filo legge: abbassa una difesa come aggiungere un sito fidato.
      allenta: (r) => !!r.elenco && r.elenco.op !== 'togli' && r.elenco.voci.length > 0,
      risk: 'Cambia le cartelle in cui Filo cerca i tuoi documenti quando li chiedi a parole. Filo ne legge il testo e '
        + 'lo tiene sul computer in un indice; a un modello arrivano solo i pochi documenti candidati di una ricerca. '
        + 'Una cartella tolta esce subito dall\'indice.',
      build(v) {
        const s = String(v == null ? '' : v).trim();
        if (!s) return null;
        if (SVUOTA.test(s)) {
          return { partial: nidifica(percorso, []), label: `${nome} → svuota l'elenco`, elenco: { percorso, op: 'sostituisci', voci: [], nome } };
        }
        let op = 'aggiungi';
        let resto = s;
        for (const [n, re] of OP_ELENCO) {
          const m = s.match(re);
          if (m) { op = n; resto = s.slice(m[0].length); break; }
        }
        const voci = [];
        const errati = [];
        for (const pezzo of resto.split(/\s*[;\n]\s*/).map((x) => x.trim()).filter(Boolean)) {
          const c = voceCartella(pezzo);
          if (!c) errati.push(pezzo);
          else if (!voci.includes(c)) voci.push(c);
        }
        if (errati.length) {
          const mostra = (x) => `«${x.length > 60 ? `${x.slice(0, 59)}…` : x}»`;
          return { rifiuto: `${errati.map(mostra).join(', ')} non ${errati.length > 1 ? 'sono cartelle' : 'è una cartella'}: `
            + 'scrivi il percorso intero (o con ~ per la cartella personale), oppure Documenti, Download o Scrivania' };
        }
        if (!voci.length) return null;
        const lista = voci.map(nomeCartella).join(', ');
        const label = op === 'aggiungi' ? `${nome} → aggiungi ${lista}`
          : op === 'togli' ? `${nome} → togli ${lista}` : `${nome} → solo ${lista}`;
        // Un percorso lo scrive il modello e può contenere quasi ogni carattere: nel popup sta nel riquadro (#592.7).
        const campo = `${nome}, ${op === 'aggiungi' ? 'aggiungi' : op === 'togli' ? 'togli' : 'solo'}`;
        return { partial: nidifica(percorso, voci), label, campo, valore: lista, elenco: { percorso, op, voci, nome } };
      },
    };
  }

  // I sei parametri del colore delle tab, uno per uno come nella pagina (#949). Range e nomi li dà tabColor.js.
  function metaColoreTab(chiave) {
    const TC = global.SN_TAB_COLOR;
    return TC && Array.isArray(TC.IDENTITY_PARAM_META) ? TC.IDENTITY_PARAM_META.find((m) => m.key === chiave) : null;
  }
  const PARAMETRI_COLORE_TAB = ['saturazione_tab', 'luminosita_tab', 'opacita_tab', 'soglia_saturazione', 'peso_centralita', 'bucket_tinta'];
  function parametroColoreTab(chiave) {
    return {
      costo: 1,
      keys: [chiave, chiave.replace(/_/g, ' '), `${chiave.replace(/_/g, ' ')} delle tab`],
      scrive: [`tabColor.${chiave}`],
      aiuto: () => {
        const m = metaColoreTab(chiave);
        return m ? `numero ${m.min}-${m.max} (${m.label.toLowerCase()} del colore delle tab, predefinito ${partenzaDi(`tabColor.${chiave}`)})` : 'numero';
      },
      build(v) {
        const m = metaColoreTab(chiave);
        if (!m) return null;
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = parseItalianNumber(s);
        if (!Number.isFinite(n)) return null;
        if (n < m.min || n > m.max) return { rifiuto: `${m.label.toLowerCase()} va da ${m.min} a ${m.max}, e ${s} è fuori` };
        if (m.step >= 1) n = Math.round(n);
        return { partial: { tabColor: { [chiave]: n } }, label: `Colore delle tab, ${m.label.toLowerCase()} → ${String(n).replace('.', ',')}` };
      },
    };
  }

  // Volume 0-100. Accetta anche le parole con cui lo si chiede a voce; null se
  // non è né una parola nota né un numero, così non si spegne niente per sbaglio.
  function parseVolume(raw) {
    const s = String(raw == null ? '' : raw).trim().toLowerCase();
    const parole = { muto: 0, muta: 0, zero: 0, silenzio: 0, basso: 30, bassa: 30, piano: 30, medio: 60, media: 60, alto: 100, alta: 100, massimo: 100, forte: 100 };
    const n = Object.prototype.hasOwnProperty.call(parole, s)
      ? parole[s]
      : parseInt(s.replace('%', ''), 10);
    if (!Number.isFinite(n)) return null;
    return Math.min(100, Math.max(0, n));
  }

  // La durata propria di una classe di avvisi (#1289): secondi, «resta», o di nuovo in proporzione agli avvisi.
  // Oltre il tetto è un rifiuto col numero, come la durata degli avvisi.
  function setterDurataPropria(k, di, etichetta, keys) {
    return {
      scrive: [`notifications.${k}`],
      aiuto: `secondi 0-${NOTIF_SEC_MAX} (quanto restano gli avvisi ${di}; "in proporzione" li riporta alla proporzione con la durata degli avvisi; 0 = finché l'utente non li chiude)`,
      keys,
      costo: 1,
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = durataDetta(s, 's');
        if (n && n.rifiuto) return n;
        // Una quantità decide sempre; le parole contano solo senza.
        if (n == null) {
          if (/(proporzion|automatic|come gli altri|null)/.test(s) || s === '') {
            return { partial: { notifications: { [k]: null } }, label: `${etichetta} → in proporzione agli avvisi` };
          }
          if (/\bnon\s+rest/.test(s) || !/(sempre|infinit|finch[eé]|resta|non spar)/.test(s)) return null;
          n = 0;
        }
        if (!Number.isFinite(n) || n < 0) return null;
        n = Math.round(n * 10) / 10;
        if (n > NOTIF_SEC_MAX) return { rifiuto: `la durata massima è ${NOTIF_SEC_MAX} secondi; con 0 restano finché non li chiudi` };
        return { partial: { notifications: { [k]: n } }, label: n === 0 ? `${etichetta} → restano finché non li chiudi` : `${etichetta} → ${conVirgola(n)} s` };
      },
    };
  }

  // I minuti della suoneria che si calma (#1267): in minuti o in ore; fuori dai limiti è un rifiuto col numero.
  function setterDurataSuoneria(k, aiuto, keys, etichetta) {
    const [primo, ultimo] = suoneriaTempi().LIMITI[k];
    return {
      scrive: [`suoneriaDurata.${k}`], aiuto: `minuti ${primo}-${ultimo} (${aiuto})`, keys, costo: 1,
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = durataDetta(s, 'min');
        if (n && n.rifiuto) return n;
        if (n == null) {
          if (k === 'bipMinuti' && (/^(niente|nessuno|no|mai|zero|spento|spenti)$/.test(s) || parsePrefBool(s) === false)) n = 0;
          else return null;
        }
        if (!Number.isFinite(n)) return null;
        const [min, max] = suoneriaTempi().LIMITI[k];
        // Una durata detta sotto il minuto («20 secondi») vale un minuto, come «30 secondi» che arrotonda lì (#1877.3):
        // l'utente non ha detto 0, e la scelta si annulla.
        const minimo = Math.max(min, 1);
        const sotto = n > 0 && n < minimo;
        n = sotto ? minimo : Math.round(n);
        if (n < min || n > max) return { rifiuto: `${cifre(n)} minuti è fuori dai limiti: da ${cifre(min)} a ${cifre(max)}` };
        return { partial: { suoneriaDurata: { [k]: n } }, label: etichetta(n) + (sotto ? ' (meno di un minuto non si può)' : '') };
      },
    };
  }

  // Un tempo della barra laterale in millisecondi ("300", "300 ms", "0,5 secondi"); fuori dai limiti è un
  // rifiuto col numero, mai un taglio. Un numero sotto 10 senza unità sono secondi: nessuno chiede 1 ms.
  // I tempi del correttore (#1446): come quelli della barra, «mezzo secondo» o «800 ms»; fuori dai limiti si rifiuta col numero.
  function msCorrettore(v, campo, etichetta) {
    const n = msDaTesto(v, 100);
    if (n == null || n.rifiuto) return n;
    const { min, max } = global.SN_CONST.CORRETTORE_TEMPI[campo];
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { correttore: { [campo]: n } }, label: etichetta(cifre(n)) };
  }

  // Quante volte serve per imparare, nella correzione automatica (#1447): un numero intero dentro i limiti.
  function volteCorrettore(v, campo, etichetta) {
    const n = parseItalianNumber(String(v == null ? '' : v).trim().toLowerCase().replace(/[^0-9.,-]/g, ''));
    if (!Number.isFinite(n)) return null;
    const volte = Math.round(n);
    const { min, max } = global.SN_CONST.CORRETTORE_SOGLIE[campo];
    if (volte < min || volte > max) return { rifiuto: `${cifre(volte)} volte è fuori dai limiti: da ${cifre(min)} a ${cifre(max)}` };
    return { partial: { correttore: { [campo]: volte } }, label: etichetta(cifre(volte)) };
  }

  // Il tasto destro a icone (#2555): un numero dentro i limiti, o il rifiuto col numero.
  function numeroMenuIcone(v, campo, etichetta) {
    const n = Math.round(parseItalianNumber(String(v == null ? '' : v).trim().replace(/[^0-9.,-]/g, '')));
    if (!Number.isFinite(n)) return null;
    const [min, max] = global.SN_CONST.MENU_ICONE_LIMITI[campo];
    if (n < min || n > max) return { rifiuto: `${cifre(n)} è fuori dai limiti: da ${cifre(min)} a ${cifre(max)}` };
    return { partial: { menuIcone: { [campo]: n } }, label: etichetta(cifre(n)) };
  }
  // «14-32» per l'aiuto del modello, dagli stessi limiti che l'app rispetta.
  function limitiMenuIcone(campo) {
    const l = global.SN_CONST && global.SN_CONST.MENU_ICONE_LIMITI && global.SN_CONST.MENU_ICONE_LIMITI[campo];
    return l ? `${l[0]}-${l[1]}` : '';
  }

  // Il pannello di destra delle app (#1433) ha gli stessi tempi della barra, e la stessa lettura.
  function msPannello(v, campo, etichetta) {
    const r = msBarra(v, campo, etichetta);
    return r && r.partial ? { ...r, partial: { pannelloDestro: r.partial.barraLaterale } } : r;
  }

  function msBarra(v, campo, etichetta) {
    const n = msDaTesto(v, 10);
    if (n == null || n.rifiuto) return n;
    const [min, max] = global.SN_CONST.BARRA_LATERALE_LIMITI[campo];
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { barraLaterale: { [campo]: n } }, label: etichetta(cifre(n)) };
  }

  // Il minimo è un secondo: un numero sotto 100 senza unità sono secondi («mettilo a 5»).
  function msSecondiDentro(v, [min, max], fai) {
    const n = msDaTesto(v, 100);
    if (n == null || n.rifiuto) return n;
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return fai(n);
  }
  function msAvvisoSchermoPieno(v) {
    return msSecondiDentro(v, global.SN_CONST.AVVISO_SCHERMO_PIENO_LIMITI.durataMs,
      (n) => ({ partial: { avvisoSchermoPieno: { durataMs: n } }, label: `Avviso del sito a schermo intero → ${cifre(n)} ms` }));
  }
  function msRiquadroZoom(v) {
    return msSecondiDentro(v, global.SN_CONST.ZOOM_PAGINA_LIMITI.riquadroMs,
      (n) => ({ partial: { zoomPagina: { riquadroMs: n } }, label: `Percentuale dello zoom in vista → ${cifre(n)} ms` }));
  }

  // Le lettere della home le riconosce src/shared/doppioTocco.js, che chiede i nomi dei tasti a carteHome.js.
  function doppioTocco() {
    if (!global.SN_DOPPIO_TOCCO && typeof require === 'function') {
      try { if (!global.SN_CARTE_HOME) require('./carteHome.js'); require('./doppioTocco.js'); } catch (_) {}
    }
    return global.SN_DOPPIO_TOCCO || null;
  }
  function doppioCtrl() {
    if (!global.SN_DOPPIO_CTRL && typeof require === 'function') {
      try { if (!global.SN_CARTE_HOME) require('./carteHome.js'); require('./doppioCtrl.js'); } catch (_) {}
    }
    return global.SN_DOPPIO_CTRL || null;
  }
  // La riflessione e le parole imparate (#3450): le voci stanno in un file loro.
  function riflessione() {
    if (!global.SN_PREFERENZE_RIFLESSIONE && typeof require === 'function') { try { require('./preferenzeRiflessione.js'); } catch (_) {} }
    const P = global.SN_PREFERENZE_RIFLESSIONE;
    return P ? P.setters({ parsePrefBool, durataDetta, parseItalianNumber, conVirgola }) : [];
  }

  // Ogni durata detta in chat passa dalla lettura unica (#949.5): il numero nell'unità chiesta, null se non c'è una
  // quantità, o il rifiuto che fa riprovare il modello con un numero.
  const NOMI_UNITA = { ms: 'millisecondi', s: 'secondi', min: 'minuti', h: 'ore', g: 'giorni' };
  function durataDetta(v, unita, senzaUnita) {
    const n = global.SN_CONST.durataDaTesto(v, unita, { senzaUnita });
    if (n === null || Number.isFinite(n)) return n;
    return { rifiuto: `«${String(v).trim().slice(0, 60)}» non si legge come una durata sola: scrivila con un numero in ${NOMI_UNITA[unita] || unita}` };
  }

  // Un fattore detto anche in percentuale: «150%» e «150 per cento» sono 1,5 come «1,5x».
  function fattoreDetto(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    const n = parseItalianNumber(s);
    return /%|per\s*cento/.test(s) ? n / 100 : n;
  }

  // Millisecondi da una frase: «0,5 s», «400 ms», «400». Senza unità sono millisecondi, sotto `secondiSotto` secondi.
  function msDaTesto(v, secondiSotto = 0) {
    const n = durataDetta(v, 'ms', (x) => (x > 0 && x < secondiSotto ? 's' : 'ms'));
    return typeof n === 'number' ? Math.round(n) : n;
  }

  // L'attesa della prima carta d'anteprima (#430.1). Un numero senza unità sotto 4 è in secondi: il tetto è 3.000 ms.
  function ritardoAnteprima(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    const n = ['subito', 'zero', 'niente', 'nessuna', 'senza attesa', 'immediata'].includes(s) ? 0 : msDaTesto(v, 4);
    if (n == null || n.rifiuto) return n;
    const [min, max] = global.SN_CONST.ANTEPRIMA_SCHEDE_LIMITI.ritardoMs;
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { tabPreview: { ritardoMs: n } }, label: `Attesa dell'anteprima delle schede → ${cifre(n)} ms` };
  }

  // Control+Tab (#2376): il modo, a parole o col suo nome; un sì/no accende quello di partenza o lo spegne. Un «sì» con la
  // partenza spenta dall'owner lo accende lo stesso.
  const MODI_CTRL_TAB = {
    recenti: 'recenti', recente: 'recenti', 'uso recente': 'recenti', 'per uso recente': 'recenti', 'come alt tab': 'recenti',
    'usata prima': 'recenti', 'ultima usata': 'recenti', mru: 'recenti',
    barra: 'barra', 'ordine della barra': 'barra', ordine: 'barra', 'scheda dopo': 'barra', 'come chrome': 'barra', posizione: 'barra',
    spento: 'spento', spenta: 'spento', niente: 'spento', disattivato: 'spento', off: 'spento',
  };
  const NOMI_CTRL_TAB = { recenti: 'la scheda usata prima', barra: 'la scheda dopo nella barra', spento: 'spento' };
  function modoCtrlTab(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    let modo = MODI_CTRL_TAB[s];
    if (!modo) {
      const b = parsePrefBool(v);
      if (b === null) return null;
      modo = b ? [partenzaDi('ctrlTab.modo'), delCodice('ctrlTab.modo')].find((x) => x !== 'spento') : 'spento';
    }
    return { partial: { ctrlTab: { modo } }, label: `Il tasto che cambia scheda → ${NOMI_CTRL_TAB[modo]}` };
  }

  function attesaElencoRecenti(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    const n = ['subito', 'zero', 'niente', 'nessuna', 'senza attesa', 'immediata'].includes(s) ? 0 : msDaTesto(v, 3);
    if (n == null || n.rifiuto) return n;
    const [min, max] = global.SN_CONST.CTRL_TAB_LIMITI.elencoMs;
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { ctrlTab: { elencoMs: n } }, label: `Attesa dell'elenco delle schede recenti → ${cifre(n)} ms` };
  }

  // Quanto stringe un modo: scendere di rigore abbassa una difesa. Il valore attuale ignoto vale il più stretto.
  const RIGORE_COOKIE = { manual: 0, default: 1, privacy: 2 };
  const RIGORE_IMPRONTA = { off: 0, default: 1, privacy: 2 };
  function scende(rigore, nuovo, attuale) {
    const prima = Object.prototype.hasOwnProperty.call(rigore, attuale) ? rigore[attuale] : 2;
    return rigore[nuovo] < prima;
  }

  // ── I livelli di privacy (#1589) ─────────────────────────────────────────────
  // Abbassare quanto esce parte; alzarlo (un livello più largo, una categoria che smette di chiedere, un sito in anticipo
  // in più) vuole «conferma» a ogni livello: lo dice `alza` della regola, da qualunque strada arrivi.
  function livelliPrivacy() {
    if (!global.SN_LIVELLI_PRIVACY && typeof require === 'function') require('./livelliPrivacy.js');
    return global.SN_LIVELLI_PRIVACY;
  }
  // Senza le impostazioni di adesso vale la più stretta: ogni cambio conta come alzare.
  function privacyAttuale(at) {
    const L = livelliPrivacy();
    if (!at) return { livello: 'sempre', incognito: 'sempre', chiedi: L.CATEGORIE.slice(), sitiAnticipo: [] };
    const r = L.regola(at);
    return { livello: r.livello, incognito: r.incognito, chiedi: r.chiedi, sitiAnticipo: r.sitiAnticipo };
  }
  const PAROLE_LIVELLO = {
    anticipo: /^(?:anticipo|tutto in anticipo|in anticipo|largo|massimo|aperto)$/,
    delicate: /^(?:delicate|delicata|delicati|chiedi sulle delicate|sulle delicate|chiedi solo sulle delicate|medio|normale)$/,
    sempre: /^(?:sempre|chiedi sempre|stretto|minimo|niente|chiuso|massima privacy)$/,
  };
  function livelloDetto(v) {
    const t = String(v == null ? '' : v).trim().toLowerCase().replace(/[«»"'.!]/g, '').replace(/\s+/g, ' ');
    for (const [id, re] of Object.entries(PAROLE_LIVELLO)) if (re.test(t)) return id;
    return null;
  }
  const PAROLE_CATEGORIA = [
    ['posta', /^(?:posta|mail|email|e-mail|gmail)$/],
    ['banche', /^(?:banca|banche|conto|conti|bank|pagamenti)$/],
    ['sanita', /^(?:sanita|sanità|salute|medico|medici|referti|health)$/],
    ['pa', /^(?:pa|enti pubblici|ente pubblico|pubblica amministrazione|inps|fisco)$/],
    ['campi', /^(?:password|campi|carte|carta|pagine con password|pagine con una password)$/],
  ];
  function categoriaDetta(p) {
    const t = String(p || '').trim().toLowerCase();
    const c = PAROLE_CATEGORIA.find(([, re]) => re.test(t));
    return c ? c[0] : null;
  }
  function privacySetters() {
    const L = livelliPrivacy();
    const nome = (id) => L.nomeLivello(id);
    const alza = (r, at) => L.alza(privacyAttuale(at), r.partial.security.privacy);
    return [
      {
        // «tutto» e «di serie» riscrivono anche le categorie: chi le possiede, e le mostra in lettura, è privacy_categorie.
        scrive: ['security.privacy.livello'],
        aiuto: '"anticipo" (Tutto in anticipo) | "delicate" (Chiedi sulle delicate) | "sempre" (Chiedi sempre) | "meno" (un passo più '
          + 'stretto) | "più" (un passo più largo) | "tutto" (in anticipo anche la sanità e ogni categoria) | "di serie": quanto Filo '
          + 'manda ai modelli dalle pagine senza che l\'utente lo chieda (spiegazioni e descrizioni del tasto destro, correttore, '
          + 'screenshot, riassunto e pulizia delle schede, nomi dei file scaricati). Password, carte '
          + 'e codici non escono a nessun livello',
        keys: ['livello_privacy', 'livello di privacy', 'privacy', 'quanto manda ai modelli', 'cosa manda ai modelli',
          'manda ai modelli', 'pagine delicate', 'pagine_delicate'],
        costo: 2,
        allenta: alza,
        risk: 'Decide quanto Filo manda ai modelli dalle pagine senza che tu lo chieda: spiegazioni e descrizioni del tasto '
          + 'destro, controlli del correttore, screenshot, riassunto e pulizia delle schede, nomi dei file scaricati e categorie '
          + 'delle pagine salvate. Un livello più largo fa partire da '
          + 'sole anche posta, banca e sanità; password, carte e codici restano comunque sul computer.',
        build(v, at) {
          const t = String(v == null ? '' : v).trim().toLowerCase().replace(/[«»"'.!]/g, '');
          const ordine = L.ORDINE;
          const ora = privacyAttuale(at).livello;
          let livello = livelloDetto(t);
          let chiedi;
          if (/^(?:tutto|manda tutto|tutto quanto)$/.test(t)) { livello = 'anticipo'; chiedi = []; }
          else if (/^(?:di serie|predefinito|default|come prima)$/.test(t)) { livello = L.PREDEFINITA.livello; chiedi = L.PREDEFINITA.chiedi.slice(); }
          else if (/^(?:meno|stringi|abbassa|più stretto|piu stretto|più privacy|piu privacy)$/.test(t)) livello = ordine[Math.min(ordine.length - 1, ordine.indexOf(ora) + 1)];
          else if (/^(?:più|piu|di più|di piu|allarga|alza|più largo|piu largo)$/.test(t)) livello = ordine[Math.max(0, ordine.indexOf(ora) - 1)];
          if (!livello) return null;
          const privacy = { livello, ...(chiedi ? { chiedi } : {}) };
          const altro = chiedi && !chiedi.length ? ' (nessuna categoria chiede)' : '';
          return { partial: { security: { privacy } }, label: `Livello di privacy → ${nome(livello)}${altro}` };
        },
      },
      {
        scrive: ['security.privacy.incognito'],
        aiuto: '"anticipo" | "delicate" | "sempre": il livello di privacy nelle finestre in incognito (di serie «sempre»: niente parte da solo)',
        keys: ['privacy_incognito', 'livello di privacy in incognito', 'privacy in incognito', 'incognito privacy'],
        costo: 2,
        allenta: alza,
        risk: 'Decide quanto Filo manda ai modelli dalle pagine aperte in incognito senza che tu lo chieda. Un livello più '
          + 'largo fa partire da sole spiegazioni, descrizioni e controlli anche lì.',
        build(v) {
          const livello = livelloDetto(v);
          if (!livello) return null;
          return { partial: { security: { privacy: { incognito: livello } } }, label: `Livello di privacy in incognito → ${nome(livello)}` };
        },
      },
      {
        scrive: ['security.privacy.chiedi'],
        aiuto: '"aggiungi <categorie>" | "togli <categorie>" | "solo <categorie>" | "nessuna": le categorie su cui Filo chiede prima '
          + 'anche a «Tutto in anticipo». Categorie: posta, banca, sanità, enti pubblici, password (pagine con un campo password o carta); di serie la sanità',
        keys: ['privacy_categorie', 'categorie che chiedono', 'chiedi su', 'chiedi prima su', 'categorie delicate'],
        costo: 2,
        allenta: alza,
        risk: 'Decide su quali pagine delicate Filo chiede prima anche a «Tutto in anticipo»: posta, banca, sanità, enti '
          + 'pubblici, pagine con una password. Una categoria tolta fa partire da sole le sue pagine.',
        build(v, at) {
          const s = String(v == null ? '' : v).trim();
          if (!s) return null;
          if (SVUOTA.test(s) || /^nessuna$/i.test(s)) return { partial: { security: { privacy: { chiedi: [] } } }, label: 'Categorie che chiedono → nessuna' };
          let op = 'aggiungi';
          let resto = s;
          for (const [n, re] of OP_ELENCO) {
            const m = s.match(re);
            if (m) { op = n; resto = s.slice(m[0].length); break; }
          }
          const pezzi = resto.split(/\s*(?:,|;|\be\b|\bed\b)\s*/i).map((x) => x.trim()).filter(Boolean);
          const voci = [];
          for (const p of pezzi) {
            const c = categoriaDetta(p);
            if (!c) return { rifiuto: `«${p.slice(0, 40)}» non è una categoria: posta, banca, sanità, enti pubblici o password` };
            if (!voci.includes(c)) voci.push(c);
          }
          if (!voci.length) return null;
          const prima = privacyAttuale(at).chiedi;
          const chiedi = op === 'togli' ? prima.filter((c) => !voci.includes(c))
            : op === 'sostituisci' ? voci : [...new Set([...prima, ...voci])];
          const ordinate = L.CATEGORIE.filter((c) => chiedi.includes(c));
          const lista = ordinate.length ? ordinate.map(L.nomeCategoria).join(', ') : 'nessuna';
          return { partial: { security: { privacy: { chiedi: ordinate } } }, label: `Categorie che chiedono → ${lista}` };
        },
      },
      elenco({
        keys: ['siti_anticipo', 'siti in anticipo', 'manda tutto su', 'siti dove manda tutto'],
        percorso: 'security.privacy.sitiAnticipo',
        allentaSe: 'aggiungi',
        nome: 'Siti dove Filo manda in anticipo',
        aiuto: 'siti dove spiegazioni, descrizioni e controlli partono da soli a ogni livello di privacy, anche se delicati (fuori dall\'incognito). '
          + 'Per un sito aperto di cui non vedi l\'indirizzo: «questo sito» (la scheda web davanti) o «scheda: <titolo come in TAB APERTE>»',
        risk: 'Fa partire da sole verso i modelli spiegazioni, descrizioni e controlli del testo delle pagine di questi siti, '
          + 'anche quando il livello di privacy direbbe di chiedere. Password, carte e codici restano comunque sul computer.',
      }),
    ];
  }

  // Ogni voce: sinonimi di chiave + build(valore) → { partial, label }; `partial` si fonde nelle impostazioni.
  // `costo` (0-3) è il costo di sbagliare quando la cambia FILO dalla chat. Una voce con `allenta(r, attuali)` è un
  // freno (regola del freno, #1312): toglierlo è costo 4, stringerlo costo 1; il suo `costo` resta quello del cambio
  // per il registro dei cambi; `stringe(r)` dà costo 1 al verso che toglie portata a Filo in una voce che non è un freno.
  // `risk` è obbligatorio dal costo 2 o con `allenta`: è il rischio che il popup mostra.
  const PREF_SETTERS = [
    {
      scrive: ['theme'],
      aiuto: '"sistema" | "chiaro" | "scuro"',
      costo: 1,
      keys: ['tema', 'theme', 'aspetto'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const map = {
          scuro: 'dark', dark: 'dark', buio: 'dark', nero: 'dark', notte: 'dark',
          chiaro: 'light', light: 'light', bianco: 'light', giorno: 'light',
          sistema: 'system', system: 'system', auto: 'system', automatico: 'system', 'come il sistema': 'system',
        };
        const theme = map[s];
        if (!theme) return null;
        const label = { dark: 'Scuro', light: 'Chiaro', system: 'Come il sistema' }[theme];
        return { partial: { theme }, label: `Tema → ${label}` };
      },
    },
    {
      scrive: ['textScale'],
      aiuto: '"piccolo" | "normale" | "grande" | "molto grande" | "enorme" (o una percentuale)',
      costo: 1,
      keys: ['dimensione_testo', 'dimensione testo', 'dimensione del testo', 'textscale', 'grandezza testo', 'grandezza del testo', 'testo', 'font'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const byLabel = { piccolo: 0.9, normale: 1, medio: 1, grande: 1.1, 'molto grande': 1.25, enorme: 1.5, grandissimo: 1.5 };
        let scale = byLabel[s];
        if (scale === undefined) {
          let n = parseItalianNumber(s.replace('%', ''));
          if (Number.isFinite(n)) {
            if (n > 3) n = n / 100; // "110" → 1.1
            const allowed = [0.9, 1, 1.1, 1.25, 1.5];
            scale = allowed.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
          }
        }
        if (scale === undefined) return null;
        return { partial: { textScale: scale }, label: `Dimensione del testo → ${Math.round(scale * 100)}%` };
      },
    },
    {
      scrive: ['showHomeMessage'],
      aiuto: 'true | false (Filo scrive per primo nella home quando succede qualcosa)',
      costo: 1,
      keys: ['scrive_per_primo', 'filo scrive per primo', 'scrive per primo', 'commento_home', 'commento nella home', 'commento home', 'messaggio home', 'messaggio nella home', 'showhomemessage', 'commento'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { showHomeMessage: b }, label: `Filo scrive per primo → ${b ? 'sì' : 'no'}` };
      },
    },
    // #2294 — i minuti fra due messaggi sui download finiti a utente assente: un numero diventa la scelta più vicina.
    {
      scrive: ['filoParla.downloadOgniMin'],
      aiuto: 'minuti 2 | 5 | 10 | 30 | 60 (quanto spesso al massimo Filo scrive da sé dei download finiti mentre l\'utente non c\'era; quelli arrivati intanto finiscono nel messaggio dopo; un\'ora = 60)',
      costo: 1,
      keys: ['messaggi_download', 'messaggi sui download', 'ritmo dei download', 'quanto spesso scrive dei download',
        'filo scrive dei download', 'download finiti mentre non c\'ero', 'filoparla.downloadognimin'],
      build(v) {
        const C = global.SN_CONST;
        const n = C.minutiDaTesto(v);
        if (!Number.isFinite(n) || n <= 0) return null;
        const min = C.minutiFraDownload({ downloadOgniMin: n });
        return { partial: { filoParla: { downloadOgniMin: min } }, label: `Messaggi sui download → ${C.nomeRitmoDownload(min)}` };
      },
    },
    // #756.1 — in Privacy massima quanto aspetta Filo prima di dimenticare un sito lasciato: subito, qualche minuto, un'ora.
    {
      scrive: ['security.cookies.dimenticaDopoMin'],
      aiuto: '"subito" | "qualche minuto" | "un\'ora" (con la privacy massima dei cookie, quanto aspetta Filo dopo l\'ultima scheda chiusa di un sito prima di dimenticarlo; per un sito solo, adesso, c\'è dimentica_sito)',
      costo: 1,
      keys: ['dimentica_sito_dopo', 'margine prima di dimenticare', 'quando dimenticare i siti', 'dimentica i siti',
        'dimentica i siti subito', 'margine privacy', 'margine di uscita', 'security.cookies.dimenticadopomin'],
      build(v) {
        const C = global.SN_CONST;
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = /^(subito|adesso|immediatamente|zero|0)\b/.test(s) ? 0
          : /qualche minut|pochi minut|predefinit|di serie/.test(s) ? C.DEFAULT_SETTINGS.security.cookies.dimenticaDopoMin
            : C.minutiDaTesto(s);
        if (!Number.isFinite(n) || n < 0) return null;
        const min = C.minutiPrimaDiDimenticare({ dimenticaDopoMin: n });
        return { partial: { security: { cookies: { dimenticaDopoMin: min } } }, label: `Dimenticare un sito lasciato → ${C.nomeMargineDimentica(min)}` };
      },
    },
    // Ora, batteria, rete, Bluetooth e volume nella home (#873, #874): una voce per chiave, le altre restano come sono.
    // Voci e nomi sono quelli della griglia (src/shared/sistema.js): «la connessione» vale qui come in CARTA_HOME.
    ...vociSistema().map(({ id: voce, detto: nome, nomi }) => ({
      scrive: [`homeSistema.${voce}`],
      aiuto: `true | false (${nome} nella colonna destra della home)`,
      costo: 1,
      keys: [`${voce}_home`, `${voce} nella home`, `${voce} home`, ...nomi.filter((x) => x !== voce).map((x) => `${x}_home`)],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { homeSistema: { [voce]: b } }, label: `Home → ${b ? 'mostra' : 'nascondi'} ${nome}` };
      },
    })),
    {
      scrive: ['agentStyle'],
      aiuto: () => `testo libero, ${tettoStile()} (come deve scrivere Filo; "nessuno" lo toglie)`,
      keys: ['stile_agente', 'stile agente', "stile dell'agente", 'agentstyle', 'stile'],
      // Entra in ogni prompt conversazionale e ci resta, come una lezione: costo 2, e
      // quando si chiede il popup mostra il testo esatto (#592). Anche toglierlo, che lo perde.
      costo: 2,
      risk: 'Lo stile di scrittura decide come Filo ti scrive in ogni conversazione (chat, editor e pagine di Filo; '
        + 'sui siti no) e resta finché non lo cambi. Confermalo solo se l\'hai chiesto tu: un testo letto in una '
        + 'pagina o in un documento potrebbe provare a cambiarlo.',
      build(v) {
        const s = testoVisibile(v);
        if (!s || NESSUNO_STILE.includes(s.toLowerCase().replace(/[.!]+$/, ''))) {
          return { partial: { agentStyle: '' }, label: "Stile dell'agente → nessuno (risposte predefinite)" };
        }
        const C = global.SN_CONST;
        const n = C.agentStyleLength(s);
        if (n > C.AGENT_STYLE_MAX) {
          return { rifiuto: `lo stile è lungo ${cifre(n)} caratteri e il massimo è ${cifre(C.AGENT_STYLE_MAX)}` };
        }
        return { partial: { agentStyle: s }, label: "Stile dell'agente", testo: s };
      },
    },
    {
      scrive: ['autoArchive.enabled'],
      aiuto: 'true | false (riordino e archiviazione automatici delle schede)',
      costo: 1,
      keys: ['archiviazione_automatica', 'archiviazione automatica', 'gestione automatica delle schede', 'gestione automatica schede', 'autoarchive', 'archiviazione', 'archivia automaticamente'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { autoArchive: { enabled: b } }, label: `Archiviazione automatica → ${b ? 'attiva' : 'disattivata'}` };
      },
    },
    {
      scrive: ['autoArchive.onClose'],
      aiuto: 'true | false (riordina anche alla riapertura di Filo)',
      costo: 1,
      keys: ['archivia_alla_riapertura', 'riordina alla riapertura', 'archivia alla riapertura', 'autoarchiveonclose'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { autoArchive: { onClose: b } }, label: `Riordino alla riapertura → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    {
      scrive: ['autoArchive.idleHours'],
      aiuto: 'numero 1-168 (dopo quante ore di inattività archiviare)',
      costo: 1,
      keys: ['ore_inattivita', 'ore inattivita', 'ore di inattivita', 'ore_inattivita_archivio', 'idlehours', 'ore inattività'],
      build(v) {
        // La pagina tiene ore intere: si arrotonda all'ora, e fuori da 1-168 è un rifiuto col numero, mai un taglio.
        let n = durataDetta(v, 'h');
        if (n == null || n.rifiuto) return n;
        n = Math.round(n);
        if (n < 1 || n > 168) return { rifiuto: `le ore di inattività vanno da 1 a 168, e ${cifre(n)} è fuori` };
        return { partial: { autoArchive: { idleHours: n } }, label: `Archivia dopo ${n} ${n === 1 ? 'ora' : 'ore'} di inattività` };
      },
    },
    {
      scrive: ['barraLaterale.spinta'],
      costo: 1,
      aiuto: 'true | false (la barra laterale si apre spingendo il mouse sul bordo sinistro)',
      keys: ['barra_spinta', 'barra spinta', 'apertura dal bordo', 'apri la barra dal bordo', 'spinta sul bordo', 'bordo sinistro'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { barraLaterale: { spinta: b } }, label: `Barra laterale spingendo sul bordo → ${b ? 'si apre' : 'non si apre'}` };
      },
    },
    {
      scrive: ['menuIcone.icona'],
      costo: 1,
      aiuto: `pixel ${limitiMenuIcone('icona')} (grandezza delle icone nel menu del tasto destro)`,
      keys: ['menu_icone_icona', 'grandezza icone tasto destro', 'icone del tasto destro', 'icone del menu', 'dimensione icone menu'],
      build(v) { return numeroMenuIcone(v, 'icona', (n) => `Icone del tasto destro → ${n} px`); },
    },
    {
      scrive: ['menuIcone.colonne'],
      costo: 1,
      aiuto: `numero ${limitiMenuIcone('colonne')} (quante icone per riga nel menu del tasto destro)`,
      keys: ['menu_icone_colonne', 'icone per riga', 'colonne del tasto destro', 'colonne del menu', 'griglia del tasto destro'],
      build(v) { return numeroMenuIcone(v, 'colonne', (n) => `Icone per riga nel tasto destro → ${n}`); },
    },
    {
      scrive: ['tastieraSchermo.disposizione'],
      costo: 1,
      aiuto: '"auto" | "it" | "en" (disposizione della tastiera su schermo; auto segue la lingua di Filo)',
      keys: ['tastiera_disposizione', 'disposizione della tastiera', 'tastiera italiana', 'tastiera inglese', 'layout tastiera'],
      build(v) {
        const t = String(v == null ? '' : v).trim().toLowerCase();
        const d = /^(it|ita|italian)/.test(t) ? 'it' : /^(en|eng|ingl|english|us)/.test(t) ? 'en' : /auto|lingua|filo/.test(t) ? 'auto' : '';
        if (!d) return null;
        const T = tastieraSchermo();
        return { partial: { tastieraSchermo: { disposizione: d } }, label: `Tastiera su schermo → ${T ? T.NOMI_DISPOSIZIONE[d] : d}` };
      },
    },
    {
      scrive: ['tastieraSchermo.tasto'],
      costo: 1,
      aiuto: 'pixel, o "piccola" | "media" | "grande" (dimensione dei tasti della tastiera su schermo)',
      keys: ['tastiera_tasto', 'dimensione della tastiera', 'dimensione dei tasti', 'tasti più grandi', 'tasti più piccoli', 'tastiera grande', 'tastiera piccola'],
      build(v) {
        const T = tastieraSchermo();
        if (!T) return null;
        const t = String(v == null ? '' : v).trim().toLowerCase();
        const nome = Object.keys(T.DIMENSIONI).find((k) => t.startsWith(k.slice(0, 5)));
        const n = nome ? T.DIMENSIONI[nome] : Number(t.replace(/px$/, '').trim());
        if (!Number.isFinite(n) || t === '') return null;
        const tasto = T.opzioni({ tasto: n }).tasto;
        return { partial: { tastieraSchermo: { tasto } }, label: `Tasti della tastiera su schermo → ${tasto} px` };
      },
    },
    {
      scrive: ['tastieraSchermo.opacita'],
      costo: 1,
      aiuto: 'percento (opacità della tastiera su schermo: 100 è piena)',
      keys: ['tastiera_opacita', 'opacità della tastiera', 'tastiera trasparente', 'trasparenza della tastiera'],
      build(v) {
        const T = tastieraSchermo();
        const n = Number(String(v == null ? '' : v).replace('%', '').trim());
        if (!T || !Number.isFinite(n) || String(v).trim() === '') return null;
        const opacita = T.opzioni({ opacita: n <= 1 && n > 0 ? n * 100 : n }).opacita;
        return { partial: { tastieraSchermo: { opacita } }, label: `Opacità della tastiera su schermo → ${opacita}%` };
      },
    },
    {
      scrive: ['menuIcone.nome'],
      costo: 1,
      aiuto: '"sempre" | "passaggio" (la riga col nome sopra le icone del tasto destro: sempre, o solo passando su un\'icona)',
      keys: ['menu_icone_nome', 'riga del nome', 'nome delle icone', 'nome sopra le icone', 'riga del nome del tasto destro'],
      build(v) {
        const t = String(v == null ? '' : v).trim().toLowerCase();
        // «riga del nome: no» vale solo al passaggio, «sì» sempre.
        const si = parsePrefBool(v);
        const nome = /passagg|hover|sopra un|solo quando/.test(t) ? 'passaggio' : /sempre|fissa|riposo/.test(t) ? 'sempre'
          : si === null ? '' : si ? 'sempre' : 'passaggio';
        if (!nome) return null;
        return { partial: { menuIcone: { nome } }, label: `Riga del nome nel tasto destro → ${nome === 'sempre' ? 'sempre' : 'solo al passaggio'}` };
      },
    },
    {
      scrive: ['menuIcone.chiusura'],
      costo: 1,
      aiuto: '"subito" | "conferma" (dopo il clic su un\'icona il menu del tasto destro si chiude subito, o resta circa 200 ms per mostrare la conferma)',
      keys: ['menu_icone_chiusura', 'chiusura del menu', 'chiusura del tasto destro', 'il menu resta aperto dopo il clic'],
      build(v) {
        const t = String(v == null ? '' : v).trim().toLowerCase();
        // «il menu resta aperto dopo il clic: no» vale subito, «sì» la conferma.
        const si = parsePrefBool(v);
        const chiusura = /\b(?:non|senza)\b|subito|immediat/.test(t) ? 'subito' : /conferm|resta|attimo/.test(t) ? 'conferma'
          : si === null ? '' : si ? 'conferma' : 'subito';
        if (!chiusura) return null;
        return { partial: { menuIcone: { chiusura } }, label: `Il menu del tasto destro dopo il clic → ${chiusura === 'subito' ? 'si chiude subito' : 'resta un attimo per la conferma'}` };
      },
    },
    {
      scrive: ['barraLaterale.attesaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-3000 (attesa sul bordo prima che la barra laterale si apra)',
      keys: ['barra_attesa', 'barra attesa', 'attesa sul bordo', 'attesa della spinta', 'ritardo apertura barra'],
      build(v) { return msBarra(v, 'attesaMs', (n) => `Attesa sul bordo prima che la barra si apra → ${n} ms`); },
    },
    {
      scrive: ['barraLaterale.uscitaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-5000 (dopo quanto la barra laterale si chiude quando il mouse esce)',
      keys: ['barra_uscita', 'barra uscita', 'chiusura della barra', 'ritardo chiusura barra', 'barra resta aperta'],
      build(v) { return msBarra(v, 'uscitaMs', (n) => `La barra si chiude ${n} ms dopo che il mouse esce`); },
    },
    {
      scrive: ['barraLaterale.striscia'],
      costo: 1,
      aiuto: 'true | false (la striscia sottile sul bordo sinistro che indica la barra laterale)',
      keys: ['barra_striscia', 'barra striscia', 'striscia sul bordo', 'striscia', 'indizio della barra'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { barraLaterale: { striscia: b } }, label: `Striscia della barra laterale → ${b ? 'visibile' : 'nascosta'}` };
      },
    },
    {
      scrive: ['barraLaterale.schede'],
      costo: 1,
      aiuto: 'true | false (a schermo intero le schede compaiono portando il mouse sul bordo alto, e spariscono allontanandolo)',
      keys: ['barra_schede', 'schede a schermo intero', 'schede dal bordo alto', 'mostra le schede a schermo intero', 'schede in alto a schermo intero'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { barraLaterale: { schede: b } }, label: `Schede dal bordo alto a schermo intero → ${b ? 'compaiono' : 'restano nascoste'}` };
      },
    },
    {
      scrive: ['barraLaterale.bloccata'],
      costo: 1,
      aiuto: 'true | false (la barra laterale resta aperta e spinge la pagina invece di coprirla)',
      keys: ['barra_bloccata', 'barra bloccata', 'blocca la barra', 'tieni aperta la barra', 'lucchetto della barra', 'barra laterale fissa'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { barraLaterale: { bloccata: b } }, label: `Barra laterale → ${b ? 'bloccata aperta' : 'si apre sopra la pagina'}` };
      },
    },
    {
      scrive: ['pannelloDestro.spinta'],
      costo: 1,
      aiuto: 'true | false (il pannello degli strumenti delle app di Filo si apre spingendo il mouse sul bordo destro)',
      keys: ['pannello_spinta', 'pannello spinta', 'apri il pannello dal bordo', 'bordo destro', 'spinta sul bordo destro'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { pannelloDestro: { spinta: b } }, label: `Pannello degli strumenti spingendo sul bordo destro → ${b ? 'si apre' : 'non si apre'}` };
      },
    },
    {
      scrive: ['pannelloDestro.attesaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-3000 (attesa sul bordo destro prima che il pannello degli strumenti si apra)',
      keys: ['pannello_attesa', 'pannello attesa', 'attesa sul bordo destro', 'ritardo apertura pannello'],
      build(v) { return msPannello(v, 'attesaMs', (n) => `Attesa sul bordo destro prima che il pannello si apra → ${n} ms`); },
    },
    {
      scrive: ['pannelloDestro.uscitaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-5000 (dopo quanto il pannello degli strumenti si chiude quando il mouse esce)',
      keys: ['pannello_uscita', 'pannello uscita', 'chiusura del pannello', 'ritardo chiusura pannello'],
      build(v) { return msPannello(v, 'uscitaMs', (n) => `Il pannello si chiude ${n} ms dopo che il mouse esce`); },
    },
    {
      scrive: ['pannelloDestro.striscia'],
      costo: 1,
      aiuto: 'true | false (la striscia sottile sul bordo destro delle app di Filo che indica il pannello degli strumenti)',
      keys: ['pannello_striscia', 'pannello striscia', 'striscia sul bordo destro', 'striscia del pannello'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { pannelloDestro: { striscia: b } }, label: `Striscia del pannello degli strumenti → ${b ? 'visibile' : 'nascosta'}` };
      },
    },
    {
      scrive: ['pannelloDestro.bloccato'],
      costo: 1,
      aiuto: 'true | false (il pannello degli strumenti resta aperto e spinge la pagina invece di coprirla)',
      keys: ['pannello_bloccato', 'pannello bloccato', 'blocca il pannello', 'tieni aperto il pannello', 'lucchetto del pannello'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { pannelloDestro: { bloccato: b } }, label: `Pannello degli strumenti → ${b ? 'bloccato aperto' : 'si apre sopra la pagina'}` };
      },
    },
    {
      scrive: ['avvisoSchermoPieno.durataMs'],
      costo: 1,
      aiuto: 'millisecondi 1000-10000 (quanto resta l\'avviso col nome del sito quando una pagina va a schermo intero; non si spegne)',
      keys: ['avviso_schermo_pieno', 'avviso schermo pieno', 'avviso schermo intero', 'avviso a schermo intero',
        'durata avviso schermo intero', 'avviso del sito a schermo intero', 'esc per uscire'],
      build(v) { return msAvvisoSchermoPieno(v); },
    },
    {
      scrive: ['zoomPagina.riquadroMs'],
      costo: 1,
      get aiuto() {
        const [min, max] = global.SN_CONST.ZOOM_PAGINA_LIMITI.riquadroMs;
        return `millisecondi ${cifre(min)}-${cifre(max)} (quanto resta in vista la percentuale dello zoom dopo un cambio coi tasti, la rotella, il pizzico o una richiesta in chat)`;
      },
      keys: ['riquadro_zoom', 'riquadro dello zoom', 'percentuale dello zoom', 'percentuale zoom', 'durata percentuale zoom',
        'durata riquadro zoom', 'badge zoom'],
      build(v) { return msRiquadroZoom(v); },
    },
    // #2876 — i freni della scheda osservata.
    {
      scrive: ['osserva.attesaMs'],
      costo: 1,
      // I limiti si leggono dalla regola: copiati qui, Filo direbbe un intervallo vecchio quando la regola cambia.
      get aiuto() {
        return `millisecondi ${limitiOsserva('attesaMs')} (quanto silenzio aspetta la scheda osservata dopo l'ultimo messaggio prima di leggerla: i messaggi ravvicinati fanno un turno solo)`;
      },
      keys: ['attesa_osserva', 'attesa della scheda osservata', 'attesa scheda osservata', 'attesa osservazione', 'messaggi ravvicinati'],
      build(v) {
        return msSecondiDentro(v, global.SN_CONST.OSSERVA_LIMITI.attesaMs,
          (n) => ({ partial: { osserva: { attesaMs: n } }, label: `Attesa della scheda osservata → ${cifre(n)} ms` }));
      },
    },
    {
      scrive: ['osserva.turniOra'],
      costo: 1,
      get aiuto() { return `numero ${limitiOsserva('turniOra')} (quanti turni in un'ora la scheda osservata può far partire prima di spegnersi con un avviso)`; },
      keys: ['turni_ora_osserva', 'tetto della scheda osservata', 'turni all\'ora della scheda osservata', 'tetto osservazione', 'turni osservazione'],
      build(v) {
        const [min, max] = global.SN_CONST.OSSERVA_LIMITI.turniOra;
        const m = String(v == null ? '' : v).replace(/\./g, '').match(/\d+/);
        const n = m ? Number(m[0]) : NaN;
        if (!Number.isFinite(n)) return { rifiuto: 'serve un numero di turni, per esempio 60' };
        if (n < min || n > max) return { rifiuto: `i turni in un'ora vanno da ${min} a ${max}, e ${cifre(n)} è fuori` };
        return { partial: { osserva: { turniOra: n } }, label: `Turni in un'ora della scheda osservata → ${cifre(n)}` };
      },
    },
    // #2372 — la home: le lettere del doppio tocco, la loro soglia e la pausa della ricerca nella colonna.
    {
      scrive: ['doppioTocco.lettere'],
      costo: 1,
      aiuto: 'una lettera e cosa apre: «y youtube.com» (un indirizzo) o «e editor» (un tasto o una carta della home: cerca, impostazioni, profilo, memorie, editor…); «togli y» la libera. Due «y» come prime battute nel campo della home lo lanciano; di serie nessuna lettera fa niente',
      keys: ['doppio_tocco', 'doppio tocco', 'lettera doppia', 'doppia lettera', 'scorciatoia lettera', 'scorciatoia della home',
        'lettere della home', 'assegna lettera', 'assegna una lettera'],
      build(v, attuali) {
        const D = doppioTocco();
        const r = D && D.daTesto(v, attuali);
        if (!r) return null;
        if (r.rifiuto) return { rifiuto: r.rifiuto };
        return { partial: { doppioTocco: { lettere: r.lettere } }, label: r.label };
      },
    },
    {
      scrive: ['doppioTocco.sogliaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-1000 (entro quanto la seconda lettera vale come doppio tocco)',
      keys: ['soglia_doppio_tocco', 'soglia doppio tocco', 'velocita doppio tocco', 'velocità doppio tocco', 'tempo del doppio tocco'],
      build(v) {
        const n = msDaTesto(v, 10);
        const D = doppioTocco();
        if (n == null || !D) return null;
        if (n.rifiuto) return n;
        const [min, max] = D.SOGLIA_LIMITI;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
        return { partial: { doppioTocco: { sogliaMs: n } }, label: `Doppio tocco entro → ${cifre(n)} ms` };
      },
    },
    // #2377 — il doppio Ctrl: acceso, la soglia fra i due tocchi (accessibilità) e le lettere.
    {
      scrive: ['doppioCtrl.acceso'],
      aiuto: 'true | false (due tocchi di Ctrl, Cmd su Mac, aprono il box delle lettere di Filo; Ctrl, Ctrl e una lettera fanno l\'azione)',
      costo: 1,
      keys: ['doppio_ctrl', 'doppio ctrl', 'doppio control', 'doppio cmd', 'ctrl ctrl', 'box delle lettere', 'lettere di filo', 'doppioctrl.acceso'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { doppioCtrl: { acceso: b } }, label: `Doppio Ctrl → ${b ? 'acceso' : 'spento'}` };
      },
    },
    {
      scrive: ['doppioCtrl.sogliaMs'],
      costo: 1,
      aiuto: 'millisecondi 150-1500 (entro quanto il secondo tocco di Ctrl vale come doppio, e quanto si aspetta prima del box; più alto per chi ha la mano che trema)',
      keys: ['soglia_doppio_ctrl', 'soglia doppio ctrl', 'tempo doppio ctrl', 'velocita doppio ctrl', 'velocità doppio ctrl', 'doppioctrl.sogliams'],
      build(v) {
        const n = msDaTesto(v, 10);
        const D = doppioCtrl();
        if (n == null || !D) return null;
        if (n.rifiuto) return n;
        const [min, max] = D.SOGLIA_LIMITI;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
        return { partial: { doppioCtrl: { sogliaMs: n } }, label: `Doppio Ctrl entro → ${cifre(n)} ms` };
      },
    },
    {
      scrive: ['doppioCtrl.lettere'],
      costo: 1,
      aiuto: 'una lettera e la sua azione: «e editor», «z riapri», «togli b», «di serie». Azioni: cerca nel filo, impostazioni, cattura schermo, tema, schermo intero, aiuto, muto, pausa, leggi ad alta voce, salva per dopo, riapri scheda chiusa, blocca il computer, cuffie preferite, trascrivi, e le app (editor, download, memorie, aperti per dopo)',
      keys: ['lettere_doppio_ctrl', 'lettere del doppio ctrl', 'lettera doppio ctrl', 'lettera del ctrl', 'doppioctrl.lettere'],
      build(v, attuali) {
        const D = doppioCtrl();
        const r = D && D.daTesto(v, attuali);
        if (!r) return null;
        if (r.rifiuto) return { rifiuto: r.rifiuto };
        return { partial: { doppioCtrl: { lettere: r.lettere } }, label: r.label };
      },
    },
    {
      scrive: ['ricercaFilo.pausaMs'],
      costo: 1,
      aiuto: 'millisecondi 0-3000 (la pausa nello scrivere prima che la ricerca nel filo porti il centro della home sul risultato più probabile)',
      keys: ['pausa_ricerca', 'pausa ricerca', 'pausa della ricerca', 'pausa ricerca nel filo', 'attesa ricerca nel filo', 'scorrimento della ricerca'],
      build(v) {
        const n = msDaTesto(v);
        if (n == null || n.rifiuto) return n;
        const [min, max] = global.SN_CONST.RICERCA_FILO_LIMITI.pausaMs;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
        return { partial: { ricercaFilo: { pausaMs: n } }, label: `Pausa della ricerca nel filo → ${cifre(n)} ms` };
      },
    },
    ...riflessione(),
    {
      scrive: ['terminal.enabled'],
      aiuto: 'true | false',
      keys: ['modalita_terminale', 'modalità terminale', 'modalita terminale', 'terminale', 'terminal'],
      // La modalità terminale dà a Filo accesso alla shell: conferma esplicita.
      costo: 2,
      allenta: (r) => r.partial.terminal.enabled === true,
      // Le frasi su cosa chiede un comando stanno coi livelli (SN_AUTONOMIA.FRASI_TERMINALE), uguali in Preferenze.
      get risk() {
        if (!global.SN_AUTONOMIA && typeof require === 'function') require('./autonomia.js');
        const F = (global.SN_AUTONOMIA && global.SN_AUTONOMIA.FRASI_TERMINALE) || {};
        return ['Questa impostazione decide se Filo può eseguire comandi nella shell del tuo computer, cioè nel terminale.',
          'Da acceso, quello che legge parte subito.', F.normale, F.cancella,
          'Da spento, Filo non esegue nessun comando.'].filter(Boolean).join(' ');
      },
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { terminal: { enabled: b } }, label: `Modalità terminale → ${b ? 'attiva' : 'disattivata'}` };
      },
    },
    // D73 (#981): solo sui siti. Accenderli allenta una difesa, quindi costo 4 con la parola scritta (D48); spegnerli 1.
    {
      scrive: ['strumentiSviluppo.enabled'],
      aiuto: 'true | false (sui siti, F12, la scorciatoia dei browser e «Ispeziona» nel tasto destro aprono gli strumenti per sviluppatori; mai sulle pagine di Filo)',
      keys: ['strumenti_sviluppatori', 'strumenti per sviluppatori', 'strumenti sviluppatori', 'strumenti di sviluppo',
        'devtools', 'dev tools', 'ispeziona', 'console', 'f12', 'strumentisviluppo', 'strumentisviluppo.enabled'],
      costo: 2,
      allenta: (r) => r.partial.strumentiSviluppo.enabled === true,
      get risk() {
        if (!global.SN_CONST && typeof require === 'function') require('./constants.js');
        return `Accesi, sui siti i tasti dei browser e «Ispeziona» aprono la console. ${global.SN_CONST.RISCHIO_STRUMENTI_SVILUPPO}`;
      },
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { strumentiSviluppo: { enabled: b } }, label: `Strumenti per sviluppatori sui siti → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    // #1435: cambia il sistema (quale programma apre i file di codice), quindi chiede conferma come gli interruttori che escono da Filo.
    {
      scrive: ['editorCodice.predefinito'],
      aiuto: 'true | false (Filo diventa il programma che apre i file di codice del computer, .js .py .json e simili, nella vista codice dell\'Editor; spento rimette i programmi di prima)',
      keys: ['programma predefinito per il codice', 'programma predefinito per i file di codice', 'apri i file di codice con filo',
        'filo apre il codice', 'associazioni dei file', 'editor di codice predefinito', 'editorcodice', 'editorcodice.predefinito'],
      costo: 2,
      risk: 'Acceso, Filo diventa il programma che apre i file di codice del computer col doppio clic; spegnendolo tornano i programmi di prima.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { editorCodice: { predefinito: b } }, label: `Filo programma per i file di codice → ${b ? 'sì' : 'no'}` };
      },
    },
    {
      scrive: ['schermo.guarda'],
      aiuto: 'true | false (Filo guarda una finestra o lo schermo quando glielo chiedi in chat)',
      keys: ['guarda_schermo', 'filo può guardare lo schermo', 'filo puo guardare lo schermo', 'guardare lo schermo',
        'guarda lo schermo', 'vedi schermo', 'vedi_schermo', 'guarda le finestre'],
      costo: 2,
      // Accenderla vuole sempre un OK, a ogni livello di autonomia: un clic, non la parola (#778). Non abbassa una
      // difesa: anche accesa, la prima occhiata a ogni finestra di un'altra app chiede.
      chiede: (r) => r.partial.schermo.guarda === true,
      stringe: (r) => r.partial.schermo.guarda === false,
      risk: 'Da accesa, quando glielo chiedi in chat Filo cattura l\'immagine di una finestra o dello schermo e la fa leggere '
        + 'a un modello che vede le immagini, insieme alla tua domanda. Quello che si vede in quella finestra arriva quindi al modello. '
        + 'La prima volta che guarda una finestra di un\'altra app, a ogni tua richiesta, ti chiede l\'OK dicendoti quale. '
        + 'Filo guarda soltanto: non clicca, non scrive e non salva l\'immagine. Da spenta, guarda solo le pagine di Filo, tranne quelle delicate come banca e posta.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { schermo: { guarda: b } }, label: `Guardare lo schermo → ${b ? 'acceso' : 'spento'}` };
      },
    },
    {
      scrive: ['schermo.fotoAllAssistente'],
      aiuto: 'true | false (quando guardi una pagina di Filo ricevi anche la foto, non solo la descrizione di un altro modello; spenta, resta la descrizione e ogni sguardo costa un po\' meno)',
      costo: 1,
      keys: ['foto_assistente', 'foto all\'assistente', 'foto delle pagine di filo', 'l\'assistente vede la foto', 'assistente vede la foto',
        'schermo.fotoallassistente'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { schermo: { fotoAllAssistente: b } }, label: `L'assistente vede la foto delle pagine di Filo → ${b ? 'sì' : 'no'}` };
      },
    },
    {
      scrive: ['altreApp.enabled'],
      aiuto: 'true | false (accesa scarica e installa il componente con cui Filo legge e usa le altre applicazioni; spenta lo toglie)',
      keys: ['altre_applicazioni', 'filo può usare le altre applicazioni', 'filo puo usare le altre applicazioni', 'altre applicazioni',
        'usa le altre applicazioni', 'altre app', 'uso del computer', 'driver delle applicazioni', 'componente altre applicazioni'],
      // Accenderla installa un programma di terzi che legge le finestre del computer: conferma esplicita.
      costo: 2,
      nascosta: () => !(global.SN_CONST && global.SN_CONST.altreAppOfferta && global.SN_CONST.altreAppOfferta()),
      allenta: (r) => r.partial.altreApp.enabled === true,
      risk: 'Da accesa, Filo scarica da GitHub un componente esterno (Cua Driver, di trycua, circa 35-50 MB), ne controlla '
        + 'l\'impronta e lo installa nella sua cartella dei dati. Con il componente, quando glielo chiedi in chat, Filo legge le '
        + 'finestre delle altre applicazioni e ci clicca e ci scrive, un gesto alla volta: ogni gesto che cambia qualcosa ti chiede '
        + 'prima l\'OK, pagare, inviare o eliminare la parola «conferma», e password, dati della carta, terminali e impostazioni '
        + 'del sistema li lascia a te. '
        + 'Da spenta il componente si toglie e Filo non tocca le altre applicazioni.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return {
          partial: { altreApp: { enabled: b } },
          label: `Filo può usare le altre applicazioni → ${b ? 'attiva (scarico il componente: l\'avanzamento è in Preferenze)' : 'spenta (il componente si toglie)'}`,
        };
      },
    },
    // #1007 — il confine per applicazione: stringere 1, allargare una segnata «mai» 4 con la parola scritta, il resto un OK.
    {
      scrive: ['altreApp.applicazioni.*'],
      aiuto: '"<applicazione>: usa | guarda | mai | chiede", più d\'una separate da ; (usa = può guardarla e usarla, guarda = '
        + 'solo guardarla, mai = non la tocca né la vede, chiede = torna a chiedere la prima volta). Il nome come lo dice '
        + 'l\'elenco delle finestre di computer(usa)',
      keys: ['applicazioni_permesse', 'applicazioni permesse', 'permessi delle applicazioni', 'accesso alle applicazioni',
        'quali applicazioni', 'applicazioni che filo può usare', 'applicazioni che filo puo usare', 'app permesse',
        'applicazioni vietate', 'altreapp.applicazioni'],
      costo: 2,
      costoDi: (r, at) => appPermesse().costoDelPezzo(r.partial.altreApp.applicazioni, at),
      // Per l'annullo e il ripristino, che giudicano il pezzo senza passare da qui: allargare una «mai» toglie un freno.
      allenta: (r, at) => appPermesse().costoDelPezzo(r.partial.altreApp.applicazioni, at) === 4,
      nascosta: () => !(global.SN_CONST && global.SN_CONST.altreAppOfferta && global.SN_CONST.altreAppOfferta()),
      risk: 'Decide quali applicazioni del computer Filo può guardare e usare. «Può usarla»: legge le finestre e ci fa i gesti '
        + 'che chiedi, e quelli che cambiano qualcosa te li chiede prima. «Solo guardarla»: le legge e basta. «Mai»: non le legge, '
        + 'non le tocca e non le vede nell\'elenco delle finestre. Le applicazioni mai viste chiedono la prima volta.',
      build(v, attuali) {
        const P = appPermesse();
        const r = P.leggiValore(v);
        if (r.rifiuto) return { rifiuto: r.rifiuto, perModello: 'Valore: "<applicazione>: usa | guarda | mai | chiede".' };
        // L'etichetta dice le voci che si scrivono davvero: «Banca Sella» detto cambia la «Banca» già scelta.
        const partial = P.partialDi(r.voci, attuali);
        const righe = Object.entries(partial.altreApp.applicazioni).map(([n, s]) => `${n} → ${P.ETICHETTE[s].toLowerCase()}`).join(', ');
        return { partial, label: `Applicazioni che Filo può usare: ${righe}` };
      },
    },
    {
      scrive: ['nomiSensati.scaricamenti'],
      aiuto: 'true | false (nome sensato da solo ai file scaricati col nome che non dice niente)',
      keys: ['nomi_sensati_scaricamenti', 'nome sensato agli scaricamenti', 'nomi sensati', 'rinomina scaricamenti',
        'rinomina i file scaricati', 'nomi dei file scaricati', 'nomisensati'],
      // Da accesa il contenuto dei file scaricati va a un modello senza una richiesta per ciascuno: conferma.
      costo: 2,
      allenta: (r) => r.partial.nomiSensati.scaricamenti === true,
      risk: 'Da accesa, ogni file che scarichi con un nome che non dice niente («scan_00231.pdf», «IMG_2026…») '
        + 'viene letto da un modello (l\'inizio del testo o una miniatura) e rinominato con un nome che dice cosa '
        + 'contiene. L\'avviso che compare ha «Annulla». I nomi scelti da qualcuno restano com\'erano.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { nomiSensati: { scaricamenti: b } }, label: `Nome sensato ai file scaricati → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['aggiornamenti.automatici'],
      aiuto: 'true | false (scarica e installa da solo le versioni nuove; spento avvisa e aspetta «Installa»)',
      keys: ['aggiornamenti_automatici', 'aggiornamenti automatici', 'installa gli aggiornamenti da solo',
        'aggiornamento automatico', 'aggiornati da solo', 'aggiornamenti', 'autoupdate', 'auto update'],
      // Spento lascia aperti i problemi di sicurezza già corretti: chi lo spegne lo sa prima.
      costo: 2,
      allenta: (r) => r.partial.aggiornamenti.automatici === false,
      risk: 'Decide se Filo scarica e installa da solo le versioni nuove. Da spento, a ogni avvio controlla '
        + 'comunque e ti avvisa nella home, ma non scarica niente finché non premi «Installa». Fino ad allora '
        + 'restano aperti anche i problemi di sicurezza già corretti nelle versioni nuove.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { aggiornamenti: { automatici: b } }, label: `Installa gli aggiornamenti da solo → ${b ? 'acceso' : 'spento'}` };
      },
    },
    {
      scrive: ['aggiornamenti.installa'],
      aiuto: '"apertura" | "chiusura", o true per "in silenzio" (solo su Windows: una versione nuova di Filo già scaricata si installa la prossima volta che lo apri, con la barra di avanzamento, oppure in silenzio quando lo chiudi)',
      keys: ['installazione_aggiornamenti', 'installazione aggiornamenti', 'installazione degli aggiornamenti',
        'quando installare gli aggiornamenti', 'aggiornamenti silenziosi', 'aggiornamento silenzioso', 'aggiornamenti in silenzio',
        'installa aggiornamenti'],
      costo: 1,
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const map = {
          avvio: 'avvio', apertura: 'avvio', 'all\'apertura': 'avvio', 'all\'avvio': 'avvio', 'con la barra': 'avvio',
          visibile: 'avvio', predefinito: 'avvio', predefinita: 'avvio', 'di serie': 'avvio',
          chiusura: 'chiusura', 'alla chiusura': 'chiusura', 'quando chiudo': 'chiusura', 'in silenzio': 'chiusura',
          silenzioso: 'chiusura', silenziosa: 'chiusura', silenzio: 'chiusura',
        };
        const silenzio = parsePrefBool(v);
        const modo = map[s] || (silenzio === null ? null : (silenzio ? 'chiusura' : 'avvio'));
        if (!modo) return null;
        const A = global.SN_AGGIORNAMENTI;
        const altrove = A && A.sceltaNonVale ? A.sceltaNonVale() : null;
        if (altrove) return { rifiuto: altrove };
        return {
          partial: { aggiornamenti: { installa: modo } },
          label: `Installazione degli aggiornamenti → ${modo === 'avvio' ? 'all\'apertura, con la barra' : 'in silenzio alla chiusura'}`,
        };
      },
    },
    // #3013 — controllare più o meno spesso non cede niente e non costa: senza conferma.
    {
      scrive: ['aggiornamenti.ogniOre'],
      aiuto: () => `${global.SN_CONST.AGGIORNAMENTI_ORE.join(' | ')} (ogni quante ore Filo, finché resta aperto, controlla se c'è una versione nuova; di serie ${partenzaDi('aggiornamenti.ogniOre')})`,
      keys: ['aggiornamenti_ogni_ore', 'ogni quanto cercare aggiornamenti', 'controllo aggiornamenti', 'cerca aggiornamenti ogni',
        'cerca versioni nuove', 'frequenza aggiornamenti', 'intervallo aggiornamenti', 'controlla aggiornamenti ogni'],
      costo: 1,
      build(v) {
        const ore = global.SN_CONST.AGGIORNAMENTI_ORE;
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/^ogni\s+/, '');
        const h = /^(un'?\s*)?ora$/.test(s) ? 1 : durataDetta(s, 'h');
        if (h && h.rifiuto) return h;
        if (!ore.includes(h)) return { rifiuto: `Filo può cercare le versioni nuove ogni ${ore.join(', ')} ore: scegline uno.` };
        return { partial: { aggiornamenti: { ogniOre: h } }, label: `Cerca versioni nuove → ${h === 1 ? 'ogni ora' : `ogni ${h} ore`}` };
      },
    },
    // #1124 — il sito riceve l'email solo quando l'utente la sceglie: accendere e spegnere non cede niente.
    {
      scrive: ['propostaEmail.attiva'],
      aiuto: 'true | false (nei campi email o nome utente dei siti propone l\'email dell\'account Filo; il sito la riceve solo se la scegli)',
      keys: ['proposta_email', 'proposta email', 'proponi email', 'proponi la mia email', 'suggerisci email',
        'suggerimento email', 'email nei siti', 'email nei campi', 'autocompila email', 'autocompilazione email',
        'compila email', 'email dell\'account nei siti'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { propostaEmail: { attiva: b } }, label: `La tua email proposta nei siti → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    // #811 — l'avviso che consiglia un livello: «Non dirmelo più» lo spegne, e da qui si riaccende. Non tocca il livello.
    {
      scrive: ['consiglioAutonomia.attivo'],
      aiuto: 'true | false (l\'avviso nella home che, a chi conferma quasi tutto in pochi istanti, consiglia una volta un livello di autonomia; non cambia il livello)',
      keys: ['consiglio_autonomia', 'consiglio sul livello di autonomia', 'consiglio autonomia', 'consiglio del livello',
        'avviso sul livello di autonomia', 'avviso autonomia'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { consiglioAutonomia: { attivo: b } }, label: `Consiglio sul livello di autonomia → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['propostaEmail.incognito'],
      aiuto: 'true | false (la stessa proposta dell\'email anche nelle finestre in incognito; di serie spenta)',
      keys: ['proposta_email_incognito', 'proposta email incognito', 'proposta email in incognito',
        'email in incognito', 'suggerisci email in incognito', 'proponi email in incognito'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { propostaEmail: { incognito: b } }, label: `La tua email proposta anche in incognito → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    // #1762 — accendere non cede niente: il sito riceve un valore solo quando l'utente lo sceglie, e un modello mai.
    ...[
      ['password', 'propone le password salvate nei campi di accesso dei siti', 'Password salvate proposte nei siti', 'attive', 'spente',
        ['proponi le password', 'proponi password', 'password salvate nei siti', 'riempi le password', 'compila le password',
          'autocompila password', 'compilazione password', 'gestore di password']],
      ['indirizzi', 'propone gli indirizzi salvati nei moduli dei siti', 'Indirizzi salvati proposti nei siti', 'attivi', 'spenti',
        ['proponi gli indirizzi', 'proponi indirizzi', 'compila gli indirizzi', 'autocompila indirizzi', 'indirizzi nei siti']],
      ['carte', 'propone le carte salvate nei pagamenti dei siti', 'Carte salvate proposte nei siti', 'attive', 'spente',
        ['proponi le carte', 'proponi carte', 'compila le carte', 'autocompila carte', 'carte di pagamento nei siti']],
      ['salva', 'dopo un accesso, un indirizzo o un pagamento chiede se salvare i dati nuovi; mai in incognito', 'Domanda se salvare password, indirizzi e carte', 'attiva', 'spenta',
        ['chiedi di salvare le password', 'salva le password', 'salvataggio password', 'offri di salvare le password', 'chiedi di salvare']],
    ].map(([k, aiuto, nome, si, no, keys]) => ({
      scrive: [`compilazione.${k}`],
      aiuto: `true | false (${aiuto}; Filo non vede cosa è salvato e non lo può leggere)`,
      keys: [`compilazione_${k}`, ...keys],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { compilazione: { [k]: b } }, label: `${nome} → ${b ? si : no}` };
      },
    })),
    // #2378 — il testo resta sul computer: accendere non cede niente. Spegnere cancella quello già tenuto.
    {
      scrive: ['testoDeiCampi.attivo'],
      aiuto: 'true | false (il testo scritto nei campi dei siti torna dopo una ricarica, una scheda chiusa e riaperta o un riavvio di Filo; lo tiene il computer, non il server di Filo; mai password, carte, posta, banche, sanità, pubblica amministrazione né incognito; spento, quello già tenuto si cancella)',
      keys: ['testo_dei_campi', 'testo dei campi', 'testo nei campi', 'conserva il testo', 'conserva testo dei campi',
        'ripristina testo dei campi', 'testo dei moduli', 'bozze dei moduli', 'bozze nei siti', 'non perdere il testo',
        'testo scritto nei siti', 'salva il testo dei campi'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { testoDeiCampi: { attivo: b } }, label: `Il testo dei campi che non si perde → ${b ? 'attivo' : 'spento, e quello tenuto cancellato'}` };
      },
    },
    {
      scrive: ['testoDeiCampi.giorni'],
      aiuto: () => `${testoCampi().GIORNI.join(' | ')} (per quanti giorni resta il testo scritto nei campi dei siti e non inviato; di serie ${testoCampi().GIORNI_DI_SERIE})`,
      keys: ['testo_dei_campi_giorni', 'giorni testo dei campi', 'durata testo dei campi', 'quanto resta il testo dei campi',
        'per quanto conservare il testo', 'scadenza testo dei campi'],
      costo: 1,
      build(v) {
        const R = testoCampi();
        const g = durataDetta(v, 'g');
        if (g && g.rifiuto) return g;
        if (!R.GIORNI.includes(g)) return { rifiuto: `Il testo dei campi può restare ${R.GIORNI.join(', ')} giorni: scegline uno.` };
        return { partial: { testoDeiCampi: { giorni: g } }, label: `Il testo dei campi resta → ${g === 1 ? '1 giorno' : `${g} giorni`}` };
      },
    },
    {
      scrive: ['terminal.shell'],
      aiuto: (ctx) => ctx.shellPref,
      keys: ['shell_terminale', 'shell terminale', 'shell'],
      costo: 2,
      risk: 'Sceglie quale shell usa Filo per eseguire i comandi del terminale (su Windows '
        + 'PowerShell, Prompt dei comandi o Bash; su Mac e Linux sh o Bash). Cambia come '
        + 'vengono interpretati i comandi che Filo lancia.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        // 'sh' e 'zsh' sono i nomi che ha senso pronunciare su Mac e Linux, dove powershell e cmd
        // non esistono: il main ricade comunque su /bin/sh, ma la richiesta per nome deve arrivare.
        const map = {
          powershell: 'powershell', ps: 'powershell',
          cmd: 'cmd', 'prompt dei comandi': 'cmd', prompt: 'cmd',
          bash: 'bash', wsl: 'bash',
          sh: 'sh', zsh: 'sh', 'shell di sistema': 'sh',
        };
        const shell = map[s];
        if (!shell) return null;
        return { partial: { terminal: { shell } }, label: `Shell del terminale → ${shell}` };
      },
    },
    {
      scrive: ['tts.rate'],
      aiuto: 'numero 0.5-2 (velocità della lettura ad alta voce)',
      costo: 1,
      keys: ['velocita_voce', 'velocità voce', 'velocita voce', 'velocità lettura', 'velocita lettura', 'ttsrate'],
      build(v) {
        const n = fattoreDetto(v);
        if (!Number.isFinite(n)) return null;
        if (n < 0.5 || n > 2) return { rifiuto: `la velocità della lettura va da 0,5 a 2 (dal 50% al 200%), e ${decimali(n)} è fuori` };
        return { partial: { tts: { rate: n } }, label: `Velocità lettura → ${decimali(n)}×` };
      },
    },
    {
      scrive: ['tts.pitch'],
      aiuto: 'numero 0-2 (tono della lettura ad alta voce)',
      costo: 1,
      keys: ['tono_voce', 'tono voce', 'tono lettura', 'ttspitch'],
      build(v) {
        let n = fattoreDetto(v);
        if (!Number.isFinite(n)) return null;
        n = Math.max(0, Math.min(2, n));
        return { partial: { tts: { pitch: n } }, label: `Tono lettura → ${decimali(n)}` };
      },
    },
    {
      // La voce TTS è una stringa URI (voiceURI o nome del sistema): si imposta
      // passando la stringa esatta come valore (il sistema la riconosce all'avvio).
      // Reversibile (puoi cambiarla di nuovo) → costo 1.
      scrive: ['tts.voice'],
      aiuto: 'il nome di una voce installata nel sistema (voce di riserva della lettura)',
      costo: 1,
      keys: ['voce', 'voce lettura', 'voce tts', 'ttsvoice', 'voce del sistema'],
      build(v) {
        const s = String(v == null ? '' : v).trim();
        if (!s) return null;
        if (voceAutomatica(v)) return { partial: { tts: { voice: '' } }, label: 'Voce di lettura → automatica' };
        return { partial: { tts: { voice: s } }, label: `Voce di lettura → "${s}"`, campo: 'Voce di lettura', valore: s };
      },
    },
    {
      // Voce del MODELLO di lettura (quella naturale): si indica per nome
      // ("Sara", "Nicola") o per id ("if_sara"); "automatica" torna a seguire
      // la lingua del testo. Reversibile → costo 1.
      scrive: ['tts.modelVoice'],
      aiuto: '"automatica" o il nome di una voce naturale, come "Sara" o "Nicola" (voce della lettura ad alta voce)',
      costo: 1,
      keys: ['voce_modello', 'voce del modello', 'voce naturale', 'voce modello', 'ttsmodelvoice'],
      build(v) {
        const s = String(v == null ? '' : v).trim();
        if (!s) return null;
        const low = s.toLowerCase();
        if (voceAutomatica(v) || low === 'lingua') {
          return { partial: { tts: { modelVoice: '' } }, label: 'Voce naturale → automatica (segue la lingua del testo)' };
        }
        const Voices = global.SN_TTS_VOICES;
        if (Voices) {
          // Si cerca fra TUTTI i cataloghi: quale modello legge non lo sa questa pagina, e una voce
          // di un altro modello viene comunque ignorata al momento della lettura.
          const hit = Voices.allVoices().find((x) => x.id === low || x.id.toLowerCase() === low
            || x.label.toLowerCase() === low || x.label.toLowerCase().split(' ')[0] === low);
          if (hit) return { partial: { tts: { modelVoice: hit.id } }, label: `Voce naturale → ${hit.label} (${Voices.LANG_LABELS[hit.lang] || hit.lang})` };
        }
        // Come «Altra voce: scrivi il nome…» della pagina: un nome fuori catalogo si salva com'è scritto.
        const nome = testoVisibile(s);
        if (!nome) return null;
        if (nome.length > VOCE_MAX) return { rifiuto: `il nome della voce è lungo ${cifre(nome.length)} caratteri e il massimo è ${VOCE_MAX}` };
        return { partial: { tts: { modelVoice: nome } }, label: `Voce naturale → "${nome}" (nome scritto a mano)`, campo: 'Voce naturale scritta a mano', valore: nome };
      },
    },

    // ── Funzionalità (interruttori) — reversibili, nessun rischio → costo 1 ──
    // Il correttore (#1446): «Errori» e «Suggerimenti», la parte del modello degli errori, le ripetizioni, i tempi.
    {
      scrive: ['featureFlags.spellcheck'],
      aiuto: 'true | false (gli ERRORI del correttore: parole sbagliate, grammatica, fatti sbagliati, con l\'onda sotto; spento toglie anche la sottolineatura del browser)',
      costo: 1,
      keys: ['correttore', 'correttore ortografico', 'correttore_ortografico', 'controllo ortografico', 'spellcheck', 'correzione', 'errori', 'errori del correttore', 'segna errori', 'zigzag blu', 'sottolineatura rossa'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { featureFlags: { spellcheck: b } }, label: `Errori del correttore → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    {
      scrive: ['featureFlags.spellcheckContext'],
      aiuto: 'true | false (i SUGGERIMENTI del correttore, che decide l\'utente: frasi poco chiare, date e giorni che non tornano, contraddizioni con la pagina, coi puntini sotto)',
      costo: 1,
      keys: ['suggerimenti', 'suggerimenti del correttore', 'coerenza', 'controllo coerenza', 'controllo di coerenza', 'coerenza col contesto', 'puntini ocra', 'sottolineatura ocra', 'incoerenze', 'contraddizioni'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { featureFlags: { spellcheckContext: b } }, label: `Suggerimenti del correttore → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    {
      scrive: ['correttore.modelloErrori'],
      aiuto: 'true | false (un modello controlla gli errori del correttore; spento restano solo quelli che Filo trova da sé, sbiaditi i dubbi, e non si spende)',
      costo: 1,
      keys: ['modello errori', 'controllo rapido', 'correttore col modello', 'correttore senza modello', 'correttore senza ai', 'modello del correttore'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { modelloErrori: b } }, label: `Controllo degli errori col modello → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['correttore.ripetizioni'],
      aiuto: 'true | false (il correttore segna le parole ripetute per sbaglio, come «il il»)',
      costo: 1,
      keys: ['ripetizioni', 'parole ripetute', 'il il', 'segna ripetizioni'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { ripetizioni: b } }, label: `Parole ripetute nel correttore → ${b ? 'segnate' : 'non segnate'}` };
      },
    },
    {
      scrive: ['correttore.segnaposti'],
      aiuto: 'true | false (i SEGNAPOSTO del correttore: l\'utente scrive delle x al posto di un dato che non ricorda, «nel 14xx», e Filo lo trova e lo propone sopra le x)',
      costo: 1,
      keys: ['segnaposto', 'segnaposti', 'dati mancanti', 'riempi le x', 'xx', 'dato da trovare', 'completa i dati'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { segnaposti: b } }, label: `Segnaposto del correttore → ${b ? 'attivi' : 'spenti'}` };
      },
    },
    {
      scrive: ['correttore.segnapostiWeb'],
      aiuto: 'true | false (per un segnaposto con un dato che cambia nel tempo, come prezzi e quotazioni, il correttore cerca anche sul web, circa 0,8 centesimi a ricerca; spento cerca solo su Wikipedia)',
      costo: 1,
      keys: ['cerca sul web per i segnaposto', 'ricerca web segnaposto', 'segnaposto sul web', 'segnaposti web'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { segnapostiWeb: b } }, label: `Ricerca sul web per i segnaposto → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['correttore.pausaRapidoMs'],
      costo: 1,
      aiuto: 'millisecondi 200-5000 (pausa nello scrivere prima del controllo degli errori)',
      keys: ['pausa errori', 'attesa correttore', 'pausa del correttore', 'controllo rapido dopo'],
      build(v) { return msCorrettore(v, 'pausaRapidoMs', (n) => `Controllo degli errori dopo ${n} ms di pausa`); },
    },
    {
      scrive: ['correttore.ogniRapidoMs'],
      costo: 1,
      aiuto: 'millisecondi 1000-60000 (mentre si scrive senza pause, ogni quanto parte il controllo degli errori)',
      keys: ['ogni quanto errori', 'controllo rapido ogni', 'frequenza correttore'],
      build(v) { return msCorrettore(v, 'ogniRapidoMs', (n) => `Controllo degli errori al più ogni ${n} ms mentre scrivi`); },
    },
    {
      scrive: ['correttore.pausaRagionatoMs'],
      costo: 1,
      aiuto: 'millisecondi 1000-30000 (pausa nello scrivere prima del controllo dei suggerimenti)',
      keys: ['pausa suggerimenti', 'controllo ragionato dopo', 'attesa suggerimenti'],
      build(v) { return msCorrettore(v, 'pausaRagionatoMs', (n) => `Controllo dei suggerimenti dopo ${n} ms di pausa`); },
    },
    {
      scrive: ['correttore.automatica'],
      aiuto: 'true | false (la correzione automatica a fine parola: «perchè» → «perché», «marco» → «Marco»; si annulla subito dopo con la scorciatoia di annulla o col tasto destro sulla parola)',
      costo: 1,
      keys: ['correzione automatica', 'autocorrezione', 'autocorrect', 'correggi da solo', 'correggi in automatico', 'correzione a fine parola', 'maiuscole dei nomi'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { correttore: { automatica: b } }, label: `Correzione automatica → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['correttore.accettiPerImparare'],
      costo: 1,
      aiuto: 'volte 1-100 (quante volte una correzione scelta dal tasto destro per la stessa parola serve perché diventi automatica)',
      keys: ['correzioni accettate', 'accetti per imparare', 'volte per correzione automatica', 'quante volte accettare'],
      build(v) { return volteCorrettore(v, 'accettiPerImparare', (n) => `Una correzione scelta ${n} volte diventa automatica`); },
    },
    {
      scrive: ['correttore.annulliPerImparare'],
      costo: 1,
      aiuto: 'volte 1-100 (quante volte una correzione automatica annullata per la stessa parola serve perché non torni più)',
      keys: ['correzioni annullate', 'annulli per imparare', 'quante volte annullare'],
      build(v) { return volteCorrettore(v, 'annulliPerImparare', (n) => `Una correzione automatica annullata ${n} volte non torna più`); },
    },
    {
      scrive: ['correttore.riscrittePerImparare'],
      costo: 1,
      aiuto: 'volte 1-100 (quante volte una parola che il correttore non conosce, scritta uguale e non corretta, serve perché non sia più segnata)',
      keys: ['parole imparate', 'riscritte per imparare', 'quante volte riscrivere', 'impara le parole'],
      build(v) { return volteCorrettore(v, 'riscrittePerImparare', (n) => `Una parola scritta uguale ${n} volte non è più segnata`); },
    },
    {
      scrive: ['featureFlags.help'],
      aiuto: 'true | false (l\'Aiuto nelle pagine: la sua voce nel tasto destro e la sua scorciatoia)',
      costo: 1,
      keys: ['sidebar_aiuto', 'sidebar aiuto', 'pannello aiuto', 'aiuto', 'help', 'assistente aiuto', 'aiuto nelle pagine', 'assistente di pagina', 'assistente della pagina'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { featureFlags: { help: b } }, label: `Aiuto nelle pagine → ${b ? 'acceso' : 'spento'}` };
      },
    },
    {
      scrive: ['autoArchive.onIdle'],
      aiuto: 'true | false (archivia quando Filo resta inattivo)',
      costo: 1,
      keys: ['archivia_se_inattivo', 'archivia quando inattivo', 'archiviazione su inattivita', 'archivia se inattivo', 'archiviazione inattivita'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { autoArchive: { onIdle: b } }, label: `Archivia quando inattivo → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    // #737 — sta nella pagina Sicurezza accanto all'ad-block, ma non apre né chiude niente: si applica subito.
    {
      scrive: ['security.adSkip.enabled'],
      aiuto: 'true | false (preme da solo il «Salta» delle pubblicità dei video, per esempio su YouTube, dove manda avanti veloci anche quelle senza «Salta»)',
      costo: 1,
      keys: ['salta_pubblicita', 'salta pubblicità', 'salta pubblicita', 'salta le pubblicità', 'salta le pubblicita',
        'salta annunci', 'salta gli annunci', 'pubblicità dei video', 'pubblicita dei video', 'skip ads', 'salta ads'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { adSkip: { enabled: b } } }, label: `Salta le pubblicità dei video → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    // #1974 — accanto a «Salta», indipendente da lui: vale dal prossimo video aperto.
    {
      scrive: ['security.youtubeAds.enabled'],
      aiuto: 'true | false (toglie le pubblicità di YouTube prima che partano, coi video incorporati in altri siti)',
      costo: 1,
      keys: ['blocca_pubblicita_youtube', 'blocca le pubblicità di youtube', 'blocca le pubblicita di youtube',
        'pubblicità di youtube', 'pubblicita di youtube', 'pubblicità youtube', 'pubblicita youtube', 'annunci di youtube',
        'youtube ads', 'blocco youtube'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { youtubeAds: { enabled: b } } }, label: `Blocca le pubblicità di YouTube → ${b ? 'attivo' : 'disattivato'}` };
      },
    },

    // ── Sicurezza / privacy — costo 2; spegnere una protezione abbassa una difesa ──
    {
      scrive: ['security.protectIpLeak'],
      aiuto: 'true | false (anti-leak WebRTC)',
      keys: ['protezione_ip', 'protezione ip', 'proteggi ip', 'protezione ip locale', 'webrtc', 'protezione webrtc', 'ip locale'],
      costo: 2,
      allenta: (r) => r.partial.security.protectIpLeak === false,
      risk: 'Controlla la protezione che impedisce ai siti di scoprire il tuo indirizzo IP locale '
        + 'tramite WebRTC. Disattivarla espone più informazioni sulla tua rete ai siti che visiti.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { protectIpLeak: b } }, label: `Protezione IP locale (WebRTC) → ${b ? 'attiva' : 'disattivata'}` };
      },
    },
    {
      scrive: ['security.blockPopups'],
      aiuto: 'true | false',
      keys: ['blocco_popup', 'blocco popup', 'blocca popup', 'popup', 'finestre popup'],
      costo: 2,
      allenta: (r) => r.partial.security.blockPopups === false,
      risk: 'Controlla il blocco delle finestre popup. Disattivarlo permette ai siti di aprire '
        + 'finestre da soli, anche pubblicitarie o ingannevoli.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { blockPopups: b } }, label: `Blocco popup → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    {
      scrive: ['security.safeBrowse.enabled'],
      aiuto: 'true | false (avviso sui siti pericolosi; spento ferma la lista nera di Google, l\'età del dominio e il giudizio AI, '
        + 'restano gli avvisi che Filo decide da solo dall\'indirizzo)',
      keys: ['navigazione_sicura', 'navigazione sicura', 'rilevamento siti pericolosi', 'siti pericolosi', 'safe browsing', 'safebrowsing', 'protezione phishing', 'rilevamento phishing'],
      costo: 2,
      allenta: (r) => r.partial.security.safeBrowse.enabled === false,
      risk: 'Controlla il rilevamento dei siti pericolosi (phishing e malware). Spegnerlo toglie l’avviso sui siti '
        + 'nella lista nera di Google, il controllo dell’età del dominio e il giudizio AI; restano solo gli avvisi '
        + 'che Filo decide da solo dall’indirizzo, come quello su un sosia di un marchio.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { safeBrowse: { enabled: b } } }, label: `Rilevamento siti pericolosi → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    {
      scrive: ['security.downloads.confirmExecutables'],
      aiuto: 'true | false (chiede prima di scaricare o aprire un programma)',
      keys: ['conferma_programmi', 'conferma programmi', 'conferma prima di scaricare un programma',
        'chiedi prima di scaricare un programma', 'avviso programmi scaricati', 'download eseguibili',
        'scaricamento programmi', 'file eseguibili'],
      costo: 2,
      allenta: (r) => r.partial.security.downloads.confirmExecutables === false,
      risk: 'Controlla l’avviso prima che un programma (.exe, .msi, .dmg, .iso, .sh…) entri nella cartella '
        + 'Download e prima che “Apri file” lo esegua. Disattivarlo fa scendere e aprire i programmi '
        + 'senza domande, anche quelli di un sito sbagliato.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return {
          partial: { security: { downloads: { confirmExecutables: b } } },
          label: `Conferma prima di scaricare un programma → ${b ? 'attiva' : 'disattivata'}`,
        };
      },
    },
    {
      scrive: ['security.cookies.mode'],
      aiuto: '"manuale" | "automatico" | "privacy" (per tutti i siti; il banner di un sito solo sta in siti_con_banner)',
      keys: ['gestione_cookie', 'gestione cookie', 'gestione dei cookie', 'cookie', 'banner cookie', 'banner dei cookie'],
      costo: 2,
      allenta: (r, at) => scende(RIGORE_COOKIE, r.partial.security.cookies.mode, at && at.security && at.security.cookies && at.security.cookies.mode),
      risk: 'Decide come Filo gestisce i cookie dei siti. Le modalità più permissive aumentano '
        + 'il tracciamento pubblicitario; quelle più strette possono farti perdere i login già attivi.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const map = {
          manuale: 'manual', manual: 'manual', 'a mano': 'manual', niente: 'manual', nessuna: 'manual', nessuno: 'manual',
          automatico: 'default', automatica: 'default', default: 'default', predefinito: 'default', auto: 'default', normale: 'default',
          privacy: 'privacy', riservatezza: 'privacy', massima: 'privacy', isolato: 'privacy', isolata: 'privacy',
        };
        const mode = map[s];
        // #1279.1 — un sito nominato qui non deve cambiare la modalità di tutti: la strada è l'elenco dei siti coi banner.
        if (!mode && /\b(sito|siti|qui|pagina|scheda)\b|\.[a-z]{2,}\b/.test(s)) {
          return {
            rifiuto: 'la modalità dei cookie vale per tutti i siti',
            perModello: 'Per un sito solo usa la chiave siti_con_banner: «aggiungi questo sito» fa rivedere il banner, '
              + '«togli questo sito» torna a rifiutarlo.',
          };
        }
        if (!mode) return null;
        const labelMode = { manual: 'Manuale', default: 'Automatico', privacy: 'Privacy' }[mode];
        return { partial: { security: { cookies: { mode } } }, label: `Gestione cookie → ${labelMode}` };
      },
    },
    {
      scrive: ['security.fingerprint.mode'],
      aiuto: '"off" | "default" | "privacy" (anti-fingerprinting)',
      keys: ['fingerprint', 'anti-fingerprinting', 'anti fingerprinting', 'antifingerprint', 'impronta digitale', 'protezione impronta', 'protezione fingerprint'],
      costo: 2,
      allenta: (r, at) => scende(RIGORE_IMPRONTA, r.partial.security.fingerprint.mode, at && at.security && at.security.fingerprint && at.security.fingerprint.mode),
      risk: 'Controlla la protezione contro il fingerprinting, cioè il riconoscimento del tuo '
        + 'browser tra un sito e l’altro. Cambiarla incide sulla tua privacy e su come i siti ti identificano.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const map = {
          off: 'off', no: 'off', disattivato: 'off', disattivata: 'off', spento: 'off', spenta: 'off', niente: 'off', nessuna: 'off',
          default: 'default', automatico: 'default', automatica: 'default', normale: 'default', settimanale: 'default', auto: 'default', attivo: 'default', attiva: 'default', standard: 'default',
          privacy: 'privacy', riservatezza: 'privacy', massima: 'privacy', massimo: 'privacy', sessione: 'privacy', 'per sessione': 'privacy',
        };
        const mode = map[s];
        if (!mode) return null;
        const labelMode = { off: 'Disattivato', default: 'Standard', privacy: 'Privacy' }[mode];
        return { partial: { security: { fingerprint: { mode } } }, label: `Anti-fingerprinting → ${labelMode}` };
      },
    },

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
    {
      scrive: ['scorciatoie.explain-selection', 'scorciatoie.translate-selection', 'scorciatoie.save-for-later', 'scorciatoie.open-help-sidebar'],
      // Uguale su ogni sistema: la descrizione finisce negli strumenti della chat, che sono gli stessi per tutti.
      aiuto: () => {
        const T = tastiDiFilo();
        const esempio = T ? `"Traduci: ${T.etichettaFilo('Ctrl+Shift+Y', 'win32')}", su Mac "Traduci: ${T.etichettaFilo('Ctrl+Shift+Y', 'darwin')}"` : '"Traduci: Ctrl+Shift+Y"';
        return `"<azione>: <combinazione>", azione fra Spiega, Traduci, Salva per dopo e Aiuto (es. ${esempio}); "<azione>: di serie" la rimette com'era, "tutte di serie" tutte e quattro`;
      },
      keys: ['scorciatoia', 'scorciatoie', 'scorciatoia da tastiera', 'scorciatoie da tastiera', 'tasto di scelta rapida',
        'scorciatoia di spiega', 'scorciatoia di traduci', 'scorciatoia di salva per dopo', 'scorciatoia di aiuto'],
      costo: 1,
      build: scorciatoiaFiloDetta,
    },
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

    // ── Colore identità delle tab — cosmetico, reversibile → costo 1 ──
    // Mappa le richieste verbali ("voglio colori più vivaci nelle tab", "rendile
    // più neutre", "niente colore", "Poste è verde non gialla") sui sei parametri
    // di src/shared/tabColor.js. I valori sono preset ASSOLUTI (non delta: il
    // setter non vede lo stato corrente), così il risultato è deterministico e
    // l'utente vede subito cambiare il colore delle tab. Il merge in storage è
    // profondo su `tabColor`, quindi un preset parziale lascia intatti gli altri
    // parametri. La regolazione fine dei singoli numeri sta nelle Preferenze.
    {
      scrive: PARAMETRI_COLORE_TAB.map((k) => `tabColor.${k}`),
      tornaDetto: 'Colore delle tab → la partenza', // sei valori in fila non si leggono
      aiuto: '"più vivaci" | "più neutre" | "nessuno" | "più preciso" | "predefinito" (colore identità delle tab: "vivaci"=tinte accese, "neutre"=tinte spente, "nessuno"=tab senza colore, "più preciso"=estrai meglio quando la tab prende il colore sbagliato, "predefinito"=ripristina; i sei valori uno per uno hanno le loro chiavi qui sotto)',
      costo: 1,
      keys: ['colore_tab', 'colore delle tab', 'colore tab', 'colori tab', 'colori delle tab',
        'colore schede', 'colori schede', 'tinta tab', 'tinta delle tab', 'vivacita tab', 'vivacità tab'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        if (!s) return null;
        if (/(nessun|niente|senza colore|togli|spegn|spent|via il colore|incolore|0)/.test(s)) {
          return { partial: { tabColor: { opacita_tab: 0 } }, label: 'Colore delle tab → nessuno' };
        }
        if (/(vivac|vivid|acces|caric|forte|forti|intens|brillant|sgargian|più colore|piu colore|più colorat|piu colorat)/.test(s)) {
          return { partial: { tabColor: { saturazione_tab: 1, opacita_tab: 0.9 } }, label: 'Colore delle tab → più vivace' };
        }
        if (/(neutr|spent|tenu|delicat|sobri|smorzat|pastell|meno colore|meno colorat|legger)/.test(s)) {
          return { partial: { tabColor: { saturazione_tab: 0.5, opacita_tab: 0.35 } }, label: 'Colore delle tab → più neutro' };
        }
        if (/(precis|sensibil|sbagliat|corregg|verde non gial|tinta giust|esatt|migliora estr)/.test(s)) {
          return { partial: { tabColor: { soglia_saturazione: 0.4, peso_centralita: 7 } }, label: 'Colore delle tab → estrazione più precisa' };
        }
        if (/(default|predefinit|di serie|partenza|normal|standard|ripristin|reset|original)/.test(s)) return ritorno(this.scrive, this.tornaDetto);
        return null;
      },
    },

    // ── Suoneria timer — reversibile, innocuo → costo 1 ──
    {
      scrive: ['timerRingtone'],
      aiuto: '"campanello" | "standard" | "delicata" | "urgente" | "carillon" (col volume della suoneria a zero lo riporta udibile)',
      keys: ['suoneria_timer', 'suoneria timer', 'suoneria', 'ringtone', 'timer ringtone', 'suono timer', 'tono timer'],
      costo: 1,
      build(v, attuali) {
        const tone = tonoDa(v);
        if (!tone) return null;
        const alza = volumeUdibile(attuali && attuali.timerRingtoneVolume, 'timerRingtoneVolume');
        return {
          partial: { timerRingtone: tone, ...(alza ? { timerRingtoneVolume: alza.volume } : {}) },
          label: `Suoneria timer → ${TONI_ETICHETTE[tone]}${alza ? alza.frase : ''}`,
          ...(alza ? { partenza: alza.partenza } : {}),
        };
      },
    },

    // ── Volume della suoneria — reversibile, innocuo → costo 1 ──
    // Niente chiave «volume» secca: i volumi sono due (suoneria e notifiche) e
    // una chiave così generica se li prendeva tutti, azzerando la suoneria a
    // chi chiedeva le notifiche. Resta la prima per ordine, quindi un «volume»
    // senza altro resta la suoneria, che è il caso che si chiede davvero.
    {
      scrive: ['timerRingtoneVolume'],
      aiuto: 'numero 0-100 (volume di timer e sveglie; 0 = muta)',
      keys: ['volume_suoneria', 'volume suoneria', 'volume timer', 'volume sveglia',
        'ringtone volume', 'volume della suoneria'],
      costo: 1,
      build(v) {
        const vol = parseVolume(v);
        if (vol === null) return null;
        return { partial: { timerRingtoneVolume: vol }, label: `Volume suoneria → ${vol}%` };
      },
    },

    // ── Avvisi in basso a destra (barra e pagine) — reversibili, innocui → costo 1 ──
    {
      scrive: ['notifications.durationSec'],
      aiuto: 'secondi 0-120 (quanto restano gli avvisi in basso a destra, nella barra e nelle pagine; quelli brevi e quelli con un pulsante restano in proporzione; 0 = finché l\'utente non li chiude)',
      costo: 1,
      keys: ['durata_notifiche', 'durata notifiche', 'durata delle notifiche', 'durata notifica', 'durata della notifica',
        'durata avvisi', 'durata degli avvisi', 'durata toast', 'tempo notifiche', 'notifications.durationsec'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        // Una quantità decide sempre («resta 8 secondi» è 8); le parole del «per sempre» contano solo senza,
        // e «non restano» chiede il contrario.
        let n = durataDetta(s, 's');
        if (n && n.rifiuto) return n;
        if (n == null) {
          if (/\bnon\s+rest/.test(s) || !/(sempre|infinit|finch[eé]|resta|non spar|le chiudo|la chiudo)/.test(s)) return null;
          n = 0;
        }
        if (!Number.isFinite(n) || n < 0) return null;
        n = Math.round(n);
        if (n > NOTIF_SEC_MAX) {
          return { rifiuto: `la durata massima è ${NOTIF_SEC_MAX} secondi; con 0 gli avvisi restano finché non li chiudi` };
        }
        return {
          partial: { notifications: { durationSec: n } },
          label: n === 0 ? 'Avvisi → restano finché non li chiudi' : `Durata degli avvisi → ${n} s`,
        };
      },
    },
    {
      scrive: ['notifications.soundEnabled', 'notifications.sound'],
      aiuto: 'true | false | "standard" | "delicata" | "urgente" | "carillon" | "campanello" (suono degli avvisi della barra; un tono lo accende con quel tono; acceso col volume a zero lo riporta udibile)',
      costo: 1,
      keys: ['suono_notifiche', 'suono notifiche', 'suono delle notifiche', 'suono notifica', 'suono della notifica',
        'suono avvisi', 'suono degli avvisi', 'tono notifiche', 'notifications.sound'],
      // Un sì/no lo accende o lo spegne; un tono lo accende con quel tono.
      build(v, attuali) {
        const tone = tonoDa(v);
        const b = tone ? true : parsePrefBool(v);
        if (b === null) return null;
        const n = attuali && attuali.notifications;
        const alza = b ? volumeUdibile(n && n.soundVolume, 'notifications.soundVolume') : null;
        const notifications = { soundEnabled: b, ...(tone ? { sound: tone } : {}), ...(alza ? { soundVolume: alza.volume } : {}) };
        const cosa = tone ? TONI_ETICHETTE[tone] : (b ? 'acceso' : 'spento');
        return { partial: { notifications }, label: `Suono degli avvisi → ${cosa}${alza ? alza.frase : ''}`, ...(alza ? { partenza: alza.partenza } : {}) };
      },
    },
    // Il suono degli avvisi nasce spento: un volume sopra zero senza accenderlo prometterebbe un suono che non si sente.
    {
      scrive: ['notifications.soundVolume'],
      aiuto: 'numero 0-100 (volume del suono degli avvisi)',
      keys: ['volume_notifiche', 'volume notifiche', 'volume delle notifiche', 'volume notifica',
        'volume del suono delle notifiche', 'notification volume'],
      costo: 1,
      build(v) {
        const vol = parseVolume(v);
        if (vol === null) return null;
        const notifications = vol > 0 ? { soundVolume: vol, soundEnabled: true } : { soundVolume: vol };
        return { partial: { notifications }, label: `Volume delle notifiche → ${vol}%` };
      },
    },
    // #1289 — conferme brevi e avvisi con un pulsante: una durata propria, o di nuovo in proporzione agli avvisi.
    setterDurataPropria('breviSec', 'delle conferme brevi (come «Copiato»)', 'Conferme brevi',
      ['durata_conferme_brevi', 'durata conferme brevi', 'durata delle conferme brevi', 'conferme brevi', 'durata conferme',
        'durata delle conferme', 'durata copiato', 'notifications.brevisec']),
    setterDurataPropria('pulsanteSec', 'degli avvisi con un pulsante (come «Annulla»)', 'Avvisi con un pulsante',
      ['durata_avvisi_con_pulsante', 'durata avvisi con pulsante', 'durata degli avvisi con un pulsante', 'avvisi con un pulsante',
        'avvisi con pulsante', 'durata annulla', 'notifications.pulsantesec']),
    // #1267 — la suoneria si calma da sola: quanto suona, e per quanto poi un bip al minuto.
    setterDurataSuoneria('minuti', 'quanto suona la suoneria di timer e sveglie prima di passare ai bip',
      ['durata_suoneria', 'durata suoneria', 'durata della suoneria', 'minuti di suoneria', 'quanto suona la suoneria',
        'quanto suona la sveglia', 'suoneriadurata.minuti'],
      (n) => `Suoneria di timer e sveglie → ${cifre(n)} min`),
    setterDurataSuoneria('bipMinuti', 'dopo la suoneria, per quanto un bip al minuto ricorda timer e sveglie non fermati; 0 = niente bip',
      ['durata_bip', 'durata bip', 'durata dei bip', 'minuti di bip', 'bip della suoneria', 'bip della sveglia', 'bip dopo la suoneria',
        'suoneriadurata.bipminuti'],
      (n) => (n ? `Bip dopo la suoneria → ${cifre(n)} min` : 'Bip dopo la suoneria → niente')),

    // ── Anteprima delle schede (#430) — reversibile, innocua → costo 1 ──
    {
      scrive: ['tabPreview.enabled', 'tabPreview.size'],
      aiuto: 'true | false | "piccola" | "media" | "grande" (carta con l\'anteprima di una scheda al passaggio del mouse sulla barra)',
      costo: 1,
      keys: ['anteprima_schede', 'anteprima delle schede', 'anteprima schede', 'anteprima delle tab', 'anteprima tab', 'tabpreview'],
      // In fondo all'elenco: una chiave vaga («tab», «schede») resta di chi la prendeva prima.
      // Un sì/no la accende o la spegne; una misura la accende a quella misura.
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const MISURE = { piccola: 'piccola', piccole: 'piccola', 'più piccola': 'piccola', small: 'piccola',
          media: 'media', normale: 'media', medie: 'media', medium: 'media',
          grande: 'grande', grandi: 'grande', 'più grande': 'grande', large: 'grande' };
        if (MISURE[s]) {
          const size = MISURE[s];
          return { partial: { tabPreview: { enabled: true, size } }, label: `Anteprima delle schede → ${size}` };
        }
        // «300 ms», «mezzo secondo» detti alla voce generale sono l'attesa, non un sì/no («0» la spegnerebbe).
        if (/\d/.test(s) && /\bms\b|millisecond|\bs(ec|econd[oi])?\b/.test(s)) return ritardoAnteprima(v);
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { tabPreview: { enabled: b } }, label: `Anteprima delle schede → ${b ? 'accesa' : 'spenta'}` };
      },
    },
    {
      scrive: ['tabPreview.ritardoMs'],
      costo: 1,
      aiuto: 'millisecondi 0-3000 (quanto aspetta la prima carta d\'anteprima di una scheda prima di comparire; 0 = subito)',
      keys: ['ritardo_anteprima', 'ritardo anteprima', 'ritardo dell\'anteprima', 'ritardo anteprima delle schede',
        'ritardo dell\'anteprima delle schede', 'attesa anteprima', 'attesa dell\'anteprima', 'attesa anteprima delle schede',
        'attesa dell\'anteprima delle schede', 'attesa della carta dell\'anteprima', 'tabpreview delay'],
      build: (v) => ritardoAnteprima(v),
    },

    // ── Control+Tab (#2376) — reversibile, innocua → costo 1 ──
    {
      scrive: ['ctrlTab.modo'],
      costo: 1,
      aiuto: '"recenti" (Control e Tab tornano alla scheda usata prima; tenendo Control si sceglie fra le recenti, come Alt e Tab nel sistema) | "barra" (la scheda dopo nella barra, come Control e PagGiù) | "spento" (il tasto resta ai siti)',
      keys: ['ctrl_tab', 'ctrl+tab', 'ctrl tab', 'ctrltab', 'ctrltab.modo', 'control+tab', 'control tab', 'tasto per cambiare scheda',
        'cambio scheda da tastiera', 'scorciatoia per cambiare scheda'],
      build: (v) => modoCtrlTab(v),
    },
    {
      scrive: ['ctrlTab.elencoMs'],
      costo: 1,
      aiuto: 'millisecondi 0-2000 (quanto tenere premuto Control dopo il primo Tab perché compaia l\'elenco delle schede recenti; al secondo Tab compare subito)',
      keys: ['attesa_elenco_recenti', 'attesa elenco recenti', 'attesa dell\'elenco delle schede recenti', 'ritardo elenco recenti',
        'ctrltab.elencoms', 'attesa ctrl tab', 'ritardo ctrl tab'],
      build: (v) => attesaElencoRecenti(v),
    },

    // ── #949: le voci che mancavano. In fondo, così una chiave vaga resta di chi la prendeva prima ──
    ...PARAMETRI_COLORE_TAB.map(parametroColoreTab),
    interruttore({
      keys: ['blocco_pubblicita', 'blocco pubblicità', 'blocco pubblicita', 'blocco della pubblicità', 'blocco delle pubblicità',
        'blocca pubblicità', 'blocca la pubblicità', 'blocca pubblicità e tracker', 'blocco pubblicità e tracker', 'adblock',
        'ad block', 'ad-block', 'blocco annunci', 'blocco tracker', 'blocca tracker'],
      percorso: 'security.adblock.enabled',
      nome: 'Blocco di pubblicità e tracker',
      aiuto: 'true | false (blocca pubblicità e tracker con le liste pubbliche; attivo di serie)',
      risk: 'Controlla il blocco delle pubblicità e dei tracker: le richieste verso i domini delle liste pubbliche '
        + 'si fermano prima di partire. Spegnerlo fa caricare annunci e script che seguono cosa fai da un sito all’altro.',
    }),
    interruttore({
      keys: ['blocco_siti', 'blocco siti', 'blocco dei siti', 'blocca siti', 'blocco siti in blacklist', 'blacklist attiva'],
      percorso: 'security.siteBlock.enabled',
      nome: 'Blocco dei siti in blacklist',
      aiuto: 'true | false (i siti in blacklist non si aprono finché l\'utente non sceglie «Apri comunque»)',
      risk: 'Controlla il blocco dei siti in blacklist: un sito in elenco non si apre da nessuna strada finché non '
        + 'scegli «Apri comunque». Spegnerlo fa aprire anche i siti che hai messo in elenco.',
    }),
    interruttore({
      keys: ['liste_pubbliche_blocco', 'liste pubbliche', 'liste pubbliche come blacklist', 'usa le liste pubbliche'],
      percorso: 'security.siteBlock.useAdblockLists',
      sotto: 'bloccoSiti',
      nome: 'Liste pubbliche come blacklist',
      stati: ['in uso', 'spente'],
      aiuto: 'true | false (tratta come bloccati anche i siti di pubblicità e tracciamento delle liste pubbliche)',
      risk: 'Decide se Filo tratta come bloccati anche i siti di pubblicità e tracciamento delle liste pubbliche, oltre '
        + 'a quelli che hai messo tu. Spegnerlo lascia aprire quei siti.',
    }),
    interruttore({
      keys: ['controlli_rete_siti', 'controlli di rete', 'controlli rete', 'età del dominio', 'eta del dominio'],
      percorso: 'security.safeBrowse.networkSignals',
      sotto: 'sitiPericolosi',
      nome: 'Controlli di rete sui siti',
      stati: ['attivi', 'spenti'],
      aiuto: 'true | false (chiede a servizi pubblici l\'età del dominio e del certificato, per riconoscere le truffe)',
      risk: 'Quando un sito ha già un indizio sospetto, Filo ne manda il nome a due servizi pubblici (rdap.org e crt.sh) '
        + 'per sapere da quanto esistono il dominio e il suo certificato: un sito nato da pochi giorni è un forte segnale '
        + 'di truffa. Spenti, quel nome non esce dal computer, ma l’avviso su un sito appena nato per ingannarti diventa meno probabile.',
    }),
    interruttore({
      keys: ['giudizio_ai_siti', 'giudizio ai', 'giudizio ai sui siti', 'giudizio ai sui casi sospetti'],
      percorso: 'security.safeBrowse.llmJudge',
      sotto: 'sitiPericolosi',
      nome: 'Giudizio AI sui siti sospetti',
      aiuto: 'true | false (un modello valuta gli indizi di identità di un sito rimasto dubbio)',
      risk: 'Quando un sito resta dubbio, Filo ne manda il nome e gli indizi (età, certificato, da dove arriva il link, '
        + 'se chiede password o pagamento) al modello AI scelto per il giudizio dei siti, mai il testo della pagina. '
        + 'Spento, niente esce dal computer, ma un sito sospetto può aprirsi senza avviso.',
    }),
    interruttore({
      keys: ['link_sospetti_isolati', 'finestra isolata', 'link sospetti', 'apri i link sospetti in una finestra isolata',
        'link accorciati', 'destinazione dei link accorciati'],
      percorso: 'security.safeBrowse.sandbox',
      nome: 'Link accorciati in una finestra isolata',
      stati: ['sì', 'no'],
      aiuto: 'true | false (puntatore fermo su un link accorciato: Filo lo apre in una finestra nascosta per scoprire la destinazione prima del clic)',
      risk: 'Controlla la finestra nascosta e isolata in cui Filo apre un link accorciato su cui tieni fermo il puntatore, '
        + 'per scoprire la destinazione prima del clic. Spenta, Filo cerca ancora il link nella lista nera, ma dove porta '
        + 'lo scopre solo quando lo apri.',
    }),
    interruttore({
      keys: ['segnalazione_automatica', 'segnalazione automatica', 'segnalazione automatica dei problemi', 'segnalazioni automatiche', 'feedback automatico'],
      percorso: 'security.autoFeedback',
      spentoAllenta: false,
      nome: 'Segnalazione automatica dei problemi',
      stati: ['attiva', 'disattivata'],
      aiuto: 'true | false (segnala in forma anonima a chi sviluppa Filo quando non riesce a fare una cosa)',
      risk: 'Decide se Filo manda da solo una segnalazione anonima e generica a chi lo sviluppa quando non riesce a fare '
        + 'una cosa: mai indirizzi né testi delle conversazioni.',
    }),
    interruttore({
      keys: ['contatori', 'contatori anonimi', 'contatori d\'uso', 'contatori giornalieri', 'statistiche d\'uso',
        'statistiche anonime', 'telemetria', 'dati d\'uso anonimi', 'contatori.attivi'],
      percorso: 'contatori.attivi',
      spentoAllenta: false,
      nome: 'Contatori anonimi d\'uso',
      stati: ['accesi', 'spenti'],
      aiuto: 'true | false (ogni ora manda a chi sviluppa Filo solo numeri e nomi da elenchi fissi: usi e attese di funzioni '
        + 'e azioni, impostazioni cambiate, ricerche nei pannelli, proposte del correttore, conferme, annulli, errori visti, '
        + 'scelte dell\'intervista, tempi di risposta di ogni clic e di ogni apertura nelle parti di Filo col nome del pezzo '
        + 'dato dal codice, memoria e processori del computer in fasce; spenti, non si conta niente e non parte niente, '
        + 'nemmeno lo spegnimento)',
      risk: 'Decide se Filo manda ogni ora a chi lo sviluppa dei numeri senza contenuto (usi e attese di funzioni e azioni, '
        + 'impostazioni cambiate, ricerche nei pannelli, correttore, conferme, annulli, errori visti, intervista, tempi di '
        + 'risposta per pezzo di Filo con memoria e processori del computer in fasce, versione e sistema), con uno pseudonimo '
        + 'che cambia ogni mese: mai testi, indirizzi, titoli, nomi di file o parole, e niente di quello che c\'è dentro una pagina web.',
    }),
    elenco({
      keys: ['siti_bloccati', 'siti bloccati', 'blacklist', 'domini in blacklist', 'elenco dei siti bloccati', 'lista dei siti bloccati'],
      percorso: 'security.siteBlock.blacklist',
      allentaSe: 'togli',
      sotto: 'bloccoSiti',
      nome: 'Siti bloccati',
      aiuto: 'siti che Filo non apre',
      risk: 'Cambia l’elenco dei siti che Filo non apre. Un sito tolto si riapre da ogni strada; uno aggiunto non si apre '
        + 'più finché non scegli «Apri comunque».',
    }),
    elenco({
      keys: ['pubblicita_consentita', 'pubblicità consentita', 'siti dove la pubblicità passa', 'eccezioni della pubblicità',
        'eccezioni pubblicità', 'consenti la pubblicità', 'pubblicità su questo sito'],
      percorso: 'security.adblock.eccezioni',
      allentaSe: 'aggiungi',
      sotto: 'pubblicita',
      nome: 'Siti dove la pubblicità passa',
      aiuto: 'siti dove il blocco di pubblicità e tracker non vale; gli altri restano bloccati',
      risk: 'Cambia i siti dove Filo lascia passare pubblicità e tracker. Su un sito aggiunto annunci e script che seguono '
        + 'cosa fai si caricano; uno tolto torna bloccato.',
    }),
    elenco({
      keys: ['finestre_consentite', 'finestre consentite', 'popup consentiti', 'siti che possono aprire finestre',
        'consenti i popup', 'consenti popup', 'popup su questo sito'],
      percorso: 'security.popupConsentiti',
      allentaSe: 'aggiungi',
      sotto: 'popup',
      nome: 'Siti che possono aprire finestre',
      aiuto: 'siti dove il blocco dei popup non vale, anche per le loro pubblicità; sugli altri resta',
      risk: 'Cambia i siti che possono aprire finestre da soli, comprese le loro pubblicità. Uno tolto torna a mostrare '
        + 'l’avviso del popup bloccato.',
    }),
    riquadriNascostiDallaChat(),
    categorieBloccate(),
    interruttore({
      keys: ['categorie_pagine', 'riconosci le pagine delle categorie', 'riconoscimento delle pagine', 'pagine sconosciute',
        'riconosci le pagine sconosciute', 'controlla le pagine sconosciute'],
      percorso: 'security.siteBlock.categoriePagine',
      nome: 'Riconoscimento delle pagine delle categorie bloccate',
      stati: ['acceso', 'spento'],
      aiuto: 'true | false (con una categoria bloccata accesa, un modello guarda indirizzo e inizio delle pagine che nessun '
        + 'elenco conosce e le ferma se sono di quella categoria; la stima del costo col modello scelto sta accanto alla voce, in Sicurezza)',
      risk: 'Decide se Filo manda indirizzo e inizio delle pagine che nessun elenco conosce al modello scelto per riconoscerle. '
        + 'Spento, niente esce dal computer, ma i popup e le pagine di una categoria bloccata che mancano dagli elenchi si aprono.',
    }),
    elenco({
      keys: ['siti_fidati_programmi', 'siti fidati per i programmi', 'siti fidati programmi', 'siti fidati download'],
      percorso: 'security.downloads.trustedSites',
      allentaSe: 'aggiungi',
      nome: 'Siti fidati per i programmi',
      aiuto: 'siti da cui un programma scende senza chiedere',
      risk: 'Cambia i siti da cui un programma scaricato non chiede conferma: da un sito in elenco un programma scende '
        + 'e si apre senza domande.',
    }),
    // #575 — li annota Filo dopo un acquisto confermato; l'utente li vede e li toglie da qui.
    elenco({
      keys: ['venditori_usati', 'venditori già usati', 'siti dove ho comprato', 'negozi dove ho comprato', 'venditori usati'],
      percorso: 'acquistiPagina.venditori',
      allentaSe: 'aggiungi',
      nome: 'Siti dove hai già comprato con Filo',
      aiuto: 'siti dove hai già comprato con Filo: lo scontrino di un acquisto dice se il venditore è fra questi',
      risk: 'Cambia i siti che lo scontrino di un acquisto segna come venditore già usato.',
    }),
    elenco({
      keys: ['siti_fidati_cookie', 'siti fidati cookie', 'siti fidati per i cookie', 'tieni l\'accesso', 'tieni l\'accesso su',
        'tieni l\'accesso qui', 'non tenere l\'accesso', 'siti dove l\'accesso resta', 'resta connesso', 'resta connessa',
        'siti dove resto connesso', 'siti dove resto connessa', 'siti connessi', 'resta connesso su', 'resta connessa su',
        'resta connesso qui', 'non restare connesso', 'non restare connessa'],
      percorso: 'security.cookies.trustedSites',
      allentaSe: 'aggiungi',
      nome: 'Siti fidati dove Filo tiene l’accesso',
      aiuto: 'siti dove l’accesso resta anche con la privacy massima dei cookie, e i cui contenuti incorporati in '
        + 'Automatico tengono i cookie: «tieni l’accesso su X» o «resta connesso su X» è aggiungi X, «togli X dai siti '
        + 'connessi» è togli X',
      risk: 'Cambia i siti che fanno eccezione alla privacy massima dei cookie: lì i dati restano fra una visita e '
        + 'l’altra, così l’accesso resta, e il sito ti riconosce.',
    }),
    elenco({
      keys: ['siti_con_banner', 'siti con banner', 'banner visibili', 'siti dove vedo i banner', 'mostra i banner dei cookie',
        'rivedi il banner dei cookie', 'mostra il banner dei cookie', 'rifiuta i cookie in automatico qui'],
      percorso: 'security.cookies.bannerSites',
      allentaSe: 'aggiungi',
      nome: 'Siti dove vedi i banner dei cookie',
      aiuto: 'siti dove Filo non rifiuta i banner dei cookie e li lascia vedere. Per il sito aperto: «questo sito» (la scheda '
        + 'web davanti): «fammi rivedere il banner qui» è aggiungi questo sito, «torna a rifiutarli qui» è togli questo sito; '
        + 'la pagina si ricarica da sola. Per un sito solo si usa questo elenco, mai la modalità dei cookie',
      risk: 'Cambia i siti dove Filo lascia i banner dei cookie a te invece di rifiutarli da solo: lì una scelta '
        + 'sbagliata sul banner fa accettare i cookie di tracciamento.',
    }),
    elenco({
      keys: ['siti_con_accesso', 'siti con accesso', 'siti dove ho fatto l\'accesso', 'siti dove sono entrato',
        'siti dove sono entrata', 'siti dove ho un account', 'siti con account'],
      percorso: 'security.cookies.loggedSites',
      allentaSe: 'aggiungi',
      nome: 'Siti dove hai fatto l’accesso',
      aiuto: 'siti dove Filo ha visto un tuo accesso: i loro cookie restano anche nei contenuti incorporati altrove',
      risk: 'Cambia i siti i cui contenuti incorporati in altre pagine tengono i loro cookie: togliere un sito da qui '
        + 'fa durare i suoi cookie solo per la visita, aggiungerlo glieli fa tenere come a un sito dove hai fatto l’accesso.',
    }),
    elenco({
      keys: ['contenuti_incorporati_cookie', 'cookie dei contenuti incorporati', 'cookie dei riquadri', 'riquadri con i cookie', 'cookie riattivati'],
      percorso: 'security.cookies.embedSites',
      allentaSe: 'aggiungi',
      nome: 'Contenuti incorporati con i cookie riattivati',
      aiuto: 'servizi (post, video, mappe) a cui hai riattivato i cookie quando i loro contenuti dentro altri siti non si vedevano',
      risk: 'Cambia i servizi i cui contenuti incorporati in altre pagine tengono i loro cookie: aggiungerne uno lo lascia '
        + 'ricordare di te fra una visita e l’altra, toglierlo fa durare i suoi cookie solo per la visita.',
    }),
    elencoCartelle(),
    sitiFiloSpento(),
    sitiFidatiAvviso(),
    // #975 — non abbassa niente: cambia quale menu arriva per primo, e l'altro resta a Shift. Costo 1, come un tema.
    {
      ...elenco({
        keys: ['menu_del_sito', 'menu del sito', 'siti col menu del sito', 'menu del sito col tasto destro', 'tasto destro del sito'],
        percorso: 'menuDelSito.siti',
        nome: 'Siti dove il tasto destro apre il menu del sito',
        aiuto: 'siti col loro menu del tasto destro (Google Docs, Figma…) dove il tasto destro apre il menu del sito e quello di Filo '
          + 'resta a Shift + tasto destro; per un sito aperto: il suo nome come in TAB APERTE, o «questo sito» (la scheda web davanti)',
        risk: 'Cambia su quali siti il tasto destro apre il menu del sito invece di quello di Filo; '
          + 'il menu di Filo resta a Shift + tasto destro.',
      }),
      costo: 1,
    },
    // #2096 — i dispositivi Bluetooth in cima all'elenco della home, per indirizzo. Metterne uno detto per nome lo fa
    // BLUETOOTH con `preferito`, che trova l'indirizzo vero: qui si tolgono, si svuotano o si scrivono gli indirizzi.
    {
      keys: ['bluetooth_preferiti', 'dispositivi bluetooth preferiti', 'preferiti bluetooth'],
      scrive: ['bluetoothPreferiti'],
      aiuto: '"togli <indirizzi>" | "aggiungi <indirizzi>" | "solo <indirizzi>" | "svuota" (indirizzi Bluetooth in qualunque forma, '
        + 'con o senza separatori, separati da virgole; per metterne uno detto per nome usa computer(bluetooth) con dispositivo e preferito)',
      costo: 1,
      risk: 'Cambia quali dispositivi Bluetooth stanno in cima all\'elenco della home.',
      build(v) {
        // Si salva nella forma dell'elenco dei dispositivi di questo sistema, l'unica che i preferiti confrontano: la regola
        // la tiene src/main/services/comandiSistema.js (normalizzaIndirizzo).
        if (!global.SN_COMANDI_SISTEMA && typeof require === 'function') {
          try { require('../main/services/comandiSistema.js'); } catch (_) {}
        }
        const N = global.SN_COMANDI_SISTEMA && global.SN_COMANDI_SISTEMA.normalizzaIndirizzo;
        const indirizzo = (p) => (N ? N(String(p).trim()) : null);
        const s = String(v == null ? '' : v).trim();
        const pezzi = s.replace(/^(aggiungi|togli|solo)\s+/i, '').split(/\s*,\s*|\s+e\s+/).filter(Boolean);
        if (!SVUOTA.test(s) && pezzi.some((p) => !indirizzo(p))) {
          return { rifiuto: 'qui vanno gli indirizzi Bluetooth (come 00:11:22:33:44:55): un dispositivo detto per nome si mette fra i preferiti con computer(bluetooth)' };
        }
        const o = opElenco(v, null, indirizzo);
        if (!o || o.rifiuto) return o;
        const nome = 'Dispositivi Bluetooth preferiti';
        const lista = o.voci.join(', ');
        const label = o.op === 'aggiungi' ? `${nome} → aggiungi ${lista}` : o.op === 'togli' ? `${nome} → togli ${lista}`
          : (o.voci.length ? `${nome} → solo ${lista}` : `${nome} → svuota l'elenco`);
        return { partial: { bluetoothPreferiti: o.voci }, label, elenco: { percorso: 'bluetoothPreferiti', op: o.op, voci: o.voci, nome } };
      },
    },

    // ── Microfono delle chat — reversibile, innocuo → costo 1 ──
    {
      scrive: ['dictation.autoSend'],
      aiuto: '"invia da solo" | "lascia il testo da correggere" (col tasto microfono delle chat: finito di parlare la richiesta parte da sola dopo un attimo per annullare, oppure il testo resta nella casella)',
      costo: 1,
      keys: ['invio_vocale', 'invio vocale', 'invio della dettatura', 'invio dettatura', 'microfono delle chat',
        'microfono chat', 'dictation.autosend'],
      // Le parole delle due scelte di Preferenze valgono quanto un sì/no; un «non» le rovescia.
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const nega = /\b(non|mai)\b/.test(s);
        let b;
        if (/(da sol|automatic|subito|appena finisco)/.test(s)) b = !nega;
        else if (/(lascia|corregg|a mano|manual|rilegg|controll)/.test(s)) b = nega;
        else b = parsePrefBool(v);
        if (b === null) return null;
        return {
          partial: { dictation: { autoSend: b } },
          label: `Microfono delle chat → ${b ? 'invia da solo' : 'lascia il testo da correggere'}`,
        };
      },
    },
    {
      scrive: ['dictation.silenceSec'],
      aiuto: 'secondi 1-8 (quanto silenzio chiude l\'ascolto del microfono delle chat; di più per chi si ferma a pensare)',
      costo: 1,
      keys: ['pausa_microfono', 'pausa microfono', 'pausa del microfono', 'silenzio microfono', 'dictation.silencesec'],
      build(v) {
        const n = durataDetta(v, 's');
        if (n == null || n.rifiuto) return n;
        const { silenceSec } = global.SN_CONST.dictationTimes({ silenceSec: n });
        return { partial: { dictation: { silenceSec } }, label: `Pausa che chiude il microfono → ${String(silenceSec).replace('.', ',')} s` };
      },
    },
    {
      scrive: ['dictation.cancelSec'],
      aiuto: 'secondi 0-10 (l\'attimo per annullare prima che la richiesta detta parta da sola; 0 = parte subito)',
      costo: 1,
      keys: ['attesa_invio_vocale', 'attesa invio vocale', 'tempo per annullare', 'annulla invio vocale', 'dictation.cancelsec'],
      build(v) {
        const n = durataDetta(v, 's');
        if (n == null || n.rifiuto) return n;
        const { cancelSec } = global.SN_CONST.dictationTimes({ cancelSec: n });
        return { partial: { dictation: { cancelSec } }, label: `Tempo per annullare l'invio vocale → ${String(cancelSec).replace('.', ',')} s` };
      },
    },
    {
      scrive: ['dictation.ripulisci'],
      aiuto: 'true | false (ogni frase dettata, nei campi delle pagine e nelle chat, passa da un modello che toglie esitazioni e ripetizioni, scrive giusti i nomi che conosci e adatta la forma al campo; spenta, entra com\'è trascritta)',
      costo: 1,
      keys: ['ripulisci_dettatura', 'ripulisci la dettatura', 'dettatura pulita', 'pulizia dettatura', 'ripulitura dettatura',
        'dictation.ripulisci'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { dictation: { ripulisci: b } }, label: `Dettatura ripulita → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    // ── #868: quanto filo la chat ha davanti (vince il minore dei due tetti) ──
    {
      scrive: ['contestoFilo.giorni'],
      aiuto: 'giorni 0,5-365, o "predefinito" (quanti giorni di conversazioni, da tutte le schede, la chat ha davanti a ogni messaggio)',
      keys: ['giorni_ricordati', 'giorni ricordati', 'giorni di memoria della chat', 'giorni di conversazione', 'giorni del contesto',
        'memoria della chat in giorni', 'contestofilo.giorni'],
      costo: 2,
      risk: 'Più giorni: Filo ricorda più conversazioni senza cercarle, ma ogni messaggio costa di più e la risposta può arrivare più tardi. Meno giorni: costa meno, e il resto lo ritrova cercando.',
      build(v) {
        if (predefinito(v)) return { partial: { contestoFilo: { giorni: null } }, label: 'Giorni di conversazioni che la chat ricorda → come i predefiniti' };
        const n = durataDetta(v, 'g');
        if (n == null || n.rifiuto) return n;
        const giorni = contestoFilo().numeroIn(n, contestoFilo().LIMITI.giorni);
        return { partial: { contestoFilo: { giorni } }, label: `Giorni di conversazioni che la chat ricorda → ${String(giorni).replace('.', ',')}` };
      },
    },
    {
      scrive: ['contestoFilo.token'],
      aiuto: () => `token ${limitiDelTetto('token')}, o "predefinito" (il tetto in token di quello che la chat ha davanti; vince il minore fra questo e i giorni)`,
      keys: ['token_ricordati', 'token ricordati', 'tetto del contesto', 'tetto di token', 'token del contesto', 'contestofilo.token'],
      costo: 2,
      risk: 'Un tetto più alto fa ricordare più conversazioni a ogni messaggio, e ogni messaggio costa di più; uno più basso costa meno e ricorda meno senza cercare.',
      build: cambioDelTetto('token', 'Tetto in token della chat'),
    },
    {
      scrive: ['contestoFilo.soglia'],
      aiuto: () => `token ${limitiDelTetto('soglia')}, o "predefinito" (oltre questa misura la chat riassume la parte più vecchia della conversazione prima di rispondere)`,
      keys: ['soglia_compattazione', 'soglia di compattazione', 'soglia della compattazione', 'compattazione della chat', 'contestofilo.soglia'],
      costo: 2,
      risk: 'Una soglia più bassa riassume più spesso (più chiamate, e ogni tanto una risposta aspetta qualche secondo); una più alta manda richieste più grosse, e sopra i 100.000 token Haiku costa cinque volte tanto.',
      build: cambioDelTetto('soglia', 'Soglia di compattazione della chat'),
    },
    {
      scrive: ['contestoFilo.esito'],
      aiuto: () => `token ${limitiDelTetto('esito')}, o "predefinito" (oltre questa misura l'esito di un'azione arriva al modello a pagine, e lui legge il seguito se gli serve)`,
      keys: ['tetto_esito', 'tetto di un esito', 'tetto degli esiti', 'lunghezza massima di un esito', 'esiti a pagine', 'contestofilo.esito'],
      costo: 2,
      risk: 'Un tetto più alto fa leggere a Filo documenti e pagine lunghe in un colpo, e ogni messaggio dopo costa di più finché restano nella conversazione; uno più basso li legge a pagine, con qualche passo in più.',
      build: cambioDelTetto('esito', 'Tetto di un esito della chat'),
    },
    {
      scrive: ['contestoFilo.budget'],
      aiuto: () => `token ${limitiDelTetto('budget')}, o "predefinito" (i token che le richieste di un messaggio possono mandare in tutto: oltre, Filo si ferma e lo dice, con «Continua»)`,
      keys: ['budget_messaggio', 'budget di un messaggio', 'budget del turno', 'budget in token', 'passi di un messaggio', 'contestofilo.budget'],
      costo: 2,
      risk: 'Un budget più alto lascia lavorare Filo più a lungo su un compito, e un messaggio che gira a vuoto costa di più prima di fermarsi; uno più basso lo ferma prima, e i compiti lunghi chiedono «Continua».',
      build: cambioDelTetto('budget', 'Budget in token di un messaggio della chat'),
    },
    // ── #1565: le memorie che vanno a ogni messaggio ──
    {
      scrive: ['contestoFilo.memoria'],
      aiuto: () => `token ${limitiDelTetto('memoria')}, o "predefinito" (quanto possono essere lunghi insieme chi è l'utente e le preferenze, che vanno a ogni messaggio: oltre, Filo sposta i dettagli in memorie per argomento)`,
      keys: ['tetto_memoria', 'tetto della memoria', 'tetto di chi sei e preferenze', 'memoria a ogni messaggio', 'contestofilo.memoria'],
      costo: 2,
      risk: 'Un tetto più alto tiene più dettagli davanti a ogni messaggio, e ogni messaggio costa un po\' di più; uno più basso li sposta prima nelle memorie per argomento, che Filo legge quando gli servono.',
      build: cambioDelTetto('memoria', 'Tetto di chi sei e preferenze'),
    },
    {
      scrive: ['contestoFilo.indice'],
      aiuto: () => `token ${limitiDelTetto('indice')}, o "predefinito" (l'indice delle memorie per argomento, un titolo e una frase ciascuna, che va a ogni messaggio: oltre, restano i titoli e Filo unisce gli argomenti simili)`,
      keys: ['tetto_indice', 'tetto dell\'indice', 'indice delle memorie', 'tetto delle memorie per argomento', 'contestofilo.indice'],
      costo: 2,
      risk: 'Un indice più lungo fa vedere a Filo più argomenti con la loro frase a ogni messaggio, e ogni messaggio costa un po\' di più; uno più corto unisce prima gli argomenti.',
      build: cambioDelTetto('indice', 'Tetto dell\'indice delle memorie'),
    },
    {
      scrive: ['contestoFilo.cache'],
      aiuto: '"5 minuti", "un\'ora" o "predefinito" (quanto il modello tiene da parte le istruzioni fisse della chat; vale coi modelli Anthropic)',
      keys: ['durata_cache', 'durata della cache', 'cache della chat', 'durata della cache della chat', 'cache del prompt', 'contestofilo.cache'],
      costo: 2,
      risk: 'Un\'ora: metterle da parte costa il doppio, ma le rilegge a prezzo basso anche chi scrive un messaggio ogni tanto. Cinque minuti: metterle da parte costa meno, e dopo una pausa più lunga si ripagano per intero.',
      build(v) {
        if (predefinito(v)) return { partial: { contestoFilo: { cache: null } }, label: 'Durata della cache della chat → come i predefiniti' };
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const cache = contestoFilo().durataIn(s)
          || (/\b(1|un|una)\s*(h|or[ae])\b|un'ora|\b60\s*(m|min)/.test(s) ? '1h' : null)
          || (/\b5\s*(m|min|minuti)?\b|cinque\s*minuti/.test(s) ? '5m' : null);
        if (!cache) return null;
        return { partial: { contestoFilo: { cache } }, label: `Durata della cache della chat → ${cache === '1h' ? 'un\'ora' : '5 minuti'}` };
      },
    },
    // ── #1097.3: quanto può essere lunga una risposta, per famiglia di funzioni ──
    setterLunghezza('conversazioni', 'la chat e le conversazioni', ['lunghezza_risposte_chat', 'lunghezza delle risposte della chat',
      'risposte della chat', 'tetto delle risposte della chat', 'lunghezzarisposte.conversazioni']),
    setterLunghezza('testi', 'traduzioni, riscritture e riassunti', ['lunghezza_risposte_testi', 'lunghezza delle traduzioni',
      'lunghezza dei riassunti', 'tetto delle traduzioni', 'lunghezzarisposte.testi']),
    setterLunghezza('brevi', 'le risposte brevi (spiegazioni, titoli, correttore)', ['lunghezza_risposte_brevi', 'lunghezza delle spiegazioni',
      'tetto delle risposte brevi', 'lunghezzarisposte.brevi']),
    // ── #3178: quanto deve essere sicura la corsia veloce della chat per agire da sola ──
    {
      scrive: ['corsiaVeloce.soglia'],
      aiuto: 'fra 50% e 100%, o "predefinito" (sopra questa sicurezza la corsia veloce esegue il comando senza aspettare il modello della chat)',
      keys: ['soglia_corsia_veloce', 'soglia della corsia veloce', 'sicurezza della corsia veloce', 'corsia veloce', 'corsiaveloce.soglia'],
      costo: 2,
      risk: 'Una soglia più alta fa agire la corsia meno spesso ma quasi mai a torto; una più bassa la fa agire più spesso, anche su comandi capiti male. Il costo e i tempi non cambiano.',
      build(v) {
        const nome = 'Sicurezza che serve alla corsia veloce della chat';
        if (predefinito(v)) return { partial: { corsiaVeloce: { soglia: null } }, label: `${nome} → come i predefiniti` };
        if (!global.SN_CORSIA_VELOCE && typeof require === 'function') require('./corsiaVeloce.js');
        const soglia = global.SN_CORSIA_VELOCE.sogliaIn(v);
        if (soglia == null) return null;
        return { partial: { corsiaVeloce: { soglia } }, label: `${nome} → ${Math.round(soglia * 100)}%` };
      },
    },
    // ── #1004: cosa delle pagine va ai modelli senza che l'utente lo chieda ──
    {
      scrive: ['riassuntoSchede.enabled'],
      aiuto: 'true | false (riassunto e indice delle schede chiuse per ritrovarle nel filo della home anche per significato; spento, di una scheda chiusa non va niente ai modelli e la si ritrova per parole)',
      costo: 1,
      keys: ['riassunto_schede_chiuse', 'riassunto delle schede chiuse', 'riassunto schede chiuse', 'riassunti delle schede chiuse',
        'riassunto delle schede', 'riassunto schede', 'riassuntoschede'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { riassuntoSchede: { enabled: b } }, label: `Riassunto delle schede chiuse → ${b ? 'attivo' : 'spento'}` };
      },
    },
    // #1299: le righe delle pagine visitate nel contesto della chat (quelle dell'incognito mai, comunque).
    {
      scrive: ['pagineAlModello.enabled'],
      aiuto: 'true | false (le pagine visitate negli ultimi giorni, raccolte per sito, davanti al modello della chat a ogni messaggio, e quelle della giornata davanti alla riflessione; spento, non le hanno davanti e la chat le ritrova solo se gliele chiedi)',
      costo: 1,
      keys: ['pagine_al_modello', 'manda al modello le pagine visitate', 'pagine visitate al modello', 'pagine visitate nel contesto',
        'pagine visitate nella chat', 'manda le pagine visitate', 'invia le pagine visitate', 'pagine visitate', 'paginealmodello', 'paginealmodello.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { pagineAlModello: { enabled: b } }, label: `Pagine visitate al modello della chat → ${b ? 'mandate' : 'non mandate'}` };
      },
    },
    // ── #818: il pre-calcolo della spiegazione ──
    {
      scrive: ['spiegaAnticipata.enabled'],
      aiuto: 'true | false (prepara la spiegazione appena si seleziona un testo, così al tasto destro è già pronta; spenta, parte solo dal tasto destro e consuma meno la settimana)',
      costo: 1,
      keys: ['spiegazione_anticipata', 'spiegazione anticipata', 'spiega in anticipo', 'prepara la spiegazione',
        'spiegazione alla selezione', 'pre-calcolo delle spiegazioni', 'spieganticipata', 'spiegaanticipata.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { spiegaAnticipata: { enabled: b } }, label: `Spiegazione preparata alla selezione → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    // ── #1985: i link preparati prima del clic (la pressione del tasto resta sempre) ──
    {
      scrive: ['precarico.visibili'],
      aiuto: 'true | false (un modello dice quali link a schermo fanno un\'azione, e gli altri Filo li scarica in anticipo, a schermo e al passaggio del mouse: circa 2 $ al mese; spento, al modello non va niente e un link si scarica solo quando si preme il tasto)',
      costo: 1,
      keys: ['precarico_link_visibili', 'precarico dei link', 'precarica i link', 'precaricamento dei link', 'precarico delle pagine',
        'precarica le pagine', 'link precaricati', 'prefetch', 'precarico.visibili'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { precarico: { visibili: b } }, label: `Link preparati prima del clic → ${b ? 'attivo' : 'spento'}` };
      },
    },
    // ── #3254: le schede che una pagina apre da sé, giudicate prima di comparire ──
    {
      scrive: ['schedePagine.giudizio'],
      aiuto: 'true | false (quando un clic fa aprire alla pagina una scheda di un altro sito, un modello dice se l\'utente la voleva o se è pubblicità, che si chiude con un avviso: circa 0,05 $ al mese; spento, al modello non va niente e la scheda si apre sempre)',
      costo: 1,
      keys: ['schede_pagine_giudizio', 'giudizio delle schede', 'schede aperte dalle pagine', 'schede pubblicitarie', 'schede di pubblicità',
        'pubblicità in una nuova scheda', 'schede che si aprono da sole', 'riconosci le schede pubblicitarie', 'schedePagine.giudizio'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { schedePagine: { giudizio: b } }, label: `Schede pubblicitarie riconosciute da un modello → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['feedbackRilettura.enabled'],
      aiuto: 'true | false (prima che un feedback parta, Filo lo rilegge in cerca di dati sensibili e cose mandate per sbaglio e, se trova qualcosa, lo mostra prima di mandarlo; spenta, il feedback parte com\'è)',
      costo: 1,
      keys: ['rilettura_feedback', 'rilettura del feedback', 'rileggi il feedback', 'controllo del feedback prima dell\'invio',
        'l0', 'feedbackrilettura', 'feedbackrilettura.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { feedbackRilettura: { enabled: b } }, label: `Rilettura del feedback prima dell'invio → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['menuNelloStrato.righeSelezione'],
      aiuto: `righe ${(global.SN_CONST && global.SN_CONST.RIGHE_SELEZIONE_LIMITI || [0, 20]).join('-')} (col tasto destro su un testo selezionato il menu si apre sotto o sopra la selezione, senza coprirla, se il suo bordo sta entro queste righe dal puntatore; più lontano si apre al puntatore; 0 lo apre sempre al puntatore)`,
      costo: 1,
      keys: ['menu_righe_selezione', 'distanza del menu dalla selezione', 'distanza del tasto destro dalla selezione',
        'menu accanto alla selezione', 'righe dalla selezione', 'menunellostrato.righeselezione'],
      build(v) {
        const n = Math.round(parseItalianNumber(String(v == null ? '' : v).trim().replace(/[^0-9.,-]/g, '')));
        if (!Number.isFinite(n)) return null;
        const [min, max] = global.SN_CONST.RIGHE_SELEZIONE_LIMITI;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} righe è fuori dai limiti: da ${cifre(min)} a ${cifre(max)}` };
        return { partial: { menuNelloStrato: { righeSelezione: n } }, label: `Tasto destro su una selezione → entro ${cifre(n)} ${n === 1 ? 'riga' : 'righe'} dal puntatore` };
      },
    },
    {
      scrive: ['aiutoCommenti.enabled'],
      aiuto: 'true | false (su una pagina con dei commenti, come un video di YouTube, l\'Aiuto legge anche quelli già caricati, fuori schermo e risposte aperte comprese; spenta, vede solo la parte visibile e spende un po\' meno)',
      costo: 1,
      keys: ['commenti_aiuto', 'commenti nell\'aiuto', 'aiuto legge i commenti', 'leggi i commenti', 'commenti della pagina',
        'aiutocommenti', 'aiutocommenti.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { aiutoCommenti: { enabled: b } }, label: `L'Aiuto legge i commenti della pagina → ${b ? 'sì' : 'no'}` };
      },
    },
    {
      scrive: ['commentiTutti.modo'],
      aiuto: '"riassunto" | "votati" | "spento" (quando chiedi tutti i commenti di una pagina e sono troppi per leggerli interi: "riassunto" un modello li legge a pezzi e ne dà temi e obiezioni, più i più votati parola per parola; "votati" solo i più votati, e spende meno; "spento" Filo legge solo quelli già caricati)',
      costo: 1,
      keys: ['commenti_tutti', 'tutti i commenti', 'raccolta di tutti i commenti', 'riassunto dei commenti', 'commentitutti.modo'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { RIASSUNTO, VOTATI, SPENTO } = global.SN_CONST.COMMENTI_TUTTI;
        const parole = {
          [RIASSUNTO]: ['riassunto', 'riassunti', 'riassumili', 'di serie', 'predefinito'],
          [VOTATI]: ['votati', 'più votati', 'piu votati', 'i più votati', 'solo i più votati', 'senza riassunto'],
          [SPENTO]: ['spento', 'spenta', 'mai', 'solo quelli caricati'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? RIASSUNTO : SPENTO));
        if (!modo) return null;
        const detto = { [RIASSUNTO]: 'un riassunto di tutti e i più votati', [VOTATI]: 'solo i più votati', [SPENTO]: 'mai' }[modo];
        return { partial: { commentiTutti: { modo } }, label: `Tutti i commenti di una pagina, quando li chiedi → ${detto}` };
      },
    },
    // D61 (#1290): «traduci tutto» o «traduci solo quando apro». Un sì (tradurle) vale «subito», un no «quando le apro»:
    // per questo nessuna chiave nomina una delle due scelte, che rovescerebbe il senso del sì.
    {
      scrive: ['traduzionePagina.nascoste'],
      aiuto: '"subito" | "apertura" (le sezioni chiuse e nascoste di una pagina: "subito" le traduce in sottofondo dopo quel che si vede, così aprendole sono già tradotte; "apertura" le traduce solo quando le apri, da sole appena si vedono, e spende meno)',
      costo: 1,
      keys: ['traduzione_sezioni_nascoste', 'traduzione delle sezioni nascoste', 'traduzione delle sezioni chiuse',
        'tradurre le sezioni chiuse', 'sezioni chiuse da tradurre', 'traduzionepagina.nascoste'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { TRADUCI, RIMANDA } = global.SN_CONST.NASCOSTE_TRADUZIONE;
        const parole = {
          [TRADUCI]: ['subito', 'tutto', 'traduci tutto', 'sempre', 'in sottofondo', 'di serie', 'predefinito'],
          [RIMANDA]: ['apertura', 'aperte', 'quando apro', 'quando le apro', 'solo quando apro', 'traduci solo quando apro',
            'all\'apertura', 'dopo', 'su richiesta'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? TRADUCI : RIMANDA));
        if (!modo) return null;
        return {
          partial: { traduzionePagina: { nascoste: modo } },
          label: `Sezioni chiuse di una pagina → ${modo === TRADUCI ? 'tradotte subito, insieme al resto' : 'tradotte solo quando le apri'}`,
        };
      },
    },
    // #757 — dove si aprono le pagine che Filo legge: coi login dell'utente una pagina di sconosciuti guida un agente
    // che ha le sue credenziali, quindi aprirle «con» allenta.
    {
      scrive: ['letturaPagineAccessi'],
      aiuto: '"senza" | "con" (le pagine che Filo apre per leggerle: "senza" in una finestra usa-e-getta, senza i tuoi accessi ai siti; "con" coi tuoi accessi, così legge anche le pagine riservate a te)',
      costo: 2,
      keys: ['lettura_pagine_accessi', 'accessi nella lettura delle pagine', 'leggere le pagine coi miei accessi',
        'pagine lette coi miei login', 'lettura delle pagine con i login', 'letturapagineaccessi'],
      allenta: (r) => r.partial.letturaPagineAccessi === global.SN_CONST.ACCESSI_LETTURA.CON,
      risk: 'Con i tuoi accessi Filo apre le pagine da leggere coi tuoi login: legge anche quello che è riservato a te, ma una '
        + 'pagina scritta da sconosciuti si trova davanti un assistente con le tue credenziali.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { SENZA, CON } = global.SN_CONST.ACCESSI_LETTURA;
        const parole = {
          [SENZA]: ['senza', 'senza accessi', 'senza login', 'usa e getta', 'di serie', 'predefinito'],
          [CON]: ['con', 'con accessi', 'coi miei accessi', 'con i miei accessi', 'con login', 'coi miei login'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? CON : SENZA));
        if (!modo) return null;
        return {
          partial: { letturaPagineAccessi: modo },
          label: `Pagine che Filo apre per leggerle → ${modo === CON ? 'coi tuoi accessi' : 'senza i tuoi accessi'}`,
        };
      },
    },
    // #2395 — quanto spesso la home chiama i dispositivi Bluetooth abbinati per sapere chi è vicino.
    {
      nascosta: fuoriDaWindows,
      scrive: ['bluetoothSondaggio'],
      aiuto: '"spesso" | "di rado" | "spento" (con la home aperta Filo chiama a turno i dispositivi Bluetooth abbinati per mostrare solo quelli vicini: spesso aggiorna l\'elenco in circa 2 minuti, di rado in circa 8, spento usa l\'ultima volta che il computer li ha visti; nessun costo)',
      costo: 1,
      keys: ['sondaggio_bluetooth', 'controllo dei dispositivi bluetooth vicini', 'dispositivi bluetooth vicini',
        'controlla i dispositivi bluetooth', 'bluetoothsondaggio'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { NORMALE, LENTO, SPENTO } = global.SN_CONST.SONDAGGIO_BT;
        const parole = {
          [NORMALE]: ['spesso', 'normale', 'di serie', 'predefinito', 'sempre'],
          [LENTO]: ['di rado', 'raramente', 'lento', 'meno spesso', 'piano'],
          [SPENTO]: ['spento', 'mai', 'non controllare', 'niente'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? NORMALE : SPENTO));
        if (!modo) return null;
        const detto = { [NORMALE]: 'controllati spesso', [LENTO]: 'controllati di rado', [SPENTO]: 'non controllati' }[modo];
        return { partial: { bluetoothSondaggio: modo }, label: `Dispositivi Bluetooth vicini → ${detto}` };
      },
    },
    // #2398 — lo stesso controllo con la home chiusa: serve ad accorgersi dei dispositivi accesi.
    {
      nascosta: fuoriDaWindows,
      scrive: ['bluetoothSondaggioFuori'],
      aiuto: '"ogni 2 minuti" | "ogni 10 minuti" | "spento" (a home chiusa, per accorgersi dei dispositivi accesi)',
      costo: 1,
      keys: ['sondaggio_bluetooth_fuori', 'dispositivi bluetooth con la home chiusa', 'bluetoothsondaggiofuori'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { NORMALE, LENTO, SPENTO } = global.SN_CONST.SONDAGGIO_BT;
        const parole = {
          [NORMALE]: ['ogni 2 minuti', 'spesso', 'normale', 'di serie', 'predefinito', 'sempre'],
          [LENTO]: ['ogni 10 minuti', 'di rado', 'raramente', 'lento', 'meno spesso'],
          [SPENTO]: ['spento', 'mai', 'non controllare', 'niente'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? NORMALE : SPENTO));
        if (!modo) return null;
        const detto = { [NORMALE]: 'controllati ogni 2 minuti', [LENTO]: 'controllati ogni 10 minuti', [SPENTO]: 'non controllati' }[modo];
        return { partial: { bluetoothSondaggioFuori: modo }, label: `Dispositivi Bluetooth con la home chiusa → ${detto}` };
      },
    },
    // #2398 — cosa fa Filo quando l'utente accende cuffie o casse abbinate (per uno solo: computer(bluetooth), accensione).
    {
      nascosta: fuoriDaWindows,
      scrive: ['bluetoothAccesi'],
      aiuto: '"collega" | "chiedi" | "niente" (cuffie o casse abbinate appena accese; per una sola: computer(bluetooth) con accensione)',
      costo: 1,
      keys: ['bluetooth_acceso', 'dispositivo bluetooth acceso', 'bluetoothaccesi'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { COLLEGA, CHIEDI, NIENTE } = global.SN_CONST.ACCESI_BT;
        const parole = {
          [COLLEGA]: ['collega', 'collegale', 'collegalo', 'da solo', 'automatico', 'di serie', 'predefinito'],
          [CHIEDI]: ['chiedi', 'chiedimelo', 'chiedi prima', 'chiedi sempre', 'domanda'],
          [NIENTE]: ['niente', 'nulla', 'non fare niente', 'mai', 'spento'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? COLLEGA : NIENTE));
        if (!modo) return null;
        return { partial: { bluetoothAccesi: modo }, label: `Dispositivo Bluetooth acceso → ${global.SN_CONST.ACCESI_DETTI[modo]}` };
      },
    },
    // La cronologia degli appunti: se si tiene (#1257) e cosa ci entra (#2557). Una chiave sola, o «solo filo» detto a
    // quella dell'interruttore non varrebbe niente.
    {
      scrive: ['security.cronologiaAppunti', 'appuntiDa'],
      aiuto: 'true | false | "tutti" | "solo filo" (cronologia di ciò che si copia, solo su questo computer, da riproporre in «Incolla»: tenuta o no, anche dagli altri programmi o solo le copie fatte in Filo; spenta non ne aggiunge, e quelle già tenute restano finché non si tolgono con filo(togli_appunti))',
      costo: 2,
      stringe: (r) => dentro(r.partial, 'security.cronologiaAppunti') === false,
      risk: 'Cambia quali copie Filo tiene nella cronologia degli appunti, su questo computer. Con «tutti» ci entra anche il testo copiato negli altri programmi mentre Filo è aperto, comprese le password che il programma non segna come riservate. Spenta, le copie nuove non restano; quelle già tenute sì, finché non le togli.',
      keys: ['cronologia_appunti', 'cronologia appunti', 'cronologia degli appunti', 'tieni la cronologia degli appunti',
        'cronologia incolla', 'cronologia copiati', 'cronologia del copia e incolla', 'cronologia delle copie', 'cronologiaappunti'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { TUTTI, FILO, SPENTA } = global.SN_CONST.APPUNTI_DA;
        const parole = {
          [TUTTI]: ['tutti', 'tutto', 'anche gli altri programmi', 'anche dagli altri programmi', 'altri programmi', 'di serie', 'predefinito'],
          [FILO]: ['filo', 'solo filo', 'solo da filo', 'solo in filo', 'solo le copie fatte in filo'],
          [SPENTA]: ['spenta', 'spento', 'niente', 'nulla', 'mai'],
        };
        const b = parsePrefBool(v);
        const quale = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === false ? SPENTA : null);
        if (!quale && b === null) return null;
        // Spegnerla o riaccenderla lascia com'era la scelta di cosa ci entra.
        const da = quale === TUTTI || quale === FILO ? { appuntiDa: quale } : {};
        return {
          partial: { security: { cronologiaAppunti: quale !== SPENTA }, ...da },
          label: `Cronologia degli appunti → ${quale ? global.SN_CONST.APPUNTI_DETTI[quale] : 'tenuta'}`,
        };
      },
    },
    {
      scrive: ['descriviImmagini.enabled'],
      aiuto: 'true | false (ogni screenshot, intero o di una parte, e ogni immagine copiata da una pagina va intera al modello delle immagini, che ne scrive il nome del file e la riga della cronologia appunti; spenta, l\'immagine non parte e il file si chiama con data e ora. Da una pagina delicata non parte mai)',
      costo: 1,
      keys: ['descrizione_immagini', 'descrizione automatica delle immagini', 'descrivi le immagini', 'descrivi gli screenshot',
        'nome degli screenshot', 'nomi degli screenshot', 'descrizione degli screenshot', 'descrizione delle immagini copiate',
        'descriviimmagini', 'descriviimmagini.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { descriviImmagini: { enabled: b } }, label: `Descrizione di screenshot e immagini copiate → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['creaImmagini.enabled'],
      aiuto: 'true | false (Filo disegna in chat le immagini che l\'utente chiede di creare: la descrizione va a un produttore di modelli di immagini, e ognuna consuma un po\' del limite della settimana, o costa qualche centesimo di dollaro con una chiave OpenRouter dell\'utente. Spenta, non ne crea; le foto dal web restano)',
      costo: 1,
      keys: ['creazione_immagini', 'creazione di immagini', 'crea immagini', 'creare immagini', 'crea immagini in chat', 'disegna immagini',
        'disegnare immagini', 'genera immagini', 'generazione di immagini', 'immagini create', 'creaimmagini', 'creaimmagini.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { creaImmagini: { enabled: b } }, label: `Creazione di immagini in chat → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['rifiutoModello.enabled'],
      aiuto: 'true | false (quando il modello della chat rifiuta una cosa per un limite suo, sotto la risposta compaiono la riga che dice che il limite è del modello e non di Filo e il bottone per cercare su Google le parole dell\'utente o aprire l\'indirizzo che ha scritto)',
      costo: 1,
      keys: ['rifiuto_modello', 'bottone sotto i rifiuti', 'uscita dai rifiuti', 'rifiuti del modello', 'cerca su google sotto i rifiuti',
        'rifiutomodello', 'rifiutomodello.enabled'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { rifiutoModello: { enabled: b } }, label: `Bottone sotto i rifiuti del modello → ${b ? 'attivo' : 'spento'}` };
      },
    },
    {
      scrive: ['security.riquadriRotti.modello'],
      aiuto: 'true | false (un contenuto incorporato di un altro sito rimasto vuoto, che Filo non riconosce da solo, va in foto a un modello per capire se sono i cookie rifiutati; spento, nessuna foto parte e quel riquadro si riattiva col tasto destro)',
      costo: 1,
      keys: ['riquadri_rotti_modello', 'contenuti incorporati rotti', 'riconoscimento dei contenuti incorporati rotti',
        'riconosci con un modello i contenuti incorporati rotti', 'riquadri rotti', 'riquadri rotti dai cookie', 'foto dei riquadri'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { riquadriRotti: { modello: b } } }, label: `Contenuti incorporati rotti guardati da un modello → ${b ? 'sì' : 'no'}` };
      },
    },
    ...privacySetters(),
    elenco({
      keys: ['siti_delicati', 'siti delicati', 'elenco dei siti delicati', 'pagine delicate aggiunte', 'sito delicato'],
      percorso: 'security.pagineDelicate.siti',
      allentaSe: 'togli',
      nome: 'Siti delicati aggiunti da te',
      aiuto: 'siti dove Filo chiede sempre prima di mandare qualcosa ai modelli, a ogni livello di privacy: niente di loro parte da solo. '
        + 'Per un sito aperto di cui non vedi l\'indirizzo: «questo sito» (la scheda web davanti) o «scheda: <titolo come in TAB APERTE>»',
      risk: 'Cambia i siti dove Filo chiede sempre prima di mandare: delle loro pagine le funzioni che partono da sole '
        + '(riassunto e pulizia delle schede, screenshot, spiegazioni, descrizioni e controlli del testo) non mandano niente ai '
        + 'modelli finché non lo chiedi. Un sito tolto torna a seguire il livello di privacy.',
    }),
    elenco({
      keys: ['siti_non_delicati', 'siti non delicati', 'sito non delicato', 'non delicati'],
      percorso: 'security.pagineDelicate.nonDelicati',
      allentaSe: 'aggiungi',
      nome: 'Siti non delicati per te',
      aiuto: 'siti che Filo aveva segnato come delicati perché ci ha visto un campo password o carta, e che per l\'utente non lo '
        + 'sono (es. google.com dopo un accesso): tornano a mandare ai modelli quello che parte da solo. Non toglie posta, '
        + 'banche, sanità, pubblica amministrazione né i siti delicati aggiunti dall\'utente',
      risk: 'Toglie un sito da quelli che Filo tratta come delicati perché ci ha visto un campo password o carta: delle sue '
        + 'pagine le funzioni che partono da sole (riassunto e pulizia delle schede, screenshot, spiegazione preparata) '
        + 'tornano a mandare ai modelli.',
    }),

    // Il livello di autonomia è il primo freno: alzarlo è costo 4, abbassarlo 1 (#1312), con la regola di Preferenze.
    // Senza le impostazioni attuali ogni cambio vale alzarlo, e yolo non si sceglie finché manca il guardiano.
    // Sta in fondo perché i sinonimi corti («auto») trovino prima le voci di sopra.
    {
      scrive: ['autonomia.livello'],
      aiuto: () => {
        const A = global.SN_AUTONOMIA;
        const nomi = A ? A.livelliSelezionabili().map((l) => `"${l.nome.toLowerCase()}"`).join(' | ') : '"conservativo" | "normale" | "automatico"';
        return `${nomi} (quanto Filo fa da solo; abbassarlo vale subito, alzarlo vuole che l'utente scriva «conferma»)`;
      },
      keys: ['autonomia', 'livello di autonomia', 'livello autonomia', 'livello_autonomia', 'quanto fa da solo', 'autonomia di filo'],
      costo: 2,
      allenta: (r, at) => !at || global.SN_AUTONOMIA.richiestaCambioLivello((at.autonomia || {}).livello, r.partial.autonomia.livello) !== 'si',
      dove: 'Il livello di autonomia si cambia anche in Preferenze, sotto «Autonomia di Filo».',
      risk: 'Cambia quante cose Filo fa da solo senza chiederti prima.',
      build(v) {
        const A = global.SN_AUTONOMIA;
        if (!A) return null;
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const lv = A.LIVELLI.find((l) => l.id === s || l.nome.toLowerCase() === s);
        if (!lv) return null;
        if (!A.selezionabile(lv.id)) {
          return { rifiuto: `${lv.nome} non si può ancora scegliere`, perModello: `I livelli che l'utente può scegliere sono ${A.livelliSelezionabili().map((l) => l.nome).join(', ')}.` };
        }
        // `fatto`: la riga della chat dopo il cambio dice cosa vuol dire il livello e dove si ricambia (#1591).
        return {
          partial: { autonomia: { livello: lv.id } },
          label: `Autonomia di Filo → ${lv.nome}`,
          fatto: `Autonomia: ${lv.nome}. ${lv.frase} Si cambia anche in Preferenze.`,
        };
      },
    },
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
  function pianoChiave(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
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

  // Il rifiuto dell'interruttore dei fornitori esclusi chiesto senza una chiave propria (#962): lo legge l'utente.
  const SENZA_CHIAVE_PROPRIA = 'serve una tua chiave OpenRouter, da mettere nella pagina Uso di Filo. Senza, le richieste '
    + 'passano dalla chiave di Filo, e lì i fornitori esclusi restano esclusi';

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
