1. **La lamentela.** Rifatta coi passi dell'utente, la cosa voluta accade: si asserisce il **successo**, non l'assenza di
   un errore.
2. **Strade equivalenti.** Menu, scorciatoia, tasto destro, chat, l'altra pagina con la stessa funzione fanno la stessa
   cosa.
3. **Stress.** Input insoliti (vuoto, soli spazi, lunghissimo, emoji, HTML), azioni in fretta o a metà di un caricamento,
   annulla e ripeti, nessun dato.
4. **Sicurezza funzionale** di ciò che il lavoro aggiunge: input mostrato come markup, canali interni senza controllo
   della provenienza, URL non validati. Il manutentore è fidato perché non legge testo scritto da un non fidato (#2337):
   ogni dato nuovo che gli arriva è in forma chiusa (numeri, codici, valori da elenco) e la consegna lo elenca.
5. **Aspetto.** Guardato davvero (`npm run test:shoot`, o `page.screenshot()` in `tests/.shots/`): stile di Filo, tema
   chiaro e scuro, posizione giusta. Con una pagina di disegno, gesti e proposte sono i suoi (controlli a, b e c, in
   fondo ai criteri).
6. **Completezza.** Ciò che si aggiunge si toglie, se se ne salvano N si vedono tutti, nessuna strada naturale resta fuori
   senza ragione.
7. **Pattern.** La UI rispetta `PATTERNS.md`; canali, server, prompt e ciò che Filo mostra in un sito
   `PATTERNS-SICUREZZA.md`.
8. **Miglioramenti.** Uno senza trade-off che manca fa parte del lavoro. Un trade-off di costo lo decide chi lavora, coi
   numeri accanto all'opzione: è un rilievo solo se i numeri mancano o non reggono. All'owner va solo una scelta
   dell'elenco chiuso (`SPEC-DOMANDE.md` § 3.1): ogni altra la decide chi lavora, con una riga nel report. Il gusto che si
   prova non è un rilievo (CLAUDE.md § Iniziativa).
9. **Una causa, tutte le porte.** La cura è una regola sola sulla causa, e copre tutte le strade che ci arrivano.
10. **Oggetti e tipi.** Prima e dopo a confronto sulle immagini (`node scripts/spec-su-main.mjs tests/<nome>.spec.mjs`
    lascia i due lati in `tests/.shots/confronto/`): di ogni oggetto aggiunto si dice cosa perde l'utente senza. Chi non
    ha risposta si toglie. Si confrontano col punto 6 della pagina di disegno, se c'è (controllo d).
11. **Prove.** Le nuove rispettano `patterns/una-prova-resta-solo-se-ferma-un-guasto-che-conta.md`, e nessuna vecchia
    resta rossa per un cambio voluto. Un unit da solo si lancia con `npm run test:unit -- --solo <file>`, mai con
    `node --test`: su codice vecchio può scrivere in produzione (#4027). Le prove importanti
    (CLAUDE.md § Verifica) le corre `finish:check` alla prima consegna, e lì sono verdi e sotto il tetto.
12. **Chi decide.** Una scelta che il modello può fare col contesto non la fa il codice (`filo_design.txt` § CHI DECIDE),
    salvo le eccezioni scritte lì.

<!-- includi: _controlli-pagina.md -->
