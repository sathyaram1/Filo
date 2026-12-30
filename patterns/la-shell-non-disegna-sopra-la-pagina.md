# La shell non disegna sopra la pagina: ci vuole una vista in cima

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ciò che la shell mostra nell'area della pagina ha tre strade: spinge giù la pagina (`reserveTop`), è una
finestra figlia, o sta in una `WebContentsView` in cima. Un'animazione di passaggio si disegna nel content script.

- La vista è grande quanto il contenuto: anche il trasparente si prende i clic.
- Carica fuori dalla finestra, o ruba la tastiera a chi scrive.
- Lo stato resta nella shell; la vista disegna e riporta i clic.
- L'eccezione è una vista in cui si scrive (la barra dell'indirizzo, `src/main/barraIndirizzo.js`): la tastiera è sua da
  subito, i tasti battuti prima che sia pronta le arrivano dopo, e chiudendosi la restituisce alla scheda.

**Perché.** Ogni scheda copre la shell: un elemento lì esiste, supera i test e l'utente non lo vede.

**Quando.** Un avviso, un riquadro o un effetto deve stare sopra una pagina. Nelle prove si guarda la vista, non la
shell.
