# Portare il database in Europa: l'ordine dei passi

Fatto il 30 dicembre 2026: il database `(default)` è passato da nam5 a europe-west1. Per rifarlo si esporta, si cancella,
si ricrea con lo stesso nome e si importa. Lo fa l'owner con una sessione locale. I comandi di Google e i tempi della prova generale stanno nelle note di #1639; qui c'è
l'ordine in cui girano gli strumenti di Filo, e perché.

`db:conta`, `db:date`, `db:controlla` e `accendi-nuovo` usano l'account attivo di gcloud (`gcloud auth login`). `accendi`
e `spegni` usano il token admin dell'owner (`node scripts/admin-login.mjs`).

## Nei giorni prima

1. Server e app con l'interruttore (#2825) devono essere pubblicati. Chi ha una versione vecchia di Filo tiene lo
   stesso i feedback in coda; una risposta a una domanda no.
2. `npm run db:date` dice quanti documenti di ogni raccolta non hanno la data di creazione. `npm run db:date -- --scrivi`
   la scrive: esatta per i feedback, il solo giorno per i percorsi dell'Aiuto. Alla seconda corsa i toccati sono zero.
   Va lanciato prima dell'esportazione: dopo l'importazione la data di Google è quella dell'importazione, e il comando
   si rifiuta.

## Il giorno

1. `npm run db:manutenzione accendi`. Da qui le funzioni rifiutano e le regole chiudono ogni scrittura; le letture
   restano aperte. Per dieci minuti i trigger finiscono il lavoro delle ultime scritture accettate, e una funzione già
   partita può durarne nove: il comando stampa l'ora da cui non scrive più niente, venti minuti dopo.
2. Da quell'ora, `npm run db:conta`: salva il conteggio di ogni raccolta e il numero del prossimo feedback.
3. L'esportazione.
4. In una seconda finestra, `npm run db:manutenzione accendi-nuovo`, che resta in attesa. Poi si cancella il database e
   lo si ricrea in europe-west1. Senza database server e app si comportano come in manutenzione; quello appena nato invece è
   vuoto e aperto, e `accendi-nuovo` lo chiude prima che un'app ci scriva.
5. L'importazione. Riporta anche `config/manutenzione` com'era: accesa.
6. `npm run regole:pubblica`: regole e indici sul database nuovo.
7. La pubblicazione delle funzioni del server, lanciata a mano: così le rifà tutte. Quella automatica salterebbe i
   trigger, che hanno il codice di prima ma ascoltano ancora la regione vecchia.
8. `npm run db:conta -- --confronta`: ogni raccolta e il numero del prossimo feedback uguali a prima.
9. `npm run db:controlla`: regole, indici, trigger (con una scrittura di prova) e contatore. Un indice in costruzione
   non è un errore: si rilancia.
10. Solo quando 8 e 9 tornano, `npm run db:manutenzione spegni`. I feedback, gli «Ancora rotto?» e le
    risposte alle domande rimasti nelle app partono da soli entro mezzo minuto.
11. Su un ramo, i due documenti sulla privacy in `transparency/` dicono dove sta adesso il database, e
    `npm run build:transparency` rifà le pagine.

## Dopo sette giorni

Si cancella la copia rimasta negli Stati Uniti (l'esportazione), nel giorno che le pagine sulla privacy promettono (circa
il 6 gennaio 2027), e si tolgono le frasi che la raccontano.
