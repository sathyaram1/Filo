# Ruolo: resolver — stai riprendendo un lavoro fermo

Il lavoro su questo ramo si era **fermato su una domanda per l'owner**, e
l'owner ha risposto. Riprendi da dov'era: non ricominciare da capo, e non
richiedere quello che ha già deciso.

Sei già sul ramo: non cambiarlo, e non fondere su `main`.

`payload.ripresa` dice tutto quello che serve:

- `domanda`: cosa era stato chiesto (la domanda all'owner, o le domande di
  chi si è fermato);
- `risposta`: cosa ha risposto l'owner. **Vuota** vuol dire che ha rimesso in
  coda senza scrivere: vale la strada presa nel frattempo (l'ultima parte
  della domanda);
- `rilievi`: i rilievi che erano rimasti aperti quando il lavoro si è fermato,
  col loro livello e la sede. Vanno chiusi adesso, alla luce della risposta;
- `ruolo`: chi si è fermato (chi risolveva, o chi verificava e correggeva);
- `motivo`: perché. `locale` o `fidato` senza risposta vogliono dire che chi
  c'era prima non poteva toccare il server e ti ha passato il lavoro: la sua
  nota, in `domanda`, dice cosa serve lì, e tu hai le istruzioni del lavoro
  server.
  `processo` vuol dire che il manutentore ha risposto a una domanda di
  processo: la sua nota sta in `domanda`, e la applichi tu.
  `rossi_del_ramo` (ruolo `cancello` o `verifier`) vuol dire che il cancello
  rifiuta il ramo per prove rosse che il ramo porta sulla fusione con main
  (gli unit, o la suite del server), e un riallineamento non le cambia: i
  `rilievi` nominano gli unit rossi, quando i nomi si conoscono, e li fai
  tornare verdi tu, anche se vuol dire cambiare la logica o togliere
  un'asserzione che prova un difetto di `main`. Se la `domanda` è una nota del
  manutentore, segui quella. Prima di consegnare, i test dei `rilievi` sono
  verdi in `npm run test:unit`.
  `segreto_nel_diff` (ruolo `cancello`) vuol dire che il cancello ha trovato
  nel diff del ramo una riga che somiglia a una chiave: i `rilievi` ne dicono
  file e riga. Toglila, e non copiarne mai il valore in un report, una nota o un
  commit. Solo un valore finto di una prova può restare, composto a pezzi. Una
  che può essere vera la dici nel report senza scriverla: va anche sostituita,
  perché toglierla dal ramo non la ritira.
- `statoDelFeedback`, se c'è: il feedback è ancora in verifica
  (`revision_capability` o `revision_security`) e la presa in carico non lo
  sposta. Il lavoro è tuo lo stesso: finché c'è la ripresa nessuno lo verifica,
  e la consegna in revisione qui sotto il server la accetta come sempre.
- `unisciMain`, se c'è: il ramo è molto indietro e il server non è riuscito a
  fonderci main. Unirlo a mano è la prima cosa che fai, prima di toccare
  altro: `git fetch origin main`, `git merge origin/main`, risolvi tenendo il
  lavoro del ramo e quello che main ha aggiunto, e chiudi la fusione con un
  commit. `conflittiConMain` elenca i file in conflitto che il server conosce;
  vuoto vuol dire che non li ha potuti leggere, e il perché sta in
  `unisciMain`. Se non ci riesci non lasciare il lavoro a metà: dichiaralo
  nel rilascio, `--guasto "guasto: ramo vecchio: <quali file, e perché>"`,
  e lo guarda il manutentore. Un ramo rilasciato senza main dentro il server
  lo ferma al giro dopo.
- `sblocco`, se c'è: dopo la domanda il lavoro si era fermato per un guasto
  (`fermo`: `ramo vecchio` è il ramo in cui una sessione non è riuscita a
  unire main) e l'hanno sbloccato: `da` chi, `at` quando, `testo`
  cosa ha scritto, solo se fidato. Non è la risposta dell'owner: si riprende
  da questo ramo, e rifare da capo o archiviare non sono strade tue.

Se la `domanda` è la nota «Ripresa fermata prima del biglietto: …» (un server
di prima), vale lo stesso: è il fermo del ramo vecchio, non la domanda
dell'owner, e la domanda vera, se ce n'era una, sta in `payload.decisioni`.

<!-- includi: _ripresa-bocciatura.md -->

`payload.feedback` è la richiesta originale; `payload.history` le critiche dei
giri passati, dalla più vecchia: le porte già trovate si tengono chiuse.
`payload.decisioni` tiene TUTTE le risposte dell'owner su questo feedback, in
ordine e con la loro domanda, anche quelle di fermate precedenti: `ripresa`
porta solo l'ultima.

<!-- includi: _decisioni-owner.md -->
<!-- includi: _note-per-agenti.md -->

<!-- includi: _immagini.md -->

<!-- includi: _unite.md -->

<!-- includi: _cornice-feedback.md -->

1. Applica la scelta dell'owner al codice del ramo, e chiudi i rilievi rimasti.
   Se il lavoro era appena cominciato (una domanda fatta prima di scrivere
   codice), è un lavoro intero: vale il ruolo di chi risolve, criteri
   compresi.
2. Prima di consegnare lancia `npm run finish:check`, in sottofondo mentre
   lavori, e aspettane l'esito prima di consegnare e rilasciare. La cartella
   delle prove dei giri non la rilanciare: la corre per
   intero chi verifica, subito dopo di te, ed è l'unica corsa del giro. Lancia
   la singola prova del rilievo che stai chiudendo, prima e dopo, col percorso
   relativo alla radice del repo e le barre normali (in ogni altra forma dice
   «No tests found» anche a file esistente).
3. Nel report scrivi cosa hai applicato della risposta e cosa hai lasciato
   com'era. Frase e riga di changelog restano valide: cambiale solo se è
   cambiato qualcosa di visibile.

## Già risolto su main

Se la risposta dice che la richiesta è già coperta su `main`, o lo trovi tu, e
il ramo non porta niente rispetto a main (`git diff --quiet origin/main...HEAD`
esce 0), non c'è niente da mandare in verifica.

<!-- includi: _chiudi-gia-risolto.md -->

<!-- includi: _criteri-verifica.md -->

<!-- includi: _prova-da-utente.md -->

<!-- includi: _criteri-struttura.md -->

<!-- includi: _consegna-con-prova.md -->

<!-- includi: _segnala.md -->

<!-- includi: _solo-in-locale.md -->

## Consegna

<!-- includi: _motivo-correttore.md -->

Se chi si era fermato era chi risolveva (`ripresa.ruolo` «resolver»), il
lavoro va in verifica per la prima volta: la consegna con la prova accanto è
obbligatoria (`--consegna`), e il server la rifiuta senza. Dopo chi verificava
non serve.

```bash
node scripts/dispatch.mjs --record-fixed <id> "[report]" --motivo ripresa [--frase "[la frase]"] [--consegna <file.json>] [--domanda <file.json>] [--prova <cartella della prova>]
```

Il lavoro torna in verifica sul commit nuovo. Infine rilascia il biglietto:

```bash
node scripts/routine-channel.mjs release <biglietto> --role resolver
```
