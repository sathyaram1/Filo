# Le librerie di altri si aggiornano da sole

[← Tutti i pattern di sicurezza](../PATTERNS-SICUREZZA.md)

**Regola.** Ogni giorno `.github/workflows/librerie.yml` guarda le librerie del lock, Electron, gli strumenti di
costruzione e 7-Zip, senza modelli:

| Caso | Cosa succede |
|---|---|
| difetto nel registro degli avvisi | subito la più piccola versione sana che un avviso dichiara corretta; se non ce n'è, la più piccola sana uscita da sette giorni |
| ogni altra versione nuova | la più alta sana pubblicata da sette giorni, anche le indirette che cambiano insieme |
| prove verdi | la fusione la fa il server, che rifà lo stesso giudizio |
| prove rosse, nessuna correzione | un lavoro per libreria; finché è aperto non se ne apre un altro |
| manca solo che passino i sette giorni | niente lavoro: la corsa dice quale libreria e da quando entra |
| porta una libreria nuova, anche indiretta | un lavoro che chiede all'owner (D-468) |
| difetto in una libreria dell'app Android | un lavoro per gruppo Maven: qui si guarda e basta |

Il giudizio sta in un posto solo, `src/shared/librerie.js`: lo usano lo script e il server.

- Una libreria da tenere indietro (`ferme`), o un avviso che non tocca Filo (`avvisiAccettati`, anche i CVE di 7-Zip), si
  scrive col motivo in `scripts/librerie-ferme.json`. Davanti a un avviso `ferme` da solo non conta.
- «Non è fra le versioni colpite» non basta a saltare l'attesa: un avviso senza correzione dice «fino alla 2.0.1», e la
  2.0.2 può averla pubblicata chi si è impossessato della libreria. Se la versione indicata ha un altro difetto, vale quella
  che indica l'avviso su di lei.
- Una versione nuova col difetto, dove la nostra non ne ha, si aspetta senza aprire un lavoro.
- Dalle sessioni delle routine gli avvisi di GitHub non si leggono: il lavoro porta le versioni corrette nel comando.
- Le indirette vanno in un gruppo: i loro padri ne fissano gli intervalli, e una corsa di prove per ognuna durerebbe giorni.
  Chi si ferma resta fuori da solo, col suo lavoro.
- La major di una diretta si prova a parte: se è rossa, le correzioni della major di adesso continuano ad arrivare.
- Dove c'è un segreto non si installa niente: npm rifà solo il lock, e le prove girano in un'altra corsa, su un ramo.
- `npm ci` in GitHub gira senza gli script di installazione. Una libreria che comincia ad averne uno si ferma.

**7-Zip.** Lo costruisce `.github/workflows/sette-zip.yml` da `scripts/7-zip`, dal codice ufficiale. Il pacchetto sta nel
ramo `filo-7-zip` e package.json lo prende all'indirizzo del suo commit: non cancellare quel ramo. Cambiando la ricetta si
alza `RICETTA`, e l'indirizzo nuovo lo stampa la corsa. Quel ramo lo può scrivere chiunque lavori nel repo: il server prende
solo i byte costruiti da una corsa di main, riconosciuta anche da evento e workflow. Il solo nome del ramo non basta: una
pull request con testa `main` ce l'ha, ma esegue i workflow del ramo di base.

**Perché.** Una versione manomessa si scopre di solito in ore o giorni: prenderla subito porta codice ostile a tutti gli
utenti. Dependabot e Renovate fondono da soli su main, dove scrive solo il server, e non fermano un'indiretta nuova.

**Fuori.** Gli aggiornamenti delle librerie Android (le impronte si riscrivono in diciotto minuti, da un deposito che
rifiuta metà delle richieste: di loro si guardano solo gli avvisi), i sorgenti copiati in `src/vendor` e le librerie del server.

**Quando.** Si tocca il lock, un workflow che installa, o un lavoro aperto dal controllo.
