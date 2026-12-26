# Spiegazione e Aiuto sono la chat della home accanto alla pagina

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La spiegazione estesa e l'Aiuto aprono la pagina della home (`filo://newtab/?accanto=1`) in una vista accanto
alla scheda (`src/main/chatAccanto.js`), con gli stessi strumenti, conferme e conversazioni. La vista stringe la pagina,
non la copre. La selezione entra come riferimento, cioè come testo di altri. Da un sito si apre solo con un gesto vero
su Filo (il tasto, il menu), non con un clic sulla pagina. I tasti battuti mentre nasce sono suoi: il main li trattiene
finché è caricata.

**Perché.** Due chat con strumenti diversi danno risposte diverse alla stessa domanda (scelta dell'owner, D-398).

**Quando.** Una funzione vuole una conversazione su una pagina: si usa questa, non se ne fa un'altra.
