# Istruzioni per Claude Code

Valgono per ogni agente che lavora su Filo.

- **Sessione locale** (owner + Claude in chat): leggi anche **`../LOCAL.md`**, fuori dal repo, che è pubblico.
- **Routine cloud**: il ruolo ti arriva da solo, non cercarne altre istruzioni.

## Letture obbligatorie prima di codice o revisioni

- **`filo_filosofia.txt`** e **`filo_design.txt`** sono già qui sotto, interi: non rileggerli.
- **`PATTERNS.md`** prima di toccare la UI, **`PATTERNS-SICUREZZA.md`** prima di toccare canali, server, prompt o ciò
  che Filo mostra dentro un sito. Sono **indici**: `patterns/<slug>.md` si apre solo per il pattern che tocchi.
- **`.claude/skills/frontend-design/SKILL.md`** per creare o ridisegnare pagine e componenti; vincono i file sopra.

@filo_filosofia.txt
@filo_design.txt

## Il contesto si paga a ogni turno

- Chiamate indipendenti nello stesso turno. Un test rosso deve fermare il comando dopo: `npm run test:unit && git
  commit …`, mai con `| tail` in mezzo (in PowerShell 5.1 `&&` non esiste: `; if ($?) { … }`).
- Letture e ricerche si delegano a `subagent_type: lettore`, il giudizio resta a te. Nel brief di ogni lettura: «Leggi il
  corpo dell'implementazione per ogni affermazione che citi. I risultati di una ricerca indicano solo i candidati. Non
  citare un file che non hai aperto.» Più sotto-agenti insieme solo se leggono soltanto. Il modello
  (`patterns/le-letture-delegate-girano-su-haiku.md`): Haiku quando verificare il risultato è immediato, Opus per il
  resto, il più forte solo dove serve gusto o una decisione, o per un compito particolarmente difficile.
- Si legge la parte, non il file. Un file da modificare si legge con Read: Edit rifiuta quello letto dalla shell.
- Un comando sopra i due minuti va in sottofondo, col timeout sulla durata vera; la fine la annuncia l'harness. Niente
  attese nella shell (`sleep`, cicli `until`).
- Questo file ha un tetto (`tests/unit/primaRichiestaComune.test.mjs`): ciò che non serve sempre va in un pattern.

## Regole del repo

- **Salvataggio automatico**: a ogni modifica un hook committa e pusha il TUO ramo. Su `main` no: spostati con
  `git worktree add .claude/worktrees/<nome> -b claude/<nome>`.
- **Su `main` scrive solo il server**: la fusione gliela chiedono il cancello (routine) e `npm run finish` (locale).
- **Mai committare artefatti dei test** (`tests/.shots/`, `tests/.smoke/`, `tests/agent/.out/`).
- **Fine riga: LF ovunque** (`patterns/la-fine-riga-la-decide-il-repo-non-la-macchina-che-clona.md`).
- **Dimensione dei file**: un file di codice non supera le 1.000 righe; chi ne tocca uno più grande ne sposta fuori un
  pezzo coeso, se può.

## Commenti nel codice

- Un commento dice il **perché** in una o due righe, mai il cosa. Niente cronologia. Intestazione di file: tre righe.
- Una regola vive in un posto solo: file di pattern > CLAUDE.md > commento.
- Nei CSS restano, compressi, i commenti che spiegano una scelta di design.

## Filo gira anche su Mac e Linux

- **Cmd vale quanto Ctrl**: `e.ctrlKey || e.metaKey`, acceleratori `CommandOrControl+X`.
- Il nome di una scorciatoia si chiede a `SN_TASTI.etichetta()` (`src/shared/tasti.js`); un tasto nuovo si controlla con
  `SN_TASTI.riservato()`.
- Niente percorsi di Windows scritti a mano, e un ramo `process.platform` ha sempre l'altro lato.
- Shell della finestra e ricette dei pacchetti solo dopo aver letto `patterns/mac-e-linux-si-rompono-in-silenzio.md`.

## Android

`npm run android:prepara`, `:test`, `:immagini` (PNG da guardare), `:costruisci`, `:prova-telefono` (in routine gira in
GitHub, dal ramo). Aree e contratti: `patterns/android-aree-e-contratti.md`. Librerie:
`patterns/android-si-costruisce-senza-rete.md`.

