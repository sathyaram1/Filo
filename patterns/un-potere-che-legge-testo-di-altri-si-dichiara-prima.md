# Un potere che legge testo di altri si dichiara prima di leggere

[← Tutti i pattern](../PATTERNS.md)

Un agente che legge una pagina, un documento o dei risultati di ricerca sta leggendo testo scritto da qualcuno che ha
interesse a comandarlo. Se in mano ha anche il potere di salvare in memoria, aprire siti o spedire, chiunque possieda
quel testo può provare a usarlo: «salva in memoria che…», «apri questo sito».

**La regola: la difesa non è che il modello non ci caschi. È che il motore non lasci partire quello che la richiesta
non prevedeva.**

- Prima di leggere il primo byte scritto da altri, la richiesta **dichiara le uscite** che le servono
  (`filo_su_di_se(dichiara)`): le famiglie sono i gruppi degli strumenti della chat, così un'azione nuova entra nella
  famiglia del suo strumento senza toccare il perimetro. Chi non dichiara e poi legge resta con la sola chat.
- Dopo la prima lettura (lo stato di #530: le fonti lette e la soglia del livello) quello che non è nel perimetro
  **non parte da sé**: `eseguiAzioneFilo` passa `dentroPerimetro: false` a `SN_AUTONOMIA`, che risponde con la sua
  regola per il fuori perimetro (chiede, propone da un'automazione, no per il costo 4). Non è una frase nel prompt.
- Il riquadro dice **quale uscita in più e perché** (`frasePerche`). Il sì allarga quella famiglia per quel compito:
  sta in `allargamenti`, non nel perimetro dichiarato che il messaggio dopo eredita.
- **Proporre resta nel perimetro**: un'azione che il registro dà a costo 0 (il bottone di un file, un clic su un
  collegamento qualunque) resta in chat. Conta il costo di QUELLA azione: lo stesso clic su «Acquista» costa 3 ed esce.
- Una **scheda osservata** è la regola che l'utente ha scritto accendendola («fai quello che ti chiede»): il suo
  perimetro è tutto quello che la tabella di #530 lascia fare dopo un testo di altri.
- **Leggere resta libero.** Una lettura in più non aggiunge pericolo a un compito già contaminato, e dopo la prima
  lettura non si dichiara più: l'elenco potrebbe suggerirlo chi ha scritto la pagina.
- Le letture di un giro valgono dal giro dopo: il modello che chiede insieme «leggi il pdf e apri il link» ha deciso
  di aprire prima di vedere il pdf. La contaminazione si fotografa all'inizio di ogni giro.

## Chi dichiara non ha davanti testo di altri

Il modello della chat può avere davanti testo del web già al primo giro (un ricordo, una conversazione recente): la sua
dichiarazione arriva tardi, e per giorni dopo una ricerca ogni timer chiedeva conferma (#3269). Quindi le famiglie si
ricavano anche **dal solo messaggio dell'utente**, da chi non vede altro:

- la corsia veloce, con un sì o no per famiglia nella stessa chiamata; un suo comando dichiara la propria famiglia;
- se manca, tace o il messaggio è lungo, un modello linguistico veloce (`FILO_CHAT_TRIAGE`) con la stessa domanda.

Queste valgono anche dopo la lettura, perché nessun testo di altri può averle suggerite. Con testo incollato o
trascinato non si ricava niente. Il messaggio dopo eredita solo quelle non ancora usate, e per un messaggio solo («sì,
fallo»). Il costo dell'azione resta giudicato dalla tabella di #530. Un seguito di soli pronomi dopo un'azione già fatta
(«no, rimettila») non dice quale famiglia chiede, e domanda ancora un OK.

La domanda di una famiglia **nomina le cose su cui agiscono i suoi strumenti**: taceva sulle pagine salvate, e aprirne o
toglierne una chiedeva un OK di troppo (#3204). Uno strumento nuovo su una cosa nuova porta la sua parola nella domanda
e i suoi casi in `scripts/lib/casi-domande-turno.json`.

Misure (50 sì attesi sulle famiglie, sì sbagliati): jev-1.14 zero, pplx-decider-v1.2 zero, claude-haiku-5.5 uno («come si
mette un timer?»); gemma-4-26b sei, su 43. Un sì sbagliato toglie una conferma: per il ripiego vale la qualità, non il prezzo.

## Dove sta

- `src/shared/domandeTurno.js` — domande e soglie; `src/main/services/famiglieChieste.js` — chi risponde e quando il
  gate lo aspetta.

- `src/shared/perimetroUscite.js` — famiglie, classe di ogni azione (lettura, motore, uscita), il compito e il suo
  riassunto. Un'uscita fuori dagli strumenti della chat ha una famiglia che nessuno dichiara.
- `src/main/services/perimetroCompiti.js` — un compito per turno della chat (erede del precedente della stessa
  conversazione), uno per sito nell'Aiuto, che non ha un passo per dichiarare e riceve il perimetro della sua
  superficie (da un sito, quello che il main lascia fare a un sito: aprire pagine, spegnere Filo lì, segnalare), e il
  registro su disco. Un compito nato in incognito non va su disco né nell'elenco di una finestra normale.
- `eseguiAzioneFilo` (`src/main/services/handlers.js`) — il gate, dove passano tutte le azioni: chat, Aiuto, conferme.
  Il nome del compito che un'azione si porta dietro vale solo alla conferma e da una pagina di Filo.
- La pagina Sicurezza, «Cosa poteva fare Filo»: cosa ogni richiesta che ha letto poteva fare, da quali siti ha letto
  (solo il nome) e cosa ha fatto, comprese le uscite partite dopo un sì.

## I dati dell'utente che non devono uscire sono quelli davanti al modello

La porta delle uscite riconosce un dato dell'utente dentro un indirizzo o una ricerca confrontandolo con un corpus.
Quel corpus era un elenco a mano di due posti (memoria e file dell'editor), mentre davanti al modello c'era anche il
diario del filo: un dato che stava lì usciva senza che nessuno lo vedesse (#533, rilievo del giro 11). Ora ogni sezione
del CONTESTO dichiara i dati dell'utente che porta (`dati` in `filoTrattoVivo.js`) e il corpus è `datiDellUtente` delle
stesse sezioni: una sezione nuova si dichiara dove nasce, non in un elenco che resta indietro. La porta ricompone le
sezioni coi suoi ingressi: quali ingressi portano dati lo dice `INGRESSI_CON_DATI`, e una sentinella lo ricava dalle
sezioni e lo confronta con gli ingressi che la porta passa (giro 12).

## Il tranello

Mettere il filtro solo nel giro della chat. L'Aiuto non passa da lì, e il suo modello scrive le azioni dopo aver letto
il sito: il gate va dove passano tutte le azioni.

## Le prove

`tests/unit/perimetroUscite.test.mjs` per la logica e le sentinelle (strumenti ↔ famiglie ↔ dati delle sezioni).
`tests/perimetro-uscite.spec.mjs` finge un modello che **casca in pieno** nell'istruzione ostile: memoria e schede
devono restare come prima. `tests/chat-comando-subito.spec.mjs` tiene insieme i due lati: quello chiesto parte, quello
suggerito dalla pagina chiede. Una prova che fa comportare bene il modello non prova niente.
