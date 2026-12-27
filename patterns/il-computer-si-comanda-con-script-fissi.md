# Il computer si comanda con script fissi, e i parametri stanno nell'ambiente

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Volume, Bluetooth, Wi-Fi, batteria e icone del desktop si cambiano con uno script scritto una volta per piattaforma
(`src/main/services/comandiSistema.js`, per le icone `iconeDesktop.js`). Lo script legge i
parametri da `FILO_SIS_*`, mai dal proprio testo.

- I nomi si risolvono contro l'elenco vero dei dispositivi; chat e tasti passano dalla stessa porta.
- Un comando partito e senza esito non si ripete: «alza il volume» varrebbe doppio.
- «Fatto» si dice dopo aver riletto lo stato.
- Un programma è chiuso senza processi, non senza finestra.
- Un permesso negato si spiega a parole, col posto dove si concede.

**Perché.** Un nome di rete dentro uno script è codice che scrive qualcun altro.

**Quando.** Si aggiunge un comando al sistema operativo. Gli script di Windows li controlla solo GitHub, che
li legge e li compila ma non li esegue.
