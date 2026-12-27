# Una prova resta solo se ferma un guasto che conta

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il codice toccato si esegue sempre. La prova resta solo se sai dire quale guasto che un utente noterebbe, o
che tocca sicurezza, dati o soldi suoi, passerebbe inosservato senza; se no si toglie alla consegna.

- Si allarga il caso che c'è; le varianti di un cammino sono righe di tabella, con un avvio solo.
- Playwright solo per fuoco, tastiera, IPC vero, pagina web, geometria.
- Macchinario interno (Gestione, feedback, routine, strumenti): solo autorizzazioni, scritture, soldi.
- Si controlla l'effetto: niente frasi intere, stili o `innerHTML`, salvo il testo che è la promessa.
- Il sorgente si legge come testo solo per una guardia di sicurezza non eseguibile: un nome, mai una riga, un `.md` o una
  frase vecchia.
- Cambiato apposta un comportamento, la prova vecchia si aggiorna o si toglie.

**Perché.** Il 40% dei casi non fermava niente e la suite non finiva (#3419).

**Quando.** Si scrive o si giudica una prova; le vecchie non si tolgono di passaggio.
