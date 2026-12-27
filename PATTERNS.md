# Pattern e convenzioni di Filo

Una regola per riga, da leggere tutte prima di toccare la UI o decidere di design; il file del pattern, al massimo 150
parole, si apre per quella che tocchi. Sicurezza, privacy, canali e prompt: `PATTERNS-SICUREZZA.md`.

**Come si aggiunge**, solo se serve ancora, se un agente capace non lo farebbe da sé e se nessun controllo automatico lo fa
già rispettare: `patterns/<slug>.md` con `# <Titolo>`, `[← Tutti i pattern](../PATTERNS.md)`, la regola, il perché in una
riga e quando si applica; qui una riga nella sua sezione, stesso titolo e una frase.

## Interfaccia e app

- **[Controllo custom dentro una `<label>`: `.sn-page label` te lo appiattisce](patterns/controllo-custom-dentro-una-label-sn-page-label.md)** — Con `.sn-page label.<classe>` si rimettono `margin`, colore e `display`.
- **[Una classe che scrive `display` deve lasciarsi nascondere](patterns/una-classe-che-scrive-display-deve-lasciarsi-nascondere.md)** — Accanto si scrive sempre `[hidden] { display: none }`.
- **[Controlli UI custom: tema di Filo, non default del browser](patterns/controlli-ui-custom-tema-di-filo-non-default-del-browser.md)** — Somigliano a quelli che Filo ha già.
- **[Un'etichetta si scrive title o data-tip e la mostra Filo](patterns/un-etichetta-si-scrive-title-o-data-tip-e-la-mostra-filo.md)** — La disegna `SN_SUGGERIMENTO`, mai un tooltip fatto a mano.
- **[Estetica: ogni variabile visiva è un token del registro, mai un valore sparso](patterns/estetica-ogni-variabile-visiva-e-un-token-del-registro.md)** — Sta in `src/shared/themeTokens.js`; le durate passano da `--sn-motion`.
- **[Un numero si apre su cosa ha contato](patterns/un-numero-si-apre-su-cosa-ha-contato.md)** — Con clic, tastiera e tasto destro; senza righe non sembra cliccabile.
- **[Il contesto è la coda del filo, e il prefisso non si muove](patterns/il-contesto-e-la-coda-del-filo-e-il-prefisso-non-si-muove.md)** — Ultimi giorni entro due tetti; si aggiunge solo in coda.
- **[Il ricordo si stacca dal rumore, non supera una soglia fissa](patterns/il-ricordo-si-stacca-dal-rumore.md)** — Entra solo con un sì della corsia veloce, e uno solo.
- **[Il filo cresce solo in coda, e cancellare è un evento](patterns/il-filo-cresce-solo-in-coda-e-cancellare-e-un-evento.md)** — Lo scrive solo `ilFilo.js`; dopo una cancellazione il file si riscrive senza quelle righe.
- **[La home è la coda del filo](patterns/la-home-e-la-coda-del-filo.md)** — Filo scrive per primo solo quando succede qualcosa.
- **[Una scansione chiede i campi che usa, e si paga una volta](patterns/una-scansione-chiede-i-campi-che-usa-e-si-paga-una-volta.md)** — Conta sul server e dice quanti documenti ha letto.
- **[Una pagina dei più recenti non è «tutto»](patterns/una-pagina-dei-piu-recenti-non-e-tutto.md)** — Chi vuole tutte le righe arriva in fondo col cursore.
- **[Chi guarda in continuo chiede cosa è cambiato, non tutto](patterns/chi-guarda-in-continuo-chiede-cosa-e-cambiato.md)** — Tutto all'apertura, poi le sole righe nuove, a pagina visibile.
- **[Chi rilegge tutto e riscrive tutto mette le scritture in fila](patterns/chi-rilegge-tutto-e-riscrive-tutto-mette-le-scritture-in-fila.md)** — Una pagina manda la sua modifica, non la copia intera.
- **[La fine di una cosa la constata chi resta, non chi se ne va](patterns/la-fine-di-una-cosa-non-la-annuncia-la-pagina-che-muore.md)** — La dichiara il main, che ascolta la morte del `webContents`.
- **[Un interruttore che promette una garanzia non ha ripieghi silenziosi](patterns/un-interruttore-che-promette-una-garanzia-non-ha-ripieghi.md)** — Vale su ogni cammino; nel dubbio, vietato.
- **[Menu contestuale proprio nelle pagine filo://: `preventDefault` e il menu di Filo si fa da parte](patterns/menu-contestuale-proprio-nelle-pagine-filo-preventdefault.md)** — Quello generale ascolta in bubble.
- **[Menu contestuale: se Filo sostituisce il menu nativo, deve coprire OGNI tipo di elemento](patterns/menu-contestuale-se-filo-sostituisce-il-menu-nativo.md)** — Un tipo scoperto è un'azione persa.
- **[Il tasto destro è a icone, e ogni sua azione sta nell'elenco unico](patterns/il-tasto-destro-e-a-icone.md)** — Si aggiunge a `VERBI` in `src/shared/disposizioneIcone.js`.
- **[Il menu del tasto destro sta in uno strato sopra la scheda](patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md)** — Le voci viaggiano come dati, la scelta torna come numero.
- **[Globale nella barra, contestuale nel tasto destro](patterns/globale-nella-barra-contestuale-nel-tasto-destro.md)** — Finestra e pagina intera nella barra, l'elemento nel tasto destro; ogni spostamento si annulla.
- **[Un'app che prende la colonna destra della home esce come le altre](patterns/unapp-che-prende-la-colonna-esce-come-le-altre.md)** — La chiede a `SN_DASH_COLONNA`, con Esc e Indietro (`filo_design.txt` § TUTTO È UN'APP).
- **[Esc chiude prima il riquadro aperto, poi la modalità](patterns/esc-chiude-prima-il-riquadro-aperto-poi-la-modalita.md)** — L'uscita parte solo se nessuno si è preso l'Esc.
- **[Riquadri incorporati (iframe): Filo gira anche lì, ma un riquadro non è la pagina](patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md)** — Un'azione sul testo della pagina deve entrare nei riquadri.
- **[Lo zoom lo tiene Filo, non la pagina](patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md)** — Tasti, percentuale e memoria per sito nel main; Ctrl+rotella va prima al sito.
- **[Chi registra una combinazione riceve anche i tasti che Filo si prende](patterns/chi-registra-una-combinazione-riceve-anche-i-tasti-che-filo.md)** — La pagina chiede l'ascolto al main, che smette di prenderli.
- **[Un tasto preso nasconde il rilascio che segue](patterns/un-tasto-preso-nasconde-il-suo-rilascio.md)** — Un gesto che finisce col rilascio vuole un'altra uscita.
- **[In una lista le frecce cambiano l'elemento visto](patterns/in-una-lista-le-frecce-cambiano-l-elemento-visto.md)** — Lo aprono come il clic; campi di testo e menu tengono le loro.
- **[Una finestra a comparsa nasce una volta e si riusa](patterns/una-finestra-a-comparsa-nasce-una-volta-e-si-riusa.md)** — Cambiano voci, posizione e visibilità, mai il documento.
- **[Un riquadro posato in un punto divide per lo zoom del testo](patterns/un-riquadro-posato-in-un-punto-divide-per-lo-zoom.md)** — Si mette con `SN_PUNTI_FINESTRA`, mai con `clientX` negli stili.
- **[Un avviso prende la forma di dove sei](patterns/un-avviso-prende-la-forma-di-dove-sei.md)** — La sceglie `SN_FORMA_AVVISO`; `new Notification` solo in `avvisoSistema.js`.
- **[Gli avvisi al centro dello schermo](patterns/gli-avvisi-al-centro.md)** — Solo se l'utente non deve fare niente e perderlo non costa nulla.
- **[La shell non disegna sopra la pagina: ci vuole una vista in cima](patterns/la-shell-non-disegna-sopra-la-pagina.md)** — Una `WebContentsView`; le animazioni nel content script.
- **[I riquadri di Filo su un sito stanno sopra la scheda](patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md)** — Nel documento del sito solo se lo strato manca.
- **[Una pagina pronta prima del clic nasce in una vista di Filo](patterns/una-pagina-pronta-prima-del-clic-nasce-in-una-vista-di-filo.md)** — Lo scambio lo fa il clic sul link, mai l'indirizzo.
- **[Spiegazione e Aiuto sono la chat della home accanto alla pagina](patterns/spiegazione-e-aiuto-sono-la-chat-della-home-accanto-alla-pagina.md)** — Una chat sola fa tutto; da un sito, solo con un gesto vero.
- **[Un PDF è una pagina di Filo con l'indirizzo del documento](patterns/un-pdf-e-una-pagina-di-filo-con-l-indirizzo-del-documento.md)** — `isInternal` è vero ma `tab.url` è il documento: si chiede a `idDellaScheda`.
- **[Una pagina divisa in parti: la pagina possiede lo stato, le parti lo chiedono](patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md)** — Ogni parte sta fra gli `<script>` della pagina.
- **[Le carte della home hanno un contratto unico](patterns/le-carte-della-home-hanno-un-contratto-unico.md)** — Una carta nuova entra nel catalogo condiviso, non in un `if`.
- **[Un gioco dell'owner entra come pagina, con un ponte al posto del suo server](patterns/un-gioco-dell-owner-entra-come-pagina-con-un-ponte-al-posto-del-suo-server.md)** — Sta in `giochi/<gioco>/`; il modello lo sceglie chi gioca, fra quelli di Filo.
- **[Un riquadro che si riempie dopo si ancora dal lato che non si muove](patterns/un-riquadro-che-si-riempie-dopo-si-ancora-dal-lato.md)** — E si rimisura quando il contenuto arriva.
- **[Un'etichetta di origine è una dichiarazione, non una prova](patterns/unetichetta-di-origine-e-una-dichiarazione-non-una-prova.md)** — Senza etichetta non si scrive niente; una firma verificata si distingue.
- **[Un testo scritto in una casella si salva da solo, o lo perdi](patterns/un-testo-scritto-in-una-casella-si-salva-da-solo-o-lo-perdi.md)** — Ogni casella si iscrive a `SN_CASELLE`.
- **[Un testo scritto in un sito è partito solo se una richiesta riuscita lo portava](patterns/sapere-se-un-testo-scritto-in-un-sito-e-partito.md)** — Il gesto (Invio, clic vicino) è solo il ripiego.
- **[Una lista che si rilegge da sola aggiorna le righe al loro posto](patterns/una-lista-che-si-rilegge-da-sola-aggiorna-le-righe-al-loro-posto.md)** — Per chiave, coi pulsanti fermi, anche dopo un clic.
- **[Il filo dell'attesa: un nodo è un pensiero e le azioni che ne sono nate](patterns/il-filo-dell-attesa.md)** — Nessuna scritta di stato; il quadrato ferma subito.
- **[Voce, dettatura e vettori passano dal router come le chat (niente API del produttore)](patterns/voce-dettatura-e-vettori-passano-dal-router-come-le-chat.md)** — Con la stessa lista di esclusione.
- **[Lo stato che deve durare non si appunta sul messaggio](patterns/lo-stato-che-dura-non-si-appunta-sul-messaggio.md)** — Sta sulla scheda o sulla sessione, e si ricontrolla prima di usarlo.
- **[Un archivio che cresce sta in file suoi, a sole aggiunte](patterns/un-archivio-che-cresce-sta-in-file-suoi-a-sole-aggiunte.md)** — Con `creaDeposito`, senza tetti; cancellare toglie davvero dal disco.
- **[Il computer si legge senza permessi e finché serve](patterns/il-computer-si-legge-senza-permessi-e-finche-serve.md)** — Solo mentre qualcuno guarda; un dato che chiede permesso si omette.
- **[Si copia tutto, e la forma la sceglie chi incolla](patterns/si-copia-tutto-e-la-forma-la-sceglie-chi-incolla.md)** — Una voce sola, da `copiaUnica.js`; l'incolla guarda il campo e offre le altre.

## Prove, pacchetti e lavoro

- **[Mac e Linux si rompono in silenzio](patterns/mac-e-linux-si-rompono-in-silenzio.md)** — Regole in `CLAUDE.md`; controlli: `tests/unit/macSupport.test.mjs` e `tests/unit/linuxSupport.test.mjs`.
- **[La fine riga la decide il repo, non la macchina che clona](patterns/la-fine-riga-la-decide-il-repo-non-la-macchina-che-clona.md)** — LF da `.gitattributes`; un NUL si scrive `\u0000`.
- **[Il motore si tiene fra le ultime tre major di Electron](patterns/il-motore-si-tiene-fra-le-ultime-tre-major-di-electron.md)** — Cosa leggere prima del salto.
- **[Android esce in una release sua](patterns/android-esce-in-una-release-sua.md)** — Tag fisso, mai «latest»; la firma non cambia mai.
- **[Un test chiede al sistema, non presume quello su cui è nato](patterns/un-test-chiede-al-sistema-non-presume-quello-su-cui-e-nato.md)** — Percorsi, tempo e fuoco cambiano da una macchina all'altra.
- **[Una suite accorpata riparte pulita a ogni prova](patterns/una-suite-accorpata-riparte-pulita-a-ogni-prova.md)** — Una app per area, con `appCondivisa()`.
- **[Le prove di un giro stanno nel ramo e la cartella si svuota](patterns/le-prove-di-un-giro-stanno-nel-ramo-e-la-cartella-si-svuota.md)** — `tests/verifica/<numero>/`, una corsa per giro; escono quando il lavoro passa.
- **[Una prova resta solo se ferma un guasto che conta](patterns/una-prova-resta-solo-se-ferma-un-guasto-che-conta.md)** — Eseguire è d'obbligo, lasciare una prova no; prima si allarga il caso che c'è.
- **[Il banco misura un passo senza compromessi](patterns/il-banco-misura-un-passo-senza-compromessi.md)** — Nessun numero peggiora oltre il rumore e almeno uno migliora.
- **[Il gusto che costa poco si mette in prova](patterns/il-gusto-che-costa-poco-si-mette-in-prova.md)** — Due forme in `src/shared/prove.js`, non una domanda.
- **[Le letture delegate girano su Haiku](patterns/le-letture-delegate-girano-su-haiku.md)** — Vanno al sotto-agente `lettore`; il giudizio resta a chi lo lancia.
- **[Android si costruisce senza rete](patterns/android-si-costruisce-senza-rete.md)** — Va in rete solo il comando di preparazione; Gradle legge dal deposito locale.
- **[La riflessione ha argomenti di testo e promesse nel codice](patterns/la-riflessione-ha-argomenti-di-testo-e-promesse-nel-codice.md)** — Un argomento è un file in `src/argomenti/`; avvio, permessi e spesa li tiene il codice.
- **[Android: aree e contratti](patterns/android-aree-e-contratti.md)** — Un pezzo del telefono riempie la sua cartella; ciò che serve a due sta in `comune/`.
- **[Un campo nuovo alla consegna entra col contratto degli strumenti](patterns/un-campo-nuovo-alla-consegna-entra-col-contratto-degli-strumenti.md)** — Sta nella tabella del contratto; a strumenti di prima il server risponde «strumenti vecchi».
- **[I compiti ricorrenti tornano solo col nuovo](patterns/i-compiti-ricorrenti-tornano-solo-col-nuovo.md)** — Il profilo dei bonus esce da un cancello solo; ciò che ne deriva è `data-riservato`.
