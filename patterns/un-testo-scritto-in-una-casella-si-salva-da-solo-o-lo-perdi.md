# Un testo scritto in una casella si salva da solo, o lo perdi

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ogni casella si iscrive a `SN_CASELLE` (`src/shared/caselleAlSicuro.js`), che spedisce dopo una pausa e a
ogni uscita: fuoco perso, scheda chiusa, uscita da Filo.

- Un valore che a metà fa danni (un limite di spesa, una chiave) aspetta la pausa lunga; un effetto che non si disfa
  aspetta la conferma.
- L'azione che chiude il pannello aspetta il salvataggio, e non parte se fallisce.
- Una riga sbagliata non sparisce: resta con l'avviso.
- Una casella che salva per conto suo (l'Editor, Chat pura) porta `data-si-conserva`: senza, finché ha del testo Filo non
  si aggiorna e non riavvia il computer da solo (#4296, #4308).
- Cosa si perde chiudendo Filo lo dice un elenco solo, `src/main/impedimentiAggiornamento.js`: una cosa nuova che non
  torna si aggiunge lì, e vale per l'aggiornamento e per il riavvio.
- Si salva solo ciò che l'utente ha toccato, e «Salvato» parla dell'ultima modifica.

**Perché.** Chiudere una scheda non dà alla pagina nessun evento: col solo tasto «Salva» il testo si perde.

**Quando.** Si aggiunge un campo in cui si scrive.
