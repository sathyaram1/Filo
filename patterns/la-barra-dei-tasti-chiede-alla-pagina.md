# La barra dei tasti chiede alla pagina, e la pagina non la vede

[← Tutti i pattern di sicurezza](../PATTERNS-SICUREZZA.md)

**Regola.** Un tasto battuto fuori da una casella apre la barra di Filo (`src/main/scriviOvunque.js`) solo se la pagina lo
ha ricevuto e non ne ha fatto niente.

- La prima lettera va alla pagina: è l'unico modo di sapere se la usa. Le altre le trattiene il main finché arriva il
  verdetto (`src/preload/prima-lettera.js`), poi vanno tutte alla barra o tornano tutte alla pagina, in ordine.
- «Usata» vuol dire: evento fermato, documento cambiato durante il tasto, scorrimento, video, indirizzo o fuoco. Nel dubbio,
  e se la pagina non risponde, il tasto è suo.
- In un campo o in una tendina le lettere sono della pagina, e il main lo sa prima del tasto.
- Dove si vede un campo segreto la barra non si apre. Le regole sono quelle di `src/shared/campiSegreti.js`, e prima di
  aprire il main lo chiede a ogni altro riquadro della pagina: una carta sta spesso in quello di un altro sito.
- Chi preme nella pagina si riprende la tastiera, anche nel riquadro di un altro sito: lo dice `alPremere`
  (`src/main/scriviNellaFila.js`), perché `input-event` lì non vede niente e una password finirebbe nella barra.
- Il testo della barra va a un modello solo con Invio: la casella porta `spellcheck="false"` finché è la barra, e il
  correttore la lascia.
- Ad aprire è sempre un tasto visto dal main (`before-input-event`): il verdetto di una pagina da solo non apre niente.
- Il messaggio della pagina dice l'esito e la selezione, mai quale lettera. Alla pagina non torna niente di ciò che si
  scrive, tranne col clic su «Metti nella casella».
- La barra è la chat accanto in una striscia: una vista del main, non un pezzo del documento.

**Perché.** Un sito potrebbe aprirla da solo, o leggere una domanda, e ogni lettera rubata a un video o a un gioco è un
comando perso.

**Quando.** Si aggiunge un gesto di tastiera che vale sopra le pagine, o si cambia chi riceve un tasto.
