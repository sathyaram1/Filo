# Android esce in una release sua

[← Tutti i pattern](../PATTERNS.md)

`.github/workflows/android.yml` parte a ogni fusione su main che cambia
`android/`. Lancia `android:prepara` e `android:test`, costruisce il file,
aggiorna l'app su un telefono finto, lancia `android:prova-telefono` e pubblica.
Ciò che non riesce, anche un lavoro annullato dal tetto di tempo, ferma la
pubblicazione e apre un feedback. Da un ramo
(`gh workflow run android.yml --ref <ramo>`) fa tutto tranne pubblicare: è l'unico
posto dove una prova `androidTest` gira davvero.

## Dove l'app legge la versione

Indirizzo fisso, che non cambia da una versione all'altra:
`https://github.com/sathyaram1/Filo/releases/download/android/filo-android.json`

| Campo | Cosa dice |
|---|---|
| `versione` | il numero (`versionCode`): è nuova se supera quello installato |
| `nome` | `0.0.<versione>`, da mostrare |
| `url`, `file`, `dimensione` | il file da scaricare |
| `sha256` | l'impronta del file: si controlla prima di installare |
| `firma` | l'impronta SHA-256 del certificato; sempre la stessa |
| `androidMinimo` | l'API minima: sotto, Android rifiuta il file |
| `novita` | cosa cambia, in una riga |
| `commit`, `data` | da dove e quando è nata |

I nomi sono un contratto con le app già installate: se ne aggiungono, non si
cambiano.

## La riga delle novità

`android/novita.txt`, una riga per novità, scritta per chi usa l'app. Escono le
righe aggiunte dall'ultima versione. Senza righe nuove la scheda dice
«Correzioni e miglioramenti» coi numeri dei lavori entrati.

## Una release sola, mai «latest»

Il tag è `android` e resta quello: a ogni versione cambiano i file dentro. Una
release per versione riempirebbe l'elenco in cui l'aggiornamento del PC cerca la
sua (il feed ne porta dieci). È segnata come anteprima e `make_latest: false`,
perché l'app del PC e il sito scaricano la «latest», qualunque tag abbia.

L'ordine dei passi in `pubblica()` tiene in piedi la release anche se si ferma a
metà: prima il file, poi la scheda che lo nomina, poi si tolgono i vecchi.

## La firma non cambia mai

Android accetta un aggiornamento solo con la firma di prima. Con un'altra resta
la disinstallazione, che cancella i dati. Quindi:

- la crea l'owner una volta, `npm run android:chiave -- <cartella>`, e ne tiene
  la copia. Sta nel segreto `FILO_ANDROID_FIRMA` dell'ambiente `rilascio`, che
  apre solo main. `--da <copia>` la rimette;
- il comando rifiuta di farne una seconda, e `pubblica` si ferma se la chiave
  non è quella della versione uscita. Cosa è uscito lo dice a tutti e due
  `statoPubblicato`, che riconosce anche una release rimasta a metà;
- la copia non finisce mai in una cartella di Filo, che è pubblico: lo decide
  `scripts/lib/dentro-il-repo.mjs`, l'unico posto che risponde a questa domanda;
- i comandi che la toccano si chiamano `scripts/release-*`: è il nome che il
  server protegge, e senza il sì dell'owner non cambiano;
- la vede un lavoro solo, che non esegue Gradle né codice dell'app: firma un file
  già costruito e provato. La prova sul telefono finto usa firme inventate.

Senza la chiave tutto gira e niente esce: un avviso, non un rosso.

## Il numero

È il più alto fra quello pubblicato più uno e il numero della corsa di GitHub,
così la fila tiene anche se qualcuno cancella la release. Entra con
`scripts/android-versione.init.gradle`: in `android/app/build.gradle.kts` resta 1,
e nessuno lo alza a mano. `controlla` rilegge il numero dal file costruito, e
rifiuta una costruzione di debug.

GitHub rilancia una corsa sul commit di allora: se quel commit è già dentro la
versione uscita non c'è niente da costruire, altrimenti l'app vecchia uscirebbe
col numero più alto.
