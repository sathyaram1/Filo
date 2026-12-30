# Android si costruisce senza rete

[← Tutti i pattern](../PATTERNS.md)

L'app Android sta in `android/` (Kotlin e Jetpack Compose, `red.filo.app`). La
rete da cui scaricano le routine rifiuta quasi metà delle richieste, quindi in
rete va un comando solo, che insiste, e gli altri girano su ciò che ha portato:

| Comando | Cosa fa |
|---|---|
| `npm run android:prepara` | installa l'SDK, riempie il deposito delle librerie e prova che senza rete tutto si compila; a deposito pieno esce in un secondo |
| `npm run android:test` | prove sulla JVM (Robolectric), disegna le viste, e compila le prove sul telefono; offline |
| `npm run android:immagini` | solo le viste, in PNG da guardare; offline. Con `-- play` rifà anche quelle per la pagina del Play Store |
| `npm run android:costruisci` | l'APK di debug, offline. Con `-- play <numero>` il pacchetto per il Play Store |
| `npm run android:prova-telefono` | le prove su un telefono o un emulatore collegato; sull'emulatore anche il percorso intero con un riavvio in mezzo, che scrive le misure (righe `MISURA`) |

I nomi li chiamano `finish:check` e `.github/workflows/android.yml`: non cambiano. Serve Java 21, anche in
GitHub Actions, e curl 7.84. L'SDK va in `ANDROID_HOME`, o dove lo mette Android
Studio; mai nel repo.

## Il deposito: Gradle non va mai in rete

Le librerie le scarica `android:prepara` con curl, in
`$GRADLE_USER_HOME/filo-android/deposito`, una cartella fatta come Maven. Gradle
gira sempre `--offline` con `-PfiloDeposito=<cartella>`, e `settings.gradle.kts`
gli fa leggere solo da lì. Android Studio non passa la proprietà e usa la rete.

L'elenco di cosa portare sono le impronte (`gradle/verification-metadata.xml`):
un file che sta lì esiste per definizione, quindi se non arriva è la rete, e il
comando lo richiede. Nel deposito entra solo con la sua impronta.

Prima scaricava Gradle, e il comando leggeva dal suo testo se rilanciare. Non
reggeva, in tre giri di verifica di seguito: Gradle scrive «Could not find» anche
quando il deposito ha rifiutato, si ricorda per giorni che un file mancava, e senza
il `.module` di una libreria ripiega in silenzio sul `.pom` e prende un altro jar,
che poi le impronte rifiutano come se fosse un falso. Non si torna a far decidere
quel testo.

Due nomi da sapere, se un file risulta mancante per sempre: le impronte usano quello
che il `.module` gli dà, che può non essere quello con cui si scarica
(`ui-release.aar` è `ui-android-1.0.aar`), o stare nella cartella di un'altra
versione (guava).

## Una libreria nuova, o una versione che cambia

Le versioni stanno solo in `android/gradle/libs.versions.toml`, SDK compreso, e
una libreria non prevista ferma la costruzione. Dopo un cambio:

1. `npm run android:prepara -- --aggiorna-verifica` riscrive le impronte da
   capo, con aapt2 e layoutlib per tutti e tre i sistemi. Parte da un deposito
   vuoto: Gradle dice cosa cerca, uno strato di dipendenze per lancio (sono una
   sessantina), e il comando glielo porta, dal deposito di prima se ce l'ha. Dura
   circa diciotto minuti. `--write-verification-metadata` di Gradle da solo non basta: salta
   metà dei `.pom`, e un altro contenitore si ferma su quelli. E «riesce» non vuol
   dire «ha tutto»: il `.pom` di una versione che perde contro una più nuova, se
   manca, Gradle non lo nomina, ma dove c'è lo legge e lo vuole fra le impronte.
   Lo dice solo `--debug`, riga `Loading file:`, ed è da lì che il comando sa cosa
   portare;
2. il diff si guarda: entrano solo le librerie che ti aspetti;
3. con una versione nuova di Robolectric o dell'SDK cambia anche
   `robolectricAndroid`, l'archivio di Android che Robolectric chiede;
4. con una versione nuova di Gradle si cambiano insieme `distributionUrl` e
   `distributionSha256Sum` in `gradle/wrapper/gradle-wrapper.properties`.
   L'impronta sta su `gradle.org/release-checksums` (dalle routine è chiusa).

