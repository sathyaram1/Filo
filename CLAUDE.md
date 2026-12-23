# Istruzioni per Claude Code

Valgono per ogni agente che lavora su Filo.

- **Sessione locale** (owner + Claude in chat): leggi anche **`../LOCAL.md`**,
  nella cartella SOPRA il repo (è voluto: non deve stare nel repo pubblico).
- **Routine cloud**: il tuo ruolo lo ricevi da solo, non cercarne i file.

## Letture obbligatorie prima di codice o revisioni

- **`filo_filosofia.txt`** e **`filo_design.txt`** sono già importati qui sotto:
  NON rileggerli.
- **`PATTERNS.md`** prima di toccare la UI o decidere un design: è un indice, il
  racconto sta in `patterns/<slug>.md` e si apre solo quello che ti serve.
- **`.claude/skills/frontend-design/SKILL.md`** per creare o ridisegnare pagine
  e componenti; vincono i file sopra.

@filo_filosofia.txt
@filo_design.txt

## Il contesto si paga a ogni turno

- **Chiamate indipendenti nello stesso turno**; una che dipende da un esito va
  dopo, o legata nella stessa riga (`npm run test:unit && git commit …`). Con un
  filtro in mezzo conta l'esito del filtro: `set -o pipefail` prima. In
  PowerShell 5.1 `&&` non esiste: `; if ($?) { … }`, senza `2>&1`.
- **Le esplorazioni si delegano.** Letture e ricerche vanno a `subagent_type:
  lettore`; il giudizio resta al ruolo
  (`patterns/le-letture-delegate-girano-su-haiku.md`). Il modello: Haiku quando
  verificare il risultato è immediato (se sbaglia si vede subito); Opus per il
  resto; il più forte solo dove serve gusto o una decisione, o per un compito
  particolarmente difficile. Più sotto-agenti insieme solo se leggono soltanto.
- **Si legge la parte, non il file.** Un file da modificare si legge con Read
  (`offset` e `limit`): Edit rifiuta quello letto dalla shell.
- **Attese.** Un comando che può superare i due minuti va in sottofondo, e la sua
  fine la annuncia l'harness: niente `sleep`, cicli `until`, `tail --pid`. Il
  timeout si dimensiona sulla durata vera, mai sotto.
- **Questo file e i suoi import hanno un tetto**
  (`tests/unit/primaRichiestaComune.test.mjs`): ciò che non serve a ogni turno va
  in un file di pattern, e qui resta il rimando.

## Regole del repo

- **Salvataggio automatico**: a ogni modifica di file un hook committa e pusha il
  TUO ramo, mai `main`. Se sei su `main` spostati: `git worktree add
  .claude/worktrees/<nome> -b claude/<nome>`.
- **Su `main` scrive SOLO il server**: il cancello di merge (routine) e `npm run
  finish` (locale) gli CHIEDONO di fondere.
- **Mai committare artefatti dei test** (`tests/.shots/`, `tests/agent/.out/`…).
- **Fine riga: LF ovunque**
  (`patterns/la-fine-riga-la-decide-il-repo-non-la-macchina-che-clona.md`).
- **Dimensione dei file**: un file di codice non supera le 1.000 righe; chi ne
  tocca uno più grande e può spostarne fuori un pezzo coeso, lo fa.

## Commenti nel codice

Li leggono solo gli agenti, e ogni riga si ripaga a ogni lettura.

- **Il PERCHÉ, mai il COSA**: l'intento, l'invariante, il caso che ha fatto
  nascere la guardia. Una o due righe; l'intestazione di un file al massimo tre.
- **Una regola vive in un posto solo**: sentinella in `tests/unit/` > file di
  pattern > CLAUDE.md > commento. Gli altri posti rimandano, non copiano.
- **Niente cronologia**. Il numero del feedback (`#nnn`) si può citare, ma la
  regola regge da sola. Sentinella: `tests/unit/commentiRegola.test.mjs`.

## Filo gira anche su Mac e Linux

Nessuno di noi li ha: si rompono in silenzio.

- **Cmd vale quanto Ctrl**: `e.ctrlKey || e.metaKey`, `CommandOrControl+X`.
- **Il nome di una scorciatoia si chiede** a `SN_TASTI.etichetta()`, mai scritto a
  mano; un tasto nuovo si controlla con `SN_TASTI.riservato()`.
- **Niente percorsi di Windows scritti a mano**, nemmeno nei prompt.
- **Un ramo di piattaforma si scrive intero**: `win32` senza l'altro lato è un buco.
- **La shell** fuori da Windows si decide solo in `resolveShell`.
- **Le ricette dei pacchetti** si toccano solo dopo aver letto
  `patterns/mac-e-linux-si-rompono-in-silenzio.md`, che racconta anche il resto.

