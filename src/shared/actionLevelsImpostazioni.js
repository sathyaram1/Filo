// Le azioni sulle impostazioni di Filo e su Filo stesso nel registro delle azioni (actionLevels.js): preferenze, aspetto,
// Gestione, annullo di un cambio, benvenuto, account, segnalazioni, aggiornamento.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  const { cit, elenco, esito, eIdImmagine } = global.SN_LIVELLI_COMUNI;

  // Le voci del menu dell'account (#1615), coi nomi che un modello usa anche fuori dall'enum: '' se non è nessuna.
  const ALIAS_ACCOUNT = { accedi: 'accedi', entra: 'accedi', login: 'accedi', collega_google: 'collega_google', collega: 'collega_google', esci: 'esci', logout: 'esci' };
  function cosaAccount(a) {
    const k = String((a && (a.cosa ?? a.azione ?? a.operazione)) || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    return Object.prototype.hasOwnProperty.call(ALIAS_ACCOUNT, k) ? ALIAS_ACCOUNT[k] : '';
  }

  // L'utente che chiede di mandare una segnalazione la nomina: chi non la nomina non l'ha chiesta.
  const CHIESTA_SEGNALAZIONE = /\b(?:segnal\w*|feedback|sviluppator\w*|report\w*|bug)\b|\bdi['’]\s+al\s+team\b|\bal\s+team\s+di\s+filo\b/i;
  // La regola sta in src/shared/allegatiSegnalazione.js; senza il modulo, un campo d'allegato presente basta a chiedere.
  const segnalazioneConAllegati = (a) => {
    const A = global.SN_ALLEGATI_SEGNALAZIONE;
    return A ? A.haAllegati(a) : !!(a && a.allegati && [].concat(a.allegati).length);
  };
  const campiSegnalazione = (a) => {
    if (!global.SN_ALLEGATI_SEGNALAZIONE && typeof require === 'function') { try { require('./allegatiSegnalazione.js'); } catch (_) {} }
    return global.SN_ALLEGATI_SEGNALAZIONE.campi(a);
  };

  function prefBuilt(action, attuali) {
    const P = global.SN_PREF;
    if (!P) return null;
    const chiave = action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza;
    const valore = action.valore ?? action.value ?? action.valoreNuovo ?? action.val;
    return P.buildPreferencePartial(chiave, valore, { attuali: attuali || null });
  }

  const pulsante = (a) => {
    const P = global.SN_PULSANTI_PREFERENZE;
    return P ? P.pulsanteDi(a) : '';
  };
  // La frase del cambio da rimettere, coi valori non di Filo nel riquadro (`_fraseCambioParti`, del main): pezzi che
  // non dicono la frase, o nessun pezzo, e la frase sta tutta nel riquadro come prima (#2648.1). null senza frase.
  function fraseDelCambio(a) {
    const f = String((a && a._fraseCambio) || '').trim();
    if (!f) return null;
    const p = esito().partiDellaRiga(a._fraseCambioParti, f);
    return p ? p.map((x) => (typeof x === 'string' ? x : cit(x.citazione, x.nuda === true))) : [cit(f, true)];
  }
  // Le frasi di cosa cambierebbe il ripristino: un elenco del main, ognuna nel suo riquadro.
  const frasiRipristino = (a) => {
    const f = a && a._ripristino && a._ripristino.frasi;
    return Array.isArray(f) ? f.map(String) : [];
  };

  // Lo stile proposto nell'intervista di benvenuto si imposta senza riquadro (decisione dell'owner, #592.2):
  // `_accoglienza` lo scrive solo il main, quando nel contesto non c'è testo di altri. Torna il testo, o ''.
  function stileDellAccoglienza(action) {
    if (!action || action._accoglienza !== true) return '';
    const built = prefBuilt(action);
    return built && !built.rifiuto && built.testo && built.partial && 'agentStyle' in built.partial ? built.testo : '';
  }

  // Token + valore di un'azione estetica (più sinonimi che un LLM può produrre).
  function estTok(action) {
    return action.token ?? action.nome ?? action.name ?? action.chiave ?? action.elemento;
  }
  function estVal(action) {
    return action.valore ?? action.value ?? action.val ?? action.colore;
  }

  const REGISTRY = {
    INVIA_FEEDBACK: {
      // Filo invia un feedback agli sviluppatori a NOME dell'utente (#146.5).
      // Esce dall'app verso un destinatario scelto (Firestore) → costo 2;
      // quando si chiede, il popup mostra il testo che partirebbe.
      costo: 2,
      campo: null,
      uscita: (a) => { const c = campiSegnalazione(a); return [c.titolo, c.testo].join('\n'); },
      // Il prompt fa proporre a Filo la segnalazione quando ammette una mancanza: se l'utente non ha chiesto
      // di segnalare, l'uscita è fuori dal perimetro del compito e chiede, anche a compito pulito.
      // Con degli allegati chiede sempre: le miniature di quello che parte stanno nel riquadro (#1668).
      perimetro: (a, ctx) => !segnalazioneConAllegati(a) && CHIESTA_SEGNALAZIONE.test(String((ctx && ctx.richiesta) || '')),
      perchePerimetro: (a) => (segnalazioneConAllegati(a) ? 'Con degli allegati te lo chiedo sempre: guarda cosa parte.' : 'Parte solo col tuo sì: prima leggi il testo.'),
      describe: (a) => {
        // Il popup mostra il testo INTERO, mai una versione tagliata: è quello
        // che parte a nome dell'utente, e un consenso su un testo che non si
        // può leggere per intero non è un consenso. Se è lungo, è il popup a
        // scorrere (src/shared/confirmUi.js), non il testo ad accorciarsi.
        // Il titolo parte con il testo: si vede anche lui, intero.
        const { titolo, testo } = campiSegnalazione(a);
        return ['Inviare questo feedback agli sviluppatori di Filo a tuo nome:\n', ...(titolo ? ['Titolo:\n', cit(titolo), '\nTesto:\n'] : []),
          testo ? cit(testo) : '(vuoto)'];
      },
    },
    // Senza id elenca soltanto. Con l'id ferma un lavoro in corso e non si rimette: per tornare indietro si rimanda.
    // Titolo e numero li scrive il main (azioni/segnalazioni.js), mai il modello.
    RITIRA_FEEDBACK: {
      costo: (a) => (a && a.id ? 2 : 0),
      campo: null,
      describe: (a) => {
        if (!a || !a.id) return 'Guardare le segnalazioni che hai mandato';
        return [`Ritirare la segnalazione ${/^[\d.]+$/.test(a._num || '') ? `#${a._num} ` : ''}`, cit(a._titolo || 'senza testo'),
          '\nSe qualcuno ci sta lavorando, si ferma. Resta nel tuo elenco come «ritirata».'];
      },
      describeDone: (a) => {
        if (!a || !a.id) return 'Guardate le tue segnalazioni';
        // Dal pulsante della pagina arriva solo l'id.
        return a._titolo ? `Ritirata la segnalazione ${a._num ? `#${a._num} ` : ''}«${a._titolo}»` : 'Ritirata una segnalazione';
      },
    },
    // #533 — fissa cosa la richiesta cambierà: non tocca niente dell'utente, stringe soltanto.
    DICHIARA_USCITE: {
      costo: 0,
      campo: null,
      describe: () => 'Dire prima cosa questa richiesta cambierà',
      describeDone: (a) => {
        const P = global.SN_PERIMETRO;
        const l = a && a._output && Array.isArray(a._output.perimetro) ? a._output.perimetro : [];
        return l.length && P ? `Prima di leggere, detto cosa potrà fare: ${l.map(P.etichetta).join('; ')}` : 'Prima di leggere, detto che risponderà soltanto';
      },
    },
    ONBOARDING: {
      // Filo tiene il conto della micro-intervista di benvenuto (#524): spunta
      // le cose che ha scoperto o detto e dichiara quando l'intervista è
      // finita. Non tocca nulla dell'utente — le impostazioni che l'intervista
      // applica passano dalle LORO azioni (IMPOSTA_PREFERENZA, SALVA_LEZIONE),
      // ognuna col proprio costo — e non ha nulla da annullare: chiudere
      // l'accoglienza è quello che l'utente vuole appena dice "basta così", e
      // dalle Preferenze la si rilancia quando vuole. Costo 1.
      costo: 1,
      campo: null,
      describe: (a) => {
        if (a && /^(true|1|si|sì|yes)$/i.test(String(a.autonomia ?? ''))) return 'Mostrarti i livelli di autonomia, da scegliere tu';
        if (a && /^(true|1|si|sì|yes)$/i.test(String(a.privacy ?? ''))) return 'Mostrarti i livelli di privacy, da scegliere tu';
        if (a && (a.fine ?? a.chiudi ?? a.done)) return 'Chiudere l’intervista di benvenuto';
        const ids = Array.isArray(a?.spunta) ? a.spunta : [];
        return ids.length ? ['Segnare come fatto nell’intervista di benvenuto:\n', elenco(ids)] : 'Segnare come fatto nell’intervista di benvenuto';
      },
    },
    CAPACITA_DETTAGLIO: {
      // Filo consulta il proprio manifesto delle capacità per rispondere a "puoi
      // fare X?" (#F2). Sola lettura di dati statici interni, nessun effetto
      // collaterale né uscita verso l'esterno: resta in chat → costo 0.
      costo: 0,
      campo: null,
      describe: (a) => {
        const ids = Array.isArray(a.ids) ? a.ids : (a.id ? [a.id] : []);
        return ids.length ? ['Verificare cosa sa fare Filo:\n', elenco(ids)] : 'Verificare cosa sa fare Filo';
      },
    },
    LEGGI_IMPOSTAZIONI: {
      // #949 — rilegge le impostazioni dell'utente, senza le chiavi: sola lettura, niente esce.
      costo: 0,
      campo: null,
      describe: (a) => {
        const cerca = String((a && (a.cerca ?? a.query ?? a.chiave)) || '').replace(/\s+/g, ' ').trim();
        return cerca ? ['Leggere com\'è impostato ', cit(cerca.slice(0, 60))] : 'Leggere le impostazioni';
      },
      describeDone: (a) => {
        const cerca = String((a && (a.cerca ?? a.query ?? a.chiave)) || '').replace(/\s+/g, ' ').trim();
        return cerca ? `Letto com'è impostato «${cerca.slice(0, 60)}»` : 'Lette le impostazioni';
      },
    },
    LEGGI_GESTIONE: {
      costo: 0,
      campo: null,
      describe: (a) => {
        const cerca = String((a && a.cerca) || '').replace(/\s+/g, ' ').trim();
        return cerca ? ['Leggere in Gestione ', cit(cerca.slice(0, 60))] : 'Leggere le impostazioni di Gestione';
      },
      describeDone: () => 'Lette le impostazioni di Gestione',
    },
    // #2249 — cambia come gira Filo per tutti, coi poteri dell'owner. `_gestione` (valore di adesso, valore nuovo, se
    // toglie un controllo) lo scrive il main prima del gate, mai il modello.
    IMPOSTA_GESTIONE: {
      costo: 3,
      campo: null,
      difesa: (a) => !(a && a._gestione && a._gestione.allenta === false),
      dove: (a) => (a && a._gestione && a._gestione.dove) || '',
      perimetro: () => false,
      perchePerimetro: 'Le impostazioni di Gestione te le chiedo sempre prima di cambiarle.',
      describe: (a) => {
        const g = a && a._gestione;
        if (!g) return 'Cambiare un\'impostazione di Gestione';
        const testa = g.libero ? [`Cambiare in Gestione: ${g.nome}.\n\nNuovo:\n`, cit(g.dopo), '\n\nAdesso:\n', cit(g.prima)]
          : [`Cambiare in Gestione: ${g.nome} → ${g.dopo}.\n\nAdesso: ${g.prima}.`];
        return [...testa, ...(g.aiuto ? [`\n\n${g.aiuto}`] : []), ...(g.nota ? [`\n\n${g.nota}`] : [])];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const g = (a && a._gestione) || {};
        const nome = o.nome || g.nome || 'un\'impostazione';
        return g.libero ? `In Gestione è cambiato «${nome}»` : `In Gestione: ${nome}, da ${o.prima || g.prima} a ${o.dopo || g.dopo}`;
      },
    },
    LEGGI_TRASPARENZA: {
      // Filo rilegge i propri documenti di trasparenza per rispondere a "perché
      // usi questo modello?", "che fine fanno i miei dati?". Sola lettura di
      // testo statico incluso nell'app, nessuna uscita verso l'esterno → 1.
      costo: 0,
      campo: null,
      describe: (a) => (a && a.doc ? ['Rileggere la pagina di trasparenza ', cit(String(a.doc), true)] : 'Rileggere la pagina di trasparenza'),
    },
    IMPOSTA_PREFERENZA: {
      // Costo e freno tolto li dichiara il setter in preferences.js, coi valori di adesso. Preferenza sconosciuta,
      // valore non valido o `rifiuto` → 1: il dispatch la respinge col perché, niente OK a vuoto. Un elenco che
      // resterebbe com'è (`_invariato`, lo mette il main, #949): niente da confermare.
      costo: (a, ctx) => {
        if (a && a._invariato) return 1;
        if (stileDellAccoglienza(a)) return 1;
        const built = prefBuilt(a, ctx && ctx.impostazioni);
        return built && !built.rifiuto ? built.costo : 1;
      },
      campo: null,
      difesa: (a, ctx) => {
        if (a && a._invariato) return false;
        const built = prefBuilt(a, ctx && ctx.impostazioni);
        return !!(built && !built.rifiuto && built.allenta);
      },
      dove: (a) => { const built = prefBuilt(a); return (built && built.dove) || ''; },
      // Il setter legge chiave e valore in ogni forma (false, «spento», off): due proposte che scrivono lo stesso sono una.
      modifica: (a) => { const built = prefBuilt(a); return built && !built.rifiuto ? built : null; },
      // Un setter che vuole sempre l'OK (`chiede` in preferences.js) sta fuori dal perimetro: un clic, a ogni livello.
      perimetro: (a) => {
        if (a && a._invariato) return true;
        const built = prefBuilt(a);
        return !(built && !built.rifiuto && built.chiede);
      },
      perchePerimetro: 'Te lo chiedo sempre prima di accenderla.',
      describe: (a) => {
        const built = prefBuilt(a);
        if (!built || built.rifiuto) return 'Modificare una preferenza';
        // Il popup di conferma spiega COSA Filo sta per fare e, per le
        // impostazioni sensibili (costo 2 o difesa), anche i RISCHI (#183). Il `risk`
        // arriva dal setter in preferences.js, che deve dichiararlo.
        // Un testo libero si mostra per intero: si conferma quello (#592). La
        // prima riga resta corta perché fa anche da bottone.
        // Un valore scritto dal modello (`campo` + `valore` del setter) va nel riquadro, non nell'etichetta.
        const base = built.valore ? [`Filo vuole impostare: ${built.campo} → `, cit(built.valore, true)] : [`Filo vuole impostare: ${built.label}.`];
        const testo = built.testo ? ['\n\nTesto esatto:\n', cit(built.testo)] : [];
        // Il costo del modello scelto per una funzione (#819): lo calcola il main prima della conferma.
        const costo = a && typeof a._costoModello === 'string' && a._costoModello ? [`\n\n${a._costoModello}`] : [];
        // Il modello di adesso (#1602), dal main: chi conferma sa cosa lascia. I nomi vengono dal registro, quindi riquadro.
        const adesso = a && typeof a._modelloAttuale === 'string' && a._modelloAttuale ? ['\n\nAdesso: ', cit(a._modelloAttuale, true)] : [];
        // Il blocco da cui questa voce dipende è spento (#835.2): frase del main, la stessa che il modello legge nell'esito.
        const avviso = a && typeof a._avviso === 'string' && a._avviso ? [`\n\n${a._avviso}`] : [];
        return [...base, ...avviso, ...adesso, ...testo, ...costo, ...(built.risk ? [`\n\n${built.risk}`] : [])];
      },
      // A cosa fatta (esito allo strumento): niente «vuole», niente rischi.
      describeDone: (a) => {
        const stile = stileDellAccoglienza(a);
        if (stile) return `Userò questo stile: «${stile}»`;
        const built = prefBuilt(a);
        if (!built || built.rifiuto) return 'Preferenza modificata';
        if (built.fatto) return built.fatto;
        // Il valore scritto dal modello resta nel riquadro, come nella domanda a cui l'utente ha detto sì.
        const fatta = built.valore ? [`Impostazione applicata: ${built.campo} → `, cit(built.valore, true)] : [`Impostazione applicata: ${built.label}`];
        // #1602 — il modello di una funzione: cosa usa adesso e chi lo serve, come lo dice il main dopo il cambio.
        const m = a && a._output && a._output.modello;
        const ora = m && m.servitoDa ? ['. Ora usa ', cit(m.catena, true), `${m.dove ? ` (${m.dove})` : ''}: `, cit(m.servitoDa, true)] : [];
        return ora.length ? [...fatta, ...ora] : (built.valore ? fatta : fatta[0]);
      },
    },
    // #3072 — arriva a tutti gli utenti: chiede sempre, a ogni livello. `_partenze` lo scrive il main (azioni/partenze.js).
    PARTENZA_PER_TUTTI: {
      costo: 3,
      campo: null,
      perimetro: () => false,
      perchePerimetro: 'Cambia Filo per tutti: te lo chiedo sempre.',
      describe: (a) => {
        const voci = a && Array.isArray(a._partenze) ? a._partenze : [];
        if (!voci.length) return 'Cambiare la partenza di un\'impostazione per tutti';
        return `Cambiare per tutti gli utenti: ${voci.map((v) => `${v.nome}, da ${v.daDetto} a ${v.aDetto}`).join('; ')}.`
          + '\n\nLa prende chi non ha scelto un valore suo. Si annulla in Gestione, Altre impostazioni.';
      },
      describeDone: (a) => `Partenza cambiata per tutti: ${(a && a._output && a._output.etichetta) || 'fatto'}`,
    },
    IMPOSTA_ESTETICA: {
      // Cambio di un token estetico (colore, font, raggio, opacità) su richiesta
      // in chat (#146.4). Reversibile → costo 1: si applica subito, e nella
      // bolla compare un controllo per raffinarlo. ECCEZIONE: se la modifica
      // rende il testo ~uguale allo sfondo (illeggibilità estrema) il costo
      // sale a 2. Il flag `_illegible` lo calcola
      // il main process (ha i token correnti); mai l'LLM.
      costo: (a) => (a && a._illegible ? 2 : 1),
      campo: null,
      describe: (a) => {
        const T = global.SN_THEME_TOKENS;
        const t = T && T.get(estTok(a));
        const label = (t && t.label) || estTok(a) || 'un elemento';
        const val = estVal(a);
        if (a && a._illegible) {
          // Nel popup solo parole di Filo: un token del registro e un colore valido, che non sa dire frasi.
          const nome = (t && t.label) || 'un elemento';
          const valido = t && t.type === 'color' && T.validate && T.validate(estTok(a), val) ? val : 'questo valore';
          return `Cambiare “${nome}” a ${valido} renderebbe il testo `
            + `quasi illeggibile (colore troppo vicino allo sfondo). Applico comunque?`;
        }
        // Il valore è del modello anche quando è valido (un font può essere una frase, #592.21): sta nel riquadro.
        if (t && t.type === 'immagine') {
          if (!val || T.chiedeIlPredefinito(val)) return 'Togliere l\'immagine di sfondo della home';
          return ['Mettere come sfondo della home l\'immagine ', cit(val, true), eIdImmagine(val) ? ' che ti ho mostrato' : ' che hai allegato'];
        }
        return [t ? `Cambiare “${label}”` : 'Cambiare ',...(t ? [] : [cit(label, true)]), ...(val ? [' a ', cit(val, true)] : [])];
      },
    },
    // #1615 — le voci del menu dell'account a parole. Entrare e collegare aprono una pagina dove sceglie l'utente (1);
    // uscire ferma sincronia e segnalazioni finché non si rientra, che si fa con un gesto (2).
    ACCOUNT: {
      costo: (a) => (cosaAccount(a) === 'esci' ? 2 : 1),
      campo: null,
      describe: (a) => ({
        accedi: 'Aprire l\'accesso a Filo con Google',
        collega_google: 'Collegare YouTube, Gmail e Drive nelle schede al tuo account Google',
        esci: 'Uscire dall\'account di Filo',
      }[cosaAccount(a)] || 'Usare il menu dell\'account di Filo'),
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const gia = {
          dentro: 'Eri già dentro Filo col tuo account Google',
          collegato: 'YouTube, Gmail e Drive nelle schede erano già collegati',
          fuori: 'Non eri dentro nessun account di Filo',
        }[o.gia];
        return gia || {
          accedi: 'Aperto l\'accesso a Filo con Google',
          collega_google: 'Aperto il collegamento di YouTube, Gmail e Drive al tuo account Google',
          esci: 'Uscito dall\'account di Filo',
        }[o.voce || cosaAccount(a)] || 'Usato il menu dell\'account';
      },
    },
    // ── rimettere com'era un cambio di stato (#867) ─────────────────────────
    // Il costo è quello del cambio da rimettere: `_livelloCambio` lo scrive il main dal registro,
    // sempre, prima del cancello (mai dall'azione del modello). Rimettere com'era un cambio sensibile può
    // riabbassare una difesa (la protezione dell'IP spenta): chiede quanto chiederebbe spegnerla.
    ANNULLA_CAMBIO: {
      costo: (a) => (a && a._livelloCambio === 1 ? 1 : 2),
      campo: null,
      // Toglie un freno solo se rimettere com'era lo allenta (`_allentaCambio`, scritto dal main): riaccendere una
      // protezione la stringe, e dopo una lettura non riceve il no (#1840).
      difesa: (a) => !(a && a._livelloCambio === 1) && !(a && a._allentaCambio === false),
      dove: (a) => (a && typeof a._doveCambio === 'string' ? a._doveCambio : ''),
      describe: (a) => {
        const f = fraseDelCambio(a);
        // Il cambio sta sulla prima riga: è lei a fare da bottone (#1619.5).
        const base = f ? ['Rimettere com\'era prima di: ', ...f] : ['Rimettere com\'era l\'ultimo cambio.'];
        if (a && a._livelloCambio === 1) return base;
        return [...base, '\n\nTocca un\'impostazione di sicurezza, dei modelli o delle spese: conferma solo se l\'hai chiesto tu.'];
      },
      describeDone: (a) => {
        const f = fraseDelCambio(a);
        return f ? ['Rimesso com\'era prima di: ', ...f] : 'Cambio annullato';
      },
    },
    // ── i pulsanti della pagina Preferenze chiesti in chat (#1619) ───────────
    // Le prove suonano e basta: 0. Rifare l'intervista lascia quella di prima da rileggere: 1. Il ripristino si
    // annulla dal segno sulla bolla, e pesa quanto il suo annullo: `_ripristino` (cosa cambia e a che livello) lo
    // scrive il main prima del cancello, con la stessa funzione che poi scrive le impostazioni.
    PULSANTE_PREFERENZE: {
      costo: (a) => {
        const p = pulsante(a);
        // Le password si portano solo col clic sulla scheda che si apre: chiederlo anche qui sarebbe un sì in più.
        if (p.startsWith('prova_') || p === 'porta_password') return 0;
        // L'aspetto si rimette dal segno come un IMPOSTA_ESTETICA: 1.
        if (p !== 'ripristina_tutto') return 1;
        return frasiRipristino(a).length ? 2 : 0;
      },
      campo: null,
      // Toglie un freno solo se le impostazioni di serie ne allentano uno (`_ripristino.allenta`, scritto dal main, #1840).
      difesa: (a) => pulsante(a) === 'ripristina_tutto' && frasiRipristino(a).length > 0
        && !(a && a._ripristino && a._ripristino.livello === 1) && !(a && a._ripristino && a._ripristino.allenta === false),
      dove: (a) => {
        const p = pulsante(a);
        if (p === 'ripristina_tutto') return 'Le impostazioni di serie l\'utente le rimette a mano in Preferenze (filo://preferences/preferences.html), sezione «Ripristina tutto».';
        if (p === 'esporta_dati' || p === 'importa_dati') return 'Esportare e importare i dati l\'utente lo fa a mano nella pagina Sicurezza (filo://security/security.html), coi pulsanti «Esporta» e «Importa».';
        if (p === 'porta_password') return 'Portare qui le password di un altro browser l\'utente lo fa dalla pagina Password (filo://password/password.html), col pulsante «Importa da…».';
        return '';
      },
      // Tutte insieme non si rimettono senza un clic, a nessun livello: un «rimetti com'era» capito male le perderebbe.
      perimetro: (a) => !(pulsante(a) === 'ripristina_tutto' && frasiRipristino(a).length > 0),
      perchePerimetro: 'Rimettere tutte le impostazioni di serie te lo chiedo sempre prima.',
      describe: (a) => {
        const p = pulsante(a);
        if (p === 'prova_suono' || p === 'prova_suoneria') {
          const t = global.SN_PREF && a && a.tono != null ? global.SN_PREF.tonoDa(String(a.tono)) : null;
          const nome = t ? ` «${global.SN_PREF.TONI_ETICHETTE[t]}»` : '';
          return p === 'prova_suono' ? `Far sentire il suono degli avvisi${nome}` : `Far sentire la suoneria di timer e sveglie${nome}`;
        }
        if (p === 'prova_voce') {
          const v = String((a && a.voce) || '').trim();
          return v ? ['Far sentire la voce della lettura ', cit(v.slice(0, 80))] : 'Far sentire la voce della lettura ad alta voce';
        }
        if (p === 'prova_voce_sistema') return 'Far sentire la voce di riserva del sistema';
        if (p === 'ripristina_aspetto') {
          return 'Riportare colori (anche quello delle schede), caratteri e misure dell\'aspetto ai valori di serie. Si rimette com\'era con «annulla» sul segno accanto al tuo messaggio.';
        }
        if (p === 'rifai_intervista') {
          return 'Ricominciare l\'intervista di benvenuto in una home nuova. Quella di prima resta da rileggere in Preferenze.';
        }
        if (p === 'esporta_dati') return 'Esportare tutti i tuoi dati in un file .zip: scegli tu dove salvarlo. Le chiavi API restano fuori.';
        if (p === 'azzera_usi_icone') return 'Azzerare i conti d\'uso delle icone del tasto destro: tornano nell\'ordine di partenza, tranne quelle bloccate';
        if (p === 'rimetti_usi_icone') return 'Rimettere i conti d\'uso delle icone del tasto destro com\'erano prima di azzerarli';
        if (p === 'porta_password') return 'Aprire la scheda per portare qui le password di un altro browser: parte solo se premi tu «Portale qui».';
        if (p === 'importa_dati') return 'Aprire la scelta del file da importare: prima di scrivere ti mostro cosa contiene e aspetto il tuo sì.';
        if (p === 'ripristina_tutto') {
          const f = frasiRipristino(a);
          if (!f.length) return 'Riportare le impostazioni ai valori di serie: lo sono già tutte';
          const base = [`Riportare ai valori di serie ${f.length === 1 ? 'un\'impostazione' : `${f.length} impostazioni`}:\n`, elenco(f),
            '\n\nRestano le chiavi API, i proxy, la chiave del controllo dei siti pericolosi, il registro dei modelli e l\'autonomia di Filo. Si rimette com\'era con «annulla» sul segno accanto al tuo messaggio.'];
          if (a && a._ripristino && a._ripristino.livello === 1) return base;
          return [...base, '\n\nTocca impostazioni di sicurezza, dei modelli o delle spese: conferma solo se l\'hai chiesto tu.'];
        }
        return 'Usare un pulsante delle Preferenze';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const p = pulsante(a);
        if (p === 'prova_suono') return `Suonato il suono degli avvisi${o.etichetta ? ` «${o.etichetta}»` : ''}`;
        if (p === 'prova_suoneria') return `Suonata la suoneria${o.etichetta ? ` «${o.etichetta}»` : ''}`;
        if (p === 'prova_voce') return 'Letta una frase con la voce della lettura';
        if (p === 'prova_voce_sistema') return 'Letta una frase con la voce di riserva del sistema';
        if (p === 'ripristina_aspetto') return 'Aspetto riportato ai valori di serie';
        if (p === 'azzera_usi_icone') return 'Azzerati i conti d\'uso delle icone del tasto destro';
        if (p === 'rimetti_usi_icone') return 'Rimessi i conti d\'uso delle icone del tasto destro';
        if (p === 'rifai_intervista') return 'Ricominciata l\'intervista di benvenuto in una home nuova';
        if (p === 'esporta_dati') return o.percorso ? ['Dati esportati in ', cit(String(o.percorso))] : 'Dati esportati';
        if (p === 'porta_password') return 'Portate qui le password di un altro browser';
        if (p === 'importa_dati') return 'Aperta la scelta del file da importare nella pagina Sicurezza';
        if (p === 'ripristina_tutto') return 'Impostazioni riportate ai valori di serie';
        return 'Fatto';
      },
    },
    // #786 — installare la versione nuova è quello che Filo fa di serie: chiederlo a parole non chiede conferma.
    // #1039 — con una versione già pronta «aggiornati» riavvia Filo, e chiede prima (3: le finestre in incognito si
    // chiudono e non tornano, e «aggiorna» vuol dire anche «ricarica»). `_riavvio` lo scrive il main, mai il modello.
    INSTALLA_AGGIORNAMENTO: {
      costo: (a) => (a && a._riavvio === true ? 3 : 1),
      campo: null,
      describe: (a) => (a && a.annulla === true ? 'Non installare la versione nuova di Filo'
        : a && a.stato === true ? 'Leggere che versione di Filo hai'
        : a && a._riavvio === true
          ? `Riavviare Filo per installare la versione ${a._versione || 'nuova'}.\n\n`
            + (a._conBarra === true ? 'Ci vuole una decina di secondi, con la barra di avanzamento; poi ' : 'Ci vuole qualche secondo; poi ')
            + 'Filo si riapre da solo con le schede di adesso. Le finestre in incognito si chiudono.'
          : 'Cercare la versione nuova di Filo e scaricarla'),
    },
  };

  global.SN_LIVELLI_IMPOSTAZIONI = { REGISTRY, stileDellAccoglienza, cosaAccount };
})(typeof globalThis !== 'undefined' ? globalThis : self);
