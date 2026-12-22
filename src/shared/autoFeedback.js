// F4 — feedback autonomo di Filo, logica PURA: compone una segnalazione quando l'agente
// rileva un buco fra ciò che gli chiedono e il manifesto delle capacità.
// compose() non porta URL né testo utente; composeProposal() cita, ma l'utente legge prima.

(function (global) {
  'use strict';

  // Frammenti che l'AGENTE usa quando si trova senza una capacità. Si guardano solo le sue
  // risposte, mai l'input dell'utente: così non c'è injection.
  const NOT_CAPABLE_PHRASES = [
    'non posso fare',
    'non so fare',
    'non sono in grado di',
    'filo non sa fare',
    'filo non può',
    'questa funzione non esiste',
    'questa capacità non è disponibile',
    'non è tra le mie capacità',
    'non fa parte delle mie capacità',
    'non è una funzione di filo',
    'non dispongo di',
    'non ho la capacità',
    'non supporto',
    'non è supportato',
    'al momento non è possibile',
    'per ora non è possibile',
    'questa funzionalità non è disponibile',
    // #360 — formulazioni con cui l'agente ammette di non avere un dato o un canale: le frasi
    // sopra non le prendevano. Strette (serve «non ho/non posso») per non scattare a caso.
    'non ho accesso',
    'non posso accedere',
    'non ho modo di',
    'non ho la possibilità di',
    'non ho a disposizione',
    'non ho visibilità',
    'non ho questa informazione',
    'non ho informazioni su',
    'non riesco a vedere',
    'non riesco a recuperare',
    'non posso vedere',
    'non posso mostrarti',
    'non posso mostrare',
    'non posso recuperare',
    'non posso leggere',
    'non posso controllare',
    'non sono in possesso',
    'non mi è possibile',
    'non è previsto',
  ];

  // Frasi che indicano qualcosa di rotto, cercate SOLO nella risposta dell'agente.
  const COMPLAINT_PHRASES = [
    'sembra che non funzioni',
    'non funziona correttamente',
    'sembra rotto',
    'c\'è un problema con',
    'si è verificato un errore',
    'ho riscontrato un problema',
    'non risponde come previsto',
    'si comporta in modo inatteso',
    'non sta funzionando',
  ];

  // Alta confidenza = una frase segnale E una risposta lunga: l'agente ha spiegato il rifiuto,
  // non è un errore di parsing o un «(vuoto)».
  const MIN_REPLY_LENGTH = 30;

  // #419 — il buco muto: la funzione esiste nel manifesto ma l'assistente, senza un'azione,
  // la spiega a parole: quella risposta sembra riuscita e il buco resta invisibile a tutti.
  const MANUAL_HOWTO_PHRASES = [
    'clicca',
    'cliccando',
    'fai clic',
    'tasto destro',
    'menu contestuale',
    'vai su ',
    'vai in ',
    'vai nella',
    'vai alla',
    'vai alle',
    'apri le impostazioni',
    'apri le opzioni',
    'apri il menu',
    'dal menu',
    'nel menu',
    'dalla barra',
    'nella barra',
    'in alto a destra',
    'in alto a sinistra',
    'in basso a destra',
    'in basso a sinistra',
    'premi ',
    'premendo',
    'scorciatoia',
    'ctrl+',
    'cmd+',
    'lo trovi',
    'la trovi',
    'li trovi',
    'le trovi',
    'puoi farlo da',
    'puoi farlo dal',
    'devi andare',
    'basta andare',
    'basta cliccare',
    'seleziona la voce',
  ];

  // Se l'utente ha chiesto ISTRUZIONI («come faccio a…»), spiegargliele è la risposta giusta:
  // il segnale vale solo quando voleva che la cosa venisse fatta. Gira sul testo di
  // normalizzaDomanda (senza accenti): una forma per variante, non una per grafia (#474).
  // «non si può…», «non è possibile…» sono lamentele: lì la proposta deve restare.
  const HOWTO_QUESTION_RE = new RegExp('(?<!\\bnon )(?:' + [
    '\\b(come|dove)\\s+(si|posso|puoi|potrei|faccio|fare|far|trovo|attivo|apro|cambio|metto|funziona|configuro|imposto)',
    'come si fa',
    'dove si trova',
    'dove sta',
    'dove sono',
    'in che modo',
    'spiegami',
    'mi spieghi',
    'insegnami',
    '\\b(dimmi|mi dici|mi diresti|(puoi|potresti) dirmi|mi (puoi|potresti) dire) (come|dove|se|qual|quale|quali|cosa|che cosa|in che modo)\\b',
    '\\bsi puo ',
    '\\b(e|sarebbe|sara) possibile',
    '\\bc\'e (un |qualche |il )?(modo|maniera|sistema|verso|comando|tasto|scorciatoia)',
    '\\bci sono (dei |altri )?(modi|sistemi|comandi)',
    '\\bqual(e\\s+|\\s*\'\\s*|\\s+)e\\s+((il|lo|la|un|una)\\s+)?(modo|maniera|sistema|procedura|comando|tasto|scorciatoia)',
    '\\bsai (come|dove|se|quale?|quando|cosa|che cosa|[a-z]+(are|ere|ire)(l[aoie]|mi|ti|ci|vi|si|ne)?)\\b',
    'cosa sai fare',
    'cosa puoi fare',
    'cosa riesci',
    'quali (funzioni|cose|capacit)',
    'che cosa sai',
    'a cosa serve',
  ].join('|') + ')', 'i');

  // Una risposta di sole indicazioni è lunga: sotto la soglia è più probabile un frammento
  // o un errore di parsing.
  const MIN_HOWTO_REPLY_LENGTH = 80;

  // #2348 — si segnala solo se l'utente ha CHIESTO qualcosa: su una riflessione o una discussione ogni proposta è falsa.
  // Un verbo di comando in testa a una frase (imperativo, o seconda persona: «mi salvi la pagina?»), o una richiesta
  // cortese seguita da un infinito. Sentinella: tests/unit/autoFeedbackRichiesta.test.mjs.
  const VERBI_DI_COMANDO = [
    'apri', 'riapri', 'chiudi', 'richiudi', 'metti', 'rimetti', 'togli', 'leva', 'passa', 'passi', 'vai', 'torna', 'torni',
    'salva', 'salvi', 'cerca', 'cerchi', 'trova', 'trovi', 'mostra', 'mostri', 'fai', 'fammi', 'fammelo', 'fammela', 'fallo',
    'falla', 'dammi', 'dammelo', 'dammela', 'cambia', 'cambi',
    'imposta', 'imposti', 'attiva', 'attivi', 'disattiva', 'disattivi', 'accendi', 'spegni', 'sposta', 'sposti', 'aggiungi',
    'rimuovi', 'cancella', 'cancelli', 'elimina', 'elimini', 'scrivi', 'riscrivi', 'manda', 'mandi', 'invia', 'invii',
    'porta', 'porti', 'riporta', 'ingrandisci', 'rimpicciolisci', 'zooma', 'traduci', 'copia', 'copi', 'incolla',
    'scarica', 'scarichi', 'stampa', 'stampi', 'blocca', 'blocchi', 'sblocca', 'ricarica', 'ricarichi', 'riavvia',
    'aggiorna', 'segna', 'ricorda', 'leggi', 'rileggi', 'riassumi', 'prendi', 'crea', 'crei', 'ordina', 'riordina',
    'organizza', 'sistema', 'archivia', 'ripristina', 'annulla', 'rifai', 'ripeti', 'avvia', 'ferma', 'riproduci',
    'riprendi', 'alza', 'abbassa', 'silenzia', 'condividi', 'rinomina', 'sostituisci', 'correggi', 'controlla',
    'calcola', 'converti', 'genera', 'seleziona', 'evidenzia', 'collega', 'scollega', 'accedi', 'esci', 'entra',
    'carica', 'allega', 'usa', 'tieni', 'lascia', 'avvisa', 'sveglia', 'programma', 'svuota', 'pulisci', 'nascondi',
    'fissa', 'sgancia', 'duplica', 'esporta', 'importa', 'installa', 'disinstalla', 'ascolta',
  ];
  const ENCLITICHE = '(?:mi|ti|ci|vi|si|lo|la|li|le|ne|gli|glie(?:lo|la|li|le|ne)|me(?:lo|la|li|le|ne)|te(?:lo|la|li|le|ne)|ce(?:lo|la|li|le|ne))?';
  // Le parole d'apertura: l'elenco unico per comandi, domande e pareri, o «poi quanti…» e «ok quanti…» valgono diverso.
  // Niente «sì», «no» né «si»: un «si passa» impersonale non è un comando.
  const APERTURE = 'ok|okay|dai|allora|ora|adesso|poi|e|ma|pero|ecco|filo|bene|va bene|perfetto|grazie|grazie mille|ciao|buongiorno|buonasera'
    + '|scusa|scusami|senti|ehi|hey|per favore|perfavore|per piacere|per cortesia|ti prego|subito|anche|invece|pure|quindi|comunque|insomma';
  const TESTA = `(?:(?:${APERTURE})\\s+)*`;
  // «Metti che…», «fai conto…» aprono un'ipotesi, non un comando.
  const COMANDO_RE = new RegExp(`^(?:(?:${APERTURE}|mi|ci|me lo|me la|ce lo|ce la)\\s+)*(?!(?:metti|fai) (?:che|caso|il caso|conto)(?![a-z]))`
    + `(?:${VERBI_DI_COMANDO.join('|')})${ENCLITICHE}(?![a-z])`);
  // Un infinito di fare, non di dire o di capire: chi chiede di spiegare vuole parole, non un'azione.
  const INFINITO_DI_FARE = '(?!(?:dir|spiegar|raccontar|descriver|chiarir|capir|saper|conoscer|pensar|parlar|discuter|rifletter|ragionar|creder|esser|aver)[a-z]*(?![a-z]))'
    + '[a-z]{2,}(?:are|ere|ire|rre|(?:ar|er|ir|ur|or|ar)(?:mi|ti|ci|vi|lo|la|li|le|ne|gli|melo|mela|meli|mele|celo|cela|glielo|gliela))(?![a-z])';
  // «Non riesco a tradurre la pagina» chiede anche lui che la cosa si faccia (#474).
  const RICHIESTA_CORTESE_RE = new RegExp('\\b(?:puoi|potresti|riesci a|riusciresti a|sapresti|ti dispiace(?:rebbe)?|vorrei|voglio|mi serve|mi servirebbe|ho bisogno di'
    + '|non (?:riesco a|riesco|e possibile|si puo|sai|posso))\\s+(?:[a-z\']+\\s+){0,2}?'
    + INFINITO_DI_FARE);
  const RICHIESTA_CHE_RE = /\b(?:vorrei|voglio|mi piacerebbe|ho bisogno|mi serve) che\b/;

  function frasiDi(text) {
    return normalizzaDomanda(text).split(/[\n.!;:,]+|\?+/).map((s) => s.trim()).filter(Boolean);
  }

  // Una richiesta senza verbo è tale solo se nomina una funzione del manifesto (#2371.1): «voglio una finestra anonima»
  // (basta la parola che apre un titolo), «finestra in incognito» da sola (servono due parole dello stesso titolo).
  const ARTICOLO = '(?:(?:un|uno|una|il|lo|la|i|gli|le|del|della|dei|delle)\\s+|un\'|l\')?';
  const VOGLIO_RE = new RegExp(`^${TESTA}(?:voglio|vorrei|mi serv(?:e|ono|irebbe|irebbero)|ho bisogno (?:di|del|dello|della|dei)|(?:posso|potrei) avere)\\s+${ARTICOLO}(.+)$`);
  // «Guarda» sta in un titolo del manifesto, ma da solo è un verbo: «guarda lo schermo» non è una cosa nominata.
  const NUDA_RE = new RegExp(`^${TESTA}(?!guarda(?![a-z]))${ARTICOLO}(.+?)(?:\\s+(?:${APERTURE}))*$`);
  const VERBO_FINITO_RE = /\b(?:e|sono|era|ha|ho|hai|hanno|non|mi|ti|si|che|perche|come)\b/;
  const radice = (w) => w.slice(0, 6).replace(/[aeiou]+$/, '');
  const paroleForti = (t) => normalizzaDomanda(t).replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter((w) => w.length >= 4 && !TITLE_STOPWORDS.has(w)).map(radice);

  function titoliDi(capabilities) {
    const Caps = global.SN_CAPABILITIES;
    const voci = Array.isArray(capabilities) ? capabilities : (Caps ? Caps.all() : []);
    return voci.map((c) => paroleForti((c && c.title) || '')).filter((t) => t.length);
  }

  function nominaFunzione(parole, titoli, { nuda }) {
    const p = paroleForti(parole);
    if (!p.length || !normalizzaDomanda(parole).startsWith(p[0])) return false;
    return titoli.some((t) => {
      if (!nuda && t[0] === p[0]) return true;
      return t.includes(p[0]) && new Set(p.filter((r) => t.includes(r))).size >= Math.min(2, t.length);
    });
  }

  function vogliaUnaFunzione(frase, titoli) {
    const m = VOGLIO_RE.exec(frase);
    return !!m && nominaFunzione(m[1], titoli, { nuda: false });
  }

  function nominaSolo(frase, titoli) {
    if (VERBO_FINITO_RE.test(frase) || frase.split(/\s+/).length > 8) return false;
    const m = NUDA_RE.exec(frase);
    return !!m && nominaFunzione(m[1], titoli, { nuda: true });
  }

  function chiedeAzione(text, capabilities) {
    return azioneIn(text, titoliDi(capabilities));
  }

  function azioneIn(text, titoli) {
    const norm = normalizzaDomanda(text);
    if (RICHIESTA_CORTESE_RE.test(norm) || RICHIESTA_CHE_RE.test(norm)) return true;
    const frasi = frasiDi(text);
    if (frasi.some((f) => COMANDO_RE.test(f))) return true;
    if (frasi.some((f) => vogliaUnaFunzione(f, titoli))) return true;
    const sole = frasi.filter((f) => !CORTESIA_RE.test(f));
    return !/\?/.test(norm) && sole.length === 1 && nominaSolo(sole[0], titoli);
  }

  // Una domanda di parere («non trovi strano…?», «secondo te…?», «…, no?») o un'ipotesi («immagina…») è discussione, non
  // una richiesta (#2371).
  const PARERE_RE = new RegExp(`^${TESTA}(?:dimmi |mi dici )?(?:secondo te|per te|tu che|che (?:ne )?(?:pensi|dici)`
    + '|cosa (?:ne )?(?:pensi|dici)|la tua|pensi che|credi che|dici che|non (?:trovi|credi|pensi|ti sembra|ti pare|sei d\'accordo'
    + '|e vero|e cosi|e strano)|trovi (?:che|anche|giusto|normale|strano)|ti sembra|ti pare|ti piace|sei d\'accordo|e normale'
    + '|e strano|ha senso|avrebbe senso|giusto|vero|no|o no|dico bene|o sbaglio|hai (?:mai|presente|notato)|ti sei mai'
    + '|mi (?:chiedo|domando|sembra|pare)|immagina(?:mo|ti|re)?|supponi(?:amo)?|mettiamo|metti (?:che|caso|il caso)|fai conto|facciamo (?:conto|finta)|e se)(?![a-z])');
  const PARERE_OVUNQUE_RE = /\b(?:secondo (?:te|me)|per te|(?:che|cosa) ne (?:pensi|dici)|cosa pensi)\b/;

  const diParere = (q) => PARERE_OVUNQUE_RE.test(q) || q.split(/[,:]/).some((c) => PARERE_RE.test(c.trim()));

  // Una domanda conta come richiesta solo se chiede un dato (#2371.1): una quantità, una scelta, un'ora, un luogo, o
  // qualunque cosa sull'utente e sul suo computer adesso. «Perché» e «come mai» solo su un guasto o su di lui.
  const DIMMI = '(?:(?:dimmi|mi dici|mi (?:sai|puoi) dire|sai dirmi|puoi dirmi)\\s+)?';
  const DATO_RE = new RegExp(`^${TESTA}${DIMMI}(?:(?:a|di|da|in|per|con|su|entro|ogni)\\s+)?(?:quant[aeio]|qual[ei]?(?![a-z])(?!.*\\b(?:senso|motivo|ragione|miglior[ei])\\b)`
    + '|dove|dov\'|quando|che (?:ora|ore|giorno|tempo|numero|data|versione|temperatura)(?![a-z]))');
  const SU_DI_LUI_RE = /\b(?:ho|abbiamo|sto|mi|mi[oa]|miei|mie|nostr[oaie]|hai|c'e|quest[oaie]|quel(?:lo|la|li|le|l')?|oggi|domani|ieri|stasera|stanotte|adesso|acces[oaie]|spent[oaie]|aggiornat[oaie])(?![a-z])/;
  const PERCHE_RE = new RegExp(`^${TESTA}${DIMMI}(?:perche|come mai)(?![a-z])`);
  const PERCHE_SUO_RE = /\b(?:mi|mi[oa]|miei|mie|ho|non (?:riesco|funziona|funzionano|va|vanno|parte|carica|risponde))(?![a-z])/;
  const IPOTETICA_RE = /[a-z]rebbe(?:ro)?(?![a-z])/;
  // Senza punto di domanda valgono solo gli attacchi che non aprono mai una riflessione.
  const INTERROGATIVI_RE = new RegExp(`^${TESTA}(?:quant[aeio]|qual[ei]|mi dici|dimmi|elenca|elencami)(?![a-z])`);

  function chiedeUnDato(parte, { conPunto }) {
    if (PERCHE_RE.test(parte)) return PERCHE_SUO_RE.test(parte) && (conPunto || INTERROGATIVI_RE.test(parte));
    if (INTERROGATIVI_RE.test(parte)) return true;
    if (!conPunto) return false;
    return DATO_RE.test(parte) || (SU_DI_LUI_RE.test(parte) && !IPOTETICA_RE.test(parte));
  }

  // Una domanda che chiede un dato («quanti crediti ho?»): una richiesta anche lei, ma di sapere, non di fare.
  function chiedeInformazione(text) {
    return (normalizzaDomanda(text).match(/[^.!?\n;]+\??/g) || []).some((f) => {
      if (diParere(f.replace(/\?$/, ''))) return false;
      const conPunto = f.endsWith('?');
      return f.replace(/\?$/, '').split(/[,:]/).map((s) => s.trim()).filter(Boolean).some((p) => chiedeUnDato(p, { conPunto }));
    });
  }

  // Chiedere di spiegare, o dire di non aver capito, è una domanda anche senza «?» (#2349: «ho letto quel feedback e non
  // l'ho capito», anche scritto «non lho capito»).
  const SPIEGAZIONE_RE = /\b(?:spiegami|spiegamel[aoie]|spiegaci|mi spieghi|me l[oa] spieghi|raccontami|mi racconti)\b|\bnon (?:l'\s?|l\s?|lo |la |li |le |ti |ci )?(?:ho (?:ben )?capit[oaie]|capisco)\b|\bnon (?:mi )?e chiar[oa]\b/;
  const VUOLE_SAPERE_RE = /\b(?:vorrei|voglio|volevo|mi (?:interess|piacerebbe|serv)[a-z]*|ho bisogno di|puoi|potresti|fammi)\s+(?:sol[oa] |anche |di )?(?:saper|capir|conoscer|spiegar|dirmi|raccontar)/;
  const CORTESIA_RE = new RegExp(`^(?:(?:${APERTURE}|si|no|basta|tutto qui|e tutto|gentilmente|molto gentile|quando (?:puoi|vuoi|riesci|hai tempo)|appena (?:puoi|riesci)`
    + '|se (?:puoi|riesci|vuoi|ti va|non ti dispiace)|a dopo|buon[ao] (?:giornata|serata|notte))(?:\\s+|$))+$');
  // Dice o chiede qualcosa, invece di continuare il comando («… e la barra a sinistra»).
  const DICE_RE = /ɛ|\b(?:non|ho|hai|ha|abbiamo|hanno|sono|sei|era|erano|sta|stai|mi|ti|si|vorrei|voglio|volevo|puoi|penso|credo|sembra|pare|interessa|serve|quel(?:lo|la|li|le)?|quest[oaie]|perche|cos'|cosa|che cos|come|chi|dove|dov'|quando|quant[aeio]|qual[ei]?|dimmi|elenca)(?![a-z])/;
  // Attaccato al comando senza un segno in mezzo.
  const DICE_IN_FILA_RE = /\b(?:cos'ɛ|chi ha|perche (?:mi )?hai|mi chiedo|ho letto|l'hai|(?:non si|quel(?:lo|la)? [a-z]+ (?:non|ɛ|era|l'|mi)) ?[a-z]*)/;
  // Quello che segue questi comandi è il loro contenuto («scrivi a Marco: arrivo tardi»): lì conta solo una domanda aperta.
  const PORTA_CONTENUTO_RE = new RegExp(`^(?:(?:${APERTURE}|mi)\\s+)*(?:cerca|scrivi|riscrivi|manda|invia|ricorda|segna|traduci|aggiungi|crea|programma|avvisa)${ENCLITICHE}(?![a-z])`);
  const APRE_DOMANDA_RE = new RegExp(`^${TESTA}(?:perch|cos[aei']|che cos|come\\b|dove\\b|quando\\b|chi\\b|quant[aeio]|qual|mi dici|dimmi|elenca|spiega|mi spieg|raccontami)`);

  // Una parte del messaggio che non è il comando né una cortesia: un'azione secca non le risponde (#2349, #2371.1).
  // Sbagliare per eccesso costa una chiamata al modello in più; per difetto, una domanda senza risposta.
  // Senza un comando la domanda è la richiesta stessa, e l'azione scelta le risponde: «dov'è la ricevuta?» col file
  // mostrato chiude il turno (#1130).
  function domandaOltreAlComando(text) {
    if (SPIEGAZIONE_RE.test(normalizzaDomanda(text))) return true;
    const titoli = titoliDi();
    // «è» diventa «ɛ»: senza accento sarebbe la congiunzione che divide le parti.
    const norm = normalizzaDomanda(normalize(text).replace(/(^|[^a-zà-ÿ])(?:è|é|e')(?![a-zà-ÿ0-9])/g, '$1ɛ'));
    const eComando = (t) => {
      const s = t.replace(/ɛ/g, 'e');
      const sapere = s.search(VUOLE_SAPERE_RE);
      const prima = sapere < 0 ? s : s.slice(0, sapere).trim();
      return !!prima && (azioneIn(prima, titoli) || nominaSolo(prima, titoli));
    };
    const frasi = norm.split(/(?<=[.!?;])\s+|\n+/).map((f) => f.replace(/[.!?;\s]+$/, '').trim()).filter((f) => f && !CORTESIA_RE.test(f));
    const inParti = frasi.map((f) => f.split(/[,:]\s+|\s+(?:e|ma|poi|pero|anzi|invece)\s+/).map((p) => p.trim()).filter(Boolean));
    if (!inParti.some((parti) => parti.some(eComando))) return false;
    return inParti.some((parti) => {
      const primo = parti.findIndex(eComando);
      if (primo < 0) return true;
      const contenuto = PORTA_CONTENUTO_RE.test(parti[primo]);
      return parti.some((p, i) => {
        if (VUOLE_SAPERE_RE.test(p)) return true;
        if (CORTESIA_RE.test(p)) return false;
        if (eComando(p)) return !contenuto && DICE_IN_FILA_RE.test(p);
        if (contenuto && i > primo) return APRE_DOMANDA_RE.test(p);
        return DICE_RE.test(p) || p.split(/\s+/).length > 6;
      });
    });
  }

  // La voce del manifesto ha uno strumento della chat che la comanda? (capabilities.js, mappa STRUMENTO: SOLO_A_MANO
  // vuol dire nessuno). Una voce senza dichiarazione conta come senza strumento.
  function haStrumento(cap) {
    if (!cap) return false;
    const Caps = global.SN_CAPABILITIES;
    const s = cap.strumento !== undefined ? cap.strumento : (Caps && Caps.STRUMENTO ? Caps.STRUMENTO[cap.id] : undefined);
    if (!s) return false;
    return !(Caps && s === Caps.SOLO_A_MANO);
  }

  function voceDi(id, capabilities) {
    return Array.isArray(capabilities) ? capabilities.find((c) => c && c.id === id) || null : null;
  }

  function categoriaDi(cap) {
    const Caps = global.SN_CAPABILITIES;
    const cat = cap && cap.category;
    return (Caps && Caps.CATEGORIES && Caps.CATEGORIES[cat]) || cat || '';
  }

  // Parole troppo comuni per identificare una capacità.
  const TITLE_STOPWORDS = new Set([
    'una', 'uno', 'del', 'della', 'delle', 'dei', 'degli', 'dal', 'dalla',
    'nel', 'nella', 'sul', 'sulla', 'per', 'con', 'che', 'come', 'tuo', 'tua',
    'alla', 'allo', 'agli', 'gli', 'non', 'più', 'piu', 'quando', 'dove',
    'anche', 'tutto', 'tutte', 'sono', 'essere', 'fare', 'cosa', 'filo',
  ]);

  // Apostrofi e virgolette tipografici valgono quelli dritti: sulla tastiera del Mac e del
  // telefono «c’è» arriva col tipografico.
  function normalize(s) {
    return String(s || '').toLowerCase().replace(/[‘’‚‛ʼ`´“”„"]/g, "'");
  }

  // Per riconoscere una domanda: «è», «e'», «é» ed «e» sono la stessa lettera.
  function normalizzaDomanda(s) {
    return normalize(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/([aeiou])'(?![a-z0-9])/g, '$1');
  }

  function isHowtoQuestion(text) {
    return HOWTO_QUESTION_RE.test(normalizzaDomanda(text));
  }

  // Match puro coi titoli e le descrizioni del manifesto: l'id stabile della voce, o null.
  function guessCapabilityId(replyNorm, capabilities) {
    if (!capabilities || !Array.isArray(capabilities)) return null;
    // Fra le corrispondenze vince la più lunga, cioè la più specifica.
    let best = null;
    let bestLen = 0;
    for (const cap of capabilities) {
      const titleNorm = normalize(cap.title || '');
      if (titleNorm.length >= 4 && replyNorm.includes(titleNorm)) {
        if (titleNorm.length > bestLen) {
          best = cap.id;
          bestLen = titleNorm.length;
        }
      }
    }
    return best;
  }

  // Radici (prime 6 lettere) delle parole significative: bastano a far combaciare
  // «ingrandisci» con «ingrandire» senza tirare dentro un analizzatore morfologico.
  function stems(phrase) {
    const out = [];
    const words = normalize(phrase).replace(/[^a-zà-ÿ0-9\s]/g, ' ').split(/\s+/);
    for (const w of words) {
      if (w.length < 4 || TITLE_STOPWORDS.has(w)) continue;
      const s = w.slice(0, 6);
      if (!out.includes(s)) out.push(s);
    }
    return out;
  }

  // Servono almeno due radici in comune, di cui una lunga: una parola sola non identifica
  // niente. La RICHIESTA pesa il doppio: la risposta nomina di passaggio anche cose vicine.
  function matchCapabilityByWords(userText, replyText, capabilities) {
    if (!capabilities || !Array.isArray(capabilities)) return null;
    const hayOf = (t) => ` ${normalize(t).replace(/[^a-zà-ÿ0-9\s]/g, ' ')} `;
    const hayUser = hayOf(userText);
    const hayReply = hayOf(replyText);
    let best = null;
    let bestScore = 0;
    for (const cap of capabilities) {
      const st = stems(cap.title || '');
      if (st.length < 2) continue; // titolo troppo generico per decidere
      const hit = st.filter((s) => hayUser.includes(s) || hayReply.includes(s));
      if (hit.length < 2) continue;
      if (!hit.some((s) => s.length >= 5)) continue;
      const score = hit.reduce((n, s) => n + (hayUser.includes(s) ? 2 : 1), 0);
      if (score > bestScore) { best = cap.id; bestScore = score; }
    }
    return best;
  }

  // #419 — l'id della capacità spiegata a parole invece di azionarla, o null.
  function detectUncommandable(reply, replyNorm, userMessage, actions, capabilities) {
    // Un turno in cui qualcosa è stato fatto non è un turno a mani vuote.
    if (Array.isArray(actions) && actions.length) return null;
    if (reply.length < MIN_HOWTO_REPLY_LENGTH) return null;
    const user = String(userMessage || '').trim();
    if (!user) return null;
    // Chi chiede istruzioni le istruzioni le vuole: nessun buco da segnalare.
    if (isHowtoQuestion(user)) return null;
    // La risposta deve dare indicazioni manuali, non solo parlare.
    if (!MANUAL_HOWTO_PHRASES.some((p) => replyNorm.includes(p))) return null;
    // …e devono riguardare una capacità che Filo dichiara di avere.
    return matchCapabilityByWords(user, reply, capabilities)
      || guessCapabilityId(replyNorm, capabilities);
  }

  // Una funzione del manifesto senza strumento, spiegata o rifiutata invece di farla.
  function nonAzionabile(cap) {
    const titolo = String(cap.title || cap.id);
    const categoria = categoriaDi(cap);
    return {
      kind: 'capability-uncommandable',
      capabilityId: cap.id,
      capabilityTitle: titolo,
      categoria,
      genericDesc: `Funzione esistente che l'assistente non sa azionare: «${titolo}» (${cap.id}${categoria ? `, ${categoria}` : ''}). `
        + 'L\'utente gli ha chiesto di farla e l\'assistente, senza uno strumento che la comandi, gli ha spiegato come farla a mano.',
    };
  }

  // Ritorna { kind, capabilityId?, capabilityTitle?, categoria?, genericDesc }, kind fra 'capability-gap', 'complaint' e
  // 'capability-uncommandable'. `userMessage` serve ai segnali, mai a finire nel feedback.
  // `segnale`: cosa ha capito il modello che ha letto la conversazione, 'chiesto' o 'discusso' (SN_RIFIUTO_MODELLO.
  // richiesta). Vince sulle regole sulle parole, che restano per quando non l'ha scritto.
  function analyzeReply(textReply, actions, userMessage, capabilities, { segnale = '' } = {}) {
    const reply = String(textReply || '');
    if (reply.length < MIN_REPLY_LENGTH) return { kind: null };
    const user = String(userMessage || '');
    // Niente richiesta, niente segnalazione: una discussione non ha una cosa mancata da riferire (#2348).
    if (segnale === 'discusso' || !user.trim()) return { kind: null };
    const informazione = chiedeInformazione(user);
    const azione = chiedeAzione(user, capabilities) || (segnale === 'chiesto' && !informazione);
    if (!azione && !informazione) return { kind: null };

    const replyNorm = normalize(reply);

    const hasNotCapable = NOT_CAPABLE_PHRASES.some((p) => replyNorm.includes(p));
    if (hasNotCapable) {
      const capabilityId = guessCapabilityId(replyNorm, capabilities) || matchCapabilityByWords(user, reply, capabilities);
      const cap = capabilityId ? voceDi(capabilityId, capabilities) : null;
      // Una voce del manifesto non è mai una funzione mancante (#2364). Senza strumento, ed era una richiesta di farla, è
      // una funzione che l'assistente non sa azionare; con lo strumento, o chiesta come dato, non c'è niente da segnalare.
      if (cap) return !haStrumento(cap) && azione ? nonAzionabile(cap) : { kind: null };
      return { kind: 'capability-gap', capabilityId: null, genericDesc: 'Richiesta di funzione non disponibile in Filo' };
    }

    const hasComplaint = COMPLAINT_PHRASES.some((p) => replyNorm.includes(p));
    if (hasComplaint) {
      return {
        kind: 'complaint',
        genericDesc: 'Problema riscontrato durante l\'uso di una funzione di Filo',
      };
    }

    if (!azione) return { kind: null };
    const uncommandable = detectUncommandable(reply, replyNorm, user, actions, capabilities);
    const cap = uncommandable ? voceDi(uncommandable, capabilities) : null;
    if (cap && !haStrumento(cap)) return nonAzionabile(cap);

    return { kind: null };
  }

  // Payload sanitizzato per submit(): nessun URL né testo verbatim, descrizione derivata dal
  // manifesto, clientId strutturato per il dedup. Null se il kind non è un segnale valido.
  function compose(analysis, options) {
    if (!analysis || !analysis.kind) return null;
    const opts = options || {};

    if (analysis.kind === 'capability-gap') {
      const capId = String(analysis.capabilityId || 'unknown').replace(/[^a-z0-9-]/g, '-');
      // clientId strutturato per il dedup F5 (extractCapabilityGapId).
      const clientId = `auto:capability-gap:${capId}`;
      const text = analysis.genericDesc || 'Richiesta di funzione non disponibile in Filo';
      const name = analysis.capabilityId
        ? `Funzione mancante: ${analysis.capabilityId}`
        : 'Funzione richiesta non disponibile';
      return {
        text: text.slice(0, 500),
        name: name.slice(0, 100),
        clientId,
        capabilityGapId: capId,
        source: 'auto:capability-gap',
      };
    }

    if (analysis.kind === 'complaint') {
      const text = analysis.genericDesc || 'Problema riscontrato durante l\'uso di Filo';
      return {
        text: text.slice(0, 500),
        name: 'Problema segnalato automaticamente',
        clientId: 'auto:complaint',
        source: 'auto:complaint',
      };
    }

    // #419: stessa famiglia di dedup dei gap ma con un prefisso a parte, perché «non esiste» ed
    // «esiste ma l'assistente non la sa azionare» si risolvono in modi diversi.
    if (analysis.kind === 'capability-uncommandable') {
      const capId = `uncommandable-${String(analysis.capabilityId || 'unknown')}`
        .replace(/[^a-z0-9-]/g, '-');
      return {
        text: String(analysis.genericDesc || 'Funzione esistente che l\'assistente non sa azionare').slice(0, 500),
        name: `Non azionabile dall'assistente: ${analysis.capabilityTitle || analysis.capabilityId || 'sconosciuta'}`.slice(0, 100),
        clientId: `auto:capability-gap:${capId}`,
        capabilityGapId: capId,
        source: 'auto:capability-uncommandable',
      };
    }

    return null;
  }

  // L'invio anonimo parte al più una volta per voce e per versione di Filo (#2371: tre segnalazioni uguali in nove
  // minuti). Regola pura: il registro `{ versione, chiavi }` lo tiene su disco src/main/services/autoFeedbackInviati.js.
  function chiaveInvio(analysis) {
    return `${analysis && analysis.kind}:${(analysis && analysis.capabilityId) || '-'}`;
  }
  function primoInvio(registro, versione, chiave) {
    const v = String(versione || '');
    const chiavi = registro && registro.versione === v && Array.isArray(registro.chiavi) ? registro.chiavi : [];
    if (chiavi.includes(chiave)) return { invia: false, registro: { versione: v, chiavi } };
    return { invia: true, registro: { versione: v, chiavi: [...chiavi, chiave] } };
  }

  // Proposta in chat (#360): a differenza di compose() questo testo CITA la richiesta
  // dell'utente, che la legge prima di autorizzare — è ciò che la rende utile.

  // Prima frase sensata: cita l'ammissione senza trascinarsi dietro tutta la risposta.
  function firstSentence(s, max) {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    const m = /^(.{20,}?[.!?])(\s|$)/.exec(t);
    const out = m ? m[1] : t;
    return out.length > max ? `${out.slice(0, max - 1).trimEnd()}…` : out;
  }

  // Titolo breve (2-6 parole) ricavato dalla richiesta dell'utente.
  function shortTitle(userMessage, fallback) {
    const words = String(userMessage || '')
      .replace(/\s+/g, ' ')
      .replace(/["“”`]/g, '')
      // L'apostrofo dentro una parola resta: «l'utente» della rete non diventa «lutente».
      .replace(/(^|[^\p{L}])['’]+|['’]+(?![\p{L}])/gu, '$1')
      .trim()
      .split(' ')
      .filter(Boolean)
      .slice(0, 6);
    if (!words.length) return fallback;
    let t = words.join(' ').replace(/[,;:.!?]+$/, '');
    if (t.length > 60) t = `${t.slice(0, 59).trimEnd()}…`;
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function anonima() {
    if (!global.SN_SEGNALAZIONE_ANONIMA && typeof require === 'function') require('./segnalazioneAnonima.js');
    return global.SN_SEGNALAZIONE_ANONIMA;
  }

  function composeProposal(analysis, options) {
    if (!analysis || !analysis.kind) return null;
    const opts = options || {};
    const grezzo = String(opts.userMessage || '').replace(/\s+/g, ' ').trim();
    // Senza la richiesta dell'utente la segnalazione non dice niente di azionabile: meglio
    // nessuna proposta che una vuota.
    if (!grezzo) return null;
    // Chi è l'utente esce prima di tagliare, o un'email tagliata a metà sfuggirebbe alla rete (#1669).
    const pulito = (s) => anonima().ripulisci(s, opts.identita);
    const userMessage = pulito(grezzo);
    const asked = userMessage.length > 400 ? `${userMessage.slice(0, 399).trimEnd()}…` : userMessage;
    const admitted = firstSentence(pulito(opts.textReply || ''), 260);

    if (analysis.kind === 'capability-gap') {
      const parts = [`Ho chiesto a Filo: "${asked}"`];
      parts.push(admitted
        ? `Filo mi ha risposto che non può farlo: "${admitted}"`
        : 'Filo mi ha risposto che non può farlo.');
      parts.push('Mi piacerebbe che Filo sapesse fare questa cosa.');
      return {
        type: 'INVIA_FEEDBACK',
        testo: parts.join('\n').slice(0, 1500),
        titolo: shortTitle(userMessage, 'Funzione mancante'),
      };
    }

    if (analysis.kind === 'capability-uncommandable') {
      // La funzione per nome (#2348): una proposta che non la nomina non si capisce.
      const funzione = analysis.capabilityTitle ? `«${analysis.capabilityTitle}»` : 'questa cosa';
      const parts = [`Ho chiesto a Filo: "${asked}"`];
      parts.push(admitted
        ? `Filo sa fare ${funzione}, ma l'assistente non ha uno strumento per farlo e mi ha spiegato come farlo a mano ("${admitted}")`
        : `Filo sa fare ${funzione}, ma l'assistente non ha uno strumento per farlo e mi ha spiegato come farlo a mano.`);
      parts.push('Mi piacerebbe poterlo chiedere all\'assistente e basta.');
      return {
        type: 'INVIA_FEEDBACK',
        testo: parts.join('\n').slice(0, 1500),
        titolo: shortTitle(userMessage, 'Funzione non azionabile'),
      };
    }

    if (analysis.kind === 'complaint') {
      const parts = [`Stavo facendo questo in Filo: "${asked}"`];
      parts.push(admitted
        ? `Qualcosa non ha funzionato: "${admitted}"`
        : 'Qualcosa non ha funzionato.');
      return {
        type: 'INVIA_FEEDBACK',
        testo: parts.join('\n').slice(0, 1500),
        titolo: shortTitle(userMessage, 'Qualcosa non funziona'),
      };
    }

    return null;
  }

  // Bonus giornaliero crediti, PURO: il delta se il setting è ON e il bonus non è già stato
  // dato oggi, così un secondo refill nello stesso giorno non ripaga.
  function calcAutoFeedbackBonus(state, today, autoFeedbackEnabled) {
    if (!autoFeedbackEnabled) return 0;
    const last = String(state.lastAutoFeedbackBonusDate || '');
    if (last === today) return 0; // già dato oggi
    return 10; // AUTO_FEEDBACK_DAILY_BONUS
  }

  // Muta lo stato (saldo e data) e ritorna { state, bonusAdded }.
  function applyAutoFeedbackBonus(state, today, autoFeedbackEnabled) {
    const bonus = calcAutoFeedbackBonus(state, today, autoFeedbackEnabled);
    if (bonus <= 0) return { state, bonusAdded: 0 };
    state.balance += bonus;
    state.lastAutoFeedbackBonusDate = today;
    if (Array.isArray(state.rewards)) {
      state.rewards.push({ ts: Date.now(), kind: 'auto_feedback_bonus', credits: bonus });
    }
    return { state, bonusAdded: bonus };
  }

  global.SN_AUTO_FEEDBACK = {
    analyzeReply,
    compose,
    composeProposal,
    calcAutoFeedbackBonus,
    applyAutoFeedbackBonus,
    // Esposti per i test
    _NOT_CAPABLE_PHRASES: NOT_CAPABLE_PHRASES,
    _COMPLAINT_PHRASES: COMPLAINT_PHRASES,
    _MANUAL_HOWTO_PHRASES: MANUAL_HOWTO_PHRASES,
    _matchCapabilityByWords: matchCapabilityByWords,
    _isHowtoQuestion: isHowtoQuestion,
    chiedeAzione,
    chiedeInformazione,
    domandaOltreAlComando,
    chiaveInvio,
    primoInvio,
  };

})(typeof globalThis !== 'undefined' ? globalThis : self);
