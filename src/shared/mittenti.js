// Mittenti (SPEC-DOMANDE.md §10): dal clientId a una classe normalizzata, per statistica e lettura. Nessun permesso
// nasce da qui (li decide `fiducia`); è l'unico posto, app e server (bake-shared → functions/src/mittente.js), che
// legge il prefisso del mittente. Prove: tests/unit/mittenti.test.mjs e functions/test/mittenti-solo-statistica.test.js.

(function (global) {
  'use strict';

  const CLASSI = Object.freeze(['owner', 'utente', 'filo_per_utente', 'sessione_locale', 'routine', 'server', 'test']);
  // I ruoli che il server scrive dopo `routine:` (quelli dei biglietti più i rilievi residui). Fuori elenco (etichette
  // storiche, nomi di sessione della vecchia coda) vale `ignoto`: la statistica non inventa ruoli.
  const RUOLI = Object.freeze(['new-work', 'fixer', 'verifier', 'secaudit', 'risposta', 'smistamento', 'compito', 'manutentore', 'perizia', 'prober', 'residuo']);
  const RUOLO_IGNOTO = 'ignoto';
  // Le classi dell'owner e dei suoi processi: valgono solo con la prova del mittente, che un client anonimo non scrive.
  const PROCESSI = Object.freeze(['owner', 'sessione_locale', 'routine', 'server']);
  const PROVE = Object.freeze(['admin', 'server']);
  // #912: il server riscrive così un nome riservato arrivato senza prova.
  const NON_PROVATO = 'non-provato:';
  const RISERVATO_RE = /^(owner|routine|agent|local):/i;
  // Il testo cifrato, o il segnaposto che l'app mette dove la chiave dell'owner manca.
  const CIFRATO_RE = /^(FENC|\[cifrato)/;
  const TEST_RE = /^(test|verifica)([:_-]|$)/i;
  // L'allarme della costruzione, l'unico mittente che il server scrive a nome suo.
  const SERVER_AGENTE = 'costruzione';

  function nomeRiservato(clientId) {
    return RISERVATO_RE.test(String(clientId || ''));
  }

  function ruoloDi(resto) {
    const r = String(resto || '').split(':')[0].trim().toLowerCase();
    return RUOLI.indexOf(r) >= 0 ? r : RUOLO_IGNOTO;
  }

  function voce(classe, ruolo) {
    return { classe, ruolo: classe === 'routine' ? (ruolo || RUOLO_IGNOTO) : '' };
  }

  /**
   * `fb` = { clientId (in chiaro), senderProof }. → { classe, ruolo } (ruolo solo per `routine`, altrimenti ''), o null
   * se il clientId è ancora cifrato: senza chiave non si indovina. PURA.
   */
  function classifica(fb) {
    const grezzo = String((fb && fb.clientId) || '').trim();
    if (CIFRATO_RE.test(grezzo)) return null;
    const rinunciato = grezzo.toLowerCase().indexOf(NON_PROVATO) === 0;
    const c = rinunciato ? grezzo.slice(NON_PROVATO.length) : grezzo;
    const prova = fb && fb.senderProof;
    const provato = !rinunciato && PROVE.indexOf(prova) >= 0;
    const i = c.indexOf(':');
    const famiglia = (i >= 0 ? c.slice(0, i) : c).toLowerCase();
    const resto = i >= 0 ? c.slice(i + 1) : '';
    // `routine` senza due punti è il ripiego del server quando una consegna non dà il ruolo.
    if (famiglia === 'routine') return provato ? voce('routine', ruoloDi(resto)) : voce('utente');
    if (i >= 0) {
      if (famiglia === 'owner') return voce(provato ? 'owner' : 'utente');
      if (famiglia === 'local') return voce(provato ? 'sessione_locale' : 'utente');
      // Ogni altro `agent:` è l'esploratore di test:explore, che crea senza prova: classe di prova anche così.
      if (famiglia === 'agent') {
        const allarme = provato && prova === 'server' && resto.trim().toLowerCase() === SERVER_AGENTE;
        return voce(allarme ? 'server' : 'test');
      }
      if (famiglia === 'auto' || famiglia === 'filo') return voce('filo_per_utente');
    }
    if (TEST_RE.test(c)) return voce('test');
    return voce('utente');
  }

  /**
   * La classe di un documento: quella scritta dal server se valida, altrimenti calcolata dal clientId in chiaro.
   * → { classe, ruolo } o null (né scritta né leggibile). PURA.
   */
  function mittenteDi(doc) {
    const scritta = doc && doc.mittenteClasse;
    if (typeof scritta === 'string' && CLASSI.indexOf(scritta) >= 0) {
      const r = doc.mittenteRuolo;
      return voce(scritta, typeof r === 'string' && RUOLI.indexOf(r) >= 0 ? r : RUOLO_IGNOTO);
    }
    return classifica(doc);
  }

  /** I campi da scrivere sul documento: `mittenteRuolo` solo per una routine. PURA. */
  function campiDi(m) {
    if (!m || CLASSI.indexOf(m.classe) < 0) return null;
    return m.classe === 'routine' ? { mittenteClasse: 'routine', mittenteRuolo: m.ruolo || RUOLO_IGNOTO } : { mittenteClasse: m.classe };
  }

  /** Un processo dell'owner con la prova (owner, sessione, routine, allarme): per chi legge, non per i permessi. */
  function diProcesso(doc) {
    const m = mittenteDi(doc);
    return !!m && PROCESSI.indexOf(m.classe) >= 0;
  }

  const DA_RUOLO = Object.freeze({
    verifier: 'un verificatore automatico (rilievo emerso verificando un altro lavoro)',
    residuo: 'rilievi residui di una verifica automatica',
    prober: 'l\'agente esploratore automatico',
  });

  /**
   * Chi l'ha scritto, in parole, per il giudice di design, che dice anche le emergenze. Solo testo: il tetto alla priorità lo
   * decide il codice del server dalla classe (#2713.1), e qui non si ripete. PURA.
   */
  function provenienza(doc) {
    const m = mittenteDi(doc) || voce('utente');
    switch (m.classe) {
      case 'owner': return { testo: 'l\'owner' };
      case 'sessione_locale': return { testo: 'Claude in una sessione locale con l\'owner (vale come l\'owner)' };
      case 'routine': return { testo: DA_RUOLO[m.ruolo] || 'un\'automazione' };
      case 'server': return { testo: 'un allarme del server di Filo' };
      case 'test': return { testo: 'un agente che collauda l\'app' };
      case 'filo_per_utente': {
        const auto = /^auto:/i.test(String((doc && doc.clientId) || ''));
        return { testo: auto ? 'un rilievo automatico dell\'app' : 'Filo stesso, durante una chat con un utente' };
      }
      default: return { testo: 'un utente' };
    }
  }

  // ── Le tre origini che si vedono in Gestione (#4389) ──────────────────────
  // Raggruppano classi e ruoli per chi guarda: dicono chi ha aperto il feedback, mai quanto fidarsi. Ogni classe e ogni
  // ruolo ha qui la sua riga, [origine, autore]; una che manca fa fallire mittenti.test.mjs.
  const ORIGINI = Object.freeze([
    Object.freeze({ key: 'utenti', label: 'Utenti' }),
    Object.freeze({ key: 'tu', label: 'Tu' }),
    Object.freeze({ key: 'routine', label: 'Routine' }),
  ]);
  const AUTORI = Object.freeze({
    utente: ['utenti', 'utente'],
    filo_per_utente: ['utenti', 'Filo, per conto di un utente'],
    owner: ['tu', 'owner'],
    sessione_locale: ['tu', 'sessione sul PC'],
    server: ['routine', 'allarme del server'],
    test: ['routine', 'collaudo'],
  });
  const AUTORI_ROUTINE = Object.freeze({
    risposta: ['tu', 'lavoro nato da una tua risposta'],
    manutentore: ['routine', 'manutentore'],
    'new-work': ['routine', 'chi lavora'],
    fixer: ['routine', 'chi corregge'],
    verifier: ['routine', 'chi verifica'],
    secaudit: ['routine', 'controllo di sicurezza'],
    residuo: ['routine', 'residuo di una verifica'],
    smistamento: ['routine', 'smistamento'],
    compito: ['routine', 'compito ricorrente'],
    perizia: ['routine', 'perizia'],
    prober: ['routine', 'esploratore'],
    [RUOLO_IGNOTO]: ['routine', 'routine, ruolo non indicato'],
  });
  const AUTORE_SCONOSCIUTO = 'autore sconosciuto';
  const SCONOSCIUTO = Object.freeze(['routine', AUTORE_SCONOSCIUTO]);

  // Senza classe e senza un mittente leggibile non si indovina: il resto sta in Routine, che è «tutto il resto».
  function rigaDi(doc) {
    const m = mittenteDi(doc);
    const scritta = !!doc && CLASSI.indexOf(doc.mittenteClasse) >= 0;
    if (!m || (!scritta && !String((doc && doc.clientId) || '').trim())) return SCONOSCIUTO;
    return (m.classe === 'routine' ? AUTORI_ROUTINE[m.ruolo] : AUTORI[m.classe]) || SCONOSCIUTO;
  }

  /** L'origine di un feedback, la `key` di una delle tre. PURA. */
  function origineDi(doc) {
    return rigaDi(doc)[0];
  }

  function etichettaOrigine(key) {
    const o = ORIGINI.find((x) => x.key === key);
    return o ? o.label : '';
  }

  /** Filo che scrive dalla copia dell'owner, con la sua prova (#953): `filo:` e `auto:`, anche dopo `owner:`. PURA. */
  function filoDellOwner(doc) {
    return !!doc && doc.senderProof === 'admin' && /^(owner:)?(filo|auto):/i.test(String(doc.clientId || ''));
  }

  /** L'autore preciso, per l'hover. PURA. */
  function autoreDi(doc) {
    const autore = rigaDi(doc)[1];
    if (filoDellOwner(doc)) {
      if (autore === AUTORI.owner[1]) return 'owner, scritto da Filo';
      if (autore === AUTORI.filo_per_utente[1]) return 'Filo, per conto dell\'owner';
    }
    // «Ancora rotto?» crea un feedback nuovo, collegato a quello di prima. I figli delle routine hanno già il loro nome.
    const persona = autore === AUTORI.owner[1] || autore === AUTORI.utente[1];
    return persona && doc.parentId ? `${autore}, riapertura dalla bacheca` : autore;
  }

  /** Gli autori che un'origine raccoglie, per l'hover di un filtro. PURA. */
  function autoriDi(key) {
    return [AUTORI, AUTORI_ROUTINE].flatMap((t) => Object.values(t)).concat([SCONOSCIUTO])
      .filter((r) => r[0] === key).map((r) => r[1]);
  }

  /** Nessuna origine scelta = tutti; più d'una = l'unione. PURA. */
  function filtraOrigini(lista, scelte) {
    const items = Array.isArray(lista) ? lista : [];
    const vere = (Array.isArray(scelte) ? scelte : []).filter((k) => ORIGINI.some((o) => o.key === k));
    return vere.length ? items.filter((fb) => vere.indexOf(origineDi(fb)) >= 0) : items.slice();
  }

  global.SN_MITTENTI = {
    CLASSI, RUOLI, RUOLO_IGNOTO, PROCESSI, PROVE, NON_PROVATO, ORIGINI, AUTORI, AUTORI_ROUTINE, AUTORE_SCONOSCIUTO,
    classifica, mittenteDi, campiDi, diProcesso, nomeRiservato, provenienza,
    origineDi, etichettaOrigine, autoreDi, autoriDi, filoDellOwner, filtraOrigini,
  };

})(typeof globalThis !== 'undefined' ? globalThis : self);
