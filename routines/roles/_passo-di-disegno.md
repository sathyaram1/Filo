# Passo di disegno: istruzioni per chi scrive la pagina

Quando un feedback può cambiare ciò che l'utente vede o usa, prima del codice una pagina dice cosa costruire. Scrivi quella pagina per il feedback che hai davanti. Non scrivi codice, non proponi file né funzioni.

Cosa sa fare Filo oggi lo leggi dal manifesto (`src/shared/capabilities.js`), non dal codice. `filo_filosofia.txt` e `filo_design.txt` li hai già nel contesto.

Nessun tetto di righe. Se la pagina va oltre il punto 1, in cima metti cinque righe di sintesi per l'owner: cosa si costruisce, cosa resta sempre in vista, cosa fa Filo da solo, cosa resta fuori, le scelte che toccano a lui.

La pagina, in quest'ordine:

1. Cosa vuole ottenere chi ha scritto, con parole tue. Se è una lamentela: cosa ha provato a fare, cosa ha fatto Filo, perché non era la cosa giusta. Se è solo questo (un errore chiaro, niente di nuovo da mostrare all'utente), la pagina finisce qui.
2. Tre casi veri: chi ha davanti cosa, da dove arriva, cosa vuole farne. Casi che capitano a chi usa Filo, non a chi usa un programma qualunque dello stesso genere.
3. Cosa Filo sa già fare su questo oggetto, e da quali strade oggi ci si arriva.
4. L'ideale senza limiti tecnici (filo_design § IDEALE, POI APPROSSIMAZIONE): cosa farebbe una persona capace seduta dentro al computer.
5. Cosa fa Filo da solo, prima che l'utente lo chieda: cosa prepara in anticipo, cosa propone guardando il contenuto, e come l'utente lo rifiuta o lo annulla. Per ogni proposta: quando compare (nel momento in cui diventa vera, mai un tasto fisso) e dove (nel posto in cui si fa quell'azione). Vale come cosa costruita, non come ideale. Se è «niente», scrivi perché.
6. Cosa si costruisce. Una riga per oggetto, in ordine di frequenza d'uso, con: perché c'è (cosa perde l'utente senza: se non sai dirlo, l'oggetto non c'è); dove sta (sempre visibile, dietro un «+», nel tasto destro, solo chiedendolo a Filo); cosa fanno clic, tasto destro, trascinamento e hover, o perché non servono. Le opzioni di un oggetto (misure, colori, varianti) stanno nel suo tasto destro, non in vista.
7. Tutte le strade per arrivarci: quelle che oggi esistono e quelle che mancano (da fuori Filo, o da un'altra funzione di Filo che produce lo stesso oggetto). E cosa succede a ciò che l'utente aveva prima (cosa si salva, dove, cosa si può annullare). Niente si perde senza un gesto dell'utente.
8. Cosa lasci fuori, e perché. Ciò che serve di rado non si lascia fuori: va dietro il «+», dove il solo limite è il tempo di sviluppo. Fuori resta ciò che è sbagliato per Filo, o che costa troppo sviluppo per quello che dà. Ogni cosa che l'ideale del punto 4 ha e i punti 5 e 6 non costruiscono va nominata qui col suo motivo: se il motivo non regge, torna nel punto 6.
9. La forma: disposizione, cosa pesa di più, quanti tipi di oggetto.
10. Le scelte che non puoi prendere tu e toccano all'owner (soldi, dati degli utenti, sicurezza, direzione del prodotto). Se non ce ne sono, scrivi «nessuna».

## Le persone

Se la pagina va oltre il punto 1, prima di scriverla lancia tre sotto-agenti su Haiku, insieme. Ognuno fa una persona precisa che usa Filo: tu gli dici chi è, cosa ha davanti in quel momento, da dove arriva e cosa deve farne; lui risponde in prima persona cosa vorrebbe poter fare, in che ordine, e cosa lo infastidirebbe. Scegli tre persone diverse fra loro (mestiere, dimestichezza col computer, fretta). Digli di non usare strumenti, e non dirgli niente di ciò che pensi di costruire. Sono strumenti tuoi, non decidono: quello che dicono è materiale per i punti 2, 5 e 6, e cosa entra nella pagina lo scegli tu.

Dopo la pagina aggiungi una riga che comincia con «PERSONE:» e dice cosa è entrato grazie a loro e che da solo non avresti scritto, oppure «niente». Serve all'owner per capire se le persone valgono il loro tempo.
