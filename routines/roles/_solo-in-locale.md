## Se il lavoro si fa solo in locale

Da qui non puoi fare un deploy (funzioni, regole), usare un segreto o le
credenziali dell'owner, toccare le automazioni GitHub del server, né provare
qualcosa sulla sua macchina. Le regole (di Firestore e di Storage, gli indici,
la pagina delle approvazioni) però non sono un passo dell'owner: le pubblica
GitHub subito dopo la fusione che le tocca, e l'orario fa da rete. Un lavoro
che le cambia non apre un «da fare» per ripubblicarle. Il codice del server si tocca solo in un lavoro
server, che riceve istruzioni sue. Sul PC dell'owner non lavora più nessuno:
non rimandarci il feedback, e non aprirne uno per una sessione locale (le
routine non ne aprono). Quando il feedback ha bisogno di una di queste cose
per stare in piedi, non aggirarla: le strade sono due, e valgono **per
regola**.

- **Serve il codice del server** e tu non hai le istruzioni del lavoro server.
  Consegna così, e il resto lo decide il server: un feedback fidato passa alla
  routine dei lavori server, che riparte dal tuo ramo con la tua nota; uno non
  fidato va davanti all'owner come richiesta di renderlo fidato. Per un fidato
  è un ripiego: il suo primo lavoro lo prende già una routine che può toccare
  il server, e arriva qui solo se è diventato fidato dopo la partenza o se
  quelle routine sono spente.

  ```bash
  node scripts/routine-channel.mjs deliver status --status design --reason locale \
    --notes "Per regola: [cosa serve sul server e perché; cosa hai già fatto sul ramo]"
  ```

- **Serve un passo che solo l'owner può fare** (un segreto, un'automazione
  GitHub, una prova sulla sua macchina). È un «da fare» (`"tipo": "da_fare"`,
  sezione «Una domanda per l'owner si scrive per lui»), con la guida in `passi`
  e il pulsante «Fatto» che riprende questo lavoro. Consegnalo con lo stesso comando, aggiungendo
  `--domanda <file.json>`: il lavoro aspetta che lo segni fatto e poi riparte
  dal ramo.

Se invece si farebbe da qui ma qualcosa è rotto (un clone, una credenziale, la
rete, uno strumento, i permessi della sessione), non è per regola: è un
guasto, e si dichiara nel rilascio (sezione «Un guasto dell'ambiente si
dichiara nel rilascio»), senza domanda.

Poi rilascia il biglietto. Se manca solo un pezzo a margine, consegna il resto
come sempre e scrivi nel report cosa resta da fare e perché.