## Nessun programma compilato nel repo

Non ci sono `gradle-wrapper.jar` e `gradlew`: un compilato non si legge, e uno
sostituito passerebbe nel diff senza farsi vedere. Il controllo di sicurezza li
boccia per regola, anche autentici. `android:prepara` scarica Gradle con curl,
come gli strumenti dell'SDK, lo apre solo se ha l'impronta scritta nel progetto e
lo lancia dal suo jar. Sta in `$GRADLE_USER_HOME/filo-android/gradle-<versione>`.
Se Android Studio rimette quei file, git li ignora; la sentinella è in
`tests/unit/android.test.mjs`.

Su Linux i comandi girano con `LC_ALL=C.UTF-8`: senza, Java non sa scrivere un file
con un accento nel nome, e i nomi delle prove li hanno.

Una dipendenza che i comandi usano ma che non è fra gli ingressi di un task
(come gli archivi di Robolectric) si aggiunge a `scaldaCache` in
`app/build.gradle.kts`, o `android:prepara` dice pronto e la prova offline no.

## Gli indirizzi che servono

`android:prepara` è l'unico che ci va. In un ambiente nuovo, o quando dice che
un indirizzo è vietato, si aprono questi:

| Indirizzo | Cosa ne arriva |
|---|---|
| `dl.google.com` | l'SDK e le librerie di Google |
| `repo.maven.apache.org` | Kotlin, Robolectric e il resto |
| `maven-central.storage-download.googleapis.com` | la copia di Maven Central tenuta da Google, per ciò che l'originale rifiuta; se è chiusa si va avanti senza |
| `services.gradle.org`, che rimanda a `github.com` e a `release-assets.githubusercontent.com` | Gradle 9.9.4 |

L'owner ha aperto anche `plugins.gradle.org`: oggi non lo usa nessuno, perché i
plugin arrivano dai primi due, e servirà a un plugin che sta solo lì (va aggiunto
al deposito). `downloads.gradle.org` invece è chiuso. L'ambiente ha già Gradle
8.14, che non basta al plugin Android 9: il progetto scarica il suo.

## Come rifiuta Maven Central

L'indirizzo da cui escono le routine è condiviso, e Maven Central gli dice di no
in due forme, 429 e **404 su file che ha**. Il 23/12 lo stesso indirizzo, chiesto
60 volte, ha dato 43 volte 200 e 17 volte 404. Il rifiuto porta un `retry-after`
(da 5 a 23 ore), il 404 vero no: è l'unico segno che li distingue.

Il rifiuto vale per tutta la connessione, e quella dopo può andare: ogni giro il
comando apre poche connessioni nuove con molti file l'una, e in quattro o cinque
giri gli arriva quasi tutto. Una connessione per file espone ogni file al rifiuto.

I file grandi vengono rifiutati più a lungo, e insistere può non bastare: il 26/12 su
GitHub Actions l'archivio di Android per Robolectric (249 MB, indispensabile) ha preso
60 rifiuti in 28 minuti, e la versione Android non è uscita. Per questo un file
previsto che viene rifiutato si chiede, nello stesso giro, alla **copia di Maven
Central tenuta da Google**. Vale solo per i file con un'impronta: la riscrittura
delle impronte, che le crea, si fida solo dei depositi originali e può ancora
aspettare. La copia segue l'originale: ciò che le manca si riprova da Central.

La libreria grafica nativa di Robolectric (`nativeruntime-dist-compat`, 165 MB) è
esclusa in `app/build.gradle.kts`, e le prove fanno senza: il database usa lo SQLite
che sta nell'app, le immagini le disegna layoutlib, che arriva da Google. Sotto
Robolectric `captureToImage` e lo SQLite di Android non funzionano. Prima di
aggiungere un altro file grande si guarda se una prova lo usa davvero.

`repo1.maven.org` rispondeva sempre 429: è lì che Robolectric cercherebbe da sé
gli archivi `android-all`. Per questo sono una dipendenza di Gradle, e
Robolectric gira in modalità offline.

Robolectric prova comunque a preparare il suo SQLite nativo, e 4.18.1 non trova il
proprio archivio se la cartella del progetto ha uno spazio nel nome: rossa la prima
prova di ogni lancio, «Unable to load Robolectric native runtime library». Per questo
le prove partono con `robolectric.sqliteMode` a `LEGACY`, e quella parte non si carica.

