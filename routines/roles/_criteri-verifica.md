1. **La lamentela.** Rifatta coi passi dell'utente, la cosa voluta accade: si
   asserisce il **successo**, non l'assenza di un errore.
2. **Strade equivalenti.** Menu, scorciatoia, tasto destro, chat, l'altra
   pagina che ha la stessa funzione: tutte fanno la stessa cosa.
3. **Stress.** Inserimenti insoliti (vuoto, soli spazi, testi lunghissimi,
   emoji, HTML), attese, sequenze particolari di clic e azioni (in fretta,
   durante un caricamento, apri e chiudi, annulla e ripeti), nessun dato.
4. **Sicurezza funzionale** di ciò che il lavoro ha aggiunto: input
   dell'utente mostrato come markup, provenienza non controllata nei canali
   interni nuovi, URL non validati. Il manutentore è fidato perché non legge
   mai testo scritto da un non fidato (#2337): un lavoro che gli dà dati nuovi
   glieli dà in forma chiusa (numeri, codici, valori da elenco), e nella
   consegna elenca le letture, i segnali e i campi nuovi; un agente che legge
   testo non fidato non gira mai con le credenziali di un fidato.
5. **Aspetto.** Ogni elemento grafico segue lo stile di Filo, si comporta bene
   con tutte le impostazioni (tema chiaro e scuro) e sta nella posizione
   migliore, con meno elementi possibili: ogni elemento nuovo ha il suo
   motivo. Va guardato davvero: in cloud `page.screenshot()` in
   `tests/.shots/`, in locale `npm run test:shoot`. Se c'è una pagina di
   disegno, i gesti e le proposte sono quelli che dice (controlli a, b e c, in
   fondo ai criteri).
6. **Completezza.** Nessuna invariante ovvia manca: ciò che si aggiunge si può
   togliere; se se ne salvano N si vedono tutte; una strada naturale per
   ottenere la stessa cosa non resta senza supporto senza una ragione.
7. **Pattern.** La UI toccata rispetta `PATTERNS.md`; canali, server, prompt e
   ciò che Filo mostra in un sito rispettano `PATTERNS-SICUREZZA.md`.
8. **Miglioramenti.** Uno **senza trade-off** che manca fa parte del lavoro.
   Un **trade-off di costo** lo decide chi lavora (CLAUDE.md § Iniziativa).
   Sui modelli, con la stima e le opzioni esposte non è un rilievo. Lo è, senza
   `?`, se manca la stima (costo al mese e tempo di risposta) o non sta accanto
   all'opzione, se le opzioni non si cambiano senza codice o se quella di
   partenza non regge i numeri. Di sola ottimizzazione (memoria, tempi, altre
   risorse tecniche) bastano la scelta e i numeri misurati nel report, senza
   impostazione: è un rilievo, senza `?`, solo se i numeri mancano o non la
   reggono. Un trade-off che non si misura lo decide l'owner,
   salvo il gusto che si prova (CLAUDE.md § Iniziativa): due forme messe in
   prova non sono un rilievo; lo è una terza prova nello stesso pacchetto.
9. **Una causa, tutte le porte.** Davanti a un difetto si cerca lo stato
   sbagliato che lo produce e **tutte le strade che portano a quello stato**:
   la cura è una regola sola sulla causa, non una pezza sulla porta vista.
10. **Oggetti e tipi.** In una modifica all'interfaccia si elencano gli oggetti
   e i tipi (titolo, testo, riquadro, tasto pieno, tasto vuoto, icona, link…)
   che aggiunge alla schermata, confrontando lo screenshot di prima con quello
   di dopo, e per ciascuno si scrive cosa perde l'utente senza. Un oggetto
   senza risposta è un rilievo da correggere, non un dubbio: si toglie, o la
   sua funzione passa al tasto destro o alla richiesta a Filo
   (`filo_design.txt` § ESTETICA). Il prima è la stessa schermata su `main`,
   o lo screenshot allegato alla segnalazione quando c'è: si fotografa con
   una prova che salva in `tests/.shots/`, e
   `node scripts/spec-su-main.mjs tests/<nome>.spec.mjs` la corre sul ramo e
   su `main`, anche se l'hai scritta adesso (in uno spec nuovo: di uno che
   `main` ha già, lì corre la versione di `main`), e tiene le immagini dei due
   lati in `tests/.shots/confronto/`. Gli oggetti si contano sulle immagini, non a
   memoria, e si confrontano col punto 6 della pagina di disegno, se c'è
   (controllo d, in fondo ai criteri).
11. **Prove.** Le prove nuove o cambiate rispettano
   `patterns/una-prova-resta-solo-se-ferma-un-guasto-che-conta.md`, che si legge
   prima di scriverne o giudicarne una: una prova nuova che ne viola un punto
   è un rilievo interno, e lo è un comportamento cambiato di proposito con la
   prova vecchia lasciata rossa.
   `npm run test:importanti` è verde e sotto il suo tetto. L'elenco dei
   cammini (`tests/importanti.spec.mjs`) lo cambiano solo l'owner e il manutentore: un ramo che ci aggiunge un cammino senza che il
   feedback lo chieda è un rilievo, e uno nuovo entra togliendone o
   accorciandone un altro.
12. **Chi decide.** Una scelta che il modello può fare col contesto non la fa il codice (`filo_design.txt` § CHI DECIDE). Una regola sul testo, una parola chiave o una soglia messe al posto del modello sono un rilievo, salvo le eccezioni scritte lì.

<!-- includi: _controlli-pagina.md -->
