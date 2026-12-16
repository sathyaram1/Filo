# Filo — Piattaforma App: Specifica di Design

Stato: design approvato in discussione owner + Claude (2026-08-22), con le
decisioni dell'owner del 2026-09-24 su giochi, app degli utenti e partite
online (§9–§13, #1411 e #1380). Dove il testo del 22/08 e le note del 24/09
non tornavano, valgono le note. Di tutto questo oggi esiste solo il primo
gioco preinstallato (§9.1); il resto è direzione: le fasi (§7) diventano
lavoro solo quando l'owner lo chiede. Sentinella:
`tests/unit/appPlatformSpec.test.mjs`.

## 0. Visione

Filo diventa gradualmente una libreria di app, ognuna fedele alla filosofia di
Filo (`filo_filosofia.txt`). Ogni utente può creare l'app che gli serve
**descrivendola**: nessun utente scrive codice — il codice lo scrivono le
routine di Filo, dentro questo repo, con gli stessi cancelli di sicurezza del
resto dell'app.

Non è un app store: non si compra niente. È più simile alla dotazione di un
sistema operativo — app di serie (i giochi offline come su Windows, §9) più
quelle nate dai bisogni degli utenti (esempio già vivo: il deck builder
Commander, `docs/DECK-BUILDER-SPEC.md`).

**La promessa non è "la migliore app per ogni scopo dal giorno uno"** — la
qualità in questo modello arriva dalle iterazioni di feedback, quindi le app
nascono acerbe. La promessa onesta è: **l'unica app che può solo migliorare** —
ogni utente che si lamenta la migliora per tutti.

## 1. Perché è un moat

Rispetto a generatori di app usa-e-getta (Claude Code, Lovable, Base44):

1. **Sistema di feedback automatico** — ogni app eredita l'intera macchina
   (segnalazione → giudici → fix → consegna), non solo un modulo di raccolta.
2. **Servizi a pagamento integrati** — le app usano i crediti dell'account
   Filo dell'utente. Niente chiavi API da procurarsi.
3. **Integrazione con Filo** — nessun login, drag & drop, chat, memoria,
   personalizzazione: le primitive di Filo sono disponibili a ogni app.
4. **Nicchia garantita** — niente doppioni (§2): ogni app è l'unica del suo
   scopo e riceve tutta la domanda per quello scopo. Nessun mercato del pesce
   dove si urla per attirare attenzione.

Il punto 1 è il moat vero: un concorrente può copiare il generatore, non un
ecosistema dove ogni lamentela di ogni utente migliora l'unica app di quel
tipo.

## 2. Regola del consolidamento: strumenti e opere

- **Strumenti** (deck builder, editor, convertitori…): **una sola app per
  scopo**. Chi chiede qualcosa che esiste già non crea un doppione: la sua
  richiesta diventa **feedback sull'app esistente**. La domanda si consolida
  invece di frammentarsi.
- **Opere** (giochi, narrativa interattiva): si **moltiplicano**. Due giochi
  simil-scacchi sono due opere diverse, come due romanzi. Per le opere la
  soglia d'ingresso è di qualità, non di unicità.

La regola "niente fork" regge *perché* Filo impone la personalizzazione
estrema: le divergenze di gusto si risolvono con le preferenze, non con app
duplicate. Le due idee si sostengono a vicenda — se un'app non è abbastanza
personalizzabile, i doppioni tornano a bussare: è un segnale di feedback, non
un motivo per ammetterli.

## 3. Ruoli e governance

La governance **è la macchina dei feedback esistente** (`FEEDBACK-STATES.md`)
con un ambito per-app e un ruolo in più:

| Ruolo | Chi | Cosa può fare |
|-------|-----|---------------|
| Utente | chiunque | usa le app, invia feedback/suggerimenti |
| Creatore | permesso esplicito dell'owner | descrive l'app e la sua evoluzione; **giudice consultivo** dei feedback della sua app |
| Owner | uno | ultima parola su tutto; concede/revoca il ruolo di creatore; approva le allowlist |

Precisazioni:

- Il creatore giudica **gusto e direzione**, non la correttezza: bug e
  invarianti UX ovvie si sistemano senza aspettare il suo parere (come già
  oggi per Filo stesso).
- Il suo verdetto è **consultivo**: orienta il triage, non lo vincola. Per un
  gioco creato da un utente la direzione la dà la sua filosofia del gioco
  (§10.2).
- **Creatore inattivo**: dopo un periodo di silenzio (proposta: 3 mesi) le
  decisioni sulla sua app tornano al flusso normale (giudici + owner). Il
  ruolo non decade, la coda non si blocca.
- Il creatore **non guadagna** e non fa prezzi. Eventuale riconoscimento in
  crediti: rimandato (§8).

## 4. Ciclo di vita di un'app

1. **Proposta**: il creatore descrive cosa vuole. Se lo scopo esiste già →
   diventa feedback sull'app esistente (§2). Se è nuovo → nasce l'app.
2. **Costruzione**: le routine implementano nel repo, con giudici e cancello
   di merge come per qualsiasi lavoro. Il creatore vede versioni e dà
   direzione tramite feedback, come tutti — con peso da creatore.
3. **Evoluzione**: feedback per-app da qualunque utente; il creatore giudica,
   l'owner decide, le routine implementano. Per i giochi degli utenti la
   direzione viene solo dal creatore (§10.3).
4. **Opere importate**: un'opera può nascere fuori e entrare in Filo. Entra
   come app a tutti gli effetti: stessa sicurezza, stesso feedback, stessa
   filosofia. I giochi dell'owner entrano così (§9).

## 5. Dati e sicurezza

### 5.1 Principio del creatore cieco

**Il creatore non riceve dati degli utenti di nessun tipo, mai.** La fiducia
richiesta all'utente resta una sola: quella in Filo, che ha già dato.

Conseguenza in positivo: l'app **può** usare tutti i dati dell'utente che le
servono (inclusa la memoria personale), seguendo i criteri di Filo, perché
non escono verso terzi. Conseguenza in negativo: il creatore non ha analytics
(§5.7) e non debugga con dati veri — lo fanno le routine (§5.6).

Un'app non può in alcun modo rendere pubblici o aprire i dati dei suoi utenti
(non esiste "l'app che pubblica le memorie di tutti").

### 5.2 Due categorie: app locali e app condivise

| | Locale (default) | Condivisa |
|---|---|---|
| Dati | non escono mai dal Filo dell'utente (uniche uscite: modelli via provider di Filo, allowlist §5.3) | stato tra più utenti su server |
| Consenso | **nessuna richiesta**: non c'è niente da chiedere | conferma esplicita al primo uso: cosa esce, chi lo vede, in che forma |
| Esempio | deck builder, Scacchissimi, Origanum | matching tra persone compatibili via LLM; un gioco con partite online (§12) |

Per le app condivise ogni **flusso** va dichiarato singolarmente (quale dato,
verso chi, in che forma). Modello di riferimento per il caso matching: l'LLM
vede i dati di entrambi, gli umani vedono solo la presentazione che l'LLM
scrive — approvata dal suo proprietario prima dell'invio. Nessuno legge mai i
dati grezzi dell'altro, nemmeno a match riuscito.

### 5.3 Allowlist di rete per-app

Il canale di fuga realistico non è "il creatore riceve dati": è l'app che li
*spedisce*. Quindi:

- ogni app dichiara **verso quali domini** può parlare;
- la lista la **approva l'owner** alla creazione; qualsiasi dominio fuori
  lista → richiesta di permesso all'owner, mai silenziosa;
- la lista è **pubblica** (chiunque può vedere con chi parla un'app);
- le chiamate ai modelli passano dai provider di Filo coi crediti
  dell'account: canale controllato per costruzione.

Con l'allowlist, "i dati restano nell'app" è vero **per architettura**, non
per promessa; i giudici L1–L5 diventano la seconda linea di difesa, non
l'unica.

### 5.4 Sanificatore dei feedback

I feedback contengono dati degli utenti (screenshot dell'app che mostra dati
personali, testi che raccontano fatti privati). Il creatore **non vede mai il
feedback grezzo**: vede la versione lavorata — riassunto operativo spogliato
di identità e contenuti personali. Componente non banale ma costruibile; va
progettato quando si implementa il ruolo creatore, non dopo. La dashboard del
creatore (§10.4) ha in più la sua regola sui controlli di sicurezza.

### 5.5 Conferme di sistema

I dialoghi di consenso li disegna **Filo, mai l'app**: riquadro di sistema,
testo standard scritto da Filo che dice cosa esce e verso chi — non prosa
libera del creatore (che potrebbe vestirla per estorcere il sì, o
falsificarla). E le conferme devono restare **rare**: se ogni app può
chiederle spesso, l'utente clicca sì in automatico e il consenso non vale più
niente.

### 5.6 Debug

Le routine **possono** usare dati veri per il debug: non arrivano al creatore,
quindi il principio §5.1 non è violato. Il creatore debugga solo tramite
feedback e versioni pubblicate.

### 5.7 Telemetria minima e pubblica

Il creatore (e volendo chiunque) vede solo aggregati grezzi e a grana grossa:
utenti a settimana, conteggi d'uso — mai chi, mai quando di preciso. Come le
visualizzazioni di un video YouTube o i download di un gioco: un dato
pubblico, non sensibile. Tutto il resto: niente.

## 6. Costi

- **Sviluppo** (la risorsa scarsa vera: capacità delle routine): regolato dal
  **permesso esplicito di creatore** — pochi creatori, poco carico. In
  prospettiva: priorità di coda proporzionale a utenti e feedback dell'app
  (le app di nicchia avanzano piano, non vengono rifiutate — "serve solo a
  lui" non è un fallimento, è la promessa).
- **Esercizio** (API, modelli): crediti dell'account dell'utente che usa
  l'app — oggi regalati dall'owner ma comunque regolamentati, domani
  abbonamenti. Nessun costo separato per-app. Un gioco che consuma molti
  crediti avrà un avviso e un tetto proposto (§9.2).

## 7. Fasi

- **Fase 0 — dogfooding (ora)**: l'owner è il primo creatore. Il deck builder
  è di fatto la prima app del sistema; i giochi dell'owner (§9: Scacchissimi,
  già preinstallato, poi Origanum) le prime opere. Su queste si formalizza il
  pipeline: dichiarazione allowlist, feedback per-app, categoria
  locale/condivisa. Nessuna superficie nuova per utenti.
- **Fase 1 — trial ristretto**: 2–3 creatori fidati con permesso esplicito.
  Serve prima: sanificatore feedback (§5.4) e ruolo creatore nella macchina a
  stati. Le conferme di sistema (§5.5) servono solo se nasce la prima app
  condivisa.
- **Fase 2 — apertura**: solo quando fase 1 ha dimostrato che il carico sulle
  routine e la qualità dei giudizi reggono. Non calendarizzata. I giochi e le
  app degli utenti (§10, §11) e le partite online (§12) vengono dopo i giochi
  preinstallati e partono dalle regole di questa spec.

Le fasi diventano feedback solo quando l'owner lo chiede.

## 8. Rimandato esplicitamente

- Riconoscimento in crediti ai creatori (se e quanto).
- Priorità di coda automatica per popolarità (fase 0/1: decide l'owner).
- Soglia di qualità per le opere (chi la giudica, con che criteri).
- Meccanica fine delle app condivise (identità tra utenti, moderazione).
- Revoca/passaggio di mano di un'app quando il creatore sparisce per sempre.
- Le domande da chiudere prima dei giochi degli utenti stanno in §13.

## 9. Giochi dell'owner

### 9.1 Deciso (2026-09-24)

I giochi dell'owner, Arthropod Chess e poi Origanum, entrano nel repo di Filo
come ogni altro pezzo:

- **nel repo**, licenza Apache come il resto di Filo (`LICENSE`);
- **preinstallati**, come il solitario di Windows: una carta nella home, senza
  installare niente;
- **giocabili offline**: l'avversario locale non chiede rete; contro un
  modello servono rete e crediti, e senza quella scelta si spegne col motivo;
- **pubblicati coi rilasci di Filo**: nessun canale di distribuzione a parte.

Arthropod Chess c'è già, col nome Scacchissimi (`giochi/scacchissimi/`, #1378).
Origanum (nelle note a volte scritto «Organum»: il nome giusto è Origanum)
entrerà allo stesso modo.

### 9.2 Per dopo (direzione, non lavoro aperto)

- **Sito del gioco senza Filo.** Chi entra con Google ha un profilo valido per
  tutti i giochi, con crediti giornalieri (per esempio 100). Serve una
  funzione del server che riceva dal gioco un permesso valido per un solo
  gioco, applichi la politica sui modelli e scali i crediti. Vetrina in
  `filo.red/giochi/<nome>`; il codice del gioco gira su un dominio separato da
  filo.red, così una pagina di gioco non tocca mai le sessioni di filo.red.
- **Avviso e tetto proposto** quando un gioco consuma molti crediti: chi gioca
  lo sa prima, e sceglie lui se alzare il tetto.

## 10. Giochi creati dagli utenti

Direzione dell'owner del 24/09, lontana: viene dopo i giochi preinstallati
(§9) e parte dalle regole della piattaforma (§2–§6). Un gioco di un utente è
un'opera (§2): se ne possono avere tanti.

### 10.1 Chi scrive il codice

Il codice lo scrive Claude con le routine, dalle richieste del creatore.
Ogni richiesta passa dagli stessi controlli di un feedback qualunque.

### 10.2 La filosofia del gioco

Il creatore scrive una **filosofia del gioco**, l'equivalente di
`filo_filosofia.txt` per la sua opera. I giudici la usano **al posto di
quella di Filo** per dire se una richiesta è coerente col gioco. Il giudizio
sugli attacchi non cambia: resta quello di sempre, uguale per ogni feedback.

Idea dell'owner: un filtro «è allineata con la filosofia del gioco» prima di
L2.

### 10.3 Chi decide la direzione

Un gioco cresce con le richieste del suo creatore. Le segnalazioni degli altri
giocatori arrivano a lui (§10.4) e diventano lavoro se lui le fa sue; i bug e
le invarianti ovvie si sistemano senza aspettarlo, come per ogni app (§3).

### 10.4 La dashboard del creatore, e la sua regola

Il creatore ha una piccola dashboard coi feedback del suo gioco.

**Rischio**: la dashboard non deve insegnare a un attaccante quali richieste
passano i controlli.

**Regola**: la dashboard mostra solo lo stato pubblico, quello che i mittenti
vedono già oggi, e un feedback compare solo dopo che i controlli di sicurezza
l'hanno lasciato passare. Valgono anche il creatore cieco (§5.1) e il
sanificatore (§5.4).

## 11. App degli utenti

Le app degli utenti che non sono giochi stanno in `filo.red/app/<nome>`. A
differenza dei giochi migliorano **anche con le segnalazioni degli utenti**,
come ogni app di Filo (§4). Le regole della piattaforma valgono anche per
loro: creatore cieco ai dati (§5.1), domini dichiarati (§5.3), niente
doppioni (§2).

## 12. Partite online

Stanze, turni e classifica sono un **servizio di Filo per tutti i giochi**,
invece di un server per ogni gioco. Stanno in un database separato, con regole
sue. Un gioco che lo usa è un'app condivisa (§5.2): il flusso di dati verso la
partita si dichiara come ogni altro. Il tavolo virtuale del deck builder
(`docs/DECK-BUILDER-SPEC.md` §12) è un candidato naturale.

## 13. Da decidere con l'owner prima di cominciare

Domande aperte, non decisioni: si chiudono quando si comincia il lavoro su
§10–§12, non prima.

- Nomi unici in tutto Filo (un nome di gioco o di app vale per tutta la
  piattaforma, o per categoria)?
- Licenza dei giochi degli utenti (Apache come Filo, o scelta del creatore)?
- Giochi scaricabili invece che preinstallati, quando saranno tanti?
- Un repo separato per giochi e app, se quello di Filo diventa pesante?
