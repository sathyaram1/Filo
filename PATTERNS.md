# Pattern e convenzioni di Filo

Una regola per riga, da leggere tutte prima di toccare la UI o decidere di design; il racconto (perché, tentativi, codice)
si apre per quella che tocchi. Fuori da qui:

- sicurezza, privacy, canali e prompt: `PATTERNS-SICUREZZA.md`;
- prove e strumenti: `CLAUDE.md` e `docs/sviluppo.md`; processo dei feedback: `FEEDBACK-STATES.md`.

**Come si aggiunge**, solo se riusabile: `patterns/<slug>.md` comincia con `# <Titolo>` e `[← Tutti i pattern](../PATTERNS.md)`,
poi il racconto; qui una riga in fondo, stesso titolo e una frase. Tetti, nomi e rimandi li controlla
`tests/unit/patternsIndex.test.mjs`; dove sta una regola lo dice `node scripts/pattern-dove.mjs <parola>`.

**Già in `filo_design.txt`**, qui solo il titolo:

- **[Ogni schermata ha il minimo di oggetti, e di tipi diversi](patterns/ogni-schermata-ha-il-minimo-di-oggetti-e-di-tipi-diversi.md)**
- **[Una scelta ricordata si ricorda intera](patterns/una-scelta-ricordata-si-ricorda-intera.md)**
- **[Un numero che non si conosce non è uno zero](patterns/un-numero-che-non-si-conosce-non-e-uno-zero.md)**
- **[Classificare per decidere cosa si vede, mai cosa si conserva](patterns/classificare-per-decidere-cosa-si-vede-mai-cosa-si-conserva.md)**
- **[Un'azione che vive solo nel menu del tasto destro sparisce col contesto](patterns/un-azione-che-vive-solo-nel-menu-del-tasto-destro-sparisce.md)**
- **[Richieste ambigue: Filo applica subito + offre un controllo per raffinare](patterns/richieste-ambigue-filo-applica-subito-offre-un-controllo.md)**
- **[Una conferma non è un avviso sopra un fatto già compiuto](patterns/una-conferma-non-e-un-avviso-sopra-un-fatto-gia-compiuto.md)**
- **[Feature opzionali nel menu: la voce compare solo se può funzionare](patterns/feature-opzionali-nel-menu-la-voce-compare.md)**
- **[Una pagina di impostazioni aperta non è una fotografia](patterns/una-pagina-di-impostazioni-aperta-non-e-una-fotografia.md)**
- **["Vai a guardare in quell'altro posto": quel posto deve accorgersene DA APERTO](patterns/vai-a-guardare-in-quellaltro-posto-quel-posto.md)**
- **[Azione distruttiva: l'"Annulla" effimero non può essere l'UNICA rete](patterns/azione-distruttiva-lannulla-effimero-non-puo-essere-lunica.md)**
- **[Errori in chat: mai il messaggio grezzo, sempre una frase + un modo di riprovare](patterns/errori-in-chat-mai-il-messaggio-grezzo-sempre-una-frase.md)**
- **[Una promessa fatta all'utente non può dipendere dal modello](patterns/una-promessa-fatta-allutente-non-puo-dipendere-dal-modello.md)**
- **[In chat: i passi intermedi sono TRACCE, i risultati sono bottoni](patterns/in-chat-i-passi-intermedi-sono-tracce-i-risultati.md)**
- **[Contenuto nascosto (sezioni chiuse, filtri, collassi): rivelalo, non toccarlo di nascosto](patterns/contenuto-nascosto-sezioni-chiuse-filtri-collassi-rivelalo.md)**
- **[Una conferma sul posto tiene ferma la sua scatola](patterns/una-conferma-sul-posto-tiene-ferma-la-sua-scatola.md)**
- **[Se un dato ESCE da Filo, deve poter RIENTRARE (e l'import mostra prima cosa scrive)](patterns/se-un-dato-esce-da-filo-deve-poter-rientrare-e-limport.md)**

**Le altre:**

- **[Filosofia: Filo è minimale](patterns/filosofia-filo-e-minimale.md)** — Prima di aggiungere, chiediti se togliere; «nulla è troppo» vale per le funzioni, non per gli elementi a schermo.
- **[Controllo custom dentro una `<label>`: `.sn-page label` te lo appiattisce](patterns/controllo-custom-dentro-una-label-sn-page-label.md)** — Con `.sn-page label.<classe>` si rimettono `margin`, colore e `display`.
- **[Una classe che scrive `display` deve lasciarsi nascondere](patterns/una-classe-che-scrive-display-deve-lasciarsi-nascondere.md)** — Accanto si scrive sempre `[hidden] { display: none }`.
- **[Controlli UI custom: tema di Filo, non default del browser](patterns/controlli-ui-custom-tema-di-filo-non-default-del-browser.md)** — Somigliano a quelli che Filo ha già.
- **[Un'etichetta si scrive title o data-tip e la mostra Filo](patterns/un-etichetta-si-scrive-title-o-data-tip-e-la-mostra-filo.md)** — La disegna `SN_SUGGERIMENTO`, mai un tooltip fatto a mano.
- **[Il corsivo di Filo è solo delle spiegazioni al passaggio](patterns/il-corsivo-di-filo-e-solo-delle-spiegazioni-al-passaggio.md)** — Il modello scrive `{{termine|spiegazione}}`; la superficie attacca `SN_SPIEGAZIONI`.
- **[Estetica: ogni variabile visiva è un token del registro, mai un valore sparso](patterns/estetica-ogni-variabile-visiva-e-un-token-del-registro.md)** — Sta in `src/shared/themeTokens.js`; le durate passano da `--sn-motion`.
- **[Il dizionario del correttore è di Filo](patterns/il-dizionario-del-correttore-e-di-filo.md)** — Le parole sbagliate le dice `SN_DIZIONARIO`, mai `webFrame`.
- **[Un numero si apre su cosa ha contato](patterns/un-numero-si-apre-su-cosa-ha-contato.md)** — Con clic, tastiera e tasto destro; senza righe non sembra cliccabile.
- **[Il contesto è la coda del filo, e il prefisso non si muove](patterns/il-contesto-e-la-coda-del-filo-e-il-prefisso-non-si-muove.md)** — Ultimi giorni entro due tetti; si aggiunge solo in coda.
- **[La home è la coda del filo](patterns/la-home-e-la-coda-del-filo.md)** — Filo scrive per primo solo quando succede qualcosa.
- **[Il quaderno delle memorie è l'indice del filo](patterns/il-quaderno-delle-memorie-e-l-indice-del-filo.md)** — Ogni riga sa da quale tratto è nata; tolta, non torna.
- **[Il ricordo si stacca dal rumore, non supera una soglia fissa](patterns/il-ricordo-si-stacca-dal-rumore.md)** — Conta lo scarto dalla mediana; con pochi confronti decidono le parole.
- **[Una scansione chiede i campi che usa, e si paga una volta](patterns/una-scansione-chiede-i-campi-che-usa-e-si-paga-una-volta.md)** — Conta sul server; chi vuole tutto arriva in fondo col cursore.
- **[Un file lasciato dove la pagina non lo vuole va alla chat](patterns/un-file-lasciato-dove-la-pagina-non-lo-vuole-va-alla-chat.md)** — Decide la pagina sul `dragover`; valgono solo eventi veri.
- **[Chi guarda in continuo chiede cosa è cambiato, non tutto](patterns/chi-guarda-in-continuo-chiede-cosa-e-cambiato.md)** — Prima le versioni, poi le sole righe nuove, a pagina visibile.
- **[Chi rilegge tutto e riscrive tutto mette le scritture in fila](patterns/chi-rilegge-tutto-e-riscrive-tutto-mette-le-scritture-in-fila.md)** — Una pagina manda la sua modifica, non la copia intera.
- **[La fine di una cosa la constata chi resta, non chi se ne va](patterns/la-fine-di-una-cosa-non-la-annuncia-la-pagina-che-muore.md)** — La dichiara il main, che ascolta la morte del `webContents`.
- **[Se Filo sa CREARE una cosa, deve saperla anche togliere e cambiare](patterns/se-filo-sa-creare-una-cosa-deve-saperla-anche-togliere.md)** — Le tre azioni si progettano insieme.
- **[Un modello si prende SEMPRE dalla configurazione, e il punto va censito](patterns/un-modello-si-prende-sempre-dalla-configurazione-e-il-punto.md)** — Controllo: `tests/unit/modelUsage.test.mjs`.
- **[Un interruttore che promette una garanzia non ha ripieghi silenziosi](patterns/un-interruttore-che-promette-una-garanzia-non-ha-ripieghi.md)** — Vale su ogni cammino; nel dubbio, vietato.
- **[Una lista remota che SOSTITUISCE quella del codice deve dire cosa sta scoprendo](patterns/una-lista-remota-che-sostituisce-quella-del-codice.md)** — La pagina mostra la deriva; una lista vuota è una scelta.
- **[Menu contestuale proprio nelle pagine filo://: `preventDefault` e il menu di Filo si fa da parte](patterns/menu-contestuale-proprio-nelle-pagine-filo-preventdefault.md)** — Quello generale ascolta in bubble.
- **[Un avviso che grida al lupo smette di essere letto](patterns/un-avviso-che-grida-al-lupo-smette-di-essere-letto.md)** — Meglio un segnale più preciso che una soglia più larga.
- **[Il manifesto dice cosa succede, non una voce da cliccare](patterns/il-manifesto-dice-cosa-succede-non-una-voce-da-cliccare.md)** — Cita solo voci che esistono; una voce tolta esce da i18n.
- **[Menu contestuale: se Filo sostituisce il menu nativo, deve coprire OGNI tipo di elemento](patterns/menu-contestuale-se-filo-sostituisce-il-menu-nativo.md)** — Un tipo scoperto è un'azione persa.
- **[Il tasto destro è a icone, e ogni sua azione sta nell'elenco unico](patterns/il-tasto-destro-e-a-icone.md)** — Si aggiunge a `VERBI` in `src/shared/disposizioneIcone.js`.
- **[Globale nella barra, contestuale nel tasto destro](patterns/globale-nella-barra-contestuale-nel-tasto-destro.md)** — Finestra e pagina intera nella barra, l'elemento nel tasto destro; ogni spostamento si annulla.
- **[Un'app che prende la colonna destra della home esce come le altre](patterns/unapp-che-prende-la-colonna-esce-come-le-altre.md)** — La chiede a `SN_DASH_COLONNA`, con Esc e Indietro (`filo_design.txt` § TUTTO È UN'APP).
- **[Esc chiude prima il riquadro aperto, poi la modalità](patterns/esc-chiude-prima-il-riquadro-aperto-poi-la-modalita.md)** — L'uscita parte solo se nessuno si è preso l'Esc.
- **[Riquadri incorporati (iframe): Filo gira anche lì, ma un riquadro non è la pagina](patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md)** — Ciò che riguarda la pagina deve entrare nei riquadri.
- **[Lo zoom lo tiene Filo, non la pagina](patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md)** — Tasti, percentuale e memoria per sito nel main; Ctrl+rotella va prima al sito.
- **[Chi registra una combinazione riceve anche i tasti che Filo si prende](patterns/chi-registra-una-combinazione-riceve-anche-i-tasti-che-filo.md)** — La pagina chiede l'ascolto al main, che smette di prenderli.
- **[Un tasto preso nasconde il rilascio che segue](patterns/un-tasto-preso-nasconde-il-suo-rilascio.md)** — Un gesto che finisce col rilascio vuole un'altra uscita.
- **[Un documento riscritto non spegne Filo](patterns/un-documento-riscritto-non-spegne-filo.md)** — Il preload rimette ascoltatori, stili e segni da sé.
- **[Popup menu: il "submenu" è una voce a due zone che riapre il menu](patterns/popup-menu-il-submenu-e-una-voce-a-due-zone-che-riapre.md)** — Si fa con `subAction`, nello stesso punto.
- **[La tastiera su schermo non prende il fuoco](patterns/la-tastiera-su-schermo-non-prende-il-fuoco.md)** — Finestra `focusable: false`; i tasti li manda il main con `sendInputEvent`.
- **[Una finestra a comparsa nasce una volta e si riusa](patterns/una-finestra-a-comparsa-nasce-una-volta-e-si-riusa.md)** — Cambiano voci, posizione e visibilità, mai il documento.
- **[Icone: il popup della shell ha un registro SUO, cambiare `icons.js` non basta](patterns/icone-il-popup-della-shell-ha-un-registro-suo-cambiare-icons.md)** — Controllo: `tests/unit/iconePopupUgualiAllaLibreria.test.mjs`.
- **[Colore identità delle tab: brand del sito, mai chrome neutra](patterns/colore-identita-delle-tab-brand-del-sito-mai-chrome-neutra.md)** — Bianco, nero e grigio non identificano: si ripiega sul favicon.
- **[Evidenziare testo sulla pagina: CSS Custom Highlight API, mai wrappare in `<span>`](patterns/evidenziare-testo-sulla-pagina-css-custom-highlight-api.md)** — Gli `<span>` mutano il DOM dell'ospite.
- **[Riscrivere il testo di una pagina esterna: niente whitelist di tag, e si spostano i NODI](patterns/riscrivere-il-testo-di-una-pagina-esterna-niente-whitelist.md)** — Anche attributi e titolo della scheda.
- **[Operazione a chunk che può fallire a metà: tre stati, ripresa, avviso onesto](patterns/operazione-a-chunk-che-puo-fallire-a-meta-tre-stati-ripresa.md)** — Assente, parziale o completa; riprende da dove era.
- **[Sintesi vocale/operazioni a modello lente: spezza in chunk + cache, non un colpo solo](patterns/sintesi-vocale-operazioni-a-modello-lente-spezza-in-chunk.md)** — Il primo pezzo, corto, parte subito.
- **[Grafici/chart: SVG generato a mano, niente librerie esterne](patterns/grafici-chart-svg-generato-a-mano-niente-librerie-esterne.md)** — Si costruiscono nel DOM.
- **[Un grafico nel tempo disegna anche i periodi vuoti](patterns/un-grafico-nel-tempo-disegna-anche-i-periodi-vuoti.md)** — Le colonne nascono dalla finestra scelta, non dai dati.
- **[Una lista di migliaia di righe conta una volta per passaggio](patterns/una-lista-di-migliaia-di-righe-conta-una-volta-per-passaggio.md)** — Prima si misura con righe vere; poi si disegna a fette.
- **[Quello che deve farsi sentire ovunque vive nella shell, non in una pagina](patterns/quello-che-deve-farsi-sentire-ovunque-vive-nella-shell.md)** — Si ferma dalla fila di tab, mai coperta.
- **[Un avviso prende la forma di dove sei](patterns/un-avviso-prende-la-forma-di-dove-sei.md)** — La sceglie `SN_FORMA_AVVISO`; `new Notification` solo in `avvisoSistema.js`.
- **[Una scheda che nasce da un'altra si prepara sotto quella di partenza](patterns/una-scheda-che-nasce-da-un-altra-si-prepara-sotto-quella-di-partenza.md)** — Viene davanti quando il velo è arrivato.
- **[La shell non disegna sopra la pagina: ci vuole una vista in cima](patterns/la-shell-non-disegna-sopra-la-pagina.md)** — Una `WebContentsView`; le animazioni nel content overlay.
- **[La fila delle schede è una sola, anche a schermo intero](patterns/la-fila-delle-schede-e-una-sola-anche-a-schermo-intero.md)** — Stesso modulo e stile della shell; le schede si riconciliano per id.
- **[I riquadri di Filo su un sito stanno sopra la scheda](patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md)** — Avvisi, conferme, menu e pannelli: mai nel documento del sito.
- **[Spiegazione e Aiuto sono la chat della home accanto alla pagina](patterns/spiegazione-e-aiuto-sono-la-chat-della-home-accanto-alla-pagina.md)** — Una chat sola fa tutto; da un sito, solo con un gesto vero.
- **[L'anteprima di una scheda si scatta prima che serva](patterns/l-anteprima-di-una-scheda-si-scatta-prima-che-serva.md)** — Un attimo prima che vada dietro; l'hover non aspetta mai.
- **[La scheda nuova è pronta prima che serva](patterns/la-scheda-nuova-e-pronta-prima-che-serva.md)** — Una home nascosta per finestra; la consegna la dice il main.
- **[Popup d'avvio della home: incatenali, non sovrapporli](patterns/popup-davvio-della-home-incatenali-non-sovrapporli.md)** — Restano, uno alla volta: il secondo parte alla chiusura del primo.
- **[Una pagina divisa in parti: la pagina possiede lo stato, le parti lo chiedono](patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md)** — Ogni parte sta fra gli `<script>` della pagina.
- **[Le carte della home hanno un contratto unico](patterns/le-carte-della-home-hanno-un-contratto-unico.md)** — Una carta nuova entra nel catalogo condiviso, non in un `if`.
- **[Un gioco dell'owner entra come pagina, con un ponte al posto del suo server](patterns/un-gioco-dell-owner-entra-come-pagina-con-un-ponte-al-posto-del-suo-server.md)** — Sta in `giochi/<gioco>/`; i modelli li sceglie il main.
- **[Stack di overlay impilati: limita il numero e non superare mai il viewport](patterns/stack-di-overlay-impilati-limita-il-numero-e-non-superare.md)** — Un testo accorciato si vede tagliato, intero all'hover.
- **[Un riquadro che si riempie dopo si ancora dal lato che non si muove](patterns/un-riquadro-che-si-riempie-dopo-si-ancora-dal-lato.md)** — E si rimisura quando il contenuto arriva.
- **[Un'etichetta di origine è una dichiarazione, non una prova](patterns/unetichetta-di-origine-e-una-dichiarazione-non-una-prova.md)** — Senza etichetta non si scrive niente; una firma verificata si distingue.
- **[Un passaggio che non ha dato parere resta al suo posto, grigio](patterns/un-passaggio-che-non-ha-dato-parere-resta-al-suo-posto.md)** — Eccezione alla voce che non compare: cliccato dice perché.
- **[Il colore di una card dice che DECISIONE serve, non lo stato interno](patterns/il-colore-di-una-card-dice-che-decisione-serve-non-lo-stato.md)** — Accanto, una frase sulla situazione di oggi.
- **[Liste/chat che si ricostruiscono in streaming: auto-follow SOLO se sei in fondo](patterns/liste-chat-che-si-ricostruiscono-in-streaming-auto-follow.md)** — Mai strappare lo scorrimento a chi rilegge.
- **[Un controllo che RIFIUTA non rifiuta mai in silenzio (e si può scavalcare)](patterns/un-controllo-che-rifiuta-non-rifiuta-mai-in-silenzio.md)** — Nomina la cosa; solo la sicurezza non si scavalca.
- **[Se può partire lo dice chi parte, non una dichiarazione a parte](patterns/se-puo-partire-lo-dice-chi-parte-non-una-dichiarazione.md)** — Il controllo interroga la stessa strada che poi parte.
- **[Accogliere un utente nuovo è una CONVERSAZIONE, e il segno "già accolto" si scrive alla fine](patterns/accogliere-un-utente-nuovo-e-una-conversazione-e-il-segno.md)** — Si salva turno per turno.
- **[Una parola che l'app riconosce da sé deve sapere A COSA l'utente sta rispondendo](patterns/una-parola-che-lapp-riconosce-da-se-deve-sapere-a-cosa.md)** — Solo frasi uguali sotto ogni domanda.
- **[Uno stesso messaggio, di fila a sé stesso, è lo stesso turno](patterns/uno-stesso-messaggio-di-fila-a-se-stesso-e-lo-stesso-turno.md)** — Non si salva e non si conta due volte.
- **[Filo ammette una mancanza → propone lui la segnalazione, non la chiede](patterns/filo-ammette-una-mancanza-propone-lui-la-segnalazione.md)** — Già scritta, nella stessa risposta, con la conferma aperta.
- **[Colonne ridimensionabili: divisore trascinabile, misura persistita, mai auto-resize](patterns/colonne-ridimensionabili-divisore-trascinabile-misura.md)** — Si muovono solo trascinando.
- **[Un'area che si prende «quello che avanza» pretende un tetto su ciò che le sta sopra](patterns/unarea-che-si-prende-quello-che-avanza-pretende-un-tetto.md)** — Un blocco che cresce scorre dentro di sé.
- **[Ripristini e annullamenti: riportano indietro SOLO ciò che il pannello mostra](patterns/ripristini-e-annullamenti-riportano-indietro.md)** — Mai uno snapshot intero.
- **[Aprire una scheda: primo piano solo se l'utente vuole ARRIVARCI](patterns/aprire-una-scheda-primo-piano-solo-se-lutente.md)** — Quella di sottofondo lascia un riferimento su cui tornare.
- **[Un testo scritto in una casella si salva da solo, o lo perdi](patterns/un-testo-scritto-in-una-casella-si-salva-da-solo-o-lo-perdi.md)** — Ogni casella si iscrive a `SN_CASELLE`.
- **[Una barra di sezioni dice quante cose contiene ogni sezione](patterns/una-barra-di-sezioni-dice-quante-cose-contiene-ogni-sezione.md)** — Il clic sul numero porta alle cose contate.
- **[Stessa cosa, stesse AZIONI: la tabella dei pulsanti sta nel modulo](patterns/stessa-cosa-stesse-azioni-la-tabella-dei-pulsanti.md)** — E sezioni omonime si riempiono con la stessa regola condivisa.
- **[Un clic, una scheda: nessuna azione ricompone la lista sotto il cursore](patterns/un-clic-una-scheda-nessuna-azione-ricompone-la-lista.md)** — Le righe si aggiornano al loro posto, per chiave, coi pulsanti fermi.
- **[Quello che il sistema aggancia da sé va DICHIARATO, o resta quello di Electron](patterns/quello-che-il-sistema-aggancia-da-se-va-dichiarato.md)** — La barra dei menu su Mac, per prima.
- **[In chat: il blocco di attività della domanda (uno per messaggio, avvolto a lavoro finito)](patterns/in-chat-il-blocco-di-attivita-della-domanda-chiuso.md)** — Passi veri, mai frasi inventate.
- **[Il filo dell'attesa: un nodo è un pensiero e le azioni che ne sono nate](patterns/il-filo-dell-attesa.md)** — Nessuna scritta di stato; il quadrato ferma subito.
- **[Voce, dettatura e vettori passano dal router come le chat (niente API del produttore)](patterns/voce-dettatura-e-vettori-passano-dal-router-come-le-chat.md)** — Con la stessa lista di esclusione.
- **[Lo stesso prompt composto in due posti diverge in silenzio](patterns/lo-stesso-prompt-composto-in-due-posti-diverge-in-silenzio.md)** — Lo compone chi ha i dati; chi sta a monte manda il dato grezzo.
- **[L'unità la dichiara chi ordina il conto, non il testo intorno](patterns/l-unita-la-dichiara-chi-ordina-il-conto.md)** — Il tipo sta nell'ordine: `[[calc: 3000/109.3 | eur]]`.
- **[Una cache scade con la richiesta, non solo con l'orologio](patterns/una-cache-scade-con-la-richiesta-non-solo-con-l-orologio.md)** — Vale solo se la richiesta che l'ha prodotta è identica.
- **[Un processo esterno scrive nella sua codifica, non nella tua](patterns/un-processo-esterno-scrive-nella-sua-codifica-non-nella-tua.md)** — Si impone prima che scriva: un carattere perso non torna.
- **[Lo stato che deve durare non si appunta sul messaggio](patterns/lo-stato-che-dura-non-si-appunta-sul-messaggio.md)** — Sta sulla scheda o sulla sessione, e si ricontrolla prima di usarlo.
- **[Mac e Linux si rompono in silenzio](patterns/mac-e-linux-si-rompono-in-silenzio.md)** — Regole in `CLAUDE.md`; controlli: `tests/unit/macSupport.test.mjs` e `tests/unit/linuxSupport.test.mjs`.
- **[Un cambio di stato lo registra chi salva, non chi chiede](patterns/un-cambio-di-stato-lo-registra-chi-salva-non-chi-chiede.md)** — Cosa non diventa evento sta col perché in `ESCLUSIONI`.
- **[Un archivio che cresce sta in file suoi, a sole aggiunte](patterns/un-archivio-che-cresce-sta-in-file-suoi-a-sole-aggiunte.md)** — Con `creaDeposito`, senza tetti; cancellare toglie davvero dal disco.
- **[Il computer si legge senza permessi e finché serve](patterns/il-computer-si-legge-senza-permessi-e-finche-serve.md)** — Solo mentre qualcuno guarda; un dato che chiede permesso si omette.
- **[Incolla lungo: un insertHTML al bordo di un blocco](patterns/incolla-lungo-un-inserthtml-al-bordo-di-un-blocco.md)** — Al bordo di un blocco con testo, mai dentro un paragrafo.
- **[Una copia si allinea confrontandola con la fonte, non con un segno messo al guasto](patterns/una-copia-si-allinea-confrontandola-con-la-fonte.md)** — Il confronto usa un'ora o un'impronta della fonte.
- **[In una lista le frecce cambiano l'elemento visto](patterns/in-una-lista-le-frecce-cambiano-l-elemento-visto.md)** — Lo aprono come il clic; campi di testo e menu tengono le loro.
- **[Android si costruisce senza rete](patterns/android-si-costruisce-senza-rete.md)** — Solo `npm run android:prepara` va in rete: riempie un deposito locale a partire dalle impronte e insiste sui rifiuti di Maven Central (429, e 404 su file che ha). Gradle gira sempre offline e legge solo da lì. Una versione cambia solo nel catalogo, poi `npm run android:prepara -- --aggiorna-verifica` riscrive le impronte. In routine manca l'emulatore: una prova sul telefono si dichiara non verificata.
