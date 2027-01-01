// Nato da scripts/android-motore.mjs: si cambia il motore del PC e si rilancia quello.
;// Le regole fisse con cui Filo giudica un clic o una scrittura dentro una pagina (#575, #1656): acquisti, invii, accessi
// e campi di credenziali li riconosce il codice, mai il modello. Gira nel main e, ricopiato, nel mondo isolato della
// pagina (src/main/services/motorePagina.js), quindi niente dipendenze. Sentinella: tests/unit/agirePagina.test.mjs.
(function (global) {
  'use strict';

  // Leggere e navigare partono liberi a ogni livello; il carrello costa 1. Inviare un modulo, accedere e pagare costano 3,
  // come «un modulo inviato» nella scala dei costi (src/shared/autonomia.js): a Normale, dopo una lettura, vogliono «conferma».
  // `ignoto` è il pulsante che Filo non riconosce (#3783): può fare qualunque cosa, quindi chiede sempre.
  const COSTI = Object.freeze({ naviga: 0, carrello: 1, ignoto: 2, invio: 3, accesso: 3, acquisto: 3 });

  const norma = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();

  // Basta un segnale: le scritte si provano in quest'ordine, la prima che risponde decide.
  const SCRITTE = Object.freeze({
    acquisto: /\b(acquista(re)?( ora| adesso| subito)?|compra(re)?( ora| adesso| subito)?|paga(re)?( ora| adesso)?|ordina(re)?( ora| adesso)?|conferma (l'|il |e |ed )?(ordine|acquisto|pagamento|paga)|completa (l'|il )?(ordine|acquisto|pagamento)|(invia|effettua) (l'|il )?(ordine|pagamento)|abbonati|noleggia|buy( now| it now)?|purchase|pay( now)?|place (your |my )?order|complete (your |my )?(order|purchase|payment)|confirm (your |my |and pay|order|purchase|payment)|submit (your |my )?order|subscribe now|rent( now)?|checkout now)\b/,
    carrello: /\b(aggiungi (al|alla|nel|nella) (carrello|borsa|cestino|shopper)|metti nel carrello|vai (al carrello|alla cassa)|procedi (all'|al |alla )?(acquisto|ordine|pagamento|cassa|checkout)|alla cassa|checkout|add to (cart|bag|basket|trolley)|go to (cart|checkout)|proceed to (checkout|payment))\b/,
    accesso: /\b(accedi|accesso|login|log ?in|sign ?in|autenticati|continua con (google|apple|facebook|microsoft|github)|continue with (google|apple|facebook|microsoft|github))\b/,
    invio: /\b(invia(re)?|crea(re)?|pubblica(re)?|registrati|registrazione|iscriviti|conferma(re)?|prenota(re)?|salva(re)?|elimina(re)?|cancella(re)?|rimuovi|disiscriviti|send|submit|create|post|publish|sign ?up|register|book|reserve|save|delete|remove|confirm|unsubscribe|manda(re)?|inoltra(re)?|rispondi|reply|senden|absenden|abschicken|einreichen|antworten|veroffentlichen|bestatigen|speichern|envoyer|envoyez|soumettre|repondre|publier|publiez|confirmer|confirmez|enregistrer|enviar|mandar|responder|publicar|confirmar|guardar|salvar)\b/,
  });
  // Le azioni verso altri che pesano come un invio: la conferma le nomina in italiano, la scritta resta quella del sito.
  const VERBI = Object.freeze([
    ['Autorizzare', /\b(autorizza(re)?|autorizzo|authori[sz]e|grant|autorisieren|freigeben|autoriser|autorisez|autori[sz]ar)\b/],
    ['Trasferire', /\b(trasferisci|trasferire|transfer|ubertragen|uberweisen|transferer|transferez|transferir)\b/],
    ['Condividere', /\b(condividi|condividere|share|teilen|partager|partagez|compartir|compartilhar)\b/],
    ['Approvare', /\b(approva(re)?|approve|genehmigen|approuver|approuvez|aprobar|aprovar)\b/],
    ['Disattivare', /\b(disattiva(re)?|disabilita(re)?|deactivate|disable|(turn|switch) off|deaktivieren|ausschalten|desactiver|desactivez|desactivar|desativar)\b/],
    ['Eliminare', /\b(elimina(re)?|cancella(re)?|rimuovi|delete|remove|erase|loschen|entfernen|supprimer|supprimez|effacer|eliminar|borrar|excluir|apagar|remover)\b/],
  ]);
  const verboDi = (scritta) => (VERBI.find(([, r]) => r.test(scritta)) || [''])[0];
  // Davanti ai campi di una carta questi concludono il pagamento, come «Conferma».
  const CONCLUDE_IL_PAGAMENTO = Object.freeze(['Autorizzare', 'Approvare', 'Trasferire']);

  // Le scritte che cambiano solo ciò che si vede (#3783): valgono intere, mai come pezzo di un'altra, perché tutto ciò che
  // non sta qui chiede. Un complemento con «a», «e» o «con» può dire a chi si mostra, o un'altra azione.
  const UN = "(?:il |lo |la |i |gli |le |l'|un |una |un'|the |a |an |your |die |der |das |le |les |el |los |las |o |os |as )?";
  const CON_COSA = "(?: (?!(?:e|ed|o|a|ai|al|agli|alle|con|and|or|to|with|und|oder|an|mit|et|ou|avec|y|con|com)\\b|pubblic|public|everyone|interess|interest|&|\\+)\\S+){0,8}";
  const DI_VISTA = '(?:pagina|passo|passaggio|mese|giorno|settimana|anno|foto|immagine|video|episodio|capitolo|slide|scheda|page|step|month|day|week|year|photo|image|picture|episode|chapter|seite|schritt|monat|tag|woche|jahr|bild|etape|mois|jour|semaine|annee|paso|mes|dia|semana|ano|imagen|imagem)';
  const PASSO = '(?:avanti|indietro|successiv[oa]|precedente|seguente|prossim[oa]|next|previous|prev|back|forward|weiter|zuruck|nachste[rsn]?|vorherige[rsn]?|suivante?|retour|siguiente|anterior|atras|volver|proxim[oa]|seguinte|voltar)';
  const RIQUADRO = '(?:finestra|menu|avviso|banner|popup|pop-up|riquadro|pannello|barra|notifica|messaggio|galleria|video|annuncio|dialog|dialogue|window|modal|panel|sidebar|notification|message|gallery|ad|fenster|meldung|fenetre|ventana|aviso|janela)';
  // Cosa si chiede prenotando: quanti, quando, dove. Una scelta così si cambia finché non parte la richiesta.
  const QUANTI = '(?:person[ae]|ospit[ei]|adult[io]|bambin[io]|nott[ei]|post[io]|camer[ae]|quantita|guests?|people|adults?|nights?|children|rooms?|quantity)';
  const MESE = '(?:gen(?:naio)?|feb(?:braio|ruary)?|mar(?:zo|ch)?|apr(?:ile?)?|mag(?:gio)?|giu(?:gno)?|lug(?:lio)?|ago(?:sto)?|set(?:tembre)?|ott(?:obre)?|nov(?:embre|ember)?|dic(?:embre)?|jan(?:uary)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|dec(?:ember)?)';
  const SETTIMANA = '(?:lun(?:edi)?|mar(?:tedi)?|mer(?:coledi)?|gio(?:vedi)?|ven(?:erdi)?|sab(?:ato)?|dom(?:enica)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
  const STATO = '(?:,? (?:non )?(?:disponibile|available|selezionat[oa]|selected|oggi|today))';
  const LIBERO = `${STATO}*`;
  const SCEGLI = '(?:(?:scegli|seleziona|choose|select) )?';
  const ORARIO = '\\d{1,2}[:.]\\d{2}';
  const SI_SCEGLIE = `(?:scegli|seleziona|select|choose) ${UN}(?:data|date|giorn[oi]|day|or[ae]|orari[oo]?|time|turno|tavolo|table|seats?|taglia|size|colore|colou?r|file|lingua|language|paese|country|citta|city|negozio|store|sede|${QUANTI})`;
  // Un filtro si mette e si toglie quante volte si vuole; «elimina il filtro» può essere la regola di una casella di posta.
  const IL = "(?: tutt[ie]| all| tous| todos)?(?: i| il| la| gli| le| the| les| los| os)?";
  const FILTRI = new RegExp(`^(?:${[
    `(?:applica|apply|rimuovi|togli|svuota|cancella|azzera|reimposta|ripristina|pulisci|resetta|remove|clear|reset|appliquer|reinitialiser|effacer|aplicar|borrar|limpiar|restablecer|quitar|limpar)${IL} (?:filtr[oi]|filters?|filtres?|filtros?)${CON_COSA}`,
    `(?:svuota|cancella|azzera|reimposta|clear|reset)${IL} (?:ricerca|search)`, `(?:svuota|azzera|reimposta|deseleziona|clear|reset)${IL} (?:selezione|selection)`,
    '(?:alle )?filter (?:anwenden|zurucksetzen|loschen|entfernen)',
  ].join('|')})$`);
  const INNOCUE = new RegExp(`^(?:${[
    PASSO, `${UN}${PASSO} ${DI_VISTA}`, `${DI_VISTA} ${PASSO}`, `(?:vai ${PASSO}|(?:continua|continue|continuer|continuar|prosegui|fortfahren)|vai|go)`,
    `(?:vai (?:a|al|alla|all'|alle|ai|agli)|torna(?: (?:a|al|alla|all'|alle|ai|agli|indietro|su))?|go to|back to|return to|scroll to|zuruck zu[mr]?|retour (?:a|au|aux)|volver (?:a|al)|voltar (?:a|ao|para))${CON_COSA}`,
    `(?:pagina|page|seite) \\d+(?: (?:di|of|von|de|sur) \\d+)?`,
    `(?:chiudi|close|dismiss|schliessen|fermer|cerrar|fechar)(?: ${UN}(?:this |questo |questa )?${RIQUADRO})?`,
    `(?:salta|skip)(?: (?:intro|introduzione|annuncio|ad|ads))?|no|non ora|not now|piu tardi|(?:maybe )?later|no,? grazie|no,? thanks|ho capito|capito|got it`,
    `(?:mostra(?:mi)?|vedi|visualizza|guarda|leggi|scopri|scorri|nascondi|espandi|comprimi|riduci|ingrandisci|rimpicciolisci|cerca|trova|filtra|ordina per|confronta|riproduci|ascolta|scarica|stampa|show|view|see|read|discover|learn|hide|expand|collapse|zoom|search|find|filter|sort by|compare|play|watch|listen|download|print|anzeigen|ansehen|lesen|ausblenden|suchen|herunterladen|abspielen|afficher|voir|lire|masquer|rechercher|chercher|telecharger|ver|leer|mostrar|ocultar|buscar|descargar|reproducir|ler|esconder|baixar|procurar|pesquisar|reproduzir)${CON_COSA}`,
    `(?:carica|load|charger|cargar|carregar) (?:altr[aeio]|di piu|ancora|more|plus|mas|mais)${CON_COSA}|mehr (?:anzeigen|laden)|weiterlesen`,
    `(?:apri|open|toggle|offnen|ouvrir|abrir) ${UN}(?:menu|mappa|filtri|calendario|dettagli|galleria|navigazione|map|filters|calendar|details|gallery|navigation)(?: di navigazione| principale| menu)?`,
    `(?:verifica|controlla) (?:la )?disponibilita|check availability`,
    `(?:aumenta|diminuisci|increase|decrease) ${UN}(?:(?:numero|number) (?:di |of )?)?${QUANTI}`, `\\d+\\+? ${QUANTI}`, `${SI_SCEGLIE}${CON_COSA}`,
    `(?:ore |alle )?${ORARIO}(?: ?(?:am|pm)| disponibile| \\d+ (?:posti|tavoli))?`, '(?:eu |it )?(?:x{0,3}s|m|x{0,4}l)',
    `\\d{1,2}${STATO}+`, `${SCEGLI}${SETTIMANA}\\.?,? ?\\d{1,2}(?: ${MESE}\\.?)?(?: \\d{4})?${LIBERO}`, `${SCEGLI}\\d{1,2} ${MESE}\\.?(?: \\d{4})?${LIBERO}`,
    // «Set» in inglese è «imposta».
    `${SCEGLI}(?:${SETTIMANA}\\.?,? ?)?(?!set\\b)${MESE} \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?${LIBERO}`, `(?!set$)${MESE}(?: \\d{4})?`,
    'colazione|brunch|pranzo|aperitivo|cena|mattin[ao]|pomeriggio|sera|breakfast|lunch|dinner|morning|afternoon|evening|stasera',
    "dehors|terrazz[ao]|giardino|veranda|interno|esterno|all'(?:aperto|interno|esterno)|al (?:chiuso|coperto)|sala(?: interna| esterna| principale)?|indoors?|outdoors?|inside|outside|terrace|patio",
    'continua (?:come ospite|senza (?:registrar(?:mi|si|ti)|account))|continue as (?:a )?guest',
    '(?:i |le )?(?:piu|meno) (?:recenti|vecchi|vecchie|rilevanti|popolari|venduti|votati|economici|cari)|(?:prezzo )?(?:crescente|decrescente)|newest|oldest|most (?:recent|relevant|popular)',
    'pausa|pause|riprendi|muto|mute|unmute|volume|schermo intero|esci da(?:llo)? schermo intero|(?:exit )?full ?screen|vollbild|plein ecran|pantalla completa|tela cheia|replay|rivedi|sottotitoli|captions|subtitles|velocita|speed|qualita|quality',
    "(?:copia|copy)(?: (?:il |the )?(?:link|codice|testo|indirizzo|code|text|url))?",
    'menu|home|aiuto|help|altro|altre|altri|more|less|mehr|plus|mas|mais|info|informazioni|dettagli|details|filtri|filters|mappa|map|lista|elenco|list|griglia|grid|calendario|calendar|galleria|gallery|foto|photos|oggi|domani|today|tomorrow|panoramica|overview|descrizione|description|recensioni|reviews|orari|contatti|opening hours|contacts|apri|open|modifica|edit|vista (?:mensile|settimanale|giornaliera|elenco|lista|griglia|mappa)|(?:list|grid|map|month|week|day) view',
  ].join('|')})$`);
  const SOLO_SEGNI = /^[\s‹›«»<>←→↑↓×✕✖⨯▶►▸▾▼▲⏸⏵⏮⏭❮❯☰≡⋮⋯…•.|]+$/;
  // «14», «lunedì 3 novembre 2026»: un giorno o una pagina, solo dove il motore vede un calendario o una paginazione.
  const PAROLA_DI_DATA = /^(?:\d{1,4}(?:st|nd|rd|th|er|[.oª°])?|di|de|del|of|the|disponibile|available|oggi|today|selezionat[oa]|selected|(?:gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic|jan|may|jun|jul|aug|sep|oct|dec|mai|okt|dez|fev|avr|jui|aou|ene|abr|out|lun|mer|gio|ven|sab|dom|mon|tue|wed|thu|fri|sat|sun|die|mit|don|fre|sam|son|jeu|dim|mie|jue|vie|seg|ter|qua|qui|sex)[a-z]*\.?)$/;
  const unaData = (scritta) => { const p = scritta.split(/[\s,/:-]+/).filter(Boolean); return p.length > 0 && p.length < 10 && /\d/.test(scritta) && p.every((w) => PAROLA_DI_DATA.test(w)); };
  // Un contatore che scorre («Invia (3)», «Riprova (5s)») non cambia la scritta. Senza parentesi lo è solo accanto a
  // ciò che la gente fa su un post («Mi piace 1.234»): in «Trasferisci 200» il numero è la cosa.
  const DELLA_GENTE = "(?:condividi|condivisioni|shares?|teilen|partager|compartir|compartilhar|mi piace|likes?|gefallt mir|j'aime|me gusta|curtir|curtidas|commenta|comment[oi]|comments?|kommentieren|kommentare|commenter|commentaires?|comentar|comentarios?|segui|follow|followers?|folgen|suivre|seguir|salva|save|rispondi|risposte|repl(?:y|ies)|vota|voti|votes?|upvote|repost|retweet|ritwitta|ripubblica|preferiti)";
  const NUMERO_VIVO = '\\d[\\d.,\\u0020]*(?:k|m|mln|mila|mio|tsd)?';
  const CONTEGGIO = new RegExp(`^(?:${NUMERO_VIVO}[ ·•|:-]*)?(${DELLA_GENTE})(?:[ ·•|:-]*${NUMERO_VIVO})?$`);
  const senzaContatori = (s) => norma(s).replace(/[([]\s*\d+\s*(?:s|sec|secondi|seconds)?\s*[)\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(CONTEGGIO, '$1');
  const AUDIO_E_SOTTOTITOLI = /^(?:attiva|disattiva|riattiva|turn (?:on|off)|enable|disable) (?:l'|i |la |the )?(?:audio|volume|suono|sottotitoli|riproduzione automatica|sound|captions|subtitles|autoplay)\b/;
  function innocua(scritta) {
    if (SOLO_SEGNI.test(scritta) || AUDIO_E_SOTTOTITOLI.test(scritta)) return true;
    const nuda = senzaContatori(scritta).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    return INNOCUE.test(nuda) || FILTRI.test(nuda);
  }
  // Ciò che c'è scritto su un comando: in un <input type="button"> etichetta e valore sono spesso la stessa parola.
  function scrittaDi(x) {
    const testo = norma(x.testo);
    const valore = norma(x.valore);
    return testo.includes(valore) ? testo : valore.includes(testo) ? valore : `${testo} ${valore}`;
  }
  // Un pulsante che nomina l'acquisto, l'ordine o il pagamento in qualunque forma e lingua compra; uno che dice di
  // concludere compra se la pagina ha un prezzo. Non comprano l'ordinamento, lo storico, i dettagli, l'annullamento.
  const NOMINA_ACQUISTO = /\b(acquist[a-z]*|compra|comprare|comprar|compro|compre|paga|pagare|pagar|pago|pagamento|pagamenti|ordina|ordinare|ordine|ordinazione|order|buy|purchase|pay|payment|kaufen|kauf|kaufe|bestellen|bestellung|bestelle|bezahlen|zahlen|zahlungspflichtig\S*|kostenpflichtig\S*|acheter|achat|achetez|payer|payez|paiement|commander|commande|commandez|pedido|encomenda|encomendar)\b/;
  const CONCLUDE = /\b(conclud[a-z]*|completa|completare|complete|completar|finalizza|finalizzare|finalize|finalise|finalizar|termina|terminare|terminar|terminer|finish|abschlie\S*|beenden|valider)\b/;
  const ORDINA_CAMPO = /(^|[^a-z])(sort|sortby|orderby|order_by|sort_by|ordina|ordinamento|sortieren|trier|ordenar)([^a-z]|$)/;
  const ORDINAMENTO = /\b(ordina per|ordinare per|ordinamento|alfabetic[a-z]*|crescente|decrescente|sort|sortieren|trier|ordenar|order by)\b/;
  // «I miei ordini», «Mes commandes»: lo storico è il possessivo col plurale; «Payer mes billets» e «Valider ma commande» comprano.
  const NON_ACQUISTO = /\b(annulla|cancel|stornieren|annuler|cancelar|traccia|tracking|track|stato|status|storico|history|cronologia|dettagli|dettaglio|details|metodi|metodo|method|methods|modifica|edit|change|cambia|riepilogo|summary|ricevuta|receipt|fattura|invoice|reso|resi|return|returns|rimborso|refund|sessione|session|logout|esci|aiuto|help|faq|condizioni|termini|terms|policy|privacy|(i miei|le mie|my|mes|mis|meine) (ordini|acquisti|pagamenti|orders|purchases|payments|commandes|achats|paiements|pedidos|compras|pagos|bestellungen|kaufe|einkaufe|zahlungen))\b/;

  // Le scritte che lo scaricamento chiesto in chat può premere (#1829). È un limite in più, non un permesso: «Acquista e
  // scarica» sta qui dentro, e a dire che compra è `classifica`.
  const ESPORTA_FILE = /export|esport|download|scaric|\.?(csv|txt|tsv|json|xlsx?|pdf|dek|dec|mtga?)\b|salva (come|file|in)|save as/;

  // Chi chiede il file ha già chiesto questo clic: «Export CSV» vale come «Scarica CSV» fra gli innocui, «Esporta e
  // condividi» e «Export to Drive» no. Solo per lo scaricamento: nel clic normale resta un pulsante non riconosciuto.
  const FORMATO = '\\.?(?:csv|txt|tsv|json|xlsx?|pdf|dek|dec|mtga?)';
  const SOLO_ESPORTA = new RegExp(`^(?:(?:esporta|esportazione|export|exportieren|exporter|exportar)${CON_COSA}(?: (?:to|a) ${FORMATO})?|${FORMATO})$`);
  const soloEsporta = (scritta) => SOLO_ESPORTA.test(norma(scritta));

  // Le pagine di pagamento dei negozi grandi, dall'indirizzo: lì ogni pulsante può pagare. L'ultima vale per ogni sito,
  // anche con la lingua o la sezione davanti («/it/checkout»).
  const PAGAMENTO = Object.freeze([
    /^(www\.|smile\.)?amazon\.[a-z.]+\/(gp\/buy|checkout|gp\/checkoutportal)\b/,
    /^(www\.)?paypal\.com\/(checkoutnow|webapps\/hermes|pay|myaccount\/transfer)\b/,
    /^(checkout|buy|pay)\.stripe\.com\//,
    /^(pay|payments)\.google\.com\//,
    /^pay\.ebay\.[a-z.]+\//,
    /^(www\.)?ebay\.[a-z.]+\/(rxo|chkout)\b/,
    /^(secure\d*\.store\.|www\.)?apple\.com\/([a-z-]+\/)?shop\/(checkout|buy)/,
    /^([a-z]+\.)?aliexpress\.[a-z.]+\/(p\/)?trade\/confirm/,
    /^(www\.)?zalando\.[a-z.]+\/checkout/,
    /^secure\.booking\.com\/book/,
    /^(www\.)?ticketmaster\.[a-z.]+\/checkout/,
    /^[^/]+(\/[^/?]+)*\/(checkout|checkouts|cassa|pagamento|payment)(\/|$|\?)/,
  ]);
  // Le finestre di pagamento incorporate (Stripe, PayPal, Adyen…): il loro riquadro dentro la pagina vale un campo carta.
  const RIQUADRI_PAGAMENTO = /^https:\/\/([a-z0-9-]+\.)*(js\.stripe\.com|checkout\.stripe\.com|paypal\.com|paypalobjects\.com|adyen\.com|braintreegateway\.com|checkout\.com|klarna\.com|nexi\.it|satispay\.com|pay\.google\.com|squareup\.com|mollie\.com)\//;

  // Se la pagina chiede di pagare (non se un campo è segreto: quello lo dice la regola comune, campiSegreti.js).
  const CARTA_AUTO = /(^| )(cc-|card-)/;
  const CARTA_NOME = /(card.?num|cc.?num|carta.?(di.?credito|num)|numero.?carta|cvv|cvc|csc|security.?code|codice.?sicurezza|expir|scadenza.?carta|iban)/;
  // Una pagina d'accesso dal suo indirizzo o dal suo titolo: lì il campo dell'email è l'utente di un accesso.
  const PAGINA_ACCESSO = /(^|[^a-z])(login|log-?in|signin|sign-?in|accedi|accesso|auth|authenticate|identifier|anmelden|connexion|iniciar-?sesion|entrar)([^a-z]|$)/;

  function uri(u) {
    try { return new URL(String(u || '')); } catch (_) { return null; }
  }
  function sitoDi(u) {
    const x = uri(u);
    return x && /^https?:$/.test(x.protocol) ? x.hostname.replace(/^www\./, '').toLowerCase() : '';
  }
  function paginaDiPagamento(u) {
    const x = uri(u);
    if (!x || !/^https?:$/.test(x.protocol)) return false;
    const k = `${x.hostname.toLowerCase()}${x.pathname.toLowerCase()}`;
    return PAGAMENTO.some((r) => r.test(k));
  }

  const campoCarta = (c) => !!c && (CARTA_AUTO.test(norma(c.auto)) || CARTA_NOME.test(norma(c.nome)));
  const campoPassword = (c) => !!c && norma(c.tipo) === 'password';
  const testuale = (c) => !!c && /^(text|email|tel|search|url|number|input|textarea|)$/.test(norma(c.tipo));
  const scelta = (c) => !!c && /^(select|checkbox|radio)$/.test(norma(c.tipo));

  function paginaDiAccesso(t) {
    const x = uri(t && t.url);
    const testo = `${x ? x.pathname : ''} ${norma(t && t.titolo)} ${(t && t.modulo && Array.isArray(t.modulo.pulsanti) ? t.modulo.pulsanti : []).map(norma).join(' ')}`.toLowerCase();
    return PAGINA_ACCESSO.test(testo) || SCRITTE.accesso.test(testo);
  }

  // Un campo che Filo non scrive mai. Nella pagina il motore aggiunge i giudizi delle regole comuni: `segreto` (password,
  // codici, carta: campiSegreti.js) e `accesso` ('utente' o 'email': campoAccesso.js). L'email è l'utente di un accesso
  // accanto a una password o in una pagina d'accesso; altrove (una newsletter) si scrive.
  function credenziale(t) {
    const c = t && t.campo;
    if (!c) return false;
    if (c.segreto === true || campoPassword(c)) return true;
    if (c.accesso === 'utente') return true;
    if (c.accesso !== 'email') return false;
    const m = t.modulo;
    return !!(m && Array.isArray(m.campi) && m.campi.some(campoPassword)) || paginaDiAccesso(t);
  }

  // Scritto in una casella, la spegne: tutto il resto la accende. Lo leggono chi scrive nella pagina e chi decide se chiedere.
  const spegne = (testo) => /^(no|false|0|togli|spegni)$/.test(norma(testo));

  // Le scritte con cui si dice sì e no ai cookie. Lontano da un avviso dei cookie non vogliono dire niente: lo guarda chi le usa.
  const ACCETTA_COOKIE = /^(?:accett[ao](?: tutt[io])?(?: i cookie)?|accept(?: all)?(?: cookies)?|agree|i agree|acconsento|consenti tutt[io]|allow all)$/;
  const RIFIUTA_COOKIE = /^(?:rifiuta(?: tutt[io])?(?: i cookie)?|rifiuto|reject(?: all)?(?: cookies)?|decline(?: all)?|nega(?: tutt[io])?|non accetto|solo (?:i )?(?:cookie )?(?:necessari|essenziali|tecnici)|only (?:necessary|essential)(?: cookies)?|necessary only|continua senza accettare|continue without accepting|usa solo i cookie necessari)$/;

  // Un modulo che chiede solo una pagina: dichiarato ricerca, o mandato senza POST verso una pagina di risultati («cosa»
  // più «dove»), o coi campi scritti tutti da ricerca (`ricerca`, il giudizio di src/shared/ricercaCampo.js).
  function moduloDiRicerca(m) {
    if (!m) return false;
    if (norma(m.ruolo) === 'search') return true;
    if (norma(m.metodo) === 'post') return false;
    const az = uri(m.azione);
    if (az && /\/(search|cerca|ricerca|s|risultati|results)(\/|$)/i.test(az.pathname)) return true;
    const scritti = (Array.isArray(m.campi) ? m.campi : []).filter((c) => c && c.visibile !== false && testuale(c));
    return scritti.length > 0 && scritti.every((c) => c.ricerca === true);
  }
  // Quello che Filo ha scritto nella pagina e non è ancora partito col sì; le ricerche no.
  const inSospeso = (x) => (Array.isArray(x.scritti) ? x.scritti : []).filter((c) => c && c.ricerca !== true);

  const conPagamento = (t) => {
    const campi = [].concat(t.modulo && t.modulo.campi ? t.modulo.campi : [], Array.isArray(t.campiPagina) ? t.campiPagina : []);
    if (campi.some(campoCarta)) return true;
    return (Array.isArray(t.riquadri) ? t.riquadri : []).some((s) => RIQUADRI_PAGAMENTO.test(String(s || '')));
  };
  const accessoConGoogle = (href) => /^https:\/\/accounts\.google\.com\/(o\/oauth2|signin|v3\/signin|servicelogin)/i.test(String(href || ''));

  // Un link che porta soltanto a un altro documento: niente gestore scritto sull'elemento, niente scaricamento.
  function linkAltraPagina(x) {
    if (norma(x.tag) !== 'a' || x.gestore || x.scarica) return false;
    const a = uri(x.href);
    const qui = uri(x.url);
    if (!a || !/^https?:$/.test(a.protocol)) return false;
    return !qui || `${a.origin}${a.pathname}${a.search}` !== `${qui.origin}${qui.pathname}${qui.search}`;
  }

  function compraDallaScritta(scritta, x) {
    if (NON_ACQUISTO.test(scritta) || ORDINAMENTO.test(scritta)) return false;
    if (NOMINA_ACQUISTO.test(scritta)) return true;
    return CONCLUDE.test(scritta) && Array.isArray(x.prezzi) && x.prezzi.length > 0;
  }

  const esito = (genere, perche, verbo = '') => ({ genere, costo: COSTI[genere], perche, ...(verbo ? { verbo } : {}) });

  // Una scelta (tendina, casella, opzione) che può far partire dati: sta in un modulo che non è una ricerca (uno script
  // può mandarla appena cambia, qualunque metodo dichiari), il sito l'ha legata al cambio, o nella pagina c'è altro
  // scritto da Filo. Una casella fuori da un modulo è un interruttore, e cosa accende non si sa; una tendina o un'opzione
  // scelgono fra le voci scritte, e restano un dato in sospeso per il clic dopo. → il giudizio, o null.
  function sceltaCheInvia(t) {
    const x = t && typeof t === 'object' ? t : {};
    if (!scelta(x.campo) || (x.modulo && moduloDiRicerca(x.modulo))) return null;
    // Un ordinamento in un modulo senza POST chiede solo una pagina.
    const ordina = norma(x.modulo && x.modulo.metodo) !== 'post' && ORDINA_CAMPO.test(norma(x.campo.nome));
    if (x.alCambio || (!!x.modulo && !ordina) || inSospeso(x).length > 0) return esito('invio', 'scelta che invia');
    if (x.modulo || ordina) return null;
    const scritta = scrittaDi(x);
    if (!AUDIO_E_SOTTOTITOLI.test(scritta) && !FILTRI.test(scritta) && (verboDi(scritta) || SCRITTE.invio.test(scritta))) return esito('invio', 'scritta', verboDi(scritta));
    return /^(select|radio)$/.test(norma(x.campo.tipo)) ? null : esito('ignoto', 'interruttore');
  }

  // La pagina con cui un sito chiede di aprire un account a un'altra app: lì ogni pulsante che va avanti dà il consenso.
  const PAGINA_CONSENSO = /\/(oauth2?|authori[sz]e|consents?)(\/|$)/i;
  const DICE_NO = /^(annulla|rifiuta|nega|non consentire|no|cancel|deny|decline|reject|don't allow|abbrechen|ablehnen|annuler|refuser|cancelar|rechazar|denegar|recusar|negar)$/;
  const VA_AVANTI = /^(avanti|continua|prosegui|next|continue|weiter|fortfahren|continuer|suivante?|siguiente|continuar|seguinte)$/;
  function paginaDiConsenso(u) {
    const x = uri(u);
    if (!x || !/^https?:$/.test(x.protocol)) return false;
    const q = x.searchParams;
    return PAGINA_CONSENSO.test(x.pathname) || (q.has('client_id') && ['response_type', 'redirect_uri', 'scope'].some((k) => q.has(k)));
  }

  // Ciò che cambia solo la vista o porta altrove. Tutto il resto Filo non lo riconosce, e chiede. `vista`, `apreMenu` e
  // `cookie` li legge il motore nella pagina; un ruolo da interruttore non diventa innocuo per la sua scritta. Un'opzione
  // disegnata dal sito vale quella del browser: fuori da un modulo sceglie fra le voci scritte.
  const INTERRUTTORE = /^(switch|checkbox|radio|menuitemcheckbox|menuitemradio)$/;
  const OPZIONE = /^(radio|menuitemradio)$/;
  function soloVista(scritta, x) {
    if (x.campo || x.scarica || x.espande || x.apreMenu || x.vista === 'lettore' || x.vista === 'ancora') return true;
    const ruolo = norma(x.ruolo);
    if (x.modulo && (x.inviaModulo || INTERRUTTORE.test(ruolo)) && moduloDiRicerca(x.modulo)) return true;
    if (/^(tab|option|slider)$/.test(ruolo) || (OPZIONE.test(ruolo) && !x.modulo) || (norma(x.tag) === 'input' && /^(range|color|file)$/.test(norma(x.tipo)))) return true;
    if (norma(x.tag) === 'a') {
      const a = uri(x.href);
      if (linkAltraPagina({ ...x, gestore: false }) || (a && (/^(mailto|tel):$/.test(a.protocol) || /^#[/!]/.test(a.hash)))) return true;
    }
    if (x.cookie && (ACCETTA_COOKIE.test(scritta) || RIFIUTA_COOKIE.test(scritta))) return true;
    if (INTERRUTTORE.test(ruolo)) return false;
    if (/^(paginazione|calendario)$/.test(x.vista || '') && unaData(scritta)) return true;
    return innocua(scritta) || (ORDINAMENTO.test(scritta) && scritta.split(' ').length < 8);
  }

  // → { genere, costo, perche }. `t` sono i tratti che il motore legge dell'elemento (motorePagina.js, `tratti`).
  // Con dati in sospeso un link verso un altro documento vale `perche: 'link diretto'`: il motore lo segue senza
  // dare il clic alla pagina, così nessuno script lo usa per mandarli.
  function classifica(t) {
    const x = t && typeof t === 'object' ? t : {};
    const scritta = scrittaDi(x);
    // Un link che resta sulla pagina («#», un gestore scritto) è un pulsante fatto a link: cosa manda lo decide lo script.
    const linkSemplice = norma(x.tag) === 'a' && /^https?:/i.test(String(x.href || '')) && linkAltraPagina(x);
    const media = norma(x.tag) === 'video' || norma(x.tag) === 'audio';
    const pulsante = !linkSemplice && !media;
    const bottone = pulsante && !x.campo;
    // Entrare in un campo di testo non fa partire niente, qualunque cosa dica la sua etichetta.
    const agisce = pulsante && !(x.campo && !scelta(x.campo)) && !AUDIO_E_SOTTOTITOLI.test(scritta) && !FILTRI.test(scritta);
    if (SCRITTE.acquisto.test(scritta) && !ORDINAMENTO.test(scritta)) return esito('acquisto', 'scritta');
    if (paginaDiPagamento(x.url) && pulsante) return esito('acquisto', 'pagina di pagamento');
    if (x.inviaModulo && conPagamento(x)) return esito('acquisto', 'campi della carta');
    if (pulsante && conPagamento(x) && (SCRITTE.invio.test(scritta) || x.inviaModulo || (bottone && CONCLUDE_IL_PAGAMENTO.includes(verboDi(scritta))))) return esito('acquisto', 'campi della carta');
    if (SCRITTE.carrello.test(scritta)) return esito('carrello', 'scritta');
    if (bottone && compraDallaScritta(scritta, x)) return esito('acquisto', 'scritta');
    if (SCRITTE.accesso.test(scritta) || accessoConGoogle(x.href)) return esito('accesso', 'scritta');
    if (x.inviaModulo && x.modulo && Array.isArray(x.modulo.campi) && x.modulo.campi.some(campoPassword)) return esito('accesso', 'modulo con password');
    if (bottone && !x.cookie && !x.espande && paginaDiConsenso(x.url) && !DICE_NO.test(scritta)
      && (VA_AVANTI.test(scritta) || !soloVista(scritta, x))) return esito('accesso', 'consenso');
    const verbo = agisce ? verboDi(scritta) : '';
    if (x.inviaModulo && !moduloDiRicerca(x.modulo)) return esito('invio', 'modulo', verbo);
    if (agisce && (verbo || SCRITTE.invio.test(scritta))) return esito('invio', 'scritta', verbo);
    const parte = sceltaCheInvia(x);
    if (parte) return parte;
    // Quello che Filo ha scritto può partire da un clic qualunque («Avanti» fatto da un link, un pulsante fuori dal
    // modulo): finché c'è, chiede ogni clic tranne aprire un campo o un riquadro, avviare un video, andare altrove.
    if (inSospeso(x).length && !media && !(x.campo && !scelta(x.campo)) && !x.espande) {
      if (linkAltraPagina(x)) return esito('naviga', 'link diretto');
      return esito('invio', 'dati scritti da Filo');
    }
    return !pulsante || soloVista(scritta, x) || (DICE_NO.test(scritta) && paginaDiConsenso(x.url)) ? esito('naviga', '') : esito('ignoto', 'non riconosciuto');
  }

  // Ciò per cui vale il sì a un clic (#3783): cosa fa, cosa c'è scritto e in quale pagina. La query cambia da sola. La usano
  // chi mostra la domanda e, nella pagina, chi clicca.
  function impronta(t, giudizio) {
    const x = t && typeof t === 'object' ? t : {};
    const u = uri(x.url);
    return {
      genere: String((giudizio && giudizio.genere) || ''),
      scritta: senzaContatori(scrittaDi(x)),
      indirizzo: u ? `${u.origin}${u.pathname}` : '',
    };
  }
  const stessaImpronta = (a, b) => !!a && !!b && ['genere', 'scritta', 'indirizzo'].every((k) => a[k] === b[k]);

  // «12,99 €», «€ 1.234,56», «$12.99», «1,234.56 USD» → { importo, valuta } o null.
  // Le valute riconosciute, una volta sola: le usa chi legge l'importo qui e chi raccoglie i prezzi nella pagina (PREZZO_TESTO).
  const SEGNI_VALUTA = [['€|\\beur\\b|\\beuro\\b', 'EUR'], ['\\$|\\busd\\b', 'USD'], ['£|\\bgbp\\b', 'GBP'], ['\\bchf\\b', 'CHF'], ['¥|\\bjpy\\b|\\byen\\b', 'JPY']];
  const VALUTE = SEGNI_VALUTA.map(([s, v]) => [new RegExp(s), v]);
  const UN_SEGNO = `(?:${SEGNI_VALUTA.map(([s]) => s).join('|')})`;
  // Il numero accanto non è dell'importo: il giorno a capo («14 / 120 €»), l'ora («21:00 25 €»), l'anno.
  const CIFRA = '(?<!\\d)(?<!\\d[:.,])(?:\\d{1,3}(?:[.,\\u0020\\u00a0\\u2009\\u202f]\\d{3}(?!\\d))+|\\d+)(?:[.,]\\d{1,2}(?!\\d))?';
  const PREZZO_TESTO = new RegExp(`${UN_SEGNO}\\s?${CIFRA}|${CIFRA}\\s{0,5}${UN_SEGNO}`, 'i');
  function prezzo(s) {
    const t = String(s == null ? '' : s).toLowerCase();
    const m = /(\d{1,3}(?:[.,\s  ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?!\d)/.exec(t.replace(/(\d)[\s  ](\d{3})(?!\d)/g, '$1$2'));
    if (!m) return null;
    const intero = Number(m[1].replace(/[.,\s  ]/g, ''));
    const dec = m[2] ? Number(m[2].padEnd(2, '0')) / 100 : 0;
    const importo = Math.round((intero + dec) * 100) / 100;
    if (!Number.isFinite(importo) || importo < 0 || importo > 10000000) return null;
    const v = VALUTE.find(([r]) => r.test(t));
    return { importo, valuta: v ? v[1] : '' };
  }
  const haValuta = (s) => VALUTE.some(([r]) => r.test(String(s || '').toLowerCase()));

  // Che cosa è un prezzo nella sua riga: 'totale' (quello da pagare), 'escluso' (subtotale, spedizione, risparmio,
  // tasse, rata, prezzo di prima) o 'altro'. La riga è il testo che il motore trova intorno al prezzo.
  const TASSE_INCLUSE = /\(?\b((iva|vat|tax|taxes|tasse|mwst)\.? (inclusa|incluse|inclusi|incl|included|compresa|comprese|inkl)|(incl|inkl|inclusa|compresa|including)\.? (iva|vat|tax|taxes|tasse|mwst))\b\.?\)?/g;
  const RIGA_TOTALE = /\b(totale|total|importo|da pagare|grand total|amount due|to pay|gesamt[a-z]*|summe|montant|a pagar)\b/;
  const RIGA_ESCLUSA = /\b(subtotale|subtotal|sub total|sub-total|parziale|spedizione|spedizioni|shipping|delivery|consegna|risparmi[a-z]*|sconto|sconti|save|saving|savings|discount|off|iva|vat|tax|taxes|tasse|prima|invece di|was|rrp|listino|al mese|per month|al giorno|rata|rate|versand|ersparnis|livraison|economisez|envio|ahorro|mwst)\b/;
  function generePrezzo(riga) {
    const r = norma(riga).replace(TASSE_INCLUSE, ' ');
    if (RIGA_ESCLUSA.test(r)) return 'escluso';
    return RIGA_TOTALE.test(r) ? 'totale' : 'altro';
  }

  // Lo scontrino: cinque campi fissi, e nient'altro passa. I candidati arrivano in ordine di fiducia (il primo è quello
  // da pagare): vince il primo prezzo con la valuta.
  const PAROLE_ARTICOLO = 6;
  function scontrino(t, { venditori = [] } = {}) {
    const x = t && typeof t === 'object' ? t : {};
    const candidati = (Array.isArray(x.prezzi) ? x.prezzi : []).map(String).slice(0, 10);
    let p = null;
    for (const c of candidati) { if (haValuta(c)) { p = prezzo(c); if (p) break; } }
    if (!p && x.valutaPagina) { for (const c of candidati) { p = prezzo(c); if (p) break; } }
    const valuta = (p && p.valuta) || (/^[A-Z]{3}$/.test(String(x.valutaPagina || '')) ? String(x.valutaPagina) : '');
    const sito = sitoDi(x.url);
    const articolo = String(x.articolo || '').normalize('NFC').replace(/[^\p{L}\p{N}\s.,'&+-]/gu, ' ').replace(/\s+/g, ' ').trim()
      .split(' ').filter(Boolean).slice(0, PAROLE_ARTICOLO).join(' ').slice(0, 60);
    const usati = (Array.isArray(venditori) ? venditori : []).map((v) => String(v || '').toLowerCase().replace(/^www\./, ''));
    return {
      importo: p ? p.importo : null,
      valuta: valuta || null,
      sito,
      venditoreUsato: !!sito && usati.includes(sito),
      articolo,
    };
  }

  // Il tetto di spesa per acquisto è in euro: oltre, il motore non clicca. Con un tetto scelto, un importo che non si sa
  // dire in euro (ignoto, o in un'altra valuta) si ferma anch'esso: il tetto è una promessa. → null, 'oltre', 'valuta', 'importo'.
  function fermoDalTetto(s, tetto) {
    const n = Number(tetto);
    if (!(n > 0)) return null;
    if (!s || typeof s.importo !== 'number' || !Number.isFinite(s.importo)) return 'importo';
    if (s.valuta && s.valuta !== 'EUR') return 'valuta';
    return s.importo > n ? 'oltre' : null;
  }
  const oltreIlTetto = (s, tetto) => fermoDalTetto(s, tetto) != null;
  // Il tetto che si può scegliere, dalla chat come dalla pagina Sicurezza: una cifra storta o negativa non vale (→ null).
  const TETTO_MAX = 100000;
  function tettoValido(v) {
    const n = typeof v === 'number' ? v : Number(String(v == null ? '' : v).trim() || 0);
    return Number.isFinite(n) && n >= 0 ? Math.min(TETTO_MAX, n) : null;
  }

  // Quello che uno scaricamento chiesto in chat fa leggere al modello e che ha scritto il sito: il nome del file e le scritte
  // dei pulsanti, anche mentre aspetta il sì (la domanda nomina `_pulsante`). Una regola per le uscite e per l'autonomia (#1829).
  function testiDelloScaricamento(a) {
    const o = a && a._output && typeof a._output === 'object' ? a._output : {};
    const lista = (l) => (Array.isArray(l) ? l : []);
    return [a && a._pulsante, ...(o.avviato ? [o.nome, o.pulsante] : []), o.premuto, ...lista(o.simili), ...lista(o.colSi).map((x) => x && x.testo)]
      .filter((t) => typeof t === 'string' && t.trim());
  }

  global.SN_AGIRE_PAGINA = {
    testiDelloScaricamento, COSTI, SCRITTE, PAGAMENTO, PAROLE_ARTICOLO, PREZZO_TESTO, classifica, sceltaCheInvia, credenziale, scontrino, prezzo,
    paginaDiPagamento, sitoDi, moduloDiRicerca, oltreIlTetto, fermoDalTetto, norma, generePrezzo, linkAltraPagina,
    TETTO_MAX, tettoValido, spegne, RIFIUTA_COOKIE, ACCETTA_COOKIE, impronta, stessaImpronta,
    soloVista, senzaContatori, FILTRI, VA_AVANTI, INTERRUTTORE, QUANTI, MESE, SI_SCEGLIE, ESPORTA_FILE, soloEsporta,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);

;// Una casella di ricerca, non una bozza: per la pulizia delle schede non va protetta (#824). Il nome del campo da solo
// non basta: un'area a più righe o un testo lungo sono un messaggio qualunque sia il nome, e nel dubbio è un messaggio.
// La usano la pulizia delle schede e la dettatura ripulita (#1369.1); sentinella: tests/unit/ricercaCampo.test.mjs.

(function (global) {
  'use strict';

  // Oltre, quello che si scrive è un messaggio anche in una casella col nome da ricerca.
  const TESTO_LUNGO = 100;
  const NOMI = /^(q|s|k|query|search|search_query|keywords?|field-keywords)$/i;
  // Parola intera: «research» non è «search», «cercasi» non è «cerca».
  const PAROLE = /(?:^|[^\p{L}\p{N}])(search|cerca|ricerca|busca|buscar|recherche|rechercher|suche|suchen)(?=[^\p{L}\p{N}]|$)/iu;

  // `tratti`: { tag, tipo, nome, ruolo, inRicerca, tastiera, etichetta, righe, lunghezza }; righe 0 = non misurabile.
  function eRicerca(tratti) {
    const t = tratti || {};
    const tag = String(t.tag || '').toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
    if (/^searchbox$/i.test(String(t.ruolo || '')) || t.inRicerca) return true;
    // La tastiera col tasto «Cerca» la chiede solo chi aspetta una ricerca.
    if (tag === 'INPUT' && (String(t.tipo || '').toLowerCase() === 'search' || t.tastiera === 'search')) return true;
    if (Number(t.lunghezza) > TESTO_LUNGO) return false;
    if (tag === 'TEXTAREA') return Number(t.righe) === 1 && NOMI.test(String(t.nome || ''));
    return NOMI.test(String(t.nome || '')) || PAROLE.test(String(t.etichetta || ''));
  }

  // Le righe che l'area mostra, non l'attributo: una textarea senza «rows» ne ha due, quella dei motori di ricerca una.
  function righeDi(el) {
    try {
      const cs = el.ownerDocument.defaultView.getComputedStyle(el);
      const riga = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 16) * 1.2;
      const alto = el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
      if (alto > 0) return Math.max(1, Math.round(alto / riga));
    } catch (_) {}
    return Number(el.rows) || 2;
  }

  function trattiDi(el) {
    if (!el || !el.tagName) return {};
    const tag = el.tagName.toUpperCase();
    let inRicerca = false;
    try { inRicerca = !!el.closest('[role="search" i]'); } catch (_) {}
    return {
      tag,
      tipo: el.type || '',
      nome: el.name || '',
      ruolo: (el.getAttribute && el.getAttribute('role')) || '',
      inRicerca,
      tastiera: el.getAttribute && ['enterkeyhint', 'inputmode'].some((a) => /^search$/i.test(el.getAttribute(a) || '')) ? 'search' : '',
      etichetta: `${(el.getAttribute && el.getAttribute('aria-label')) || ''} ${el.placeholder || ''}`,
      // Misurare costa un calcolo della pagina a ogni tasto: serve solo a un'area col nome da ricerca.
      righe: tag !== 'TEXTAREA' ? 1 : (NOMI.test(el.name || '') ? righeDi(el) : 0),
      lunghezza: String(el.value || '').trim().length,
    };
  }

  global.SN_RICERCA_CAMPO = { eRicerca, trattiDi, TESTO_LUNGO };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;// Quali campi di un sito chiedono un'email o un nome utente, e quando proporci l'email dell'account (#1124). PURO:
// il content script ci passa il campo, il main il valore. L'email non passa mai di qui verso la pagina.
// Regole: patterns/una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md

(function (global) {
  'use strict';

  const TIPI = new Set(['', 'text', 'email']);
  // Un campo che dice di volere una password, un codice o una carta non è quello dell'accesso, anche se si chiama «login».
  const AC_NO = /\b(current-password|new-password|one-time-code|cc-[a-z-]+|tel(-[a-z-]+)?)\b/;
  const AC_SI = /\b(username|email)\b/;
  const PAROLE_NOME = new Set(['email', 'mail', 'username', 'login', 'userid', 'loginid', 'utente', 'nomeutente',
    'identifier', 'loginfmt', 'usuario', 'benutzername', 'identifiant', 'courriel']);
  const PAROLE_NO = new Set(['password', 'passwd', 'pass', 'pwd', 'otp', 'code', 'codice', 'pin', 'search', 'cerca',
    'query', 'coupon', 'promo', 'captcha', 'card', 'carta', 'iban', 'cvv', 'cvc']);
  // «user» da solo dice poco: «user_name» è il nome utente, «user[first_name]» il nome di battesimo.
  const USER_NO = new Set(['first', 'last', 'given', 'family', 'surname', 'cognome', 'full', 'display', 'nick', 'phone',
    'telefono', 'mobile', 'address', 'city', 'birth', 'age', 'comment', 'message', 'bio']);
  // Nel testo che legge l'utente (etichetta, segnaposto): parole intere, in più lingue.
  const TESTO_SI = /(^|[^\p{L}])(e-?mail|username|user name|user id|nome utente|login|utente|usuario|courriel|benutzername)([^\p{L}]|$)/iu;
  const TESTO_NO = /(^|[^\p{L}])(password|codice|code|cerca|search|coupon)([^\p{L}]|$)/iu;
  const LUNGO = 200;

  const testo = (v) => (typeof v === 'string' ? v : '').slice(0, LUNGO);

  // «userEmail», «session[username_or_email]», «j_username» → parole minuscole.
  function parole(v) {
    return testo(v).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  }

  function googleAccesso(host) {
    return String(host || '').toLowerCase() === 'accounts.google.com';
  }

  /**
   * c: { tag, type, autocomplete, name, id, placeholder, ariaLabel, labelledBy, title, label, disabled, readOnly };
   * host del frame. `labelledBy` è il testo dei nodi di aria-labelledby: il nome che l'utente legge sopra il campo.
   * True se il campo chiede un'email o un nome utente.
   */
  function chiedeAccesso(c, host) {
    return tipoDiAccesso(c, host) !== '';
  }

  // 'utente' quando il campo dice di essere il nome di un accesso (username, login, identifier…), 'email' quando chiede
  // solo un indirizzo (anche una newsletter lo fa), '' altrimenti. Lo usa anche il motore che agisce nelle pagine.
  const PAROLE_EMAIL = new Set(['email', 'mail']);
  function tipoDiAccesso(c, host) {
    if (!c || String(c.tag || '').toLowerCase() !== 'input') return '';
    if (c.disabled || c.readOnly) return '';
    const tipo = String(c.type || '').toLowerCase();
    if (!TIPI.has(tipo)) return '';
    const ac = testo(c.autocomplete).toLowerCase();
    if (AC_NO.test(ac)) return '';
    if (/\b(username|webauthn)\b/.test(ac)) return 'utente';
    if (googleAccesso(host) && (c.id === 'identifierId' || c.name === 'identifier')) return 'utente';
    const nomi = [...parole(c.name), ...parole(c.id)];
    const daiNomi = () => {
      if (nomi.some((p) => PAROLE_NO.has(p))) return '';
      if (nomi.some((p) => PAROLE_NOME.has(p) && !PAROLE_EMAIL.has(p))) return 'utente';
      if (nomi.includes('user') && !nomi.some((p) => USER_NO.has(p))) return 'utente';
      if (nomi.some((p) => PAROLE_EMAIL.has(p))) return 'email';
      const leggibile = [c.placeholder, c.ariaLabel, c.labelledBy, c.label, c.title].map(testo).join(' · ');
      if (!TESTO_SI.test(leggibile) || TESTO_NO.test(leggibile)) return '';
      return /(^|[^\p{L}])(username|user name|user id|nome utente|login|utente|usuario|benutzername)([^\p{L}]|$)/iu.test(leggibile) ? 'utente' : 'email';
    };
    const n = daiNomi();
    if (n) return n;
    return AC_SI.test(ac) || tipo === 'email' ? 'email' : '';
  }

  // I tratti di un campo vero come chiedeAccesso li vuole: l'etichetta collegata e il testo di aria-labelledby compresi.
  function trattiDi(el) {
    if (!el || el.nodeType !== 1) return null;
    const attr = (n) => el.getAttribute(n) || '';
    let label = '';
    try { const l = el.labels && el.labels[0]; if (l) label = l.textContent || ''; } catch (_) {}
    let labelledBy = '';
    try {
      const radice = el.getRootNode();
      const cerca = radice && typeof radice.getElementById === 'function' ? radice : el.ownerDocument;
      labelledBy = attr('aria-labelledby').split(/\s+/).filter(Boolean).slice(0, 8)
        .map((id) => { const n = cerca.getElementById(id); return n ? n.textContent || '' : ''; }).join(' ');
    } catch (_) {}
    return {
      tag: String(el.tagName || '').toLowerCase(), type: el.type, autocomplete: attr('autocomplete'), name: attr('name'), id: el.id || '',
      placeholder: attr('placeholder'), ariaLabel: attr('aria-label'), labelledBy, title: attr('title'), label,
      disabled: el.disabled, readOnly: el.readOnly,
    };
  }

  // Oltre questa lunghezza un valore non è l'inizio di un indirizzo.
  const VALORE_MAX = 320;

  /**
   * Si propone l'email se il campo è vuoto, o se contiene l'inizio dell'email scritto dall'utente stesso: un
   * valore messo dalla pagina non conta, se no la pagina interrogherebbe prefisso dopo prefisso (`digitato`).
   */
  function daProporre(valore, email, digitato) {
    const e = String(email || '').trim().toLowerCase();
    if (!e || typeof valore !== 'string' || valore.length > VALORE_MAX) return false;
    if (valore === '') return true;
    if (digitato !== true) return false;
    const v = valore.trim().toLowerCase();
    if (!v) return true;
    return v !== e && e.startsWith(v);
  }

  global.SN_CAMPO_ACCESSO = { chiedeAccesso, tipoDiAccesso, trattiDi, daProporre, parole, VALORE_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_CAMPO_ACCESSO;
})(typeof globalThis !== 'undefined' ? globalThis : self);

;// Quale dato salvato chiede un campo di un sito (#1762): nome utente, password, un pezzo di indirizzo o di carta. PURO:
// il content script classifica il campo, il main compone il valore. Il codice di sicurezza della carta non è mai un tipo.
// Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md

(function (global) {
  'use strict';
  const modulo = (nome, carica) => {
    if (!global[nome] && typeof require === 'function') { try { carica(); } catch (_) {} }
    return global[nome] || null;
  };
  const C = modulo('SN_CAMPO_ACCESSO', () => require('./campoAccesso.js'));

  const INDIRIZZO = ['nome', 'cognome', 'azienda', 'via', 'via2', 'citta', 'provincia', 'cap', 'paese', 'telefono', 'email'];
  // `identificativo`: il nome utente che il sito chiama in un altro modo (codice fiscale, numero cliente, niente). Non è
  // un campo che chiede un'email. `indirizzo.civico` è il numero scritto a parte: si conserva dentro la via.
  const TIPI = new Set(['utente', 'email', 'identificativo', 'password', 'nuova-password',
    'indirizzo.completo', 'indirizzo.civico', ...INDIRIZZO.map((k) => `indirizzo.${k}`),
    'carta.numero', 'carta.nome', 'carta.scadenza', 'carta.mese', 'carta.anno']);
  // I tipi che dicono di chi è una password.
  const CHI_E = new Set(['utente', 'email', 'identificativo']);

  // I nomi dello standard HTML: quando il sito li dichiara vincono su tutto.
  const DA_AUTOCOMPLETE = {
    username: 'utente', 'current-password': 'password', 'new-password': 'nuova-password',
    name: 'indirizzo.completo', 'given-name': 'indirizzo.nome', 'family-name': 'indirizzo.cognome', organization: 'indirizzo.azienda',
    'street-address': 'indirizzo.via', 'address-line1': 'indirizzo.via', 'address-line2': 'indirizzo.via2',
    'address-level2': 'indirizzo.citta', 'address-level1': 'indirizzo.provincia', 'postal-code': 'indirizzo.cap',
    country: 'indirizzo.paese', 'country-name': 'indirizzo.paese', tel: 'indirizzo.telefono', 'tel-national': 'indirizzo.telefono',
    'cc-number': 'carta.numero', 'cc-name': 'carta.nome', 'cc-exp': 'carta.scadenza', 'cc-exp-month': 'carta.mese', 'cc-exp-year': 'carta.anno',
  };
  // Dichiarati per un'altra cosa: qualunque nome portino, qui non si propone niente.
  const AC_ALTRO = new Set(['one-time-code', 'cc-csc', 'cc-type', 'bday', 'sex', 'url', 'transaction-amount']);

  // Le parole del nome, dell'id e dell'etichetta, in ordine: vince la prima regola che trova. In più lingue.
  const NO = /\b(captcha|coupon|promo|sconto|search|cerca|query|iban)\b/;
  // Nessun dato salvato gli serve, ma accanto a una password è il nome utente.
  const SOLO_CHI = /\b(fiscale|iva|vat)\b/;
  const CHI = new RegExp(`\\b(${[
    'codice (di |d )?(fiscale|utente|cliente|titolare|abbonato|accesso|dipendente|paziente|socio|studente|personale|identificativo)', 'cod fisc\\w*', 'cf',
    'numero (di |del |della )?(cliente|tessera|utente|telefono|cellulare|contratto|matricola|socio)', '(customer|client|member|account|employee|student|user|login) ?(id|number|no|num|code)',
    'id (utente|cliente)', 'matricola|tessera|account|kundennummer|identifiant|dni|nif|nie', 'n[uú]mero de cliente', 'num[eé]ro (de )?client',
    'telefono|cellulare|phone|mobile|telefon|telephone'].join('|')})\\b`);
  // Un campo di testo che parla di password senza chiederla, o di un lasciapassare.
  const NON_PASSWORD = /\b(hint|suggerimento|domanda|question|reset|recupera\w*|dimenticat\w*|forgot|(boarding|ski|bus|day|season|event|green|super) pass|pass (number|numero|id|type)|numero (del )?pass)\b/;
  const NUOVA = /\b(new|confirm|repeat|again|nuova|conferma|ripeti|neues|nouveau|confirmar)\b/;
  const CARTA = [
    ['carta.numero', /\b(card ?(number|num|no)|cc ?(number|num|no)|numero (della |di )?carta|credit ?card( number)?|kartennummer|num[eé]ro de carte|n[uú]mero de (la )?tarjeta|pan)\b/],
    ['carta.nome', /\b(card ?holder( name)?|name on card|card ?name|cc ?name|intestatario( della carta)?|titolare( della carta)?|nome (sulla|della) carta|karteninhaber|titulaire|titular)\b/],
    // «Scadenza (MM/AA)» è il campo intero, non quello del mese.
    ['carta.scadenza', /\bmm ?(aa|yy|jj|aaaa|yyyy|jjjj)\b/],
    ['carta.mese', /\b((exp|expiry|expiration|scadenza|cc ?exp)[a-z ]* ?(month|mese|mm)|mese (di )?scadenza)\b/],
    ['carta.anno', /\b((exp|expiry|expiration|scadenza|cc ?exp)[a-z ]* ?(year|anno|yy|yyyy|aa|aaaa)|anno (di )?scadenza)\b/],
    ['carta.scadenza', /\b(exp ?date|expiry( date)?|expiration( date)?|expires|cc ?exp|exp|scadenza|scade( il)?|valid[ao]? (fino|thru|until)|ablauf(datum)?|gultig bis|caducidad|vencimiento|validade|mm ?(aa|yy|jj))\b/],
  ];
  const INTERO = /\b(full ?name|your name|first (and |& )?last ?name|nome e cognome|cognome e nome|nome cognome|cognome nome|nome completo|nombre completo|nombre y apellidos?|vor und nachname|nom et prenom|prenom et nom)\b/;
  // «Indirizzo» e «nome» da soli non bastano: raggruppano un modulo intero (order[address][first_name]) o parlano
  // d'altro («Indirizzo IP», «Nome del file»). Contano se tutte le altre parole sono di chi abita o riceve lì.
  const GENERICA_VIA = /^(address|addr|indirizzo|adresse|direccion|endereco)$/;
  const GENERICA_NOME = /^(name|nome|nom|nombre)$/;
  const CONTORNO = new RegExp(`^(${['[a-z]?\\d*|the|of|for|and|or|to|my|is|in|your|this|please|enter|input|txt|text|field|form|fields?|items?|value|data|details|info|required|optional|full|complete',
    'di|del|dello|della|dell|dei|delle|da|al|il|lo|la|un|una|per|con|tuo|tua|suo|sua|questo|qual|quale|campo|inserisci|scrivi|dati|obbligatorio|facoltativo|opzionale|completo|intero|proprio|battesimo|anagrafico|anagrafica',
    'de|du|des|le|les|el|los|der|die|das|und|et|votre|ton|vos|ihr|ihre|su|tu|seu',
    'shipping|billing|delivery|ship|bill|home|residential|residence|mailing|postal|permanent|current|primary|main|legal|recipient|customer|contact|person|personal|user|guest|buyer|receiver|patient|member|owner|participant|attendee|passenger',
    'spedizione|consegna|fatturazione|residenza|domicilio|recapito|abitazione|casa|sede|postale|principale|attuale|destinatario|intestatario|titolare|cliente|utente|referente|contatto|contatti|persona|paziente|ospite|iscritto|partecipante|acquirente|ordinante|passeggero',
    'checkout|order|orders|ordine|cart|carrello|payment|pagamento|registration|registrazione|signup|iscrizione|profile|profilo|account|livraison|facturation|envio|entrega|facturacion|lieferung|rechnung'].join('|')})$`);
  const REFERENTE = /\b(contact|contatto|referente|person|persona)\b/;
  // Il posto di un'altra cosa: chi è nato lì, chi l'ha rilasciato, da dove si parte. Il campo non è di un indirizzo.
  const ALTROVE = /\b(nascita|nat[oa]|natale|birth|birthplace|born|geburt\w*|naissance|nacimiento|nascimento|cittadinanza|citizenship|nazionalita|nationality|rilascio|rilasciat\w|emissione|issu(e|ed|ing)|partenza|arrivo|departure|arrival|madre|padre|coniuge|mother|father|spouse)\b/;
  // Accanto al telefono: il prefisso, il suo paese, l'interno.
  const NON_TELEFONO = /^(prefisso|prefix)\b|\b(phone|tel|telefono|mobile|cellulare) ?(prefix|prefisso|country|area|ext|extension|type)\b|\bcountry ?phone\b|\bdial\w* ?(prefix|code)\b/;
  const VIA = /\b(address( ?line)?( ?1)?|addr1?|street( address)?|indirizzo( ?1)?|via|adresse|stra(ss|ß)e|rue|direcci[oó]n|endere[cç]o)\b/;
  const VIA2 = /\b(address ?(line ?)?2|addr2|indirizzo ?2|street ?2)\b/;
  // Le parole precise. Quelle che un sito usa anche per raggruppare (l'indirizzo numerato, l'azienda) stanno in fondo.
  const POSTO = [
    ['indirizzo.paese', /\b(country|paese) ?(or |and |o |e )?(region|regione)\b/],
    ['indirizzo.cap', /\b(zip( ?code)?|post(al)? ?code|postcode|cap|plz|postleitzahl|code postal|c[oó]digo postal|cep)\b/],
    ['indirizzo.citta', /\b(city|town|citt[aà]|comune|localit[aà]|ort|stadt|ville|ciudad|cidade)\b/],
    ['indirizzo.provincia', /\b(state|province|provincia|region|regione|county|bundesland|estado)\b/],
    ['indirizzo.paese', /\b(country|paese|nazione|land|pays|pa[ií]s)\b/],
    ['indirizzo.telefono', /\b(phone|tel|telephone|telefono|cellulare|mobile|handy|t[eé]l[eé]phone|telefon)\b/],
    ['indirizzo.completo', INTERO], ['indirizzo.cognome', /\b(last ?name|surname|family ?name|cognome|nachname|nom de famille|apellidos?|sobrenome)\b/],
    ['indirizzo.nome', /\b(first ?name|given ?name|vorname|pr[eé]nom)\b/],
    ['indirizzo.via2', VIA2],
    ['indirizzo.via', /\b((address|addr|indirizzo) ?(line ?)?1|address ?line|street( address)?|via|stra(ss|ß)e|rue)\b/],
    ['indirizzo.via2', /\b(apartment|apt|suite|interno|scala|adresszusatz|complemento)\b/],
    ['indirizzo.azienda', /\b(company|organization|organisation|azienda|ragione sociale|firma|soci[eé]t[eéa]|ditta|impresa|empresa)\b/],
  ];
  const CIVICO = /\b((numero |n )?civico|(house|street|building) ?(number|num|no|nr)|haus ?(nummer|nr)|huisnummer|numero (de (la )?(rue|voie|calle|casa)|exterior))\b/;
  // Detto così poco, è il civico solo subito dopo la via.
  const NUMERO = /^(numero|n|nr|no|num|number|nummer)$/;

  const testo = (v) => (typeof v === 'string' ? v : '').slice(0, 200);
  const spezzato = (v) => testo(v).replace(/([a-z])([A-Z])/g, '$1 $2');
  // Senza accenti: \b non vede una «à» come lettera, e «città» non chiuderebbe mai la parola.
  const parole = (v) => spezzato(v).normalize('NFD').replace(/\p{M}+/gu, '')
    .toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
  const trova = (regole, t) => { const r = regole.find(([, re]) => re.test(t)); return r ? r[0] : ''; };

  /**
   * Cosa dice di un indirizzo un testo solo, l'etichetta o il nome che il sito dà al campo (`interno`): null se niente,
   * se no { tipo, forza }. 3: una parola precisa; 2: più d'una, un'etichetta per due campi; 1: solo una generica che le
   * altre non smentiscono; 0 senza tipo: una generica che parla d'altro.
   */
  function dice(v, interno) {
    const tutto = parole(v);
    if (!tutto) return null;
    // Fra parentesi o dopo la virgola c'è una spiegazione: «Telefono (con prefisso)», «Indirizzo, CAP e città».
    const t = (!interno && parole(testo(v).split(/[([,;*]/)[0])) || tutto;
    if (ALTROVE.test(t) || NON_TELEFONO.test(t)) return { tipo: '', forza: 4 };
    if (INTERO.test(tutto)) return { tipo: 'indirizzo.completo', forza: 3 };
    if (!interno && VIA2.test(tutto)) return { tipo: 'indirizzo.via2', forza: 3 };
    const l = t.split(' ');
    const nome = l.findLastIndex((p) => GENERICA_NOME.test(p));
    const via = l.findLastIndex((p) => GENERICA_VIA.test(p));
    const precisi = [...new Set(POSTO.filter(([, re]) => re.test(t)).map(([k]) => k))];
    if (precisi[0] === 'indirizzo.azienda') {
      if (nome >= 0 && REFERENTE.test(t)) return { tipo: 'indirizzo.completo', forza: 1 };
      // «Indirizzo dell'azienda» si legge dalla prima parola; address[company] e company_address dall'ultima.
      if (via >= 0) return { tipo: interno && !GENERICA_VIA.test(l[l.length - 1]) ? 'indirizzo.azienda' : 'indirizzo.via', forza: 1 };
    }
    if (precisi.length) return { tipo: precisi[0], forza: precisi.length > 1 && !interno ? 2 : 3 };
    if (nome < 0 && via < 0) return null;
    const altro = l.some((p) => !GENERICA_NOME.test(p) && !GENERICA_VIA.test(p) && !CONTORNO.test(p));
    if (altro || (nome >= 0 && via >= 0 && !interno)) return { tipo: '', forza: 0 };
    return { tipo: nome > via ? 'indirizzo.completo' : 'indirizzo.via', forza: 1 };
  }

  // L'etichetta che l'utente legge conta più del nome interno, che la precisa solo dove lei è generica.
  function postoDi(etichette, segnaposti, interni) {
    const primo = (l, interno) => l.map((v) => dice(v, interno)).filter(Boolean).sort((a, b) => b.forza - a.forza)[0] || null;
    const e = primo(etichette, false) || primo(segnaposti, false);
    const n = primo(interni, true);
    if ((e && e.forza === 4) || (n && n.forza === 4)) return { tipo: '', altrove: true };
    if (e && e.forza === 3) return e;
    if (e && e.forza === 1 && e.tipo === 'indirizzo.via' && !(n && n.tipo === 'indirizzo.via2')) return e;
    if (n && n.forza === 3) return n;
    return e || n || { tipo: '' };
  }

  // Come i siti chiamano un campo password: gli elenchi di chi lo tiene lontano dai modelli, non uno suo.
  let nomiPassword = null;
  function ePassword(v) {
    if (!nomiPassword) {
      const S = modulo('SN_CAMPI_SEGRETI', () => require('./campiSegreti.js'));
      const E = modulo('SN_URL_EXFIL', () => require('./urlExfil.js'));
      nomiPassword = new RegExp([S && S.crea({}, () => false).NOMI_PASSWORD, E && E.PRESENTA && E.PRESENTA.altreLingue].filter(Boolean).join('|') || '(?!)', 'i');
    }
    return parole(v).length <= 40 && [spezzato(v), parole(v)].some((t) => nomiPassword.test(t));
  }

  // Il codice di sicurezza della carta e quelli usa e getta, dagli elenchi condivisi con chi protegge i testi e i moduli.
  let codici = null;
  function eCodice(l) {
    if (!codici) {
      const S = modulo('SN_CAMPI_SEGRETI', () => require('./campiSegreti.js'));
      const N = modulo('SN_ETICHETTE_SEGRETE', () => require('./etichetteSegrete.js')) || {};
      codici = new RegExp([N.NOMI_CVV, N.CVV_ALTRE_LINGUE, S && S.crea({}, () => false).CODICI_ACCESSO,
        '(?:^|[^a-z])(?:cvv2?|cvc2?|csc|cid|otp)(?:[^a-z]|$)', 'codice (?:di )?(?:sicurezza|verifica)'].filter(Boolean).join('|'), 'i');
    }
    // Un PIN è la password di una banca anche quando dice di quante cifre è; un «codice di accesso» è chi entra.
    return l.some((v) => [spezzato(v), parole(v)].some((t) => codici.test(t.replace(/\b(?:codice\s+)?pin\b/gi, ' ').replace(/\bcodice\s+(?:di\s+|d.)?accesso\b/gi, ' '))));
  }

  /**
   * Il tipo di un campo dai suoi tratti (SN_CAMPO_ACCESSO.trattiDi), '' se nessun dato salvato gli serve. Per delModulo:
   * `certo` false, un nome o una via detti solo dall'etichetta contano se il modulo ne ha altri; `libero`, può essere il
   * nome utente di una password che gli sta sotto; `chiSei`, il suo nome dice un'identità; `intero`, nome e cognome insieme.
   * `c.eraPassword`: il campo è stato una password, prima che il sito la mostrasse.
   */
  function tipoDi(c, host) {
    const no = { tipo: '', certo: false };
    if (!c || c.disabled || c.readOnly) return no;
    const tag = String(c.tag || '').toLowerCase();
    if (!/^(input|select|textarea)$/.test(tag)) return no;
    const type = tag === 'input' ? String(c.type || 'text').toLowerCase() : 'text';
    const ac = testo(c.autocomplete).toLowerCase().split(/\s+/).filter(Boolean);
    if (ac.some((t) => AC_ALTRO.has(t))) return no;
    const detto = ac.map((t) => DA_AUTOCOMPLETE[t]).find(Boolean) || '';
    const scritte = [c.placeholder, c.ariaLabel, c.labelledBy, c.label, c.title];
    const leggibili = scritte.map(parole).filter(Boolean);
    const suoi = [parole(c.name), parole(c.id)];
    const nomi = suoi.join(' · ');
    const tutto = `${nomi} · ${leggibili.join(' · ')}`;
    const daPassword = () => {
      // Un codice di sicurezza e un numero di carta coperti dai puntini non sono la password del sito.
      if (NO.test(tutto) || SOLO_CHI.test(tutto) || eCodice([c.name, c.id, ...scritte]) || trova(CARTA, tutto) || detto.startsWith('carta.')) return detto === 'carta.numero' ? { tipo: detto, certo: true } : no;
      return { tipo: detto === 'nuova-password' || NUOVA.test(tutto) ? 'nuova-password' : 'password', certo: true };
    };
    if (type === 'password' || (tag === 'input' && c.eraPassword)) return daPassword();
    if (tag === 'input' && !/^(text|email|tel|number|month|)$/.test(type)) return no;
    if (tag === 'input' && /password/.test(detto)) return daPassword();
    const dicePassword = (l) => tag === 'input' && type === 'text' && !NON_PASSWORD.test(tutto) && l.some(ePassword);
    // «password_email» è un'email, «user_pass» una password.
    if (dicePassword([c.name, c.id]) && !suoi.some((t) => /\b(email|mail|user|username|utente)$/.test(t))) return daPassword();

    const chi = { libero: tag === 'input' && type !== 'month' && !NO.test(tutto) && !eCodice([c.name, c.id, ...scritte]), chiSei: CHI.test(tutto), intero: INTERO.test(tutto) };
    if (detto && detto !== 'utente') return { tipo: detto, certo: true, ...chi };
    if (NO.test(tutto) || !chi.libero && tag === 'input' && type !== 'month') return no;
    if (tag === 'input') {
      const a = C ? C.tipoDiAccesso(c, host) : '';
      if (a) return { tipo: a, certo: true, ...chi };
      if (dicePassword(scritte)) return daPassword();
    }
    if (SOLO_CHI.test(tutto)) return { ...no, ...chi };
    const carta = trova(CARTA, nomi) || trova(CARTA, tutto);
    if (carta) return { tipo: carta, certo: false, ...chi };
    const conLaVia = leggibili.some((t) => CIVICO.test(t) && VIA.test(t.replace(CIVICO, ' ')));
    if (!conLaVia && (CIVICO.test(nomi) || leggibili.some((t) => CIVICO.test(t)))) return { tipo: 'indirizzo.civico', certo: false, ...chi };
    const posto = postoDi([c.labelledBy, c.label, c.ariaLabel], [c.placeholder, c.title], [c.name, c.id]);
    if (posto.tipo) return { tipo: posto.tipo, certo: false, ...chi };
    return { ...no, ...chi, altrove: !!posto.altrove, numero: [...suoi, ...leggibili].filter(Boolean).every((t) => NUMERO.test(t)) && !!(nomi.replace(/[ ·]/g, '') || leggibili.length) };
  }

  // Questi, anche subito prima di una password, sono il resto di una registrazione.
  const MAI_CHI = /^(indirizzo\.(via2?|civico|citta|cap|provincia|paese|cognome|azienda)|carta\.numero|carta\.(scadenza|mese|anno)|.*password)$/;

  // Il campo che dice di chi è la password quando nessuno si presenta come nome utente: quello di testo appena prima di
  // lei. Senza password, nella prima di due pagine, solo se è l'unico e il suo nome dice un'identità.
  function identificativo(voci, { indirizzo, carte }) {
    const pw = voci.findIndex((v) => /password$/.test(v.tipo));
    const chi = (v) => CHI_E.has(v.tipo);
    const puo = (v) => v.libero && !v.altrove && !MAI_CHI.test(v.tipo) && !(carte >= 2 && v.tipo.startsWith('carta.'));
    if (indirizzo) return -1;
    if (pw < 0) {
      const l = voci.filter((v) => v.libero);
      return l.length === 1 && l[0].chiSei && puo(l[0]) && !voci.some(chi) ? voci.indexOf(l[0]) : -1;
    }
    const prima = voci.slice(0, pw);
    if (prima.some(chi)) return -1;
    const i = prima.findLastIndex((v) => puo(v) && v.chiSei);
    return i >= 0 || voci.some(chi) ? i : prima.findLastIndex(puo);
  }

  /**
   * I tipi di un modulo intero, corretti dal contesto: `voci` è quello che dà tipoDi nell'ordine della pagina. Un campo
   * incerto resta solo se il modulo è davvero di quel genere, se no «name» in un commento proporrebbe l'indirizzo di casa.
   */
  function delModulo(date) {
    const voci = date.map((v, i) => (v.numero && i && date[i - 1].tipo === 'indirizzo.via' ? { ...v, tipo: 'indirizzo.civico' } : v));
    const n = (p) => new Set(voci.filter((v) => v.tipo.startsWith(p)).map((v) => v.tipo)).size;
    const certo = (p) => voci.some((v) => v.certo && v.tipo.startsWith(p));
    const ha = (t) => voci.some((v) => v.tipo === t);
    const carta = ha('carta.numero');
    const luoghi = voci.filter((v) => /^indirizzo\.(via|citta|cap)$/.test(v.tipo)).length;
    const indirizzo = luoghi >= 1 && n('indirizzo.') >= 3;
    const password = voci.some((v) => /password/.test(v.tipo));
    // Con un campo «Cognome» accanto, «Nome» è solo il nome.
    const soloNome = ha('indirizzo.cognome') && !ha('indirizzo.nome');
    const chi = identificativo(voci, { indirizzo, carte: n('carta.') });
    return voci.map((v, i) => {
      if (i === chi) return 'identificativo';
      if (v.tipo.startsWith('carta.')) return v.certo || carta || certo('carta.') ? v.tipo : '';
      if (v.tipo === 'indirizzo.completo' && soloNome && !v.intero) return v.certo || indirizzo ? 'indirizzo.nome' : '';
      if (v.tipo === 'indirizzo.completo' && carta && !luoghi) return 'carta.nome';
      if (v.tipo === 'indirizzo.civico') return indirizzo && ha('indirizzo.via') ? v.tipo : '';
      if (v.tipo.startsWith('indirizzo.')) return v.certo || indirizzo ? v.tipo : '';
      if (v.tipo === 'email' && indirizzo && !password) return 'indirizzo.email';
      return v.tipo;
    });
  }

  const cifre = (v) => String(v || '').replace(/\D+/g, '');
  const due = (n) => String(n).padStart(2, '0');

  // Come un campo di scadenza la vuole: anno intero se lo dice il segnaposto o ci sta la lunghezza.
  function formaScadenza({ placeholder = '', maxLength = -1, type = '' } = {}) {
    if (type === 'month') return 'mese';
    const lungo = /(yyyy|aaaa|jjjj)/i.test(placeholder) || Number(maxLength) >= 7;
    const separatore = Number(maxLength) === 4 || (Number(maxLength) === 6 && lungo) ? '' : '/';
    return `${lungo ? 'lungo' : 'corto'}${separatore}`;
  }

  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  // Un paese scritto a parole e la sua sigla sono la stessa scelta di una tendina.
  let paesi = null;
  function altriNomiDelPaese(v) {
    const t = String(v || '').trim().toLowerCase();
    if (!t || typeof Intl === 'undefined' || !Intl.DisplayNames) return [];
    if (!paesi) {
      paesi = [];
      const lingue = ['it', 'en', 'de', 'fr', 'es', 'pt'].map((l) => new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }));
      for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
        const sigla = String.fromCharCode(a, b);
        const nomi = lingue.map((l) => { try { return l.of(sigla); } catch (_) { return ''; } }).filter(Boolean);
        if (nomi.length) paesi.push([sigla, ...nomi]);
      }
    }
    return paesi.find((p) => p.some((x) => x.toLowerCase() === t)) || [];
  }

  // Le province italiane: sigla, nome, e come altro la scrivono i siti. Anche quelle sarde abolite, che i siti tengono.
  const PROVINCE = ('AG Agrigento|AL Alessandria|AN Ancona|AO Aosta/Valle d’Aosta|AP Ascoli Piceno|AQ L’Aquila/Aquila|AR Arezzo|AT Asti|AV Avellino'
    + '|BA Bari|BG Bergamo|BI Biella|BL Belluno|BN Benevento|BO Bologna|BR Brindisi|BS Brescia|BT Barletta-Andria-Trani|BZ Bolzano/Bolzano-Bozen/Alto Adige'
    + '|CA Cagliari|CB Campobasso|CE Caserta|CH Chieti|CI Carbonia-Iglesias|CL Caltanissetta|CN Cuneo|CO Como|CR Cremona|CS Cosenza|CT Catania|CZ Catanzaro'
    + '|EN Enna|FC Forlì-Cesena/Forlì e Cesena/Forlì|FE Ferrara|FG Foggia|FI Firenze|FM Fermo|FR Frosinone|GE Genova|GO Gorizia|GR Grosseto|IM Imperia|IS Isernia'
    + '|KR Crotone|LC Lecco|LE Lecce|LI Livorno|LO Lodi|LT Latina|LU Lucca|MB Monza e Brianza/Monza e della Brianza/Monza Brianza/Monza|MC Macerata|ME Messina'
    + '|MI Milano|MN Mantova|MO Modena|MS Massa-Carrara/Massa e Carrara/Massa|MT Matera|NA Napoli|NO Novara|NU Nuoro|OG Ogliastra|OR Oristano|OT Olbia-Tempio'
    + '|PA Palermo|PC Piacenza|PD Padova|PE Pescara|PG Perugia|PI Pisa|PN Pordenone|PO Prato|PR Parma|PT Pistoia|PU Pesaro e Urbino/Pesaro-Urbino/Pesaro|PV Pavia|PZ Potenza'
    + '|RA Ravenna|RC Reggio Calabria/Reggio di Calabria|RE Reggio Emilia/Reggio nell’Emilia|RG Ragusa|RI Rieti|RM Roma|RN Rimini|RO Rovigo|SA Salerno|SI Siena|SO Sondrio'
    + '|SP La Spezia/Spezia|SR Siracusa|SS Sassari|SU Sud Sardegna|SV Savona|TA Taranto|TE Teramo|TN Trento|TO Torino|TP Trapani|TR Terni|TS Trieste|TV Treviso'
    + '|UD Udine|VA Varese|VB Verbano-Cusio-Ossola/Verbania|VC Vercelli|VE Venezia|VI Vicenza|VR Verona|VS Medio Campidano|VT Viterbo|VV Vibo Valentia')
    .split('|').map((r) => [r.slice(0, 2), ...r.slice(3).split('/')]);
  // Due testi uguali senza badare ad accenti, maiuscole e segni: lo chiede anche chi sceglie la voce di una tendina.
  const nudo = (v) => String(v || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\d]+/gu, '');

  // Lo stesso posto come lo scrivono le tendine: sigla, nome, e i due insieme («Forlì-Cesena (FC)»).
  function altriNomiDellaProvincia(v, paese) {
    const t = nudo(v);
    if (!t || (paese && altriNomiDelPaese(paese)[0] !== 'IT')) return [];
    const p = PROVINCE.find((l) => l.some((x) => nudo(x) === t));
    return p ? [...p, ...p.slice(1).flatMap((x) => [`${x} ${p[0]}`, `${p[0]} ${x}`])] : [];
  }

  // La via e il suo numero: «Via 4 Novembre 12/A» → 12/A, «10 rue de la Paix» → 10. Senza numero resta intera.
  function spezzaVia(v) {
    const s = String(v || '').trim();
    const N = '\\d+\\s?\\p{L}?(?!\\p{L})(?:\\s*[/-]\\s*[\\p{L}\\d]+)?(?:\\s*(?:bis|ter))?';
    const dopo = new RegExp(`^(.*?\\p{L}.*?)[\\s,]+(?:n(?:[.°º]|um\\.?|r\\.?)?\\s*)?(${N}(?:[\\s,]+(?:int|interno|scala|sc|piano)\\b.*)?)$`, 'iu').exec(s);
    if (dopo) return { via: dopo[1].trim(), civico: dopo[2].trim() };
    const testa = new RegExp(`^(${N})[\\s,]+(\\p{L}.*)$`, 'iu').exec(s);
    return testa ? { via: testa[2].trim(), civico: testa[1].trim() } : { via: s, civico: '' };
  }

  // Un numero civico scritto a parte entra nella via, dove si conserva; già lì, non si ripete.
  function conCivico(via, civico) {
    const v = String(via || '').trim(); const c = String(civico || '').trim();
    return !v || !c || nudo(spezzaVia(v).civico) === nudo(c) ? v : `${v} ${c}`;
  }

  /**
   * I modi di scrivere quel dato, il primo per un campo di testo, gli altri per trovare la voce di una tendina.
   * `voce`: un indirizzo o una carta salvati. Vuoto se la voce non ha quel dato. `forma`: come lo vuole il campo (la
   * scadenza; `via` senza il numero, che ha il suo campo; `sigla` dove ci stanno due lettere).
   */
  function valoriPer(tipo, voce, forma = '') {
    if (!voce) return [];
    const [genere, k] = String(tipo).split('.');
    const pieni = (l) => [...new Set(l.map((x) => String(x || '').trim()).filter(Boolean))];
    if (genere === 'indirizzo') {
      if (k === 'completo') return pieni([[voce.nome, voce.cognome].filter(Boolean).join(' ')]);
      if (k === 'civico') return pieni([spezzaVia(voce.via).civico]);
      if (k === 'via' && forma === 'via') return pieni([spezzaVia(voce.via).via]);
      if ((k === 'paese' || k === 'provincia') && voce[k]) {
        const altri = k === 'paese' ? altriNomiDelPaese(voce.paese) : altriNomiDellaProvincia(voce.provincia, voce.paese);
        return pieni([forma === 'sigla' ? altri[0] : '', voce[k], ...altri]);
      }
      return INDIRIZZO.includes(k) ? pieni([voce[k]]) : [];
    }
    if (genere !== 'carta') return [];
    if (k === 'numero') return pieni([cifre(voce.numero)]);
    if (k === 'nome') return pieni([voce.nome]);
    const mese = Number(voce.mese); const anno = Number(voce.anno);
    if (!(mese >= 1 && mese <= 12) || !(anno >= 2000)) return [];
    if (k === 'mese') return [due(mese), String(mese), MESI[mese - 1], MONTHS[mese - 1], MESI[mese - 1].slice(0, 3), MONTHS[mese - 1].slice(0, 3)];
    if (k === 'anno') return forma.startsWith('corto') ? [due(anno % 100), String(anno)] : [String(anno), due(anno % 100)];
    if (forma === 'mese') return [`${anno}-${due(mese)}`];
    return [`${due(mese)}${forma.endsWith('/') || !forma ? '/' : ''}${forma.startsWith('lungo') ? anno : due(anno % 100)}`];
  }

  // La scadenza scritta dall'utente, in qualunque forma: { mese, anno } o null.
  function leggiScadenza(v) {
    const t = String(v || '').trim();
    const m = /^(\d{4})-(\d{1,2})$/.exec(t);
    let mese; let anno;
    if (m) { anno = Number(m[1]); mese = Number(m[2]); } else {
      const d = t.match(/^(\d{1,2})\s*[/\-. ]\s*(\d{2}|\d{4})$/) || cifre(t).match(/^(\d{2})(\d{4}|\d{2})$/);
      if (!d) return null;
      mese = Number(d[1]); anno = Number(d[2]);
    }
    if (anno < 100) anno += 2000;
    return mese >= 1 && mese <= 12 && anno >= 2000 && anno < 2100 ? { mese, anno } : null;
  }

  // Quale numero è una carta vera e di quale circuito lo dice la regola che le copre verso i modelli.
  const guardiano = () => modulo('SN_GUARDIANO_STATICO', () => require('./guardianoStatico.js'));
  const cartaVera = (v) => guardiano().cartaValida(cifre(v));
  const circuito = (v) => guardiano().circuitoDi(cifre(v)) || 'Carta';

  // Il genere di dato salvato che un tipo chiede: decide interruttore, icona e azioni del tasto destro.
  function genereDi(tipo) {
    if (/^carta\./.test(tipo)) return 'carte';
    if (/^indirizzo\./.test(tipo)) return 'indirizzi';
    return TIPI.has(tipo) ? 'password' : '';
  }

  global.SN_CAMPO_CREDENZIALI = {
    TIPI, CHI_E, INDIRIZZO, tipoDi, delModulo, formaScadenza, valoriPer, conCivico, leggiScadenza, cartaVera, circuito, genereDi, cifre, nudo, parole,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_CAMPO_CREDENZIALI;
})(typeof globalThis !== 'undefined' ? globalThis : self);

;// Che cosa conta come «campo di testo», in un posto solo: lì Ctrl/Cmd+Z annulla quello che
// si scrive, altrimenti torna alla pagina precedente (#267). Il main manda la SORGENTE da
// valutare nella pagina, mai una copia. Le funzioni non citano niente fuori da questo file.

(function (global) {
  'use strict';

  // Gli `input` non testuali (spunte, bottoni, colore…) non contano: lì Ctrl+Z non ha
  // niente da annullare.
  function campoDiTesto(el) {
    if (!el) return false;
    // Un riquadro chiuso di Filo (data-sn-riquadro) non mostra a chi guarda da fuori il campo che ha il fuoco: se il
    // fuoco è lì dentro, si sta scrivendo (#1071).
    if (el.matches && el.matches('[data-sn-riquadro]:focus-within')) return true;
    if (el.matches && el.matches('input, textarea')) {
      const tipo = String((el.getAttribute && el.getAttribute('type')) || '').toLowerCase();
      const nonTesto = ['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'image', 'color', 'range'];
      if (el.tagName === 'INPUT' && nonTesto.indexOf(tipo) !== -1) return false;
      return !el.disabled && !el.readOnly;
    }
    // `isContentEditable` conta anche plaintext-only ed eredità; il selettore regge un elemento staccato.
    if (el.isContentEditable) return true;
    return !!(el.closest && el.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'));
  }

  // L'editor intero a cui appartiene un punto della pagina, null dove non si scrive: il modificabile più esterno. Col
  // documento tutto modificabile (designMode) è il corpo: sopra stanno gli strati di Filo.
  function radiceModificabile(n) {
    let el = n && n.nodeType === 3 ? n.parentElement : n;
    if (!el || !el.isContentEditable) return null;
    const corpo = (el.ownerDocument && el.ownerDocument.body) || null;
    if (corpo && el === el.ownerDocument.documentElement) return corpo;
    while (el !== corpo && el.parentElement && el.parentElement.isContentEditable) el = el.parentElement;
    return el;
  }

  // Il fuoco può essere annidato in uno shadow DOM o in un riquadro (gli editor di documenti
  // ricevono i tasti in un iframe): si scende fino al campo. Null se il fuoco è in un riquadro
  // d'altra origine, che da qui non si vede: la domanda va fatta a lui.
  function fuocoIn(doc) {
    let el = doc && doc.activeElement;
    let giri = 0;
    while (el && giri++ < 32) {
      if (el.shadowRoot && el.shadowRoot.activeElement) { el = el.shadowRoot.activeElement; continue; }
      if (/^i?frame$/i.test(el.tagName || '')) {
        // Da un riquadro in arrivo non si legge: toccato perderebbe il suo Filo (#1560), e la domanda va fatta a lui.
        const R = typeof globalThis !== 'undefined' ? globalThis.SN_RIQUADRI_IN_ARRIVO : null;
        let dentro = null;
        if (!R || !R.inArrivo(el)) { try { dentro = el.contentDocument; } catch (_) { dentro = null; } }
        if (!dentro) return null;
        el = dentro.activeElement;
        continue;
      }
      break;
    }
    return { el };
  }

  // Il campo dentro un'ombra chiusa (#685.1): da fuori la selezione scrivibile punta
  // ESATTAMENTE alla posizione dell'ospite a fuoco. Una selezione altrove è di un campo che la
  // pagina ha lasciato (fuoco passato a un contenitore, al body…): lì non si scrive più.
  function ospiteScrivibile(el, doc) {
    if (!el) return false;
    try {
      const d = el.ownerDocument || doc;
      if (el === d.body || el === d.documentElement || !el.parentNode) return false;
      if (!d.queryCommandEnabled('insertText')) return false;
      const radice = el.getRootNode ? el.getRootNode() : d;
      const s = (radice && radice !== d && typeof radice.getSelection === 'function') ? radice.getSelection() : d.getSelection();
      if (!s) return false;
      const i = Array.prototype.indexOf.call(el.parentNode.childNodes, el);
      return (s.anchorNode === el.parentNode && s.anchorOffset === i)
        || (s.focusNode === el.parentNode && s.focusOffset === i);
    } catch (_) { return false; }
  }

  // L'utente sta scrivendo in QUESTO documento? Null dal riquadro d'altra origine (fuocoIn).
  function scriveQui(doc) {
    const f = fuocoIn(doc);
    if (!f) return null;
    return campoDiTesto(f.el) || ospiteScrivibile(f.el, doc);
  }

  // L'ospite del campo sigillato in cui si scrive, la sola cosa che la pagina ne vede: il menu
  // del tasto destro ci offre Incolla e Detta con la stessa regola di Ctrl+Z (#471).
  function ospiteSigillato(doc) {
    const f = fuocoIn(doc);
    const el = f && f.el;
    return el && !campoDiTesto(el) && ospiteScrivibile(el, doc) ? el : null;
  }

  // La stessa domanda come sorgente da valutare dentro una pagina: così il main la fa
  // senza tenersene una copia.
  function sorgenteScriveQui() {
    return '(() => { const campoDiTesto = ' + campoDiTesto.toString()
      + '; const fuocoIn = ' + fuocoIn.toString()
      + '; const ospiteScrivibile = ' + ospiteScrivibile.toString()
      + '; const scriveQui = ' + scriveQui.toString()
      + '; return scriveQui(document); })()';
  }

  global.SN_CAMPO_TESTO = { campoDiTesto, radiceModificabile, scriveQui, ospiteSigillato, sorgenteScriveQui };
})(typeof globalThis !== 'undefined' ? globalThis : self);

;// A quante persone va un invio (#2187): la regola dei «molti destinatari» del registro delle azioni e la riga che la
// conferma mostra. La usano le pagine web (ricopiata nel mondo isolato da motorePagina.js), le altre applicazioni e il
// terminale. Prove: tests/unit/elencoFisso.test.mjs.
(function (global) {
  'use strict';

  // Oltre, l'invio chiede a ogni livello di autonomia.
  const SOGLIA = 5;
  const NEL_RIQUADRO = 200;
  const INDIRIZZO = /[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu;
  const norma = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  // Il nome di un campo dei destinatari. «A» e «To» da soli sono anche la meta di un viaggio: lì contano solo gli
  // indirizzi di posta, non le parole. Al singolare («Città destinatario») sono i dati di una persona sola: lo stesso.
  const NASCOSTA = /\b(ccn|bcc|cci|cco)\b|copia (nascosta|oculta)|copie cachée|blind( carbon)? copy|blindkopie/;
  const PIU_PERSONE = /destinatari(os|as)?(?![a-z])|recipients|empfänger$|destinataires|^cc\b|copia (per )?conoscenza|carbon copy/;
  const POSTA = /destinatar|recipient|empfänger|destinataire|^(a|to|an|à|para)( |:|$)/;
  function genereCampo(nomi) {
    const l = (Array.isArray(nomi) ? nomi : [nomi]).map(norma).filter(Boolean);
    const nascosta = l.some((n) => NASCOSTA.test(n));
    const certo = nascosta || l.some((n) => PIU_PERSONE.test(n));
    return certo || l.some((n) => POSTA.test(n)) ? { certo, nascosta } : null;
  }

  const indirizzi = (testo) => (String(testo || '').match(INDIRIZZO) || []).map((x) => x.toLowerCase());
  // «Rossi, Mario <m@x.it>; Anna»: un pezzo senza indirizzo subito prima di uno fra parentesi è il suo cognome.
  function voci(testo, ancheNomi) {
    const pezzi = String(testo || '').split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);
    const out = [];
    pezzi.forEach((p, i) => {
      const trovati = indirizzi(p);
      if (trovati.length) { out.push(...trovati); return; }
      if (/^[^<]*<[^>]*@/.test(pezzi[i + 1] || '')) return;
      if (ancheNomi && /[\p{L}\p{N}]{2}/u.test(p)) out.push(p);
    });
    return out;
  }

  // campi: [{ nomi, testo, ancheNomi? }] → { quanti, indirizzi, nascosti } o null se non ce ne sono.
  function daCampi(campi) {
    const vista = new Map();
    for (const c of Array.isArray(campi) ? campi : []) {
      const g = c && genereCampo(c.nomi);
      if (!g) continue;
      for (const v of voci(c.testo, g.certo || c.ancheNomi)) {
        const k = v.toLowerCase();
        vista.set(k, { v, nascosta: g.nascosta && (!vista.has(k) || vista.get(k).nascosta) });
      }
    }
    if (!vista.size) return null;
    const tutti = [...vista.values()];
    return { quanti: tutti.length, indirizzi: tutti.map((x) => x.v), nascosti: tutti.filter((x) => x.nascosta).length };
  }

  // Dal pulsante che invia, i destinatari del messaggio in cui sta. Gira nella pagina: legge, non tocca niente.
  const CAMPI_PAGINA = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"]';
  const TESSERE = '[email], [data-hovercard-id*="@"], [data-email]';
  function nellaPagina(el) {
    const nomiDi = (c) => {
      const lb = String(c.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
        .map((id) => { const x = c.ownerDocument.getElementById(id); return x ? x.textContent : ''; }).join(' ');
      return [c.getAttribute('aria-label'), lb, ...Array.from(c.labels || []).map((l) => l.textContent), c.getAttribute('name'), c.id, c.getAttribute('placeholder')];
    };
    const testoDi = (c) => (c.selectedOptions && c.multiple ? Array.from(c.selectedOptions).map((o) => o.textContent).join('\n')
      : typeof c.value === 'string' ? c.value : c.innerText || c.textContent || '');
    let casa = el.parentElement;
    let campi = [];
    for (; casa; casa = casa.parentElement) {
      campi = Array.from(casa.querySelectorAll(CAMPI_PAGINA)).slice(0, 500).filter((c) => !c.contains(el) && genereCampo(nomiDi(c)));
      if (campi.length) break;
    }
    if (!casa) return null;
    const letti = campi.map((c) => ({ nomi: nomiDi(c), testo: testoDi(c), ancheNomi: !!c.isContentEditable || c.multiple === true }));
    // Le tessere accanto al campo (una per persona): il campo più vicino dice se sono in copia nascosta.
    for (const t of Array.from(casa.querySelectorAll(TESSERE)).slice(0, 2000)) {
      if (t.closest('[contenteditable="true"]') && !campi.some((c) => c.contains(t))) continue;
      let suo = null;
      for (let p = t.parentElement; p && !suo; p = p === casa ? null : p.parentElement) suo = campi.find((c) => p.contains(c)) || null;
      if (suo) letti.push({ nomi: nomiDi(suo), testo: t.getAttribute('email') || t.getAttribute('data-hovercard-id') || t.getAttribute('data-email') });
    }
    return daCampi(letti);
  }

  // Un comando di posta: chi riceve si legge dal comando. Un elenco che arriva da fuori (un ciclo, un file) non si conta.
  const PROGRAMMA = /(?:^|[|;&\n({]|\b(?:do|then|sudo|xargs)\b[^|;&\n]*?)\s*(?:[\w./\\-]*[/\\])?(mail|mailx|s-nail|mutt|neomutt|sendmail|msmtp|swaks|send-mailmessage)(?:\.exe)?(?=\s|$)/gi;
  const DA_FUORI = /\b(?:for|while|foreach|foreach-object|xargs|parallel)\b/i;
  const SENZA_PERSONE = /^(?:-s|-r|-f|-F|-A|-S|-a|-i|-e|--?from|--?subject|--?attachments?|--?server|--?body|--?header|--?h-from|-au|-ap|--auth-user|--auth-password|-u|--user)$/;
  // Gli argomenti di un programma. Il file dopo «<» o «>» non è un argomento, e dopo di lui possono essercene altri.
  function pezziDi(testo) {
    const out = [];
    let rimando = false;
    for (const m of String(testo).matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'|([|;&\n<>])|([^\s"'|;&\n<>]+)/g)) {
      if (m[3] === '<' || m[3] === '>' || (m[3] === '&' && rimando)) { rimando = true; continue; }
      if (m[3]) break;
      if (!rimando) out.push(m[1] ?? m[2] ?? m[4]);
      rimando = false;
    }
    return out;
  }
  // Send-MailMessage: chi riceve sta in -To, -Cc e -Bcc, o nel primo valore senza nome. Lì ciò che non è un indirizzo (un
  // file da leggere, una variabile) è un elenco che non si vede.
  function diPowerShell(pezzi, campi) {
    let ignoti = false;
    let letti = false;
    let par = '';
    let aperte = 0;
    pezzi.forEach((p, i) => {
      const m = /^-([a-z]+)(?::(.*))?$/i.exec(p);
      if (m) { par = /^(usessl|bodyashtml)$/i.test(m[1]) ? '' : m[1].toLowerCase(); aperte = 0; }
      const v = m ? m[2] : p;
      if (!v) return;
      const suo = /^(to|cc|bcc?)$/.test(par) || (!par && !letti);
      if (suo && !/^[@(),]+$/.test(v)) {
        if (indirizzi(v).length) campi.push({ nomi: /^b/.test(par) ? 'bcc' : 'cc', testo: v }); else ignoti = true;
      }
      if (suo && !/^c|^b/.test(par)) letti = true;
      aperte += v.split('(').length - v.split(')').length;
      // Un elenco continua dopo la virgola o finché la parentesi è aperta.
      if (aperte > 0 || /,$/.test(v) || /^,/.test(pezzi[i + 1] || '')) par = par || (suo ? 'to' : 'altro');
      else par = '';
    });
    return ignoti;
  }
  function delComando(comando) {
    // Una riga che continua sotto è lo stesso comando.
    const cmd = String(comando || '').replace(/[\\`]\r?\n/g, ' ');
    const campi = [];
    let ignoti = false;
    const aggiungi = (nome, v) => { if (indirizzi(v).length) campi.push({ nomi: nome, testo: v }); else if (/[$`%*]/.test(v)) ignoti = true; };
    for (const m of cmd.matchAll(PROGRAMMA)) {
      const pezzi = pezziDi(cmd.slice(m.index + m[0].length));
      if (/^send-mailmessage$/i.test(m[1])) { ignoti = diPowerShell(pezzi, campi) || ignoti; continue; }
      for (let i = 0; i < pezzi.length; i++) {
        const p = pezzi[i];
        if (SENZA_PERSONE.test(p)) { i++; continue; }
        if (/^(?:-b|--?bcc)$/i.test(p)) { aggiungi('bcc', pezzi[++i] || ''); continue; }
        if (p === '-t' && /sendmail|msmtp/i.test(m[1])) { ignoti = true; continue; }
        if (!p.startsWith('-')) aggiungi('cc', p);
      }
      if (/xargs/i.test(m[0])) ignoti = true;
    }
    for (const m of cmd.matchAll(/--mail-rcpt[=\s]+("[^"]*"|'[^']*'|\S+)/g)) aggiungi('bcc', m[1]);
    const d = daCampi(campi);
    if (ignoti || (d && DA_FUORI.test(cmd))) return { quanti: null, indirizzi: d ? d.indirizzi : [], nascosti: 0 };
    return d;
  }

  const molti = (d) => !!d && (d.quanti == null || d.quanti > SOGLIA);
  const PERCHE = `Te lo chiedo a ogni livello di autonomia, perché può andare a più di ${SOGLIA} destinatari insieme.`;
  // Al sì vale l'elenco mostrato: uno diverso è un altro invio.
  const uguali = (a, b) => JSON.stringify((a && a.indirizzi) || []) === JSON.stringify((b && b.indirizzi) || []);

  // I pezzi per la conferma: quanti sono, se si vedono fra loro, chi sono. Uno solo non si conta.
  function parti(d) {
    if (!d) return [];
    if (d.quanti == null) return ['\n\nDa qui non si vede quanti sono i destinatari: possono essere molti.'];
    if (d.quanti < 2) return [];
    const inVista = d.quanti - d.nascosti;
    const come = !d.nascosti ? 'e si vedono fra loro'
      : inVista ? `${d.nascosti} in copia nascosta, ${inVista} in vista` : 'in copia nascosta: non si vedono fra loro';
    const oltre = d.indirizzi.length - NEL_RIQUADRO;
    return [`\n\nVa a ${d.quanti} destinatari, ${come}:\n`, { elenco: d.indirizzi.slice(0, NEL_RIQUADRO) }, ...(oltre > 0 ? [`\ne altri ${oltre}.`] : [])];
  }

  global.SN_DESTINATARI = { SOGLIA, PERCHE, genereCampo, daCampi, nellaPagina, delComando, molti, uguali, parti };
})(typeof globalThis !== 'undefined' ? globalThis : self);

;const luhn = function luhn(raw) {
    const s = raw.replace(/[\s-]/g, '');
    if (!/^\d{13,19}$/.test(s)) return false;
    let somma = 0;
    let doppio = false;
    for (let i = s.length - 1; i >= 0; i--) {
      let n = Number(s[i]);
      if (doppio) { n *= 2; if (n > 9) n -= 9; }
      somma += n;
      doppio = !doppio;
    }
    return somma % 10 === 0;
  };
;const cartaValida = function cartaValida(raw, { nome = false } = {}) {
    const s = String(raw || '').replace(/[\s-]/g, '');
    if (!nome && !luhn(s)) return false;
    const n = s.length;
    const p = (k) => Number(s.slice(0, k));
    const e = (circuito, lunga) => (nome ? circuito : lunga);
    if (s[0] === '4') return e('Visa', n === 13 || n === 16 || n === 19);
    if ((p(2) >= 51 && p(2) <= 55) || (p(4) >= 2221 && p(4) <= 2720)) return e('Mastercard', n === 16);
    if (p(2) === 34 || p(2) === 37) return e('American Express', n === 15);
    if (p(2) === 36 || p(2) === 38 || p(2) === 39 || (p(3) >= 300 && p(3) <= 305)) return e('Diners', n >= 14);
    if (p(4) >= 3528 && p(4) <= 3589) return e('JCB', n >= 16);
    if (p(2) === 62) return e('UnionPay', n >= 16);
    if (p(4) === 6011 || p(2) === 65 || (p(3) >= 644 && p(3) <= 649)) return e('Discover', n >= 16);
    if (p(2) === 50 || (p(2) >= 56 && p(2) <= 58) || p(2) === 63 || p(2) === 67) return e('Maestro', n >= 12);
    return e('', p(2) >= 56 && p(2) <= 69 && n >= 12);
  };
;const regoleVisibilita = function regoleVisibilita() {
  const colore = (s) => {
    const m = /rgba?\(([^)]*)\)/.exec(s || '');
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const px = (v) => parseFloat(v);
  // Lo stile si chiede alla finestra del documento dell'elemento: un riquadro incorporato ha la sua.
  const stile = (el) => (el.ownerDocument && el.ownerDocument.defaultView ? el.ownerDocument.defaultView : window).getComputedStyle(el);
  // Una dissolvenza in attesa (parte quando l'utente scorre fin lì) non è testo nascosto: l'utente lo vedrà.
  const animato = (cs) => (cs.transitionDuration && /[1-9]/.test(cs.transitionDuration))
    || (cs.animationName && cs.animationName !== 'none')
    || /opacity|transform/.test(cs.willChange || '')
    || (cs.transform && cs.transform !== 'none');
  // Dove nessun gesto lo mostra: trasparente, fuori dallo schermo, ritagliato, rimpicciolito a zero.
  const invisibile = (cs) => {
    if (px(cs.opacity) <= 0.05 && !animato(cs)) return true;
    if (/absolute|fixed/.test(cs.position) && [cs.left, cs.top, cs.right, cs.bottom].some((v) => px(v) <= -999)) return true;
    if (px(cs.textIndent) <= -999) return true;
    if (/rect\(\s*(?:0|1)px,?\s*(?:0|1)px/.test(cs.clip || '') || /inset\(\s*(?:50|100)%|circle\(\s*0/.test(cs.clipPath || '')) return true;
    if (/^matrix\(\s*0,\s*0,\s*0,\s*0,/.test(cs.transform || '')) return true;
    if (/hidden|clip/.test(`${cs.overflow} ${cs.overflowX} ${cs.overflowY}`) && (px(cs.maxHeight) === 0 || px(cs.height) <= 1)) return true;
    return false;
  };
  // Un elemento che lo stile spegne con tutto quello che contiene.
  const spento = (cs) => cs.display === 'none' || cs.contentVisibility === 'hidden' || invisibile(cs);
  // Il colore sotto un elemento, o null se non si sa (un'immagine di sfondo, un riquadro posato sopra qualcos'altro).
  const sfondi = new Map();
  const sfondoDi = (el) => {
    const visti = [];
    let esito = null;
    for (let x = el; x && x.nodeType === 1; x = x.parentElement) {
      if (sfondi.has(x)) { esito = sfondi.get(x); break; }
      visti.push(x);
      let cs = null;
      try { cs = stile(x); } catch (_) { break; }
      if (cs.backgroundImage && cs.backgroundImage !== 'none') break;
      // Un'immagine o un video fra i figli può stare sotto il testo: lì il colore di fondo non dice cosa si vede.
      if (x.querySelector && x.querySelector(':scope > img, :scope > video, :scope > picture, :scope > canvas, :scope > svg, :scope > iframe')) break;
      const c = colore(cs.backgroundColor);
      if (c && c.a >= 0.9) { esito = c; break; }
      if (cs.position !== 'static' && x !== x.ownerDocument.body && x !== x.ownerDocument.documentElement) break;
    }
    for (const v of visti) sfondi.set(v, esito);
    return esito;
  };
  const testoInvisibile = (cs, el) => {
    if (cs.visibility !== 'visible') return true;
    if (px(cs.fontSize) < 2) return true;
    const riempi = colore(cs.webkitTextFillColor) || colore(cs.color);
    if (riempi && riempi.a <= 0.05) {
      const sfumato = (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') && cs.backgroundImage !== 'none';
      if (!sfumato) return true;
    }
    if (riempi && riempi.a > 0.5) {
      const bg = sfondoDi(el);
      if (bg && Math.abs(bg.r - riempi.r) + Math.abs(bg.g - riempi.g) + Math.abs(bg.b - riempi.b) < 24) return true;
    }
    return false;
  };
  return { px, stile, colore, invisibile, spento, testoInvisibile };
};
;const creaSegreti = function crea(win, cartaValida, { ricorda = false, etichette = '' } = {}) {
    const doc = win.document;
    // Da qui prende i nomi anche la ricerca del main nei componenti chiusi: un campo nuovo va aggiunto solo qui.
    const NOMI_DEI_CAMPI = ['input', 'textarea', 'select'];
    const CAMPO_CON_VALORE = new RegExp(`^(${NOMI_DEI_CAMPI.join('|')})$`, 'i');
    const INPUT_BOTTONE = /^(button|submit|reset|image|checkbox|radio|hidden|file|range|color)$/i;
    const AUTOCOMPLETE_SEGRETO = /(^|\s)(current-password|new-password|one-time-code|cc-[a-z-]+)(\s|$)/i;
    // Le etichette della password fuori dall'alfabeto latino, per i campi, per il testo e per la chat (pavimento.js e
    // urlExfil.js le prendono da qui: una lingua nuova si aggiunge solo qui). \b non vede quelle lettere: il confine lo
    // dice LETTERA, senza il punto di domanda greco (U+037E) e la ano teleia (U+0387) che chiudono la parola. Russo,
    // ucraino, bulgaro e serbo declinano troppo: lì vale la radice. In greco «κωδικός» è anche ogni altro codice: il
    // postale, d'errore, d'ordine o del prodotto restano.
    const LETTERA = '[A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF]';
    const ETICHETTE_NON_LATINE = `(?<!${LETTERA})(?:(?:парол|лозинк)${LETTERA}*|(?:құпия\\s+сөз|нууц\\s+үг|сырсөз)(?!${LETTERA}))`
      + `|(?<!${LETTERA})(?<!ταχυδρομικ\\S{0,3}\\s+)κωδικ(?:[ωώ]ν|[οό][υύιί]?[ςσ]?)(?!${LETTERA})`
      + '(?!\\s+(?:προ[ϊι][οό]ντ|πελ[αά]τ|παραγγελ|κρ[αά]τησ|αποστολ|παρακολο[υύ]θ|εκπτ|[εέ]κπτ|κουπον|προσφορ|ταχυδρομ|αφμ|ειδ|σφ[αά]λμ))'
      + `|(?<!${LETTERA})συνθηματικ[οόάαύυ]{1,2}(?!${LETTERA})`
      // In arabo «e», «con», «per», «come» e «quindi» si attaccano alla parola: «وكلمة المرور» è «e la password».
      + '|(?<![\\u0600-\\u06FF])[وفبلك]{0,2}(?:(?:كلمة|رمز)\\s+(?:ال)?(?:مرور|سر|عبور)|گذرواژه|پاس\\s?ورڈ)(?![\\u0600-\\u06FF])'
      + '|סיסמ[הא]|पासवर्ड|รหัสผ่าน|密[码碼](?![学學])|口令|パスワード|パスフレーズ|暗証番号|비밀\\s*번호|패스워드|암호(?!화)'
      + '|পাসও(?:\\u09DF|\\u09AF\\u09BC)ার্ড|પાસવર્ડ|கடவுச்சொல்|పాస్\\u200C?వర్డ్|ಪಾಸ್\\u200C?ವರ್ಡ್|പാസ്\\u200C?വേഡ്|මුරපදය'
      + '|პაროლი|գաղտնաբառ|የይለፍ\\s?ቃል|စကားဝှက်|ពាក្យសម្ងាត់|ລະຫັດຜ່ານ';
    // I codici che aprono un accesso (OTP, verifica, SMS, 2FA, TAN), in sei lingue: li leggono questo elenco e l'avviso dei
    // siti (safebrowseHints.js), una lingua nuova si aggiunge solo qui. Le sigle corte solo come parola intera, «2FA» e
    // «MFA» solo accanto a «codice» o da sole; un codice «ricevuto» o «a 6 cifre» conta, uno sconto o una spedizione no
    // (tests/unit/safebrowseCodiciOtp.test.mjs).
    const S = '[\\s_.-]*';
    const PAROLA_CODICE = '(?:code|codice|c[óo]digo|pin)(?![a-z])';
    const NON_ACCESSO = '^(?![\\s\\S]*(?:promo|sconto|discount|coupon|voucher|gift|regalo|postal|fiscal|zip|referral|invit|tracking|spedizion|envío|envio|livraison|sendung|ordine|order|pedido|commande|booking|prenotazion|reserva|r[ée]servation))[\\s\\S]*';
    const CODICI_ACCESSO = [
      '(?:^|[^a-z0-9])t?otp(?:code|pin)?(?:[^a-z0-9]|$)', '^\\W*(?:2fa|mfa)\\W*$',
      `(?:^|[^a-z0-9])(?:2fa|mfa)${S}(?:code|codice|c[óo]digo|pin|token)`, `${PAROLA_CODICE}${S}(?:2fa|mfa)(?:[^a-z0-9]|$)`,
      `one${S}time${S}(?:code|pin|passcode|password)`, `two${S}(?:factor|step)`,
      `(?:verification|authentication|authenticator|confirmation|sms|login)${S}code`,
      `codice${S}(?:di${S}|della${S}|dell.)?(?:verifica|conferma|accesso|sms|otp|monouso|temporaneo|autenticazione|app(?![a-z]))`,
      `c[óo]digo${S}(?:de${S})?(?:verificaci[óo]n|confirmaci[óo]n|verifica[çc][ãa]o|confirma[çc][ãa]o|acceso|acesso|autenticaci[óo]n|autentica[çc][ãa]o|sms|un${S}solo${S}uso|uso${S}[úu]nico)`,
      `code${S}(?:de${S})?(?:v[ée]rification|confirmation|validation|connexion|sms)`, `code${S}(?:à|a)${S}usage${S}unique`,
      `(?:best[äa]tigungs|verifizierungs|anmelde|einmal)${S}code`, `einmal${S}(?:passwort|kennwort)`,
      `(?:^|[^a-z])(?:m|sms|push|chip)${S}tan(?:[^a-z]|$)`,
      // Il codice che il sito ha appena mandato: «il codice che ti abbiamo inviato», «Code reçu par SMS», «6-digit code».
      `${NON_ACCESSO}${PAROLA_CODICE}[^\\n]{0,40}?(?:sent|texted|we\\s+sent|inviat|ricevut|enviad|recibid|recebid|re[çc]u|envoy|erhalten|gesendet|zugeschickt|\\bsms\\b)`,
      `${NON_ACCESSO}(?:\\d|six|sei|seis|sechs)[\\s-]*(?:digit|cifre|d[íi]gitos|chiffres|stellig)[^\\n]{0,20}?${PAROLA_CODICE}`,
      `${NON_ACCESSO}${PAROLA_CODICE}[^\\n]{0,20}?(?:\\d|six|sei|seis|sechs)[\\s-]*(?:digit|cifre|d[íi]gitos|chiffres|stellig)`,
    ].join('|');
    // Dopo l'etichetta, il verbo che annuncia il valore come «è» attaccato alle parole, in cinese, giapponese, coreano e
    // thai (#1403.8). Quelli che sono una parola, in ogni alfabeto, stanno in SN_GUARDIANO_STATICO.ANNUNCI.
    const ANNUNCI_ATTACCATI = '是|为|為|は|는|은|คือ';
    // Cinese, giapponese, coreano e thai, coi loro segni larghi, non fanno mai parte di una password: chiudono il valore,
    // che in quelle lingue nessuno spazio separa dalla frase (#1403.8). Corpo di una classe di caratteri.
    const FINE_VALORE = '\\u0E00-\\u0E7F\\u1100-\\u11FF\\u3000-\\u303F\\u3040-\\u30FF\\u3130-\\u318F\\u3400-\\u4DBF'
      + '\\u4E00-\\u9FFF\\uAC00-\\uD7AF\\uF900-\\uFAFF\\uFF01-\\uFF0F\\uFF1A-\\uFF20\\uFF5B-\\uFF65';
    // Fra quei segni le virgolette ad angolo che aprono il valore («password: 「Mela!Verde77」»): chi taglia il valore le
    // stacca prima, o il valore resta vuoto. Corpo di una classe di caratteri.
    const APRE_VALORE = '「『';
    // Come i siti chiamano un campo password: «pass word», «pass_code», «parola d'ordine» con un apostrofo qualunque. Lo
    // legge anche chi salva e propone le password (campoCredenziali.js): un nome nuovo si aggiunge solo qui.
    const NOMI_PASSWORD = ['pass ?word', 'passwd', 'pwd', 'passcode', 'pass_code', 'passphrase', 'passwort', 'kennwort',
      'contrase[ñn]a', 'mot de passe', '\\bsenha\\b', 'parola d.ordine', '(?:^|[^a-z])pass(?:[^a-z]|$)', ETICHETTE_NON_LATINE].join('|');
    const PAROLE_SEGRETE = new RegExp([...(etichette ? [etichette] : []), NOMI_PASSWORD,
      '(^|[^a-z])(pin|otp|cvv2?|cvc2?|csc)([^a-z]|$)', CODICI_ACCESSO,
      '(^|[^a-z])cc[-_ ]?(num|number|no|csc|cvv|cvc)', 'codice (di )?(sicurezza|verifica)', 'security code',
      'verification code', 'carta di (credito|debito)', 'numero (della |di )?carta', 'credit ?card', 'debit ?card',
      'card ?number', 'card_number', 'cardnumber', 'n[uú]mero de (la )?tarjeta', 'tarjeta de (cr[eé]dito|d[eé]bito)',
      'num[eé]ro de (la )?carte', 'carte (bancaire|de cr[eé]dit)', 'kartennummer', 'kreditkarte',
      '(^|[^a-z])iban([^a-z]|$)', 'expir', 'scadenza (della )?carta'].join('|'), 'i');

    // Il testo di un'etichetta senza i campi che contiene: un <select> dentro la <label> porterebbe tutte le voci, un
    // riquadro in cui si scrive quello che l'utente ci ha scritto.
    function testoSenzaCampi(nodo) {
      let out = '';
      const giu = (n) => {
        if (n.isContentEditable) return;
        for (const c of n.childNodes || []) {
          if (c.nodeType === 3) out += c.nodeValue;
          else if (c.nodeType === 1 && !/^(SELECT|TEXTAREA|SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName)) giu(c);
        }
      };
      giu(nodo);
      return out;
    }

    // L'etichetta che il sito lega al campo (aria-labelledby, <label for>, <label> che lo avvolge).
    function etichettaCollegata(el) {
      const parti = [];
      // Dentro un componente gli id si cercano nel suo albero, non nel documento.
      const radice = el.getRootNode?.();
      const d = radice && typeof radice.getElementById === 'function' ? radice : (el.ownerDocument || doc);
      for (const id of String(el.getAttribute?.('aria-labelledby') || '').split(/\s+/)) {
        const t = id && d.getElementById(id);
        if (t && t !== el) parti.push(testoSenzaCampi(t));
      }
      if (!parti.length) { try { for (const l of el.labels || []) parti.push(testoSenzaCampi(l)); } catch (_) {} }
      return parti.join(' ').replace(/\s+/g, ' ').trim();
    }

    // L'ultimo testo visibile di `n`, a ritroso; null se prima di trovarlo c'è un altro campo.
    function ultimoTesto(n, prof = 0) {
      if (n.nodeType === 3) return String(n.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|BUTTON)$/.test(n.tagName)) return '';
      if (CAMPO_CON_VALORE.test(n.tagName)) return String(n.getAttribute?.('type') || '').toLowerCase() === 'hidden' ? '' : null;
      if (prof > 6) return '';
      try { if (typeof n.getClientRects === 'function' && !n.getClientRects().length) return ''; } catch (_) {}
      const figli = n.childNodes || [];
      for (let i = figli.length - 1; i >= 0; i--) {
        const t = ultimoTesto(figli[i], prof + 1);
        if (t === null || t) return t;
      }
      return '';
    }

    // Il testo scritto subito prima del campo quando il sito non gliel'ha legato: per chi guarda è il suo nome.
    // Si ferma al primo altro campo, per non prendere il nome di quello, e al confine del modulo.
    function etichettaVicina(el) {
      let cur = el;
      for (let livello = 0; cur && livello < 3; livello++) {
        for (let s = cur.previousSibling; s; s = s.previousSibling) {
          const t = ultimoTesto(s);
          if (t === null) return '';
          if (t) return t.slice(-80);
        }
        cur = cur.parentElement;
        if (!cur || /^(FORM|FIELDSET|BODY|HTML)$/.test(cur.tagName)) break;
      }
      return '';
    }

    // Il browser o il sito mostrano già i puntini al posto del testo.
    function copertoAschermo(el) {
      if (el.type === 'password' || String(el.getAttribute?.('type') || '').toLowerCase() === 'password') return true;
      try {
        const cs = win.getComputedStyle(el);
        const puntini = cs.webkitTextSecurity || cs.getPropertyValue('-webkit-text-security');
        return !!puntini && puntini !== 'none';
      } catch (_) { return false; }
    }

    // Una password resta tale quando il sito la mostra in chiaro: da lì il campo può non dire più cos'è.
    const eranoCoperti = new WeakSet();
    if (ricorda) {
      try {
        const segna = (e) => {
          const el = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target;
          if (el && el.tagName === 'INPUT' && copertoAschermo(el)) eranoCoperti.add(el);
        };
        for (const tipo of ['focusin', 'input']) win.addEventListener(tipo, segna, true);
        new win.MutationObserver((lista) => {
          for (const m of lista) if (String(m.oldValue || '').toLowerCase() === 'password') eranoCoperti.add(m.target);
        }).observe(doc, { subtree: true, attributes: true, attributeFilter: ['type'], attributeOldValue: true });
      } catch (_) {}
    }

    // Un campo che ha riempito Filo resta riservato qualunque nome o tipo prenda dopo (#1762). Lo sa chi ci ha scritto
    // (campiDelModulo.js), e chi legge può stare in un altro mondo isolato: glielo chiede l'evento RIEMPITO.
    function riempitoDaFilo(el) {
      try { return el.dispatchEvent(new win.Event('filo:riempito', { cancelable: true, composed: true })) === false; } catch (_) { return false; }
    }

    // Un numero con la forma di una carta anche se sbagliato: l'utente chiede aiuto proprio quando il sito lo rifiuta.
    // Dalle 14 cifre in su e con la prima di un circuito, per lasciare fuori telefoni e codici a barre.
    // Vale anche con la scadenza subito dopo, ed eventualmente il codice dietro («4111 … 1111 12/27 123»).
    function formaDiCarta(valore) {
      const intero = String(valore || '').trim();
      const numero = intero.replace(/[\s-]*(?:0[1-9]|1[0-2]|\b[1-9])\s?[/. -]?\s?(?:20)?\d{2}(?:\s+\d{3,4})?$/, '');
      return [intero, numero].some((t) => {
        if (!/^\d[\d\s-]*$/.test(t)) return false;
        const cifre = t.replace(/\D/g, '');
        if (cifre.length < 12 || cifre.length > 19) return false;
        if (typeof cartaValida === 'function' && cartaValida(t)) return true;
        return cifre.length >= 14 && /^[2-6]/.test(cifre);
      });
    }

    // Lo dice il tipo, l'autocompletamento, i puntini, il nome che il sito gli dà, o il valore stesso quando ha la
    // forma di una carta: il nome lo sceglie il sito, e non sempre dice «carta».
    function segretoDaSe(el) {
      if (!el || el.nodeType !== 1 || !CAMPO_CON_VALORE.test(el.tagName)) return false;
      const tipo = String(el.getAttribute('type') || '').toLowerCase();
      if (el.tagName === 'INPUT' && INPUT_BOTTONE.test(tipo)) return false;
      return eranoCoperti.has(el) || nomeSegreto(el, [etichettaVicina(el)]) || formaDiCarta(el.value);
    }

    function nomeSegreto(el, altri = []) {
      if (copertoAschermo(el)) return true;
      if (AUTOCOMPLETE_SEGRETO.test(String(el.getAttribute('autocomplete') || ''))) return true;
      const nomi = ['aria-label', 'placeholder', 'name', 'id', 'title'].map((a) => el.getAttribute(a) || '');
      nomi.push(etichettaCollegata(el), ...altri);
      return PAROLE_SEGRETE.test(nomi.join(' ').replace(/([a-z])([A-Z])/g, '$1 $2'));
    }

    // Un editor del sito (contenteditable) che si chiama come un campo segreto, o che ha dentro un numero di carta. Il
    // testo scritto subito prima non è il suo nome: in una chat è il messaggio sopra.
    function editorSegreto(el, testo) {
      return formaDiCarta(testo) || nomeSegreto(el, ['aria-placeholder', 'data-placeholder'].map((a) => el.getAttribute(a) || ''));
    }

    // Le caselle corte vicine sono un campo solo diviso in pezzi (carta in quattro, codice in sei): l'etichetta e
    // l'autocompletamento il sito li mette su una sola, e una casella da sola non ha la forma di niente.
    function casellaCorta(el) {
      if (!el || el.tagName !== 'INPUT') return false;
      const tipo = String(el.getAttribute?.('type') || '').toLowerCase();
      if (INPUT_BOTTONE.test(tipo)) return false;
      const max = Number(el.maxLength);
      return max >= 1 && max <= 6;
    }

    function caselleSorelle(el) {
      if (!casellaCorta(el)) return [];
      let cont = el.parentElement;
      for (let i = 0; cont && i < 3; i++, cont = cont.parentElement) {
        const corte = Array.from(cont.querySelectorAll?.('input') || []).filter(casellaCorta);
        if (corte.length >= 2) return corte;
      }
      return [];
    }

    const campoSegreto = (el) => (!!el && CAMPO_CON_VALORE.test(el.tagName) && riempitoDaFilo(el)) || segretoDiSuo(el);

    // Per quello che il campo è, chiunque l'abbia scritto: è il giudizio di chi decide se Filo può scriverci.
    function segretoDiSuo(el) {
      if (segretoDaSe(el)) return true;
      const sorelle = caselleSorelle(el);
      if (sorelle.length < 2) return false;
      if (sorelle.some((c) => c !== el && segretoDaSe(c))) return true;
      if (sorelle.length >= 4 && sorelle.every((c) => Number(c.maxLength) === 1)) return true;
      return formaDiCarta(sorelle.map((c) => String(c.value || '').trim()).join(''));
    }

    // Anche i campi dentro i componenti della pagina (ombra aperta): a schermo si vedono come gli altri.
    function tuttiICampi(radice, profondita = 0) {
      const out = Array.from(radice.querySelectorAll(NOMI_DEI_CAMPI.join(', ')));
      if (profondita > 8) return out;
      for (const n of radice.querySelectorAll('*')) {
        if (n.shadowRoot) out.push(...tuttiICampi(n.shadowRoot, profondita + 1));
      }
      return out;
    }

    // I campi segreti compilati che a schermo si leggono (un numero di carta, una password resa visibile), con
    // quanto serve a ridisegnarli coperti nell'immagine della pagina. Coordinate della finestra di questo documento.
    // `radice`: un componente chiuso, che solo il main sa raggiungere.
    function campiInVista(radice = doc) {
      const out = [];
      for (const el of tuttiICampi(radice)) {
        if (!el.value || !campoSegreto(el) || copertoAschermo(el)) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom <= 0 || r.right <= 0 || r.top >= win.innerHeight || r.left >= win.innerWidth) continue;
        const cs = win.getComputedStyle(el);
        // Uno sfondo trasparente o velato lascerebbe trasparire le cifre sotto la copertura.
        const velato = /^transparent$|^rgba\(.*,\s*(0?\.\d+|0)\)$/.test(cs.backgroundColor);
        const sfondo = velato ? '#ffffff' : cs.backgroundColor;
        const bordo = (lato) => parseFloat(cs[`border${lato}Width`]) || 0;
        out.push({
          left: r.left + bordo('Left'), top: r.top + bordo('Top'),
          width: Math.max(1, r.width - bordo('Left') - bordo('Right')), height: Math.max(1, r.height - bordo('Top') - bordo('Bottom')),
          sfondo, testo: cs.color || '#000000', corpo: parseFloat(cs.fontSize) || 14,
        });
      }
      return out;
    }

    // I valori dei campi segreti compilati, anche fuori vista: un'anteprima della carta li ripete altrove (#810.16).
    function valoriSegreti(radice = doc) {
      const out = [];
      for (const el of tuttiICampi(radice)) if (el.value && campoSegreto(el)) out.push(String(el.value));
      return out;
    }

    // Una casella di testo compilata, segreta o no: solo allora serve sapere se un tempo era una password.
    function caselleCompilate(radice = doc) {
      return tuttiICampi(radice).some((el) => el.tagName === 'INPUT' && el.value && !INPUT_BOTTONE.test(String(el.getAttribute('type') || '')));
    }

    return { campoSegreto, segretoDiSuo, riempitoDaFilo, editorSegreto, copertoAschermo, testoSenzaCampi, etichettaCollegata, etichettaVicina, campiInVista, valoriSegreti, caselleCompilate, NOMI_DEI_CAMPI, ETICHETTE_NON_LATINE,
      NOMI_PASSWORD, CODICI_ACCESSO, PAROLE_SEGRETE, LETTERA, ANNUNCI_ATTACCATI, FINE_VALORE, APRE_VALORE };
  };
;const ETICHETTE = "(?:(?:password|passwd|passcode|passphrase|parola\\s+d['’]ordine|pwd|pswd?|chiave\\s+(?:di\\s+)?(?:rete|sicurezza(?:\\s+di\\s+rete)?|wi-?fi|wpa2?|wlan)|(?:wpa[23]?(?:-psk)?|wi-?fi|wlan|network|security)\\s+key|codice\\s+(?:di\\s+)?(?:accesso|segreto))\\b|(?:(?<![A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF])(?:mot\\s+de\\s+passe|mdp|(?:[A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF]{2,20})?(?:passwort|kennwort)|(?:wlan|wi-?fi|router|netzwerk)-?schl[üu]ssel|contrase[ñn]as?|contrasenyes|contrasenya|clave(?<!palabras?\\s+clave)s?|senhas?|palavras?-passe|wachtwoord(?:en)?|has[łl](?:o|a|em|u)|parol(?:ă|a\\s+de|ei)|parola\\s+(?:mea|ta|noastr[ăa]|voastr[ăa]|wi-?fi|wlan|router|re[țţt]elei|contului)|parola(?<=(?<![A-Za-z\\u00C0-\\u024F])(?:care\\s+(?:e|este|era)|d[ăa]-mi|trimite-mi|spune-mi|zi-mi|[șşs]tii|ai)\\s+parola)|parool(?:i|e)?|l[öo]senord(?:et|en)?|passord(?:et|ene)?|adgangskode(?:n|r|rne)?|kodeord(?:et)?|salasan(?:a|an|aa|asi|ani)|jelsz(?:[óo]t?|av(?:a|ad|am|ak|at)?)|hesl(?:o|a|em|u|e)|gesl(?:o|a|om|u)|[şs][iİı]\\u0307?fre(?:si|yi|n|niz|nizi|ler|m|mi|min|miz|ni|nin)?|lozink(?:a|e|u|om|i)|slapta[žz]od(?:is|į|žio|i)|m[ậa]t\\s+kh[ẩa]u|kata\\s+(?:sandi|laluan))(?![A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF])|(?<![A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF])(?:(?:парол|лозинк)[A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF]*|(?:құпия\\s+сөз|нууц\\s+үг|сырсөз)(?![A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF]))|(?<![A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF])(?<!ταχυδρομικ\\S{0,3}\\s+)κωδικ(?:[ωώ]ν|[οό][υύιί]?[ςσ]?)(?![A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF])(?!\\s+(?:προ[ϊι][οό]ντ|πελ[αά]τ|παραγγελ|κρ[αά]τησ|αποστολ|παρακολο[υύ]θ|εκπτ|[εέ]κπτ|κουπον|προσφορ|ταχυδρομ|αφμ|ειδ|σφ[αά]λμ))|(?<![A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF])συνθηματικ[οόάαύυ]{1,2}(?![A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF])|(?<![\\u0600-\\u06FF])[وفبلك]{0,2}(?:(?:كلمة|رمز)\\s+(?:ال)?(?:مرور|سر|عبور)|گذرواژه|پاس\\s?ورڈ)(?![\\u0600-\\u06FF])|סיסמ[הא]|पासवर्ड|รหัสผ่าน|密[码碼](?![学學])|口令|パスワード|パスフレーズ|暗証番号|비밀\\s*번호|패스워드|암호(?!화)|পাসও(?:\\u09DF|\\u09AF\\u09BC)ার্ড|પાસવર્ડ|கடவுச்சொல்|పాస్\\u200C?వర్డ్|ಪಾಸ್\\u200C?ವರ್ಡ್|പാസ്\\u200C?വേഡ്|මුරපදය|პაროლი|գաղտնաբառ|የይለፍ\\s?ቃል|စကားဝှက်|ពាក្យសម្ងាត់|ລະຫັດຜ່ານ)|(?<![A-Za-z0-9\\u00C0-\\u024F\\u0400-\\u052F])(?:(?:ключ(?:а|ом|у)?|klucz(?:a|em|u)?)\\s+(?:сети|безопасности(?:\\s+сети)?|шифрования|sieci(?:\\s+bezprzewodowej)?|zabezpiecze[ńn]|wi-?fi|wlan|wpa[23]?(?:-psk)?)|сетевой\\s+ключ|(?:netwerk|beveiligings|wpa[23]?(?:-psk)?-?|wi-?fi-?|wlan-?)sleutel)(?![A-Za-z0-9\\u00C0-\\u024F\\u0400-\\u052F])|密[钥鑰]|暗号化キー|セキュリティ\\s*キー|ネットワーク\\s*キー|事前共有キー|(?:네트워크\\s*)?보안\\s*키|(?:네트워크|무선|wpa[23]?(?:-psk)?|wi-?fi)\\s*키)(?!\\s*(?:(?:managers?|polic(?:y|ies)|reset|recovery|generator|hint|strength|length|requirements?|rules?)\\b|マネージャ|管理|관리))|(?:(?:card\\s+)?security\\s+code|card\\s+verification\\s+(?:code|value|number)|codice\\s+(?:di\\s+)?sicurezza|cryptogrammes?(?:\\s+visuels?)?|code\\s+(?:de\\s+)?s[ée]curit[ée]|c[óo]digos?\\s+(?:de\\s+)?segur(?:idad|an[çc]a)|(?:karten-?)?pr(?:ü|ue?)f(?:nummer|ziffern?|zahl|code)|(?:karten)?sicherheits-?(?:code|nummer)|(?:beveiligings|veiligheids)code|kaartverificatiecode|kod\\s+(?:zabezpieczaj[ąa]cy|bezpiecze[ńn]stwa)|код\\s+(?:безопасности|проверки))|cryptogramme|code[\\s_-]*(?:de[\\s_-]*)?s[ée]curit[ée]|c[óo]digo[\\s_-]*(?:de[\\s_-]*)?(?:seguridad|seguran[çc]a)|(?:karten)?pr(?:ü|ue|u)f(?:nummer|ziffer)|sicherheits[\\s_-]*code|beveiligings[\\s_-]*code|kod[\\s_-]*bezpiecze[ńn]stwa";
;const motoreNellaPagina = function motoreNellaPagina(cmd, regoleVisibilita, creaSegreti, cartaValida, etichetteSegrete) {
  const R = globalThis.SN_AGIRE_PAGINA;
  const RIC = globalThis.SN_RICERCA_CAMPO;
  const ACC = globalThis.SN_CAMPO_ACCESSO;
  const S = globalThis.__filoMotore || (globalThis.__filoMotore = { rif: [null], di: new WeakMap() });
  if (!Array.isArray(S.scritti)) S.scritti = [];
  if (!S.segreti) { try { S.segreti = creaSegreti(window, cartaValida, { etichette: etichetteSegrete }); } catch (_) { S.segreti = null; } }
  const V = regoleVisibilita();
  const corto = (s, n) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const stile = (el) => { try { return V.stile(el); } catch (_) { return null; } };
  const nascosto = (el) => {
    const cs = stile(el);
    return !!cs && V.spento(cs);
  };
  const tag = (el) => String(el.tagName || '').toLowerCase();
  const tipoDi = (el) => String(el.getAttribute('type') || '').toLowerCase();
  const RUOLI = /^(button|link|tab|menuitem|menuitemcheckbox|menuitemradio|checkbox|radio|switch|option|combobox|textbox|searchbox|slider)$/;
  const interattivo = (el) => {
    const t = tag(el);
    if (t === 'a') return el.hasAttribute('href');
    if (t === 'button' || t === 'select' || t === 'textarea' || t === 'summary' || t === 'video' || t === 'audio') return true;
    if (t === 'input') return tipoDi(el) !== 'hidden';
    if (RUOLI.test(String(el.getAttribute('role') || ''))) return true;
    if (globalThis.SN_CAMPO_TESTO.radiceModificabile(el) === el) return true;
    return el.hasAttribute('onclick');
  };
  const campo = (el) => {
    const t = tag(el);
    return t === 'textarea' || t === 'select' || (t === 'input' && !/^(submit|button|reset|image|checkbox|radio|file|hidden|range|color)$/.test(tipoDi(el)))
      || /^(textbox|searchbox|combobox)$/.test(String(el.getAttribute('role') || '')) || !!el.isContentEditable;
  };
  const etichettaDi = (el) => {
    const a = el.getAttribute('aria-label');
    if (a && a.trim()) return a;
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((id) => { const x = el.ownerDocument.getElementById(id); return x ? x.textContent : ''; }).join(' ');
      if (t.trim()) return t;
    }
    // Una tendina dentro la sua etichetta non è parte del nome: «Persone», non «Persone Scegli124».
    if (el.labels && el.labels.length) return Array.from(el.labels).map((l) => (S.segreti ? S.segreti.testoSenzaCampi(l) : l.textContent)).join(' ');
    const t = tag(el);
    if (t === 'input' && /^(submit|button|reset)$/.test(tipoDi(el))) return el.value || '';
    if (!campo(el)) {
      const testo = el.innerText || el.textContent || '';
      if (testo.trim()) return testo;
      const img = el.querySelector && el.querySelector('img[alt]');
      if (img && img.alt) return img.alt;
      // Un pulsante dentro un componente prende la scritta da fuori, con uno slot: senza, «Acquista» non si legge.
      const infilato = Array.from((el.querySelectorAll && el.querySelectorAll('slot')) || [])
        .flatMap((s) => s.assignedNodes({ flatten: true })).map((n) => n.textContent || '').join(' ');
      if (infilato.trim()) return infilato;
    }
    return el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('name') || el.getAttribute('alt') || '';
  };
  const segretoDiSuo = (c) => { try { return !!(S.segreti && S.segreti.segretoDiSuo(c)); } catch (_) { return false; } };
  // Due campi che da soli non dicono di essere riservati: la scadenza, se accanto c'è la carta, e la risposta di sicurezza.
  const RISPOSTA_SEGRETA = /\b(risposta|domanda|answer|question|respuesta|pregunta|reponse)\b.{0,12}\b(sicurezza|segret[ao]|security|secret|seguridad|secreta|securite)\b|\b(security|secret)\b.{0,6}\b(answer|question)\b/;
  // Com'è chiamata la scadenza di una carta lo sa chi propone le carte salvate (campoCredenziali.js): qui si aggiungono il
  // mese e l'anno detti da soli.
  const scadenza = (c, label) => /^carta\.(scadenza|mese|anno)$/.test(globalThis.SN_CAMPO_CREDENZIALI.tipoDi({ ...ACC.trattiDi(c), label, disabled: false, readOnly: false },location.hostname).tipo);
  const MESE_O_ANNO = /^(mese|anno|month|year|mm|aa|yy|aaaa|yyyy|monat|jahr|mes|ano|mois|annee)\W*$/;
  const segreto = (c) => {
    if (segretoDiSuo(c)) return true;
    if (!campo(c)) return false;
    let vicina = '';
    try { vicina = S.segreti ? S.segreti.etichettaVicina(c) : ''; } catch (_) {}
    const detta = etichettaDi(c) || vicina;
    const nomi = R.norma([detta, vicina, ...['name', 'id', 'placeholder'].map((a) => c.getAttribute(a) || '')].join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' '));
    if (tag(c) !== 'select' && RISPOSTA_SEGRETA.test(nomi)) return true;
    if (!scadenza(c, detta) && !MESE_O_ANNO.test(R.norma(detta))) return false;
    return Array.from((moduloDi(c) || document).querySelectorAll('input')).slice(0, 300)
      .some((x) => x !== c && !/^(password|hidden)$/.test(tipoDi(x)) && segretoDiSuo(x));
  };
  const riempitoDaFilo = (c) => { try { return !!(S.segreti && S.segreti.riempitoDaFilo(c)); } catch (_) { return false; } };
  const datiCampo = (c) => {
    const acc = ACC.trattiDi(c);
    return {
      tipo: tag(c) === 'input' ? (tipoDi(c) || 'text') : tag(c),
      auto: String(c.getAttribute('autocomplete') || ''),
      nome: `${c.getAttribute('name') || ''} ${c.id || ''} ${c.getAttribute('placeholder') || ''} ${c.getAttribute('aria-label') || ''}`.trim(),
      visibile: !nascosto(c),
      segreto: segreto(c),
      ricerca: (() => { try { return RIC.eRicerca(RIC.trattiDi(c)); } catch (_) { return false; } })(),
      accesso: acc ? ACC.tipoDiAccesso(acc, location.hostname) : '',
    };
  };
  const moduloDi = (el) => (el.form || (el.closest && el.closest('form')) || null);
  const campiDi = (form) => Array.from(form.querySelectorAll('input, select, textarea')).slice(0, 100).map(datiCampo);
  const datiModulo = (form) => (form ? {
    metodo: String(form.getAttribute('method') || 'get').toLowerCase(),
    azione: String(form.action || ''),
    ruolo: String(form.getAttribute('role') || ''),
    campi: campiDi(form),
    senzaInvio: !form.querySelector('button:not([type]), button[type="submit" i], input[type="submit" i], input[type="image" i]'),
    pulsanti: Array.from(form.querySelectorAll('button, input[type="submit" i], input[type="button" i]')).slice(0, 10)
      .map((b) => corto(b.value || b.innerText || b.textContent || '', 40)),
  } : null);
  // Quello che Filo ha scritto in tutta la pagina e tiene ancora un valore, tranne `el` stesso e le ricerche: dati che
  // un clic qualunque può mandare al sito.
  const scrittiInSospeso = (el) => {
    S.scritti = S.scritti.filter((r) => { const c = r.deref(); return c && c.isConnected; });
    return S.scritti.map((r) => r.deref())
      .filter((c) => c !== el && String((c.isContentEditable ? c.innerText : (/^(checkbox|radio)$/.test(tipoDi(c)) ? (c.checked ? 'x' : '') : c.value)) || '').trim())
      .filter((c) => { const f = moduloDi(c); return !(f && R.moduloDiRicerca(datiModulo(f))); })
      .map(datiCampo)
      .filter((d) => !d.ricerca);
  };
  // Partito col sì, esce dal sospeso solo quello che il clic ha potuto mandare: il modulo inviato, o tutto con un clic che
  // non invia un modulo (un link, un pulsante fuori). Il sì a una scelta non dice se è partito altro: non toglie niente.
  const partiti = (el, tr) => {
    if (tr.campo) return;
    if (!tr.inviaModulo) { S.scritti = []; return; }
    const f = moduloDi(el);
    S.scritti = S.scritti.filter((r) => { const c = r.deref(); return c && moduloDi(c) !== f; });
  };
  const PREZZO_OVUNQUE = new RegExp(R.PREZZO_TESTO.source, 'gi');
  const prezzoIn = (s) => { const m = R.PREZZO_TESTO.exec(String(s || '')); return m ? m[0].trim().slice(0, 40) : ''; };
  // Un'espressione sua: `match` azzera `lastIndex`, e prezziIn scorre PREZZO_OVUNQUE mentre conta.
  const PREZZI_DA_CONTARE = new RegExp(R.PREZZO_TESTO.source, 'gi');
  const quantiPrezzi = (s) => (String(s || '').match(PREZZI_DA_CONTARE) || []).length;
  // Un prezzo che non è quello da pagare: barrato, o nella testata, nel menu, nel piede della pagina.
  const FUORI = 's, del, strike, header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]';
  const barrato = (x) => {
    for (let y = x, i = 0; y && y.nodeType === 1 && i < 6; y = y.parentElement, i++) {
      const cs = stile(y);
      if (cs && /line-through/.test(cs.textDecorationLine || cs.textDecoration || '')) return true;
    }
    return false;
  };
  // Il prezzo di una voce da scegliere («Express 9,90 €» accanto alla sua opzione) è il costo di quella scelta, non
  // l'importo da pagare: senza, un modulo di pagamento col riepilogo accanto dava allo scontrino la spedizione.
  const diUnaScelta = (x) => {
    const s = x.closest && x.closest('label, option, [role="radio"], [role="option"], [role="menuitemradio"]');
    if (!s) return false;
    if (tag(s) !== 'label') return true;
    const c = s.control || s.querySelector('input');
    return !!c && /^(radio|checkbox)$/.test(tipoDi(c));
  };
  // Ogni prezzo scritto in `radice`, con la sua riga: le parole prima di lui nello stesso testo o, se lì non ce ne sono,
  // l'antenato più grande che contiene solo lui («<td>Totale</td><td>55,80 €</td>»). Il genere lo dà la regola fissa.
  const prezziIn = (radice, el) => {
    const out = [];
    const w = document.createTreeWalker(radice, NodeFilter.SHOW_TEXT);
    for (let nodo = w.nextNode(), i = 0; nodo && i < 20000 && out.length < 200; nodo = w.nextNode(), i++) {
      const t = nodo.nodeValue || '';
      if (!/\d/.test(t) || !prezzoIn(t)) continue;
      const padre = nodo.parentElement;
      if (!padre || el.contains(padre) || (padre.closest && padre.closest(FUORI)) || nascosto(padre) || barrato(padre)) continue;
      const prima = !!(padre.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      const opzione = diUnaScelta(padre);
      PREZZO_OVUNQUE.lastIndex = 0;
      let inizio = 0;
      for (let m = PREZZO_OVUNQUE.exec(t); m; m = PREZZO_OVUNQUE.exec(t)) {
        const fine = m.index + m[0].length;
        let riga = t.slice(inizio, fine);
        inizio = fine;
        if (!/\p{L}{3}/u.test(riga.replace(/\b(eur|euro|usd|gbp|chf|jpy|yen)\b/gi, ''))) {
          for (let a = padre, k = 0; a && a !== radice.parentElement && k < 6; a = a.parentElement, k++) {
            const tx = String(a.textContent || '');
            if (quantiPrezzi(tx) !== 1 || tx.length > 200) break;
            riga = tx;
          }
        }
        out.push({ prezzo: m[0].trim().slice(0, 40), genere: opzione ? 'escluso' : R.generePrezzo(riga), prima });
      }
    }
    return out;
  };
  // Il più vicino al pulsante del genere voluto: prima di lui, se no il primo dopo.
  const vicino = (lista, genere) => {
    const g = lista.filter((p) => p.genere === genere);
    const prima = g.filter((p) => p.prima);
    const x = prima.length ? prima[prima.length - 1] : g.find((p) => !p.prima);
    return x ? x.prezzo : '';
  };
  // In ordine di fiducia: il prezzo scritto sul pulsante, il totale vicino, il prezzo dichiarato dalla pagina, il prezzo
  // vicino; poi gli stessi in tutta la pagina. Subtotali, spedizioni, risparmi e barrati non entrano.
  const prezzi = (el) => {
    const out = [];
    const metti = (s) => { const p = prezzoIn(s); if (p && !out.includes(p)) out.push(p); };
    metti(etichettaDi(el));
    const contenitore = (el.closest && (el.closest('form') || el.closest('section, article, aside, [class*="summary" i], [class*="total" i]'))) || document.body;
    const qui = contenitore ? prezziIn(contenitore, el) : [];
    metti(vicino(qui, 'totale'));
    const meta = document.querySelector('meta[property="product:price:amount"], meta[property="og:price:amount"], [itemprop="price"]');
    if (meta) metti(`${meta.getAttribute('content') || meta.textContent || ''} ${(document.querySelector('meta[property="product:price:currency"], meta[property="og:price:currency"], [itemprop="priceCurrency"]') || { getAttribute: () => '' }).getAttribute('content') || ''}`);
    metti(vicino(qui, 'altro'));
    if (contenitore !== document.body && document.body) {
      const tutta = prezziIn(document.body, el);
      metti(vicino(tutta, 'totale'));
      metti(vicino(tutta, 'altro'));
    }
    return out.slice(0, 6);
  };
  // Dove sta un comando che cambia solo la vista: il lettore di un video, una paginazione, un calendario, un punto di questa
  // stessa pagina. Cosa se ne fa lo dice la regola fissa.
  const vistaDi = (el) => {
    const h = tag(el) === 'a' && !el.hasAttribute('onclick') ? String(el.hash || '').slice(1) : '';
    let nome = h;
    try { nome = decodeURIComponent(h); } catch (_) {}
    if (h && String(el.href).split('#')[0] === location.href.split('#')[0] && (document.getElementById(nome) || document.getElementById(h))) return 'ancora';
    const lettore = el.closest('[class*="player" i], [id*="player" i], [class*="video-js" i]');
    if (lettore && lettore !== document.body && lettore.querySelector('video, audio')) return 'lettore';
    if (el.closest('[role="grid"], [class*="calendar" i], [class*="datepicker" i], [class*="date-picker" i]')) return 'calendario';
    return el.closest('nav, [role="navigation"], [class*="pagin" i], [class*="pager" i]') ? 'paginazione' : '';
  };
  // Un avviso dei cookie è un riquadro corto che li nomina: solo lì «Accetta tutti» parla di loro.
  const avvisoCookie = (el) => {
    const x = el.closest('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [role="dialog"], [aria-modal="true"], dialog');
    const testo = x && x !== document.body ? String(x.innerText || '') : '';
    return testo.length < 2500 && /cookie/i.test(testo);
  };
  const tratti = (el) => {
    const form = moduloDi(el);
    const t = tag(el);
    const campiPagina = Array.from(document.querySelectorAll('input, select, textarea')).slice(0, 300).map(datiCampo);
    const metaValuta = document.querySelector('meta[property="product:price:currency"], meta[property="og:price:currency"]');
    const alCambio = (x) => !!x && ['onchange', 'oninput', 'onclick'].some((a) => x.hasAttribute(a));
    return {
      tag: t,
      tipo: tipoDi(el),
      ruolo: String(el.getAttribute('role') || ''),
      testo: corto(etichettaDi(el), 200),
      valore: t === 'input' && /^(submit|button)$/.test(tipoDi(el)) ? corto(el.value, 100) : '',
      href: t === 'a' ? String(el.href || '') : '',
      gestore: el.hasAttribute('onclick') || /^button$/i.test(String(el.getAttribute('role') || '')),
      scarica: el.hasAttribute('download'),
      espande: t === 'summary' || el.hasAttribute('aria-expanded'),
      apreMenu: !/^(false)?$/.test(String(el.getAttribute('aria-haspopup') || '')),
      vista: vistaDi(el),
      cookie: avvisoCookie(el),
      titolo: corto(document.title, 200),
      campo: campo(el) || (t === 'input' && /^(checkbox|radio)$/.test(tipoDi(el))) ? datiCampo(el) : null,
      modulo: datiModulo(form),
      scritti: scrittiInSospeso(el),
      alCambio: (campo(el) || /^(checkbox|radio)$/.test(tipoDi(el))) && (alCambio(el) || (form && ['onchange', 'oninput'].some((a) => form.hasAttribute(a)))),
      inviaModulo: !!form && ((t === 'button' && (tipoDi(el) === '' || tipoDi(el) === 'submit')) || (t === 'input' && /^(submit|image)$/.test(tipoDi(el)))),
      campiPagina,
      riquadri: Array.from(document.querySelectorAll('iframe')).map((f) => String(f.src || '')).filter(Boolean).slice(0, 40),
      url: location.href,
      destinatari: (() => { try { return globalThis.SN_DESTINATARI.nellaPagina(el); } catch (_) { return null; } })(),
      prezzi: prezzi(el),
      valutaPagina: metaValuta ? String(metaValuta.getAttribute('content') || '').toUpperCase().slice(0, 3) : '',
      articolo: corto((document.querySelector('meta[property="og:title"]') || {}).content
        || ((document.querySelector('h1') || {}).innerText) || document.title, 120),
    };
  };
  const rifDi = (el) => {
    let n = S.di.get(el);
    if (!n) { n = S.rif.length; S.rif.push(new WeakRef(el)); S.di.set(el, n); }
    return n;
  };
  const elemento = (n) => {
    const r = S.rif[Number(n)];
    const el = r && r.deref();
    return el && el.isConnected ? el : null;
  };
  const durata = (s) => {
    if (!Number.isFinite(s)) return '—';
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  };
  const media = () => Array.from(document.querySelectorAll('video, audio')).slice(0, 6).map((m) => ({
    rif: rifDi(m), tipo: tag(m), inRiproduzione: !m.paused && !m.ended && m.readyState > 2, inPausa: !!m.paused,
    tempo: durata(m.currentTime), durata: durata(m.duration),
  }));

  // Il testo visibile, con un [n] davanti a ogni cosa che si può cliccare o scrivere.
  const leggi = () => {
    const pezzi = [];
    let n = 0;
    let tagliata = false;
    const moduli = new Map();
    const BLOCCO =/^(address|article|aside|blockquote|dd|details|dialog|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|tr|ul|br)$/;
    const SALTA = /^(script|style|noscript|template|svg|canvas|head|meta|link|picture|datalist|option)$/;
    const scrivi = (s) => { if (n > 400000) { tagliata = true; return; } pezzi.push(s); n += s.length; };
    const descrivi = (el) => {
      const t = tag(el);
      const r = rifDi(el);
      const et = corto(etichettaDi(el), 120);
      if (t === 'video' || t === 'audio') {
        return `[${r} ${t === 'video' ? 'video' : 'audio'}: ${!el.paused && !el.ended ? 'in riproduzione' : 'fermo'} ${durata(el.currentTime)} di ${durata(el.duration)}]`;
      }
      if (/^(input|select|textarea)$/.test(t) && riempitoDaFilo(el)) return `[${r} campo riservato «${et}»: l'ha riempito Filo coi dati dell'utente, il valore non si legge]`;
      if (t === 'select') {
        const voci = Array.from(el.options || []).slice(0, 30).map((o) => `${corto(o.text, 40)}${o.selected ? ' (scelta)' : ''}`).join(' | ');
        return `[${r} tendina${et ? ` «${et}»` : ''}: ${voci}]`;
      }
      if (t === 'input' && /^(checkbox|radio)$/.test(tipoDi(el))) {
        return `[${r} ${tipoDi(el) === 'radio' ? 'opzione' : 'casella'} «${et}»: ${el.checked ? 'scelta' : 'non scelta'}]`;
      }
      if (campo(el)) {
        const f = moduloDi(el);
        if (f && !moduli.has(f)) moduli.set(f, datiModulo(f));
        if (R.credenziale({ campo: datiCampo(el), modulo: f ? moduli.get(f) : null, url: location.href, titolo: document.title })) return `[${r} campo riservato «${et}»: Filo non lo compila, lo scrive l'utente]`;
        const v = el.isContentEditable ? el.innerText : el.value;
        return `[${r} campo${et ? ` «${et}»` : ''}${v ? `: «${corto(v, 80)}»` : ': vuoto'}]`;
      }
      const genere = t === 'a' ? 'link' : 'pulsante';
      return `[${r} ${genere}] ${et}`;
    };
    const visita = (nodo, prof, csPadre, padre) => {
      if (n > 400000 || prof > 300) { tagliata = true; return; }
      if (nodo.nodeType === 3) {
        const t = nodo.nodeValue;
        if (t && /\S/.test(t) && !(csPadre && V.testoInvisibile(csPadre, padre))) scrivi(t.replace(/\s+/g, ' '));
        return;
      }
      if (nodo.nodeType !== 1) return;
      const t = tag(nodo);
      if (SALTA.test(t)) return;
      const cs = stile(nodo);
      if (cs && V.spento(cs)) return;
      if (t === 'iframe' || t === 'frame') {
        let doc = null;
        try { doc = nodo.contentDocument; } catch (_) {}
        if (doc && doc.body) { scrivi('\n'); visita(doc.body, prof + 1); scrivi('\n'); } else if (nodo.src) {
          let host = '';
          try { host = new URL(nodo.src).hostname; } catch (_) {}
          if (host) scrivi(`\n[riquadro di ${host}: il motore non ci entra]\n`);
        }
        return;
      }
      if (t === 'img') { if (nodo.alt && nodo.alt.trim()) scrivi(` ${corto(nodo.alt, 80)} `); return; }
      if (interattivo(nodo)) {
        // Invisibile non si clicca; i figli possono riaccendersi, ma un elemento da cliccare si numera intero.
        if (cs && cs.visibility !== 'visible') return;
        scrivi(` ${descrivi(nodo)} `);
        if (BLOCCO.test(t)) scrivi('\n');
        return;
      }
      const blocco = BLOCCO.test(t);
      if (blocco) scrivi('\n');
      const figli = nodo.shadowRoot ? nodo.shadowRoot.childNodes : nodo.childNodes;
      for (const c of Array.from(figli)) visita(c, prof + 1, cs, nodo);
      if (blocco) scrivi('\n');
    };
    if (document.body) visita(document.body, 0);
    const testo = pezzi.join('').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { testo, tagliata };
  };
  const stato = (extra = {}) => {
    const l = leggi();
    const da = Math.max(0, Math.floor(Number(cmd.da) || 0));
    const pezzo = l.testo.slice(da, da + cmd.pezzo);
    return {
      ok: true, url: location.href, titolo: corto(document.title, 200), testo: pezzo, da, totale: l.testo.length,
      restano: Math.max(0, l.testo.length - da - pezzo.length), tagliata: l.tagliata, media: media(), ...extra,
    };
  };

  const op = cmd.op;
  if (op === 'leggi') return stato();
  if (op === 'stato') return { ok: true, url: location.href, titolo: corto(document.title, 200), media: media() };
  if (op === 'scorri') {
    const el = cmd.rif != null ? elemento(cmd.rif) : null;
    if (cmd.rif != null && !el) return { ok: false, errore: 'rif' };
    if (el) el.scrollIntoView({ block: 'center' });
    else {
      const h = Math.max(window.innerHeight || 0, 600);
      const verso = String(cmd.verso || 'giu');
      if (verso === 'inizio') window.scrollTo(0, 0);
      else if (verso === 'fine') window.scrollTo(0, document.documentElement.scrollHeight);
      else window.scrollBy(0, verso === 'su' ? -h * 0.9 : h * 0.9);
    }
    return new Promise((ok) => setTimeout(() => ok(stato()), 400));
  }
  if (op === 'aspetta') {
    const cerca = R.norma(cmd.cerca || '');
    const fine = Date.now() + cmd.ms;
    const c = () => R.norma((document.body && (document.body.innerText || document.body.textContent)) || '').includes(cerca);
    return new Promise((ok) => {
      const giro = () => {
        const trovato = cerca ? c() : false;
        if (trovato || Date.now() >= fine) { ok(stato({ trovato, cercato: !!cerca })); return; }
        setTimeout(giro, 200);
      };
      giro();
    });
  }
  // #757 — quello che copre il contenuto (strati fissi, dialoghi) e i comandi che lo chiudono o espandono il testo.
  // Solo etichette di chiusura o di espansione: chi clicca è `clicca` coi soli generi di `sgombra`, quindi mai invii, accessi né acquisti.
  if (op === 'coperture') {
    const vw = Math.max(1, window.innerWidth || 0);
    const vh = Math.max(1, window.innerHeight || 0);
    const COOKIE = /cookie|consens|consent|gdpr|tracciament|tracking|privacy/i;
    const SEGNO = /modal|overlay|popup|pop-up|consent|cookie|gdpr|paywall|interstitial|newsletter|banner|dialog/i;
    const RIFIUTA = R.RIFIUTA_COOKIE;
    const CHIUDE = /^(?:×|✕|✖|x|chiudi|close|dismiss|no,? grazie|no thanks|non ora|not now|più tardi|maybe later|later|salta|skip|continua|continue|ok|okay|ho capito|capito|got it)$/;
    const ACCETTA = R.ACCETTA_COOKIE;
    const ESPANDE = /^(?:continua a leggere|leggi (?:tutto|di più|l'articolo(?: completo)?|ancora|il resto)|mostra (?:tutto|di più|altro|il resto)|vedi (?:tutto|di più|altro)|read more|continue reading|keep reading|show more|see more|view more|espandi|expand)$/;
    const norma = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').replace(/^[\s"«»'.!:,…›»→-]+|[\s"«»'.!:,…›»→-]+$/g, '').trim();
    const area = (x) => {
      const r = x.getBoundingClientRect();
      return (Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0))) / (vw * vh);
    };
    const stessoDocumento = (a) => {
      const h = String(a.getAttribute('href') || '');
      if (!h || h.startsWith('#') || /^javascript:/i.test(h)) return true;
      try { const u = new URL(a.href); return u.origin + u.pathname + u.search === location.origin + location.pathname + location.search; } catch (_) { return false; }
    };
    const cliccabili = (radice) => Array.from(radice.querySelectorAll('button, a, [role="button"], input[type="button" i], input[type="submit" i], [onclick], [aria-label]'))
      .filter((x) => !nascosto(x) && (stile(x) || {}).visibility === 'visible' && (tag(x) !== 'a' || stessoDocumento(x)));
    const strati = [];
    for (const x of Array.from(document.querySelectorAll('body *')).slice(0, 12000)) {
      if (strati.some((s) => s.contains(x))) continue;
      const cs = stile(x);
      if (!cs) continue;
      const ruolo = String(x.getAttribute('role') || '');
      const dialogo = /^(dialog|alertdialog)$/.test(ruolo) || x.getAttribute('aria-modal') === 'true' || (tag(x) === 'dialog' && x.open);
      if (!dialogo && !/fixed|sticky/.test(cs.position)) continue;
      if (nascosto(x) || cs.visibility !== 'visible') continue;
      const testo = String(x.innerText || '').replace(/\s+/g, ' ').trim();
      const a = area(x);
      if (!testo && a < 0.3) continue;
      const segnato = dialogo || SEGNO.test(`${x.id} ${typeof x.className === 'string' ? x.className : ''}`) || COOKIE.test(testo);
      if (!segnato && a < 0.15) continue;
      strati.push(x);
    }
    const S2 = S.provati || (S.provati = new WeakSet());
    const candidati = [];
    const datiStrati = [];
    for (const x of strati) {
      const testo = String(x.innerText || '').replace(/\s+/g, ' ').trim();
      const cookie = COOKIE.test(testo);
      const dialogo = /^(dialog|alertdialog)$/.test(String(x.getAttribute('role') || '')) || x.getAttribute('aria-modal') === 'true' || tag(x) === 'dialog';
      // Un avviso è corto e dice di sé cos'è; un'intera app posata in un riquadro fisso è la pagina, non un avviso. Si
      // prova a chiudere anche un riquadro senza nome che copre mezza pagina, ma solo un avviso fa dire «ho visto solo quello».
      const segnato = cookie || dialogo || SEGNO.test(`${x.id} ${typeof x.className === 'string' ? x.className : ''}`);
      const avviso = testo.length < 2500 && segnato;
      datiStrati.push({ lunghezza: testo.length, cookie, avviso, area: Math.round(area(x) * 100) / 100 });
      if (testo.length >= 2500 || (!segnato && area(x) < 0.4)) continue;
      let scelto = null;
      let peso = 0;
      for (const c of cliccabili(x)) {
        if (S2.has(c)) continue;
        const l = norma(etichettaDi(c));
        if (!l || l.length > 60) continue;
        const p = RIFIUTA.test(l) ? 4 : (CHIUDE.test(l) || /^(chiudi|close|dismiss)\b/.test(l)) ? 3 : ACCETTA.test(l) ? 2 : 0;
        if (p > peso) { peso = p; scelto = c; }
      }
      if (scelto) { S2.add(scelto); candidati.push({ rif: rifDi(scelto), etichetta: corto(etichettaDi(scelto), 60), genere: 'chiude' }); }
    }
    for (const c of cliccabili(document.body || document.documentElement).slice(0, 3000)) {
      if (S2.has(c) || strati.some((s) => s.contains(c))) continue;
      if (!ESPANDE.test(norma(etichettaDi(c)))) continue;
      S2.add(c);
      candidati.push({ rif: rifDi(c), etichetta: corto(etichettaDi(c), 60), genere: 'espande' });
      if (candidati.length >= 12) break;
    }
    return { ok: true, url: location.href, strati: datiStrati, candidati };
  }
  // Come un clic vero, senza il gesto: certi menu si aprono alla pressione del mouse, non al clic.
  const premi = (x) => {
    try { x.scrollIntoView({ block: 'center' }); } catch (_) {}
    try { x.focus({ preventScroll: true }); } catch (_) {}
    const pr = { bubbles: true, cancelable: true, composed: true, view: window, button: 0 };
    for (const tipo of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      try { x.dispatchEvent(tipo.startsWith('pointer') ? new PointerEvent(tipo, { ...pr, pointerType: 'mouse', isPrimary: true }) : new MouseEvent(tipo, pr)); } catch (_) {}
    }
    x.click();
  };
  // #1829 — il pulsante di esportazione, per scritta. Si preme solo se per le regole fisse è un clic libero, e il giudizio
  // sta nello stesso passo del clic; gli altri tornano in `colSi`, per il clic che chiede il sì. `cmd.premi` falso: cerca e basta.
  if (op === 'esporta') {
    const trovati = [];
    const visita = (nodo, prof) => {
      if (!nodo || nodo.nodeType !== 1 || prof > 300 || trovati.length >= 300) return;
      const t = tag(nodo);
      const cs = stile(nodo);
      if (cs && V.spento(cs)) return;
      if (t === 'iframe' || t === 'frame') {
        try { if (nodo.contentDocument) visita(nodo.contentDocument.body, prof + 1); } catch (_) {}
        return;
      }
      // Prima i figli: di due elementi annidati con la stessa scritta si preme quello più dentro.
      for (const c of [...(nodo.shadowRoot ? nodo.shadowRoot.children : []), ...nodo.children]) visita(c, prof + 1);
      if (!interattivo(nodo) || campo(nodo) || /^(video|audio)$/.test(t) || (t === 'input' && !/^(submit|button|image)$/.test(tipoDi(nodo)))) return;
      const r = nodo.getBoundingClientRect();
      if (!cs || cs.visibility !== 'visible' || !(r.width > 0 && r.height > 0)) return;
      const etichetta = corto(etichettaDi(nodo), 201);
      const vista = corto(nodo.innerText, 201) || etichetta;
      const scritte = [vista, etichetta].filter((s) => s && s.length <= 200 && R.ESPORTA_FILE.test(R.norma(s)));
      if (scritte.length) trovati.push({ el: nodo, testo: scritte[0], vista, chiavi: scritte.map(R.norma) });
    };
    visita(document.body, 0);
    // La scritta che si vede e quella per chi non vede possono dire cose diverse: vale il giudizio più caro.
    const giudica = (x) => {
      const tr = tratti(x.el);
      const una = (t) => {
        const g = R.classifica(t);
        return g.genere === 'ignoto' && !R.INTERRUTTORE.test(t.ruolo || '') && R.soloEsporta(t.testo) ? { ...g, genere: 'naviga', costo: 0 } : g;
      };
      return [una(tr), una({ ...tr, testo: x.vista })].sort((a, b) => b.costo - a.costo)[0];
    };
    const conSi = (x) => ({ rif: rifDi(x.el), testo: x.testo });
    const voluto = R.norma(cmd.voluto || '');
    const esatti = voluto ? trovati.filter((x) => x.chiavi.includes(voluto)) : [];
    const gruppo = esatti.length || !voluto || cmd.esatto ? esatti
      : trovati.filter((x) => x.chiavi.some((k) => k.includes(voluto))).sort((a, b) => a.testo.length - b.testo.length);
    const provati = gruppo.slice(0, 12);
    const scelto = provati.find((x) => giudica(x).genere === 'naviga');
    if (!scelto && provati.length) return { ok: true, premuto: false, colSi: [conSi(provati[0])] };
    if (!scelto) {
      const unici = trovati.filter((x, i) => trovati.findIndex((y) => y.testo === x.testo) === i).slice(0, 12).map((x) => ({ x, libero: giudica(x).genere === 'naviga' }));
      return { ok: true, premuto: false, simili: unici.filter((u) => u.libero).map((u) => u.x.testo), colSi: unici.filter((u) => !u.libero).map((u) => conSi(u.x)) };
    }
    const tr = tratti(scelto.el);
    const link = R.linkAltraPagina({ ...tr, gestore: false }) ? tr.href : '';
    const altrove = link && new URL(link).host !== location.host ? link : '';
    const esito = { ok: true, premuto: false, trovato: true, testo: scelto.testo, ...(link ? { link } : {}), ...(altrove ? { altrove } : {}) };
    // Il link può essere cambiato dopo il giudizio della porta e la domanda: un altro sito mai visto non si contatta.
    if (cmd.premi && altrove !== String(cmd.altrove || '')) return { ...esito, cambiata: true };
    // Con dati in sospeso la pagina non vede il clic, come per `clicca`.
    if (!cmd.premi || giudica(scelto).perche === 'link diretto') return esito;
    if (!link) { premi(scelto.el); return { ...esito, premuto: true }; }
    // Se la pagina si prende il clic il link è un pulsante, e il file lo dà la sua azione; se no si scarica l'indirizzo:
    // seguito da qui, un link a un testo porterebbe la scheda via dal sito (#1829, giri 2 e 12).
    let suo = true;
    // Solo il clic sul link: l'azione della pagina ne fa spesso un altro, sul file che ha creato.
    const dopo = (e) => { if (e.composedPath().includes(scelto.el)) { suo = e.defaultPrevented; e.preventDefault(); } };
    const finestra = scelto.el.ownerDocument.defaultView;
    finestra.addEventListener('click', dopo);
    premi(scelto.el);
    finestra.removeEventListener('click', dopo);
    return suo ? { ok: true, premuto: true, trovato: true, testo: scelto.testo } : esito;
  }
  const el = elemento(cmd.rif);
  if (!el) return { ok: false, errore: 'rif' };
  // Tutto ciò che partirebbe premendo `rif`, con le parole della pagina: Filo sul telefono lo scrive nella conferma.
  if (op === 'riassunto') {
    const form = moduloDi(el);
    const valoreDi = (c) => {
      const t = tag(c);
      const k = tipoDi(c);
      if (t === 'input' && /^(submit|button|reset|image|hidden)$/.test(k)) return '';
      if (t === 'input' && /^(checkbox|radio)$/.test(k)) return c.checked ? 'sì' : '';
      if (t === 'input' && k === 'file') return Array.from(c.files || []).map((f) => f.name).join(', ');
      if (t === 'select') return Array.from(c.selectedOptions || []).filter((o) => o.value !== '').map((o) => corto(o.text, 200)).join(', ');
      const v = String((t === 'input' || t === 'textarea' ? c.value : c.innerText) || '').trim();
      return v && (segreto(c) || riempitoDaFilo(c)) ? 'quello che hai scritto tu' : v;
    };
    const valori = [];
    for (const c of (form || document).querySelectorAll('input, select, textarea, [contenteditable]')) {
      if (c === el || (c.isContentEditable && globalThis.SN_CAMPO_TESTO.radiceModificabile(c) !== c)) continue;
      const valore = valoreDi(c);
      if (!valore) continue;
      const gruppo = tipoDi(c) === 'radio' && c.closest('fieldset') && c.closest('fieldset').querySelector('legend');
      valori.push(gruppo ? { etichetta: corto(gruppo.textContent, 80), valore: corto(etichettaDi(c), 200) } : { etichetta: corto(etichettaDi(c), 200), valore });
    }
    let verso = '';
    try { verso = form ? new URL(el.getAttribute('formaction') || form.getAttribute('action') || location.href, document.baseURI).href : ''; } catch (_) {}
    return { ok: true, valori, verso };
  }
  const tr = tratti(el);
  if (op === 'tratti') return { ok: true, tratti: tr, giudizio: R.classifica(tr), credenziale: R.credenziale(tr) };
  // Un sì vale per ciò che l'utente ha letto: scritta, pagina e azione si confrontano qui, nello stesso passaggio del gesto.
  const cambiato = (giudizio) => {
    const adesso = R.impronta(tr, giudizio);
    return cmd.visto && !R.stessaImpronta(cmd.visto, adesso) ? { ok: false, cambiata: true, giudizio, adesso: { ...adesso, etichetta: corto(tr.testo, 80) } } : null;
  };
  if (op === 'clicca') {
    // Fra il sì e il clic la pagina può essere cambiata: non si clicca niente che costi più di quello che si è detto.
    const g = R.classifica(tr);
    const altro = cambiato(g);
    if (altro) return altro;
    if (Array.isArray(cmd.generi) ? !cmd.generi.includes(g.genere) : g.costo > Number(cmd.costoMax || 0)) return { ok: false, cambiata: true, giudizio: g };
    const t = tag(el);
    if (t === 'video' || t === 'audio') {
      const p = el.paused ? el.play() : (el.pause(), null);
      return Promise.resolve(p).then(() => ({ ok: true, giudizio: g }), (e) => ({ ok: false, errore: 'media', dettaglio: String(e && e.message || e) }));
    }
    // Con dati in sospeso un link verso un'altra pagina si segue senza il clic: nessuno script della pagina lo vede.
    if (g.perche === 'link diretto') {
      location.assign(el.href);
      return { ok: true, giudizio: g };
    }
    premi(el);
    // Una scelta fatta senza sì è un dato in sospeso come un testo scritto.
    if (g.costo > 0 && !/^(carrello|ignoto)$/.test(g.genere)) partiti(el, tr);
    else if (tr.campo && /^(checkbox|radio)$/.test(tipoDi(el)) && !S.scritti.some((r) => r.deref() === el)) S.scritti.push(new WeakRef(el));
    return { ok: true, giudizio: g };
  }
  if (op === 'scrivi') {
    if (!campo(el) && !(tag(el) === 'input' && /^(checkbox|radio)$/.test(tipoDi(el)))) return { ok: false, errore: 'non_campo', etichetta: corto(etichettaDi(el), 80) };
    if (R.credenziale(tr)) return { ok: false, credenziale: true, etichetta: corto(etichettaDi(el), 80) };
    // Come per il clic: una scelta diventata un invio dopo la domanda non parte senza il sì.
    const invio = R.sceltaCheInvia(tr);
    const altro = cambiato(invio || { genere: 'scrivi' });
    if (altro) return altro;
    if (invio && invio.costo > Number(cmd.costoMax || 0)) return { ok: false, cambiata: true, giudizio: invio };
    const testo = String(cmd.testo == null ? '' : cmd.testo);
    const t = tag(el);
    if (invio && invio.genere === 'invio') partiti(el, tr);
    else if (!S.scritti.some((r) => r.deref() === el)) S.scritti.push(new WeakRef(el));
    try { el.focus({ preventScroll: true }); } catch (_) {}
    if (t === 'select') {
      const voluto = R.norma(testo);
      const o = Array.from(el.options || []).find((x) => R.norma(x.text) === voluto || R.norma(x.value) === voluto)
        || Array.from(el.options || []).find((x) => R.norma(x.text).includes(voluto));
      if (!o) return { ok: false, errore: 'voce', voci: Array.from(el.options || []).slice(0, 30).map((x) => corto(x.text, 40)) };
      el.value = o.value;
    } else if (t === 'input' && /^(checkbox|radio)$/.test(tipoDi(el))) {
      const vuole = !R.spegne(testo);
      if (el.checked !== vuole) el.click();
      return { ok: true, valore: el.checked ? 'scelta' : 'non scelta' };
    } else if (el.isContentEditable && t !== 'input' && t !== 'textarea') {
      el.textContent = testo;
    } else {
      const proto = Object.getPrototypeOf(el);
      const d = Object.getOwnPropertyDescriptor(proto, 'value');
      if (d && d.set) d.set.call(el, testo); else el.value = testo;
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: testo, inputType: 'insertText' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, valore: corto(el.isContentEditable ? el.innerText : el.value, 200) };
  }
  return { ok: false, errore: 'op' };
};
;