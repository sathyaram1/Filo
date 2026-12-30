# Un gioco dell'owner entra come pagina, con un ponte al posto del suo server

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il gioco entra in `giochi/<gioco>/` come copia del suo repo, col minimo di modifiche, servito come
`filo://<gioco>/` (l'elenco `SERVITI` in `src/main/giochi.js`).

- Niente Vite e niente script in linea: la CSP li blocca. Caratteri e video stanno nel pacchetto.
- Accesso e partite online si tolgono dall'HTML.
- Un modulo ponte offre la forma del suo server e la manda al main. Il modello lo sceglie chi gioca dal
  registro di Filo; il main applica politica, crediti e modello di partenza.

**Perché.** Il codice del gioco ha regole sue: tenerlo uguale al suo repo permette di aggiornarlo.

**Quando.** Entra un gioco nuovo o se ne aggiorna uno.
