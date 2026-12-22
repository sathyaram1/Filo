# Registro dei tentativi di velocità

Solo sul ramo del banco: non arriva su main. Numeri di Windows su GitHub, mediane, 20 schede, salvo dove è scritto «Linux».
«Risposta» è il tempo misurato dentro Filo, dall'evento al frame; «intero» comprende chi clicca e chi controlla.

| # | Area | Tentativo | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 1 | Pagine di Filo | Script e stili letti dal disco da Chromium, senza passare dal processo principale | avvio: risposta 2.578 ms, intero 4.415; download 489/520; cronologia 469/520; impostazioni 440/776 | avvio 1.817/3.846; download 448/478; cronologia 441/473; impostazioni 532/655 (risposta peggiore, da rimisurare) | da confermare |
| 2 | Pagine di Filo | Gli stessi file tenuti in memoria dal processo principale (Linux) | home 250-280 ms | 146-190 ms, contro 110-180 del tentativo 1 | scartato: il primo rende di più |
| 3 | A riposo | Le schede dietro non chiedono più ogni 5 s se possono preparare i link | una domanda ogni 5 s per scheda | nessuna | in misura |
| 4 | Tasto destro | Rimandare la preparazione del menu (Linux) | 65 ms, quasi tutti di composizione che nell'app installata non c'è | circa 7 ms veri | scartato: non vale |