## Rete, vietato o errore vero

Per le librerie decide la risposta del deposito. Per gli strumenti (l'SDK, Gradle
stesso) il comando legge ancora la loro uscita, e due casi ingannano:

- l'elenco dei pacchetti dell'SDK: vietato o rifiutato per un momento, sdkmanager
  scrive uguale «Failed to find package». La causa la aggiunge `--verbose`;
- un 403 arriva spesso insieme a una connessione chiusa: vince il codice.

Da solo il comando insiste fino a 60 giri. Dentro `finish:check` ha i minuti che
la durata prevista ha annunciato, poi esce rosso e dice cosa manca; ciò che è
arrivato resta, e rilanciato a mano riprende da lì.

## sdkmanager

Gli strumenti dell'SDK sono fermi alla 20.0, con l'impronta controllata. Dalla
23 sdkmanager è un programma nativo che contatta altri indirizzi e manda dati
d'uso: in cloud quegli indirizzi sono chiusi.

## Le misure

- 10/12, prima di questo progetto: plugin Android 8.5.2, Kotlin 2.0.21,
  Robolectric 4.14.1, compileSdk 34. Dieci lanci per il primo `assembleDebug`,
  cache di Gradle circa 1,4 GB, SDK circa 0,5 GB, prova Robolectric a caldo 4–5 s.
- 22 e 23/12, plugin Android 9.5.3, Kotlin 2.4.21, Robolectric 4.18.1, compileSdk
  37.2, da cartelle vuote e scaricando con Gradle: da 3 minuti e mezzo a mai. Nelle
  ultime quattro si è sempre fermato.
- 23/12, stesso progetto, col deposito: tre preparazioni da cartelle vuote, tutte
  riuscite, in 8 minuti e mezzo (20 giri), 13 e mezzo (23 giri) e 10 (16 giri,
  Gradle scaricato senza wrapper in 3 s). SDK in 10–100 s, 796 file su 797 in 3–8 minuti, l'archivio da 249 MB per ultimo, prova
  senza rete 90–100 s. SDK 0,5 GB, deposito 0,5 GB, cartella di Gradle intera
  1,4 GB. A deposito pieno 0,2 s; con le librerie già lì ma un progetto cambiato,
  15–25 s.
- 27/12, da una cartella di Gradle vuota con Maven Central del tutto irraggiungibile: la copia porta tutto in 16 s, un giro.
- Riscrittura delle impronte: 11–12 minuti, 41 lanci; 25 in una sera di molti rifiuti. Rifatta a libreria ferma dà
  le stesse 799 impronte.
- 26/12, con le librerie di tutti i pezzi e layoutlib (1.107 file con l'impronta): da cartelle vuote, SDK già
  installato, 2 minuti e 43 s (3 giri, 31 s di scaricamento, prova senza rete 127 s). Deposito 1,0 GB, cartella di
  Gradle intera 2,2 GB. `android:test` a caldo 50 s. Riscrittura delle impronte: 18 minuti, 57 lanci.
- L'emulatore su GitHub Actions parte in 43 s.

## Le prove sul telefono finto girano in GitHub

L'ambiente delle routine non ha KVM, quindi niente emulatore. Prima della fusione
il server non prova niente (#4058): chi tocca `android/` lancia la corsa dal suo
ramo già spedito, prima di consegnare. Dura circa sette minuti e non pubblica.

- parte con `gh workflow run android.yml --ref <ramo>`;
- l'esito sta in `gh api 'repos/sathyaram1/Filo/actions/workflows/android.yml/runs?branch=<ramo>'`;
- la schermata dell'app e i registri stanno nell'artefatto `android-prove-<tentativo>`
  della corsa, anche quando è rossa. Da una routine non si scarica (la rete lo rifiuta):
  lì si legge il registro del lavoro (`gh api repos/sathyaram1/Filo/actions/jobs/<id>/logs`),
  che porta la prova fallita col suo perché e l'elenco dei file salvati.

Dopo la fusione la stessa corsa riparte su main: con un rosso la versione non esce
e nasce un feedback. Se da un ramo la corsa non si riesce a lanciare, nel report si
dichiara «implementata ma non verificata sul telefono finto», col perché.

`finish:check` lancia `android:prepara` e `android:test` se il ramo tocca
`android/` o gli strumenti che la provano; sul PC dell'owner li salta e lo dice.
