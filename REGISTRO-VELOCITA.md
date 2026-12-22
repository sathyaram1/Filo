# Registro dei tentativi di velocità

Sta su un ramo suo e non arriva su main. Numeri di Windows su GitHub, mediane, 20 schede, salvo dove è scritto «Linux».
«Risposta» è il tempo misurato dentro Filo, dall'evento al frame. «Intero» comprende Playwright che clicca e controlla.

| # | Area | Tentativo | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 1 | Pagine di Filo | Script e stili letti dal disco da Chromium, senza il processo principale | risposta: avvio 1.963, scheda nuova 589, impostazioni 463; intero: scheda nuova 975, impostazioni 787 | 1.550, 317, 373; 681, 689 | tenuto. Peggiora solo un conteggio: attività sopra i 50 ms all'avvio 39 → 41 |
| 1b | Pagine di Filo | Correzione del tentativo 1: dieci superfici (menu, avvisi, fumetti, conferme) hanno una regola di sicurezza propria e rifiutavano la via nuova | menu del tasto destro mai aperto | si apre; risposta 37 → 38 | corretto. Le misure del tentativo 1 qui sopra sono rifatte dopo la correzione |
| 2 | Pagine di Filo | Gli stessi file tenuti in memoria dal processo principale (Linux) | home 250-280 ms | 146-190, contro 110-180 del tentativo 1 | scartato |
| 3 | A riposo | Le schede dietro non chiedono più ogni 5 s se possono preparare i link | CPU del main: cambio scheda 875 ms, tasto destro 453 | 531, 251 | tenuto |
| 4 | Tasto destro | Rimandare la preparazione del menu (Linux) | 65 ms, quasi tutti di composizione che nell'app installata non c'è | circa 7 ms veri | scartato: non vale |
| 5 | Avvio | Schede riaperte senza aspettare la barra | intero 4.188 | 6.856 | scartato: le altre schede rubavano il processore alla barra |
| 6 | Avvio | Come il 5, ma finché la barra non c'è parte solo la scheda in vista | risposta 2.306, intero 4.259 | 1.721, 3.830 | tenuto |
| 7 | Memoria | Le schede ferme spengono il processo della pagina e si ricaricano all'apertura | 4.045-4.142 MB, 31 processi | 1.541-1.844 MB, 13-14 processi | tenuto, con interruttore. Costo: riaprire una scheda a riposo la ricarica |
| 8 | Pagine di Filo | Menu, Aiuto e correttore caricati dopo il primo disegno, a pezzi da 6 ms | risposta: scheda nuova 292, impostazioni 369, download 416 | 203, 283, 282 | tenuto |
| 9 | Pagine di Filo | Un processo già nato, con una pagina vuota, per la prossima pagina di Filo | risposta: scheda nuova 196, download 247, cronologia 418 | 136, 193, 346 | tenuto, con interruttore. Costo: un processo, circa 100 MB contati |
| 10 | Ricerca nella home | Niente pausa di 180 ms prima di cercare | in misura | in misura | in misura. Primo giro rosso: col puntatore sull'elenco i risultati cambiavano sotto il clic, lì la pausa resta |
| 11 | Chat | Le regole del terminale (70-95 ms a messaggio) preparate prima e tenute | in misura | in misura | in misura |
