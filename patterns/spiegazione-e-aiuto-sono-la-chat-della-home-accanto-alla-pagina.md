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
- **Chi apre da un sito.** Il content script chiede `CHAT_ACCANTO`; il main apre solo dopo un gesto visto da lui su
  Filo (`gestoSuFilo`: il tasto, il menu nello strato), non per un clic sulla pagina, e manda la spiegazione da sola
  solo se quel gesto è di pochi secondi prima. Senza, la selezione resta nella casella; rifiutato, chi chiede apre il
  riquadro o il pannello di prima.
- **Dove no.** Sulla home (è già lei) e nell'Editor, dove l'Aiuto è la chat del documento e lo modifica: la regola sta
  in `alPostoDellAiuto`, e lì restano riquadro e pannello di prima.
- **La guida passo passo** (evidenziare, indicare dove cliccare) è ancora l'assistente di pagina: la chat la apre con
  `COMANDO_FINESTRA` `aiuto`, che arriva alla scheda come `guida-sulla-pagina`. L'icona della barra laterale apre ancora
  lei, con la dettatura dall'icona e la striscia delle risposte: portarla alla chat vuol dire rifare lì quelle due cose.
- **I tasti battuti mentre la chat nasce** sono suoi: il main li trattiene finché la pagina è caricata
  (`tests/aiuto-tasti-mentre-nasce.spec.mjs`); col tasto e la chat già aperta ma la tastiera sulla pagina, il tasto
  riporta la tastiera alla chat invece di chiuderla.

Prova: `tests/chat-accanto.spec.mjs`.
