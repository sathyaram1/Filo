# Contratto dei posti fra server e app (#3147)

La parte server del limite settimanale è fusa con questo contratto. È la proposta di § 9 della spec allegata a #3147,
con le aggiunte segnate «in più». Il pacchetto dell'app lo legge da qui; le regole stanno nel server.

## `walletState` (callable, nessun argomento)

- `posto`: `"si"` | `"attesa"` | `"no"` (in più: `"no"` è chi non ha ancora chiesto il posto, o l'aveva e il giro
  gliel'ha liberato perché fermo da più di `giorniPostoAttivo`, #3460, o mai usato per `giorniPostoMaiUsato`, #4444).
- `posizione`: numero in lista, solo con `"attesa"`.
- `motivo` (in più, con `"attesa"`): `"pieno"` (alpha piena) o `"rete"` (tetto dei posti nuovi della connessione);
  con `"rete"` c'è `riapreIl` (ISO), l'ora in cui la connessione torna a poter entrare.
- `sogliaLeggera`: percentuale del limite da cui l'app passa alla modalità leggera.
- `frenoComune`: `{ acceso, fino }`, `fino` ISO o null.
- `hasWallet`: la chiave è stata consegnata a questa installazione.
- `chiaveDaRitirare` (in più): posto dato dalla lista d'attesa, chiave ancora da ritirare con `walletRedeem`.
- `pseudonym`, `configured`, `disabled` (chiave spenta dall'owner: resta spenta finché non la riaccende lui).

Niente saldo e niente dollari: percentuale e azzeramento l'app li legge da OpenRouter (`GET /api/v1/key`).

## `walletRedeem` (callable)

- `{}` o `{ code: "" }`: ingresso libero. `{ code }`: salta-fila col link dell'owner (anche ad alpha piena, anche
  dalla lista). Ritira anche la chiave di un posto dato dalla lista.
- Risposte: `{ status: "ok", key, pseudonym }` (la chiave in chiaro arriva solo qui);
  `{ status: "attesa", posizione, motivo, riapreIl? }`; `already_in`, `invalid_code` (anche i codici degli utenti
  normali, che non valgono più), `code_used`, `provider_error`, `not_configured`, `internal`, `disabled` (#3460: anche
  col codice, e uguale in `walletReissue`: nessuna chiave nuova).

## La chiave di un posto fermo (#3460)

Un posto liberato non ha una chiave viva: OpenRouter risponde 401. L'app allora chiede `walletState`: con `"no"` (o in
lista) richiede il posto con `walletRedeem {}` e rifà la stessa chiamata con la chiave nuova, o dice la lista; con
`disabled` dice che l'accesso è sospeso; con `"si"` e la chiave consegnata quella buona si è persa per strada, e ne chiede
un'altra con `walletReissue {}`, al più una al giorno (#3460.1). Se il server non risponde l'app dice di riprovare, e alla
domanda dopo lo interroga di nuovo.
Chi era entrato col codice dell'owner rientra anche ad alpha piena, senza consumare un altro uso.
Chi torna non conta nel tetto dei posti nuovi della sua connessione, e ha i giorni di un posto attivo (#4444).

## Profilo leggero (in più)

Il server legge `config/models.profiloLeggero`: un oggetto `{ <funzione>: "<modello OpenRouter>" | "spenta" }`
(o `{ model }` al posto della stringa). I modelli che compaiono sono quelli ammessi a credito Anthropic finito; senza
profilo valgono `anthropic/claude-haiku-5.5`, la partenza dell'app, e `anthropic/claude-haiku-4.5`, quella delle app
non ancora aggiornate.

## Manopole (Gestione → Utenti)

In `config/credits`, scritte dall'admin come oggi: `limiteSettimanaleUsd` (11), `sogliaLeggeraPct` (90),
`postiMassimi` (25), `giorniPostoAttivo` (14), `giorniPostoMaiUsato` (1), `postiNuoviPerRete` (3), `sogliaFrenoComunePct` (10),
`chiaviAnthropic` (`[{ rinnovoGiorno, importoUsd }]`, di partenza 13 e 20, 200 $), `ripiegoPagamento` (true),
`invitesMaxUses` (persone per link, 3), `moltiplicatore` (3), `margineFinitoUsd` (5, in più: sotto questo il credito
conta come finito). Il giro a orario porta il limite alle chiavi; `walletApplicaManopole` (solo owner) lo fa subito.

Solo owner, in più: `walletLimitePersonale { pseudonym, usd | null }` dà `{ ok, limiteUsd, applicato, tettoUsd?, comune? }`:
`limiteUsd` è già quello che resta dopo il giro, `tettoUsd` c'è se i limiti insieme lo superano e sono abbassati, `comune
{ prima, dopo }` se il limite di tutti è cambiato; `walletOverview` dà `config`,
`limiteProposto`, `budgetSettimanaUsd`, `posti { attivi, totali, massimi, inAttesa }`, `limiti { sommaUsd, tettoUsd,
fattore }` (sotto 1 i limiti delle chiavi, personali compresi, sono abbassati di tanto), `credito`, `freno`,
`guardrail`, `users[]` (`pseudonym`, `entrata`, `limiteUsd`, `limitePersonaleUsd`, `usoSettimanaUsd`, `ultimoUsoAt`,
`attivo`, `chiaveDaRitirare`, `disabled`) e `ownerInvites`. `walletUserDetail` dà la riga di una persona.
`guardrail` è la restrizione che ogni chiave porta su OpenRouter, o null: `id`, `at`, `sulleChiavi`, `assegnato`
(credito Anthropic finito: valgono solo i modelli leggeri) e `politica` (`modelli`, il numero di quelli ammessi;
`fornitori` esclusi; `at`, l'ultima lettura riuscita). La riscrive il giro a orario.

Tolti dal server: `walletGrant`, `walletAckOffPolicy`, i premi dei feedback, il registro d'uso (la regola rifiuta le
righe), la giornaliera e la riconciliazione.
