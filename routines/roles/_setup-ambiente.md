   Setup, una volta (i worker lo ereditano), in una chiamata:

   ```bash
   ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --prefer-offline --no-audit --no-fund && node ./scripts/ensure-electron.mjs && apt-get install -y scrot
   ```

   Il `./` resta: è lo script del progetto, che installa nel suo `node_modules`, non quello della copia degli strumenti.

   L'ambiente ha già riempito la cache di npm e messo lo zip di Electron in `/opt/filo-cache`: con
   `--prefer-offline` dura una decina di secondi. Finisce prima del biglietto: un worker partito a installazione
   in corso non trova i pacchetti e se li installa da capo nel suo clone.
