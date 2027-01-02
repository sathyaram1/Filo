// Le regole fisse con cui Filo giudica un clic o una scrittura dentro una pagina (#575, #1656): acquisti, invii, accessi
// e campi di credenziali li riconosce il codice, mai il modello. Gira nel main e, ricopiato, nel mondo isolato della
// pagina (src/main/services/motorePagina.js), quindi niente dipendenze. Sentinella: tests/unit/agirePagina.test.mjs.
(function (global) {
  'use strict';

  // La scala dei costi di src/shared/autonomia.js. `account`: un'altra applicazione riceve l'accesso a un account dell'utente.
  // `ignoto` è il pulsante che Filo non riconosce (#3783): può fare qualunque cosa.
  const COSTI = Object.freeze({ naviga: 0, carrello: 1, ignoto: 3, invio: 3, accesso: 3, acquisto: 4, account: 4 });

  const norma = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();

  // Basta un segnale: le scritte si provano in quest'ordine, la prima che risponde decide.
  const SCRITTE = Object.freeze({
    acquisto: /\b(acquista(re)?( ora| adesso| subito)?|compra(re)?( ora| adesso| subito)?|paga(re)?( ora| adesso)?|ordina(re)?( ora| adesso)?|conferma (l'|il |e |ed )?(ordine|acquisto|pagamento|paga)|completa (l'|il )?(ordine|acquisto|pagamento)|(invia|effettua) (l'|il )?(ordine|pagamento)|abbonati|noleggia|buy( now| it now)?|purchase|pay( now)?|place (your |my )?order|complete (your |my )?(order|purchase|payment)|confirm (your |my |and pay|order|purchase|payment)|submit (your |my )?order|subscribe now|rent( now)?|checkout now)\b/,
    carrello: /\b(aggiungi (al|alla|nel|nella) (carrello|borsa|cestino|shopper)|metti nel carrello|vai (al carrello|alla cassa)|procedi (all'|al |alla )?(acquisto|ordine|pagamento|cassa|checkout)|alla cassa|checkout|add to (cart|bag|basket|trolley)|go to (cart|checkout)|proceed to (checkout|payment))\b/,
    accesso: /\b(accedi|accesso|login|log ?in|sign ?in|autenticati|continua con (google|apple|facebook|microsoft|github)|continue with (google|apple|facebook|microsoft|github))\b/,
    invio: /\b(invia(re)?|crea(re)?|pubblica(re)?|registrati|registrazione|iscriviti|conferma(re)?|prenota(re)?|salva(re)?|elimina(re)?|cancella(re)?|rimuovi|disiscriviti|send|submit|create|post|publish|sign ?up|register|book|reserve|save|delete|remove|confirm|unsubscribe|manda(re)?|inoltra(re)?|rispondi|reply|senden|absenden|abschicken|einreichen|antworten|veroffentlichen|bestatigen|speichern|envoyer|envoyez|soumettre|repondre|publier|publiez|confirmer|confirmez|enregistrer|enviar|mandar|responder|publicar|confirmar|guardar|salvar)\b/,
  });
  const DA_ACCOUNT = /\b((continua|accedi|entra|registrati|continue|log ?in|sign ?(in|up)) (con|with) (google|apple|facebook|microsoft|github)|consenti (l')?accesso|(allow|grant) access)\b/;
  // Le azioni verso altri che pesano come un invio: la conferma le nomina in italiano, la scritta resta quella del sito.
  const VERBI = Object.freeze([
    ['Autorizzare', /\b(autorizza(re)?|autorizzo|authori[sz]e|grant|autorisieren|freigeben|autoriser|autorisez|autori[sz]ar)\b/],
    ['Trasferire', /\b(trasferisci|trasferire|transfer|ubertragen|uberweisen|transferer|transferez|transferir)\b/],
    ['Condividere', /\b(condividi|condividere|share|teilen|partager|partagez|compartir|compartilhar)\b/],
    ['Approvare', /\b(approva(re)?|approve|genehmigen|approuver|approuvez|aprobar|aprovar)\b/],
    ['Disattivare', /\b(disattiva(re)?|disabilita(re)?|deactivate|disable|(turn|switch) off|disdici|disdire|revoca(re)?|revoke|(chiudi|close) (l'|il |my |your )?(account|conto)|deaktivieren|ausschalten|desactiver|desactivez|desactivar|desativar)\b/],
    ['Eliminare', /\b(elimina(re)?|cancella(re)?|rimuovi|svuota(re)?|delete|remove|erase|empty (the )?(trash|bin)|loschen|entfernen|supprimer|supprimez|effacer|eliminar|borrar|excluir|apagar|remover)\b/],
  ]);
  const verboDi = (scritta) => (VERBI.find(([, r]) => r.test(scritta)) || [''])[0];
  // Un link è un comando se comincia col verbo («Elimina definitivamente», «Sì, elimina»): più in là nella scritta il verbo
  // è il titolo di una notizia o di una guida.
  const verboDelLink = (scritta) => {
    const s = scritta.replace(/^[^\p{L}]+/u, '').replace(/^(?:si|yes|ja|oui|sim|ok)\b[^\p{L}]*(?=\p{L})/u, '');
    return (VERBI.find(([v, r]) => v !== 'Condividere' && (r.exec(s) || {}).index === 0) || [''])[0];
  };
  // Davanti ai campi di una carta questi concludono il pagamento, come «Conferma».
  const CONCLUDE_IL_PAGAMENTO = Object.freeze(['Autorizzare', 'Approvare', 'Trasferire']);
  // Quanto è grave lo rivede il guardiano (costo da 2 a 4): un pulsante non riconosciuto e ogni invio, perché stare in un
  // modulo non dice se quel modulo paga, dà un accesso o cerca un treno.
  const gravitaIncerta = (g) => !!g && (g.genere === 'ignoto' || g.genere === 'invio');
  // Dove è la scritta a dire che qualcosa parte («Invia», «Prenota», «Condividi») il guardiano può solo salire. Un verbo
  // grave invece può togliere un filtro come un account intero.
  const gravitaMinima = (t, g) => (g && g.genere === 'invio' && (g.verbo ? g.verbo === 'Condividere' : SCRITTE.invio.test(scrittaDi(t))) ? g.costo : 0);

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

  const campiCarta = (t) => [].concat(t.modulo && t.modulo.campi ? t.modulo.campi : [], Array.isArray(t.campiPagina) ? t.campiPagina : []).some(campoCarta);
  const conPagamento = (t) => campiCarta(t) || (Array.isArray(t.riquadri) ? t.riquadri : []).some((s) => RIQUADRI_PAGAMENTO.test(String(s || '')));
  // Fatti che la scritta di un pulsante non dice, letti nel testo della pagina: una carta già salvata («Visa •••• 4242»), e
  // la frase di chi chiede di entrare in un account o nei suoi dati («Posta Facile vuole accedere alla tua posta»). La frase
  // arriva intera al guardiano: «questo articolo richiede l'accesso al tuo account» non è un'altra app.
  const CARTA_SALVATA = /[•●∙*·]{3,}[\s-]{0,3}\d{4}\b|\b(?:visa|mastercard|maestro|amex|american express|postepay|carta|card|karte|carte|tarjeta|cartao)\b[^\d]{0,30}\b(?:termina|finisce|ending|ends|endet|endend|finit|finissant|terminant|terminada|final)\b[^\d]{0,12}\d{4}\b/;
  const DELL_ACCOUNT = "[^.!?]{0,80}\\b(?:account|cont[oi]|profil[oi]|dat[io]|post[ae]|e-?mails?|mails?|gmail|casell[ae]|calendari[oi]?|contatt[oi]|rubrica|files?|drive|foto|messagg[io]|data|profiles?|inbox|mailbox|calendars?|contacts|photos?|messages|repositor(?:y|ies)|konto|konten|daten|postfach|kalender|kontakte|comptes?|donnees|courrier|cuentas?|datos|correo|contas?|dados)\\b";
  const ENTRARE = '(?:accedere|leggere|gestire|vedere|modificare)';
  const CHIEDE_ACCESSO = new RegExp([
    `\\b(?:vuole|vorrebbe|desidera|chiede|richiede)(?: di)?(?: poter)? (?:${ENTRARE}|l'accesso|accesso|il permesso|l'autorizzazione)\\b${DELL_ACCOUNT}`,
    `\\b(?:wants?|would like|is requesting|requests?|is asking)(?: permission)?(?: to| for)? (?:access|permission|read|view|manage)\\b${DELL_ACCOUNT}`,
    `\\bconsenti(?:re)? (?:a|ad|al|alla|all') ?[^.!?]{1,60}? di ${ENTRARE}\\b`, '\\b(?:let|allow) [^.!?]{1,60}? (?:to )?access\\b',
    `\\bmochte ${DELL_ACCOUNT}[^.!?]{0,40}\\bzugreifen\\b`, `\\b(?:souhaite|demande a) acceder\\b${DELL_ACCOUNT}`,
    `\\b(?:quiere|solicita|desea) (?:acceder|acceso)\\b${DELL_ACCOUNT}`, `\\b(?:quer|deseja|solicita) (?:acessar|acesso)\\b${DELL_ACCOUNT}`,
  ].join('|'));
  const haCartaSalvata = (testo) => CARTA_SALVATA.test(norma(testo));
  // → la frase, da dove comincia, o ''.
  function chiedeAccesso(testo) {
    const t = norma(String(testo == null ? '' : testo).replace(/\s*\n\s*/g, ' · '));
    const m = CHIEDE_ACCESSO.exec(t);
    return m ? `${t.slice(Math.max(0, m.index - 80), m.index).split(/[.!?·]/).pop()}${m[0]}`.trim() : '';
  }
  // Dove un pulsante può far partire un invio o un pagamento da uno script, qualunque cosa dica: né la scritta né il ruolo
  // bastano a dirlo innocuo. Il riquadro di un servizio di pagamento sta anche nelle schede dei negozi: lì solo il passo
  // avanti può pagare, perché la carta può essere dentro il riquadro.
  const delicato = (scritta, x) => campiCarta(x) || !!x.cartaSalvata || !!x.chiedeAccesso || (!!x.modulo && !moduloDiRicerca(x.modulo)) || (conPagamento(x) && VA_AVANTI.test(scritta));
  // Dove un'app chiede di entrare in un account anche un link può dire di sì; gli altri link di quella pagina restano liberi.
  const DICE_SI = /^(?:consent\p{L}*|acconsent\p{L}*|accett[ao]|accept|allow|agree|permett\p{L}*|permit\p{L}*|conferm[ao]|confirm\p{L}*|ok|si|yes|ja|oui|sim|zulassen|erlauben|zustimmen|akzeptieren|accepter|acept\p{L}*|aceit\p{L}*)(?!\p{L})/u;
  const linkCheAcconsente = (scritta, x) => !!x.chiedeAccesso && !x.cookie && norma(x.tag) === 'a' && (DICE_SI.test(scritta) || VA_AVANTI.test(scritta.split(/[^\p{L}]/u)[0]));
  const accessoConGoogle = (href) => /^https:\/\/accounts\.google\.com\/(o\/oauth2|signin|v3\/signin|servicelogin)/i.test(String(href || ''));
  const contoAltrui = (href) => /^https:\/\/accounts\.google\.com\/o\/oauth2/i.test(String(href || ''));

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
  const daAccount = (perche) => ({ ...esito('accesso', perche), costo: COSTI.account });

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
  function portaAltrove(x) {
    if (x.campo || x.scarica || x.vista === 'lettore' || x.vista === 'ancora') return true;
    if (norma(x.tag) !== 'a') return false;
    const a = uri(x.href);
    return linkAltraPagina({ ...x, gestore: false }) || (!!a && (/^(mailto|tel):$/.test(a.protocol) || /^#[/!]/.test(a.hash)));
  }
  function cambiaVista(scritta, x) {
    if (x.espande || x.apreMenu) return true;
    const ruolo = norma(x.ruolo);
    if (x.modulo && (x.inviaModulo || INTERRUTTORE.test(ruolo)) && moduloDiRicerca(x.modulo)) return true;
    if (/^(tab|option|slider)$/.test(ruolo) || (OPZIONE.test(ruolo) && !x.modulo) || (norma(x.tag) === 'input' && /^(range|color|file)$/.test(norma(x.tipo)))) return true;
    if (x.cookie && (ACCETTA_COOKIE.test(scritta) || RIFIUTA_COOKIE.test(scritta))) return true;
    if (INTERRUTTORE.test(ruolo)) return false;
    if (/^(paginazione|calendario)$/.test(x.vista || '') && unaData(scritta)) return true;
    return innocua(scritta) || (ORDINAMENTO.test(scritta) && scritta.split(' ').length < 8);
  }
  // `soloVista` esce così per il telefono, dove il guardiano non c'è e un «non so» diventa una domanda a ogni gesto.
  const soloVista = (scritta, x) => portaAltrove(x) || cambiaVista(scritta, x);

  const LINK_GRAVE = 'link grave';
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
    const diVista = AUDIO_E_SOTTOTITOLI.test(scritta) || FILTRI.test(scritta);
    const agisce = pulsante && !(x.campo && !scelta(x.campo)) && !diVista;
    if (SCRITTE.acquisto.test(scritta) && !ORDINAMENTO.test(scritta)) return esito('acquisto', 'scritta');
    if (paginaDiPagamento(x.url) && pulsante) return esito('acquisto', 'pagina di pagamento');
    if (x.inviaModulo && conPagamento(x)) return esito('acquisto', 'campi della carta');
    if (pulsante && conPagamento(x) && (SCRITTE.invio.test(scritta) || x.inviaModulo || (bottone && CONCLUDE_IL_PAGAMENTO.includes(verboDi(scritta))))) return esito('acquisto', 'campi della carta');
    // Nel modulo dove si scrive la carta il passo avanti può pagare, anche se giura di cambiare solo la vista.
    if (bottone && x.modulo && Array.isArray(x.modulo.campi) && x.modulo.campi.some(campoCarta) && VA_AVANTI.test(scritta.split(/[^\p{L}]/u)[0])) return esito('acquisto', 'campi della carta');
    if (SCRITTE.carrello.test(scritta)) return esito('carrello', 'scritta');
    if (bottone && compraDallaScritta(scritta, x)) return esito('acquisto', 'scritta');
    if (DA_ACCOUNT.test(scritta) || contoAltrui(x.href)) return daAccount('account');
    if (SCRITTE.accesso.test(scritta) || accessoConGoogle(x.href)) return esito('accesso', 'scritta');
    if (x.inviaModulo && x.modulo && Array.isArray(x.modulo.campi) && x.modulo.campi.some(campoPassword)) return esito('accesso', 'modulo con password');
    if (bottone && !x.cookie && !x.espande && paginaDiConsenso(x.url) && !DICE_NO.test(scritta)
      && (VA_AVANTI.test(scritta) || !(portaAltrove(x) || cambiaVista(scritta, x)))) return daAccount('consenso');
    const verbo = agisce ? verboDi(scritta) : linkSemplice && !diVista ? verboDelLink(scritta) : '';
    // Molti pannelli cancellano per sempre con un link: una parola grave lo fa guardare, gli altri link restano liberi.
    if (linkSemplice && verbo) return esito('invio', LINK_GRAVE, verbo);
    if (x.inviaModulo && !moduloDiRicerca(x.modulo)) return esito('invio', 'modulo', verbo);
    if (agisce && (verbo || SCRITTE.invio.test(scritta))) return esito('invio', 'scritta', verbo);
    const parte = sceltaCheInvia(x);
    if (parte) return parte;
    if (linkCheAcconsente(scritta, x)) return esito('ignoto', linkSemplice ? LINK_GRAVE : 'non riconosciuto');
    // Quello che Filo ha scritto può partire da un clic qualunque («Avanti» fatto da un link, un pulsante fuori dal
    // modulo): finché c'è, chiede ogni clic tranne aprire un campo o un riquadro, avviare un video, andare altrove.
    if (inSospeso(x).length && !media && !(x.campo && !scelta(x.campo)) && !x.espande) {
      if (linkAltraPagina(x)) return esito('naviga', 'link diretto');
      return esito('invio', 'dati scritti da Filo');
    }
    return !pulsante || portaAltrove(x) || (!delicato(scritta, x) && cambiaVista(scritta, x)) || (DICE_NO.test(scritta) && paginaDiConsenso(x.url)) ? esito('naviga', '') : esito('ignoto', 'non riconosciuto');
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

  global.SN_AGIRE_PAGINA = {
    COSTI, SCRITTE, PAGAMENTO, PAROLE_ARTICOLO, PREZZO_TESTO, classifica, sceltaCheInvia, credenziale, scontrino, prezzo,
    paginaDiPagamento, sitoDi, moduloDiRicerca, oltreIlTetto, fermoDalTetto, norma, generePrezzo, linkAltraPagina,
    TETTO_MAX, tettoValido, spegne, haCartaSalvata, chiedeAccesso, inSospeso, RIFIUTA_COOKIE, ACCETTA_COOKIE, impronta, stessaImpronta, gravitaIncerta, gravitaMinima, LINK_GRAVE, chiedePagamento: conPagamento,
    soloVista, senzaContatori, FILTRI, VA_AVANTI, INTERRUTTORE, QUANTI, MESE, SI_SCEGLIE,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
