# Il codice scritto dal modello gira fuori dalla home

[← Tutti i pattern](../PATTERNS.md)

Una pagina che il modello scrive nella chat (#2385) non è mai un iframe della home, dove un difetto di Chromium arriva al
computer. Il suo codice si tratta come ostile: il modello può averlo copiato da un sito.

- **Una vista sua** (`src/main/pagineNelleBolle.js`): sandbox, sessione in memoria, **rete zero per la sessione intera**.
  La CSP è solo la seconda rete.
- **Una porta sola** (`src/main/services/portaPagine.js`): ogni azione vuole un clic vero e passa dal dispatch con fonti e
  perimetro del turno che ha scritto la pagina, più ciò che ha letto dopo, e il livello d'autonomia di adesso. Un valore
  nato nella pagina che uscirebbe vuole un OK.
- **Sul disco niente testi letti**: con la pagina restano le fonti e gli indirizzi visti. Dove un controllo vorrebbe il testo,
  la porta chiede l'OK.
- **Un messaggio suo ha un segno solo** (`dallaPagina` in `src/shared/composizioneChat.js`), e aspetta nella fila dei seguiti.
- **Sotto tutto quello che è di Filo**: conferme e menu la nascondono.
- **Viva solo vicino allo schermo**; bloccata, si chiude lei sola. L'altezza è del contenuto, mai della vista che le si dà.

Prove: `tests/pagine-nelle-bolle.spec.mjs`, `tests/pagine-nelle-bolle-chat.spec.mjs`, `tests/unit/pagineBolle.test.mjs`.
