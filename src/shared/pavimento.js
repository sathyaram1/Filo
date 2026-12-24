// Il pavimento della privacy (#1589): cosa non arriva mai a un modello né al servizio di ricerca, a nessun livello e
// nemmeno chiesto in chat. Regole fisse, senza modelli: password, carte e CVV, codici usa e getta, chiavi e token anche
// dentro un indirizzo. Lo applicano il cancello dei modelli e la ricerca web; prove in tests/unit/pavimento.test.mjs.

(function (global) {
  'use strict';

  const SEGNAPOSTO = '[dato riservato]';
  // Le forme del guardiano che contano qui: l'IBAN no, si spiega, si copia e si chiede come un indirizzo. La password
  // nemmeno: il guardiano la cerca fra le parole vicine all'etichetta (indirizzi di campo, codice), qui conta il suo posto.
  const REGOLE_GUARDIANO = new Set(['chiave', 'codice', 'carta']);
  // Le parole che annunciano il valore («Le mot de passe est …», «Der PIN wird …») sono l'elenco del guardiano, lo stesso
  // del controllo delle uscite (#1403.33). Il «to» polacco sta accanto al nome che lo regge.
  if (!global.SN_GUARDIANO_STATICO && typeof require === 'function') require('./guardianoStatico.js');
  const VERBO = `(?:${global.SN_GUARDIANO_STATICO.ANNUNCI.join('|')})`;
  // Le lunghezze di PIN e CVV sono quelle del guardiano, che le usa anche per i numeri accanto in elenco.
  const CIFRE_PIN = global.SN_GUARDIANO_STATICO.cifre('codice');
  const CIFRE_DEL_CVV = global.SN_GUARDIANO_STATICO.cifre('cvv');
  // I pallini d'elenco sono quelli del guardiano: un elenco solo (#2673.25).
  const PALLINI = global.SN_GUARDIANO_STATICO.PALLINI;
  const SOLO_SEGNI_IN_TESTA = new RegExp(`^[\\s${PALLINI}*>–-]*$`);
  const VOCE_IN_TESTA = new RegExp(`^(?:\\d{1,2}[.)]|[${PALLINI}*-])\\s+`);
  // Quando le parole dopo l'etichetta spiegano la password invece di esserla (spiegaPassword.js).
  if (!global.SN_SPIEGA_PASSWORD && typeof require === 'function') require('./spiegaPassword.js');
  const { NON_VALORE, INIZIO_SPIEGAZIONE, MISURA, TEMPO, NUMERO, DESCRIVE, spiegazione, descrive } = global.SN_SPIEGA_PASSWORD;

  // Il CVV al posto del valore, come la password: anche dopo una parentesi o nella cella; dopo altre parole («CVV code:»)
  // solo col separatore o il verbo davanti, perché una frase che nomina il CVV non ne è il valore.
  // Come per la password il trattino o la freccia fra spazi («CVV — 123», #2681.2), anche scritta coi tasti («->», «=>»).
  const TRATTINO = '(?:-{1,2}>|=>|>>|[⇒➜]|[-–—→](?=[ \\t]))';
  // Il confine di una parola anche fuori dall'ASCII, dove \b non vede le lettere: «Код безопасности».
  const LETTERE = 'A-Za-z0-9\\u00C0-\\u024F\\u0400-\\u052F';
  // Le parole che fanno polacca la frase, per il suo «to» dopo un nome che non è solo polacco come PIN e CVV («Mój PIN
  // to 4829», #1403.80): in inglese «send the PIN to …» è una destinazione. Senza \p{L}, perché vale anche senza flag u.
  const POSSESSIVO_POLACCO = `(?:moj[${LETTERE}]*|mój|twoj[${LETTERE}]*|twój|swoj[${LETTERE}]*|swój|nasz[${LETTERE}]*|wasz[${LETTERE}]*)`;
  const SEGNO_POLACCO = `(?<![${LETTERE}])(?:${POSSESSIVO_POLACCO}|kod[${LETTERE}]*|numer[${LETTERE}]*|now(?:y|a|e|ego|ej|ym|ą)`
    + `|(?:tymczasow|jednorazow|tajn|poufn|prywatn|osobist|bankow)[${LETTERE}]*|kart(?:a|y|ę|ą|zie))(?![${LETTERE}])`;
  // CVV_ALTRE_LINGUE (#2681.1) e NOMI_CVV (#1403.61) vanno ai campi dei moduli (da etichette() di campiSegreti.js);
  // CVV_ALTRE_LINGUE anche agli indizi di pagamento (copia autonoma in safebrowseHints.js, uguale per
  // tests/unit/cvvAltreLingue.test.mjs), coi separatori dei nomi di campo («codigo_de_seguridad»). Nel testo vale
  // NOME_CVV, dove «Prüfnummer» da sola non è il CVV.
  const CVV_ALTRE_LINGUE = 'cryptogramme|code[\\s_-]*(?:de[\\s_-]*)?s[ée]curit[ée]|c[óo]digo[\\s_-]*(?:de[\\s_-]*)?(?:seguridad|seguran[çc]a)|(?:karten)?pr(?:ü|ue|u)f(?:nummer|ziffer)|sicherheits[\\s_-]*code|beveiligings[\\s_-]*code|kod[\\s_-]*bezpiecze[ńn]stwa';
  const NOMI_CVV = '(?:(?:card\\s+)?security\\s+code|card\\s+verification\\s+(?:code|value|number)'
    + '|codice\\s+(?:di\\s+)?sicurezza|cryptogrammes?(?:\\s+visuels?)?|code\\s+(?:de\\s+)?s[ée]curit[ée]'
    + '|c[óo]digos?\\s+(?:de\\s+)?segur(?:idad|an[çc]a)|(?:karten-?)?pr(?:ü|ue?)f(?:nummer|ziffern?|zahl|code)'
    + '|(?:karten)?sicherheits-?(?:code|nummer)|(?:beveiligings|veiligheids)code|kaartverificatiecode'
    + '|kod\\s+(?:zabezpieczaj[ąa]cy|bezpiecze[ńn]stwa)|код\\s+(?:безопасности|проверки))';
  const DELLA_CARTA = '(?:\\s+(?:(?:della|de\\s+la|de|do|da|der|van\\s+de|of\\s+the)\\s+(?:carta|carte|tarjeta|cart[ãa]o|karte|kaart|card)|karty))?';
  // Il nome anche nelle lingue del verbo (#2681), anche senza accenti (#1403.61): «cryptogramme», «código de seguridad»,
  // «Kartenprüfnummer». Il confine vede anche le lettere greche. «Prüfnummer» solo con la carta: da sola è il numero di
  // controllo di qualunque cosa («Die Prüfnummer des Gutachtens ist 2024»).
  const LETTERA_CVV = '[A-Za-z0-9_\\u00C0-\\u024F\\u0370-\\u03FF\\u0400-\\u052F]';
  const NOME_CVV = `(?<!${LETTERA_CVV})(?:cvv2?|cvc2?|csc|cid|(?:(?:card\\s+)?security\\s+code|card\\s+verification\\s+(?:value|code|number)`
    + '|codice\\s+(?:di\\s+)?sicurezza|cryptogrammes?(?:\\s+visuels?)?|code\\s+(?:(?:de\\s+)?s[ée]curit[ée]|de\\s+v[ée]rification)'
    + '|c[óo]digos?\\s+(?:(?:de\\s+)?segur(?:idad|an[çc]a)|de\\s+(?:verificaci[óo]n|verifica[çc][ãa]o))|codi\\s+de\\s+(?:seguretat|verificaci[óo])'
    + '|(?:kredit)?karten-?(?:pr(?:ü|ue|u)f(?:nummer|ziffern?|zahl|code)|verifizierungsnummer)|(?:(?:kredit)?karten)?sicherheits-?(?:code|nummer)'
    + '|kaartverificatiecode|(?:beveiligings|veiligheids)code|kod\\s+(?:zabezpieczaj[ąa]cy|bezpiecze[ńn]stwa|weryfikacyjny\\s+karty|cvv2?|cvc2?|csc)'
    + `|код\\s+(?:безопасности|проверки)|κωδικ[όο]ς\\s+ασφαλε[ίι]ας)${DELLA_CARTA})(?!${LETTERA_CVV})`;
  // «Prüfziffer», «Prüfcode» senza la carta solo annunciati subito dal verbo o dal separatore («Die Prüfziffer wird 321»,
  // #2681.2): con altre parole in mezzo o senza annuncio sono il controllo di altro («Der Prüfcode des Produkts ist 456»).
  const NOME_PRUF = `(?<!${LETTERA_CVV})pr(?:ü|ue|u)f(?:ziffern?|zahl|code)(?!${LETTERA_CVV})`;
  const PARENTESI = '(?:\\([^)\\n]{0,30}\\)[ \\t]*)?';
  // Le virgolette intorno a un valore non sono il valore né un confine: «il pin è «4821»» (#2678). Tutte le forme da qui.
  const APERTE = '«"\'“‘„';
  // Anche la chiusa tedesca («„casa“») e quella sbagliata («“casa“»).
  const CHIUSE = '»"\'”’“‘';
  const VIRGOLETTE = [...new Set(APERTE + CHIUSE)].join('');
  // Doppie e singole si separano perché l'apostrofo dentro un valore fra doppie («“l’albero”») non lo chiude.
  const DOPPIE = [...VIRGOLETTE].filter((c) => !'\'‘’'.includes(c)).join('');
  const SINGOLE = [...VIRGOLETTE].filter((c) => '\'‘’'.includes(c)).join('');
  const VIRGOLETTA = `(?:[${APERTE}][ \\t]*)?`;
  // Davanti a un PIN, un CVV o un codice una parentesi vale una virgoletta, anche le due insieme: «il PIN è («4821»)»
  // esce come «il PIN è 4821» (#2689). Le minori no: «pin < 1000» è un confronto nel codice.
  const INTORNO_APERTE = `[${APERTE}([{]`;
  const INTORNO_CHIUSE = `[${CHIUSE})\\]}]`;
  const DAVANTI = `(?:${INTORNO_APERTE}[ \\t]*){0,3}`;
  const CIFRE_CVV = `${DAVANTI}(${CIFRE_DEL_CVV})(?![\\d/]|[.,:-]\\d)`;
  // Il «to» polacco e il catalano «és» solo qui: in VERBO il «to» porterebbe a chi riceve. Conta se dopo il numero non
  // segue una parola («send the CVV to 123 Main St»), o in una frase polacca (SEGNO_POLACCO: «Kod CVV to 123 z tyłu»).
  // Dopo il verbo anche l'articolo («Il CVV è il 123», «Die Kartenprüfnummer ist die 123», #2681.2).
  const VERBO_CVV = `(?:${VERBO}|és|to(?=\\s+${CIFRE_DEL_CVV}(?![\\d/]|[.,:-]\\d)(?![ \\t]*${LETTERA_CVV}))|(?<=${SEGNO_POLACCO}[^\\n]{0,40})to)`
    + '(?:\\s+(?:il|lo|la|el|le|die|der|das|the|o)(?=\\s))?';
  const CVV = new RegExp(`(?:${NOME_CVV}\\s*${PARENTESI}(?:[:=|\\t]|${TRATTINO}|${VERBO_CVV})?`
    + `|${NOME_PRUF}\\s*(?:[:=|\\t]|${TRATTINO}|${VERBO_CVV}))\\s*${CIFRE_CVV}`, 'gi');
  const CVV_DOPO = new RegExp(`${NOME_CVV}[^\\d\\n|\\t:=.!?;]{1,40}?${PARENTESI}(?:\\s*(?:[:=|\\t]|${TRATTINO})|\\s+${VERBO_CVV}(?=\\s))\\s*${CIFRE_CVV}`, 'gi');
  // I refusi del nome («crytogramme», «seguirdad»): le parole lunghe dei nomi, riconosciute a un errore di distanza.
  const PAROLE_CVV = ['cryptogramme', 'securite', 'verification', 'seguridad', 'seguranca', 'verificacion', 'verificacao',
    'seguretat', 'kartenprufnummer', 'kartenpruefnummer', 'kartenprufziffer', 'sicherheitscode', 'kartensicherheitscode',
    'kaartverificatiecode', 'beveiligingscode', 'bezpieczenstwa', 'безопасности', 'ασφαλειας', 'sicurezza', 'security'];
  const NOVITA = () => global.SN_NOVITA || (typeof require === 'function' ? (require('./novita.js'), global.SN_NOVITA) : null);
  const piatta = (w) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function nomiCvvCorretti(s) {
    if (!/\d{3}/.test(s)) return s;
    const N = NOVITA();
    if (!N || typeof N.distanza !== 'function') return s;
    return s.replace(/\p{L}{6,}/gu, (w) => {
      const p = piatta(w);
      // Prima la parola giusta: «security» è a un errore da «securite», e la lingua cambierebbe sotto il nome.
      if (PAROLE_CVV.includes(p)) return w;
      for (const giusta of PAROLE_CVV) {
        if (Math.abs(p.length - giusta.length) > 1 || (p[0] !== giusta[0] && p[1] !== giusta[1])) continue;
        if (N.distanza(p, giusta, 1) <= 1) return giusta;
      }
      return w;
    });
  }
  // Il codice che una mail o un SMS manda per entrare: il guardiano riconosce solo i marchi del monouso, perché lì un
  // falso allarme ferma un'azione; qui un falso allarme toglie un numero, e il codice di verifica non esce.
  // Le cifre in coda a una parola («Girasole2024») non sono il codice: è la password intera, e la toglie la regola delle
  // etichette; togliere solo «2024» lascerebbe il resto e cancellerebbe l'anno da tutto il messaggio.
  // Anche nelle lingue delle etichette (#1403.13): «le code d'accès 482913», «el código de acceso 482913».
  const CODICE_ACCESSO = new RegExp(/\b(?:codice|code|c[óo]digo|kod|pin)\b(?:\s+(?:di|da|per|the|your|il|tuo|de|du|des|del|do|der|von|van))*\s+(?:d['’])?(?:verifica|accesso|conferma|sicurezza|autenticazione|autorizzazione|login|verification|security|confirmation|access|sign-?in|acc[èe]s|v[ée]rification|s[ée]curit[ée]|connexion|acceso|acesso|verificaci[óo]n|verifica[çc][ãa]o|confirmaci[óo]n|confirma[çc][ãa]o|seguridad|seguran[çc]a|dost[ęe]pu|weryfikacyjny)(?![A-Za-zÀ-ÿ])[^\d\n]{0,24}?(?<![A-Za-zÀ-ÿ])/.source
    + `(${CIFRE_PIN})\\b`, 'gi');
  const CODICE_ACCESSO_EN = new RegExp(/\b(?:verification|security|confirmation|access|login|sign-?in|one-?time|otp|2fa)\s+(?:code|codice|pin)\b[^\d\n]{0,24}?(?<![A-Za-zÀ-ÿ])/.source
    + `(${CIFRE_PIN})\\b`, 'gi');
  // Il verbo di cambio è del guardiano («il pin diventa 4821», «ho cambiato il pin in 4821», #2714), e si prova per primo.
  const CAMBIO = global.SN_GUARDIANO_STATICO.CAMBIO;
  // Anche al plurale («my pins are 4829», #1403.117, «PINy»), dopo il trattino o la freccia («Il mio PIN — 4829», #1403.121),
  // con «'s» («My PIN's 4829») e con l'aggettivo dopo il nome («pin vecchio 3917 nuovo 4828», #3167).
  const DOPO_IL_PIN = '(?:\\s+(?:vecchi[oa]|nuov[oa]|attuale|new|old|current|neue[rn]?|alte[rn]?|nowy|stary))?';
  const PIN = new RegExp(`\\bpin[sy]?\\b${DOPO_IL_PIN}(?:${CAMBIO}|\\s*(?:[:=]|['’]s(?=\\s)|${TRATTINO}|${VERBO}(?=\\s))?)\\s*${DAVANTI}(${CIFRE_PIN})\\b`, 'gi');
  // La regola sulla forma, per i codici: un numero con la forma di un codice (quattro-otto cifre, o due-tre gruppi) al
  // posto del codice (vedi alPostoDelCodice), nella frase che lo nomina o sulla riga sotto. Col nome del codice conta, a
  // meno che la frase lo dica un identificativo che non apre niente (cliente, ordine, prenotazione) senza parole
  // dell'entrare (verifica, autorizza, accedi, sblocca); senza nome conta solo dopo «usa», «inserisci», «enter» o col
  // prefisso («Use 337164 to verify», «G-482913»), perché «Verificato da 1532 utenti» non è un codice. Un anno resta.
  // Il nome del codice anche nelle lingue delle etichette (#1403.13): «código», «kod», i composti tedeschi e olandesi
  // («Zugangscode», «verificatiecode») elencati, perché «barcode» o «unicode» non annunciano un segreto.
  // I nomi del PIN senza «codice» (#1403.35): «numero segreto», «Geheimzahl» (il PIN della carta per le banche tedesche),
  // «Pincode». Dicono da soli che il numero apre qualcosa, anche accanto a un cliente o a un ordine.
  const NOMI_DEL_PIN = '(?:pin-?(?:codes?|nummern?)|geheim(?:zahl(?:en)?|nummern?|codes?)|geheime?\\s+(?:nummer|code)'
    + '|n[uú]m[eé]r[oi]s?\\s+(?:segret[oi]|secret[oa]?s?|confidenzial[ei]|confidentiels?|confidencial(?:es)?|riservat[oi])'
    + '|secret\\s+(?:numbers?|pins?)|confidential\\s+(?:numbers?|pins?)|tajn(?:y|ego|ym)\\s+numer(?:u|em)?)';
  const NOME_PIN = new RegExp(`\\b${NOMI_DEL_PIN}\\b`, 'i');
  // L'elenco degli apparecchi il cui codice li sblocca è uno solo (#1403.44): la frase col possessivo, l'etichetta senza
  // e il nome attaccato a «code» («Handycode», «Gerätecode») lo leggono da qui.
  // Coi refusi più comuni del telefono («telefno», «telfono»), perché il codice si scrive di fretta.
  const APPARECCHIO = '(?:telefon(?:o|i|ino|ini|u|ie|em|s|e|es)?|tel[ef]{1,2}f?o?n[oi]|t[ée]l[ée]phones?|tel[ée]fonos?|telefoons?|cellular[ei]|celular(?:es)?'
    + '|t[ée]l|celus?|cell|compus?|gsms?|smartphones?'
    + '|m[óo]vil(?:es)?|mobiles?|mobiel|portables?|portatil[ei]|port[áa]til(?:es)?|telem[óo]ve(?:l|is)|handys?|(?:smart|cell|i-?)?phones?'
    + '|i-?pads?|tablet(?:s|a|u|em|y)?|tablettes?|tabletas?|computer(?:s|a)?|computador(?:es|a|as)?|komputer(?:a|ze|em|y)?|ordinateurs?'
    + '|ordis?|ordenador(?:es)?|rechners?|laptop(?:s|a|ie|em)?|notebooks?|mac(?:book)?s?|pcs?|sim|kom[óo]rk(?:a|i|ę|ą)?|dispositiv[oi]'
    + '|devices?|appareils?|ger[äa]te?s?|urz[ąa]dzeni[ea]|apparaats?)';
  const NOMI_DEL_CODICE = `\\b(?:${NOMI_DEL_PIN}|codic[ei]|codes?|keycodes?|pin[sy]?|puk|passcode|otp|2fa|mfa|c[óo]digos?|kod(?:u|em|y)?`
    + '|(?:zugangs|sicherheits|best[äa]tigungs|verifizierungs|verifikations|anmelde|einmal|aktivierungs|freischalt(?:ungs)?'
    + `|entsperr|autorisierungs|authentifizierungs|tür|toegangs|verificatie|beveiligings|bevestigings|inlog|login|activatie|${APPARECCHIO})-?codes?)\\b`;
  const NOME_CODICE = new RegExp(NOMI_DEL_CODICE, 'i');
  const SEGNO_FORTE = /\b(?:verific\w*|verif(?:y|ied|ies|ication)\w*|autorizz\w*|authori[sz]\w*|autentic\w*|authentic\w*|sblocc\w*|unlock\w*|acced\w*|accesso|access|log-?in|log\s+in|sign-?in|sign\s+in|monouso|one-?time|usa\s+e\s+getta|otp|passcode|2fa|mfa|v[ée]rif\w*|verifizier\w*|acc[èe]s|acceso|acesso|connexion|zugang\w*|anmeld\w*|best[äa]tig\w*|toegang\w*|inlog\w*|dost[ęe]p\w*)\b/i;
  // Le sigle brevi che sono anche parole («sic», «hs») contano solo accanto al nome del codice («SIC code», #1403.45).
  const NON_APRE = /\b(?:client[ei]|customer|client|ordin[ei]|orders?|prenotazion[ei]|booking|reservation|pratica|scont[oi]|discount|promo\w*|coupon|fiscale|postale|postal|zip|cap|prodott[oi]|products?|articol[oi]|items?|sku|tracking|spedizion[ei]|shipp?(?:ing|ment)|fattur[ae]|invoices?|riferimento|reference|tribut[oi]|civile|penale|strada|procedura|error[ei]?|errors?|status|http|abi|cab|ateco|ean|isbn|iban|swift|bic|ticket|bigliett[oi]|vol[oi]|flights?|ricetta|esenzione|destinatario|sdi|cig|cup|colore|colou?r|sorgente|source|paese|country|comune|catastale|matricola|tessera|socio|membro|member|telefono|phone|tel|numero\s+verde|chiam\w*|call|commandes?|pedidos?|encomendas?|bestellung\w*|zam[óo]wieni\w*|bestelling\w*|factures?|facturas?|faturas?|rechnung\w*|faktur\w*|produits?|articles?|productos?|produtos?|produkt\w*|erreurs?|erros?|fehler\w*|b[łl][ęe]d\w*|suivi|seguimiento|rastreo|rastreamento|sendungsverfolgung|r[ée]servations?|reservas?|reservierung\w*|buchung\w*|rezerwac\w*|boeking\w*|r[ée]duction|descuentos?|descontos?|rabatt\w*|rabat\w*|remise|gutschein\w*|cup[óo]n|cupom|pocztow\w*|postleitzahl|couleurs?|farbe|kolor\w*|barres|barras|barcode|kreskow\w*|kunde\w*|klient\w*|clientes?|banques?|guichets?|communes?|douan\w*|[ée]?tablissements?|pays|pa[íi]s|kraj\w*|naf|ape|insee|siret|siren|cpv|uai|cnae|nace|cip|iata|upc|gtin|istat|naics|isic|unspsc|issn|sedol|(?:sic|hs|sh|nc|cpt|fips|bsb)\s+codes?|codic[ei]\s+(?:sic|hs|sh|nc|cpt|fips|bsb))\b/i;
  // Le carte che non pagano e non sbloccano niente: il loro codice serve a compilare un modulo o a raccogliere punti, e
  // un PIN detto per nome resta un PIN (#2678.28). Si riconosce la carta che paga, non l'elenco delle altre (#3346):
  // «la carta», «la carta di credito», «la carta Revolut», «la carta di mia madre» pagano; «la carta Coop» no.
  const CHE_PAGA = '(?:(?:di\\s+(?:credito|debito|pagamento)|bancomat|contactless|prima|altr[ae]|regalo|che|con|è|e|ed|o|non|ha|mi|ti|ci'
    + '|si|ora|adesso|sempre|ancora|quando|se|ma|visa|maestro|amex|postepay|revolut|n26|hype|paypal|satispay|intesa|unicredit|fineco|bnl'
    + '|bper|ing|widiba|mediolanum|credem|nexi|cartasi|diners|discover|jcb|unionpay|bpm|mps|poste|cr[ée]dit|debit)(?![\\p{L}\\p{N}])'
    + '|prepagat|bancari|ricaricabil|virtual|fisic|nuov|vecchi|attual|principal|solit|stess|second|master|american|per\\s+(?:pagar|prelev)'
    + '|(?:di|del|della|dello)\\s+(?:(?:mi[oa]|tu[oa]|su[oa]|banca|conto|mamma|madre|padre|moglie|marito|zi[oa])(?![\\p{L}])|nostr|vostr'
    + '|lor|pap|figli|nonn|fratell|sorell|compagn|ragazz|amic)'
    // Il verbo dopo la carta non è il suo nome («Le code de ma carte est 4829»); la carta francese che paga.
    + `|${VERBO}(?![\\p{L}])|de\\s+(?:cr[ée]dit|d[ée]bit|paiement)|bancaire|bleue)`;
  const CARTA_CHE_NON_PAGA_IT = new RegExp(`\\bcart[ae]\\s+(?!${CHE_PAGA})(?:d['’]\\s*\\p{L}|(?:di|del|della|dello|dei|delle|degli|da|per)\\s+\\p{L}|\\p{L}{2,})`, 'iu');
  // «la carta di Marco» è di una persona: paga.
  const CARTA_DI_QUALCUNO = /\b[Cc]art[ae]\s+(?:di|del)\s+\p{Lu}\p{Ll}/u;
  const CARTA_CHE_NON_PAGA_EN = /\b(?:id|identity|loyalty|fidelity|playing|boarding|library|student|membership|rewards?|loyalty|fuel|club)\s+cards?\b/i;
  const cartaCheNonPaga = (t) => CARTA_CHE_NON_PAGA_EN.test(t) || (CARTA_CHE_NON_PAGA_IT.test(t) && !CARTA_DI_QUALCUNO.test(t));
  // Il pacco ha un numero di riferimento in ogni lingua e in ogni frase (#1403.45), salvo dove la frase dice cosa apre:
  // «il codice per ritirare il pacco al locker» e l'«Abholcode» restano nascosti.
  const UN_PACCO = /(?<![\p{L}])(?:pacc(?:o|hi|hett[oi])|coll[oi]|parcels?|packages?|colis|paquetes?|pacotes?|paket(?:e|es|en|s)?|pakket(?:ten|je|jes)?|paczk\p{L}*|przesy[łl]k\p{L}*)(?![\p{L}])/iu;
  const UN_PACCO_CHE_SI_RITIRA = /\b(?:abhol\w*|ophaal\w*|retir\w*|pick-?up|collect\w*)/i;
  const pacco = (t) => UN_PACCO.test(t) && !APRE.test(t) && !APRE_ALTRE_DENTRO.test(t) && !UN_PACCO_CHE_SI_RITIRA.test(t);
  const nonApreLa = (t) => NON_APRE.test(t) || cartaCheNonPaga(t) || pacco(t);
  // Il codice di fabbrica è scritto sul manuale: non apre niente di nessuno, nemmeno quando è un PIN.
  const PREDEFINITO = /\b(?:predefinit\w*|default|factory|fabbrica)\b/i;
  const INTRODOTTO = /\b(?:use|usa|utilizza|inserisci|immetti|digita|enter|type)\s+$/i;
  const FORMA_CODICE = /(?<![\w./:€$£-])(?:([A-Z]{1,3}-)?(\d{3,4}(?:[ -]\d{3,4}){1,2}|\d{2}-\d{2}-\d{2})|([A-Z]{1,3}-)?(\d{4,8}))(?![\w/]|[.,:]\d|-\d|\s?(?:€|%|euro\b|eur\b|usd\b))/g;
  const ANNO = /^(?:19|20)\d\d$/;
  const FINE_DI_UN_NUMERO = /(?:[*•·xX]{2,}[ .-]?|\b(?:termin\w*|finisc\w*|ending|ends?)\s+(?:con|in|with|per)\s+(?:le\s+cifre\s+)?)$/i;
  // L'etichetta che dice di che cosa è il codice, subito prima del numero («Codice abbonamento: 4829», «Il codice del
  // corso è 4829», «event code 4829»): un nome comune qualunque lo fa un identificativo, senza elencarli. Restano codici
  // il nome di un servizio («Telegram code», «codice Amazon») e le parole del monouso qui sotto.
  // Anche col verbo di cambio: «il codice del corso diventa 4829» resta un identificativo come con «è».
  // Il possessivo vale l'articolo, come nelle altre lingue (#1403.45): «Il codice del mio pacco è …», «The code of my
  // parcel is …». «For» e «per» solo col nome dopo: «the code for logging in», «il codice per continuare» dicono a cosa serve.
  const POSSESSIVO_IT_EN = '(?:mi[oaei]|miei|tu[oaei]|tuoi|su[oaei]|suoi|nostr[oaei]|vostr[oaei]|loro|my|your|his|her|our|their)';
  const ETICHETTA_IT = new RegExp(`\\b[Cc]odic[ei]\\s+(?:(?:d(?:i|el|ella|ello|ei|egli|elle)\\s+|dell['’]\\s*|per\\s+(?:(?:il|lo|la|i|gli|le)\\s+|l['’]\\s*))(?:${POSSESSIVO_IT_EN}\\s+)?)?`
    + `([a-zà-ÿ]{3,})(?:${CAMBIO}|\\s*(?:[:=#]|è|\\bn\\.?|\\bnr\\.?)?)\\s*$`);
  const DETERMINANTE_EN = `(?:the|a|an|this|that|${POSSESSIVO_IT_EN})`;
  // Senza un punto attaccato davanti: «Booking.com code» è il codice di un servizio.
  const ETICHETTA_EN = new RegExp(`(?<![.@/])\\b(?:([a-z][a-z-]{2,})\\s+codes?|[Cc]odes?\\s+(?:of\\s+(?:${DETERMINANTE_EN}\\s+)?|for\\s+${DETERMINANTE_EN}\\s+)([a-z][a-z-]{2,}))`
    + `(?:${CAMBIO}|\\s*(?:[:=#]|\\bis\\b|\\bno\\.?)?)\\s*$`);
  // Quello che si chiude senza essere una porta: il suo codice resta un segreto, come «compte» e «app» in RESTA_ALTRE.
  const CHIUSO_IT_EN = /^(?:cont[oi]|accounts?|apps?|applicazion[ei]|casa|house|home|wallet|portafogli[oa]?)$/;
  const POSSESSIVO_IT_EN_SOLO = new RegExp(`^${POSSESSIVO_IT_EN}$`);
  // Col possessivo è il codice della propria porta, del proprio lucchetto o della propria banca (#1403.45): resta
  // nascosto. Con l'articolo queste parole sono anche identificativi («codice ufficio» della fattura, «room code»).
  const CHIUSO_COL_POSSESSIVO = /^(?:banc[ah]e?|banks?|uffici[o]?|offices?|stanz[ae]|camer[ae]|rooms?|flats?|cantin[ae]|cellars?|basements?|box|condomini[oi]|macchin[ae]|auto|cars?|moto|motorin[oi]|scooters?|vehicles?|valigi[ae]|suitcases?|luggage|bici|biciclett[ae]|bikes?|bicycles?|padlocks?|vaults?|caveau|router|routers?|modem|modems?|profil[oi]|profiles?|cassett[ae]|mailbox(?:es)?|sheds?|storage)$/;
  const COL_POSSESSIVO = new RegExp(`(?:^|\\s)${POSSESSIVO_IT_EN}\\s+$`, 'i');
  const chiusoColPossessivo = (etichetta, nome) => CHIUSO_COL_POSSESSIVO.test(nome)
    && COL_POSSESSIVO.test(etichetta.slice(0, etichetta.toLowerCase().lastIndexOf(nome)));
  // Con «per» il codice della stanza, dell'account o del pagamento serve a entrarci o a farlo (#1834).
  const PER_IL = /^codic[ei]\s+per\s/i;
  const SERVE_PER = /^(?:utenz[ae]|pagament[oi]|bonific[oi]|operazion[ei]|transazion[ei]|ordinativ[oi])$/;
  // Le stesse etichette con le maiuscole («Codice Abbonamento», «Event code:», #1834): dalla forma non si distinguono dal
  // nome di un servizio («Telegram code»). Le dice comuni il dizionario di Filo, che qui arriva da imparaNomiComuni;
  // senza, restano coperte.
  const ETICHETTA_IT_MAIUSCOLA = new RegExp(ETICHETTA_IT.source, 'i');
  const ETICHETTA_EN_MAIUSCOLA = new RegExp(ETICHETTA_EN.source, 'i');
  const nomiComuni = new Set();
  // Le parole maiuscole attaccate prima del nome sono dello stesso nome: «Steam Guard code».
  const MAIUSCOLE_PRIMA = /(?<![\p{L}\p{N}.&'’-])(?:\p{Lu}[\p{L}\p{N}&'’-]*(?:\.[\p{L}\p{N}]+)*[ \t]+)+$/u;
  // In «Booking.com code» e «6-Digit code» la parola prima di «code» è un pezzo di un'altra.
  const PEZZO_DI_PAROLA = /[\p{L}\p{N}.'’&_@/-]$/u;
  // «Il codice di Anna» in mezzo alla frase è di una persona, anche se il nome sta nel dizionario.
  const DI_UNA_PERSONA = /^(?:codic[ei]\s+di|[Cc]odes?\s+of)\s+\p{Lu}\p{Ll}/u;
  // Davanti a «code» in testa alla riga non dicono di che cosa è il codice: «Enter code: 482913», «Digit code», «Ton code».
  const NON_E_UN_NOME = new RegExp('^(?:use|enter|insert|type|input|get|got|send|sent|resend|copy|paste|scan|show|submit|apply|add|give|provide'
    + '|request|need|have|here|and|with|see|read|dial|tap|press|say|tell|text|ask|not|any|some|each|every|correct|wrong|right|valid|invalid'
    + '|last|first|next|current|old|other|another|final|full|short|long|only|generated|received|requested|expired'
    + '|corrett[oi]|sbagliat[oi]|valid[oi]|generat[oi]|richiest[oi]|inserit[oi]|digitat[oi]|complet[oi]|attuale|corrente|ultimo|primo'
    + '|der|die|das|den|dem|des|une?|les|per|con|che|non|qui)$');
  const etichettaMaiuscola = (prima) => {
    if (!nomiComuni.size) return null;
    const m = ETICHETTA_IT_MAIUSCOLA.exec(prima) || ETICHETTA_EN_MAIUSCOLA.exec(prima);
    const nome = m && (m[1] || m[2]);
    if (!nome || DI_UNA_PERSONA.test(m[0]) || PEZZO_DI_PAROLA.test(prima.slice(0, m.index))) return null;
    const basso = nome.toLowerCase();
    // «Codice Identificativo» in italiano e in inglese è un identificativo, come con la minuscola.
    if (NON_E_UN_NOME.test(basso) || POSSESSIVO_SOLO.test(basso) || (RESTA_ALTRE.test(basso) && !/^identif/.test(basso))) return null;
    const davanti = m[1] && /^codic/i.test(m[0]) ? null : MAIUSCOLE_PRIMA.exec(prima.slice(0, m.index));
    const tutte = [basso, ...(davanti ? davanti[0].toLowerCase().trim().split(/\s+/) : [])];
    return tutte.every((w) => nomiComuni.has(w)) ? m : null;
  };
  // Le parole da chiedere al dizionario prima di oscurare: quelle vicine a «codice» e «code», comprese quelle che non
  // servono. L'etichetta la decide etichettaMaiuscola.
  const VICINO_A_CODICE = /(?:codic[ei]|codes?)(?![\p{L}\p{N}])/giu;
  function paroleDaRiconoscere(valore) {
    const s = testo(valore);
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
  // Un nome nuovo cambia cosa esce: i testi ricordati con le regole di prima si rileggono.
  function imparaNomiComuni(parole) {
    const prima = nomiComuni.size;
    for (const p of parole || []) nomiComuni.add(String(p));
    if (nomiComuni.size === prima) return;
    RICORDATI.clear();
    ricordoUsato = 0;
  }
  // Le stesse due regole nelle lingue dei nomi del codice (#1403.13): «Le code de suivi est …», «El código del pedido es …»,
  // «Kod rabatowy to …», «Der Code der Bestellung ist …». «Code» solo col complemento, perché da solo è anche inglese.
  const SEPARA_ALTRE = `(?:\\s*[:=#]|\\s+(?:${VERBO}|to)(?![\\p{L}]))?\\s*$`;
  // Il possessivo vale l'articolo («Le code de mon colis», «Kod mojej paczki»). «Le code banque», senza complemento,
  // passa dall'elenco degli identificativi: lì la parola dopo «code» può essere un aggettivo («Le code généré est …»).
  const POSSESSIVO_ALTRE = '(?:mon|ma|mes|ton|ta|tes|son|sa|ses|notre|nos|votre|vos|leurs?|mis|mi|tus?|sus?|nuestr[oa]s?|vuestr[oa]s?'
    + `|meus?|minhas?|teus?|tuas?|seus?|suas?|noss[oa]s?|${POSSESSIVO_POLACCO})`;
  const ETICHETTA_ALTRE = new RegExp(`(?:\\b[Cc]ode\\s+(?:(?:de|du|des|van)\\s+(?:(?:la|les|le|de|het)\\s+|l['’]\\s*|${POSSESSIVO_ALTRE}\\s+)?|d['’]\\s*)`
    + `|\\b(?:[Cc][óo]digo|[Kk]od)\\s+(?:(?:de|del|do|da|dos|das)\\s+(?:(?:la|las|los|el|o|a|os|as)\\s+)?)?(?:${POSSESSIVO_ALTRE}\\s+)?)`
    + `([\\p{Ll}][\\p{Ll}-]{2,})${SEPARA_ALTRE}`, 'u');
  const ETICHETTA_DE = new RegExp(`\\b[Cc]odes?\\s+(?:der|des|vom|zur|zum|für\\s+(?:die|den|das|(?:mein|dein|sein|ihr|Ihr|unser|eur)(?:e|en)?)`
    + `|(?:[Mm]ein|[Dd]ein|[Ss]ein|[Ii]hr|[Uu]nser|[Ee]ur)e[rs])\\s+(\\p{Lu}\\p{Ll}+)${SEPARA_ALTRE}`, 'u');
  const UN_VERBO = new RegExp(`^(?:${VERBO}|sont|son|são|sind|zijn|fue|foi|to)$`, 'iu');
  const RESTA_ALTRE = new RegExp('^(?:acc[èe]s|acceso|acesso|dost[ęe]p\\p{L}*|v[ée]rifica\\p{L}*|weryfikac\\p{L}*|s[ée]curit[ée]|seguridad|seguran[çc]a'
    + '|zabezpiecz\\p{L}*|bezpiecze\\p{L}*|beveiliging|confirma\\p{L}*|potwierdz\\p{L}*|bevestiging|activa\\p{L}*|ativa[çc][ãa]o|aktywac\\p{L}*'
    + '|connexion|sesi[óo]n|sess[ãa]o|logowani\\p{L}*|inlog\\p{L}*|autori[sz]a\\p{L}*|autoryz\\p{L}*|authentifi\\p{L}*|autentica\\p{L}*'
    + '|uwierzyteln\\p{L}*|d[ée]verrouillage|desbloque\\p{L}*|odblokow\\p{L}*|r[ée]cup[ée]ration|recupera\\p{L}*|odzyskiw\\p{L}*|secours'
    + '|emerg[êe]ncia|emergencia|respaldo|backup|secret\\p{L}*|tajn\\p{L}*|temporaire|tempor[áa]l|tempor[áa]rio|tymczasow\\p{L}*'
    + '|nuevo|novo|nowy|[úu]nico|jednorazow\\p{L}*|sms|e-?mail|correo|envoy[ée]|enviado|recibido|re[çc]u|recebido|siguiente|seguinte'
    + '|num[ée]ric[oa]|personnel|personal|pin|otp|blik|tan|validation|validaci[óo]n|valida[çc][ãa]o'
    + '|din[áa]mico|dynamique|transac\\p{L}*|transa[çc][ãa]o|identifica\\p{L}*|identyfikac\\p{L}*'
    // Le cose il cui codice è un segreto (carta, conto, app; gli apparecchi in APPARECCHIO) e gli aggettivi di un codice d'accesso.
    + '|cartes?|tarjetas?|cart[ãa]o|cart[õo]es|\\p{L}*kart\\p{L}*|comptes?|cuentas?|contas?|kont[aouy]s?|account'
    + '|appli\\p{L}*|app|aplicaci[óo]n|aplicativo'
    + '|confidenti\\p{L}*|confidencial|poufn\\p{L}*|priv[ée]e?|privad[oa]|prywatn\\p{L}*|pessoal|osobist\\p{L}*|provisoire|provisional'
    + '|provis[óo]rio|unique|num[ée]rique|suivant|ci-dessous|habituel|habitual|actuel|actual|atual|initial|inicial|parental'
    + '|ma[îi]tre|maestro|mestre|administra\\p{L}*|admin|utilisateur|usuario|usu[áa]rio|verrouillage|bloqueo|bloqueio|blokad\\p{L}*'
    + '|bancaire|bancari[oa]|banc[áa]ri[oa]|bankow\\p{L}*|einlog\\p{L}*|login\\p{L}*|anmeld\\p{L}*|freischalt\\p{L}*|entsperr\\p{L}*'
    + '|puk|nip|cb|cvv|cvc|code|codes|c[óo]digo|kod)$', 'iu');
  const APRE_ALTRE = '(?:retrait|retiro|levantamento|odbioru|abholung|ouverture|apertura|abertura|otwarcia|öffnung|recoger|retirar|abrir|ouvrir'
    + '|entrer|entrar|öffnen|otworzy\\p{L}*|odebra\\p{L}*|r[ée]cup[ée]rer|levantar|portes?|portail|portillon|entr[ée]e|immeuble|interphone|digicode|coffre(?:-fort)?|alarme|garage|cadenas|casier|consigne'
    + '|puertas?|portal|port[óo]n|entrada|edificio|portero|alarma|garaje|candado|cerradura|taquilla|casillero|porta|port[ãa]o|pr[ée]dio|cofre'
    + '|fechadura|cadeado|t[üu]r|tor|haust[üu]r|eingang\\p{L}*|geb[äa]ude\\p{L}*|tresors?|safe|alarm\\p{L}*|schloss\\p{L}*|schlie(?:ß|ss)fach\\p{L}*'
    + '|drzwi|bram[ay]?|furtk[ai]|wej[śs]ci\\p{L}*|sejfu?|domofonu?|gara[żz]u|deur|poort|ingang|kluis|wi-?fi|wlan)';
  const APRE_ALTRE_SOLO = new RegExp(`^${APRE_ALTRE}$`, 'iu');
  const APRE_ALTRE_DENTRO = new RegExp(`(?<![\\p{L}])${APRE_ALTRE}(?![\\p{L}])`, 'iu');
  const NOME_ALTRE = /(?<![\p{L}])(?:code|c[óo]digo|kod)(?![\p{L}])/giu;
  const LEGAMI_ALTRE = /^(?:\s+|[dl]['’]|(?:de|du|des|del|do|da|dos|das|la|las|los|le|les|el|o|a|os|as|à|al|au|aux|pour|para|f[üu]r|vom|von|der|die|das|dem|den|zur|zum|van|het|od|ton|ta|votre|tu|su|seu|sua)(?![\p{L}]))+/iu;
  const DOPO_IL_NOME = new RegExp(`^${SEPARA_ALTRE}`, 'u');
  const RESTA_UN_CODICE = /^(?:conferm\w*|sicurezza|temporane\w*|provvisori\w*|segret\w*|confidenzial\w*|riservat\w*|privat\w*|confidential|private|personal\w*|attivazion\w*|recupero|ripristino|emergenza|associazion\w*|abbinament\w*|ricevut\w*|inviat\w*|numeric\w*|nuovo|seguente|unico|sms|email|mail|your|the|my|this|that|our|its|new|same|following|above|below|one|confirmation|security|backup|recovery|reset|activation|temporary|secret|pairing|text|unique|special|pass|master|admin\w*|approval|validation|token|tan|digits?)$/;
  // Le cose che un codice apre: il loro codice è un segreto anche col nome comune davanti («Il codice del cancello è
  // 4829», «Codice di ritiro: 640385»). Contano solo come nome del codice, cioè subito dopo «codice» o subito prima di
  // «code»: «Videocitofono Wi-Fi, codice prodotto 4829» è un identificativo. «Porta» è anche un verbo: solo lì.
  const COSE_CHE_SI_APRONO = 'cancell(?:o|i|etto)|portone|ingresso|entrata|citofono|cassaforte|casseforti|cassett[ae]\\s+(?:delle\\s+)?chiavi|keybox|lockbox|key\\s?safe|lucchett[oi]|serratur[ae]|allarm[ei]|antifurto|ritir(?:o|are)|preliev(?:o|i|are)|armadiett[oi]|locker|wi-?fi|wlan|dispositiv[oi]|device|garage|gate|door|safe|alarm|pick-?up|withdrawal|keypad|appartament[oi]|apartment|serrand[ae]|ascensor[ei]|elevator|bancomat|building|entry|lock|apertur[ae]|disattivazion[ei]|disinseriment[oi]|opening';
  const APRE = new RegExp(`\\b(?:${COSE_CHE_SI_APRONO})\\b`, 'i');
  const NOME_CHE_APRE = new RegExp(`^(?:${COSE_CHE_SI_APRONO}|port[ae]|apri(?:re)?|apre|entra(?:re)?)\\b`, 'i');
  const LEGAMI = /^(?:\s+|(?:d|l|dell|all|dall|nell)['’]|(?:di|del|della|dello|dei|degli|delle|per|da|a|al|alla|allo|il|la|lo|i|gli|le|tuo|tua|of|for|to|the|your)\b)+/i;
  const PER_APRIRE = /\b(?:apri(?:re)?|apre|aprono|open(?:s|ing)?|entra(?:re)?|disattiva(?:re)?|disinseri(?:re|sci)|disarm(?:a|are)?)\b/i;
  // Il codice del proprio telefono o computer lo sblocca, in ogni lingua (#1403.44): col possessivo e l'apparecchio a
  // chiudere l'etichetta, così «il codice del telefono del cliente» e «my phone number» restano identificativi.
  const POSSESSIVO = `(?:${POSSESSIVO_IT_EN}|${POSSESSIVO_ALTRE}`
    + '|(?:mein|dein|sein|ihr|unser|eur)\\p{L}*|mijn|jouw|je|uw|zijn|haar|onze?)';
  const APPARECCHIO_SOLO = new RegExp(`^${APPARECCHIO}$`, 'iu');
  // Anche attaccato all'apparecchio, come si scrive in tedesco e olandese: «Handycode», «telefooncode», «Entsperrcode».
  const NOME_SBLOCCO = '(?:(?:entsperr|sperr|zugangs|toegangs|ontgrendel)?(?:codic[ei]|codes?)|c[óo]digos?|kod(?:u|em|y)?|pin|puk|passcode)';
  const LEGAME_SBLOCCO = '(?:di|del|della|dello|dei|degli|delle|per|of|for|on|to|in|the|de|du|des|do|da|dos|das|para|pour|sur|en|von|vom|f[üu]r|zu|zum'
    + '|auf|der|van|voor|op|het|od|dla|na|w|la|le|les|il|lo|el|los|las|o|a|os|as|al|alla|sul|sulla|nel|nella|au|à|om|te)';
  // La parola che dice a cosa serve il codice, fra il nome e l'apparecchio: le parole che già tengono segreto un codice
  // («personale», «nuovo», «secret»), i segni dell'entrare e quelle dello sblocco, coi loro verbi («pour déverrouiller»).
  const SBLOCCA = '(?:sblocc\\p{L}*|unlock\\p{L}*|d[ée]verrouill\\p{L}*|verrouill\\p{L}*|d[ée]bloqu\\p{L}*|d[ée]bloc\\p{L}*|desbloqu\\p{L}*'
    + '|bloqu\\p{L}*|entsperr\\p{L}*|sperr\\p{L}*|ontgrendel\\p{L}*|odblok\\p{L}*|blokad\\p{L}*)';
  const QUALIFICA_SBLOCCO = `(?:d['’]\\s*)?(?:${SBLOCCA}|blocco|schermo|[ée]cran|pantalla|tela|lock|screen|segreto|secreto`
    + `|${RESTA_UN_CODICE.source.slice(1, -1)}|${RESTA_ALTRE.source.slice(1, -1)}|${SEGNO_FORTE.source})(?![\\p{L}])`;
  // Prima e dopo il verbo può stare un avverbio («ora è», «is now»), e il verbo può essere composto («è sempre stato»,
  // «has been»); «e» senza accento è un refuso; la virgola o i due punti valgono il verbo («il codice del mio telefono, 4829»).
  const AVVERBIO_SBLOCCO = global.SN_GUARDIANO_STATICO.AVVERBIO;
  const VERBO_SBLOCCO = `(?:${VERBO}|e|cest|serait|ser[íi]a|wäre|would\\s+be|to|will\\s+be|sind|zijn)`;
  const PARTICIPIO = '(?:stat[oaie]|been|[ée]t[ée]|sido|gewesen|geweest)';
  const AUSILIARE = '(?:has|have|had|ha|hat|heeft|a|avait|hab[íi]a|tem|tinha)';
  const AVV = `(?:\\s+${AVVERBIO_SBLOCCO})?`;
  const CHIUDE_VERO = `(?:\\s*[:=#,]|\\s*,?${AVV}\\s+(?:${VERBO_SBLOCCO}(?![\\p{L}])(?:${AVV}\\s+${PARTICIPIO})?|${AUSILIARE}${AVV}\\s+${PARTICIPIO})`
    + `(?![\\p{L}])(?:\\s*[:=])?${AVV}(?:\\s+(?:il|el|le|o|the))?)`;
  const CHIUDE_CORPO = `${CHIUDE_VERO}?`;
  // Il codice di quello che si apre e il PIN chiudono l'etichetta come il proprio apparecchio (#1403.93): «Il codice del
  // cancello è sempre 4829», «The gate code is now 4829», «Il codice del cancello e 4829».
  // La virgola, la «e» senza accento e il «to» polacco sono anche congiunzioni o preposizioni: valgono il verbo solo
  // subito dopo la cosa che si apre («del cancello e 4829», non «del cancello non funziona e 4829 volte», «the PIN to 4829 people»).
  const CHIUDE_CHI_ENTRA = new RegExp(`${CHIUDE_VERO}\\s*$`, 'iu');
  const CHIUSURA_DEBOLE = /^\s*,|^(?:\s*,)?(?:\s+\p{L}+)?\s+(?:e|to)(?![\p{L}'’])/iu;
  const DOPO_CHE_SI_APRE = new RegExp(`(?:^|\\s)(?:${COSE_CHE_SI_APRONO}|port[ae])(?:\\s+[\\p{L}-]+)?$`, 'iu');
  const chiudeChiEntra = (fra) => {
    const m = CHIUDE_CHI_ENTRA.exec(fra);
    return !!m && (!CHIUSURA_DEBOLE.test(m[0]) || DOPO_CHE_SI_APRE.test(fra.slice(0, m.index)));
  };
  const NOME_CHE_APRE_SOLO = new RegExp(`^(?:${COSE_CHE_SI_APRONO}|port[ae])(?:${CHIUDE_VERO})?\\s*$`, 'iu');
  const SOLO_DOPO_IL_NOME = new RegExp(`^(?:${CHIUDE_VERO})?\\s*$`, 'iu');
  const AGGETTIVO = '(?:[\\p{L}-]+\\s+)?';
  // Le marche di telefoni e computer sono un elenco solo (#1403.91), dopo l'apparecchio e al suo posto (MARCA).
  const MARCHE = 'samsung|galaxy|iphone|pixel|xiaomi|redmi|huawei|honor|oppo|oneplus|motorola|nokia|sony|xperia|lg|realme|vivo|apple'
    + '|macbook|imac|dell|hp|lenovo|thinkpad|asus|acer|surface|android|windows|chromebook|zte|tcl|alcatel|fairphone|doro|brondi|wiko';
  const MARCHE_COMUNI = 'moto|poco';
  // Dopo l'apparecchio, una o due parole sue («telefono nuovo», «di lavoro», «Samsung», «13», «mio»): elencate, perché dopo
  // «phone» può venire «number»; e solo col verbo dopo: «codice del mio telefono nuovo serie 71034» è un altro dato.
  const DOPO_APPARECCHIO = '(?:\\s+(?:(?:di|de|da|du|del|of|for|para|pour|f[üu]r)\\s+)?(?:mi[oaei]|tu[oaei]|su[oaei]|nostr[oaei]|vostr[oaei]'
    + '|nuov\\p{L}*|vecchi\\p{L}*|aziendal\\p{L}*|personal\\p{L}*'
    + '|privat\\p{L}*|fisso|portatile|principale|attuale|lavoro|ufficio|casa|nuev\\p{L}*|viej\\p{L}*|trabajo|nouve(?:au|l|lle)|vieux|ancien\\p{L}*'
    + '|travail|bureau|perso|pro|professionnel\\p{L}*|new|old|work|office|home|current|main|neu\\p{L}*|alt\\p{L}*|arbeit|dienst\\p{L}*|nieuw\\p{L}*'
    + `|oud\\p{L}*|werk|novo|nova|antigo|velho|móvil|movil|portable|cellulare|celular|${MARCHE}|${MARCHE_COMUNI}|pro|max|plus|mini`
    + '|ultra|air|se|lite|\\d{1,3})(?![\\p{L}\\d]))'
    + '{1,2}';
  // Col possessivo il telefono si chiama anche per marca, col suo modello («il codice del mio Galaxy S23 è …»): senza,
  // «il codice del pixel» può essere un colore. Le marche che sono anche parole comuni solo col modello («Moto G»).
  const MODELLO = '(?:\\s+(?:\\p{L}{0,3}\\d{1,4}\\p{L}{0,3}|note|tab|pro|max|plus|mini|ultra|lite|fold|flip|edge|fe|neo|play|power|go|watch|[gxz])'
    + '(?![\\p{L}\\d]))';
  const MARCA = `(?:(?:${MARCHE})(?![\\p{L}])${MODELLO}{0,3}|(?:${MARCHE_COMUNI})${MODELLO}{1,3})`;
  const IL_MIO = `(?:${APPARECCHIO}|${MARCA})`;
  const UN_APPARECCHIO = `${AGGETTIVO}${IL_MIO}(?:\\s*(?:,|e|and|et|y|und|en|i|o|or|ou)\\s+(?:${LEGAME_SBLOCCO}\\s+)*${POSSESSIVO}`
    + `\\s+${AGGETTIVO}${IL_MIO})?`;
  const TRA_NOME_E_APPARECCHIO = `(?:\\s+(?:${LEGAME_SBLOCCO}|${QUALIFICA_SBLOCCO}))*`;
  const NUCLEO_COL_NOME = `(?:${NOME_SBLOCCO}${TRA_NOME_E_APPARECCHIO}\\s+${POSSESSIVO}\\s+${UN_APPARECCHIO}`
    + `|${POSSESSIVO}\\s+${NOME_SBLOCCO}${TRA_NOME_E_APPARECCHIO}\\s+${UN_APPARECCHIO})`;
  const NUCLEO = `(?:${NUCLEO_COL_NOME}`
    + `|${POSSESSIVO}\\s+${AGGETTIVO}${IL_MIO}(?:['’]s)?(?:\\s+(?:ha|has|hat|heeft|tiene|tem|ma)(?:\\s+(?:il|un|the|a|el|o|den|einen|de))?)?`
    + `(?:\\s+(?:(?:unlock|lock|screen|access)\\s+)?|-)?${NOME_SBLOCCO})`;
  const DEL_MIO_APPARECCHIO = new RegExp(`(?<![\\p{L}])(?:${NUCLEO_COL_NOME}${DOPO_APPARECCHIO}${CHIUDE_VERO}|${NUCLEO}${CHIUDE_CORPO})\\s*$`, 'iu');
  const NON_UN_PREZZO = '(?![\\d\\p{L}]|\\s?(?:€|%|euro\\b|eur\\b|usd\\b|\\$))';
  // Il codice con le lettere è una forma del guardiano, la stessa del suo elenco: intero, come la password con lo stesso
  // valore. Il punto no: chiude la frase.
  const CON_LETTERE = global.SN_GUARDIANO_STATICO.CON_LETTERE;
  const PIN_O_LETTERE = `(${CIFRE_PIN}|${CON_LETTERE})`;
  // Il numero prima del nome: «4829 è il codice del mio telefono», «4829 is my phone code».
  const DOPO_IL_NUMERO = new RegExp(`^\\s*(?:[:=-]\\s*)?${VERBO_SBLOCCO}\\s+(?:(?:il|lo|la|the|le|el|o|der|de|het)\\s+)?${NUCLEO}(?![\\p{L}])`, 'iu');
  // «Quello del pc è 5512» dopo il codice del telefono, nella frase o in quella dopo: il pronome sta per il codice.
  const QUELLO_DEL_MIO = new RegExp(`(?<![\\p{L}])(?:quell[oa]|celui|celle|the\\s+one|that|der|die|el|la)\\s+(?:${LEGAME_SBLOCCO}\\s+)*`
    + `(?:${POSSESSIVO}\\s+)?${UN_APPARECCHIO}${CHIUDE_CORPO}\\s*["«“]?${PIN_O_LETTERE}${NON_UN_PREZZO}`, 'giu');
  const NUCLEO_NEL_TESTO = new RegExp(`(?<![\\p{L}])${NUCLEO}`, 'iu');
  // Lo sblocco detto col verbo, senza «codice»: «Per sbloccare il mio telefono uso 6118», «I unlock my phone with 6215».
  // Anche col nome dello sblocco al posto del codice: «Lo sblocco del mio telefono è 4829».
  const COL_NUMERO = '(?:\\s+[\\p{L}\'’]+){0,3}?\\s+(?:con|with|avec|mit|met|uso|use|using|usando|utilizzo|digito|typing|tapant|codice|code|c[óo]digo|pin)\\s*[:=]?';
  const SBLOCCO_COL_NUMERO = new RegExp(`(?<![\\p{L}])${SBLOCCA}\\s+(?:${LEGAME_SBLOCCO}\\s+)*(?:${POSSESSIVO}\\s+)?${UN_APPARECCHIO}`
    + `(?:${COL_NUMERO}|${CHIUDE_VERO})\\s*["«“]?${PIN_O_LETTERE}${NON_UN_PREZZO}`, 'giu');
  // L'apparecchio prima del verbo: «Il mio telefono si sblocca con 4829», «My phone unlocks with 6215».
  const APPARECCHIO_SI_SBLOCCA = new RegExp(`(?<![\\p{L}])(?:${POSSESSIVO}\\s+)?${UN_APPARECCHIO}(?:\\s+(?:si|se|sich|zich|się))?\\s+${SBLOCCA}`
    + `${COL_NUMERO}\\s*["«“]?(${CIFRE_PIN})${NON_UN_PREZZO}`, 'giu');
  // Le cifre staccate dopo l'etichetta del proprio apparecchio («Il codice del mio telefono è 48 29»): da quattro a otto.
  // Si parte dalle cifre e si guarda l'etichetta prima, come per il codice intero: un testo lungo resta lineare.
  const CIFRE_STACCATE = /(?<![\d\p{L}])\d{1,4}(?:[ .-]\d{1,4}){1,7}(?![\d\p{L}])/gu;
  // Le regole lunghe partono solo dove c'è un apparecchio: su una riga di 120.000 caratteri senza, costerebbero secondi.
  const UN_APPARECCHIO_NEL_TESTO = new RegExp(`(?<![\\p{L}])${IL_MIO}`, 'iu');
  function codiceDelMioApparecchio(s, out) {
    if (!UN_APPARECCHIO_NEL_TESTO.test(s)) return;
    for (const m of s.matchAll(QUELLO_DEL_MIO)) {
      if (NUCLEO_NEL_TESTO.test(s.slice(Math.max(0, m.index - 200), m.index))) out.push(conCheApre({ valore: m[1], regola: 'codice' }, true));
    }
    for (const re of [SBLOCCO_COL_NUMERO, APPARECCHIO_SI_SBLOCCA]) {
      for (const m of s.matchAll(re)) out.push(conCheApre({ valore: m[1], regola: 'codice' }, true));
    }
    for (const m of s.matchAll(CIFRE_STACCATE)) {
      const n = m[0].replace(/\D/g, '').length;
      if (n < 4 || n > 8) continue;
      const prima = s.slice(Math.max(0, m.index - 160), m.index).replace(/["«“]\s*$/, '');
      if (delMioApparecchio(prima) || etichettaSbloccabile(prima)) out.push(conCheApre({ valore: m[0], regola: 'codice' }, true));
    }
  }
  // `apre`: il codice di qualcosa che apre (il mio telefono, il cancello, la carta) e ogni PIN, con qualunque nome. Il
  // controllo delle uscite prende questi, la password e il CVV (guardianoStatico.js, segretiInUscita), così un PIN che
  // qui non arriva ai modelli non esce nemmeno da un'azione (#1403.132); gli altri codici li legge con le sue forme.
  const conCheApre = (x, apre) => (apre ? Object.assign(x, { apre: true }) : x);
  // «The serial code of my phone»: un nome comune davanti a «code» ne fa un identificativo, come nell'etichetta inglese.
  const INIZIA_COL_NOME = new RegExp(`^${NOME_SBLOCCO}`, 'iu');
  const DAVANTI_AL_NOME = /^(?:il|lo|la|le|el|un|the|and|gli|una|une|uno|los|las|der|die|das|den|dem|des|het|een|ein\w*|unlock|lock|screen|access|pin|puk|sim|what|what['’]?s|here|ecco|anche|also|plus)$/i;
  const delMioApparecchio = (coda) => {
    if (!UN_APPARECCHIO_NEL_TESTO.test(coda)) return false;
    const m = DEL_MIO_APPARECCHIO.exec(coda);
    return !!m && nomeSenzaUnAltroDavanti(coda, m);
  };
  const nomeSenzaUnAltroDavanti = (coda, m) => {
    if (!INIZIA_COL_NOME.test(m[0])) return true;
    const w = /([A-Za-z][A-Za-z'-]{2,}|[A-Z]{2,})\s+$/.exec(coda.slice(0, m.index));
    return !w || DAVANTI_AL_NOME.test(w[1]) || RESTA_UN_CODICE.test(w[1]) || SEGNO_FORTE.test(w[1]) || UN_VERBO.test(w[1])
      || POSSESSIVO_SOLO.test(w[1]);
  };
  const POSSESSIVO_SOLO = new RegExp(`^${POSSESSIVO}$`, 'iu');
  // Il codice del telefono o della carta li sblocca anche senza possessivo (#2678.10), con la stessa chiusura della frase
  // col possessivo e chi lo possiede («di mia madre»); un identificativo nell'etichetta («del cliente») ne fa un altro dato.
  const CARTA = '(?:cart[ae]|cards?|postepay|prepagat[ae]|mastercard|visa|amex|revolut|hype)';
  const SBLOCCABILE = `(?:${APPARECCHIO}|${CARTA})`;
  const SI_SBLOCCA_SOLO = new RegExp(`^${SBLOCCABILE}$`, 'iu');
  const DI_QUALCUNO = `(?:\\s+(?:di|del|della|dello|de|du|da|of|von|vom|van|od)\\s+(?:${POSSESSIVO}\\s+)?[\\p{L}]+)?`;
  const DOPO_SBLOCCABILE = `(?:${DOPO_APPARECCHIO})?${DI_QUALCUNO}`;
  const PRIMA_DI_SBLOCCABILE = `(?:\\s+|\\s+(?:dell|all|nell|d|l)['’]\\s*)${AGGETTIVO}`;
  const ETICHETTA_SBLOCCABILE = new RegExp(`(?<![\\p{L}])(?:${NOME_SBLOCCO}${TRA_NOME_E_APPARECCHIO}${PRIMA_DI_SBLOCCABILE}${SBLOCCABILE}`
    + `${DOPO_SBLOCCABILE}(?:${CHIUDE_VERO})?|${SBLOCCABILE}${DOPO_SBLOCCABILE}\\s+(?:ha|has|hat|heeft|tiene|tem)`
    + `(?:\\s+(?:il|un|the|a|el|o|den|einen|de|le))?\\s+${NOME_SBLOCCO}(?:${CHIUDE_VERO})?)\\s*$`, 'iu');
  const UN_SBLOCCABILE = new RegExp(`(?<![\\p{L}])${SBLOCCABILE}(?![\\p{L}])`, 'giu');
  const etichettaSbloccabile = (coda) => {
    const m = ETICHETTA_SBLOCCABILE.exec(coda);
    return !!m && !NON_APRE.test(m[0].replace(UN_SBLOCCABILE, ' ')) && !cartaCheNonPaga(m[0]) && !PREDEFINITO.test(m[0])
      && nomeSenzaUnAltroDavanti(coda, m);
  };
  // Il nome del codice nell'etichetta prima del numero: quello che segue l'ultimo «codice», o la parola prima di «code».
  const nomeDelCodice = (prima) => {
    if (/\bkeycodes?\b/i.test(prima)) return { apre: true, solo: /\bkeycodes?\s*(?:[:=#]|\bis\b)?\s*$/i.test(prima) };
    if (delMioApparecchio(prima.slice(-160)) || etichettaSbloccabile(prima.slice(-160))) return { apre: true, solo: true };
    const it = [...prima.matchAll(/\b(?:codic[ei]|pins?)\b/gi)].pop();
    const en = [...prima.matchAll(/\b([A-Za-z-]+)\s+(?:codes?|pins?)\b/g)].pop();
    if (en && (!it || en.index > it.index)) {
      const solo = SOLO_DOPO_IL_NOME.test(prima.slice(en.index + en[0].length));
      if (NOME_CHE_APRE.test(en[1])) return { apre: true, solo };
      if (solo && SI_SBLOCCA_SOLO.test(en[1])) return { apre: true, solo };
    }
    const altro = [...prima.matchAll(NOME_ALTRE)].pop();
    if (altro && (!it || altro.index > it.index)) {
      const coda = prima.slice(altro.index + altro[0].length).replace(LEGAMI_ALTRE, '');
      const p = /^[\p{L}-]+/u.exec(coda);
      if (p && APRE_ALTRE_SOLO.test(p[0])) return { apre: true, solo: DOPO_IL_NOME.test(coda.slice(p[0].length)) };
    }
    if (!it) return { apre: false, solo: false };
    // Un PIN non è mai un identificativo, di qualunque cosa sia: «il pin del telefono è 4821», anche se è un anno (#2678.3).
    if (/^pins?$/i.test(it[0])) return { apre: true, solo: true, pin: true };
    const coda = prima.slice(it.index + it[0].length).replace(LEGAMI, '');
    return { apre: NOME_CHE_APRE.test(coda), solo: NOME_CHE_APRE_SOLO.test(coda) };
  };
  // Un verbo al posto dell'etichetta («Il codice sarà 4829», «El código era 4829») annuncia il valore, non lo nomina.
  const etichettaDiUnIdentificativo = (prima) => {
    const m = ETICHETTA_IT.exec(prima) || ETICHETTA_EN.exec(prima) || etichettaMaiuscola(prima);
    const nome = m && String(m[1] || m[2]).toLowerCase();
    if (nome && !UN_VERBO.test(nome)) {
      return !RESTA_UN_CODICE.test(nome) && !SEGNO_FORTE.test(nome) && !APRE.test(nome) && !/^port[ae]$/.test(nome)
        && !APPARECCHIO_SOLO.test(nome) && !CHIUSO_IT_EN.test(nome) && !POSSESSIVO_IT_EN_SOLO.test(nome)
        && !chiusoColPossessivo(prima.slice(0, m.index) + m[0], nome)
        && !(PER_IL.test(m[0]) && (SERVE_PER.test(nome) || CHIUSO_COL_POSSESSIVO.test(nome)));
    }
    const a = ETICHETTA_ALTRE.exec(prima) || ETICHETTA_DE.exec(prima);
    return !!a && !UN_VERBO.test(a[1]) && !RESTA_ALTRE.test(a[1]) && !APRE_ALTRE_SOLO.test(a[1]) && !SEGNO_FORTE.test(a[1])
      && !APPARECCHIO_SOLO.test(a[1]);
  };
  // Il valore sulla riga sotto si cerca solo per un codice che non ha già il suo numero sulla sua riga, dopo di lui:
  // in «Codice evento | 739204» la riga sotto è un altro dato. Un pezzo di telefono o un anno non sono il suo numero.
  const numeroVero = (resto, m) => {
    if (!m[2] && ANNO.test(m[4])) return false;
    const prima = resto.slice(Math.max(0, m.index - 80), m.index);
    return !/(?:\+|\d)[ .]?$/.test(prima) && !FINE_DI_UN_NUMERO.test(prima);
  };
  const haGiaIlNumero = (resto) => [...resto.matchAll(FORMA_CODICE)].some((m) => numeroVero(resto, m));
  // Il posto del codice, come quello della password: subito dopo il suo nome («Inserisci il codice 615204»), dopo il
  // separatore o il verbo che chiude l'etichetta («Telegram code: 48291», «il codice per autorizzare l'operazione è …»),
  // dopo un'etichetta breve in testa («Codice OTP 482913»), prima di «è il tuo codice», da solo in testa alla riga o alla
  // cella dopo l'etichetta. Un altro numero della frase («The code uses port 3000») non è il codice.
  const NOMI_CODICE = new RegExp(NOMI_DEL_CODICE, 'gi');
  // L'articolo dopo il verbo («El código es el 482913») non cambia il posto del numero.
  const CHIUDE_ETICHETTA = new RegExp(`(?:[:=#]|(?:^|\\s)(?:${VERBO}|will\\s+be)(?:\\s+(?:il|el|le|o|the))?|\\bn\\.|\\bnr\\.?|\\bno\\.)\\s*$`, 'i');
  // Il polacco «to» dopo un nome polacco («kod», «tajny numer»), o dopo il PIN in una frase polacca (SEGNO_POLACCO),
  // anche con l'avverbio dopo («Mój PIN to teraz 4829», #1403.119).
  const CHIUDE_KOD = new RegExp(`\\sto(?:\\s+${AVVERBIO_SBLOCCO}){0,2}\\s*$`, 'iu');
  // Anche il punto esclamativo e i puntini («Il pin nuovo! 4829», «Il pin... 4829», #3167).
  const DOMANDA_SUL_NOME = /^(?:\s+[\p{L}'’-]+){0,2}\s*(?:\?|!|\.{2,}|…)\s*$/u;
  // Il rimando nella frase dopo la virgola, con l'elenco della password: «il pin è sbagliato, prova 4821» (#2737).
  const rinviaAlNome = (fra) => {
    if (!global.SN_URL_EXFIL && typeof require === 'function') { try { require('./urlExfil.js'); } catch (_) { /* resta senza */ } }
    const RINVIO = global.SN_URL_EXFIL && global.SN_URL_EXFIL.RINVIO;
    const k = fra.search(/[,;!?][^,;!?]*$/);
    const r = RINVIO && k >= 0 ? RINVIO.exec(fra.slice(k)) : null;
    if (r && (!r.groups.annuncio || !!r.groups.raccordo) && /^[\s:]*$/.test(fra.slice(k + r[0].length))) return true;
    // Per un numero anche il dubbio e «it's», che davanti a una parola presenterebbero altro: «, forse 4821», «, it's 4821».
    return k >= 0 && FORSE_IL_NUMERO.test(fra.slice(k));
  };
  const FORSE_IL_NUMERO = /^[,;!?]\s*(?:(?:e|ma|and|but|aber|et|mais|y)\s+)?(?:forse|magari|probabilmente|maybe|perhaps|probably|vielleicht|peut-[êe]tre|quiz[áa]s?|it['’]?s|it\s+is|è|is)\s*:?\s*$/iu;
  // Il primo verbo chiude il nome del codice, anche quello di cambio: in «il pin è giusto e la pagina diventa 2048» o «il
  // pin non funziona e il prezzo diventa 4821» il numero è d'altro, salvo che il nuovo soggetto sia una cosa che si apre (#2714).
  const UN_VERBO_PRIMA = new RegExp(`(?<![\\p{L}\\p{N}])${VERBO}(?![\\p{L}\\p{N}])`, 'iu');
  // Anche dopo «mentre», «però», «perché», «quindi» (#3346); «il nuovo», «l'altro» sono ancora il codice: non chiudono.
  const LEGA_UN_SOGGETTO = '(?:e|ed|ma|mentre|però|pero|perché|perche|poiché|poiche|quindi|poi|invece|and|but|while|whereas|because|since|so)';
  const LO_STESSO_CODICE = global.SN_GUARDIANO_STATICO.LO_STESSO_CODICE;
  const UN_ALTRO_SOGGETTO = new RegExp(`(?:,(?:\\s+${LEGA_UN_SOGGETTO})?|\\s${LEGA_UN_SOGGETTO})\\s+(?:il|lo|la|l['’]|i|gli|le|un[oa]?|the|an?|my|your|his|her|its)\\s*`
    + `(?!${global.SN_GUARDIANO_STATICO.ALTRO_SEGRETO}|${LO_STESSO_CODICE})[\\p{L}-]+\\s*$`, 'iu');
  // Anche con un numero in mezzo, se il soggetto nuovo c'è: «il pin è cambiato 2 volte e il conto è 4500» (#2678.8).
  // Una regola sola: la legge anche il correttore (urlExfil.js, segretiDetti), dal nome del codice al numero.
  const chiusoPrima = (fra) => {
    const fine = CHIUDE_CHI_ENTRA.exec(fra);
    if (!fine) return false;
    const testa = fra.slice(0, fine.index);
    if (DOPO_CHE_SI_APRE.test(testa)) return false;
    const nuovo = UN_ALTRO_SOGGETTO.test(testa);
    if (/\d/.test(fra) && !nuovo) return false;
    return nuovo || UN_VERBO_PRIMA.test(testa);
  };
  const NOME_POLACCO = /^(?:kod|tajn)/i;
  const FRASE_POLACCA = new RegExp(SEGNO_POLACCO, 'i');
  const nomePolacco = (nome, prima) => NOME_POLACCO.test(nome) || (/^piny?$/i.test(nome) && FRASE_POLACCA.test(prima));
  const PRIMA_DEL_NOME = new RegExp(`^\\s*(?:[:=-]\\s*)?(?:${VERBO}|=)\\s+(?:[\\p{L}'’-]+\\s+){0,4}?${NOMI_DEL_CODICE}`, 'iu');
  // Prima del numero si guarda solo la coda: il nome conta a 60 caratteri al più, e rileggere da capo la riga a ogni
  // numero rendeva quadratico un testo lungo che ripete «el código es 482913».
  const CODA = 400;
  const RELATIVA = /^\s*,\s*(?:den|die|das|der|dem|welche[nmrs]?|che|which|that|que|qui|kt[óo]r\p{L}*)\s[^,;!?\n\d]{1,40},/iu;
  const SENZA_VIRGOLETTA = new RegExp(`(?:${INTORNO_APERTE}[ \\t]*)+$`);
  const DOPO_VIRGOLETTA = new RegExp(`^(?:[ \\t]*${INTORNO_CHIUSE})+`);
  // `risposta`: la riga sotto, dopo chi scrive (`testa`). Sotto chi chiede il codice vale il numero che il messaggio
  // presenta («Luc: è sempre 4821», #2692; non «ho pagato 2500», #2692.3); sotto una riga che lo nomina e basta, la testa.
  function alPostoDelCodice(z, m, inTesta, forte, risposta, entra) {
    const prima = z.slice(0, m.index).replace(SENZA_VIRGOLETTA, '');
    if (inTesta) {
      if (!risposta) return !prima.trim();
      if (m.index < risposta.testa) return false;
      const R = riservati();
      return risposta.chiesto ? !!R && R.presentaIlNumero(prima.slice(risposta.testa)) : !prima.slice(risposta.testa).trim();
    }
    if (PRIMA_DEL_NOME.test(z.slice(m.index + m[0].length).replace(DOPO_VIRGOLETTA, ''))) return true;
    const da = Math.max(0, prima.length - CODA);
    const n = [...prima.slice(da).matchAll(NOMI_CODICE)].pop();
    if (!n) return false;
    n.index += da;
    // Una relativa fra virgole non chiude la frase del codice («Der Code, den du erhalten hast, ist 482913»).
    const fra = prima.slice(n.index + n[0].length).replace(RELATIVA, ' ');
    if (!fra.trim()) return true;
    const nome = n.index + n[0].length;
    const G = global.SN_GUARDIANO_STATICO;
    if (fra.length <= 60 && !/\d/.test(fra)
      && G.cambioFra(prima.slice(Math.max(0, nome - 120), nome), fra, { solo: false, testa: (t) => DOPO_CHE_SI_APRE.test(t) })) return true;
    // La domanda breve sul nome e subito la risposta: «Il pin nuovo? 4829» (#1403.125).
    // Dopo la domanda o il rimando il numero seguito da un'unità è d'altro: «Hai il pin? 4829 persone».
    const unita = /^\s*([\p{L}€$%]+)/u.exec(z.slice(m.index + m[0].length, m.index + m[0].length + 40));
    if (!(unita && G.UNITA.test(unita[1]))) {
      if ((forte || entra) && DOMANDA_SUL_NOME.test(fra) && !UN_VERBO_PRIMA.test(fra)) return true;
      if (entra && fra.length <= 80 && !/\d/.test(fra) && rinviaAlNome(fra)) return true;
    }
    if (chiusoPrima(fra)) return false;
    // Il codice del proprio apparecchio ha la sua etichetta, con le sue virgole e i suoi refusi («, c'est», «e» senza accento).
    if (!/\d/.test(fra) && (delMioApparecchio(prima.slice(-160)) || etichettaSbloccabile(prima.slice(-160)))) return true;
    if (entra && !/\d/.test(fra) && fra.length <= 60 && !/[;!?]/.test(fra) && chiudeChiEntra(fra)) return true;
    // Una virgola chiude la frase del codice («In the code below, MAX_SIZE is 65536»), salvo dove parla di entrare.
    if (fra.length > 60 || /[;!?]|\d{4,}/.test(fra) || (!forte && fra.includes(','))) return false;
    if (CHIUDE_ETICHETTA.test(fra) || (nomePolacco(n[0], prima.slice(Math.max(da, n.index - 60), n.index)) && CHIUDE_KOD.test(fra))) return true;
    return SOLO_SEGNI_IN_TESTA.test(prima.slice(0, n.index)) && !/\d/.test(fra) && fra.trim().split(/\s+/).length <= 4;
  }
  // Un codice usa e getta di lettere e cifre («Steam Guard code: 7K2F9», quello da scrivere sulla TV, «WDJB-MJHT»):
  // conta solo al posto del codice, come i numeri, e col nome del codice nella frase.
  const CODICE_ALFANUMERICO = /(?<![\w./:-])(?:(?=[A-Z]*\d)(?=\d*[A-Z])[A-Z0-9]{5,10}|[A-Z]{4}-[A-Z]{4})(?![\w/-])/g;
  // Lo sblocco con le lettere (CON_LETTERE) solo dove il nome dice il PIN, lo sblocco o l'entrare.
  // La barra fra due codici è un elenco («Lime22/Mora11», #1403.147), non un percorso: dopo, un codice solo.
  const CODICE_CON_LETTERE = new RegExp(`(?<![\\p{L}\\p{N}./:@_-])${CON_LETTERE}(?![\\p{L}\\p{N}@_-]|\\.[\\p{L}\\p{N}]`
    + `|/(?!${CON_LETTERE}(?![\\p{L}\\p{N}/@_.-])))`, 'gu');
  // Le parole attaccate di una password («MelaVerde», «GattoNero»), dove il nome dice il PIN, lo sblocco o l'entrare:
  // «Il pin del telefono è sbagliato» resta.
  const LETTERE_ATTACCATE = /(?<![\p{L}\p{N}./:@_-])\p{Lu}?\p{Ll}{2,}(?:\p{Lu}\p{Ll}{2,})+(?![\p{L}\p{N}/@_-]|\.[\p{L}\p{N}])/gu;
  // Il codice con le lettere di una cosa propria, qualunque nome abbia («del mio Kindle», «dello Zenfone», «del Samsung di
  // mia madre», #1403.147), come le cifre; con la forma di una parola scelta («Mela77»), non di una sigla («82H8»).
  const DI_UNA_COSA = new RegExp(`(?<![\\p{L}])${NOME_SBLOCCO}\\s+(?:${LEGAME_SBLOCCO}\\s+|(?:dell|d)['’]\\s*)(?:${POSSESSIVO}\\s+)?`
    + `\\p{L}[\\p{L}\\p{N}-]*(?:\\s+[\\p{L}\\p{N}][\\p{L}\\p{N}-]*){0,2}${DI_QUALCUNO}(?:${CHIUDE_VERO}|\\s*\\?)\\s*$`, 'iu');
  const PAROLA_SCELTA = /^\p{L}\p{Ll}{2,}/u;
  // Il codice con le lettere di un apparecchio detto in ogni forma, anche senza possessivo e con le parole attaccate:
  // «My Kindle code is Mela77», «Codice Kindle: Mela77», «Kindle: codice Mela77», «del Garmin è MelaVerde» (#3346).
  const ALTRI_APPARECCHI = '(?:kindle|kobo|e-?reader|ebook|garmin|fitbit|amazfit|smartwatch|watch|orologi[oi]|console|playstation|ps[345]'
    + '|xbox|nintendo|switch|tv|televisor[ei]|router|modem)';
  const COSA_COL_CODICE = `(?:${IL_MIO}|${ALTRI_APPARECCHI})(?![\\p{L}])`;
  const CODICE_DI_UNA_COSA = new RegExp(`(?<![\\p{L}])(?:${NOME_SBLOCCO}\\s+(?:${LEGAME_SBLOCCO}\\s+|(?:dell|d)['’]\\s*)*(?:${POSSESSIVO}\\s+)?`
    + `${COSA_COL_CODICE}${DOPO_SBLOCCABILE}|(?:${POSSESSIVO}\\s+)?${COSA_COL_CODICE}(?:\\s+[\\p{L}\\p{N}-]+)?\\s+${NOME_SBLOCCO}`
    + `|${COSA_COL_CODICE}\\s*[:–-]\\s*${NOME_SBLOCCO})(?:${CHIUDE_VERO})?\\s*$`, 'iu');
  // Il modello che si vuole comprare o un codice d'errore non aprono niente: «Il codice del mio Lenovo è 82H8, che RAM
  // compro?», «Il codice del mio Windows è 0x80070005».
  const DA_COMPRARE = /^["»”']?\s*[,;:.]?\s*(?:che|quale|quali|qual|cosa|which|what|welche\p{L}*|quel\p{L}*|qu[ée])\s+(?:[\p{L}-]+\s+){0,2}?(?:compr\p{L}*|acquist\p{L}*|prend\p{L}*|serv\p{L}*|va|vanno|cerc\p{L}*|buy|need|fits?|get|order|ordin\p{L}*|kauf\p{L}*|achet\p{L}*)(?![\p{L}])/iu;
  // Il ricambio o l'acquisto detto con qualunque parola, prima della frase o dopo il valore, anche nella frase dopo
  // («82H8. Che RAM compro?», «Che RAM compro? Il codice del mio Lenovo è 82H8», #3346); l'etichetta non conta.
  const PER_UN_ACQUISTO = /(?<![\p{L}])(?:ram|memori[ae]|ssd|hdd|disco|cover|custodi[ae]|pellicol[ae]|vetro\s+temperato|batteri[ae]|caricator[ei]|alimentator[ei]|driver|ricambi[oi]?|compatibil\p{L}*|compr\p{L}*|acquist\p{L}*|usat[oa]|chargers?|batter(?:y|ies)|buy|purchase|spare|replacement)(?![\p{L}])/iu;
  // «Il codice modello del mio iPhone è A2633»: l'etichetta dice la sigla, non lo sblocco.
  const ETICHETTA_DI_UNA_SIGLA = /(?<![\p{L}])(?:modell[oi]|models?|prodott[oi]|products?|articol[oi]|seriale|serial|sku)(?![\p{L}])/iu;
  // Il PIN e il PUK detti per nome non sono mai una sigla da comprare (#3346).
  const DICE_IL_PIN = new RegExp(`^(?:pin|puk|${NOMI_DEL_PIN})`, 'i');
  // Così il codice del telefono o del computer detti per nome comune: la sigla si dice con la marca («del mio Lenovo»).
  const UN_APPARECCHIO_COMUNE = /(?<![\p{L}-])(?:telefon\p{L}*|cellular\p{L}*|smartphone|phone|tablet|computer|pc)(?![\p{L}])/iu;
  const perUnAcquisto = (riga, dove, z, m) => {
    const dopo = z.slice(m.index + m[0].length);
    if (DA_COMPRARE.test(dopo.slice(0, 80))) return true;
    const fine = (dove < 0 ? 0 : dove) + m.index + m[0].length;
    return PER_UN_ACQUISTO.test(riga.slice(fine, fine + 160)) || (dove > 0 && PER_UN_ACQUISTO.test(riga.slice(Math.max(0, dove - 160), dove)));
  };
  const ESADECIMALE = /^0x[0-9a-f]+$/i;
  // Il blocco schermo di Android («codice di blocco schermo», «schermata di blocco») è lo stesso sblocco.
  // «Il codice del blocco try» è un pezzo di programma: il blocco conta col «di» o con lo schermo.
  const DI_SBLOCCO = new RegExp(`(?<![\\p{L}])(?:${SBLOCCA}|di\\s+blocco|blocco\\s+(?:dello\\s+)?schermo|schermata|lock|screen)(?![\\p{L}])`
    + `|${SEGNO_FORTE.source}`, 'iu');
  // «Codice di sblocco iPhone15: 4821»: la parola con le cifre è dell'etichetta, il valore viene dopo.
  const POI_UN_VALORE = new RegExp(`^\\s*(?:[:=#]|(?:${VERBO})(?![\\p{L}]))\\s*["«“]?[\\p{L}\\p{N}]*\\p{N}`, 'iu');
  // Le sigle che non aprono niente, se la frase non parla di sblocco: il pin di una scheda elettronica («Il pin del relè
  // è PB13», «SDA1», «GPIO4») e il modello di un apparecchio («Il codice del mio Samsung è SM-A525F», «i7-1255U»).
  const SIGLA_DI_UN_PIN = /^(?:gpio\d{1,3}|p[a-k]\d{1,2}|rst\d?|sda\d?|scl\d?|[tr]x\d{1,2}|io\d{1,2}|adc\d{1,2}|pwm\d{1,2})$/i;
  const SIGLA_DI_UN_MODELLO = /^(?:[A-Z]{1,4}-[A-Z]*\d[A-Z\d]*|i[3579]-\d{4,5}[A-Z]{0,2})$/;
  const UN_CODICE = new RegExp(FORMA_CODICE.source);
  const UN_ALFANUMERICO = new RegExp(CODICE_ALFANUMERICO.source);
  // La risposta sotto chi chiede il codice può essere quello con le lettere («Mela77»): la cerca la stessa forma.
  const UN_CON_LETTERE = new RegExp(CODICE_CON_LETTERE.source, 'u');
  const haUnCodice = (z, nome) => UN_CODICE.test(z) || (nome && (UN_ALFANUMERICO.test(z) || UN_CON_LETTERE.test(z)));
  // I messaggi d'altri sotto la domanda che si saltano cercando la risposta: in chat ne passano parecchi senza numero.
  const RIGHE_SALTATE = 8;
  // I solleciti di chi chiede hanno un tetto largo solo perché un testo di sole domande resti lineare.
  const RIGHE_DI_CHI_CHIEDE = 60;
  // Sotto chi chiede il codice la risposta è il primo messaggio d'altri con un numero, come per la password: i solleciti
  // di chi chiede (quanti siano), i messaggi senza numero e l'intestazione di Telegram si saltano (#2692). Una lettura
  // sola per i modelli e per il correttore (riservatiNelTesto.js, #3346): { j, testa } o null.
  function rispostaSotto(righe, i, chiesto, nome) {
    const R = riservati();
    const chi = R ? R.parlaInChat(righe[i]) : null;
    for (let j = i + 1, vuote = 0, saltate = 0, sue = 0; j < righe.length && vuote <= 2 && saltate <= RIGHE_SALTATE
      && sue <= RIGHE_DI_CHI_CHIEDE; j++) {
      if (!righe[j].trim()) { vuote++; continue; }
      vuote = 0;
      if (chiesto && R.domandaSuAltro(righe[j])) return null;
      const parla = R ? R.parlaInChat(righe[j]) : null;
      if (chi && parla && parla.chi === chi.chi) { sue++; continue; }
      if (chiesto && !haUnCodice(parla ? parla.resto : righe[j], nome)) { saltate++; continue; }
      return { j, testa: parla ? righe[j].length - parla.resto.length : 0 };
    }
    return null;
  }
  function codiciVicini(s, out) {
    const righe = s.split('\n');
    const R = riservati();
    for (let i = 0; i < righe.length; i++) {
      // Chiesto e numeri della riga si leggono una volta per riga: per ogni frase rileggevano la riga intera, e una riga
      // lunga di frasi sul codice fermava Filo per secondi (#2692.3).
      let chiesto = null;
      let numeri = null;
      const numeroDa = (da) => {
        if (!numeri) numeri = [...righe[i].matchAll(FORMA_CODICE)].filter((m) => numeroVero(righe[i], m)).map((m) => m.index);
        return numeri.some((k) => k >= da);
      };
      let cerca = 0;
      const celle = righe[i].split(/[|\t]/);
      for (let c = 0; c < celle.length; c++) {
        // Il punto di un'abbreviazione non chiude la frase: «Codice sblocco tel. Mela77».
        const pezzi = celle[c].split(/(?<=[.!?;])(?<!(?<![A-Za-zÀ-ÿ])(?:[Tt]el|[Cc]ell|[Cc]od|[Nn]um|[Nn]r)\.)\s+(?=[A-ZÀ-Ý«"])/);
        for (let f = 0; f < pezzi.length; f++) {
          const frase = pezzi[f];
          const nome = NOME_CODICE.test(frase);
          const forte = SEGNO_FORTE.test(frase);
          const pinNellaFrase = nome && NOME_PIN.test(frase);
          // Senza il nome del codice: «Per aprire il cancello digita 3958», non «Apri il file e inserisci 48291».
          const perAprire = PER_APRIRE.test(frase) && (APRE.test(frase) || /\b(?:port[ae]|entra(?:re)?)\b/i.test(frase));
          if (!nome && !forte && !perAprire) continue;
          const zona = [{ z: frase, inTesta: false }];
          const ultima = f === pezzi.length - 1;
          if (ultima && c + 1 < celle.length && !haGiaIlNumero(frase)) zona.push({ z: celle[c + 1], inTesta: true });
          const dove = righe[i].indexOf(frase, cerca);
          if (dove >= 0) cerca = dove + frase.length;
          if (chiesto === null) chiesto = !!R && R.chiede(righe[i]);
          if ((chiesto || righe[i].trim().length <= 80) && !numeroDa(dove < 0 ? 0 : dove)) {
            const r = rispostaSotto(righe, i, chiesto, nome);
            if (r) zona.push({ z: righe[r.j], inTesta: true, risposta: { chiesto, testa: r.testa } });
          }
          for (const { z, inTesta, risposta } of zona) {
            // Il pacco detto nella frase prima («Dov'è il mio pacco? Il codice è …»), se quella non parla d'altri codici.
            const paccoPrima = f > 0 && !NOME_CODICE.test(pezzi[f - 1]) && !SEGNO_FORTE.test(pezzi[f - 1])
              && pacco(`${pezzi[f - 1]} ${frase} ${z}`);
            const nonApreQui = nonApreLa(`${frase} ${z}`) || paccoPrima;
            const trovati = [...z.matchAll(FORMA_CODICE)].map((m) => ({ m, v: m[2] || m[4] }));
            if (nome) for (const m of z.matchAll(CODICE_ALFANUMERICO)) trovati.push({ m, v: m[0], lettere: true });
            if (nome) {
              const gia = new Set(trovati.map((t) => t.m.index));
              for (const m of z.matchAll(CODICE_CON_LETTERE)) if (!gia.has(m.index)) trovati.push({ m, v: m[0], lettere: true, largo: true });
              for (const m of z.matchAll(LETTERE_ATTACCATE)) trovati.push({ m, v: m[0], lettere: true, largo: true, parole: true });
            }
            for (const { m, v, lettere, largo, parole } of trovati) {
              const prima = z.slice(Math.max(0, m.index - CODA), m.index).replace(SENZA_VIRGOLETTA, '');
              const etichetta = inTesta ? frase.slice(-CODA) : prima;
              // Il PIN di fabbrica, con la regola del guardiano: solo il numero che «predefinito» accompagna (#2776).
              const davantiAlNumero = z.slice(Math.max(0, m.index - CODA), m.index);
              const predefinito = global.SN_GUARDIANO_STATICO.pinDiFabbrica(inTesta ? `${frase.slice(-CODA)} ${davantiAlNumero}` : davantiAlNumero, '', '');
              const nonApre = predefinito || nonApreQui;
              let chiave = nome ? nomeDelCodice(etichetta) : { apre: false, solo: false };
              if (nome && !chiave.apre && !inTesta && DOPO_IL_NUMERO.test(z.slice(m.index + m[0].length, m.index + m[0].length + 160))) {
                chiave = { apre: true, solo: true };
              }
              if (lettere && !chiave.apre && (parole || PAROLA_SCELTA.test(v)) && CODICE_DI_UNA_COSA.test(etichetta.slice(-120))) {
                chiave = { apre: true, solo: true };
              }
              // Il PIN conta se è lui il nome più vicino al numero: in «Codice cliente 4829, numero segreto…» il numero è del cliente.
              const ultimo = pinNellaFrase ? [...etichetta.matchAll(NOMI_CODICE)].pop() : null;
              const pin = !!ultimo && NOME_PIN.test(ultimo[0]);
              const entra = forte || pin || chiave.apre;
              if (lettere) {
                const n = [...etichetta.matchAll(NOMI_CODICE)].pop();
                // Il nome e quello che lo segue, o la parola subito prima («unlock code»).
                const davanti = n ? /[\p{L}-]+\s*$/u.exec(etichetta.slice(0, n.index)) : null;
                const sblocca = n && DI_SBLOCCO.test(`${davanti ? davanti[0] : ''}${etichetta.slice(n.index)}`);
                if (!sblocca && (SIGLA_DI_UN_PIN.test(v) || SIGLA_DI_UN_MODELLO.test(v) || ESADECIMALE.test(v))) continue;
                const sigla = !sblocca && !pin && !forte && !(n && DICE_IL_PIN.test(n[0]));
                if (sigla && n && ETICHETTA_DI_UNA_SIGLA.test(etichetta.slice(n.index))) continue;
                if (sigla && !inTesta && !(n && UN_APPARECCHIO_COMUNE.test(etichetta.slice(n.index))) && !PAROLA_SCELTA.test(v) && perUnAcquisto(righe[i], dove, z, m)) continue;
                if (largo && !(chiave.apre || pin || sblocca
                  || (!parole && PAROLA_SCELTA.test(v) && DI_UNA_COSA.test(etichetta.slice(-120))))) continue;
              }
              if (largo && POI_UN_VALORE.test(z.slice(m.index + m[0].length, m.index + m[0].length + 60))) continue;
              if (nonApre && !(nome && entra)) continue;
              if (predefinito && chiave.pin && !forte) continue;
              if (nome ? !(alPostoDelCodice(z, m, inTesta, forte || pin, risposta, entra) || (!lettere && (m[1] || m[3] || INTRODOTTO.test(prima))))
                : !(m[1] || m[3] || INTRODOTTO.test(prima))) continue;
              // Un anno resta, tranne subito dopo il nome di quello che apre: «Il codice del cancello è 1990».
              if (!lettere && !m[2] && ANNO.test(v) && !chiave.solo) continue;
              // A coppie («48-29-13») somiglia a una data: conta solo dove la frase parla di entrare.
              if (/^\d\d-/.test(v) && !entra) continue;
              if (nome && !entra && etichettaDiUnIdentificativo(etichetta)) continue;
              // Un pezzo di un numero più lungo («+39 333 1234567», «Chiama 02 4829 1736») è un telefono, non il codice;
              // così le cifre finali di un numero coperto o annunciate come tali («al ***4567», «che termina con 4567»).
              if (/(?:\+|\d)[ .]?$/.test(prima) || FINE_DI_UN_NUMERO.test(prima)) continue;
              out.push(conCheApre({ valore: v, regola: 'codice' }, chiave.apre || pin || (!nome && perAprire)));
            }
          }
        }
      }
    }
  }
  // L'elenco sotto un titolo di codici di recupero («Recovery codes», «Codici di backup»): ogni riga con la forma di un
  // codice fino alla prima che non ce l'ha, anche dopo una o due righe di spiegazione fra il titolo e l'elenco.
  const TITOLO_RECUPERO = /\b(?:codici|codes|chiavi|keys)\b/i;
  const SENSO_RECUPERO = /\b(?:recupero|ripristino|backup|recovery|emergenza|emergency|monouso|one-?time|single-?use|2fa|two-?factor)\b/i;
  const PEZZO_RECUPERO = /^[A-Za-z0-9]{4,12}(?:-[A-Za-z0-9]{3,12}){0,3}$/;
  function rigaDiCodici(riga) {
    const pezzi = riga.trim().replace(VOCE_IN_TESTA, '').split(/\s+/);
    return pezzi.length <= 4 && pezzi.every((p) => PEZZO_RECUPERO.test(p) && /\d/.test(p)) ? pezzi : null;
  }
  function codiciDiRecupero(s, out) {
    const righe = s.split('\n');
    for (let i = 0; i < righe.length; i++) {
      if (righe[i].length > 80 || !TITOLO_RECUPERO.test(righe[i]) || !SENSO_RECUPERO.test(righe[i])) continue;
      let presi = 0;
      for (let j = i + 1, vuote = 0, prosa = 0; j < righe.length; j++) {
        if (!righe[j].trim()) { if (++vuote > 2) break; continue; }
        vuote = 0;
        const pezzi = rigaDiCodici(righe[j]);
        if (!pezzi) { if (presi || ++prosa > 2) break; continue; }
        for (const p of pezzi) out.push({ valore: p, regola: 'codice' });
        presi++;
        i = j;
      }
    }
  }
  // Un token dopo «Bearer», anche fuori dall'intestazione. Il JWT e le chiavi col loro prefisso li riconosce il guardiano.
  const BEARER = /\bBearer\s+([A-Za-z0-9._~+/-]{16,}=*)/g;
  // I parametri di un indirizzo che portano una credenziale: il nome lo dice, il valore si toglie.
  const NOME_SEGRETO = /^(?:access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|token|api[_-]?key|apikey|key|secret|client[_-]?secret|password|passwd|pwd|pass|otp|sig|signature|x-amz-signature|x-amz-credential|x-amz-security-token|session[_-]?id|sessionid|sid|auth|ticket|code)$/i;
  const NOME_CORTO = /^(?:password|passwd|pwd|pass|otp)$/i;
  const INDIRIZZO = /\b[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`)\]]+/gi;
  // Un pezzo d'indirizzo senza lo schema («?q=password%3A%20…», «www.x.it/la%20password…»); con lo schema è un INDIRIZZO.
  // Comincia solo in testa alla parola: da ogni posto di una parola lunga senza «%» rileggeva la parola fino in fondo, e
  // un testo di un milione di cifre fermava Filo per minuti (#2754).
  const CODIFICATO = /(?<![^\s<>"'`()[\]«»])[^\s<>"'`()[\]«»]*%[0-9A-Fa-f]{2}[^\s<>"'`()[\]«»]*/g;
  // Le password accanto a un'etichetta. La regola generale è il posto del valore (alPostoDelValore): dopo il separatore o
  // il verbo che chiude l'etichetta, subito dopo di lei, sulla riga sotto. Mai il resto della riga: «la password di
  // Office365», un nome utente, un indirizzo di campo o una riga di codice vicini all'etichetta non sono il valore.
  // Le parole senza la forma di una password («Password: hunter», la cella, la colonna) contano solo da sole al posto del
  // valore, con l'etichetta in testa alla riga o alla cella: «un campo password o carta: …» resta.
  // Le etichette: anche la password del wifi del router, il codice di accesso e le altre lingue, che porta urlExfil.js
  // (PRESENTA) col loro confine; quelle non latine vengono da campiSegreti.js (ETICHETTE_NON_LATINE). ETICHETTA_NUDA
  // vale anche attaccata a un prefisso («login_password»). Le stesse riconoscono i campi dei moduli (campiSegreti.js le
  // prende da ETICHETTE, #1403.19).
  if (!global.SN_URL_EXFIL && typeof require === 'function') require('./urlExfil.js');
  const ALTRE_LINGUE = global.SN_URL_EXFIL && global.SN_URL_EXFIL.PRESENTA ? `|${global.SN_URL_EXFIL.PRESENTA.altreLingue}` : '';
  const NOMI = '(?:password|passwd|passcode|passphrase|parola\\s+d[\'’]ordine|pwd|pswd?'
    + '|chiave\\s+(?:di\\s+)?(?:rete|sicurezza(?:\\s+di\\s+rete)?|wi-?fi|wpa2?|wlan)|(?:wpa[23]?(?:-psk)?|wi-?fi|wlan|network|security)\\s+key'
    + '|codice\\s+(?:di\\s+)?(?:accesso|segreto))\\b';
  // La chiave del wifi come la chiamano i router nelle altre lingue (#1403.19): «Ключ сети», «暗号化キー». Il confine
  // come in urlExfil.js: \b non vede le lettere fuori dall'ASCII.
  const FUORI = `(?![${LETTERE}])`;
  const CHIAVI_DI_RETE = `|(?<![${LETTERE}])(?:`
    + '(?:ключ(?:а|ом|у)?|klucz(?:a|em|u)?)\\s+(?:сети|безопасности(?:\\s+сети)?|шифрования|sieci(?:\\s+bezprzewodowej)?|zabezpiecze[ńn]|wi-?fi|wlan|wpa[23]?(?:-psk)?)'
    + '|сетевой\\s+ключ|(?:netwerk|beveiligings|wpa[23]?(?:-psk)?-?|wi-?fi-?|wlan-?)sleutel'
    + `)${FUORI}|密[钥鑰]|暗号化キー|セキュリティ\\s*キー|ネットワーク\\s*キー|事前共有キー|(?:네트워크\\s*)?보안\\s*키|(?:네트워크|무선|wpa[23]?(?:-psk)?|wi-?fi)\\s*키`;
  // Le parole che dopo «password» ne dicono una proprietà, non il valore: nel testo e nei nomi delle chiavi (tipoDiNome).
  const PROPRIETA_PASSWORD = global.SN_GUARDIANO_STATICO.PROPRIETA_PASSWORD;
  const NON_ETICHETTA = `(?!\\s*(?:(?:${PROPRIETA_PASSWORD})\\b|マネージャ|管理|관리))`;
  const ETICHETTA = `(?:\\b${NOMI}${ALTRE_LINGUE}${CHIAVI_DI_RETE})${NON_ETICHETTA}`;
  const ETICHETTA_NUDA = `(?:${NOMI}${ALTRE_LINGUE}${CHIAVI_DI_RETE})${NON_ETICHETTA}`;
  // Cinese, giapponese e thai non staccano le parole: dove finisce il valore e le parole che lo annunciano senza i due
  // punti le tiene campiSegreti.js.
  if (!global.SN_CAMPI_SEGRETI && typeof require === 'function') require('./campiSegreti.js');
  const NON_LATINI = global.SN_CAMPI_SEGRETI.crea({}, () => false);
  const FINE_VALORE = new RegExp(`[${NON_LATINI.FINE_VALORE}]`);
  // Dopo il verbo attaccato anche i due punti o la virgola («口令是：Mima2024!»): non sono parte del valore.
  const ANNUNCI_NON_LATINI = `(?:${NON_LATINI.ANNUNCI_ATTACCATI})[ \\t]*[:：、，,]?[ \\t]*`;
  const APRE_VALORE = new RegExp(`^[${NON_LATINI.APRE_VALORE}]+`);
  const finoAllaFrase = (v) => v.replace(APRE_VALORE, '').split(FINE_VALORE)[0];
  // Cinese, giapponese e coreano non separano le parole: lì il verbo sta attaccato al nome (ATTACCATO, #1403.6).
  // Le scritture per intervalli, senza \p: col flag u insieme a i ogni passo delle regex delle etichette costa decine di
  // volte di più, e un testo lungo che ripete «암호는» fermava il processo per secondi (#1403.6).
  const CJK = '\\u3040-\\u30FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF\\u1100-\\u11FF\\u3130-\\u318F\\uAC00-\\uD7AF';
  // I nomi sono le etichette non latine di campiSegreti.js che cominciano con una lettera di queste scritture.
  const NOMI_CJK = `(?=[${CJK}])(?:${NON_LATINI.ETICHETTE_NON_LATINE})`;
  // Il polacco «to» solo dopo «hasło»: in inglese «password to …» è una destinazione. Il controllo all'indietro parte
  // solo dopo «to», altrimenti si rifà a ogni passo fra etichetta e valore.
  const VERBO_PASSWORD = `(?:${global.SN_GUARDIANO_STATICO.ANNUNCIO_LARGO}|to(?<=has[łl][a-ząęó]{0,3}[^\\n]{0,40}to))`;
  // La virgola prima del verbo solo per il «c'est» francese: «le mot de passe du wifi, c'est …».
  const VIRGOLA_CEST = ',[ \\t]*(?=c[\'’]est)';
  // «Pass:», «pw:» sono anche altro («Green pass: valido»): contano solo davanti a un valore con la forma di una password.
  const ETICHETTA_CORTA = '\\b(?:pass|pw)\\b';
  // Fra etichetta e valore anche una parentesi («Password del router (admin): x») e un trattino o una freccia
  // circondati da spazi; il valore sotto l'etichetta anche dopo righe vuote (VUOTE_SOTTO), ma da solo sulla riga,
  // coi due punti o senza: «Wi-Fi password:» a capo vale quanto «Password:» a capo (#2673.3).
  // «Per cambiare la password:», «How to reset your password:» sono il titolo dei passi che seguono, non un'etichetta (#2673.31).
  // «messo» è il verbo di cambio come lo riscrive la lettura dei cambi («to change» diventa «to messo»).
  // Anche con parole davanti («Ecco come cambiare», «Passi per cambiare»), col solo verbo di cambio in testa («Cambiare la
  // password:») e per chi l'ha dimenticata («Se hai dimenticato la password:»).
  const VERBO_DEI_PASSI = '(?:[a-zà-ÿ]+(?:are|ere|ire|arla|erla|irla)|change|reset|recover|update|create|choose|find|mess[oa]|cambiar|restablecer|recuperar|changer|modifier|r[ée]initialiser|[äa]ndern|zur[üu]cksetzen)';
  const CAMBIO_IN_TESTA = `(?:${global.SN_GUARDIANO_STATICO.CAMBI_INFINITI})`;
  const DIMENTICATA_IN_TESTA = `(?:se[ \\t]+)?(?:hai|avete|if[ \\t]+you|you)[ \\t]+(?:${global.SN_GUARDIANO_STATICO.DIMENTICATA})`;
  const TITOLO_DI_PASSI = `[ \\t]*(?:(?:[^\\n|\\t:：]{0,25}?[ \\t])?(?:per|come|to|how[ \\t]+to|para|pour|um)[ \\t]+${VERBO_DEI_PASSI}|${CAMBIO_IN_TESTA}|${DIMENTICATA_IN_TESTA})`
    + `(?:[ \\t]+(?:la|il|lo|le|the|your|a|an|una|un|tua|mia|sua|vostra|nuova|new|votre|ta|ton|tu|su|deine?|ihre?|das))*[ \\t]+${ETICHETTA}[^\\n:：]{0,40}?[:：]`;
  const PRIMA = `(?:^|[\\n|\\t])[^\\n|\\t:：=.!?;,]{0,30}?`;
  const TITOLO_IN_TESTA = new RegExp(`^${TITOLO_DI_PASSI}`, 'i');
  // Il titolo dei passi anche all'imperativo e per chi l'ha dimenticata («Cambia la password:», «Forgot your password:»):
  // sotto, una riga di più parole è un passo, non la password. Una regola sola per il pavimento e il correttore (#2776).
  // «messo» in testa è «Change» come lo riscrive la lettura dei cambi.
  // I nomi nel titolo sono quelli delle etichette (NOMI e le altre lingue: «passcode», «Passwort»), più i corti.
  const NOME_DEL_TITOLO = `(?<![\\p{L}])(?:${NOMI}${ALTRE_LINGUE}|pass|pw)(?![\\p{L}])`;
  const VERBO_DEL_TITOLO = new RegExp(`(?<![\\p{L}])(?:${global.SN_GUARDIANO_STATICO.CAMBI_INFINITI}|cambia|modifica|reimposta|resetta`
    + `|recupera|aggiorna|ripristina|rinnova|cambio|recupero|^[ \\t]*mess[oa])(?![\\p{L}])[^\\n:：?]{0,30}?${NOME_DEL_TITOLO}`
    + `|(?<![\\p{L}])(?:${global.SN_GUARDIANO_STATICO.DIMENTICATA})(?![\\p{L}])`, 'iu');
  const NOME_NEL_TITOLO = new RegExp(NOME_DEL_TITOLO, 'iu');
  const PRESENTA_IL_TITOLO = /^\s*(?:ecco|here|this|questa|questo|è|e'|sono)(?![\p{L}])/iu;
  // Un titolo solo per le due strette: la riga che comincia come TITOLO_IN_TESTA non ha etichetta, sotto un titolo
  // qualunque (titoloDeiPassi, anche del correttore) una riga di più parole è un passo; una parola sola resta il valore.
  const titoloDeiPassi = (riga) => {
    const r = String(riga || '').replace(/[*_#>]+/g, ' ').trim();
    return r.length <= 80 && /[:：?]$/.test(r) && NOME_NEL_TITOLO.test(r)
      && (TITOLO_IN_TESTA.test(r) || (!PRESENTA_IL_TITOLO.test(r) && VERBO_DEL_TITOLO.test(r)));
  };
  const rigaDi = (s, i) => {
    const da = /[\n|\t]/.test(s[i] || '') ? i + 1 : i;
    return s.slice(s.lastIndexOf('\n', da - 1) + 1).split('\n')[0];
  };
  const inTestaAlTitolo = (s, i) => TITOLO_IN_TESTA.test(rigaDi(s, i));
  // Le righe vuote che il valore sotto l'etichetta sola può avere sopra, un conto solo per la parola, la frase e la
  // riga sotto (rigaSotto): fra due paragrafi del Markdown se ne trovano anche tre (#2673.10).
  const VUOTE_SOTTO = 3;
  const A_CAPO_SOTTO = `\\n(?:[ \\t]*\\n){0,${VUOTE_SOTTO}}`;
  // Fra etichetta e separatore niente virgolette, uguali o parentesi di codice: in `"Password" :: #c` o in
  // `password" id="pwd1"` quello che segue è di un altro campo.
  const ACCANTO = '(?:(?!\\s(?:o|e|né|ne|or|and|nor|ma|but)\\s)[^\\n:：|=\\t?!.,;\\[\\]«»"<>{}$]){0,40}?';
  const ACCANTO_LUNGO = '(?:(?!\\s(?:o|e|né|ne|or|and|nor|ma|but)\\s)[^\\n:：|=\\t?!.,;\\[\\]«»"<>{}$]){0,90}?';
  // La freccia scritta a mano («password -> x», «=>») vale il trattino: anche lei dice il valore solo con la sua forma,
  // perché «Account -> Password -> Cambia» è un percorso di menu (#2678.7).
  const FRECCIA = '(?:-{1,2}>|=>|[⇒➔➜])';
  const UNA_FRECCIA = new RegExp(`^(?:${FRECCIA}|[-–—→])$`);
  // Nella cella coi due punti il valore sta nella cella dopo («| Password: | x |»), e vale tutta come dopo la sola barra;
  // le celle vuote in mezzo si saltano, e una barra protetta («\|») è della password (#2673.10).
  const ACCANTO_FORTE = new RegExp(`${PRIMA}${ETICHETTA}${ACCANTO}[ ]*(${FRECCIA}|[:：=][ \\t]*\\|(?:[ \\t]*\\|)*|[:：=|\\t]|[-–—→](?=[ \\t]))[ \\t]*((?:\\\\\\||[^\\n|\\t])*)`, 'gid');
  // Il verbo di cambio vale quanto «è» («la password diventa …», «ho cambiato la password in …», #2714).
  const ACCANTO_DEBOLE = new RegExp(`${PRIMA}${ETICHETTA}${ACCANTO}(?:(?:[ \\t]+|${VIRGOLA_CEST})${VERBO_PASSWORD}[ \\t]+|${ANNUNCI_NON_LATINI}[ \\t]*|${CAMBIO}[ \\t]*)([^\\s|\\[]{4,64})`, 'gi');
  const SOTTO = new RegExp(`${PRIMA}${ETICHETTA}${ACCANTO}[ \\t]*[:：=]?[ \\t]*${A_CAPO_SOTTO}[ \\t]*([^\\s|\\[]{4,64})[ \\t]*(?=\\n|$)`, 'gi');
  // Dentro una frase, senza i due punti («utente mario, password Mela!Verde77»): solo un valore che non può essere una
  // parola, con lettere e cifre o un simbolo da password.
  const QUALIFICA = '(?:[ \\t]+(?:provvisori[ao]|temporane[ao]|iniziale|nuova|attuale|new|temporary|initial|current))?';
  // Anche dopo di cosa è («la password del wifi Mela!Verde77», #2678.7): il complemento non è il valore, quello dopo sì.
  const COMPLEMENTO = `(?:[ \\t]+${global.SN_GUARDIANO_STATICO.COMPLEMENTO})?`;
  const IN_FRASE = new RegExp(`${ETICHETTA}${QUALIFICA}${COMPLEMENTO}[ \\t]+${VIRGOLETTA}([^\\s|\\[${VIRGOLETTE}(),;]{6,64})`, 'gi');
  // Senza spazi il verbo o la particella stanno attaccati al nome («WiFi口令是12345678», «暗証番号はPass2024!です»,
  // «암호는 Pass2024!»), e il valore finisce dove ricomincia la scrittura della frase.
  const ATTACCATO = new RegExp(`(?:${NOMI_CJK})(?:(?:(?:就|也|还|還|都|一直)?(?:是|为|為)|は|が|も|는|은|이|가)[:：、，,]?|[:：=])[ \\t]*[「『“"']?([^\\s${CJK}「」『』“”"'。、，：；！？（）]{4,64})`, 'gu');
  const SEGNO_DI_FRASE = global.SN_GUARDIANO_STATICO.senzaSegnoDiFrase;
  const FORMA_FORTE = (grezzo) => { const v = SEGNO_DI_FRASE(grezzo, { forma: true }); return /\p{L}/u.test(v) && (/[0-9]/.test(v) || /[!@#$%^&*+=?~_]/.test(v)); };
  const INTESTAZIONE = new RegExp(`^${ETICHETTA}[^|\\t]{0,30}$`, 'i');
  // In un CSV l'intestazione è un nome di campo, anche col prefisso delle esportazioni («login_password»): al più una
  // parola in più, perché una frase con le virgole («utente, password e premi invio») non apra una colonna.
  const INTESTAZIONE_CSV = new RegExp(`^(?:[A-Za-z0-9]{1,20}[_.\\s-])?${ETICHETTA_NUDA}(?:[_.\\s-]?[A-Za-z0-9()]{1,20})?$`, 'i');
  const NOMINA_ETICHETTA = new RegExp(ETICHETTA_NUDA, 'i');
  // La colonna del CVV («CVV», «card_cvv», «Codice di sicurezza»), coi separatori dei nomi di campo letti come spazi.
  // «CID» in testa a una colonna è quasi sempre il numero di un cliente.
  const INTESTAZIONE_CVV = new RegExp(`^(?:[A-Za-z]{1,20}\\s+)?(?!cid\\b)${NOME_CVV}(?:\\s+(?:code|codice|number|numero|no|nr))?$`, 'i');
  const NOMINA_CVV = new RegExp(NOME_CVV, 'i');
  // La colonna del PIN o del codice usa e getta («PIN», «Codice OTP», «PIN code», «Geheimzahl»), come in riga.
  const COLONNA_CODICE = `(?:pin|pins|otp|totp|pincode|${NOMI_DEL_PIN})`;
  const INTESTAZIONE_CODICE = new RegExp(`^(?:[\\p{L}]{1,20}\\s+)?${COLONNA_CODICE}(?:\\s+(?:code|codes|codice|number|numero|no|nr|card|carta|sim|bancomat))?$`, 'iu');
  const NOMINA_CODICE = new RegExp(`(?<![\\p{L}\\d])${COLONNA_CODICE}(?![\\p{L}\\d])`, 'iu');
  const NOMI_DI_CAMPO = /pass|pwd|pswd/i;
  const SEPARATORI_DI_NOME = /[_.-]+/g;
  // I nomi di campo si leggono a parole: separatori e maiuscole in mezzo («card_cvv», «cardCvv») valgono uno spazio.
  const aParole = (c) => c.replace(SEPARATORI_DI_NOME, ' ').replace(/(?<=[a-z0-9])(?=[A-Z])/g, ' ');
  // Una riga che non nomina niente di segreto non si legge cella per cella: le tabelle lunghe costano una prova a riga.
  const nominaColonna = (riga) => NOMINA_ETICHETTA.test(riga) || NOMI_DI_CAMPO.test(riga) || NOMINA_CVV.test(aParole(riga)) || NOMINA_CODICE.test(aParole(riga));
  // Il cambio della password detto da un participio («Password cambiata il», «| Password scaduta: | sì |»): la colonna
  // o la cella dicono quando, non qual è.
  const PAROLA_DI_CAMBIO = /^(?:(?:cambiat|modificat|aggiornat|scadut|reimpostat|resettat)[aoie]|scad(?:e|ono)|clicca|premi|click)$/i;
  // Quale valore porta la colonna sotto questa intestazione: un posto solo per le tabelle e i CSV, perché le colonne CVV o
  // «password_login» non passino da una porta e si tolgano dall'altra (#2695.11, #2695.15). Il nome di un campo vale
  // come nelle chiavi di configurazione (nomiDiChiave.js); `csv`: lì una frase con le virgole non apre una colonna.
  function colonnaSegreta(cella, { csv = false } = {}) {
    const c = testo(cella).trim();
    if (!c) return '';
    const parole = aParole(c);
    if (INTESTAZIONE_CVV.test(parole)) return 'cvv';
    if (INTESTAZIONE_CODICE.test(parole)) return 'codice';
    if (PROPRIETA.test(c) || nomeCheDescrive(c) || parole.split(/\s+/).some((w) => PAROLA_DI_CAMBIO.test(w))) return '';
    if (INTESTAZIONE_CSV.test(c) || (!csv && INTESTAZIONE.test(c))) return 'password';
    const tipo = nomeComposto(c) ? tipoDiNome(c) : '';
    return tipo === 'password' || tipo === 'cvv' || tipo === 'codice' ? tipo : '';
  }
  const VALORE_CVV = new RegExp(`^${CIFRE_DEL_CVV}$`);
  const VALORE_CODICE = new RegExp(`^${CIFRE_PIN}$`);
  // Il CVV e il PIN sono solo cifre, nella misura del guardiano: sotto il loro nome una parola resta.
  function cifreDelCodice(tipo, grezzo) {
    const v = testo(grezzo).trim();
    return (tipo === 'cvv' ? VALORE_CVV : VALORE_CODICE).test(v) ? v : '';
  }
  // Il valore di una cella sotto una colonna segreta, col suo posto nel testo; `forma`: solo con la forma di una password.
  function valoreDiColonna(tipo, grezzo, inizio, forma) {
    if (tipo === 'cvv' || tipo === 'codice') {
      const v = cifreDelCodice(tipo, grezzo);
      return v ? { valore: v, regola: tipo, inizio: inizio + testo(grezzo).indexOf(v) } : null;
    }
    // Solo la nota fra parentesi: senza, «Da Vinci 1452» comincia come una spiegazione ed è una password.
    if (/^\s*\([^()]*\)\s*$/.test(testo(grezzo)) && cellaCheSpiega('', grezzo)) return null;
    const v = valorePassword(grezzo, { forma });
    return v ? alPosto(v, inizio, grezzo) : null;
  }
  // Com'è la password, non qual è («scaduta», «temporanea», «va cambiata», «N/A»): un elenco solo per la riga, la cella,
  // la colonna e le frasi del correttore (#2695.6), che la stessa parola non arrivi intera in un posto e tolta nell'altro.
  const STATO = /^(?:scad(?:e|ono|rà|ut[aoie])|sbagliat[aoie]|errat[aoie]|corrett[aoie]|debol[ei]|fort[ei]|sicur[aoie]|valid[aoie]|bloccat[aoie]|dimenticat[aoie]|smarrit[aoie]|pers[aoie]|rinnovat[aoie]|resettat[aoie]|reimpostat[aoie]|modificat[aoie]|impostat[aoie]|predefinit[aoie]|generat[aoie]|automatic\p{L}*|(?:dis)?attiv(?:[aoie]|at[aoie])|(?:dis)?abilitat[aoie]|sospes[aoie]|revocat[aoie]|cifrat[aoie]|criptat[aoie]|crittografat[aoie]|condivis[aoie]|memorizzat[aoie]|(?:in)?active|enabled|disabled|suspended|revoked|encrypted|hashed|locked|shared|saved|stored|pending|unset|cambi(?:a|ano|erà|are|at[aoie])|stat[aoie]|funzion(?:a|ano|erà)|dett[aoie]|lung(?:a|o|he|hi)|cort[aoie]|troppo|spesso|essere|ricord(?:o|a|i|iamo|are)|trov(?:i|a|ate|ano)|recuper(?:a|ano|i)|prima|dopo|precedente|non|mai|va|vanno|obbligatori[aoe]?|necessari[aoe]?|richiest[aoie]|facoltativ[aoie]|temporane[aoie]|provvisori[aoe]?|segret[aoie]|divers[aoie]|salvat[aoie]|inserit[aoie]|scritt[aoie]|personal[ei]|unic[aoie]|privat[aoie]|nascost[aoie]|nessun[aoe]?|blocc(?:a|ano)|serv(?:e|ono|irà)|contien[ei]|conten(?:ere|gono)|avere|hanno|devono|possono|viene|vengono|rest(?:a|ano)|riman(?:e|gono)|divent(?:a|ano|erà)|entrare|accedere|inserir(?:e|la)|scriver(?:e|la)|usar(?:e|la)|sceglier(?:e|la)|digitar(?:e|la)|cambiarla|dirl[ao]|convien[ei]|tentativ[oi]|clicca|premi|tocca|click|tutto|tuttora|case|sensitive|expire[sd]?|wrong|incorrect|invalid|weak|strong|changed|forgotten|lost|works?|too|short|long|often|not|never|before|previous|required|must|contain|temporary|default|none|null|n\/a|n\.a\.?)$/iu;
  // Nelle frasi anche queste («è facile», «ist abgelaufen», #2695.23): in una cella o dopo i due punti possono essere la
  // password («Password: easy»), e lì restano fuori. Per il correttore e per la risposta (riservatiNelTesto.js).
  const SOLO_NEL_DISCORSO = /^(?:giust[aoie]|sembr(?:a|ano)|pare|seems?|looks?|facil[ei]|difficil[ei]|semplic[ei]|complicat[aoie]|compless[aoie]|banal[ei]|impossibil[ei]|stran[aoie]|assurd[aoie]|ovvi[aoie]|ugual[ei]|identic[aoie]|simil[ei]|robust[aoie]|brev[ei]|elaborat[aoie]|compromess[aoie]|rubat[aoie]|violat[aoie]|hackerat[aoie]|scopert[aoie]|sospett[aoie]|vulnerabil[ei]|inutil[ei]|orribil[ei]|terribil[ei]|\p{L}{3,}issim[aoie]|massim[aoei]|minim[aoei]|funzionat[oa]|leaked|stolen|compromised|breached|hacked|exposed|pubblic(?:a|o|he)|not[aoe]|ridicol[aoei]|expiring|outdated|weaker|stronger|blocked|working|doesn['’]?t|isn['’]?t|anymore|easy|hard|difficult|simple|complicated|complex|obvious|weird|strange|same|similar|longer|shorter|harder|simpler|safer|better|easier|caduc(?:a|ó|ad[ao])|venci(?:ó|d[ao])|expir(?:ó|ad[ao])|olvidad[ao]|bloquead[ao]|incorrect[ao]|equivocad[ao]|d[ée]bil|fuerte|segur[ao]|abgelaufen|falsch|ung[üu]ltig|ge[äa]e?ndert|gesperrt|vergessen|richtig|korrekt|schwach|stark|expir[ée]e?|oubli[ée]e?|incorrecte|fausse|faux|bloqu[ée]e?|trop|courte?|longue|faible)$/iu;
  // I verbi come «dovrebbe» e «could» sono quelli del guardiano, un elenco solo.
  const MODALE = new RegExp(`^(?:${global.SN_GUARDIANO_STATICO.MODALI})$`, 'iu');
  const STATO_NEL_DISCORSO = { test: (w) => STATO.test(w) || SOLO_NEL_DISCORSO.test(w) || MODALE.test(w) };

  function testo(v) {
    return String(v == null ? '' : v);
  }

  // Il valore di un parametro conta se è abbastanza lungo da essere una credenziale: «?code=it» è una lingua.
  function valoreSegreto(nome, valore) {
    const v = testo(valore);
    if (!v || v === SEGNAPOSTO || encodeURIComponent(SEGNAPOSTO) === v) return false;
    if (NOME_CORTO.test(nome)) return v.length >= 4;
    return v.length >= 12 && /[0-9]/.test(v) && /[A-Za-z]/.test(v);
  }

  // Dentro un indirizzo: la password dopo «utente:» e i parametri col nome di una credenziale, in query e frammento.
  function segretiNellIndirizzo(url, out) {
    const auth = url.match(/^[a-z][a-z0-9+.-]*:\/\/[^/?#@\s:]*:([^/?#@\s]+)@/i);
    if (auth) out.push({ valore: auth[1], regola: 'password' });
    for (const m of url.matchAll(/[?#&;]([^=&#;?\s]{1,40})=([^&#;\s]*)/g)) {
      let nome = m[1];
      try { nome = decodeURIComponent(nome); } catch (_) {}
      // Un nome composto di password («?login_password=», «?password_login=») vale come nelle chiavi di configurazione.
      const composto = !NOME_SEGRETO.test(nome) && tipoDiNome(nome) === 'password' && valoreDiChiave(m[2]);
      if ((NOME_SEGRETO.test(nome) || composto) && valoreSegreto(composto ? 'password' : nome, m[2])) out.push({ valore: m[2], regola: 'token' });
    }
    // Un webhook porta il segreto nel percorso, e l'indirizzo dice che è un webhook (hooks.slack.com, /api/webhooks/):
    // dopo quel nome si toglie ogni pezzo lungo che non è un nome fatto di parole minuscole. Il segreto di Slack può
    // non avere cifre (l'esempio della sua documentazione è tutto «X»).
    const w = url.match(/^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#\s]*\bhooks?\b[^/?#\s]*|[^/?#\s]+(?:\/[^/?#\s]+)*?\/(?:web)?hooks?)(\/[^?#\s]*)/i);
    if (w) {
      for (const pezzo of w[1].split('/')) {
        if (pezzo.length >= 20 && /^[A-Za-z0-9_-]+$/.test(pezzo) && /[A-Za-z]/.test(pezzo) && !/^[a-z]+(?:[-_][a-z]+)*$/.test(pezzo)) out.push({ valore: pezzo, regola: 'token' });
      }
    }
  }

  // Un indirizzo con la codifica percentuale («?q=la%20password%20%C3%A8%20Mela!Verde77») dice al modello quello che dice
  // decodificato, con le regole del controllo in uscita (urlExfil.js: giri e «+»): ogni pezzo fra «/ ? # & ; =» si legge
  // anche decodificato, ognuno per conto suo, e dal testo si toglie la sua forma codificata (#1403.74).
  // Un pezzo alla volta: messi in fila, «q» e «password» di «?q=…&oq=password» farebbero un'etichetta col suo valore.
  function codificatiNellIndirizzo(url, inizioUrl, out, giro) {
    if (!global.SN_URL_EXFIL && typeof require === 'function') require('./urlExfil.js');
    const U = global.SN_URL_EXFIL;
    if (!U || !U.giroDiDecodifica || giro >= U.GIRI_DI_DECODIFICA || !/%[0-9A-Fa-f]{2}|\+/.test(url)) return;
    const host = (url.match(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i) || [''])[0].length;
    for (const m of url.slice(host).matchAll(/[^/?#&;=]+/g)) {
      const pezzo = host + m.index;
      let t = m[0];
      let inizi = Array.from({ length: t.length }, (_, i) => i);
      let fini = inizi.map((i) => i + 1);
      for (let livello = 0; livello < U.GIRI_DI_DECODIFICA; livello++) {
        const d = U.giroDiDecodifica(t);
        if (d.testo === t) break;
        inizi = d.da.map((i) => inizi[i]);
        fini = d.a.map((j) => fini[j - 1]);
        t = d.testo;
        if (!puoDireUnRiservato(t)) continue;
        for (const x of trova(t, { giro: giro + 1 })) {
          const v = String(x.valore);
          const posti = Number.isInteger(x.inizio) && t.startsWith(v, x.inizio) ? [{ k: x.inizio, n: v.length }] : [];
          if (!posti.length) for (let k = t.indexOf(v); k >= 0; k = t.indexOf(v, k + 1)) posti.push({ k, n: v.length });
          // Una carta trovata torna senza spazi né trattini: si cerca com'è scritta (formaDelValore).
          if (!posti.length) for (const f of t.matchAll(new RegExp(formaDelValore(v), 'gu'))) posti.push({ k: f.index, n: f[0].length });
          if (!posti.length) out.push({ valore: v, regola: x.regola });
          for (const { k, n } of posti) {
            const da = pezzo + inizi[k];
            const a = pezzo + fini[k + n - 1];
            out.push({ valore: url.slice(da, a), regola: x.regola, ...(Number.isInteger(x.inizio) ? { inizio: inizioUrl + da } : {}) });
          }
        }
      }
    }
  }

  // Un pezzo decodificato si rilegge solo se può portare un dato riservato: un nome che le regole conoscono (password,
  // codice, CVV, sblocco, accesso, rete, chiave, token), anche scritto con un refuso, o una fila che da sola lo è (una
  // carta, una chiave lunga, l'opzione di un comando). Il resto («autunno 2026», «Relazione finale.pdf», «Città»)
  // rileggerlo costava a una pagina piena di collegamenti dieci volte il filtro (#1403.114). Prova:
  // tests/unit/pavimentoIndirizzoCodificato.test.mjs, che lo misura su ogni frase delle prove in cui il pavimento trova qualcosa.
  const NOMI_DI_UN_RISERVATO = [
    new RegExp([ETICHETTA_NUDA, NOMI_DEL_CODICE, NOME_CVV, CVV_ALTRE_LINGUE, SEGNO_FORTE.source, PER_APRIRE.source,
      'pass|pw|psw|mdp|cvv|cvc|csc|token|key|secret|segret|bearer|basic|auth|sig|ticket|sid|session|hook|credenzial|credential'
        + '|login|accedi|entra|utente|user|account|wi-?fi|wlan|rete|network|ssid|router|digit|tipp|inserisci|enter|type'].join('|'), 'i'),
    new RegExp([NOME_SBLOCCO, SBLOCCA, COSE_CHE_SI_APRONO, APPARECCHIO].join('|'), 'iu'),
  ];
  const FILA_RISERVATA = /\d(?:[ .\/+-]?\d){11}|[A-Za-z0-9_-]{16}|%[0-9A-Fa-f]{2}|@|(?:^|\s)-{1,2}[A-Za-z]/;
  function puoDireUnRiservato(t) {
    if (FILA_RISERVATA.test(t)) return true;
    const R = riservati();
    const letture = [t, R ? R.refusiComeNome(t) : t, nomiCvvCorretti(t)];
    return NOMI_DI_UN_RISERVATO.some((re) => letture.some((l) => re.test(l)));
  }

  // Come si cerca un valore trovato: una carta, che torna di sole cifre, anche spezzata da spazi o trattini.
  function formaDelValore(v) {
    return /^\d{12,19}$/.test(v) ? v.split('').map(escRe).join('[ -]?') : escRe(v);
  }

  const TESTA_VALORE = new RegExp(`^[${APERTE}(]+`);
  const CODA_VALORE = new RegExp(`[.,;:)${CHIUSE}]+$`);
  function valorePassword(grezzo, { forma = false } = {}) {
    const v = finoAllaFrase(testo(grezzo).trim().replace(TESTA_VALORE, '')).replace(CODA_VALORE, '');
    const prima = SEGNO_DI_FRASE(v.split(/\s/)[0]);
    if (v.length < 3 || v.startsWith('[') || NON_VALORE.test(prima) || STATO.test(prima) || DESCRIVE.test(prima) || CODICE_SORGENTE.test(v) || NOME_DI_TIPO.test(v) || INTERRUTTORE.test(v)) return '';
    // Una proprietà da sola al posto del valore è la colonna di una tabella di requisiti («Password: lunghezza | 12»).
    if (/^\p{L}+$/u.test(v) && PROPRIETA.test(v)) return '';
    if (forma && SENZA_FORMA(v)) return '';
    return v;
  }

  // Una parola senza cifre, simboli né maiuscole in mezzo («Telefono», «Leggi») può essere la password solo dove sta:
  // altrove nella pagina è una parola, e il segnaposto si mette solo lì (vedi oscura). `inizio`: dove sta nel testo.
  const SENZA_FORMA = (grezzo) => { const v = SEGNO_DI_FRASE(grezzo, { forma: true }); return !(/[0-9]/.test(v) || /[^\p{L}]/u.test(v) || /\p{Ll}\p{Lu}/u.test(v)); };
  function alPosto(v, inizioGrezzo, grezzo) {
    const k = testo(grezzo).indexOf(v);
    return k >= 0 ? { valore: v, regola: 'password', inizio: inizioGrezzo + k } : { valore: v, regola: 'password' };
  }

  // Un'espressione di codice («form.password.value», «process.env.DB_PASSWORD», «input(», «getpass.getpass()») sta al
  // posto di un valore ma non lo è; così il nome di un tipo («password: str», «password: string»).
  const CODICE_SORGENTE = /^(?:[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+(?:\(\))?|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\(.*)$/;
  const NOME_DI_TIPO = /^(?:str|string|int|integer|bool|boolean|number|bytes|any|object|char|varchar|text|unknown|void)(?:\[\])?$/i;
  const INTERRUTTORI = global.SN_SPIEGA_PASSWORD.INTERRUTTORI;
  const INTERRUTTORE = new RegExp(`^(?:${INTERRUTTORI})$`, 'i');
  // Un indirizzo o un'email sotto «Reset your password:» ha la forma di una password ma è il link per cambiarla.
  const INDIRIZZO_O_EMAIL = global.SN_GUARDIANO_STATICO.indirizzoOEmail;
  function formaVicina(pezzo) {
    const v = finoAllaFrase(pezzo.replace(/^[:=\-–—→«"'“‘(\[]+/, '')).replace(/[.,;:!?)»"'”’\]]+$/, '');
    if (v.length < 6 || v.length > 64 || v.includes(SEGNAPOSTO) || INDIRIZZO_O_EMAIL(v) || CODICE_SORGENTE.test(v)) return '';
    return FORMA_FORTE(v) ? v : '';
  }
  // La prima riga piena sotto un'etichetta, saltando le righe vuote e quelle dei soli bottoni o puntini («Mostra»,
  // «Copia», «••••»), che le pagine mettono fra l'etichetta e la password. `saltate`: quante righe piene ha scavalcato.
  const SOLO_BOTTONI = /^(?:[\s•*·●]|mostra|nascondi|copia|copy|show|hide|reveal|rivela|visualizza|view|modifica|edit|cambia|change|accedi|entra|login|log\s+in|sign\s+in|invia|continua|avanti|next|ok|annulla|cancel|registrati|sign\s+up|register)*$/i;
  function rigaSotto(righe, i) {
    for (let j = i + 1, vuote = 0, bottoni = 0; j < righe.length && vuote <= VUOTE_SOTTO && bottoni <= 2; j++) {
      if (!righe[j].trim()) { vuote++; continue; }
      if (SOLO_BOTTONI.test(righe[j])) { bottoni++; continue; }
      return { riga: righe[j], j, saltate: bottoni };
    }
    return { riga: '', j: -1, saltate: 0 };
  }

  // Il posto del valore di un'etichetta: dopo il separatore o il verbo che la chiude, anche in mezzo alla riga («Utente:
  // mario Password: tramonto») o lontano («La password per entrare nel portale di Mario è …»), e sulla prima riga piena
  // sotto un'etichetta sola, dopo i bottoni. Lì un pezzo con la forma di una password si toglie sempre; una parola
  // qualunque solo da sola: dopo di lei la riga finisce o comincia un altro campo o una parentesi. Seguita da altre
  // parole è una frase («Password: deve avere almeno otto caratteri») e resta.
  const AL_POSTO = new RegExp(`${ETICHETTA}${ACCANTO}[ \\t]*[:：=][ \\t]*([^\\s|\\t\\[(]{3,64})([^\\n|\\t]*)`, 'gid');
  const DOPO = `(?:${CAMBIO}|[ \\t]*(?:${FRECCIA}|[:：=|\\t]|[-–—→](?=[ \\t])|(?:[ \\t]|${VIRGOLA_CEST})${VERBO_PASSWORD}(?=[ \\t])|${ANNUNCI_NON_LATINI}))[ \\t]*([^\\s|\\t]{6,70})`;
  const DOPO_LUNGO = new RegExp(`${ETICHETTA}${ACCANTO_LUNGO}${DOPO}`, 'gi');
  const DOPO_CORTA = new RegExp(`${ETICHETTA_CORTA}${ACCANTO}[ \\t]*[:=][ \\t]*([^\\s|\\t]{6,70})`, 'gi');
  const DA_SOLA = new RegExp(`^[.,;!]?[ \\t]*(?:$|\\(|[^\\s:]{1,30}:(?:\\s|$)|[${PALLINI}–—-]\\s)`);
  // Una nota fra parentesi o quadre o un'emoji (anche una faccina scritta) dopo il valore non è del valore: «Password: casa
  // mia al mare (tutto minuscolo).», «Password: tramonto 😊 grazie» (#2678.13). Una sola regola per la parola e per la
  // frase. Dopo la nota la riga può continuare solo dopo un segno o dopo un'emoji: in «casa (mia) al mare» è la password.
  const EMOJI = '(?:[\\p{Extended_Pictographic}\\p{Regional_Indicator}][\\p{Emoji_Modifier}\\u{FE0F}\\u{20E3}]*(?:\\u{200D}\\p{Extended_Pictographic}[\\p{Emoji_Modifier}\\u{FE0F}]*)*|[0-9#*]\\u{FE0F}?\\u{20E3}|[:;=]-?[)(DPp]|<3)';
  const NOTA = `(?:[ \\t]*(?:\\([^()\\n]{0,80}\\)|\\[[^\\[\\]\\n]{0,80}\\])|[ \\t]+${EMOJI}+)`;
  const NOTA_IN_FONDO = new RegExp(`(?<![ \\t])(?:${NOTA}*[ \\t]+${EMOJI}+(?:[ \\t][^\\n]*)?|${NOTA}+)(?:[ \\t]*[.!?;,…–—-]+(?:[ \\t][^\\n]*)?)?[ \\t]*$`, 'u');
  // Solo la coda: su una riga lunga piena di emoji o parentesi la ricerca da ogni punto diventerebbe quadratica.
  const senzaNota = (resto) => {
    const k = Math.max(0, resto.length - 200);
    return resto.slice(0, k) + resto.slice(k).replace(NOTA_IN_FONDO, '');
  };
  const SOLO_ETICHETTA = new RegExp(`^[ \\t]*${ETICHETTA}${ACCANTO}[ \\t]*[:：=]?[ \\t]*$`, 'i');
  const TESTA_ETICHETTA = new RegExp(`^[ \\t]*${ETICHETTA}`, 'i');
  // Con parole davanti e i due punti («Wi-Fi password:», «La password del wifi è:») sotto contano la frase e la forma di
  // una password, non una parola qualunque: sotto «Reset your password:» viene un link (#3344).
  const ETICHETTA_CHIUSA = new RegExp(`^${PRIMA}${ETICHETTA}${ACCANTO}[ \\t]*[:：=][ \\t]*$`, 'i');
  function alPostoDelValore(s, out) {
    const righe = s.split('\n');
    const forma = (pezzo) => { const v = formaVicina(pezzo); if (v) out.push({ valore: v, regola: 'password' }); };
    const inizi = [];
    for (let i = 0, o = 0; i < righe.length; o += righe[i].length + 1, i++) inizi.push(o);
    for (let i = 0; i < righe.length; i++) {
      // Una riga vuota non ha etichette: le migliaia di righe vuote di una pagina costavano un decimo di secondo.
      if (!/\S/.test(righe[i])) continue;
      for (const m of righe[i].matchAll(AL_POSTO)) {
        // Una parentesi attaccata («password = input(…)») è una chiamata nel codice, non una nota dopo il valore.
        if (!DA_SOLA.test(senzaNota(m[2])) || m[2].startsWith('(')) continue;
        const v = valorePassword(m[1]);
        if (v) out.push(alPosto(v, inizi[i] + m.indices[1][0], m[1]));
      }
      for (const re of [DOPO_LUNGO, DOPO_CORTA]) for (const m of righe[i].matchAll(re)) forma(m[1]);
      const sola = SOLO_ETICHETTA.test(righe[i]);
      if (!sola && !ETICHETTA_CHIUSA.test(righe[i])) continue;
      const { riga, j, saltate } = rigaSotto(righe, i);
      const sotto = riga.trim().split(/\s+/);
      // Oltre i bottoni o i puntini (la password mostrata coperta) la riga dopo è spesso un altro campo («Telefono»):
      // lì conta solo la forma di una password, anche coi puntini o il bottone sulla riga dell'etichetta.
      const accanto = righe[i].replace(TESTA_ETICHETTA, '').replace(/[:：]/g, '');
      if (sola && sotto.length === 1 && !saltate && !(accanto.trim() && SOLO_BOTTONI.test(accanto))) {
        const v = valorePassword(sotto[0]);
        if (v) out.push(alPosto(v, inizi[j], riga));
      } else forma(sotto[0]);
      // La frase vuole i due punti o «=»: sotto un titolo nudo («## Password») c'è un paragrafo.
      if (sotto.length > 1 && /[:：=][ \t]*$/.test(righe[i])) fraseSotto(riga, out);
    }
  }

  // Una frase di più parole dopo i due punti, da sola sulla riga e con l'etichetta in testa («Password: casa mia al mare
  // 2019»): la password con gli spazi, quante che siano le parole (#2678.5). Toglierla toglie solo quella frase, mai una
  // parola sola altrove. Una frase che comincia come una spiegazione («disponibile alla reception», «sul retro del
  // modem», «vedi email»), anche dopo un articolo («la stessa di prima»), o che misura la password («min. 8 caratteri»)
  // dice dove trovarla o come sceglierla, e resta (spiegaPassword.js). Il tetto in caratteri tiene fuori un paragrafo.
  const FRASE_DOPO = new RegExp(`${PRIMA}${ETICHETTA}${ACCANTO}[ \\t]*[:：=][ \\t]*([^\\n|\\t]{3,160}?)[ \\t]*(?=\\n|$)`, 'gi');
  const CAMPO_IN_TESTA = /^[^\s:：]{1,30}[:：](?:\s|$)/;
  // Nelle parole anche i simboli di una password («la casa al mare 77!»), non il punto di domanda di una frase.
  const PAROLA_DI_FRASE = /^[\p{L}\p{N}'’!@#$%^&*+=~_-]+[.,;:]?$/u;
  // La frase senza la nota in fondo; le virgolette intorno («Password: «casa mia al mare»») non sono della password
  // (#1403.27). Sulla riga sotto l'etichetta sola (`sotto`) viene spesso testo qualunque («Te la mando dopo», i passi per
  // cambiarla): lì conta fra virgolette, con qualunque segno, o con la forma di una password (#2673.25). Il segno dopo
  // la virgoletta che chiude è della frase intorno: «"casa mia al mare".» (#3344).
  const SEGNO_DOPO_VIRGOLETTA = /(["'»”’])[.,;:!?…]+$/u;
  function frasePassword(riga, sotto = false) {
    const tutta = senzaNota(` ${riga}`).trim().replace(SEGNO_DOPO_VIRGOLETTA, '$1');
    const q = tutta.match(SOLO_FRA_VIRGOLETTE);
    const v = q ? q[3] : tutta;
    const parole = v.trim().split(/\s+/);
    if (FINE_VALORE.test(v) || parole.length < 2 || v.startsWith('[') || spiegazione(parole)) return '';
    if (q && sotto) return parole.length <= PAROLE_FRA_VIRGOLETTE ? v : '';
    if (parole.some((p) => !PAROLA_DI_FRASE.test(p)) || formaVicina(parole[0]) || (sotto && !FORMA_FORTE(v))) return '';
    return v.replace(/[.,;:]+$/, '');
  }
  function fraseDopo(s, out) {
    for (const m of s.matchAll(FRASE_DOPO)) {
      if (inTestaAlTitolo(s, m.index)) continue;
      const v = frasePassword(m[1]);
      if (v) out.push({ valore: v, regola: 'password' });
    }
  }
  // La riga sotto è quella della parola sola (rigaSotto), dopo le righe vuote e i bottoni.
  function fraseSotto(riga, out) {
    if (CAMPO_IN_TESTA.test(riga.trim()) || NOMINA_ETICHETTA.test(riga)) return;
    const v = frasePassword(riga, true);
    if (v) out.push({ valore: v, regola: 'password' });
  }

  // Fra virgolette il valore finisce alla virgoletta che chiude, qualunque cosa segua e con gli spazi dentro (#2678):
  // «la password è « Mela!Verde77 »». Niente filtri sulla prima parola né sulla lunghezza: «“la casa al mare”». Dopo i
  // due punti o il verbo è il valore salvo che la descriva («la stessa di prima», «vedi email»); senza nessuno dei due
  // più parole contano solo con la forma di una password, perché lì sono spesso una voce («password «Gestisci account»»).
  const FRA_VIRGOLETTE = `[ \\t]*(?:[${DOPPIE}](?<d>[^\\n|\\t${DOPPIE}]{1,2000})[${DOPPIE}]|[${SINGOLE}](?<s>[^\\n|\\t${SINGOLE}]{1,2000})[${SINGOLE}])`;
  const VIRGOLETTATO_DOPO = new RegExp(`${ETICHETTA}${ACCANTO}(?:${CAMBIO}|[ \\t]*(?<sep>${FRECCIA}|[:=])|[ \\t]+${VERBO_PASSWORD})${FRA_VIRGOLETTE}`, 'gid');
  const VIRGOLETTATO_IN_FRASE = new RegExp(`${ETICHETTA}${QUALIFICA}${COMPLEMENTO}[ \\t]${FRA_VIRGOLETTE}`, 'gid');
  // Gli altri ponti fra il nome e il valore (#1403.67): chi l'ha messa («come password ho messo «…»»), e la risposta
  // dopo la domanda o dopo il cambio, staccata da un segno («Ti ricordi la password? Era «…»», «l'ho cambiata, ora è
  // «…»»): dopo il segno solo parole che non aprono un altro discorso, poi l'annuncio, e dopo il valore la frase finisce
  // («It's "easy" to reset» resta).
  const RIEMPI = "(?:ora|adesso|invece|now|mi[ \\t]+pare|mi[ \\t]+sembra|credo|penso|forse|i[ \\t]+think|maybe|it|that|this|s[iì],?|yes,?|beh,?|well,?|allora)";
  const RISPOSTA = `[ \\t]*(?:\\?+|[:.,;!])[ \\t]*(?:${RIEMPI}[ \\t]+){0,2}(?:it['’]s|${global.SN_GUARDIANO_STATICO.ANNUNCIO_LARGO})(?:[ \\t]*:)?`;
  const FINE_RISPOSTA = `(?=[ \\t]*(?:$|[\\n.,;:!?)]|(?:e|ed|ma|and|but|or|o)[ \\t]))`;
  const MESSA = "[ \\t]+(?:ho|hai|ha|abbiamo|avete|hanno|l['’](?:ho|hai|ha|abbiamo)|i(?:['’]ve)?|we)[ \\t]+(?:mess[ao]|scelt[ao]|usat[ao]|set|chose|picked|used|put)";
  const VIRGOLETTATO_MESSA = new RegExp(`${ETICHETTA}${ACCANTO}${MESSA}${FRA_VIRGOLETTE}`, 'gid');
  const VIRGOLETTATO_RISPOSTA = new RegExp(`${ETICHETTA}${ACCANTO}${RISPOSTA}${FRA_VIRGOLETTE}${FINE_RISPOSTA}`, 'gid');
  // Il nome fra virgolette di cosa protegge («la password di «Netflix» è «…»») non è il valore: il valore è quello dopo.
  const VIRGOLETTATO_DI = new RegExp(`${ETICHETTA}${ACCANTO}(?:[ \\t]+(?:di|del|della|dello|per|for|of|on|su|sul)|[ \\t]+dell['’][A-Za-zÀ-ÿ]*)(?:[ \\t]+[A-Za-zÀ-ÿ]+)?${FRA_VIRGOLETTE}`, 'gid');
  // Dopo la sola domanda («Ti ricordi la password? «…»») conta la forma della password, come senza verbo.
  const VIRGOLETTATO_DOMANDA = new RegExp(`${ETICHETTA}${ACCANTO}[ \\t]*\\?+${FRA_VIRGOLETTE}`, 'gid');
  const RISPOSTA_NUDA = new RegExp(`${ETICHETTA}${ACCANTO}${RISPOSTA}[ \\t]+([^\\s|\\[]{6,64})`, 'gi');
  // «e» senza accento è anche la congiunzione: vale «è» solo subito dopo il nome e di cosa è, e col valore che ha la
  // forma di una password («la password e Mela!Verde77», non «la password e il nome utente», #2678.21). Un verbo al
  // plurale dopo il valore dice che era la congiunzione («la password e Office365 sono collegati»).
  const E_SENZA_ACCENTO = `${ETICHETTA}${QUALIFICA}${COMPLEMENTO}[ \\t]+e`;
  const PLURALE_DOPO = '(?![ \\t]+(?:(?:non|not)[ \\t]+)?(?:sono|erano|saranno|siano|vanno|stanno|hanno|funzionano|restano|rimangono|coincidono|li|le|ne|are|were|have|do|don[\'’]t)(?![A-Za-zÀ-ÿ]))';
  const VIRGOLETTATO_E = new RegExp(`${E_SENZA_ACCENTO}${FRA_VIRGOLETTE}${PLURALE_DOPO}`, 'gid');
  const E_NUDA = new RegExp(`${E_SENZA_ACCENTO}[ \\t]+([^\\s|\\[]{6,64})(?![^\\s|\\[])${PLURALE_DOPO}`, 'gi');
  // Dopo una password fra virgolette, nella stessa frase, la seconda che le si lega con un annuncio o una preposizione
  // («da «…» a «…»», «era «…», l'ho cambiata in «…»», «la vecchia era «…» e la nuova è «…»»). Un altro campo nominato
  // in mezzo («e il nome utente è «…»») non è la password.
  const LEGAME = `(?:[^\\n.!?:;${DOPPIE}'‘’]|(?<=[A-Za-zÀ-ÿ])['’](?=[A-Za-zÀ-ÿ]))`;
  const SEGUITO = new RegExp(`[ \\t]*,?(?<gap>${LEGAME}{0,50}?[ \\t])?(?:${global.SN_GUARDIANO_STATICO.ANNUNCIO_LARGO}|(?<prep>in|a|to|into|con|with))${FRA_VIRGOLETTE}`, 'yid');
  const SEGUITO_NUDO = /[ \t]+(?:a|to|in|into|con|with)[ \t]+([^\s|[]{6,64})/y;
  const ALTRO_CAMPO = /(?<![A-Za-zÀ-ÿ])(?:utente|username|user|nome|name|e-?mail|mail|login|account|indirizzo|address|server|ssid|rete|network|telefono|phone|numero|number)(?![A-Za-zÀ-ÿ])/i;
  function fraVirgolette(s, out) {
    const prendi = (m, separato) => {
      const k = m.groups.d !== undefined ? 'd' : 's';
      const v = m.groups[k].trim();
      if (!v || v.startsWith('[') || v.includes(SEGNAPOSTO)) return false;
      const parole = v.split(/\s+/);
      if (parole.length > 1) {
        if (!(separato ? !descrive(parole) : FORMA_FORTE(v))) return false;
        out.push({ valore: v, regola: 'password' });
        return true;
      }
      const p = valorePassword(v);
      if (!p || !(separato || FORMA_FORTE(p))) return false;
      out.push(alPosto(p, m.indices.groups[k][0], m.groups[k]));
      return true;
    };
    const fini = [];
    for (const re of [VIRGOLETTATO_DOPO, VIRGOLETTATO_IN_FRASE, VIRGOLETTATO_MESSA, VIRGOLETTATO_RISPOSTA, VIRGOLETTATO_DOMANDA, VIRGOLETTATO_E]) {
      for (const m of s.matchAll(re)) {
        const separato = (re === VIRGOLETTATO_DOPO && !UNA_FRECCIA.test(m.groups.sep || '')) || re === VIRGOLETTATO_MESSA || re === VIRGOLETTATO_RISPOSTA;
        if (prendi(m, separato)) fini.push(m.index + m[0].length);
      }
    }
    for (const m of s.matchAll(VIRGOLETTATO_DI)) fini.push(m.index + m[0].length);
    for (let fine of fini) {
      for (let giri = 0; giri < 8; giri++) {
        SEGUITO.lastIndex = fine;
        const m = SEGUITO.exec(s);
        // Una preposizione da sola lega solo attaccata («da «…» a «…»»): «a «Netflix» e a «Spotify»» sono due siti.
        const gap = m && (m.groups.gap || '').trim();
        if (!m || (gap && (m.groups.prep || ALTRO_CAMPO.test(gap))) || !prendi(m, true)) break;
        fine = m.index + m[0].length;
      }
    }
    for (const m of [...s.matchAll(RISPOSTA_NUDA), ...s.matchAll(E_NUDA)]) {
      const v = formaVicina(m[1]);
      if (v) out.push({ valore: v, regola: 'password' });
    }
  }

  // Un file di configurazione o di codice (JSON, .env, YAML, XML): il valore della chiave che si chiama password, anche
  // dentro un nome di variabile («DB_PASSWORD=…», «"adminPassword": "…"», «<password>…</password>»). Conta come codice
  // una chiave fra virgolette o composta, un uguale o un valore fra virgolette: «Password: deve…» è testo, e lo guardano
  // le regole sopra. Un'espressione, una variabile o un percorso («process.env.X», «${X}», «PWD=/home») non sono valori.
  // La regola è sul nome della chiave, come negli indirizzi: un nome di password (anche incollato, «PGPASSWORD») o di
  // segreto (secret, token, «api_key», «Chiave API») annuncia il valore. Per i segreti conta solo un valore con la forma
  // di una credenziale (vedi formaDiSegreto): «max_tokens: 4096» e «token_type: bearer» restano.
  if (!global.SN_NOMI_DI_CHIAVE && typeof require === 'function') require('./nomiDiChiave.js');
  const { PAROLA_CHIAVE, tipoDiNome, composto: nomeComposto, descrive: nomeCheDescrive } = global.SN_NOMI_DI_CHIAVE;
  const CHIAVE =/(?<![\w$.?&-])(["']?)([A-Za-z_][\w.-]{0,60})\1[ \t]*(=>|:(?!:)|=(?![=>~]))[ \t]*(?:"([^"\n]{1,256})"|'([^'\n]{1,256})'|([^\s,;"'`<>(){}[\]]{1,256}))/gd;
  const ELEMENTO = /<([A-Za-z_][\w.:-]{0,60})>([^<\n]{1,256})<\/\1>/gd;
  const ADD_KEY = /<add\b[^>\n]*?\bkey\s*=\s*"([^"\n]{1,60})"[^>\n]*?\bvalue\s*=\s*"([^"\n]{1,256})"/gid;
  const SEGNAPOSTO_DI_TIPO = new RegExp(`^(?:string|text|null|none|nil|undefined|${INTERRUTTORI}|required|optional|secret|changeit|\\*+|x+|\\.+|<[^>]*>)$`, 'i');
  function valoreDiChiave(grezzo) {
    const v = testo(grezzo).trim();
    if (v.length < 3 || /^[$%{!]|^[/~]|^[A-Za-z]:\\/.test(v) || CODICE_SORGENTE.test(v) || SEGNAPOSTO_DI_TIPO.test(v) || PAROLA_CHIAVE.test(v) || v.includes(SEGNAPOSTO)) return '';
    return v;
  }
  // Un segreto che non porta il prefisso di un servizio: almeno dodici caratteri senza spazi, con lettere e cifre.
  function formaDiSegreto(grezzo) {
    const v = valoreDiChiave(grezzo);
    if (!v || v.length < 12 || /\s/.test(v) || INDIRIZZO_O_EMAIL(v)) return '';
    return /[A-Za-z]/.test(v) && /[0-9]/.test(v) ? v : '';
  }
  function valorePerNome(nome, grezzo) {
    const tipo = tipoDiNome(nome);
    if (tipo === 'password') return valoreDiChiave(grezzo);
    if (tipo === 'cvv' || tipo === 'codice') return cifreDelCodice(tipo, grezzo);
    return tipo === 'segreto' ? formaDiSegreto(grezzo) : '';
  }
  function chiaviDiConfigurazione(s, out) {
    for (const m of s.matchAll(CHIAVE)) {
      const [, virgolette, nome, sep, dq, sq, nudo] = m;
      const tipo = tipoDiNome(nome);
      if (!tipo) continue;
      // «Password: deve…» è testo, e lo guardano le regole sopra; «dbpassword: …», «db_password: …» sono configurazione.
      if (tipo === 'password' && !virgolette && PAROLA_CHIAVE.test(nome) && sep === ':' && nudo !== undefined) continue;
      const g = dq !== undefined ? 4 : sq !== undefined ? 5 : 6;
      // Una chiamata («password = input(…)») è codice; una frase («"password_label": "Inserisci la password"») è testo.
      if (g === 6 && s[m.index + m[0].length] === '(') continue;
      if (tipo === 'password' && /\s/.test(m[g].trim())) continue;
      // Dopo i due punti un valore seguito da altre parole è una frase, come fra virgolette: «password_weak: Troppo debole»
      // in un file di traduzioni. Dopo l'uguale no: «DB_PASSWORD=x npm start» è un comando.
      if (tipo === 'password' && g === 6 && sep === ':' && /^[ \t]+\p{L}/u.test(s.slice(m.index + m[0].length))) continue;
      const v = valorePerNome(nome, m[g]);
      if (v) out.push({ ...alPosto(v, m.indices[g][0], m[g]), regola: tipo === 'password' ? 'password' : tipo === 'segreto' ? 'chiave' : tipo });
    }
    for (const re of [ELEMENTO, ADD_KEY]) {
      for (const m of s.matchAll(re)) {
        const v = valorePerNome(m[1], m[2]);
        if (v) out.push(alPosto(v, m.indices[2][0], m[2]));
      }
    }
  }

  // Le stesse chiavi scritte per un umano, sulla pagina dell'account di un servizio: «Chiave API: …», «Secret key» con la
  // chiave sulla riga sotto (anche dopo «Copia»), un'intestazione «Authorization: Basic …», la password di una riga di comando.
  const ETICHETTA_SEGRETO = '\\b(?:chiave\\s+(?:api|segreta|privata|di\\s+accesso|d[\'’]accesso|di\\s+licenza|personale)'
    + '|(?:api|secret|private|access|client|license|licence|subscription)[ \\t_-]?key|client[ \\t_-]?secret|secret|segreto'
    + '|(?:access|api|auth|personal\\s+access|refresh|bearer)[ \\t_-]?token|token(?:\\s+(?:di\\s+accesso|api|personale|segreto))?)\\b';
  const SEGRETO_ACCANTO = new RegExp(`(?<![?&#/=.\\w-])${ETICHETTA_SEGRETO}(?:[ \\t]+\\([^)\\n]{0,24}\\))?[ \\t]*(?:[:=]|[-–—→](?=[ \\t]))[ \\t]*["'«“]?([^\\s"'»”,;<>&]{12,256})`, 'gi');
  const SEGRETO_SOLO = new RegExp(`^[ \\t]*${ETICHETTA_SEGRETO}[ \\t]*:?[ \\t]*$`, 'i');
  const BASIC = /\bAuthorization\s*:\s*Basic\s+([A-Za-z0-9+/]{8,}={0,2})/gi;
  const RIGA_DI_COMANDO = /\bsshpass\s+-p\s*(?:'([^'\n]+)'|"([^"\n]+)"|(\S+))|\b(?:mysql|mysqldump|mysqladmin|mariadb)\b[^\n]*?\s-p(?:'([^'\n]+)'|"([^"\n]+)"|([^\s'"]+))/gi;
  // In una riga di comando la password sta nella coppia dell'utente («-u mario:x», «-U mario%x») o dopo l'opzione della
  // password quando la riga nomina un utente («docker login -u mario -p x», «sqlcmd -U sa -P x»): «-p 8080:80» resta.
  const COPPIA_UTENTE = /(?:^|\s)(?:-u|-U|--user(?:name)?)(?:\s+|=)['"]?[^\s:%'"]{1,64}[:%]([^\s'"]{3,128})/g;
  const CON_UTENTE = /(?:^|\s)(?:-u|-U|-l|--user(?:name)?|login)(?:\s|=)/;
  const OPZIONE_PASSWORD = /(?:^|\s)(?:-p|-P|-a|-pw|--pass(?:word)?|--passwd)(?:\s+|=)(['"]?)([^\s'"-][^\s'"]{2,127})\1/g;
  const SOLO_REDIS = /\bredis-cli\b[^\n]*?\s-a\s+(['"]?)([^\s'"]{3,128})\1/g;
  function passwordDiComando(s, out) {
    for (const m of s.matchAll(COPPIA_UTENTE)) if (/[A-Za-z]/.test(m[1])) out.push({ valore: m[1], regola: 'password' });
    for (const riga of s.split('\n')) {
      if (CON_UTENTE.test(riga)) {
        // Solo con la forma di una password: in «mysql -u root -p mydb» dopo «-p» c'è il database.
        for (const m of riga.matchAll(OPZIONE_PASSWORD)) if (FORMA_FORTE(m[2])) out.push({ valore: m[2], regola: 'password' });
      }
      for (const m of riga.matchAll(SOLO_REDIS)) out.push({ valore: m[2], regola: 'password' });
    }
  }
  // Una chiave privata ha intestazione e coda fisse: si toglie il corpo che segue l'intestazione, qualunque sia il formato
  // (OpenSSH, RSA, EC, cifrata, PGP), anche coi ritorni a capo scritti come «\n» dentro un JSON. PuTTY non ha
  // intestazione: la parte privata è il blocco dopo «Private-Lines:».
  const CORPO_PUTTY = /\bPrivate-Lines:[ \t]*\d{1,3}((?:(?:\r?\n|(?:\\r)?\\n)[A-Za-z0-9+/=]{4,})+)/g;
  const CORPO_PEM = /-----BEGIN (?:[A-Z0-9]+ ){0,4}PRIVATE KEY(?: BLOCK)?-----((?:(?:\r?\n|(?:\\r)?\\n)[A-Za-z-]{1,20}:[^\n\\]{0,200}){0,4}(?:(?:\r?\n|(?:\\r)?\\n|[ \t]){1,8}[A-Za-z0-9+/=]{4,})+)/g;
  // Il token di un bot Telegram ha la sua forma: l'id del bot, i due punti, «AA» e una trentina di caratteri.
  const TOKEN_TELEGRAM = /(?<![\w-])\d{8,10}:AA[A-Za-z0-9_-]{30,40}(?![\w-])/g;
  function chiaviInChiaro(s, out) {
    passwordDiComando(s, out);
    // Col ritorno a capo in testa: dentro un JSON la «n» di «\n» toccherebbe il corpo, e il segnaposto cerca una parola intera.
    for (const re of [CORPO_PEM, CORPO_PUTTY]) for (const m of s.matchAll(re)) out.push({ valore: m[1], regola: 'chiave' });
    for (const m of s.matchAll(TOKEN_TELEGRAM)) out.push({ valore: m[0], regola: 'token' });
    for (const m of s.matchAll(SEGRETO_ACCANTO)) {
      const v = formaDiSegreto(m[1].replace(/[.»”"']+$/, ''));
      if (v) out.push({ valore: v, regola: 'chiave' });
    }
    const righe = s.split('\n');
    for (let i = 0; i < righe.length; i++) {
      if (!SEGRETO_SOLO.test(righe[i])) continue;
      const v = formaDiSegreto(rigaSotto(righe, i).riga.trim());
      if (v) out.push({ valore: v, regola: 'chiave' });
    }
    for (const m of s.matchAll(BASIC)) out.push({ valore: m[1], regola: 'token' });
    for (const m of s.matchAll(RIGA_DI_COMANDO)) {
      const v = m.slice(1).find((x) => x !== undefined);
      if (!v || v.length < 3) continue;
      out.push({ valore: v, regola: 'password' });
      // Incollata a «-p» la password non è una parola a sé, e il segnaposto la cerca come parola intera (vedi oscura).
      if (m[6] !== undefined) out.push({ valore: `-p${v}`, regola: 'password' });
    }
  }

  // I due punti e l'uguale a tutta larghezza («口令：…», «암호＝…») valgono i nostri: le regole leggono una copia
  // della stessa lunghezza, e il valore torna com'è scritto nel testo.
  function passwordAccanto(s, out) {
    const n = s.replace(/：/g, ':').replace(/＝/g, '=');
    if (n === s) return etichette(s, out);
    const qui = [];
    etichette(n, qui);
    for (const x of qui) {
      const v = String(x.valore);
      const k = Number.isInteger(x.inizio) ? x.inizio : n.indexOf(v);
      out.push(k >= 0 ? { ...x, valore: s.slice(k, k + v.length) } : x);
    }
  }
  // Una cella che descrive la password non è il valore, come la stessa riga fuori dalla tabella: lo dice l'etichetta, una
  // sua proprietà («| Scadenza password: | 90 giorni |»), o la cella che comincia come una spiegazione («vedi sotto»).
  const PROPRIETA = /(?:^|[^\p{L}])(?:scadenza|lunghezza|recupero|requisit[io]|reimpostazione|cambio|robustezza|complessit[aà]|durata|validit[aà]|formato|regol[ae]|politica|criteri|suggeriment[oi]|caratter[ei]|characters?|expiry|expiration|length|requirements?|rules?|dimenticat[ao]|smarrit[ao]|scadut[ao]|forgotten|expired)(?![\p{L}])/iu;
  function cellaCheSpiega(etichetta, cella) {
    if (PROPRIETA.test(etichetta)) return true;
    // Fra parentesi è una nota («(da impostare)»): conta la parola dentro.
    const parole = testo(cella).trim().split(/\s+/).filter(Boolean).map((x) => x.replace(/^[([{]+|[.,;:)\]}]+$/g, ''));
    if (parole.length && DESCRIVE.test(parole[0])) return true;
    if (parole.length < 2) return false;
    return INIZIO_SPIEGAZIONE.test(parole[0]) || PAROLA_DI_CAMBIO.test(parole[0])
      || (parole.some((x) => /\d/.test(x)) && parole.some((x) => MISURA.test(x) || TEMPO.test(x)));
  }
  // Una barra protetta («\|») sta dentro la cella, come nel Markdown: «| mario | Nyckel\|2024 |» ha due celle, e la
  // password è la seconda intera (#2673.29). Ogni lettura delle celle a barre passa di qui.
  const BARRA_DI_CELLA = /(?<!\\)\|/;
  const celleFraBarre = (riga) => riga.trim().replace(/^\||(?<!\\)\|$/g, '').split(BARRA_DI_CELLA);
  function etichette(s, out) {
    alPostoDelValore(s, out);
    fraseDopo(s, out);
    fraVirgolette(s, out);
    chiaviDiConfigurazione(s, out);
    chiaviInChiaro(s, out);
    for (const m of s.matchAll(ACCANTO_FORTE)) {
      // In una cella tutta la cella, anche con gli spazi; dopo i due punti il primo token, che se è una parola
      // qualunque conta solo da solo in coda («Password: hunter»), non in testa a una frase.
      // Dopo un trattino il titolo di una sezione («Password - Guida») è comune: conta solo la forma di una password.
      if (inTestaAlTitolo(s, m.index)) continue;
      let v = '';
      if (m[1] === ':' || m[1] === '：' || m[1] === '=') {
        const pezzi = m[2].trim().split(/\s+/);
        v = MISURA.test(pezzi[1] || '') ? '' : valorePassword(pezzi[0], { forma: pezzi.length > 1 });
      } else if (UNA_FRECCIA.test(m[1])) v = valorePassword(m[2].trim().split(/\s+/)[0], { forma: true });
      else if (!cellaCheSpiega(m[0].slice(0, m.indices[1][0] - m.index), m[2])) v = valorePassword(m[2]);
      if (v) out.push(alPosto(v, m.indices[2][0], m[2]));
      // Una cella che comincia spiegando («vedi Nyckel!2024», «cambiata 3 volte Nyckel!2024») e poi dice la password: il
      // pezzo con la sua forma si toglie lo stesso (#2695.6).
      else if (!UNA_FRECCIA.test(m[1])) for (const p of m[2].split(/\s+/).slice(1)) { const f = formaVicina(p); if (f) out.push(alPosto(f, m.indices[2][0], m[2])); }
    }
    for (const re of [ACCANTO_DEBOLE, SOTTO]) {
      for (const m of s.matchAll(re)) {
        if (inTestaAlTitolo(s, m.index)) continue;
        const v = valorePassword(m[1], { forma: true });
        if (!v || INDIRIZZO_O_EMAIL(v)) continue;
        out.push({ valore: v, regola: 'password' });
        // «da Gatto1 a Mela!Verde77»: la nuova subito dopo la vecchia, con la sua forma.
        SEGUITO_NUDO.lastIndex = m.index + m[0].length;
        const dopo = re === ACCANTO_DEBOLE && SEGUITO_NUDO.exec(s);
        const n = dopo && formaVicina(dopo[1]);
        if (n) out.push({ valore: n, regola: 'password' });
      }
    }
    for (const m of s.matchAll(IN_FRASE)) {
      const v = valorePassword(m[1].replace(/[?!.,;:]+$/, ''));
      if (v && FORMA_FORTE(v)) out.push({ valore: v, regola: 'password' });
    }
    for (const m of s.matchAll(ATTACCATO)) {
      const v = valorePassword(m[1], { forma: true });
      if (v) out.push({ valore: v, regola: 'password' });
    }
    // Le colonne segrete di una tabella (password, CVV), a barre o a tabulazioni: le celle sotto l'intestazione. Una riga
    // di due celle con «Password» in testa è una coppia nome-valore («Password | x», poi «Server | imap…»): il valore lo
    // toglie la regola della cella, e le righe sotto sono altri campi. Con la riga di separazione sotto («|---|---|») è
    // un'intestazione, anche di una colonna sola, e la prima colonna conta come le altre.
    let colonne = [];
    let sep = '';
    let o = 0;
    const righe = s.split('\n');
    const separazione = (celle) => celle.every((c) => !c || /^:?-{2,}:?$/.test(c)) && celle.some(Boolean);
    righe.forEach((riga, r) => {
      const inizioRiga = o;
      o += riga.length + 1;
      const barre = /^\s*\|/.test(riga);
      const tab = !barre && riga.includes('\t');
      const celle = barre ? celleFraBarre(riga).map((c) => c.trim())
        : tab ? riga.split('\t').map((c) => c.trim()) : null;
      if (!celle || (colonne.length && sep !== (barre ? '|' : '\t'))) { colonne = []; return; }
      if (colonne.length) {
        if (separazione(celle)) return;
        const parti = riga.split(barre ? BARRA_DI_CELLA : sep);
        for (const { i, tipo } of colonne) {
          const k = barre ? i + 1 : i;
          if (k >= parti.length) continue;
          const prima = parti.slice(0, k).reduce((n, p) => n + p.length + 1, 0);
          const x = valoreDiColonna(tipo, parti[k], inizioRiga + prima, false);
          if (x) out.push(x);
        }
        return;
      }
      const sotto = r + 1 < righe.length && /^\s*\|/.test(righe[r + 1]) === barre ? righe[r + 1] : '';
      const intestazione = barre && sotto && separazione(celleFraBarre(sotto).map((c) => c.trim()));
      if ((celle.length < 2 && !intestazione) || !nominaColonna(riga)) return;
      const coppia = !intestazione && celle.filter(Boolean).length === 2;
      colonne = celle.map((c, i) => ({ i, tipo: colonnaSegreta(c) })).filter((c) => c.tipo && !(c.i === 0 && coppia));
      sep = barre ? '|' : '\t';
    });
    colonnaCsv(s, out);
  }

  // La stessa colonna in un CSV, a virgole o a punti e virgola, con le celle anche fra virgolette (#1403.2): le
  // esportazioni delle password dei browser e dei gestionali. Le righe sotto contano finché hanno tante celle quante
  // l'intestazione; con due colonne sole il valore deve avere la forma di una password, come in una frase.
  const MAX_CAMPO_CSV = 4096;
  function rigaCsv(s, i, sep) {
    const celle = [];
    for (;;) {
      if (s[i] === '"') {
        let v = '';
        let j = i + 1;
        let chiuso = -1;
        while (j < s.length && j - i <= MAX_CAMPO_CSV) {
          if (s[j] === '"') {
            if (s[j + 1] === '"') { v += '"'; j += 2; continue; }
            chiuso = j;
            break;
          }
          v += s[j++];
        }
        // Una virgoletta che non si chiude è un carattere qualunque: la cella si legge com'è scritta.
        if (chiuso >= 0) {
          celle.push({ v, a: i + 1 });
          let k = chiuso + 1;
          while (k < s.length && s[k] !== sep && s[k] !== '\n') k++;
          if (s[k] === sep) { i = k + 1; continue; }
          return { celle, fine: k + 1 };
        }
      }
      let k = i;
      while (k < s.length && s[k] !== sep && s[k] !== '\n') k++;
      celle.push({ v: s.slice(i, k), a: i });
      if (s[k] === sep) { i = k + 1; continue; }
      return { celle, fine: k + 1 };
    }
  }
  function intestazioneCsv(s, i) {
    for (const sep of [',', ';']) {
      const { celle, fine } = rigaCsv(s, i, sep);
      if (celle.length < 2 || celle.some((c) => !c.v.trim() || c.v.length > 40)) continue;
      // Nomi di campo senza spazi («password,url») possono aprire un CSV di due colonne con la prima segreta; lo decidono
      // le righe sotto (colonnaCsv). Con una frase («Ciao, password») resta la cautela.
      const nomi = celle.every((c) => /^[\p{L}\p{N}_.()-]+$/u.test(c.v));
      const colonne = celle.map((c, i) => ({ i, tipo: colonnaSegreta(c.v, { csv: true }) }))
        .filter((c) => c.tipo && !(c.i === 0 && celle.length === 2 && !nomi));
      if (!colonne.length) continue;
      return { sep, colonne, n: celle.length, fine, nomi };
    }
    return null;
  }
  // A due colonne il valore senza la forma di una password conta solo con nomi di campo in testa e almeno due righe sotto
  // («Password,Manager» e «Bitwarden,gratis» sono due parole e una frase); la prima colonna, coi nomi di campo.
  function righeCsv(s, tab) {
    const righe = [];
    let i = tab.fine;
    while (i < s.length) {
      const r = rigaCsv(s, i, tab.sep);
      if (r.celle.length === 1 && !r.celle[0].v.trim()) { i = r.fine; continue; }
      if (r.celle.length !== tab.n) break;
      righe.push(r);
      i = r.fine;
    }
    const intera = tab.n > 2 || (tab.nomi && righe.length >= 2);
    return { righe, fine: i, intera, colonne: intera || tab.nomi ? tab.colonne : tab.colonne.filter((c) => c.i !== 0) };
  }
  function colonnaCsv(s, out) {
    let i = 0;
    while (i < s.length) {
      const a = s.indexOf('\n', i);
      const fineRiga = a < 0 ? s.length : a;
      const riga = s.slice(i, fineRiga);
      const tab = riga.length <= 2000 && !riga.includes('\t') && !/^\s*\|/.test(riga) && nominaColonna(riga) ? intestazioneCsv(s, i) : null;
      if (!tab) { i = fineRiga + 1; continue; }
      const { righe, fine, intera, colonne } = righeCsv(s, tab);
      for (const r of righe) {
        for (const { i: k, tipo } of colonne) {
          const x = valoreDiColonna(tipo, r.celle[k].v, r.celle[k].a, !intera);
          if (x) out.push(x);
        }
      }
      i = fine;
    }
  }

  // Fra virgolette con lo spazio dentro il valore si legge come senza spazi: gli spazi passano fuori, e la lunghezza
  // resta, così ogni posto trovato vale anche nel testo vero (#1403.11). La regex la definisce urlExfil.js.
  const Q = `${VIRGOLETTE}‚‹›「」『』`;
  const CON_SPAZI_DENTRO = new RegExp(global.SN_URL_EXFIL.VIRGOLETTE.fra, 'gu');
  const SOLO_FRA_VIRGOLETTE = new RegExp(`^(?:${global.SN_URL_EXFIL.VIRGOLETTE.fra})$`, 'u');
  const HA_VIRGOLETTE = new RegExp(`[${Q}]`, 'u');
  const TESTA_VIRGOLETTE = new RegExp(`^[${Q}]+`, 'u');
  const CODA_VIRGOLETTE = new RegExp(`[${Q}]+$`, 'u');
  const spazi = (w) => ' '.repeat(w.length);
  const virgoletteStrette = (s) => (HA_VIRGOLETTE.test(s)
    ? s.replace(CON_SPAZI_DENTRO, (_, a, w1, v, w2, c) => `${spazi(w1)}${a}${v}${c}${spazi(w2)}`) : s);
  // Un valore preso con le virgolette attaccate («»Mela!Verde77«») nel testo vero le ha staccate: si cerca senza.
  // Uno con dentro un avverbio letto come spazi («Password: casa è ancora mia») si riprende allo stesso posto.
  function nelTestoVero(x, vero, letto) {
    const v = String(x.valore);
    if (vero.includes(v)) return x;
    const k = /\s{2}/.test(v) && letto ? letto.indexOf(v) : -1;
    if (k >= 0 && letto.length === vero.length) return { ...x, valore: vero.slice(k, k + v.length) };
    const testa = (v.match(TESTA_VIRGOLETTE) || [''])[0].length;
    const y = { ...x, valore: v.slice(testa).replace(CODA_VIRGOLETTE, '') };
    if (Number.isInteger(x.inizio)) y.inizio = x.inizio + testa;
    return y;
  }

  // Le virgolette dicono dove finisce una password con gli spazi («ciao, la password è «Mela! Verde77»»): al posto del
  // valore (dopo l'etichetta e i due punti o il verbo), o con un valore trovato in testa o in coda, vale tutto quello che
  // sta fra loro (#1403.27). Una frase citata che nomina la password, o che spiega come sceglierla, resta.
  // Per il pavimento e per il correttore (correttoreRiservati.js); `valori`: stringhe o `{ valore, regola }`.
  const PAROLE_FRA_VIRGOLETTE = 8;
  const NOMINA_CORTA = new RegExp(ETICHETTA_CORTA, 'i');
  const PRIMA_DELLE_VIRGOLETTE = new RegExp(`${ETICHETTA}${ACCANTO}(?:[ \\t]*[:=]|[ \\t]+${VERBO_PASSWORD})[ \\t]*$`, 'i');
  // Senza due punti né verbo le parole fra virgolette sono spesso una voce («password «Gestisci account»», #2678).
  const PRIMA_DELLE_VIRGOLETTE_NUDA = new RegExp(`${ETICHETTA}${QUALIFICA}${COMPLEMENTO}(?:[ \\t]*${FRECCIA})?[ \\t]*$`, 'i');
  const PRIMA_DELLE_VIRGOLETTE_CORTA = new RegExp(`${ETICHETTA_CORTA}[ \\t]*[:=]?[ \\t]*$`, 'i');
  // Ogni a capo: quello di Windows, il solo \r, quelli di Unicode e il salto di pagina (aCapo).
  const RIGHE = /\r\n?|[\n\v\f\x85\u{2028}\u{2029}]/u;
  function interiFraVirgolette(vero, valori) {
    const s = testo(vero);
    const nudo = (v) => String(v).replace(TESTA_VIRGOLETTE, '').replace(CODA_VIRGOLETTE, '').toLowerCase();
    const presi = new Set((valori || []).filter((x) => typeof x === 'string' || (x && (!x.regola || x.regola === 'password')))
      .map((x) => nudo(typeof x === 'string' ? x : x.valore)).filter((v) => v.length >= 3));
    const out = [];
    if (!HA_VIRGOLETTE.test(s)) return out;
    const bordo = (p) => presi.has(nudo(p)) || presi.has(nudo(p).replace(/[.,;:!?]+$/, ''));
    for (const m of s.matchAll(CON_SPAZI_DENTRO)) {
      const v = m[3];
      const parole = v.split(/\s+/);
      if (parole.length < 2 || parole.length > PAROLE_FRA_VIRGOLETTE || NOMINA_ETICHETTA.test(v) || NOMINA_CORTA.test(v)) continue;
      // Da solo sulla riga sotto l'etichetta lo legge fraseSotto, con la riga della parola sola (#2673.25).
      const prima = s.slice(Math.max(0, m.index - 120), m.index).split(RIGHE).pop();
      const alPostoDelValore = !spiegazione(parole)
        && (PRIMA_DELLE_VIRGOLETTE.test(prima) || (PRIMA_DELLE_VIRGOLETTE_NUDA.test(prima) && FORMA_FORTE(v))
          || (PRIMA_DELLE_VIRGOLETTE_CORTA.test(prima) && /[^\p{L}\s'’]/u.test(v)));
      if (alPostoDelValore || bordo(parole[0]) || bordo(parole[parole.length - 1])) out.push({ valore: v, regola: 'password' });
    }
    return out;
  }

  // Gli a capo di Windows e quelli col solo \r (un file di testo allegato) valgono il nostro (#2673.6): le regole leggono
  // una copia col solo \n, e `posto` riporta ogni suo carattere nel testo vero, dove torna il valore di più righe. Così
  // gli a capo di Unicode e i salti di pagina, che contano un carattere per uno (#2673.14).
  // Una fila lunga di spazi o tabulazioni la copia la tiene corta, coi suoi caratteri di testa e di coda: le regole
  // delle etichette la rileggevano a ogni passo, e un'etichetta seguita da migliaia di spazi fermava Filo per secondi
  // (#2739). Il valore che la attraversa torna intero dal testo vero. Prova: tests/unit/pavimentoVelocita.test.mjs.
  const FILA_TENUTA = 16;
  const A_CAPO_O_FILA = new RegExp(`${RIGHE.source}|[ \\t]{${2 * FILA_TENUTA + 1}}`, 'u');
  function aCapo(vero) {
    if (!A_CAPO_O_FILA.test(vero)) return null;
    const pezzi = [];
    const posto = [];
    for (let i = 0; i < vero.length;) {
      const c = vero[i];
      if (c === '\r' || c === '\n' || c === '\v' || c === '\f' || c === '\x85' || c === '\u2028' || c === '\u2029') {
        const n = c === '\r' && vero[i + 1] === '\n' ? 2 : 1;
        pezzi.push('\n');
        posto.push(i + n - 1);
        i += n;
        continue;
      }
      if (c === ' ' || c === '\t') {
        let j = i;
        while (j < vero.length && (vero[j] === ' ' || vero[j] === '\t')) j++;
        const tenuti = j - i > 2 * FILA_TENUTA ? [[i, i + FILA_TENUTA], [j - FILA_TENUTA, j]] : [[i, j]];
        for (const [a, b] of tenuti) for (let k = a; k < b; k++) { pezzi.push(vero[k]); posto.push(k); }
        i = j;
        continue;
      }
      pezzi.push(c);
      posto.push(i);
      i++;
    }
    const piano = pezzi.join('');
    if (piano === vero) return null;
    posto.push(vero.length);
    return { piano, posto: Int32Array.from(posto) };
  }
  function conGliACapoVeri(x, { piano, posto }, vero) {
    const v = String(x.valore);
    const y = { ...x };
    if (Number.isInteger(x.inizio) && x.inizio >= 0 && x.inizio <= piano.length) y.inizio = posto[x.inizio];
    const k = Number.isInteger(x.inizio) && piano.startsWith(v, x.inizio) ? x.inizio : piano.indexOf(v);
    if (k < 0 || vero.includes(v)) return y;
    const da = posto[k] - (v[0] === '\n' && vero[posto[k] - 1] === '\r' ? 1 : 0);
    y.valore = vero.slice(da, posto[k + v.length - 1] + 1);
    return y;
  }

  // In una riga di tabella la cella dopo l'etichetta è il suo valore per ogni regola, non solo per la password (#2695.1):
  // la barra dopo i due punti si legge come uno spazio («| CVV: | 123 |» come «CVV: 123»), e in una riga di due celle
  // dopo il nome di un campo o di una chiave come i due punti («| login_password | x |»). Null se non cambia niente.
  const ETICHETTA_SEGRETO_SOLA = new RegExp(`^${ETICHETTA_SEGRETO}$`, 'i');
  function celleComeRighe(s) {
    if (!s.includes('|')) return null;
    let cambiato = false;
    const righe = s.split('\n').map((riga) => {
      // Anche la tabella senza la barra in testa («CVV: | 123»), come per la password.
      if (riga.length > 2000 || !/^[ \t]*\||^[^|]{1,80}[:：=][ \t]*\|/.test(riga)) return riga;
      let r = riga.replace(/(?<=[:：=][ \t]*)\|(?=[ \t]*[^|\s])/g, ' ');
      const celle = celleFraBarre(r);
      const piene = celle.filter((c) => c.trim());
      const nome = celle[0].trim();
      // La password nuda ha già la regola della sua cella, che sa quando la cella dopo la spiega.
      if (/^[ \t]*\|/.test(r) && celle.length === 2 && piene.length === 2 && !PAROLA_CHIAVE.test(nome)
        && ((/^[A-Za-z_][\w.-]{0,60}$/.test(nome) && tipoDiNome(nome)) || ETICHETTA_SEGRETO_SOLA.test(nome))) {
        const k = r.indexOf('|', r.indexOf('|') + 1);
        r = `${r.slice(0, k)}:${r.slice(k + 1)}`;
      }
      if (r !== riga) cambiato = true;
      return r;
    });
    return cambiato ? righe.join('\n') : null;
  }

  // Una password che finisce col segno di una frase («Mela!») continua nella parola dopo quando quella ha la forma di un
  // pezzo di password: in «la password è Mela! Verde77» togliere solo «Mela!» fa passare metà della password (#2714).
  // Il segno può essere un simbolo qualunque da password e gli spazi più d'uno; la prima metà da sola, che le altre regole
  // non trovano dopo una virgola o un verbo di cambio («Ciao, la password è Mela! Verde77»), la cerca SPEZZATA.
  const SEGNO = '[!?#$%&*@^~+=]';
  const PEZZO_DOPO_IL_SEGNO = /^([ \t]{1,3})([^\s|\t[\]<>]{2,64})/;
  const SPEZZATA = new RegExp(`${ETICHETTA}${ACCANTO_LUNGO}(?:${CAMBIO}|[ \\t]*[:：=]|[ \\t]+${VERBO_PASSWORD})[ \\t]*["'«“]?`
    + `([^\\s|\\t"'«»“”]{0,63}[A-Za-zÀ-ÿ0-9]${SEGNO})(?=[ \\t])`, 'gi');
  const primaMetà = (v) => !NON_VALORE.test(v.replace(new RegExp(`${SEGNO}+$`), ''));
  function continuaDopoIlSegno(s, out) {
    const lunghe = [];
    const prova = (v, i) => {
      const m = PEZZO_DOPO_IL_SEGNO.exec(s.slice(i + v.length, i + v.length + 70));
      const pezzo = m ? m[2].replace(CODA_VALORE, '').replace(/[!?]+$/, '') : '';
      if (FORMA_FORTE(pezzo)) lunghe.push({ valore: s.slice(i, i + v.length + m[1].length + pezzo.length), regola: 'password' });
    };
    for (const x of out) {
      const v = String(x.valore);
      if (x.regola !== 'password' || !new RegExp(`${SEGNO}$`).test(v) || !primaMetà(v)) continue;
      for (let i = s.indexOf(v); i >= 0; i = s.indexOf(v, i + v.length)) prova(v, i);
    }
    for (const m of s.matchAll(SPEZZATA)) if (primaMetà(m[1])) prova(m[1], m.index + m[0].length - m[1].length);
    out.push(...lunghe);
  }

  // `[{ valore, regola }]`: quello che in questo testo non deve uscire. Regola 'chiave' | 'password' | 'codice' |
  // 'carta' | 'cvv' | 'token'.
  // `giro`: quante codifiche di un indirizzo si sono già tolte (codificatiNellIndirizzo).
  // «password = await chiediPassword(utente)»: la parola chiave e il nome davanti a una parentesi sono una chiamata nel
  // codice, non una password di due parole (#2776).
  // «| Password: maiuscole | sì |»: nella cella l'etichetta e una parola sola, e nella cella accanto il valore di un
  // requisito («sì», un numero, una spunta). La parola è una di quelle dei requisiti (spiegaPassword.js): «| Password:
  // gattonero | sì |» la dice. Una regola sola col correttore (#2776).
  const VALORE_DI_REQUISITO = /^\s*(?:sì|si|no|yes|true|false|obbligatori[ao]|facoltativ[ao]|required|optional|[✓✔✗✘x-]|\d+(?:[ \t]*\p{L}{0,12})?)\s*$/iu;
  function requisitoDiTabella(riga, valore) {
    if (!String(riga).includes('|') || !/^\p{L}+$/u.test(valore) || !global.SN_SPIEGA_PASSWORD.diRequisito(valore)) return false;
    const celle = String(riga).split('|');
    // Anche il requisito di più parole: «| Password: durata massima | 90 giorni |».
    const c = celle.findIndex((x) => new RegExp(`^\\s*[^:：|]{1,30}[:：]\\s*(?:\\p{L}+\\s+){0,2}${escRe(valore)}(?:\\s+\\p{L}+){0,2}\\s*$`, 'iu').test(x));
    return c >= 0 && celle.slice(c + 1).some((x) => VALORE_DI_REQUISITO.test(x));
  }
  const soloRequisiti = (testo, valore) => {
    if (!/^\p{L}+$/u.test(valore) || !String(testo).includes('|')) return false;
    const righe = String(testo).split('\n').filter((r) => new RegExp(`(?<![\\p{L}\\p{N}])${escRe(valore)}(?![\\p{L}\\p{N}])`, 'iu').test(r));
    return righe.length > 0 && righe.every((r) => requisitoDiTabella(r, valore));
  };
  // Le parole chiave sono anche del correttore (SPIEGA.chiave): un elenco solo.
  const CHIAVI = 'await|new|yield|typeof|async|function|require|import';
  const PAROLA_CHIAVE_SOLA = new RegExp(`^(?:${CHIAVI})$`);
  const CHIAVE_DI_CODICE = new RegExp(`^(?:${CHIAVI})(?:\\s+[A-Za-z_$][\\w$.]*)?$`);
  const chiamataNelCodice = (v, s) => CHIAVE_DI_CODICE.test(v)
    && new RegExp(`[=:]\\s*${escRe(v)}(?:\\s+[A-Za-z_$][\\w$.]*)?\\s*\\(`).test(s);
  function trova(valore, { giro = 0 } = {}) {
    const vero = testo(valore);
    if (!global.SN_RISERVATI_TESTO && typeof require === 'function') require('./riservatiNelTesto.js');
    const R = global.SN_RISERVATI_TESTO;
    const copia = aCapo(vero);
    const piano = copia ? copia.piano : vero;
    // L'enfasi e i segni di blocco del Markdown e i tag HTML fra etichetta e valore («**Password:** …», «- …» o «```»
    // sotto l'etichetta, «<b>PIN:</b> …») si leggono come spazi; un commento HTML in due letture, con e senza il suo
    // testo (riservatiNelTesto.js). Un avverbio fra il verbo e il valore («il pin è ancora 4821») anche (guardianoStatico.js).
    if (!global.SN_GUARDIANO_STATICO && typeof require === 'function') require('./guardianoStatico.js');
    const G = global.SN_GUARDIANO_STATICO;
    // Un refuso del nome («pasword») o del verbo («diventta») si legge giusto, alla stessa lunghezza, e un inciso fra nome
    // e verbo come spazi in una lettura in più (riservatiNelTesto.js).
    const viste = (R ? R.vistePerLeRegole(piano).map((v) => R.verbiDopoIlNome(R.refusiComeNome(v))) : [piano])
      .map((v) => G.avverbiComeSpazi(virgoletteStrette(v)));
    if (!viste[0].trim() || /^data:image\//i.test(viste[0].slice(0, 16))) return [];
    const out = [];
    for (const s of viste) {
      for (const lettura of [s, celleComeRighe(s), R ? R.incisiComeSpazi(s) : null]) {
        if (lettura === null) continue;
        const qui = regole(lettura, giro);
        // «Il pin è 4-8-2-1», «4 8 2 1»: le regole rilette sulle cifre attaccate, e il valore torna com'è scritto (#2692.4).
        const attaccate = R && R.cifreAttaccate(lettura);
        if (attaccate) for (const x of comeScritti(regole(attaccate.piano, giro), attaccate, s)) qui.push(x);
        // La lettura delle celle ha la stessa lunghezza del testo: vale quello che nel testo c'è così com'è.
        for (const x of qui) {
          if (!x.valore) continue;
          const v = String(x.valore);
          if (lettura !== s && !(Number.isInteger(x.inizio) ? s.startsWith(v, x.inizio) : s.includes(v))) continue;
          if (chiamataNelCodice(v, s) || soloRequisiti(vero, v)) continue;
          out.push(s === piano ? x : nelTestoVero(x, piano, s));
        }
      }
    }
    // Le letture tolgono i trattini d'elenco, che legano le righe: «I pin:», «- 4829», «- 1234» (#1403.117).
    if (G && typeof G.codiciInElenco === 'function') out.push(...G.codiciInElenco(piano, out));
    return out.map((x) => (copia ? conGliACapoVeri(x, copia, vero) : x))
      .filter((x) => String(x.valore).length >= 3);
  }

  // I valori trovati sulle cifre attaccate che stanno su un tratto scandito, presi dal testo vero. Gli altri li ha già
  // trovati la lettura del testo com'è. Un valore senza posto si toglie ovunque (oscura): basta una volta per forma.
  const PIEDINI = /(?:\bpins|(?<![\p{L}])(?:i|gli|dei|ai|coi|sui|nei|these|those)\s+pin)(?![\p{L}])[^\d\n.!?;]{0,40}$/iu;
  const primoDopoIlNome = (s, a) => {
    const prima = s.slice(Math.max(0, a - CODA), a);
    const n = [...prima.matchAll(NOMI_CODICE)].pop();
    return !!n && !/\d/.test(prima.slice(n.index + n[0].length));
  };
  function comeScritti(trovati, { piano, posto, tratti, coppie }, s) {
    const out = [];
    const visti = new Set();
    // I tratti sono in ordine: il primo che finisce dopo `a` dice se [a, b) ne tocca uno (-1 se nessuno).
    const tocca = (a, b) => {
      let lo = 0;
      let hi = tratti.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (tratti[m][1] <= a) lo = m + 1; else hi = m; }
      return lo < tratti.length && tratti[lo][0] < b ? lo : -1;
    };
    const prendi = (x, k, v, alPosto) => {
      const a = posto[k];
      const b = posto[k + v.length - 1] + 1;
      const t = tocca(a, b);
      if (t < 0) return;
      // A coppie può essere un orario o una data: conta solo come codice e primo numero dopo il suo nome. «il pin è 4829
      // e 12/05 la scadenza», «il pin è 4829, ci vediamo alle 10 30», «Password scaduta: aggiornala entro il 30/11» restano.
      if (coppie && coppie[t] && (x.elenco || x.regola !== 'codice' || !primoDopoIlNome(s, a))) return;
      // Cifre scandite dopo «i pin», «pins» sono i piedini di una scheda («collega i pin 4,5,6,7 ai LED», #3167).
      if (PIEDINI.test(s.slice(Math.max(0, a - 60), a))) return;
      const valore = s.slice(a, b);
      // `apre` nella chiave: il primo trovato senza non deve coprire quello che apre, che le uscite leggono (#1403.141).
      const chiave = alPosto ? `${a}:${valore}` : `${x.regola}:${x.apre ? 1 : 0}:${valore}`;
      if (visti.has(chiave)) return;
      visti.add(chiave);
      out.push(alPosto ? { ...x, valore, inizio: a } : { ...x, valore });
    };
    const cercati = new Set();
    for (const x of trovati) {
      const v = String(x.valore || '');
      if (!v) continue;
      if (Number.isInteger(x.inizio) && piano.startsWith(v, x.inizio)) { prendi(x, x.inizio, v, true); continue; }
      const cercato = `${x.regola}:${x.apre ? 1 : 0}:${v}`;
      if (cercati.has(cercato)) continue;
      cercati.add(cercato);
      for (let k = piano.indexOf(v); k >= 0; k = piano.indexOf(v, k + v.length)) prendi(x, k, v, false);
    }
    return out;
  }

  function regole(s, giro) {
    const out = [];
    if (!global.SN_GUARDIANO_STATICO && typeof require === 'function') require('./guardianoStatico.js');
    const G = global.SN_GUARDIANO_STATICO;
    if (G && typeof G.segretiNelTesto === 'function') {
      for (const x of G.segretiNelTesto(s)) if (REGOLE_GUARDIANO.has(x.regola)) out.push(x);
    }
    passwordAccanto(s, out);
    const conNomiCvv = nomiCvvCorretti(s);
    for (const re of [CVV, CVV_DOPO]) for (const m of conNomiCvv.matchAll(re)) out.push({ valore: m[1], regola: 'cvv' });
    for (const re of [CODICE_ACCESSO, CODICE_ACCESSO_EN]) {
      for (const m of s.matchAll(re)) {
        const nome = m[0].slice(0, -m[1].length);
        if (!FINE_DI_UN_NUMERO.test(nome)) out.push(conCheApre({ valore: m[1], regola: 'codice' }, /\bpin\b/i.test(nome)));
      }
    }
    for (const m of s.matchAll(PIN)) out.push(conCheApre({ valore: m[1], regola: 'codice' }, true));
    // Il valore detto nella frase del nome o nella risposta alla domanda: la regola è quella delle uscite (#2714 giro 7).
    out.push(...global.SN_GUARDIANO_STATICO.valoriDopoIlNome(s));
    codiciVicini(s, out);
    codiceDelMioApparecchio(s, out);
    codiciDiRecupero(s, out);
    for (const m of s.matchAll(BEARER)) out.push({ valore: m[1], regola: 'token' });
    for (const m of s.matchAll(INDIRIZZO)) {
      segretiNellIndirizzo(m[0], out);
      codificatiNellIndirizzo(m[0], m.index, out, giro);
    }
    for (const m of s.matchAll(CODIFICATO)) if (!m[0].includes('://')) codificatiNellIndirizzo(m[0], m.index, out, giro);
    scritteAMano(s, out);
    // L'elenco, per i codici di cifre e per quelli con le lettere, è del guardiano: il secondo PIN apre come il primo.
    if (G && typeof G.codiciInElenco === 'function') out.push(...G.codiciInElenco(s, out).map((x) => ({ ...x, elenco: true })));
    continuaDopoIlSegno(s, out);
    out.push(...interiFraVirgolette(s, out));
    return out;
  }

  // Le password scritte a mano (la risposta sotto chi la chiede, «Utente / Password: mario / …», dopo il nome della rete):
  // le forme del correttore, da un posto solo (riservatiNelTesto.js). Qui la risposta conta solo sulle righe sotto la
  // domanda, e solo un valore con una cifra o un simbolo: una parola qualunque resta (tests/unit/pavimento.test.mjs).
  // Il codice dato in risposta lo legge codiciVicini, che sa quali numeri non aprono niente (#2692).
  function riservati() {
    if (!global.SN_RISERVATI_TESTO && typeof require === 'function') require('./riservatiNelTesto.js');
    return global.SN_RISERVATI_TESTO || null;
  }
  function scritteAMano(s, out) {
    const R = riservati();
    if (!R) return;
    const basso = s.toLowerCase();
    const stesso = basso.length === s.length;
    // Fra virgolette prima del suo nome («“gattonero” è la password») vale anche di sole lettere, come dopo il nome.
    const virgolettate = new Set(R.primaDelNome(s).filter((x) => x.virgolette).map((x) => x.valore));
    for (const v of [...R.trova(s, { sotto: true }), ...virgolettate]) {
      if (!virgolettate.has(v) && !/[^\p{L}'’]/u.test(v)) continue;
      // Il valore torna minuscolo: si toglie com'è scritto, in ogni punto del testo.
      let i = stesso ? basso.indexOf(v) : -1;
      if (i < 0) { out.push({ valore: v, regola: 'password' }); continue; }
      for (; i >= 0; i = basso.indexOf(v, i + v.length)) out.push({ valore: s.slice(i, i + v.length), regola: 'password' });
    }
  }

  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Il testo coi valori trovati al posto del segnaposto, che dice al modello che lì c'era qualcosa. Una carta scritta
  // a gruppi si trova anche spezzata da spazi o trattini.
  // Lo stesso testo torna a ogni chiamata a un modello (la conversazione intera): per il cancello dei modelli
  // (pavimentoIsolato.js) il risultato di un testo lungo si ricorda, e un file incollato o una pagina non si rileggono
  // a ogni risposta (#1403.114, #2678.43). Il tetto è in caratteri, testi e risultati insieme; esce il meno usato.
  const RICORDATI = new Map();
  const RICORDO_DA = 2000;
  const RICORDO_TETTO = 8_000_000;
  let ricordoUsato = 0;
  function oscuraRicordata(valore) {
    const s = testo(valore);
    if (s.length < RICORDO_DA) return oscura(valore);
    const visto = RICORDATI.get(s);
    if (visto !== undefined) {
      RICORDATI.delete(s);
      RICORDATI.set(s, visto);
      return visto === s ? valore : visto;
    }
    const fuori = oscura(valore);
    const t = fuori === valore ? s : fuori;
    const peso = s.length + (t === s ? 0 : t.length);
    if (peso <= RICORDO_TETTO) {
      for (const [k, v] of RICORDATI) {
        if (ricordoUsato + peso <= RICORDO_TETTO) break;
        RICORDATI.delete(k);
        ricordoUsato -= k.length + (v === k ? 0 : v.length);
      }
      RICORDATI.set(s, t);
      ricordoUsato += peso;
    }
    return fuori;
  }
  function oscura(valore) {
    const s = global.SN_GUARDIANO_STATICO.composto(testo(valore));
    const trovati = trova(s);
    if (!trovati.length) return valore;
    const alSuoPosto = (x) => x.regola === 'password' && Number.isInteger(x.inizio) && SENZA_FORMA(String(x.valore));
    const ovunque = new Set(trovati.filter((x) => !alSuoPosto(x)).map((x) => String(x.valore)));
    const posti = trovati.filter((x) => alSuoPosto(x) && !ovunque.has(String(x.valore)))
      .sort((a, b) => b.inizio - a.inizio);
    let t = s;
    let fine = Infinity;
    for (const x of posti) {
      const v = String(x.valore);
      if (x.inizio + v.length > fine || s.slice(x.inizio, x.inizio + v.length) !== v) continue;
      t = t.slice(0, x.inizio) + SEGNAPOSTO + t.slice(x.inizio + v.length);
      fine = x.inizio;
    }
    // L'ordine è quello della copia col solo \n (trova): un \r in più non fa passare un valore davanti a un altro.
    const lungo = (v) => v.length - (v.match(/\r\n/g) || []).length;
    const valori = [...ovunque].sort((a, b) => lungo(b) - lungo(a));
    for (const v of valori) {
      const forma = formaDelValore(v);
      // Il valore si toglie come parola intera, maiuscole o no: «casa» non spezza «casalinga», «Casa77» copre «CASA77».
      // Una lettera cinese o giapponese attaccata non è della stessa parola (FINE_VALORE), e nemmeno uno spazio
      // codificato, anche due volte («%20Mela!Verde77», «%2520Mela»: codificatiNellIndirizzo).
      // Il confine davanti si guarda dopo il valore, all'indietro: messo in testa si provava a ogni posto del testo, e
      // un file di codice con centinaia di valori costava secondi (#2678.43).
      const confine = /^[\p{L}\p{N}]/u.test(v) ? `(?<=(?:(?<=%(?:25){0,2}[0-9A-Fa-f]{2})|(?<!(?![${NON_LATINI.FINE_VALORE}])[\\p{L}\\p{N}]))${forma})` : '';
      const fine = /[\p{L}\p{N}]$/u.test(v) ? `(?![\\p{L}\\p{N}](?<![${NON_LATINI.FINE_VALORE}]))` : '';
      // Un valore lunghissimo non entra in un'espressione regolare: si toglie com'è, senza confini.
      try { t = t.replace(new RegExp(`${forma}${confine}${fine}`, 'giu'), SEGNAPOSTO); } catch (_) { t = t.split(v).join(SEGNAPOSTO); }
    }
    return t;
  }

  // Ogni stringa di un messaggio (anche annidata), tranne le foto: lo stesso oggetto se non c'è niente da togliere.
  // `perTesto` al posto di oscura: il cancello raccoglie le stringhe e le fa oscurare nel suo thread (pavimentoIsolato.js).
  function oscuraTutto(valore, perTesto = oscura) {
    const giro = (v, n) => {
      if (typeof v === 'string') return perTesto(v);
      if (n > 12 || !v || typeof v !== 'object') return v;
      let cambiato = false;
      const o = Array.isArray(v) ? [] : {};
      for (const k of Object.keys(v)) {
        const x = giro(v[k], n + 1);
        if (x !== v[k]) cambiato = true;
        o[k] = x;
      }
      return cambiato ? o : v;
    };
    return giro(valore, 0);
  }

  // rispostaSotto: il messaggio che risponde a chi chiede il codice, anche per il correttore (riservatiNelTesto.js).
  // ETICHETTE, NOMI_CVV e CVV_ALTRE_LINGUE: il testo delle regole dei nomi della password e del CVV, per i campi dei
  // moduli (campiSegreti.js); NOMI_DEL_PIN per i segreti detti dall'utente che non devono uscire in un indirizzo
  // (urlExfil.js); SPIEGA, le parole che spiegano la password, per il correttore, con titoloDeiPassi e requisitoDiTabella.
  // puoDireUnRiservato per la sua prova. numeroDAltro: fra il nome del codice e un numero un'altra frase parla d'altro,
  // per segretiDetti (urlExfil.js).
  const SPIEGA = {
    inizio: INIZIO_SPIEGAZIONE, misura: MISURA, tempo: TEMPO, descrive: DESCRIVE, nonValore: NON_VALORE, stato: STATO, discorso: STATO_NEL_DISCORSO,
    numero: NUMERO, interruttore: INTERRUTTORE, proprieta: PROPRIETA, codice: CODICE_SORGENTE, chiave: PAROLA_CHIAVE_SOLA,
    tipo: NOME_DI_TIPO, titoloDiRequisito: global.SN_SPIEGA_PASSWORD.titoloDiRequisito,
  };
  global.SN_PAVIMENTO = {
    SEGNAPOSTO, trova, oscura, oscuraRicordata, oscuraTutto, interiFraVirgolette, puoDireUnRiservato, SPIEGA, ETICHETTE: ETICHETTA_NUDA, NOMI_CVV, CVV_ALTRE_LINGUE, NOMI_DEL_PIN,
    paroleDaRiconoscere, imparaNomiComuni, numeroDAltro: chiusoPrima, rispostaSotto, NOME_DEL_TITOLO, titoloDeiPassi, requisitoDiTabella,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_PAVIMENTO;
})(typeof globalThis !== 'undefined' ? globalThis : self);