Sentinelle: `tests/unit/macSupport.test.mjs`, `tests/unit/linuxSupport.test.mjs`.
Nessuna prova dice che l'app si apra su un Mac o un Linux vero: nel report si
dichiara.

## Limiti: abbondanti, e mai un taglio silenzioso

Prima di scrivere un tetto: qual è il problema di uno ampio, e quanto spesso ci si
avvicinerebbe? Vince l'ampio, sul caso peggiore realistico con margine. Chi manda
troppo deve saperlo (rifiuto col numero, o un avviso) e scegliere lui cosa tenere.

## Sintomo vs causa

La prima domanda è **«cosa stava cercando di fare l'utente, e perché non gli è
riuscito»**. Stai fissando il sintomo se cambi solo una stringa per un bug
funzionale, se fai passare il test sbagliando meno, o se non sai rispondere a «se
l'utente riprova adesso, gli funziona?».

## Iniziativa: nel dubbio, completa

Ricostruisci **l'intento** del feedback e completa ciò che implica.

- **Invarianti UX ovvie**: sempre. Ciò che si aggiunge si può togliere; se si
  salvano N cose si vedono tutte; scorciatoia e menu fanno la stessa cosa.
- **Miglioramenti SENZA trade-off**: nel dubbio si fanno.
- **Trade-off di costo** (contro velocità o qualità, o fra risorse tecniche come
  memoria e tempi, a pari risultato): lo decidi tu, coi numeri, senza chiedere;
  sui modelli col metodo di `filo_design.txt` § GESTIONE DEI MODELLI. Nel report
  una riga: la scelta e le alternative.
- **Trade-off VERO**, quello che non si misura (dati dell'utente, gusto, direzione
  di prodotto, un costo che non si stima perché manca il dato): NON decidere tu,
  segnala all'owner.
- **Gusto che si prova**: `patterns/il-gusto-che-costa-poco-si-mette-in-prova.md`.

Nel report: **cosa hai aggiunto oltre il chiesto**, e **per primo, col perché, ciò
che hai fatto di DIVERSO** dal chiesto.

## Verifica: niente "fatto" senza aver eseguito

Un task è finito quando il codice toccato è stato **eseguito** e l'esito osservato.

- **niente da aprire** (logica pura, testi, strumenti) → `tests/unit/` + `npm run
  test:unit`, non una spec che apre Filo;
