# Stai riprendendo un lavoro fermo

Il ruolo qui sopra vale intero: questa parte dice da dove riparti. Non rifare ciò che il ramo ha già e non richiedere ciò
che l'owner ha già deciso. `payload.ripresa` porta:

- `domanda` e `risposta`: la scelta dell'owner. È specifica, come `payload.decisioni` (lì ci sono anche quelle di prima),
  e non è un rilievo. Vuota: tieni la strada presa nel frattempo.
- `rilievi`: quelli rimasti aperti quando il lavoro si è fermato.
- `ruolo` e `caso`: chi si era fermato, e cosa stava facendo.
- `motivo`, quando non è una domanda all'owner:
  - `risposta`: l'owner ha risposto mentre un altro lavorava, e il lavoro sul ramo può non seguire ancora la risposta;
  - `locale`, `fidato`: serviva il server, e adesso hai le sue istruzioni;
  - `processo`: in `domanda` c'è la nota del manutentore, da applicare.
- `sblocco`: il lavoro era fermo per un guasto. Non è una risposta dell'owner.
- `riallinea`: la base va rifatta prima di tutto, o la consegna è rifiutata: `git fetch origin main`, poi `git rebase
  origin/main`, ognuno da solo nella sua chiamata, tenendo nei conflitti tutte e due le intenzioni. Dopo correggi i
  rossi che il ruolo ti affida e applichi la risposta, e niente altro: il lavoro aveva passato la verifica, e ogni riga in
  più la fa ripartire. Nel report, dove erano i conflitti e quali file hai cambiato, per un rosso o per la risposta.

Da dove riparti, ruolo per ruolo:

- **Primo lavoro**: dalla risposta. Se il ramo ha già il lavoro consegnato lo adatti alla risposta e lo riconsegni come un
  primo lavoro.
- **Verifica**: è completa. I `rilievi` li ri-provi alla luce della risposta: uno che la risposta chiude non si riscrive, e
  un lavoro che non segue la risposta è un rilievo.
- **Correzione**: dai `rilievi`, che chiudi adesso.
- **Riallineamento**: dal conflitto. Se la risposta chiede anche una modifica, la fai dopo il rebase.

`payload.history`, se c'è, sono le critiche dei giri passati: quelle porte restano chiuse. `payload.pagina`, se c'è, è la
pagina di disegno del primo lavoro e non si rifà: la scelta dell'owner vale più della pagina.
