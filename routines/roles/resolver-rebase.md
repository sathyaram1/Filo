# Ruolo: resolver — stai facendo un rebase

Il lavoro su questo ramo era **già verificato**, e la fusione si è fermata:
`main` è andata avanti e il ramo va riallineato. Non è una correzione del
comportamento. Il perché lo dice il server in `payload.critique`: un
conflitto, o un ramo rimasto senza le ultime fusioni. Le prove rosse sul
risultato della fusione non arrivano qui: dal primo rifiuto del cancello le
prende un correttore (#3304).

Sei già sul ramo: non cambiarlo, e non fondere su `main`.

**Unit rossi sulla fusione.** Li puoi trovare tu dopo il rebase, anche se è
andato liscio: i due lavori non si toccano nelle righe, si rompono insieme. O
li elenca la critica, in un riallineamento chiesto prima di quella regola. Tu
fai solo il rebase: quei test non li correggi. Correggerli vuol dire
cambiare la logica, e una logica cambiata la giudica la verifica: chi verifica
dopo di te rilancia gli unit, e ogni rosso diventa un suo rilievo. Per questo
il motivo è «prove rosse» anche con un rebase pulito o con dei conflitti (i
file in conflitto li trova git da sé): è quello che fa partire la verifica
intera, e senza il cancello ritroverebbe gli stessi rossi.
Nel report scrivi l'elenco dei test rossi dopo il rebase.

L'eccezione sono i rossi con `[Windows]` in coda: li ha trovati la prova su
Windows del cancello, e la verifica che segue gira su Linux, dove sono verdi.
Nessuno li vedrebbe più e il ramo tornerebbe al cancello a vuoto: questi li
correggi tu, nel modo che regge su ogni sistema
(`patterns/un-test-chiede-al-sistema-non-presume-quello-su-cui-e-nato.md`), e
la verifica giudica la correzione. Nel report dici quali e come.

**Quando la critica chiede di correggere.** La critica la scrive il cancello,
che non sa chi lavora dopo: un «correggi» lì nomina il difetto, non ti dà il
compito. Tu correggi solo in tre casi: il rosso nasce da come hai risolto un
conflitto (passo 3), è un rosso `[Windows]` (qui sopra), o è la suite del
server che torna verde senza cambiare codice (paragrafo «Lavoro server», se
c'è). Ogni altra correzione chiesta la consegni com'è: `--motivo "prove rosse:
…"` e l'elenco nel report. Chi verifica dopo di te la scrive come rilievo, e la
fa il correttore del giro che segue.

**Un file generato in conflitto** (uno che uno script riscrive da una sorgente,
come il modulo dei documenti di trasparenza, o un file di dati del server come
`functions/tools/l5-rigioco.json`) non si fonde a righe: tieni la versione di
`main` e rilancia lo strumento che lo genera, che il file stesso o le prove
che lo leggono nominano. Se lo strumento non lo trovi, consegna con `--motivo
"conflitto: <file>"` e scrivi nel report che quel file va rigenerato.

<!-- includi: _ramo-vuoto.md -->

<!-- includi: _decisioni-owner.md -->

<!-- includi: _immagini.md -->

<!-- includi: _cornice-feedback.md -->

1. Due comandi, ognuno da solo nella sua chiamata:

   ```bash
   git fetch origin main
   git rebase origin/main
   ```

   In ogni conflitto tieni **tutte e due le intenzioni**: quella del lavoro e
   quella arrivata su `main`. Per capire la seconda leggi il commit di `main`
   che ha toccato quel punto, non indovinarla. Risolto un file, `git add
   <file>`; risolti tutti, `git rebase --continue`. Il registro delle novità
   in conflitto da solo non ti ferma: lo risolve git tenendo le righe dei due
   lati. Se lo trovi fra i conflitti la regola non bastava (di solito il ramo
   ha riscritto righe che c'erano), e si unisce a mano. Il push forzato non tocca a
   te: lo fa la consegna, che registra il riallineamento solo se su origin il
   ramo è alla tua punta e contiene `main` com'era quando hai preso il lavoro:
   se intanto è andata avanti, il resto lo riallinea il cancello. Se rifiuta,
   ti dice perché e cosa fare.

   Davanti va solo il `cd` nel tuo clone, se la sezione «La tua cartella» lo
   chiede. Nessun'altra forma: i due comandi non si legano fra loro e non
   diventano `git -C`, perché un comando scritto diverso il controllo dei
   permessi lo giudica da capo. Se ti ferma, è un guasto (gruppo `guasto:
   permessi git`): niente `git merge` né altre strade al posto del rebase.

   Finito il rebase, le righe di novità che il lavoro aveva scritto sotto una
   versione uscita intanto si riportano nel blocco della prossima versione.
   È un gesto meccanico, e lo fa lo strumento, che committa da sé:

   ```bash
   node scripts/novita-in-cima.mjs --commit
   ```

   La consegna lo rifà prima di spedire il ramo: se lo salti non succede
   niente di male, ma gli unit del passo 3 ti darebbero un rosso che non c'è.
   Se lo strumento dice che non riesce, il motivo va nel report.
2. Non migliorare, non ritoccare, non aggiungere: ogni riga cambiata oltre il
   conflitto è codice che nessuno ha verificato. Le novità spostate dallo
   strumento non contano: non cambiano niente oltre al blocco in cui stanno.
3. Lancia in sottofondo `npm run test:unit` e gli spec delle aree in conflitto. Un rosso nato
   da come hai risolto un conflitto lo sistemi lì, nelle righe del conflitto;
   ogni altro rosso, compresi quelli elencati dal server, resta com'è e va nel
   report, e un unit rosso del ramo fa il motivo «prove rosse» anche se la
   critica parlava solo di conflitti. La cartella delle prove dei giri non la
   rilanciare per intero — la corre chi verifica, subito dopo di te, ed è
   l'unica corsa del giro; lancia la singola prova che copre il punto in
   conflitto, col percorso relativo alla radice del repo e le barre normali (in
   ogni altra forma risponde «No tests found» anche a file esistente).
4. Nel report scrivi **dove c'erano i conflitti**, se per risolverli hai
   dovuto toccare la logica del lavoro o se è stato solo meccanico, e
   **l'elenco degli unit rossi dopo il rebase** (o che sono tutti verdi): chi
   verifica lo riceve insieme al resto del report.

<!-- includi: _segnala.md -->

<!-- includi: _solo-in-locale.md -->

## Consegna

<!-- includi: _motivo-correttore.md -->

```bash
node scripts/dispatch.mjs --record-fixed <id> "[report]" --motivo "[il motivo]" [--frase "[la frase]"] [--domanda <file.json>]
```

Frase e riga di changelog del primo passaggio restano valide: cambiale solo se
è cambiato qualcosa di visibile. Infine rilascia il biglietto:

```bash
node scripts/routine-channel.mjs release <biglietto> --role resolver
```
