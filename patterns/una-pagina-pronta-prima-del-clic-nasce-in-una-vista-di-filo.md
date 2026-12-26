# Una pagina pronta prima del clic nasce in una vista di Filo

[← Tutti i pattern](../PATTERNS.md)

Electron 44 (Chromium 152) non sa il `prerender` delle speculation rules dentro una
`WebContentsView`: la regola si carica, e Chromium la scarta con
`PreloadingUnsupportedByWebContents`, anche con le sue feature accese. Non c'è nemmeno
la bfcache. Una pagina già costruita si ottiene solo con una vista nascosta di Filo che
al clic diventa quella della scheda (`src/main/tabs/paginaPrecostruita.js`, #1986). A
un cambio grosso di Electron la prova del nativo si rifà: gestirebbe da sé tetto e
memoria.

Quello che la prova ha insegnato, e che vale per ogni vista che prende il posto di
un'altra:

- **La cronologia si porta con le voci, non si ricostruisce.** `navigationHistory.restore`
  con le voci della scheda e, nello stesso giro, `loadURL` del link: la pagina di
  partenza entra nella cronologia senza essere richiesta e Indietro ritrova
  scorrimento e campi. Il testo di un campo arriva nelle voci con circa un secondo di
  ritardo: chi copia subito dopo una battuta la perde.
- **Lo scambio lo fa il clic sul link, non l'indirizzo.** `will-navigate` scatta anche per
  un modulo in POST e non lo dice: «Metti nel carrello» spedito a `/carrello` apriva la
  pagina pronta del link `/carrello` e il prodotto si perdeva. Il content script annuncia
  il clic prima della navigazione (i due messaggi arrivano in ordine), e un `formdata` lo
  annulla: un link può costruirsi un modulo e mandare quello.
- **`sessionStorage` è della vista.** Va seminato prima degli script della pagina, e
  riallineato al clic.
- **Gli ascoltatori della scheda si attaccano allo scambio**, e a loro si raccontano
  gli eventi già passati. Farlo prima darebbe visite, giudizi e titoli a una pagina che
  nessuno ha aperto.
- **Al clic si paga solo il primo disegno.** La vista sta già in fondo alla finestra,
  nascosta, e `capturePage(…, { stayHidden: true })` l'ha disegnata una volta; Filo si
  monta nella pagina quando il main ha visto il primo fotogramma. Senza, il clic costava
  100-150 ms, così circa 50 (contenitore senza scheda video). Contare i fotogrammi nel
  preload non basta: il montaggio vinceva la corsa un clic su cinque, e quello ne costava 125.
- **La vista di prima esce dopo il primo fotogramma della nuova**, o lampeggia il bianco.
- **Ciò che una pagina non può fare di nascosto la butta** (dialogo, permesso, finestra,
  file, salto altrove), e il clic la carica come sempre. Media e passkey aspettano.
- La visibilità vera si prova senza Playwright, che tiene visibile ogni pagina che
  aggancia: [Un test chiede al sistema, non presume quello su cui è nato](un-test-chiede-al-sistema-non-presume-quello-su-cui-e-nato.md).
