# Pattern di sicurezza e privacy

Da leggere intero prima di toccare un canale fra pagine e main, il server e le sue regole, un prompt, o ciò che Filo mostra
dentro un sito. Stessa forma e stessi tetti di [`PATTERNS.md`](PATTERNS.md), che dice anche come si aggiunge una voce.

- **[Nuovo tipo di messaggio: decidi SUBITO se le pagine web possono chiamarlo](patterns/nuovo-tipo-di-messaggio-decidi-subito-se-le-pagine-web.md)** — Liste di ciò che è ammesso; l'origine si controlla prima dell'identità.
- **[Il preload delle pagine web gira in sandbox](patterns/il-preload-delle-pagine-web-gira-in-sandbox.md)** — Controllo: `tests/unit/preloadPacchetto.test.mjs`.
- **[«Sei loggato» non è un permesso](patterns/sei-loggato-non-e-un-permesso.md)** — Un documento con segreti condivisi lo legge solo un admin o una funzione del server.
- **[Un testo salvato che entra in ogni prompt](patterns/un-testo-salvato-che-entra-in-ogni-prompt.md)** — Il popup lo mostra esatto, il tetto rifiuta senza tagliare, l'utente lo toglie riga per riga.
- **[Il canale fidato non trasporta testo di fuori](patterns/il-canale-fidato-non-trasporta-testo-di-fuori.md)** — Il testo di altri entra nel prompt imbustato da una funzione sola e dichiarato come dati.
- **[Una regola di sicurezza non sa nascondere un campo](patterns/una-regola-di-sicurezza-non-sa-nascondere-un-campo.md)** — La parte pubblica è una vista a sé, scritta da chi ha l'autorità.
- **[Un pezzo di Filo dentro un sito ubbidisce solo all'utente](patterns/un-pezzo-di-filo-in-un-sito-ubbidisce-solo-all-utente.md)** — Solo eventi `isTrusted` (`SN_FILO_UI.gestoVero`); un testo privato sta in uno shadow chiuso.
- **[Una chiamata che spende parte da un gesto vero](patterns/una-chiamata-che-spende-parte-da-un-gesto-vero.md)** — Lo chiede a `SN_GESTO`: un gesto paga una chiamata sola, sulla cosa toccata.
- **[Un clic vero dato a una pagina è un gesto regalato](patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md)** — `sendInputEvent` e `executeJavaScript(…, true)` li decide il main, solo dove serve.
- **[Chiudere una lettura chiude anche la porta che la annunciava](patterns/chiudere-una-lettura-chiude-anche-la-porta-che-la-annunciava.md)** — Via da menu, icone, comandi e manifesto; dall'indirizzo si legge quale permesso manca.
- **[Un permesso si concede col verbo stretto: `read` è anche `list`](patterns/un-permesso-si-concede-col-verbo-stretto-read-e-anche-list.md)** — `get` e `create`, mai `read` e `write`: regalano elenco e sovrascrittura.
- **[Una credenziale si manda all'indirizzo esatto, non all'host](patterns/una-credenziale-si-manda-all-indirizzo-esatto-non-all-host.md)** — Si confronta la risorsa intera, bucket compreso, parsando l'URL.
- **[Prima dove punta, poi chi guarda](patterns/prima-dove-punta-poi-chi-guarda.md)** — A un indirizzo che non è di Filo si risponde allo stesso modo per tutti.
- **[Un file del computer in una scheda vive in una sessione sua](patterns/un-file-del-computer-in-una-scheda-vive-in-una-sessione-sua.md)** — Senza rete, e legge solo la cartella del file aperto.
- **[Un collegamento dice dove porta](patterns/un-collegamento-dice-dove-porta.md)** — La scritta nomina il sito: si accorcia il percorso, mai la coda del sito.
- **[Azioni di Filo: livello di sicurezza statico nel registro, mai deciso dall'LLM](patterns/azioni-di-filo-livello-di-sicurezza-statico-nel-registro.md)** — Controllo: `tests/unit/autonomia.test.mjs`.
- **[Un potere che legge testo di altri si dichiara prima di leggere](patterns/un-potere-che-legge-testo-di-altri-si-dichiara-prima.md)** — Dopo la lettura partono da sé solo le uscite dichiarate; le altre chiedono.
- **[Il codice di Filo nella pagina usa solo funzioni prese prima di lei](patterns/il-codice-di-filo-nella-pagina-usa-solo-funzioni-prese-prima-di-lei.md)** — Prese all'avvio, chiamate con `Reflect.apply`, oggetti senza prototipo.
- **[Un protocollo di sistema ti consegna tutto: filtra l'host, e distingui il silenzio dal rifiuto](patterns/un-protocollo-di-sistema-ti-consegna-tutto-filtra-lhost.md)** — Altri host: silenzio. Il nostro scritto male: si dice.
- **[Se basta l'indirizzo, l'indirizzo È la chiave — e un indirizzo non si revoca](patterns/se-basta-lindirizzo-lindirizzo-e-la-chiave.md)** — Con la raccolta si chiude anche la lettura del singolo elemento.
- **[Una tabella interrogata con una chiave scelta da fuori non ha eredità](patterns/una-tabella-interrogata-da-fuori-non-ha-eredita.md)** — `Object.create(null)`, e chi legge controlla la forma del risultato.
- **[Una raccolta condivisa si affetta nel percorso, non in un filtro](patterns/una-raccolta-condivisa-si-affetta-nel-percorso.md)** — Un filtro lo sceglie chi chiede, e può anche non metterlo.
- **[Quello che il server scrive da sé esce comunque](patterns/quello-che-il-server-scrive-da-se-esce-comunque.md)** — L'ora di creazione, per esempio: o legge il server, o l'evento si scrive molto dopo.
- **[Anonimo si guarda campo per campo, non a colpo d'occhio](patterns/anonimo-si-guarda-campo-per-campo.md)** — «Dice chi è stato?» si chiede a ogni campo; uno non riscrivibile si rifiuta.
- **[Il computer si comanda con script fissi, e i parametri stanno nell'ambiente](patterns/il-computer-si-comanda-con-script-fissi.md)** — I nomi si risolvono contro l'elenco vero; chat e tasti, stessa porta.
- **[Leggere in blocco i file dell'utente: il cloud resta nel cloud](patterns/leggere-in-blocco-i-file-dell-utente-il-cloud.md)** — Su Mac niente Documenti, Scrivania e Download prima di una richiesta.
- **[Una somma su meno di cinque copie non dice il numero](patterns/una-somma-su-meno-di-cinque-copie-non-dice-il-numero.md)** — Si scrive «meno di 5», e la soglia la applica il main.
- **[I segreti salvati escono solo nel campo scelto](patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md)** — Un gesto, sull'origine esatta letta dal main; mai da un'azione della chat, mai verso un modello.
