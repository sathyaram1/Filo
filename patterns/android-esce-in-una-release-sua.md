# Android esce in una release sua

[← Tutti i pattern](../PATTERNS.md)

**Regola.** `.github/workflows/android.yml` pubblica l'app nel tag fisso `android`, segnato anteprima e mai «latest». I
nomi dei campi di `filo-android.json` sono un contratto: se ne aggiungono, non si cambiano. Le novità si scrivono in
`android/novita.txt`; il numero di versione non si alza a mano. `scritte` porta le novità di ogni versione: un telefono ne
salta diverse, e mostra quelle che non ha.

**La firma non cambia mai.** La crea l'owner una volta (`npm run android:chiave`) e sta nel segreto
`FILO_ANDROID_FIRMA`. La copia non entra mai in una cartella di Filo. I comandi che la toccano si chiamano
`scripts/release-*`, il nome che il server protegge.

**Il Play Store è un'altra uscita**, a mano dell'owner: `npm run android:costruisci -- play <numero>` dà il pacchetto senza
firma, `android/play/` i testi, le risposte per Google e la guida. Si firma con una chiave di caricamento diversa da questa.

**Perché.** Con una firma diversa Android vuole la disinstallazione, che cancella i dati; una «latest» di Android
romperebbe l'aggiornamento del PC.

**Quando.** Si tocca `android/`, il suo workflow o gli script di rilascio.
