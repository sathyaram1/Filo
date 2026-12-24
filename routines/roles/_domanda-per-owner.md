## Una domanda per l'owner si scrive per lui

Il file è un JSON coi campi di SPEC-DOMANDE § 3.1: `titolo` e `priorita`
(`bloccante`, `importante` o `quando_puoi`) sono obbligatori; poi `contesto`,
`problema`, `opzioni` (ognuna `{ "testo", "pro", "contro", "azione": { "tipo",
"feedbackId" } }`), `passi` (`[{ "testo", "link", "opzione": <indice da 0> }]`),
`consiglio` (`{ "opzione": <indice da 0>, "perche" }`),
`collegamenti` (`[{ "tipo": "feedback", "id" }]`), `notePerAgenti`, `gruppo`,
`blocca`.

La forma, che la validazione comune controlla e rifiuta dicendo il campo:

- il `titolo` ha al più 10 parole: dice di cosa si parla, il resto va nel
  contesto;
- almeno due `opzioni`, ognuna col suo pro e il suo contro. Un'opzione sola
  non è una domanda: è un feedback, o una nota. Se resta una strada sola,
  aggiungi quella che il caso ammette davvero (archiviare il lavoro, tenerlo
  com'è), non una finta;
- un resoconto senza niente da decidere non è una domanda: va nel report o
  nelle note del feedback.

**Un passo che solo l'owner può fare è un «da fare»** (un segreto,
un'impostazione di GitHub o di Firebase, una prova dal suo PC), non una frase
nel testo o nelle note né una domanda con una scelta finta. Chi lo scopre lo
apre con la strada delle domande e `"tipo": "da_fare"`:

- `passi` la guida (qui sotto), obbligatoria; `contesto` perché serve;
  `collegamenti` il lavoro che aspetta;
- un'opzione sola, «Fatto»: `riprendi` sul feedback che aspetta (`blocca:
  true`) o `{ "tipo": "nessuna" }`; facoltativa «Non lo faccio» (di solito
  `archivia`). I pulsanti li nomina Filo: il `testo` dice cosa è stato fatto;
- niente pro, contro e consiglio: un consiglio applicato in blocco lo
  segnerebbe fatto senza di lui;
- il feedback si nomina anche per numero (`"feedbackId": "#1736"`): il server
  lo traduce, o rifiuta un numero che non c'è.

**I `passi` servono ogni volta che un'opzione chiede qualcosa alla macchina o
alle credenziali dell'owner** (spostare un file o un'automazione su GitHub,
mettere un segreto, approvare una corsa, un clic in Firebase), in un «da fare»
come in una domanda. Lui non programma: la guida lo porta fino in fondo.

- Un passo per riga, nell'ordine in cui si fanno: cosa apre, cosa clicca, cosa
  scrive, e come vede che è andata. Un nome di file o di pulsante che deve
  trovare sulla pagina ci va, scritto com'è lì.
- `link` è l'indirizzo intero di ogni pagina da aprire (il ramo, il file, la
  scheda Actions, i segreti dell'ambiente su GitHub, la pagina giusta della
  console Firebase), non quello del sito. Va nel campo, non nel testo; in un
  ramo con le barre l'indirizzo le tiene. Mai un link che non hai ricavato da
  repository, ramo e file veri: se non lo sai, dì nel testo dove si trova.
- `opzione` è quella a cui il passo si riferisce, da 0; in un «da fare» senza
  è «Fatto».
- I passi non contano nei tetti di righe di contesto e problema, e lì non si
  ripetono.

Un dubbio di processo (quale strumento, quale ordine, cosa fare di un rilievo)
non è una domanda per l'owner: va al manutentore, nel rilascio con
`--processo` (contratto del worker). Nemmeno quale lavoro fare prima e quale
dopo (D-149) o «conviene fare questo lavoro?» (D-224) sono domande: la
risposta è farlo, perché fermarsi a chiedere costa di più, e un lavoro grosso
diventa un feedback suo per più avanti.

Una scelta di **sola ottimizzazione** non si chiede mai (D-339). È un
compromesso fra risorse tecniche (memoria, tempo di risposta, durata delle
prove, spazio su disco, banda, numero di chiamate, quota degli agenti) in cui
ogni opzione dà lo stesso risultato all'utente e si cambia dopo con poco
lavoro. Decide chi lavora, coi numeri misurati, e nel report scrive una riga
con la scelta. La D-456 non andava aperta: preparare prima lo strato dei
riquadri, 45 MB di memoria contro 400 ms di attesa. Restano all'owner i dati
dell'utente, la sicurezza, il gusto e l'aspetto, cosa fa il prodotto, le spese
sue in denaro, le scelte difficili da disfare. Una domanda che mescola le due
cose resta sua: meno chiamate al modello, ma un testo cancellato che il modello
vede ancora (D-427).

Queste domande chi smista le chiuderebbe da sé col registro. All'owner arrivano
solo le scelte vere.

Prima di chiedere cerca nel registro delle decisioni già prese:
`node scripts/domanda.mjs registro <poche parole>`. Se un principio risponde,
applicalo e citalo nel report invece di chiedere. Se il tuo biglietto non può
leggere il registro te lo dice: chiedi lo stesso.

Ogni domanda, prima di arrivare all'owner, la smista un agente: la chiude da
solo se è un guasto, se ripete la scelta di una domanda ancora viva sullo
stesso feedback o se un principio la copre, la passa al manutentore se un
principio è già sul tema o se viene da un rilievo, e altrimenti la riscrive
corta per lui. Il tuo testo resta intero nelle note per chi riprende: scrivilo
comunque per l'owner, con quello che hai capito.

`blocca` (`true` o `false`) dice se la domanda ferma il lavoro su `payload.id`
finché l'owner non risponde, e lo decidi tu quando un'opzione lo riprende
(`riprendi` o `attendi` su `payload.id`): con `domanda.mjs chiedi`, senza, la domanda è
rifiutata. Blocca se andare avanti con la consigliata, e poi l'owner sceglie
altro, lascia un danno che un altro giro non rimedia (soldi, dati dell'utente,
sicurezza e segreti, politica sui modelli, terzi, account e credenziali), o se
serve un fatto che sa solo l'owner; nel dubbio blocca. Con `false` il lavoro va
avanti con la consigliata, che resta scritta come decisione provvisoria: se
l'owner sceglie altro riparte con la sua scelta, anche se è già fuso. Una
fermata (`--status design`) blocca da sé, e lì `false` è rifiutato. La domanda
di un rilievo, quella di chi verifica, `blocca` non lo porta: il lavoro lo
fermano il livello e il segno del rilievo, e la critica col campo non parte.

L'owner non legge il codice. Prima di mandare una domanda applica
`.claude/skills/unslop/SKILL.md` a titolo, contesto, problema, opzioni (testo,
pro, contro), consiglio e passi, e controlla che:

- fuori dai passi non ci siano nomi di file, funzioni, rami, commit o comandi;
- un errore sia detto in italiano, con parole tue: cosa non va e cosa comporta;
- il problema finisca con una frase su cosa deve fare lui;
- ogni opzione abbia un pro vero: quella che non ce l'ha si toglie, invece di
  scrivere «Nessuno».

I dettagli tecnici e i messaggi esatti vanno in `notePerAgenti`, che resta
libero. `domanda.mjs chiedi` rifiuta un nome di file di codice, una lineetta
(— o –) o un pro vuoto in un campo per l'owner, e dice quale campo e cosa
togliere.
