# Spiegazione e Aiuto sono la chat della home accanto alla pagina

[← Tutti i pattern](../PATTERNS.md)

Una chat sola sa fare tutto (#2259, scelta dell'owner D-398): la spiegazione estesa di una selezione e l'Aiuto non hanno un
modello e degli strumenti loro, aprono **la pagina della home** (`filo://newtab/?accanto=1`) in una vista accanto alla
scheda, una per finestra (`src/main/chatAccanto.js`).

- **Accanto, non sopra.** La vista stringe l'area della pagina da destra (`_areaPagina` in `src/main/tabs/attivazione.js`):
  niente di Filo le sta sopra e nessun riquadro del sito la copre. Sulla home si fa da parte senza chiudersi.
- **È la home.** Stessi strumenti, conferme, filo e conversazioni: la vista parla come una pagina di Filo della sua
  finestra (`accanto` in `src/main/mittente.js`). In modo accanto la home non apre colonne, popup dell'avvio né
  accoglienza (`ACCANTO`, `src/pages/dashboard/dashboard.accanto.js`).
- **La selezione è testo di altri.** Entra come riferimento (`SN_RIFERIMENTI_CHAT`), quindi `daFuori`: le uscite dopo
  averla letta chiedono come per un testo incollato.
- **Chi apre da un sito.** Il content script chiede `CHAT_ACCANTO`; il main apre solo dopo un gesto vero
  (`gestoPerFilo`) e manda la spiegazione da sola solo per un gesto visto da lui su Filo (`gestoSuFilo`: il tasto, il
  menu nello strato). Senza, la selezione resta nella casella.
- **Dove no.** Sulla home (è già lei) e nell'Editor, dove l'Aiuto è la chat del documento e lo modifica: la regola sta
  in `alPostoDellAiuto`, e lì restano riquadro e pannello di prima.
- **La guida passo passo** (evidenziare, indicare dove cliccare) è ancora l'assistente di pagina: la chat la apre con
  `COMANDO_FINESTRA` `aiuto`, che arriva alla scheda come `guida-sulla-pagina`.

Prova: `tests/chat-accanto.spec.mjs`.
