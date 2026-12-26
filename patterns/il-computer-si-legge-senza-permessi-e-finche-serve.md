# Il computer si legge senza permessi e finché serve

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Batteria, rete e Bluetooth si leggono con ciò che il sistema dà a qualunque programma; un dato che vorrebbe un
permesso si omette. Il lettore (`src/main/services/statoSistema.js`) gira solo mentre una home in vista o un turno di
chat lo chiede, e si ferma se l'utente non c'è. Chi è in vista lo decide il main, non la pagina.

**Perché.** Una richiesta di permesso per mostrare un'icona spaventa, e un processo sempre acceso consuma la batteria che
misura.

**Quando.** Si mostra un dato nuovo del computer. Il nome del Wi-Fi su Windows 11 e i dispositivi Bluetooth su Mac sono
fra quelli che chiedono un permesso.
