# Il codice scritto dal modello gira fuori dalla home

[← Tutti i pattern](../PATTERNS.md)

Una pagina che il modello scrive nella sua bolla (#2385) non è mai un iframe della home: le pagine `filo://` girano
senza isolamento né sandbox, e un difetto di Chromium sfruttato lì arriva al computer e a tutto quello che la home può
chiedere al main. Gira in una **vista sua** (`src/main/pagineNelleBolle.js`), in sandbox, nella partizione in memoria
`filo-pagine`, posata dal main sopra la bolla e ritagliata dalla colonna.

- **Il codice si tratta come ostile, chiunque l'abbia scritto.** Il modello può copiarlo da una pagina letta: la
  sicurezza viene dal contenitore e dalla porta, non dall'autore.
- **Rete zero per la partizione intera**, non solo per la pagina: webRequest annulla tutto tranne il documento stesso,
  il proxy va verso il nulla (preconnect, dns-prefetch e ICE non escono), WebRTC senza UDP fuori dal proxy, permessi e
  download negati, navigazioni e finestre fermate. La CSP nell'intestazione è la seconda rete.
- **Una porta sola** (`src/main/services/portaPagine.js`): azione, chiedi, leggi. Ogni azione passa dal dispatch con le
  fonti del turno che ha scritto la pagina più quelle lette dopo, il livello d'autonomia di adesso, un clic vero per
  azione, e l'OK per un valore nato nella pagina che uscirebbe. La conferma la mostra la home, e lì la pagina si nasconde.
- **Sotto tutto quello che è di Filo**: la vista entra subito sopra la scheda della home, sotto menu, avvisi e conferme;
  un elemento della home sopra la bolla (una conferma, un menu) la nasconde finché c'è.
- **Vive solo vicino allo schermo**: fuori vista si chiude e riparte da capo. Un ciclo infinito o la memoria piena
  chiudono solo lei, e la bolla offre di riprovare.

Prove: `tests/pagine-nelle-bolle.spec.mjs` (una pagina ostile per ogni uscita, i limiti, la porta), regole pure in
`tests/unit/pagineBolle.test.mjs`.