- **UI o flusso dell'app** → spec Playwright mirato (`npx playwright test
  tests/<feature>.spec.mjs`); se non esiste, scrivilo;
- **modifica visiva** → in più `npm run test:shoot -- "<scenario>"` e GUARDA lo
  screenshot;
- **prima di consegnare** → `npm run finish:check` (unit, prove importanti, spec
  delle aree toccate). L'elenco delle prove importanti lo cambiano solo l'owner e
  il manutentore;
- **la suite completa non la lancia nessuno**: gira in GitHub a ogni fusione.

**La verifica te la fai tu prima**, con gli stessi criteri di chi ti verifica:
**`routines/roles/_criteri-verifica.md`**. Quello che trovi lo correggi adesso.

Le prove di un **giro di verifica** le corre chi verifica: `npx playwright test
tests/verifica/<numero>`, percorso relativo alla radice e barre normali
(`patterns/le-prove-di-un-giro-stanno-nel-ramo-e-la-cartella-si-svuota.md`).

Un test che vale asserisce il **successo dal punto di vista dell'utente** e **senza
il fix è rosso**. Se non puoi verificare: «implementato ma non verificato perché X».

Fixture degli spec: `tests/fixtures/electron.mjs` (userData isolato, `openTab`, mini
server; i WebContentsView si scelgono per hostname, mai `waitForEvent('window')`).

## Consegna: i testi per un umano

Li scrive chi ha scritto il codice; nessun ruolo a valle li riscrive. I principi
valgono per ognuno (report, frase per chi segnala, changelog, domande, note di
Gestione). Il criterio: quanto tempo e sforzo serve a chi legge per capire e
rispondere. Nel dubbio taglia: il dettaglio sta nel feedback o nel codice.

- Si taglia di sicuro: ciò che il lettore sa già, il perché di uno stato se non gli
  cambia niente, le strade scartate, chi ha fatto cosa, come ci sei arrivato
  (comandi, file letti, verifiche).
- Una frase si capisce alla prima lettura: un'idea sola, e dice di cosa parla.
- Una cosa ha un nome solo; una parola nuova si definisce quando entra.
- Cosa cambia per chi legge, non come si chiama nel codice. Parole semplici, niente
  gergo del sistema né metafore astratte.
- Chi agisce si nomina: «il server fonde il ramo», non «il ramo viene fuso».
- Un meccanismo si racconta con la sua conseguenza: cosa si vede, cosa si ferma,
  cosa si perde, per quanto.
- Un numero porta un confronto; al posto di «migliora molto» va il numero.
- Elenchi numerati quando l'owner deve poter rispondere a un punto.

Prima: «Avevi ragione sui crediti. Opus 5.5 non permette di spegnere il
ragionamento: la documentazione di Anthropic dice che la richiesta viene rifiutata.
Le quattro funzioni qui sopra usavano Opus a ragionamento spento, quindi fallivano
tutte. La chat della home usa Opus a ragionamento alto e funziona. Non so perché il
rifiuto sia cominciato adesso e non il 27/11, quando abbiamo messo quella voce.»
Dopo: «L'errore: Filo provava a usare Opus 5.5 senza ragionamento, ma Anthropic
rifiuta la richiesta. Succedeva anche per la spiegazione dei link e le traduzioni.
L'errore l'abbiamo introdotto il 27/11, non so perché sia comparso solo ora.»

I testi di una consegna sono TRE:

1. **Report per l'owner** (cifrato, lo legge solo lui): conferma in una riga; scelte
   funzionali diverse dal chiesto col perché; scelte tecniche non ovvie che ricadono
   su di lui. MAI nomi di file o funzioni, né comportamenti attesi vantati.
2. **Testo per chi ha segnalato** (in chiaro, lo può leggere chiunque), da 2 a 4
   righe e al massimo 500 caratteri: un ringraziamento, cosa può fare adesso e come provarlo, le scelte diverse
   da ciò che aveva chiesto. Mai i dettagli di un buco di sicurezza: quelli stanno
   solo nel report. Se non cambia niente di visibile, non si scrive.
3. **Riga di changelog** in `src/shared/patchNotes.js`: solo se un utente qualunque
   può usare la cosa; una riga, orientata al beneficio, nel blocco in cima. Nata da
   una segnalazione, si scrive `{ testo, segnalazione: <num> }` (il numero intero,
   senza la parte dopo il punto); `apri: 'filo://…'` se c'è una pagina dove
   provarla: diventa il tasto «Provalo» di chi l'ha segnalata.

## Fonti di verità singole (aggiornale nello stesso commit)

- **`src/shared/patchNotes.js`**: il blocco in cima porta il numero della prossima
  versione (`package.json` + 1 patch, o il suo `prossimaVersione`); se è già uscito
  se ne apre uno nuovo. Se esce mentre il ramo aspetta, le righe le sposta da sé la
  fusione. Sentinella: `tests/unit/patchNotes.test.mjs`.
- **`src/shared/capabilities.js`**: cosa sa fare Filo. Capacità nuova, cambiata o
  rimossa = voce aggiornata.
- **`src/shared/feedbackTransitions.js`**: la macchina a stati come DATI. Il server
  di filo-security la incorpora al deploy con **`filo_filosofia.txt`** e altri moduli
  di `src/shared/` (lo dice la loro intestazione): cambiarne uno vuole un **lavoro
  server** che ne porta i generati, altrimenti la fusione lo rimanda indietro.

## Run / test

`npm start` · `npm run test:unit` · `npm run test:smoke` · `npm run test:importanti`
· `npm run finish:check` · `npm run test:shoot`. `npm test` è la SUITE COMPLETA
(`tests/suite-misura.json`): non si lancia a mano.

- **La macchina dell'owner** ha lo schermo al 125% e uno spazio nel nome utente:
  `FILO_TEST_SCALE=1.25`, e cartelle temporanee da `cartellaTemporanea()`
  (`patterns/un-test-chiede-al-sistema-non-presume-quello-su-cui-e-nato.md`).
- **I rossi d'ambiente noti** stanno in `tests/rossi-noti.json`: un rosso che non è
  lì è una regressione.
- `test:explore` usa modelli aperti via OpenRouter, MAI chiavi del produttore dei
  pesi (politica modelli).

## Architettura

- **Dove sta una cosa**: `node scripts/mappa-moduli.mjs <cartella>` (senza cartella,
  una riga per cartella).
- Storage: `storage.json` in `app.getPath('userData')`, `$FILO_USER_DATA` nei test.
- **Convenzione IIFE**: i moduli di `src/shared/` si registrano su `globalThis`
  (`global.SN_MODULE = …`); uno nuovo va nell'ordine di
  `src/main/services/loader.js`.
- **Messaggi nuovi**: `src/shared/messages.js`, gestiti in
  `src/main/services/handlers/<dominio>.js`. Lo shim chrome.* vive in tre file a
  seconda del contesto (main / pagine filo:// / pagine web).

Stati dei feedback: **`FEEDBACK-STATES.md`**; canale delle routine:
**`docs/ROUTINE-AUTH-SPEC.md`**; decisioni: **`docs/SPEC-RIDISEGNO-MAX.md`**,
**`SPEC-RIDISEGNO-LAVORO.md`**.
