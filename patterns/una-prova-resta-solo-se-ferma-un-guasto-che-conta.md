# Una prova resta solo se ferma un guasto che conta

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il codice si esegue sempre; la prova resta solo se senza passerebbe inosservato un guasto che un utente
noterebbe, o che tocca sicurezza, dati o soldi suoi.

- Si allarga il caso che c'è; le varianti di un cammino sono righe di tabella, con un avvio.
- Playwright solo per fuoco, tastiera, IPC vero, pagina web, geometria.
- Macchinario interno (Gestione, routine, strumenti): solo autorizzazioni, scritture, soldi.
- Si controlla l'effetto, mai frasi intere, stili o `innerHTML`, salvo il testo che è la promessa.
- Il sorgente si legge come testo solo per una guardia di sicurezza non eseguibile: un nome, mai righe intere, `.md` o
  frasi vecchie.
- Cambiato un comportamento, la prova vecchia si aggiorna o si toglie.

**Perché.** Il 40% dei casi non fermava niente (#3419).

**Quando.** Si scrive o giudica una prova; le vecchie restano alla purga.
