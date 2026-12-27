// Le etichette dei codici con le maiuscole («Codice Abbonamento», «Event code:», #1834), che dalla forma somigliano a un
// servizio («Telegram code»), e quelle di più parole. Le regole le ha pavimento.js; le parole comuni arrivano dal
// dizionario di Filo (nomiComuni.js), e senza restano coperte. Prove: tests/unit/pavimentoEtichetteMaiuscole.test.mjs.

(function (global) {
  'use strict';

  const nomiComuni = new Set();
  // I servizi che mandano codici d'accesso, un elenco solo per le maiuscole (nomiComuni.js) e per le etichette di più
  // parole («Il codice steam guard»). Serve dove la forma non basta («Compass Code:»): ci stanno tutti i marchi di
  // brands.js (sentinella) e i nomi che sono anche parole comuni.
  const SERVIZI = new Set((
    'paypal stripe venmo wise revolut chase wellsfargo bankofamerica unicredit intesa intesasanpaolo isybank poste bancoposta nexi bper bancobpm bnl'
    + ' montepaschi mediolanum fineco inps agenziaentrate agenziadelleentrate spid aruba telepass brt gls dhl coinbase binance metamask kraken ledger'
    + ' google gmail microsoft outlook office365 apple icloud dropbox yahoo proton facebook instagram whatsapp twitter linkedin tiktok telegram discord'
    + ' netflix youtube steam amazon ebay aliexpress shopify github gitlab'
    // Messaggi e social
    + ' signal line messenger skype slack zoom teams meta threads medium kick rumble clubhouse snap twitch tinder bumble hinge libero alice tiscali'
    + ' virgilio session wire element matrix mastodon truth match happn raya once badoo remind'
    // Banche, pagamenti, investimenti
    + ' agricole citi republic tide trust current scalable illimity postepay sella prima hype buddy young conio visa square cash affirm chime varo'
    + ' starling capital ally express karma fidelity vanguard discover stash acorns plaid toast clover curve oval vivid gemini blockchain exodus phantom'
    + ' bolt america navy federal citizens regions nationwide virgin money compass banco desio mercury ramp gusto barclays santander monzo klarna'
    // Assicurazioni, sanità, uffici pubblici
    + ' generali reale mutua unipol allianz zurich fascicolo sanitario agenzia entrate'
    // Telefonia, tv, energia
    + ' vodafone wind sky orange three sprint mint cricket boost visible edison octopus max paramount peacock tidal pandora audible kindle disney prime'
    + ' tre very iliad fastweb now plenitude verti iren hera'
    // Viaggi, auto, casa, acquisti
    + ' uber lime grab hopper kayak italo booking subito wish shop coop penny decathlon nike zara mango indeed monster nest ring blink echo eat target'
    + ' idealista immobiliare enjoy bird dott free delta united southwest frontier spirit alaska buy tesla ford honda smart tile rover calm headspace'
    // Giochi e scommesse
    + ' sisal snai bet better planet origin epic riot blizzard battle nintendo playstation xbox clash rockstar'
    // Account e lavoro
    + ' duo authenticator keeper samsung sony adobe notion obsidian azure oracle loom miro intercom superhuman box mega linear cursor render plus canvas'
    + ' clever brave opera chrome firefox safari perplexity copilot mistral grok claude workday'
  ).split(' '));
  // Un nome tenuto insieme da un legame è di un ente («Bank of America», «Agenzia delle Entrate»), e i pezzi sono comuni.
  const LEGAME = '(?:of|and|&|delle?|dell[ao]|degli|dei|di|du|des?)';
  const HA_UN_LEGAME = new RegExp(`(?:^|\\s)${LEGAME}(?=\\s)`, 'i');
  // Le parole maiuscole attaccate prima del nome sono dello stesso nome: «Steam Guard code».
  const MAIUSCOLE_PRIMA = new RegExp(`(?<![\\p{L}\\p{N}.&'’-])(?:\\p{Lu}[\\p{L}\\p{N}&'’-]*(?:\\.[\\p{L}\\p{N}]+)*[ \\t]+(?:${LEGAME}[ \\t]+)?)+$`, 'u');
  const NOME_DEL_CODICE = /codic[ei]|codes?/i;
  // In testa alla frase la maiuscola è della frase; in mezzo è di un nome proprio.
  const IN_TESTA = /(?:^|[.!?:;|•·–—>)\]}\n-])[\s"'«“‘([*_#]*$/;
  // In «Crypto.com code» e «6-Digit code» la parola prima di «code» è un pezzo di un'altra.
  const PEZZO_DI_PAROLA = /[\p{L}\p{N}.'’&_@/-]$/u;
  // «Il codice di Anna» in mezzo alla frase è di una persona, anche se il nome sta nel dizionario.
  const DI_UNA_PERSONA = /^(?:codic[ei]\s+di|[Cc]odes?\s+of)\s+\p{Lu}\p{Ll}/u;
  // Davanti a «code» in testa alla riga non dicono di che cosa è il codice: «Enter code: 482913», «Valid code», «Ton code».
  const NON_E_UN_NOME = new RegExp('^(?:use|enter|insert|type|input|get|got|send|sent|resend|copy|paste|scan|show|submit|apply|add|give|provide'
    + '|request|need|have|here|and|with|see|read|dial|tap|press|say|tell|text|ask|not|any|some|each|every|correct|wrong|right|valid|invalid'
    + '|last|first|next|current|old|other|another|final|full|short|long|only|generated|received|requested|expired'
    + '|corrett[oi]|sbagliat[oi]|valid[oi]|generat[oi]|richiest[oi]|inserit[oi]|digitat[oi]|complet[oi]|attuale|corrente|ultimo|primo'
    + '|der|die|das|den|dem|des|une?|les|per|con|che|non|qui)$');
  // Codici che a volte fanno entrare, consegnare o pagare («Guest code», «Codice Riscatto»): nel dubbio qui restano coperti.
  const NEL_DUBBIO = new RegExp('^(?:session[ei]?|sessions?|invit[oi]|invites?|invitations?|guests?|ospit[ei]|visitors?|visitator[ei]|meetings?|riunion[ei]'
    + '|party|delivery|consegn[ae]|collection|redeem|redemption|riscatt[oi]|gifts?|regal[oi]|static[oi]?|sottoscrizion[ei])$');

  /**
   * Il lettore delle etichette con le maiuscole: `forme` sono quelle minuscole del pavimento (il nome nel gruppo 1 o 2),
   * `esclusa(parola)` dice una parola che qui non è il nome di niente. → prima => il match, o null.
   */
  function lettore(forme, esclusa) {
    const larghe = forme.map((re) => new RegExp(re.source, 'i'));
    return (prima) => {
      if (!nomiComuni.size) return null;
      let m = null;
      for (const re of larghe) { m = re.exec(prima); if (m) break; }
      const nome = m && (m[1] || m[2]);
      if (!nome || DI_UNA_PERSONA.test(m[0])) return null;
      const testa = prima.slice(0, m.index);
      const basso = nome.toLowerCase();
      if (PEZZO_DI_PAROLA.test(testa) || NON_E_UN_NOME.test(basso) || NEL_DUBBIO.test(basso) || esclusa(basso)) return null;
      // «Your Delta code is», «Il tuo codice Compass è»: «codice» minuscolo e il nome no, il nome è proprio qualunque cosa
      // dica il dizionario. Resta la maiuscola di inizio frase («Event code: …»).
      const primaDelNome = /^(?:codic[ei]|codes?)\s/i.test(m[0]);
      const proprio = /^\p{Lu}/u.test(nome) && /^\p{Ll}/u.test(NOME_DEL_CODICE.exec(m[0])[0]);
      if (proprio && (primaDelNome || !IN_TESTA.test(testa))) return null;
      const davanti = primaDelNome ? null : MAIUSCOLE_PRIMA.exec(testa);
      if (davanti && HA_UN_LEGAME.test(davanti[0])) return null;
      const tutte = [basso, ...(davanti ? davanti[0].toLowerCase().trim().split(/\s+/) : [])];
      // «Banca Popolare Code»: di comune ha solo le parole.
      if (tutte.length > 1 && tutte.some((w) => /^(?:banc[ao]|bank)$/.test(w))) return null;
      return tutte.every((w) => nomiComuni.has(w)) ? m : null;
    };
  }

  // Un'etichetta di più parole («Codice abbonamento annuale», «Il codice del corso di inglese è», «Codice abbonamento n°»).
  // Conta solo dove la grammatica ci mette un nome: in testa, dopo «ecco il», dopo «del», o chiusa da «è». In «Il codice
  // scade domani: 482913» c'è un verbo, e il numero resta coperto; così «del mio», che è di una cosa propria.
  const UNA_PAROLA = '\\p{L}[\\p{L}-]{2,}';
  const FINO_A_QUATTRO = `${UNA_PAROLA}(?:\\s+(?:(?:di|del|della|dello|dei|delle|degli)\\s+|(?:d|dell)['’]\\s*)?${UNA_PAROLA}){0,3}`;
  const SEPARATORE = '\\s*(?:[:=#–—-]|\\bn(?:r|um)?[.°]|\\bnumero)?\\s*[:=]?\\s*$';
  const LUNGHE = [
    new RegExp(`^[\\s*#>•·–—-]*(?:ecco\\s+(?:il|i)\\s+(?:(?:tuo|tuoi|suo|vostro)\\s+)?)?codic[ei]\\s+(?:di\\s+)?(${FINO_A_QUATTRO})${SEPARATORE}`, 'iu'),
    new RegExp(`(?<!\\p{L})codic[ei]\\s+(?:identificativ[oi]\\s+)?(?:(?:del|della|dello|dei|delle|degli)\\s+|dell['’]\\s*)(?:(?:tu|su|vostr)[oaei]i?\\s+)?(${FINO_A_QUATTRO})(?:\\s+è\\s*$|${SEPARATORE})`, 'iu'),
    new RegExp(`(?<!\\p{L})codic[ei]\\s+(?:di\\s+)?(${FINO_A_QUATTRO})\\s+è\\s*$`, 'iu'),
  ];
  const LEGA = /^(?:di|del|della|dello|dei|delle|degli|d|dell)$/;
  const DI_QUALCUNO = /(?<!\p{L})[Cc]odic[ei]\s+di\s+\p{Lu}\p{Ll}/u;
  // Un participio dice come è arrivato il codice, non di che cosa è («Il codice mandato ieri è …»).
  const PARTICIPIO = /(?:[aiu]t|tt|(?:pre|me|per|spe|chiu|appar)s|scelt|chiest|vist|apert|giunt)[oaie]$/;
  const NON_E_UN_PARTICIPIO = /^(?:candidat|certificat|associat|abbonat|partit|visit|contratt|prodott|progett|bigliett|oggett|lott|tratt|spes|impres|ricett|mes[ei]|architett|soggett)/;
  const NON_LO_NOMINA = new RegExp('^(?:che|con|per|non|una|uno|più|già|poi|mai|dal|dalla|nel|nella|sul|sulla|alla|allo|solo|qui|qua|dove|come|quando|anche|sempre'
    + '|ancora|adesso|ora|oggi|ieri|domani|subito|appena|sotto|sopra|qu[ie]st[oaie]|quell[oaie]|tutt[oaie]|altr[oaie]|stess[oaie]|giust[oaie]|esatt[oaie]'
    + '|buon[oaie]?|ver[oaie]|vecchi[oae]?|nuov[oaie]|ultim[oaie]|prim[oaie]|second[oaie]|prossim[oaie]|attual[ei]|corrent[ei]|seguent[ei]|precedent[ei]|funzionant[ei]'
    + '|final[ei]|inizial[ei]|alternativ[oaie]|comun[ei]|sol[oaie]|propri[oaie]|inter[oaie]|brev[ei]|lung[oaie]|cort[oaie]|minuti?|or[ae]|giorn[oi]'
    + '|scad[eo]n?o?|val[ei]|valgono|arriva|serve|funziona|resta|rimane|cambia|diventa|inizia|finisce|compare|appare|risulta|sarà|era|usa|usare|uso'
    // Quello che si apre o si fa con un codice, detto con due parole («Internet Banking», «Blocco Schermo»).
    + '|internet|banking|password|cambio|blocco|schermo|chiav[ei]|casella|vocale|segreteria|assistenza|remot[oa]|controllo|rete|fattor[ei]|doppi[oa]|due'
    + '|identità|posta|sbarr[ae]|parchegg[io]+|palazz[oi]|scal[ae]|spogliato[io]+|magazzin[oi]|piscin[ae]|sal[ae])$');

  /** `innocua(parola)` è la regola del pavimento per un nome solo. → prima => true se l'etichetta è di una cosa che non si apre. */
  function lettoreLungo(innocua) {
    const diUnaCosa = (nomi) => {
      const parole = nomi.split(/[\s'’]+/).filter((w, i) => w && (i === 0 || !LEGA.test(w.toLowerCase())));
      if (LEGA.test(parole[0].toLowerCase())) return false;
      const primaMinuscola = !/^\p{Lu}/u.test(parole[0]);
      return parole.every((w) => {
        const basso = w.toLowerCase();
        // «Codice evento Telegram»: una maiuscola in un'etichetta minuscola è un nome proprio.
        if (/^\p{Lu}/u.test(w) && (primaMinuscola || !nomiComuni.has(basso))) return false;
        if (PARTICIPIO.test(basso) && !NON_E_UN_PARTICIPIO.test(basso)) return false;
        return !NON_LO_NOMINA.test(basso) && !NON_E_UN_NOME.test(basso) && !NEL_DUBBIO.test(basso) && !SERVIZI.has(basso) && innocua(basso);
      });
    };
    return (prima) => {
      const t = prima.replace(/[()]/g, ' ');
      return LUNGHE.some((re) => {
        const m = re.exec(t);
        if (!m || DI_QUALCUNO.test(m[0])) return false;
        // «Il tuo codice Banco Desio»: il nome è proprio, come nell'etichetta di una parola.
        if (/^\p{Lu}/u.test(m[1]) && /^c/.test(NOME_DEL_CODICE.exec(m[0])[0])) return false;
        return diUnaCosa(m[1]);
      });
    };
  }

  // Le parole da chiedere al dizionario prima di oscurare: quelle vicine a «codice» e «code», comprese quelle che non
  // servono. L'etichetta la decide il lettore.
  const VICINO_A_CODICE = /(?:codic[ei]|codes?)(?![\p{L}\p{N}])/giu;
  function paroleDaRiconoscere(s) {
    const out = new Set();
    for (const m of s.matchAll(VICINO_A_CODICE)) {
      const vicino = s.slice(Math.max(0, m.index - 80), m.index + m[0].length + 60);
      if (!/\p{Lu}/u.test(vicino)) continue;
      for (const w of vicino.match(/\p{L}[\p{L}\p{N}&'’.-]*/gu) || []) {
        const p = w.toLowerCase().replace(/^(?:l|dell)['’]/, '').replace(/[.'’-]+$/, '');
        if (p.length > 1 && p.length <= 40) out.add(p);
      }
    }
    return [...out];
  }

  // → le parole nuove.
  function impara(parole) {
    const nuove = [...new Set((parole || []).map(String))].filter((p) => !nomiComuni.has(p));
    for (const p of nuove) nomiComuni.add(p);
    return nuove;
  }

  global.SN_ETICHETTE_MAIUSCOLE = { lettore, lettoreLungo, paroleDaRiconoscere, impara, SERVIZI };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_ETICHETTE_MAIUSCOLE;
})(typeof globalThis !== 'undefined' ? globalThis : self);
