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
  const PRONOMI = 'mi|ti|ci|vi|si|lo|la|li|le|ne|gli|(?:me|te|ce|ve|se|glie)(?:lo|la|li|le|ne)';
  const INFINITO_NUDO = '[a-z]+(?:are|ere|ire|rre)(?![a-z])';
  const INFINITO = `[a-z]+(?:are|ere|ire|rre|(?:ar|er|ir|ur|or)(?:${PRONOMI}))`;
  const ARTICOLI = '(?:(?:un|uno|una|qualche|il|lo|la|dei|delle|degli|altr[oaie])\\s+|(?:un|l)\'\\s*)*';
  const NOMI_DI_MODO = '(?:mod[oi]|manier[ae]|sistem[ai]|verso|comand[oi]|tast[oi]|scorciatoi[ae]|opzion[ei]|funzion[ei]|impostazion[ei]'
    + '|pulsant[ei]|botton[ei]|voc[ei]|combinazion[ei]|possibilita)(?![a-z])';
  // «C'è una scorciatoia»: chiede istruzioni se è una domanda, è cortesia dopo un «se», una constatazione dopo un comando.
  const C_E_UN_MODO = `(?:c'?e|ci sono|esiste|esistono)\\s+${ARTICOLI}${NOMI_DI_MODO}`;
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
    `\\b${C_E_UN_MODO}(?!\\s+che\\s+non)`,
    `\\bqual(e\\s+|\\s*'\\s*|\\s+)e\\s+${ARTICOLI}(${NOMI_DI_MODO}|procedura)`,
    `\\bsai (come|dove|se|quale?|quando|cosa|che cosa|${INFINITO})(?![a-z])`,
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
  const ENCLITICHE = `(?:${PRONOMI})?`;
  // Le parole d'apertura: l'elenco unico per comandi, domande e pareri, o «poi quanti…» e «ok quanti…» valgono diverso.
  // Niente «sì», «no» né «si»: un «si passa» impersonale non è un comando.
  const APERTURE = 'ok|okay|dai|allora|ora|adesso|poi|e|ma|pero|ecco|filo|bene|va bene|perfetto|grazie|grazie mille|ciao|buongiorno|buonasera'
    + '|scusa|scusami|senti|ehi|hey|per favore|perfavore|per piacere|per cortesia|ti prego|subito|anche|invece|pure|quindi|comunque|insomma';
  const TESTA = `(?:(?:${APERTURE})\\s+)*`;
  // «Metti che…», «fai conto…» aprono un'ipotesi, non un comando.
  const COMANDO_RE = new RegExp(`^(?:(?:${APERTURE}|mi|ci|me lo|me la|ce lo|ce la)\\s+)*(?!(?:metti|fai) (?:che|caso|il caso|conto)(?![a-z]))`
    + `(?:${VERBI_DI_COMANDO.join('|')})${ENCLITICHE}(?![a-z])`);
  // La cortesia attorno a una richiesta («…, se è possibile», «se puoi ingrandisci…», «…, sai farlo?») non è una domanda.
  // Lo è quella che dice cosa si può («se è possibile aprirne due», «se c'è un modo per vederlo»: un infinito, un «che»)
  // o che dipende da chi la chiede («controlla se è possibile»).
  const POTENDO = '(?:(?:ti|ci|per te|per voi) )?(?:(?:(?:e|sarebbe|fosse) )?possibile|si puo|si potesse|puoi|potresti|riesci|(?:lo |la )?sai)';
  const DI_CONTORNO = '(?:tu|per te|per favore|perfavore|per piacere|grazie|subito|adesso|ora|vero|no)(?![a-z])';
  const FARLO = `(?: (?:di |a )?far(?:e(?! (?!${DI_CONTORNO})[a-z])|${PRONOMI})(?![a-z]))?(?: ${DI_CONTORNO})*`;
  const CHI_LO_CHIEDE = '(?:vedi|vedere|guarda|guardare|controlla|controllare|verifica|verificare|dimmi|dirmi|dire|dici|sapere|sai|so|capire|chiedo|chiedevo|chiedere'
    + '|domando|domandavo|scopri|scoprire|spiega|spiegami|conferma|confermami)(?: (?:anche|prima|pure|bene))?';
  const LO_CHIEDE_DAVVERO = '(?! (?:che(?![a-z])|dimm|mi dici|spiega|insegna))';
  const CORTESIA_RE = new RegExp(
    `(?<!\\b${CHI_LO_CHIEDE} )\\b(?:se|quando|appena) (?:${POTENDO}${FARLO}(?! (?:di |a |ad |anche )?${INFINITO_NUDO})`
    + `|${C_E_UN_MODO}(?!(?: [a-z']+){0,4}? (?:per|di|da|a|ad) ${INFINITO_NUDO}))${LO_CHIEDE_DAVVERO}`
    + `|(?<=(?:^|[,;:.!?\\n]) ?)(?:(?:e|ma) )?${POTENDO}${FARLO}(?= ?(?:$|\\?))`, 'g');
  // Accanto a un comando «c'è un pulsante ma non lo trovo» racconta, non chiede.
  const CONSTATAZIONE_RE = new RegExp(`(?<=[,;:.!?\\n] ?)(?:(?:e|ma|so che|lo so che) )*${C_E_UN_MODO}(?![^.!?;\\n]{0,300}\\?)[^,;:.!?\\n]*`, 'g');
  // Gli spazi si riducono prima: su un incollato di soli spazi la ricerca resterebbe lineare.
  const unSoloSpazio = (norm) => norm.replace(/[^\S\n]+/g, ' ');
  const senzaCortesia = (norm) => unSoloSpazio(norm).replace(CORTESIA_RE, ' ');
  // Un infinito di fare, non di dire o di capire: chi chiede di spiegare vuole parole, non un'azione.
  const INFINITO_DI_FARE = '(?!(?:dir|spiegar|raccontar|descriver|chiarir|capir|saper|conoscer|pensar|parlar|discuter|rifletter|ragionar|creder|esser|aver)[a-z]*(?![a-z]))'
    + `[a-z]${INFINITO}(?![a-z])`;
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

  function comanda(norm) {
    return RICHIESTA_CORTESE_RE.test(norm) || RICHIESTA_CHE_RE.test(norm)
      || frasiDi(senzaCortesia(norm)).some((f) => COMANDO_RE.test(f));
  }

  function azioneIn(text, titoli) {
    const norm = normalizzaDomanda(text);
    if (comanda(norm)) return true;
    const frasi = frasiDi(senzaCortesia(norm));
    if (frasi.some((f) => vogliaUnaFunzione(f, titoli))) return true;
    const sole = frasi.filter((f) => !SOLO_CORTESIA_RE.test(f));
    return !/\?/.test(norm) && sole.length === 1 && nominaSolo(sole[0], titoli);
  }

  // Chi dice che una cosa non gli va vuole che si sistemi: vale una richiesta, salvo che chieda un parere o una spiegazione.
  // «È possibile che … non …?» può essere anche un desiderio («che la barra non si veda?»): è una lamentela se il verbo dice
  // un guasto, e senza un «mai» a togliere il dubbio lo decide la risposta, che a un desiderio dice di sì.
  // Distanze col tetto: su un testo incollato lungo la ricerca non esplode.
  const NON = '\\bnon\\s{1,9}(?:(?:mi|ti|ci|vi|si|lo|la|li|le|ne|me|te|se)\\s{1,9}){0,3}';
  const ROTTO = '\\b(?:e|sono|sia|siano)\\s{1,9}(?:(?:sempre|ancora|di nuovo)\\s{1,9})?(?:rott|guast)[oaie](?![a-z])';
  const NON_FUNZIONA = `(?:${NON}(?:funzion(?:a|ano|i|ino)(?![a-z])|(?:va|vanno|vada|vadano)(?=\\s{0,9}(?:$|[,:)]|(?:mai|piu|proprio|affatto|per niente)(?![a-z]))))|${ROTTO})`;
  const NON_RISPONDE = `${NON}(?:apr|part|rispond|caric|suon|riesc)[a-z]*`;
  const E_POSSIBILE_CHE = '\\bpossibile\\s{1,9}che\\b[^.!?;\\n]{0,120}?';
  const GUASTO_RE = new RegExp(NON_FUNZIONA);
  const SILENZIO_RE = new RegExp(NON_RISPONDE);
  const POSSIBILE_GUASTO_RE =new RegExp(E_POSSIBILE_CHE + NON_FUNZIONA);
  const POSSIBILE_SILENZIO_RE = new RegExp(`${E_POSSIBILE_CHE}${NON_RISPONDE}`);
  const MAI_RE = /\b(?:mai|sempre)(?![a-z])/;
  const DA_SOLO_RE = /\bda sol[oaie]\b|\bin automatico\b|\bautomaticamente\b|\ball'avvio\b/;
  const IPOTESI_RE = /(?<!\bda )\b(?:se|quando|qualora)\b/;
  const DICE_DI_SI_RE = /^[\s*_]*(?:sì(?![a-zà-ÿ])|si\s*[,:.!]|certo|certamente|esatto|puoi(?! provare)|volendo|basta)/;
  // «Mi sembra che lo zoom non funzioni» è un parere solo dove si cerca una richiesta: qui dice il guasto.
  const DETTO_PIANO_RE = /\b(?:mi (?:chiedo|domando|sembra|pare)|hai (?:presente|notato))(?![a-z])/g;
  // Torna ciò che non va nelle parole dell'utente («lo zoom della pagina»), o null se non è una lamentela.
  function cosaNonVa(text, reply) {
    const diSi = DICE_DI_SI_RE.test(normalize(reply));
    const azione = comanda(normalizzaDomanda(text));
    for (const f of normalizzaDomanda(text).split(/[.!?;\n]+/)) {
      if (diParere(f.replace(DETTO_PIANO_RE, 'x'))) continue;
      const mai = MAI_RE.test(f);
      const possibile = /\bpossibile\s{1,9}che\b/.exec(f);
      let re = null;
      if (POSSIBILE_GUASTO_RE.test(f)) re = mai || !diSi ? GUASTO_RE : null;
      else if (POSSIBILE_SILENZIO_RE.test(f)) re = mai && !diSi && !DA_SOLO_RE.test(f) ? SILENZIO_RE : null;
      else if (!possibile && !azione && !IPOTESI_RE.test(f) && !APRE_DOMANDA_RE.test(f.trim())) re = GUASTO_RE;
      const corpo = possibile ? f.slice(possibile.index + possibile[0].length) : f;
      const m = re && re.exec(corpo);
      if (!m) continue;
      const prima = corpo.slice(0, m.index).split(/[,:]/).pop().trim();
      return prima || corpo.slice(m.index + m[0].length).split(/[,:]/)[0].trim();
    }
    return null;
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
  // Chi ci ripensa non chiede niente: preso per una domanda, «anzi sì, mettilo a 15» richiama il modello prima dell'OK, e
  // la sua risposta compare due volte (#3964).
  const RIPENSAMENTO = 'anzi|certo|esatto|aspetta|d\'accordo|hai ragione|ho cambiato idea|ci ho ripensato|ripensandoci|(?:mi sono|ho) sbagliat[oa]|come non detto|meglio di (?:si|no)';
  const SOLO_CORTESIA_RE = new RegExp(`^(?:(?:${APERTURE}|${RIPENSAMENTO}|si|no|basta|lascia (?:stare|perdere)|davvero|tutto qui|e tutto|gentilmente|molto gentile|quando (?:puoi|vuoi|riesci|hai tempo)|appena (?:puoi|riesci)`
    + '|se (?:puoi|riesci|vuoi|ti va|non ti dispiace)|cosi|per (?:ora|adesso|sempre)|vero|giusto|intesi|presto|veloce|velocemente|in fretta|con calma|a dopo|a domani|buonanotte|buon[ao] (?:giornata|serata|notte)|please|thanks|thank you)(?:\\s+|$))+$');
  // Dice o chiede qualcosa, invece di continuare il comando («… e la barra a sinistra»).
  const DICE_RE = /ɛ|\b(?:non|ho|hai|ha|abbiamo|hanno|sono|sei|era|erano|sta|stai|mi|ti|si|vorrei|voglio|volevo|puoi|penso|credo|sembra|pare|interessa|serve|quel(?:lo|la|li|le)?|quest[oaie]|perche|cos'|cosa|che cos|come|chi|dove|dov'|quando|quant[aeio]|qual[ei]?|dimmi|elenca)(?![a-z])/;
  // Attaccato al comando senza un segno in mezzo.
  const DICE_IN_FILA_RE = /\b(?:cos'ɛ|chi ha|perche (?:mi )?hai|mi chiedo|ho letto|l'hai|(?:non si|quel(?:lo|la)? [a-z]+ (?:non|ɛ|era|l'|mi)) ?[a-z]*)/;
  // Quello che segue questi comandi è il loro contenuto («scrivi a Marco: arrivo tardi»): lì conta solo una domanda aperta.
  const PORTA_CONTENUTO_RE = new RegExp(`^(?:(?:${APERTURE}|mi)\\s+)*(?:cerca|scrivi|riscrivi|manda|invia|ricorda|segna|traduci|aggiungi|crea|programma|avvisa)${ENCLITICHE}(?![a-z])`);
  const APRE_DOMANDA_RE = new RegExp(`^${TESTA}(?:perch|cos[aei']|che cos|come\\b|dove\\b|quando\\b|chi\\b|quant[aeio]|qual|mi dici|dimmi|elenca|spiega|mi spieg|raccontami)`);

  // Richieste che si soddisfano a parole: nessuna azione secca le chiude, nemmeno quelle dette come un comando
  // («riassumi il feedback», «dammi un parere»). L'elenco serve solo dove la forma inganna: accanto a un nome nudo
  // («apri youtube e …»), dentro un contenuto, attaccata al comando. Altrove un verbo sconosciuto richiama già il modello.
  const IMPERATIVI_DI_PAROLE = ['spiega', 'racconta', 'consiglia', 'suggerisci', 'proponi', 'descrivi', 'illustra', 'riassumi',
    'sintetizza', 'chiarisci', 'approfondisci', 'rispondi', 'confronta', 'paragona', 'commenta', 'valuta', 'giudica', 'analizza',
    'inventa', 'elenca', 'parla', 'aiuta', 'insegna', 'conferma', 'indovina', 'canta', 'recita', 'scherza','componi',
    'riscrivi', 'rileggi', 'leggi', 'calcola', 'converti', 'correggi', 'controlla', 'verifica'];
  const DICE_A_PAROLE = `(?:${IMPERATIVI_DI_PAROLE.join('|')})`;
  const RADICI_DI_PAROLE = IMPERATIVI_DI_PAROLE.map((v) => v.replace(/isci$|[aeiou]+$/, '')).join('|');
  const INDEFINITO = '(?:(?:un|uno|una|qualche|dei|degli|delle|due|tre|\\d+)\\s+|un\')';
  const NOMI_DI_PAROLE = '(?:(?:bel(?:la|l\')?|buon[ao]?|breve|piccol[oa]|tuo|tua)\\s+)?(?:spiegazion|consigli|suggeriment|propost|descrizion|riassunt|sintesi'
    + '|chiariment|rispost|confront|paragon|comment|valutazion|giudizi|analisi|parer|opinion|idea|idee|esempi|alternativ|barzellett'
    + '|battut|poesi|storiell|stori[ae]|ricett|notizi|indovinell|curiosit|aiuto|mano|significat|differenz|definizion)[a-z]*';
  const CORTESE = '(?:mi|ci|me lo|me la|puoi|potresti|riesci a|riusciresti a|sapresti|dovresti|vorrei|voglio|vorrei che|voglio che|prova a|ti va di|ti dispiace)';
  const DAMMI = '(?:da(?:mmi|cci|rmi|rci)(?![a-z])|(?:mi|ci) dai(?![a-z])'
    + `|(?:fa(?:i|mmi|cci|rmi|re|rci)|trova(?:mi)?|scrivi(?:mi)?|crea(?:mi)?|genera(?:mi)?|mostra(?:mi)?|mi serv[a-z]*|vorrei|voglio)\\s+(?:${INDEFINITO}|il |lo |la |l'|i |le )?${NOMI_DI_PAROLE}`
    + '|di\'? (?:la tua|qualcosa)|(?:mostra(?:mi)?|fammi vedere|ricordami)\\s+(?:come|cosa|perche|chi|quant[aeio]|qual[ei]?)(?![a-z])|fammi rider)';
  // La pagina intera la traduce un'azione; una frase, il modello.
  const TRADUCI = '(?:traduci(?:mi)?|tradurre|tradurmi)(?![a-z])(?!\\s*$|(?:\\s+(?:tutt[ao]|la|il|lo|quest[ao]|sta|sto|intera|in|[a-z]+ese))*\\s+(?:pagina|sito|scheda|articolo|[a-z]+ese|italiano|tedesco)(?![a-z]))';
  const CALCOLO = '\\d+(?:[.,]\\d+)? ?(?:per|x|\\*|piu|\\+|meno|diviso(?: per)?) ?\\d';
  const COSA_DA_DIRE = '(?:ricett|barzellett|battut|poesi|storiell|indovinell|curiosit|spiegazion|definizion|consigl|parer|opinion)[a-z]*';
  const VUOLE_PAROLE_RE = new RegExp(`^(?:(?:${APERTURE}|dopo|prima|infine|inoltre|intanto)\\s+)*(?:`
    + `(?:${CORTESE}\\s+)*(?:(?:${RADICI_DI_PAROLE})[a-z]*(?![a-z])|${DAMMI}|${TRADUCI})|${CALCOLO}`
    + `|(?:il |lo |la |l'|i |gli |le |altr[ie] |un altro |un'altra )${COSA_DA_DIRE}`
    + `|${INDEFINITO}${NOMI_DI_PAROLE}|(?:il |la |lo |l')(?:riassunt|sintesi|spiegazion|significat|differenz|tu[oa] )[a-z]*)`);
  // Dopo «cerca …» o «scrivi …» solo un ordine netto non è contenuto: «cerca frutta e consigli» no.
  const ORDINA_PAROLE_RE = new RegExp(`^${TESTA}(?:${DICE_A_PAROLE}${ENCLITICHE}|da(?:mmi|cci))(?![a-z])`);
  const DETERMINANTE = `(?:${INDEFINITO}|(?:il|lo|la|i|gli|le|quest[oaie]|quel(?:lo|la|li|le)?)\\s|l'|quest')`;
  const PAROLE_IN_FILA_RE = new RegExp(`(?<=[^\\s] )(?<!\\bche )${DICE_A_PAROLE}(?:(?:mi|ci|me[ln][oaie]|cel[oaie])(?![a-z])|\\s+(?:${DETERMINANTE}|che |cosa |come |perche ))`);
  // Il seguito del comando si riconosce, tutto il resto no: è la regola rovesciata (#2371.2). Un complemento comincia da
  // un articolo, una preposizione, una quantità, un luogo o un tempo, oppure è un nome col suo valore («luminosità al 50»).
  const PREPOSIZIONE = '(?:di|a|ad|da|in|con|su|per|tra|fra|senza|sopra|sotto|dentro|fuori|accanto|verso|fino|(?:d|n)e(?:l|llo|lla|i|gli|lle)|(?:a|da|su|co)(?:l|llo|lla|i|gli|lle)|(?:de|ne|a|da|su)ll\')';
  const COMPLEMENTO_RE = new RegExp(`^(?:${DETERMINANTE}|${PREPOSIZIONE}(?![a-z])(?! ?(?:che|cui)(?![a-z]))|(?:l[iì]|qu[ia]|destra|sinistra|domani|oggi|stasera|stanotte|domattina|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica`
    + '|tutt[oaie]|entramb[ie]|altr[oaie]|ogni|piu|meno|molto|ancora|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|mezz[oa])(?![a-z])|\\d)');
  const COL_SUO_VALORE_RE = /^[a-z]+ (?:a (?:destra|sinistra|\d)|al (?:\d|massimo|minimo|centro)|in (?:alto|basso)|piu [a-z]|meno [a-z]|\d|acces[oaie]|spent[oaie])/;
  const PRIMA_DEL_SEGUITO_RE = new RegExp(`^(?:(?:${APERTURE}|dopo|prima|infine|inoltre|intanto|solo|soltanto)(?:\\s+|$))+`);
  // Un nome senza articolo continua il comando solo se ne segue un altro: «apri youtube e gmail», «le schede di youtube e gmail».
  const NOME_NUDO_RE = /^[^\s]+(?:\s+[^\s]+|\s+(?:in|su|di|del|della|accanto|come)\s.*)?$/;
  const VERBO_COL_SUO_OGGETTO_RE = new RegExp(`^[^\\s]+\\s+${DETERMINANTE}`);
  const FINISCE_NUDO_RE = /(?:^|\s)(?:di|su|con|da)\s+[^\s]+$/;
  const VERBO_E_OGGETTO_RE = new RegExp(`${COMANDO_RE.source}\\s+(.+)$`);

  function finisceNudo(comando) {
    const m = VERBO_E_OGGETTO_RE.exec(comando);
    return FINISCE_NUDO_RE.test(comando) || (!!m && !COMPLEMENTO_RE.test(m[1]));
  }

  // `dopoUnNome`: la parte prima finisce con un nome nudo. Torna 'nudo' se anche questa lo è.
  function seguitoDelComando(parte, dopoUnNome) {
    if (DICE_RE.test(parte) || parte.split(/\s+/).length > 6) return '';
    const s = parte.replace(PRIMA_DEL_SEGUITO_RE, '');
    if (!s || COMPLEMENTO_RE.test(s) || COL_SUO_VALORE_RE.test(s)) return FINISCE_NUDO_RE.test(s) ? 'nudo' : 'si';
    return dopoUnNome && NOME_NUDO_RE.test(s) && !VERBO_COL_SUO_OGGETTO_RE.test(s) ? 'nudo' : '';
  }

  // Una parte che ha la forma di un comando o di un complemento può chiedere altro («fammi una lista di film», «la ricetta
  // della carbonara»): vale per servita se nomina una cosa che un'azione secca muove, o se le azioni fatte bastano per
  // tutte le parti. Una voce che manca da questi elenchi costa al più una chiamata, mai una risposta.
  const VERBI_SECCHI = ['apri', 'riapri', 'chiudi', 'richiudi', 'metti', 'rimetti', 'togli', 'leva', 'passa', 'passi', 'vai', 'torna', 'torni',
    'salva', 'salvi', 'mostra', 'mostri', 'fammi vedere', 'cambia', 'cambi', 'imposta', 'imposti', 'programma', 'attiva', 'attivi', 'disattiva',
    'disattivi', 'accendi', 'spegni', 'sposta', 'sposti', 'aggiungi', 'rimuovi', 'cancella', 'cancelli', 'elimina', 'elimini', 'porta', 'porti',
    'riporta', 'ingrandisci', 'rimpicciolisci', 'zooma', 'traduci', 'copia', 'scarica', 'stampa', 'blocca', 'blocchi', 'sblocca', 'ricarica',
    'riavvia', 'aggiorna', 'ripristina', 'annulla', 'avvia', 'ferma', 'riproduci', 'riprendi', 'alza', 'abbassa', 'silenzia', 'svuota',
    'nascondi', 'fissa', 'sgancia', 'duplica', 'fallo', 'falla', 'tieni', 'lascia'];
  const CON_VERBO_SECCO_RE = new RegExp(`^(?:${VERBI_SECCHI.join('|')})${ENCLITICHE}(?:\\s+|$)`);
  const COSA_DI_FILO = '(?:tem[ai]|modalita|sfond[oi]|color[ei]|accento|font|caratter[ei]|zoom|barr[ae]|sidebar|sched[ae]|tab|finestr[ae]|pagin[ae]|sit[oi]|volume|audio'
    + '|musica|luminosita|schermo|wi-?fi|bluetooth|rete|timer|svegli[ae]|promemoria|notific(?:a|he)|animazion[ei]|cursore|icon[ae]|home'
    + '|impostazion[ei]|preferit[oi]|segnalibr[oi]|cronologia|download|modul[oi]|menu|suon[oi]|computer|pc)';
  const COSA_DI_FILO_RE = new RegExp(`^${COSA_DI_FILO}$`);
  // Senza un verbo secco davanti sono una richiesta: «… e un testo per Marta».
  const COSA_COL_VERBO_RE = /^(?:test[oi]|file|link|immagin[ei]|foto|video|canzon[ei]|appunt[oi]|event[oi])$/;
  const NOMINA_UNA_COSA_RE = new RegExp(`(?<![a-z])${COSA_DI_FILO}(?![a-z])`);
  const SOLO_PREPOSIZIONE_RE = new RegExp(`^${PREPOSIZIONE}$`);
  const PAROLA_VUOTA_RE = new RegExp(`^(?:${PREPOSIZIONE}|un|uno|una|qualche|dei|degli|delle|il|lo|la|i|gli|le|l|mi[oa]|miei|mie|e|ed|o|anche|solo|cosi|\\d.*`
    + '|subito|adesso|ora|qu[ia]|l[iì]|tutt[oaie]|entramb[ie]|altr[oaie]?|ogni|piu|meno|molto|poco|un po|ancora|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|mezz[oa]'
    + '|nuov[oaie]|ultim[oaie]|prim[oaie]|second[oaie]|prossim[oaie]|precedent[ei]|stess[oaie]|grand[ei]|piccol[oaie]|fort[ei]|pian[oaie]|alt[oaie]|bass[oaie]'
    + '|scur[oaie]|chiar[oaie]|acces[oaie]|spent[oaie]|chius[oaie]|apert[oaie]|massimo|minimo|centro|destra|sinistra|indietro|avanti|pausa|muto|intero|dopo'
    + '|domani|oggi|stasera|stanotte|domattina|mattina|mattino|sera|notte|mezzogiorno|mezzanotte|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica'
    + '|second[oi]|minut[oi]|or[ae]|quart[oi]|giorn[oi]|settiman[ae]|fa)$');
  // Il resto di un orario o di una durata, non un'altra cosa: «alle 7 e un quarto», «alle 6 e 30 per la palestra».
  const ORA = '(?:\\d{1,2}|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici|mezzogiorno|mezzanotte|or[ae]|minut[oi])';
  const RESTO_DELL_ORA_RE = new RegExp(`(?<=(?<![a-z0-9])${ORA}) (?:e|ed) (?=(?:(?:un|tre) quart[oi]|mezz[oa]|\\d{1,2}`
    + '|cinque|dieci|quindici|venti|venticinque|trenta|trentacinque|quaranta|quarantacinque|cinquanta|cinquantacinque)'
    + '(?=$|[,.;:!?\\n]| (?:minut|second|(?:di|del|della|da|dal|con|in|a|al|domani|domattina|oggi|stasera|stanotte|ogni|e|ed|che|poi|per(?! \\d))(?![a-z]))))', 'g');
  // Due orari sono due sveglie: «alle 7 e alle 8», «una alle 7 e una alle 8».
  const A_UN_ORA_RE = /(?<![a-z])all(?:e |')\s?[a-z0-9]/;
  const UN_ALTRA_RE = /^(?:un|uno|una|un altro|un'altra) (?:all(?:e|'|a)|di|da|tra|fra|per)(?![a-z])/;
  // Una qualità in più della cosa di prima: «sfondo blu e nero», «più piccola e trasparente».
  const QUALITA_RE = new RegExp('^(?:(?:piu|meno|molto|poco|un po|tutt[oaie]|anche|quasi) )*(?:bianc|ner|ross|verd|blu|azzurr|celest|giall|arancion|viola?|rosa|marron|grigi|beige|turches'
    + '|dorat|argentat|tond|cald|fredd|tenu|morbid|semplic|sottil|leggibil|spess|larg|strett|vivac|scur|chiar|grand|piccol|pulit|elegant|trasparent|brillant|opac)[a-z]{0,3}(?: (?:chiar|scur)[oaie])?$');
  // Il motivo di un comando non aspetta risposta: «aumenta la luminosità, non vedo niente».
  const MOTIVO_RE = new RegExp(`^(?:(?:${APERTURE}|che|perche|tanto) )*(?:`
    + 'non (?:ci |si |lo |la |li |le )?(?:(?:vedo|sento|leggo|vede|sente|legge)|riesco a (?:veder|legger|sentir|dormir|concentrar)[a-z]*)(?: (?:niente|nulla|bene|piu|quasi|molto|tanto))*'
    + '|mi (?:brucia|bruciano|fa male|fanno male|stanca|stancano|da fastidio|danno fastidio|distrae|distraggono|acceca)(?: [a-z\']+){0,3}'
    + '|ho (?:sonno|freddo|fretta|(?:un po di )?mal di testa|gli occhi stanchi|una riunione|ospiti)'
    + '|(?:devo|vado a|sto per) (?:dormire|uscire|andare|lavorare|studiare|leggere|riposare|concentrarmi|partire|telefonare|mangiare|cucinare|pagare)(?: [a-z\']+){0,3}'
    + '|sto (?:telefonando|dormendo|lavorando|studiando|leggendo|registrando|parlando)(?: [a-z\']+){0,3}'
    + '|(?:(?:e|c\'e|fa) )(?:troppo|troppa|molto) [a-z]+(?: [a-z\']+){0,2}|(?:e|sono) (?:tardi|buio|notte|stanc[oa]|di fretta|in riunione|al telefono|al buio|a letto))$');
  const nonChiede = (p) => SOLO_CORTESIA_RE.test(p) || MOTIVO_RE.test(p.replace(/ɛ/g, 'e'));
  // Verbi che fanno una cosa per ogni nome («apri youtube e gmail»), e verbi che un'azione sola fa su tutto l'elenco.
  const UNO_PER_NOME_RE = new RegExp(`^(?:(?:${APERTURE}|mi) )*(?:apri|riapri|vai|passa|accendi|riaccendi|spegni|attiva|disattiva|avvia)${ENCLITICHE}(?! (?:l[aei] )?(?:tutt[ei] l[ei] )?sched[ae] d)(?![a-z])`);
  const SU_TUTTO_L_ELENCO_RE = new RegExp(`^(?:(?:${APERTURE}|mi) )*(?:blocca|blocchi|sblocca|nascondi|mostra|togli|leva|disattiva|attiva|rimuovi|elimina|cancella|silenzia|chiudi|ferma)(?![a-z])`);
  const NOME_COL_SUO_ARTICOLO_RE = new RegExp(`^(?:il |lo |la |l'|i |gli |le )(?!${NOMI_DI_PAROLE})[^\\s']+(?: [^\\s']+)?$`);
  const VERSO_UN_POSTO_RE = /^(?:su|a|in) [^\s']+$/;
  // Dice meglio il comando di prima («alza il volume, mettilo al massimo»); «salva per dopo» chiude già la scheda.
  const PRECISA_RE = /^(?:(?:metti|porta|tieni|lascia|fal)l[oaei](?![a-z])|chiudil[ao]$)/;
  const precisa = (s, prima) => PRECISA_RE.test(s) && (!s.startsWith('chiudi') || /\bper dopo$/.test(prima));
  const CHIEDE_CORTESE_RE = new RegExp(`^(?:${CORTESE}|mi serv[a-z]*|ho bisogno)\\s`);
  const VA_IN_UN_POSTO_RE = /^(?:apri|riapri|chiudi|richiudi|(?:vai|passa|torna|porta(?:mi)?) (?:su|a|in))\s+[^\s']+(?:\s+[^\s']+)?$/;
  const IMPERATIVO_IGNOTO_RE = /^[a-z]{3,}\s+/;
  // «puoi alzare il volume e abbassare la luminosità?»: il secondo infinito segue la cortesia del primo.
  const INFINITO_IN_TESTA_RE = new RegExp(`^${INFINITO_NUDO}\\s+`);
  const NON_FARE_RE =new RegExp(`^${TESTA}non ${INFINITO_NUDO}`);
  // Guardare e dire cosa si vede è una richiesta sola (#2593).
  const GUARDA_RE = new RegExp(`^${TESTA}(?:guarda|osserva|vedi|leggi)(?![a-z])`);

  // 'filo': la serve un'azione secca; 'coda': completa la parte prima («alle 8», «di gmail»); '': da contare.
  function cheParte(parte, titoli) {
    const s = parte.replace(/ɛ/g, 'e').replace(PRIMA_DEL_SEGUITO_RE, '').replace(/^(?:(?:mi|ci|me lo|me la)\s+)+/, '');
    const verbo = CON_VERBO_SECCO_RE.exec(s);
    if (!verbo && (CHIEDE_CORTESE_RE.test(parte) || CHIEDE_CORTESE_RE.test(s))) return NOMINA_UNA_COSA_RE.test(s) ? 'filo' : '';
    if (!verbo && COMANDO_RE.test(s)) return '';
    const resto = verbo ? s.slice(verbo[0].length) : s;
    const parole = resto.split(/[\s']+/).filter(Boolean);
    const piene = parole.filter((w) => !PAROLA_VUOTA_RE.test(w));
    const daSola = !verbo && SOLO_PREPOSIZIONE_RE.test(parole[0] || '');
    if (!piene.length) return verbo ? 'filo' : 'coda';
    if (COSA_DI_FILO_RE.test(piene[0]) || nominaFunzione(resto, titoli, { nuda: true })) return daSola ? 'coda' : 'filo';
    if (verbo && COSA_COL_VERBO_RE.test(piene[0])) return 'filo';
    if (verbo) return VA_IN_UN_POSTO_RE.test(s) && !COMPLEMENTO_RE.test(resto.replace(/^(?:su|a|in)\s+/, '')) ? 'filo' : '';
    return piene.length === 1 && (daSola || SOLO_PREPOSIZIONE_RE.test(parole[parole.indexOf(piene[0]) - 1] || '')) ? 'coda' : '';
  }

  // Un comando che le regole sui verbi non vedono, ma che il modello ha capito ed eseguito: una cosa di Filo nominata da
  // sola («modalità notte») o dopo un verbo ignoto o scritto male («meti il tema scuro»), o un divieto («non mostrare…»).
  function comandoNonDetto(p, titoli) {
    if (NON_FARE_RE.test(p)) return true;
    const s = p.replace(/^(?:mi|ci) /, '');
    if (DICE_RE.test(s) || APRE_DOMANDA_RE.test(s) || GUARDA_RE.test(s)) return false;
    return cheParte(s, titoli) === 'filo' || dopoUnVerbo(s, IMPERATIVO_IGNOTO_RE, titoli);
  }
  const dopoUnVerbo = (p, verbo, titoli) => verbo.test(p) && cheParte(p.replace(verbo, ''), titoli) === 'filo';

  // Una parte del messaggio che non è il comando, il suo seguito né una cortesia: un'azione secca non le risponde
  // (#2349, #2371.1, #2371.2). Sbagliare per eccesso costa una chiamata in più; per difetto, una domanda senza risposta.
  // Senza un comando la domanda è la richiesta stessa, e l'azione scelta le risponde: «dov'è la ricevuta?» col file
  // mostrato chiude il turno (#1130). `azioni`: quante ne ha fatte il giro.
  function domandaOltreAlComando(text, { azioni = 1 } = {}) {
    if (SPIEGAZIONE_RE.test(normalizzaDomanda(text))) return true;
    const titoli = titoliDi();
    // «è» diventa «ɛ»: senza accento sarebbe la congiunzione che divide le parti.
    const norm = normalizzaDomanda(normalize(text).replace(/(^|[^a-zà-ÿ])(?:è|é|e')(?![a-zà-ÿ0-9])/g, '$1ɛ'))
      .replace(RESTO_DELL_ORA_RE, ' ').replace(/(?<=\d) ?\+ ?(?=\d)/g, '+');
    const eComando = (t) => {
      const s = t.replace(/ɛ/g, 'e');
      const sapere = s.search(VUOLE_SAPERE_RE);
      const prima = sapere < 0 ? s : s.slice(0, sapere).trim();
      return !!prima && (azioneIn(prima, titoli) || nominaSolo(prima, titoli));
    };
    const frasi = norm.split(/(?<=[.!?;])\s+|\n+/).map((f) => f.replace(/[.!?;\s]+$/, '').trim()).filter((f) => /[\p{L}\p{N}]/u.test(f) && !nonChiede(f));
    const inParti = frasi.map((f) => f.split(/[,:]\s+|,(?=[a-z])|\s+(?:e|ed|ma|poi|pero|anzi|invece|quindi|infine|inoltre|&|\+)\s+/).map((p) => p.trim()).filter((p) => /[\p{L}\p{N}]/u.test(p))
      .map((p) => ({ p, comando: eComando(p), parole: VUOLE_PAROLE_RE.test(p) })));
    const tutte = inParti.flat();
    if (!tutte.some((x) => x.comando)) {
      const muto = tutte.find((x) => !x.parole && comandoNonDetto(x.p, titoli)) || comandoIgnoto(tutte);
      if (!muto) return false;
      muto.comando = true;
    }
    const unAzione = tutte.some((x) => x.comando && !x.parole);
    let diFilo = 0;
    let daContare = 0;
    const conta = (p, { soloVerbi = false } = {}) => {
      const che = cheParte(p, titoli);
      if (che === 'filo') diFilo += 1;
      else if (!che && !soloVerbi) daContare += 1;
      return false;
    };
    const altro = inParti.some((parti) => {
      const primo = parti.findIndex((x) => x.comando);
      if (primo < 0) return true;
      const contenuto = PORTA_CONTENUTO_RE.test(parti[primo].p);
      let dopoUnNome = false;
      let unoPerNome = false;
      let elenco = false;
      return parti.some(({ p, comando, parole }, i) => {
        const nomePrima = dopoUnNome;
        // Un nome da solo può essere metà di una coppia: «romeo e giulietta».
        dopoUnNome = comando && (finisceNudo(p) || !/\s/.test(p));
        if (comando) {
          unoPerNome = UNO_PER_NOME_RE.test(p);
          elenco = SU_TUTTO_L_ELENCO_RE.test(p) && !cheParte(p, titoli);
        }
        if (VUOLE_SAPERE_RE.test(p)) return true;
        if (nonChiede(p) || !senzaCortesia(p.replace(/ɛ/g, 'e')).trim()) return false;
        if (contenuto && i > primo) {
          return APRE_DOMANDA_RE.test(p) || (unAzione && ORDINA_PAROLE_RE.test(p)) || (comando && conta(p, { soloVerbi: true }));
        }
        if (parole && unAzione) return true;
        const s = p.replace(PRIMA_DEL_SEGUITO_RE, '');
        const prima = i ? parti[i - 1].p : '';
        if (i > primo && precisa(s, prima)) return false;
        if (comando) return (!contenuto && (DICE_IN_FILA_RE.test(p) || PAROLE_IN_FILA_RE.test(p))) || conta(p);
        const seguito = dopoUnVerbo(p, INFINITO_IN_TESTA_RE, titoli) ? 'si' : seguitoDelComando(p, nomePrima);
        dopoUnNome = seguito === 'nudo';
        const s = p.replace(PRIMA_DEL_SEGUITO_RE, '');
        if (i > primo && (QUALITA_RE.test(s) || (elenco && NOME_COL_SUO_ARTICOLO_RE.test(s) && !cheParte(s, titoli)))) return false;
        const prima = i ? parti[i - 1].p : '';
        if (UN_ALTRA_RE.test(s) || (A_UN_ORA_RE.test(s) && A_UN_ORA_RE.test(prima)) || (unoPerNome && VERSO_UN_POSTO_RE.test(s))) {
          diFilo += 1;
          return false;
        }
        // «tema scuro e accento verde»: senza articolo né verbo può essere una cosa in più da fare, e lo dicono le azioni.
        if (!seguito) return DICE_RE.test(p) || p.split(/\s+/).length > 6 || conta(p);
        if (seguito !== 'nudo' || COMPLEMENTO_RE.test(p)) return conta(p);
        if (unoPerNome) diFilo += 1;
        return false;
      });
    });
    return altro || diFilo + daContare > azioni;
  }

  // Un comando detto con parole che nessuna regola conosce («dark mode e che ore sono»): l'azione è partita, quindi c'è.
  // È la prima parte che non chiede parole; dopo una domanda serve più di un nome solo («la bolletta di luce e gas»).
  function comandoIgnoto(tutte) {
    const utili = tutte.filter((x) => !nonChiede(x.p));
    const domanda = (x) => x.parole || DICE_RE.test(x.p) || APRE_DOMANDA_RE.test(x.p);
    if (utili.length < 2 || utili.some((x) => GUARDA_RE.test(x.p))) return null;
    if (!domanda(utili[0])) return utili[0];
    return utili.find((x) => !domanda(x) && (utili[0].parole || (/\s/.test(x.p) && !COMPLEMENTO_RE.test(x.p.replace(PRIMA_DEL_SEGUITO_RE, ''))))) || null;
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
    const norm = unSoloSpazio(normalizzaDomanda(text));
    const nudo = senzaCortesia(norm);
    const testo = nudo !== norm && chiedeAzione(nudo) ? nudo : norm;
    const comanda = frasiDi(testo).some((f) => COMANDO_RE.test(f));
    return HOWTO_QUESTION_RE.test(comanda ? testo.replace(CONSTATAZIONE_RE, ' ') : testo);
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

  // L'utente dice che una funzione non gli va, e Filo gli risponde solo a parole. Vale anche per una funzione che ha il suo
  // strumento: qui non manca lo strumento, è la funzione che non va.
  // La funzione la dicono le parole dell'utente, mai quelle della risposta, che per aiutarlo ne nomina altre. Il nome si
  // scrive solo quando è uno solo e certo: altrimenti la segnalazione porta la frase dell'utente e nessun nome.
  const PAROLE_GENERICHE = /^(?:funzion[ei]|pulsant[ei]|botton[ei]|sempre|ancora|proprio|questo)$/;
  const NON_DI_FILO_RE = /\b(?:mi[oae]|miei|nostr[oaie]|su[oae]|suoi|quest[oaie]|quest'|quel|quell[oaie]|quell'|quei|quegli)(?![a-z])/;
  const paroleDi = (s) => normalizzaDomanda(s).split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !TITLE_STOPWORDS.has(w) && !PAROLE_GENERICHE.test(w));
  const inizioComune = (a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n += 1; return n; };
  // Singolare e plurale; sotto le cinque lettere «code» e «coda» sono parole diverse.
  const stessaParola = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && inizioComune(a, b) >= Math.max(a.length, b.length) - 1);
  // Torna { cap }, con cap null se la cosa è di Filo ma non si sa quale voce sia; null se non è di Filo («la lavatrice»).
  function funzioneNominata(cosa, capabilities) {
    if (/^(?:ma |e |pero )*filo$/.test(cosa)) return { cap: null };
    const parole = paroleDi(cosa);
    if (!parole.length || NON_DI_FILO_RE.test(cosa)) return null;
    const voci = capabilities.map((cap) => {
      const titolo = paroleDi(cap.title || '');
      const id = paroleDi(cap.id);
      return { cap, tutte: [...titolo, ...id], testa: [...titolo.slice(0, 1), ...id] };
    });
    // Una parola sola nomina la voce che ne porta il nome, non quella che la cita: «il mouse» non è l'anteprima delle schede.
    const certe = voci.filter((v) => parole.every((p) => (parole.length > 1 ? v.tutte : v.testa).some((w) => stessaParola(p, w))));
    if (certe.length) return { cap: certe.length === 1 ? certe[0].cap : null };
    // «La traduzione» è di chi traduce: basta a dire che è di Filo, non quale voce sia.
    const vicina = voci.some((v) => v.testa.some((w) => stessaParola(parole[0], w)
      || inizioComune(parole[0], w) >= Math.max(5, Math.min(parole[0].length, w.length) - 2)));
    return vicina ? { cap: null } : null;
  }

  function guastoDettoDallUtente(user, reply, replyNorm, actions, capabilities) {
    if (!Array.isArray(capabilities) || (Array.isArray(actions) && actions.length)) return null;
    if (![...MANUAL_HOWTO_PHRASES, ...NOT_CAPABLE_PHRASES, ...COMPLAINT_PHRASES].some((p) => replyNorm.includes(p))) return null;
    const cosa = cosaNonVa(user, reply);
    const nominata = cosa && funzioneNominata(cosa, capabilities);
    if (!nominata) return null;
    const { cap } = nominata;
    if (!cap) {
      return {
        kind: 'complaint',
        dallUtente: true,
        genericDesc: 'Un utente dice che una funzione di Filo non gli va. L\'assistente gli ha risposto solo a parole.',
      };
    }
    const titolo = String(cap.title || cap.id);
    return {
      kind: 'complaint',
      dallUtente: true,
      capabilityId: cap.id,
      capabilityTitle: titolo,
      categoria: categoriaDi(cap),
      genericDesc: `Un utente dice che una funzione di Filo non gli va: «${titolo}» (${cap.id}). L'assistente gli ha risposto solo a parole.`,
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
    const replyNorm = normalize(reply);
    const guasto = guastoDettoDallUtente(user, reply, replyNorm, actions, capabilities);
    if (guasto) return guasto;
    const informazione = chiedeInformazione(user);
    const azione = chiedeAzione(user, capabilities) || (segnale === 'chiesto' && !informazione);
    if (!azione && !informazione) return { kind: null };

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
      const parts = analysis.dallUtente
        ? [`Ho scritto a Filo: "${asked}"`, `Filo mi ha risposto solo a parole${admitted ? `: "${admitted}"` : '.'}`,
          analysis.capabilityTitle ? `Mi piacerebbe che «${analysis.capabilityTitle}» funzionasse.` : 'Mi piacerebbe che funzionasse.']
        : [`Stavo facendo questo in Filo: "${asked}"`, admitted ? `Qualcosa non ha funzionato: "${admitted}"` : 'Qualcosa non ha funzionato.'];
      return {
        type: 'INVIA_FEEDBACK',
        testo: parts.join('\n').slice(0, 1500),
        titolo: analysis.dallUtente && analysis.capabilityTitle ? `Non va: ${analysis.capabilityTitle}`.slice(0, 100) : shortTitle(userMessage, 'Qualcosa non funziona'),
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