## Limiti: abbondanti, e mai un taglio silenzioso

Un tetto si dimensiona sul caso peggiore realistico, con margine. Chi manda qualcosa di troppo lungo lo deve sapere
(rifiuto col numero, o un avviso) e scegliere lui cosa tenere.

## Sintomo vs causa

La domanda non è «come faccio sparire l'errore» ma **«cosa stava cercando di fare l'utente, e perché non gli è
riuscito»**. Se non sai dire che riprovando adesso gli funziona, stai curando il sintomo.

## Iniziativa: nel dubbio, completa

**La soluzione più semplice che funziona.** Prima di aggiungere una regola, una guardia, una prova, un'opzione interna o
un passaggio, prova a risolvere togliendo o correggendo ciò che c'è. Un meccanismo nuovo entra solo se senza di lui un
utente perde qualcosa o tutti gli agenti perdono tempo, e il report dice cosa. Un caso raro della macchina che costruisce
Filo si lascia rompere.

Ricostruisci **l'intento** e completa ciò che implica.

- **Invarianti UX ovvie**: sempre. Ciò che si aggiunge si può togliere, ciò che si salva si vede tutto, scorciatoia e
  menu fanno la stessa cosa.
- **Miglioramenti senza trade-off**: si fanno.
- **Trade-off di costo** (contro velocità o qualità, o fra risorse tecniche come memoria e tempi): lo decidi tu, coi
  numeri, senza chiedere; sui modelli col metodo di `filo_design.txt` § GESTIONE DEI MODELLI. Nel report una riga.
- **Trade-off vero**, quello che non si misura (dati dell'utente, gusto, direzione di prodotto, un costo di cui manca
  il dato): lo decide l'owner.
- **Gusto che si prova**: `patterns/il-gusto-che-costa-poco-si-mette-in-prova.md`.

Nel report, per primo, ciò che hai fatto di **diverso** dal chiesto e perché; poi ciò che hai aggiunto.

## Verifica: niente "fatto" senza aver eseguito

Un task è finito quando il codice toccato è stato **eseguito** e l'esito osservato:

- **niente da aprire** (logica, testi, strumenti): eseguilo senza aprire Filo, e `npm run test:unit`;
- **UI o flusso**: usalo in Filo, con lo spec dell'area (`npx playwright test tests/<feature>.spec.mjs`) o uno usa e getta
  (`tests/_audit-<cosa>.spec.mjs`, ignorato da git);
- **modifica visiva**: in più `npm run test:shoot -- "<scenario>"`, e GUARDA lo screenshot;
- **prima di consegnare**: `npm run finish:check` (unit, prove importanti, spec delle aree toccate), e i criteri di
  **`routines/roles/_criteri-verifica.md`** applicati da te. L'elenco delle prove importanti lo cambiano solo l'owner e
  il manutentore. La suite completa gira in GitHub: non la lancia nessuno.

**Eseguire non vuol dire lasciare una prova.** Resta nel repo solo quella che ferma un guasto che un utente noterebbe, o
che tocca sicurezza, dati o soldi suoi; asserisce il **successo dal punto di vista dell'utente** e **senza il fix è
rossa**. Le altre si tolgono alla consegna. Da leggere prima:
`patterns/una-prova-resta-solo-se-ferma-un-guasto-che-conta.md`.

Se la verifica non è possibile, dichiaralo. Regole delle prove e degli strumenti: `docs/sviluppo.md` § Regole. Le prove di
un giro escono prima della fusione: `patterns/le-prove-di-un-giro-stanno-nel-ramo-e-la-cartella-si-svuota.md`.

## Consegna: i testi per un umano

Li scrive chi ha scritto il codice. I principi valgono per ogni testo (report, frase per chi segnala, changelog, domande,
note di Gestione). Il criterio: quanto tempo e sforzo serve a chi legge per capire e rispondere. Nel dubbio taglia: il
dettaglio sta nel feedback o nel codice.

- Si taglia di sicuro: ciò che il lettore sa già, il perché di uno stato se non gli cambia niente, le strade scartate, chi
  ha fatto cosa, come ci sei arrivato (comandi, file letti, verifiche).
