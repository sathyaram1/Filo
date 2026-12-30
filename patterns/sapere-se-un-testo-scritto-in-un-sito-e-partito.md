# Un testo scritto in un sito è partito solo se una richiesta riuscita lo portava

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La prova è la richiesta riuscita, la stessa della protezione delle schede. Il gesto (Invio, clic su un
pulsante allo stesso livello della casella) è il ripiego per le chat che mandano senza una normale richiesta.

- Un campo ancora pieno non è partito: ricevuto non vuol dire tenuto.
- Un testo che cambia senza la mano dell'utente è del sito, forse di un'altra conversazione: non si conserva.
- Da un editor si toglie solo con gli eventi dell'editor, mai toccando la pagina.
- Rimettere sul disco è scrivere: stessi filtri, impostazioni del momento, il giudizio «è un segreto» resta col testo.

**Perché.** Il solo gesto butta testi mai inviati, o ne rimanda di già pubblicati.

**Quando.** Si tocca `src/content/testoDeiCampi.js` o `src/content/firmaDeiCampi.js`.
