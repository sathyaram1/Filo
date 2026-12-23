# Popup d'avvio della home: incatenali, non sovrapporli

[← Tutti i pattern](../PATTERNS.md)

La dashboard può avere **più popup all'avvio** (le segnalazioni risolte e le novità della versione). Mostrarli insieme li
impila e confonde.

- **Sequenza, non stack:** `raccontaAvvio` (`dashboard.avvio.js`) li mette in fila: prima chi ha segnalato, poi le novità.
  Il secondo parte quando il primo non c'è più (`finoAChiusura(id)`), senza callback passati fra i due.
- **Il primo non tiene fermo il secondo:** le risolte passano dal server; oltre tre secondi escono le novità e le risolte
  arrivano alla loro chiusura. Un popup nuovo entra in questa fila, e chi deve venire dopo tutti aspetta `filaAvvio`.
- **Side-effect una volta sola:** un popup che *accredita crediti* va calcolato
  lato main con un anti-doppio-premio persistente (`rewardedFeedback` nel doc
  credits), non lato UI. Così se l'init rigira (reload, seconda apertura) non
  ripaga. Attenzione nei test: l'`init` chiama l'handler in modo asincrono. Se
  semini lo stato *durante* quel volo, premi prima del previsto. Lascia decantare
  l'init iniziale (es. `waitForTimeout`) prima di seminare, poi `reload`.
- **Esc e clic fuori col menu aperto:** il menu del tasto destro sta in uno strato fuori dal documento. Chi ascolta Esc
  in cattura guarda `e.defaultPrevented` e `SN_MENU.isOpen()`, non cerca `.sn-menu` nella pagina.
- **Prove:** `tests/riquadro-segnalazioni-risolte.spec.mjs`, `tests/feedback-resolved-reward.spec.mjs`, `tests/novita.spec.mjs`.
