# Pattern di sicurezza e privacy

Da leggere intero prima di toccare un canale fra pagine e main, il server e le sue regole, un prompt, o ciò che Filo mostra
dentro un sito. Stessa forma di [`PATTERNS.md`](PATTERNS.md), che dice anche come si aggiunge una voce.

- **[Nuovo tipo di messaggio: decidi SUBITO se le pagine web possono chiamarlo](patterns/nuovo-tipo-di-messaggio-decidi-subito-se-le-pagine-web.md)** — Liste di ciò che è ammesso; l'origine si controlla prima dell'identità.
- **[«Sei loggato» non è un permesso](patterns/sei-loggato-non-e-un-permesso.md)** — Un documento con segreti condivisi lo legge solo un admin o una funzione del server.
- **[Un testo salvato che entra in ogni prompt](patterns/un-testo-salvato-che-entra-in-ogni-prompt.md)** — Il popup lo mostra esatto, il tetto rifiuta senza tagliare, l'utente lo toglie riga per riga.
- **[Il canale fidato non trasporta testo di fuori](patterns/il-canale-fidato-non-trasporta-testo-di-fuori.md)** — Il testo di altri entra nel prompt imbustato da una funzione sola e dichiarato come dati.
- **[Una regola di sicurezza non sa nascondere un campo](patterns/una-regola-di-sicurezza-non-sa-nascondere-un-campo.md)** — La parte pubblica è una vista a sé, scritta da chi ha l'autorità.
- **[Un pezzo di Filo dentro un sito ubbidisce solo all'utente](patterns/un-pezzo-di-filo-in-un-sito-ubbidisce-solo-all-utente.md)** — Solo eventi `isTrusted` (`SN_FILO_UI.gestoVero`); un testo privato sta in uno shadow chiuso.
- **[La barra dei tasti chiede alla pagina, e la pagina non la vede](patterns/la-barra-dei-tasti-chiede-alla-pagina.md)** — La prima lettera resta al sito, le altre aspettano il verdetto; ad aprire è sempre un tasto visto dal main.
- **[Una conferma su un sito sta fuori dal suo documento](patterns/una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md)** — La disegna il main; un dato dell'utente parte solo quando lui lo sceglie.
- **[Un avviso su una pagina non sta dentro la pagina](patterns/un-avviso-su-una-pagina-non-sta-dentro-la-pagina.md)** — Una vista che copre la scheda, con lo stato nel main.
- **[Una chiamata che spende parte da un gesto vero](patterns/una-chiamata-che-spende-parte-da-un-gesto-vero.md)** — Lo chiede a `SN_GESTO`: un gesto paga una chiamata sola, sulla cosa toccata.
- **[Un clic vero dato a una pagina è un gesto regalato](patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md)** — `sendInputEvent` lo decide il main, solo dove serve; `executeJavaScript(…, true)` mai.
- **[Una pagina si guida coi nomi che vede chi la usa](patterns/una-pagina-si-guida-coi-nomi-che-vede-chi-la-usa.md)** — Testo visibile e nomi, mai le classi del sito; chi ha scritto una mail lo dice Filo, fuori dalla busta.
- **[La posta letta in sottofondo propone, e non fa](patterns/la-posta-letta-in-sottofondo-propone-e-non-fa.md)** — Il perimetro lo dichiara il motore; ciò che farebbe uscire un codice si ferma e si dice.
- **[Un permesso si concede col verbo stretto: `read` è anche `list`](patterns/un-permesso-si-concede-col-verbo-stretto-read-e-anche-list.md)** — `get` e `create`, mai `read` e `write`: regalano elenco e sovrascrittura.
- **[Una credenziale si manda all'indirizzo esatto, non all'host](patterns/una-credenziale-si-manda-all-indirizzo-esatto-non-all-host.md)** — Si confronta la risorsa intera, bucket compreso, parsando l'URL.
- **[Un file del computer in una scheda vive in una sessione sua](patterns/un-file-del-computer-in-una-scheda-vive-in-una-sessione-sua.md)** — Senza rete, e legge solo la cartella del file aperto.
- **[Il lettore video è la scheda del video, vestita](patterns/il-lettore-video-e-la-scheda-del-video-vestita.md)** — L'indirizzo resta quello vero; dal lettore arrivano numeri e nomi da un elenco, mai un percorso.
- **[Un collegamento dice dove porta](patterns/un-collegamento-dice-dove-porta.md)** — La scritta nomina il sito: si accorcia il percorso, mai la coda del sito.
- **[Azioni di Filo: livello di sicurezza statico nel registro, mai deciso dall'LLM](patterns/azioni-di-filo-livello-di-sicurezza-statico-nel-registro.md)** — Controllo: `tests/unit/autonomia.test.mjs`.
- **[Il codice di Filo nella pagina usa solo funzioni prese prima di lei](patterns/il-codice-di-filo-nella-pagina-usa-solo-funzioni-prese-prima-di-lei.md)** — Prese all'avvio, chiamate con `Reflect.apply`, oggetti senza prototipo.
- **[Un protocollo di sistema ti consegna tutto: filtra l'host, e distingui il silenzio dal rifiuto](patterns/un-protocollo-di-sistema-ti-consegna-tutto-filtra-lhost.md)** — Altri host: silenzio. Il nostro scritto male: si dice.
- **[Anonimo si guarda campo per campo, non a colpo d'occhio](patterns/anonimo-si-guarda-campo-per-campo.md)** — «Dice chi è stato?» si chiede a ogni campo; uno non riscrivibile si rifiuta.
- **[Il computer si comanda con script fissi, e i parametri stanno nell'ambiente](patterns/il-computer-si-comanda-con-script-fissi.md)** — I nomi si risolvono contro l'elenco vero; chat e tasti, stessa porta.
- **[Il modello propone, e il codice decide cosa si tocca sul computer](patterns/il-modello-propone-e-il-codice-tocca-il-computer.md)** — Elenco chiuso di tipi, ogni voce ricontrollata prima, custodia di 30 giorni.
- **[I poteri di amministratore hanno un elenco chiuso](patterns/i-poteri-di-amministratore-hanno-un-elenco-chiuso.md)** — I passi sono scritti prima del permesso; dopo si chiamano solo per id.
- **[Chi suona sono i programmi e le schede, in una lista sola](patterns/chi-suona-sono-i-programmi-e-le-schede.md)** — Titoli e nomi delle uscite restano fuori dal modello e dai siti.
- **[Leggere in blocco i file dell'utente: il cloud resta nel cloud](patterns/leggere-in-blocco-i-file-dell-utente-il-cloud.md)** — Su Mac niente Documenti, Scrivania e Download prima di una richiesta.
- **[Una somma su meno di cinque copie non dice il numero](patterns/una-somma-su-meno-di-cinque-copie-non-dice-il-numero.md)** — Si scrive «meno di 5», e la soglia la applica il main.
- **[Un'app scritta da un modello torna solo dati](patterns/unapp-scritta-da-un-modello-torna-solo-dati.md)** — Gira in un recinto senza rete, legge una copia ridotta; a disegnare e ad agire è Filo.
- **[I segreti salvati escono solo nel campo scelto](patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md)** — Un gesto, sull'origine esatta letta dal main; mai da un'azione della chat, mai verso un modello.
- **[Le librerie di altri si aggiornano da sole](patterns/le-librerie-si-aggiornano-da-sole.md)** — Subito per un difetto noto, dopo sette giorni per il resto; una nuova mai.