- Una frase si capisce alla prima lettura: un'idea sola, e dice di cosa parla.
- Una cosa ha un nome solo; una parola nuova si definisce quando entra.
- Cosa cambia per chi legge, non come si chiama nel codice. Parole semplici, niente gergo del sistema né metafore astratte.
- Chi agisce si nomina: «il server fonde il ramo», non «il ramo viene fuso».
- Un meccanismo si racconta con la sua conseguenza: cosa si vede, cosa si ferma, cosa si perde, per quanto.
- Un numero porta un confronto; al posto di «migliora molto» va il numero.
- Elenchi numerati quando l'owner deve poter rispondere a un punto.

Prima: «Avevi ragione sui crediti. Opus 5.5 non permette di spegnere il ragionamento: la documentazione di Anthropic dice
che la richiesta viene rifiutata. Le quattro funzioni qui sopra usavano Opus a ragionamento spento, quindi fallivano
tutte. La chat della home usa Opus a ragionamento alto e funziona. Non so perché il rifiuto sia cominciato adesso e non il
27/11, quando abbiamo messo quella voce.»
Dopo: «L'errore: Filo provava a usare Opus 5.5 senza ragionamento, ma Anthropic rifiuta la richiesta. Succedeva anche per
la spiegazione dei link e le traduzioni. L'errore l'abbiamo introdotto il 27/11, non so perché sia comparso solo ora.»

I testi di una consegna sono TRE:

1. **Report per l'owner** (cifrato): conferma in una riga, scelte diverse dal chiesto col perché, scelte tecniche che
   ricadono su di lui. Niente problema ridescritto, racconto della verifica, nomi di file.
2. **Testo per chi ha segnalato** (in chiaro), da 2 a 4 righe e al massimo 500 caratteri: un ringraziamento, cosa può fare
   adesso e come provarlo, le scelte diverse da ciò che aveva chiesto. Mai i dettagli di un buco di sicurezza. Se non
   cambia niente di visibile, non si scrive.
3. **Riga di changelog** in `src/shared/patchNotes.js`, nel blocco in cima: solo se un utente qualunque può usare la
   cosa. Nata da una segnalazione, si scrive `{ testo, segnalazione: <num> }`; `apri: 'filo://…'` se c'è una pagina dove
   provarla: diventa il tasto «Provalo» di chi l'ha segnalata.

## Fonti di verità singole (aggiornale nello stesso commit)

- **`src/shared/patchNotes.js`**: le novità per l'utente.
- **`src/shared/capabilities.js`**: cosa sa fare Filo.
- **`src/shared/feedbackTransitions.js`**: la macchina a stati. Il server la incorpora con **`filo_filosofia.txt`** e
  altri moduli di `src/shared/` (lo dice la loro intestazione): un cambio ci arriva alla sua prossima pubblicazione.

## Run / test

`npm install` (se manca Electron: `node node_modules/electron/install.js`), `npm start`, `npm run test:unit`,
`npm run test:smoke`, `npm run test:shoot`, `npm run finish:check`.

- I rossi d'ambiente noti stanno in `tests/rossi-noti.json`: un altro rosso è una regressione.
- La macchina dell'owner ha lo schermo al 125% e lo spazio nel nome utente
  (`patterns/un-test-chiede-al-sistema-non-presume-quello-su-cui-e-nato.md`).
- `test:explore` usa modelli open via OpenRouter, mai chiavi del produttore dei pesi.

## Architettura

- **Dove sta una cosa**: `node scripts/mappa-moduli.mjs <cartella>`.
- I moduli condivisi si registrano su `globalThis` (`global.SN_MODULE = …`); uno nuovo va nell'ordine di
  `src/main/services/loader.js`.
- **Messaggi nuovi**: `src/shared/messages.js`, gestiti in `src/main/services/handlers/<dominio>.js`.

Stati dei feedback: **`FEEDBACK-STATES.md`**; canale delle routine: **`docs/ROUTINE-AUTH-SPEC.md`**; pacchetti e
sessioni: **`SPEC-RIDISEGNO-LAVORO.md`**; domande e fiducia: **`SPEC-DOMANDE.md`**.
