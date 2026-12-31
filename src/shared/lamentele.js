// Parte di autoFeedback.js: riconosce chi dice che una funzione di Filo non gli va, e quale. PURA: gli attrezzi comuni
// (pronomi, comandi, pareri, normalizzazione) li riceve da autoFeedback.js, qui non si riscrivono.
// Regole e casi limite: tests/unit/lamentele.test.mjs.

(function (global) {
  'use strict';

  const insieme = (s) => new Set(s.trim().split(/\s+/));

  // Parole che non dicono di cosa si parla.
  const VUOTE = insieme(`
    il lo la i gli le l un uno una di del dello della dell dei degli delle d a al allo alla all ai agli alle ad da dal dallo dalla
    dall dai dagli dalle in nel nello nella nell nei negli nelle su sul sullo sulla sull sui sugli sulle con col coi per tra fra
    dentro e ed o ma pero che perche se come quando dove non no si mi ti ci vi ne me te ce ve ho ha hai hanno abbiamo c
    ogni tutto tutta tutti tutte nessun nessuno nessuna alcun alcuno alcuna altro altra altri altre stesso stessa
    mai piu sempre ancora proprio affatto niente bene male anche pure solo quasi spesso subito volte volta tanto poco troppo molto
    ormai adesso ora oggi ieri stamattina stasera qui qua li purtroppo invece praticamente improvvisamente dopo prima durante
    senza giorno giorni settimana settimane mese po colpo inizio modo parte momento
    questo questa questi queste nuovo nuova nuovi nuove filo funzione funzioni pulsante pulsanti bottone bottoni
    provato usato aperto attivato acceso premuto cliccato provo uso apro ecco ciao scusa senti dai allora poi
    sembra pare vedo fa`);

  // Cose che esistono anche fuori da Filo: da sole non nominano una sua funzione, e accanto a un'altra la fanno di altri.
  const DI_TUTTI = insieme(`
    schermo schermi finestra finestre pagina pagine sito siti web ctrl cmd tasto tasti tastiera testo testi immagine immagini
    foto video audio file link documento documenti pdf articolo computer pc mac windows linux portatile sistema batteria rete wifi internet
    connessione bluetooth volume cuffie casse microfono telecamera carta carte credito indirizzo email mail posta app
    applicazione applicazioni programma programmi desktop codice gioco giochi lettera numero mouse controllo controller
    segnale navigatore google youtube gmail drive microsoft github telefono cellulare smartphone iphone android ipad
    tablet tv televisore televisione auto macchina
    appuntamento appuntamenti documentazione assistenza cancello cancelli cartella cartelle conto conti contatto contatti contatore contatori contenuto contenuti
    fornitore fornitori errore errori permesso permessi visita visite parola parole pasto prova prove scelta scelte colore colori`);
  // Qui Filo non gira: una cosa «del telefono» o «sul telefono» è di altri qualunque sia il suo nome.
  const ALTRI_APPARECCHI = insieme('telefono cellulare smartphone iphone android ipad tablet tv televisore televisione auto macchina');
  const SUL_COMPUTER = insieme('computer pc mac windows linux portatile');
  // Cose di un browser: accanto a una funzione non ne cambiano il padrone («l'anteprima della scheda», «la modalità lettura»).
  const DI_FILO = insieme('scheda schede browser barra home lettura');
  const UNA_PAGINA = insieme('pagina pagine sito siti web pdf articolo');
  // Dicono com'è la funzione, o su cosa lavora: non di chi è («il correttore ortografico», «la ricerca dei file»).
  const QUALITA = insieme('automatico automatica automatici automatiche ortografico ortografica vocale vocali principale integrato integrata');
  const TASTO = insieme('tasto tasti');
  const SU_COSA_LAVORA = insieme('testo testi immagine immagini foto video audio file link documento documenti articolo');
  // Il titolo di una voce dice l'azione, la gente la chiama per nome: dove le parole sono altre, il nome diventa l'id della
  // voce, o il suo titolo se l'id non la distingue.
  const NOMI_COMUNI = [
    [/\bbarra (?:degli indirizzi|dell'indirizzo|(?:degli |dell')?url)(?![a-z])/g, 'address bar'],
    [/\bpagin[ae] (?:delle|di|con le) (impostazioni|preferenze)(?![a-z])/g, '$1'],
    [/\bpagina (?:iniziale|principale)(?![a-z])/g, 'home'],
    [/\b(?:ricerca|cerca|trova) (?:nella|in|dentro la) pagina(?![a-z])/g, 'ricerca'],
    [/\bcorrezione (?:automatica|ortografica)(?![a-z])/g, 'correttore'],
    [/\blettura (?:ad alta voce|vocale)(?![a-z])/g, 'read aloud'],
    [/\bmodalita (?:scura|chiara|notte|notturna)(?![a-z])/g, 'tema'],
    [/\bchat vocale(?![a-z])/g, 'voice chat'],
    [/\bcontrollo (?:del )?volume(?![a-z])/g, 'system control'],
    [/\bsalvataggio per dopo(?![a-z])/g, 'save for later'],
    [/\bimportazione (?:dei )?dati(?![a-z])/g, 'data import'],
    [/(?<!\bsched[ae] di )\bmemori(?:a|e)(?![a-z])/g, 'memory'],
    [/\binviti(?![a-z])/g, 'invites'],
    [/\bcrediti(?![a-z])/g, 'credits'],
    [/\bad ?block(?:er)?(?![a-z])/g, 'blocco pubblicita'],
  ];
  // Ce l'hanno anche i siti: da sole bastano per una proposta, non per dare il nome a una voce.
  const ANCHE_DEI_SITI = insieme('ricerca ricerche chat menu accesso impostazioni impostazione');
  const SUI_SITI_RE = /^(?:pagin[ae]|sit[oi]|pubblicita|cookie|camp[oi]|correttore)$/;
  const ALTRE_SCHEDE_RE = /\bsched[ae] (?:di memoria|di gioco)\b/;

  const parole = (s) => s.split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !VUOTE.has(w) && !/^\d+$/.test(w));
  const inizioComune = (a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n += 1; return n; };
  // Di pari lunghezza cambia solo la vocale finale, e mai «a» con «o»: «modem» non è «model», «il cancello» non è «cancella».
  const soloLUltima = (a, b) => a.length === b.length && inizioComune(a, b) === a.length - 1
    && !(/[aeio]$/.test(a) && /[aeio]$/.test(b) && !(/[ao]$/.test(a) && /[ao]$/.test(b)));
  // Singolare e plurale; sotto le cinque lettere «code» e «coda» sono parole diverse.
  const stessa = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && !soloLUltima(a, b)
    && inizioComune(a, b) >= Math.max(a.length, b.length) - 1);
  // Il nome dell'azione detta dalla voce: «traduzione» e «traduci», «notifiche» e «notifications»; non «contratto» e
  // «controllo», che cominciano solo uguale.
  const NOME_DI_AZIONE_RE = /^[aeiu]?(?:zion[ei]|sion[ei]|tur[ae]|ment[oi]|taggi[oi]?|ttor[ei])$/;
  const parente = (a, b) => {
    if (stessa(a, b)) return true;
    const n = inizioComune(a, b);
    if (soloLUltima(a, b) || n < Math.max(5, Math.min(a.length, b.length) - 2)) return false;
    return NOME_DI_AZIONE_RE.test(a.slice(n)) || (n >= 7 && a.length - n <= 2);
  };

  function crea({ normalizzaDomanda, senzaCortesia, diParere, PRONOMI, TESTA, COMANDO_RE, RICHIESTA_CORTESE_RE, RICHIESTA_CHE_RE,
    PORTA_CONTENUTO_RE, APRE_DOMANDA_RE }) {
    // «È possibile che … non …?» può essere anche un desiderio («che la barra non si veda?»): è una lamentela se il verbo
    // dice un guasto, e senza un «mai» a togliere il dubbio lo decide la risposta, che a un desiderio dice di sì.
    // Distanze col tetto: su un testo incollato lungo la ricerca non esplode.
    const NON = `\\bnon\\s{1,9}(?:(?:${PRONOMI}|[mtscv]e)\\s{1,9}){0,3}`;
    const ROTTO = '\\b(?:e|sono|sia|siano)\\s{1,9}(?:(?:sempre|ancora|di nuovo)\\s{1,9})?(?:rott|guast)[oaie](?![a-z])';
    // «Non va» da solo, o seguito da ciò che non va; «non va bene» e «non va in vacanza» no.
    const NON_VA = '(?:va|vanno|vada|vadano)(?=\\s{0,9}(?:$|[,:)]|l\'|(?:mai|piu|proprio|affatto|per niente|il|lo|la|i|gli|le|su[a-z]{0,3}\'?|ne[il][a-z]{0,3}\'?|con|oggi|dopo|da ieri|da oggi|da quando)(?![a-z])))';
    const HA_O_E = '(?:ha|hanno|e|sono)\\s{1,9}(?:(?:mai|piu|ancora|neanche|nemmeno|neppure)\\s{1,9})?';
    const NON_FUNZIONA = `(?:${NON}(?:funzion(?:a|ano|i|ino)(?![a-z])|sta(?:nno)? funzionando|${HA_O_E}funzionato|${NON_VA})`
      + `|\\b(?:ha|hanno|abbia|abbiano) smesso di (?:funzionar|andar|partir|aprir|risponder|suonar|caricar)[a-z]*|${ROTTO})`;
    // Terza persona: «non parto», «non rispondi» parlano di qualcuno.
    const NON_RISPONDE = `${NON}(?:apr(?:e|ono|a|ano)|part(?:e|ono|a|ano)|rispond(?:e|ono|a|ano)|caric(?:a|ano|hi|hino)|suon(?:a|ano|i|ino)|compa(?:re|iono|ia|iano)|avvi(?:a|ano|i|ino)`
      + `|${HA_O_E}(?:apert|partit|suonat|rispost|caricat|compars|avviat)[oaie])(?![a-z])`;
    const NON_RIESCE = `(?:${NON_RISPONDE}|${NON}riesc[a-z]*)`;
    const POSSIBILE_CHE_RE = /\bpossibile\s{1,9}che\b/;
    const ENTRO = '\\bpossibile\\s{1,9}che\\b[^.!?;\\n]{0,120}?';
    const POSSIBILE_GUASTO_RE = new RegExp(ENTRO + NON_FUNZIONA);
    const POSSIBILE_SILENZIO_RE = new RegExp(ENTRO + NON_RIESCE);
    const GUASTO_RE = new RegExp(NON_FUNZIONA);
    const SILENZIO_RE = new RegExp(NON_RIESCE);
    const GUASTO_O_SILENZIO_RE = new RegExp(`${NON_FUNZIONA}|${NON_RISPONDE}`);
    const MAI_RE = /\b(?:mai|sempre)(?![a-z])/;
    const DA_SOLO_RE = /\bda sol[oaie]\b|\bin automatico\b|\bautomaticamente\b|\ball'avvio\b/;
    // Prima del guasto: «non funziona se uso il mouse» resta un guasto.
    const IPOTESI_RE = /(?<!\bda )\b(?:se|quando|qualora)\b/;
    const DICE_DI_SI_RE = /^[\s*_]*(?:sì(?![a-zà-ÿ])|si\s*[,:.!]|certo|certamente|esatto|puoi(?! provare)|volendo|basta)/;
    const FUNZIONA_RE = /\b(?:funziona(?:no)?|va(?:nno)? (?:anche|bene|benissimo|pure|ovunque|dappertutto|regolarmente)|si apr(?:e|ono)|si caric(?:a|ano)|suona(?:no)?|rispond(?:e|ono)|partono|(?<!(?:fa|la|una|a|da|in) )parte)(?![a-z])/;
    // «Mi sembra che lo zoom non funzioni» è un parere solo dove si cerca una richiesta: qui dice il guasto.
    const DETTO_PIANO_RE = /\b(?:mi (?:chiedo|domando|sembra|pare)|hai (?:presente|notato))(?![a-z])/g;
    // «Puoi sistemarlo?» chiede di riparare la cosa: è la stessa lamentela, non un altro comando.
    const RIPARA_RE = new RegExp(`^${TESTA}(?:(?:mi|ci|me l[oa]|ce l[oa]) )?(?:(?:puoi|potresti|riesci a|riusciresti a|sapresti|devi|vorrei|voglio) )?(?:sistem|ripar|aggiust|risolv)[a-z]*\\s*`);
    const UNO_SCRITTO_RE = /\b(?:test[oi]|fras[ei]|parol[ae]|scritt[aeo]|e?mail|titol[oi]|rig(?:a|he)|messaggi[oa]?|letter[ae])(?![a-z])/;
    const A_TE_RE = /\b(?:puoi|potresti|riesci a|riusciresti a|sapresti)\b/;
    const NON_RIESCO_RE = /\bnon (?:riesco|posso|si puo|e possibile|sai)\b/;
    const CLAUSOLE_RE = /[,:]|\s(?:ma|pero|perche)(?=\s)/g;

    // «Funziona con Ctrl e +» spiega l'uso: senza un «No» davanti non smentisce niente.
    const SPIEGA_USO_RE = /^\s*(?:con|cosi|premendo|usando|tenendo|tramite|attraverso|quando|se)(?![a-z])/;
    const SOLO_LI_RE = /^\s*(?:solo|soltanto|solamente)(?![a-z])/;
    // «…, vero?» chiede ancora del guasto; «…, che faccio?» lo dà per detto e chiede altro.
    const CONFERMA_RE = /^\s*(?:vero|giusto|no|o no|o si|o sbaglio|sbaglio|per caso)\s*$/;

    // A «lo zoom non funziona sui PDF?» risponde che funziona: come il «sì» a un desiderio, toglie il guasto.
    function diceCheFunziona(reply) {
      const intera = normalizzaDomanda(String(reply || '').slice(0, 600)).replace(/^[\s*_]+/, '');
      const r = intera.replace(/^(?:(?:no|si|certo|certamente|esatto|in realta)(?![a-z])[\s,.:;!*_]*(?:che )?)*/, '');
      const inizio = /^[^.:;!?\n,]*/.exec(r)[0];
      const m = FUNZIONA_RE.exec(inizio);
      if (!m || /\b(?:non|dovrebbe|purtroppo|se|quando|perche|come)\b/.test(inizio.slice(0, m.index))) return false;
      const poi = inizio.slice(m.index + m[0].length);
      return !SOLO_LI_RE.test(poi) && (r !== intera || !SPIEGA_USO_RE.test(poi));
    }

    const senzaRiparare = (c) => (UNO_SCRITTO_RE.test(c) ? c : c.replace(RIPARA_RE, ''));
    const ordina = (c) => COMANDO_RE.test(c) || (A_TE_RE.test(c) && RICHIESTA_CORTESE_RE.test(c));
    const clausole = (s) => s.split(new RegExp(CLAUSOLE_RE.source)).map((c) => c.trim());

    // Le parole dell'utente attorno al guasto: { soggetti, dopo }, i possibili soggetti nell'ordine in cui provarli.
    // Null se non è una lamentela.
    function cosaNonVa(text, reply) {
      const norm = senzaCortesia(normalizzaDomanda(text).replace(/\bnn\b/g, 'non'));
      // «Scrivi a Marco: lo zoom non funziona», «… , traducilo»: è il contenuto di un comando.
      if (clausole(norm.replace(/[.!?;\n]+/g, ',')).some((c) => PORTA_CONTENUTO_RE.test(c))) return null;
      const diSi = DICE_DI_SI_RE.test(String(reply || '').toLowerCase());
      const funziona = diceCheFunziona(reply);
      let comandato = false;
      const prima = [];
      for (const pezzo of norm.match(/[^.!?;\n]+[.!?;\n]*/g) || []) {
        const f = pezzo.replace(/[.!?;\n]+$/, '');
        const chiede = /\?[.!?;\n]*$/.test(pezzo);
        const trovata = comandato || diParere(f.replace(DETTO_PIANO_RE, 'x')) ? null : nellaFrase(f, { chiede, diSi, funziona, prima });
        if (trovata) return trovata;
        comandato = comandato || clausole(f).some((c) => ordina(senzaRiparare(c)));
        prima.push(...clausole(f).filter((c) => !chiede || senzaRiparare(c) !== c));
      }
      return null;
    }

    function nellaFrase(f, { chiede, diSi, funziona, prima }) {
      const mai = MAI_RE.test(f);
      const possibile = POSSIBILE_CHE_RE.exec(f);
      const da = possibile ? possibile.index + possibile[0].length : 0;
      const corpo = f.slice(da);
      let re = null;
      if (possibile && POSSIBILE_GUASTO_RE.test(f)) re = GUASTO_RE;
      else if (possibile) re = POSSIBILE_SILENZIO_RE.test(f) && mai && !DA_SOLO_RE.test(f) ? SILENZIO_RE : null;
      else if (!APRE_DOMANDA_RE.test(f.trim())) re = DA_SOLO_RE.test(f) ? GUASTO_RE : GUASTO_O_SILENZIO_RE;
      const m = re && re.exec(corpo);
      if (!m) return null;
      const silenzio = !GUASTO_RE.test(m[0] + corpo.slice(m.index + m[0].length));
      const segni = [...corpo.matchAll(CLAUSOLE_RE)];
      const segno = segni.filter((s) => s.index < m.index).pop();
      const inizio = segno ? segno.index + segno[0].length : 0;
      const fine = m.index + m[0].length;
      const chiusa = segni.find((s) => s.index >= fine);
      const chiedeDelGuasto = chiede && (!chiusa || CONFERMA_RE.test(corpo.slice(chiusa.index + chiusa[0].length)));
      if (possibile ? (diSi && (!mai || silenzio)) : (chiedeDelGuasto && !mai && silenzio && diSi)) return null;
      if ((possibile || chiedeDelGuasto) && !mai && funziona) return null;
      const davanti = clausole(corpo.slice(0, segno ? segno.index : 0)).map(senzaRiparare);
      const sua = senzaRiparare(corpo.slice(inizio, m.index).trim());
      if (!possibile) {
        if (IPOTESI_RE.test(corpo.slice(0, m.index)) || davanti.some(ordina)) return null;
        if (ordina(sua) || ((RICHIESTA_CORTESE_RE.test(sua) && !NON_RIESCO_RE.test(sua)) || RICHIESTA_CHE_RE.test(sua))) return null;
      }
      const dopo = corpo.slice(fine, chiusa ? chiusa.index : undefined).trim().slice(0, 300);
      const soggetti = [];
      if (parole(sua).length) soggetti.push({ testo: sua.slice(-300) });
      // «Non va lo zoom», «si è rotto lo zoom».
      const invertito = /^(?:(?:mai|piu|proprio|affatto|per niente|ancora|bene)\s+)*((?:(?:il|lo|la|i|gli|le)\s|l').*)$/.exec(dopo);
      if (invertito) soggetti.push({ testo: invertito[1] });
      if (FILO_STESSO_RE.test(sua)) soggetti.push({ testo: 'filo' });
      // «Ho provato lo zoom, non funziona».
      if (!soggetti.length) {
        const detta = [...prima.map(senzaRiparare), ...davanti].reverse().slice(0, 3).find((c) => parole(c).length);
        if (detta) soggetti.push({ testo: detta.slice(-300), detta: true });
      }
      return { soggetti, dopo: invertito ? '' : dopo };
    }

    // «Filo non funziona», non «il filo della lavatrice».
    const FILO_STESSO_RE = /^(?:(?!il |un |l')[a-z]+ ){0,4}filo(?: (?:oggi|ora|adesso|ancora|sempre|qui))?$/;
    const NON_DI_FILO_RE = /\b(?:mi[oae]|miei|nostr[oaie]|su[oae]|suoi|quest[oaie]|quest'|quel|quell[oaie]|quell'|quei|quegli)(?![a-z])/;
    const QUI_RE = /\bquest(?:[oaie] |')(?=(?:pagin|sched|sit[oi]|finestr|chat|computer|pc|pdf|articol|document|video|foto|immagin|version|test[oi]|link)[a-z]*)|\bmio (?=(?:computer|pc|mac|portatile)(?![a-z]))/g;
    // «Ho comprato la stampante, non funziona» non parla di una cosa aperta in Filo.
    const HA_FATTO_RE = /\b(?:ho|abbiamo|avevo|hai|ha)\s+(?!provat|usat|apert|attivat|acces|premut|cliccat|cercat|messo|impostat|guardat|gia|anche|appena|sempre|mai)[a-z]+(?:t[oaie]|s[oaie])(?![a-z])/;
    // «Il timer che ho messo ieri»: precisa quale, non di chi è. «Che ho comprato» sì, e resta.
    const CHE_HO_MESSO_RE = /\bche\s+(?:(?:mi|ti|ci)\s+)?(?:ho|avevo|abbiamo|avevamo|hai|avevi)\s+(?:(?:appena|gia)\s+)?(?:mess|impostat|apert|salvat|creat|fatt|chiest|attivat|avviat|scaricat|programmat|scritt|usat)[oaie](?![a-z])/g;
    const TIPO_DI = (w) => {
      if (/^(?:su|sul|sull|sullo|sulla|sui|sugli|sulle|in|nel|nell|nello|nella|nei|negli|nelle|dentro)$/.test(w)) return 'dove';
      if (/^(?:di|del|dell|dello|della|dei|degli|delle|d|a|al|all|allo|alla|ai|agli|alle)$/.test(w)) return 'di';
      if (/^(?:con|col|coi|dopo|durante|da|dal|dall|dalla|dai|per|senza|tra|fra|verso|come)$/.test(w)) return 'altro';
      return '';
    };

    // «dopo l'aggiornamento lo zoom di questa pagina» → la cosa (zoom, pagina) e i posti nominati attorno.
    function scomponi(testo) {
      const pezzi = [];
      for (const p of testo.split(/\s+(?=(?:il|lo|la|i|gli|le)\s|l')/)) {
        if (pezzi.length && /(?:^|\s)(?:con|per|tra|fra|dopo|durante|verso|senza|come)$/.test(pezzi[pezzi.length - 1])) pezzi[pezzi.length - 1] += ` ${p}`;
        else pezzi.push(p);
      }
      const circostanza = (p) => /^(?:dopo|durante|da|dal|dall'|dalla|per|con)(?![a-z])/.test(p.trim());
      let k = pezzi.length - 1;
      while (k > 0 && (circostanza(pezzi[k]) || !parole(pezzi[k]).length)) k -= 1;
      const cosa = [];
      const dove = [];
      const complementi = new Set();
      pezzi.forEach((p, i) => {
        let tipo = 'nome';
        for (const w of p.split(/[^a-z0-9]+/).filter(Boolean)) {
          const nuovo = TIPO_DI(w);
          if (nuovo) { tipo = nuovo; continue; }
          if (!parole(w).length) continue;
          if (tipo !== 'nome') complementi.add(w);
          if (tipo === 'dove') dove.push(w);
          else if (i === k && tipo !== 'altro') cosa.push(w);
        }
      });
      return { cosa, dove, complementi, principale: pezzi[k] || '' };
    }

    // Dopo il verbo contano solo i posti («non funziona su amazon»), non il modo né il tempo.
    function postiDopo(dopo) {
      const s = dopo.replace(/\b(?:se|quando|perche|che|mentre|appena|e)\b.*$/, '')
        .replace(/\bin (?:modo|maniera|questi|questo momento|continuazione|genere|assoluto|tempo)\b.*$/, '');
      return scomponi(s).dove;
    }

    function vociDi(capabilities) {
      return capabilities.map((cap) => {
        const titolo = parole(normalizzaDomanda(cap.title || ''));
        const id = parole(normalizzaDomanda(cap.id));
        return { cap, titolo, tutte: [...titolo, ...id], testa: [...titolo.slice(0, 1), ...id] };
      });
    }

    // Una parola nomina la voce che ne porta il nome, non quella che la cita: «il mouse» non è l'anteprima delle schede.
    function chiamate(voci, cosa) {
      const inFila = (v) => v.titolo.some((_, i) => cosa.every((p, j) => v.titolo[i + j] && stessa(p, v.titolo[i + j])));
      // Di sole parole comuni vale solo un titolo detto per intero («la tastiera su schermo»).
      if (cosa.every((p) => DI_TUTTI.has(p))) return cosa.length > 1 ? voci.filter((v) => v.titolo.length === cosa.length && inFila(v)) : [];
      return voci.filter((v) => (cosa.length === 1
        ? v.testa.some((w) => stessa(cosa[0], w))
        : cosa.every((p) => v.tutte.some((w) => stessa(p, w))) && (cosa.some((p) => v.testa.some((w) => stessa(p, w))) || inFila(v))));
    }

    // { cap }, con cap null se la cosa è di Filo ma non si sa quale voce sia; null se è di altri («la lavatrice»).
    function funzioneNominata({ testo, detta }, dopo, voci) {
      const pulito = NOMI_COMUNI.reduce((s, [re, n]) => s.replace(re, n), testo.replace(CHE_HO_MESSO_RE, ' ')).replace(QUI_RE, '');
      if (detta && HA_FATTO_RE.test(pulito)) return null;
      const { cosa, dove: attorno, complementi, principale } = scomponi(pulito);
      if (NON_DI_FILO_RE.test(principale) || ALTRE_SCHEDE_RE.test(principale)) return null;
      const dove = [...attorno, ...postiDopo(dopo.replace(QUI_RE, ''))];
      const diFilo = /(?:^|\b(?:di|su|in|con|dentro) )filo$/.test(principale.trim());
      if (!cosa.length) return diFilo && dove.every((p) => !ALTRI_APPARECCHI.has(p)) ? { cap: null } : null;

      const intere = chiamate(voci, [...cosa, ...dove]);
      if (intere.length) return nome(intere, cosa);
      if ([...cosa, ...dove].some((p) => ALTRI_APPARECCHI.has(p))) return null;
      const nuda = cosa.filter((p) => !QUALITA.has(p));
      const intera = chiamate(voci, cosa);
      const certe = intera.length || !nuda.length ? intera : chiamate(voci, nuda);
      if (!certe.length && diFilo) return { cap: null };
      const forte = (p) => !DI_TUTTI.has(p) && voci.some((v) => v.testa.some((w) => parente(p, w)));
      const sue = certe.length ? certe : voci.filter((v) => cosa.some((p) => forte(p) && v.testa.some((w) => parente(p, w))));
      if (!sue.length) return null;
      // Ogni altra parola dev'essere di Filo: un complemento che la funzione non ha («di amazon») dice che è di altri. Le
      // descrizioni non contano: spiegano con parole di tutti («la banca», «il router»).
      const deiSiti = cosa.some((p) => ANCHE_DEI_SITI.has(p));
      const sullaPagina = sue.some((v) => v.titolo.some((w) => stessa(w, 'pagina')));
      const nota = (p) => forte(p) || DI_FILO.has(p) || QUALITA.has(p) || TASTO.has(p) || (SU_COSA_LAVORA.has(p) && (complementi.has(p) || !cosa.includes(p)))
        || (DI_TUTTI.has(p) ? sue : voci).some((v) => v.tutte.some((w) => stessa(p, w)));
      const suaPagina = (p) => UNA_PAGINA.has(p) && (sullaPagina || !deiSiti);
      if (!certe.length && !cosa.every((p) => nota(p) || suaPagina(p))) return null;
      // Chi lavora sulle pagine lo fa in ogni sito: «lo zoom su amazon» è di Filo, «la ricerca su amazon» no.
      const inOgniSito = !deiSiti && !cosa.some((p) => DI_FILO.has(p)) && sue.some((v) => v.titolo.some((w) => SUI_SITI_RE.test(w)));
      if (!dove.every((p) => nota(p) || suaPagina(p) || SUL_COMPUTER.has(p) || inOgniSito)) return null;
      return certe.length ? nome(certe, cosa) : { cap: null };
    }

    // Il nome si scrive solo quando è uno solo e certo.
    function nome(voci, cosa) {
      const incerta = cosa.length === 1 && ANCHE_DEI_SITI.has(cosa[0]);
      return { cap: voci.length === 1 && !incerta ? voci[0].cap : null };
    }

    // La funzione la dicono le parole dell'utente, mai quelle della risposta, che per aiutarlo ne nomina altre.
    return function lamentela(text, reply, capabilities) {
      const detto = cosaNonVa(text, reply);
      if (!detto) return null;
      const voci = vociDi(capabilities);
      for (const s of detto.soggetti) {
        const f = funzioneNominata(s, detto.dopo, voci);
        if (f) return f;
      }
      return null;
    };
  }

  global.SN_LAMENTELE = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : self);
