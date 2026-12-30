# Una pagina pronta prima del clic nasce in una vista di Filo

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La pagina si costruisce in una vista nascosta che al clic prende il posto di quella della scheda
(`src/main/tabs/paginaPrecostruita.js`, #1986).

- La cronologia si porta con `navigationHistory.restore`, `sessionStorage` si semina prima degli script e si riallinea
  al clic.
- Lo scambio lo fa il clic sul link, mai l'indirizzo: `will-navigate` scatta anche per un modulo in POST, e il prodotto
  nel carrello si perderebbe.
- Gli ascoltatori della scheda si attaccano allo scambio, e la vista di prima esce dopo il primo fotogramma. Una guardia
  che deve fermare qualcosa prima (`preventDefault`) va quindi messa anche sulla vista nascosta.
- Dialogo, permesso, finestra, file, riquadro da avviso o salto altrove buttano la pagina: il clic la carica come sempre.

**Perché.** Electron 44 scarta il `prerender` delle speculation rules (`PreloadingUnsupportedByWebContents`): a un cambio
grosso di motore si riprova.

**Quando.** Una vista prende il posto di un'altra. La visibilità vera si prova senza Playwright, che tiene visibile ogni
pagina agganciata.
