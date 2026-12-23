# Android si costruisce senza rete

[← Tutti i pattern](../PATTERNS.md)

L'app Android sta in `android/` (Kotlin e Jetpack Compose, `red.filo.app`). La
rete da cui scaricano le routine rifiuta quasi metà delle richieste, quindi in
rete va un comando solo, che insiste, e gli altri girano sulla cache:

| Comando | Cosa fa |
|---|---|
| `npm run android:prepara` | installa l'SDK e scalda la cache di Gradle finché gli altri girano offline; a cache pronta esce in un secondo |
| `npm run android:test` | prove sulla JVM (Robolectric), offline |
| `npm run android:costruisci` | l'APK di debug, offline |
| `npm run android:prova-telefono` | le prove su un telefono o un emulatore collegato |

I nomi sono un contratto col cancello: non cambiano. Serve Java 21, anche in
GitHub Actions. L'SDK va in `ANDROID_HOME`, o dove lo mette Android Studio; mai
nel repo.

## Una libreria nuova, o una versione che cambia

Le versioni stanno solo in `android/gradle/libs.versions.toml`, SDK compreso.
Ogni file scaricato ha la sua impronta in `gradle/verification-metadata.xml`, e
uno non previsto ferma la costruzione. Dopo un cambio:

1. `npm run android:prepara -- --aggiorna-verifica` riscrive le impronte da
   capo, con aapt2 per tutti e tre i sistemi. Riscarica tutto in una cache vuota
   (una decina di minuti): `--write-verification-metadata` di Gradle da solo
   salta i `.pom` che aveva già letto, qui sono 183, e su una macchina che ha
   già la cache non se ne accorge nessuno;
2. il diff si guarda: entrano solo le librerie che ti aspetti;
3. con una versione nuova di Robolectric o dell'SDK cambia anche
   `robolectricAndroid`, l'archivio di Android che Robolectric chiede;
4. con una versione nuova di Gradle cambia di solito anche `gradle-wrapper.jar`,
   l'unico programma compilato nel repo. Un diff non lo mostra, quindi la sua
   impronta è fissata in `tests/unit/android.test.mjs`: quella nuova si prende
   dalla pagina delle impronte di Gradle (`gradle.org/release-checksums`, dalle
   routine è chiusa), o dal jar dentro la distribuzione che ha passato
   `distributionSha256Sum`. Mai dal file che si sta per consegnare.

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
| `services.gradle.org`, che rimanda a `github.com` e a `release-assets.githubusercontent.com` | Gradle 9.9.4 |

L'owner ha aperto anche `plugins.gradle.org`: oggi non lo usa nessuno, perché i
plugin arrivano dai primi due, e servirà a un plugin che sta solo lì.
`downloads.gradle.org` invece è chiuso. L'ambiente ha già Gradle 8.14, che non
basta al plugin Android 9: il wrapper scarica il suo.

## I due rifiuti di Maven Central

L'indirizzo da cui escono le routine è condiviso, e Maven Central gli risponde
429 in due modi:

- **le librerie piccole**, dal 17 al 45% delle volte secondo il momento. Il
  rifiuto resta attaccato alla connessione: su sei connessioni da sei richieste
  l'una, ognuna dava o tutti 200 o tutti 429. Gradle le riusa, e i suoi
  tentativi interni ricevevano sempre lo stesso no: `idleConnectionTimeout=1`
  gliene fa aprire una nuova ogni volta. Gradle tiene ciò che ha scaricato anche
  in un lancio fallito, quindi il comando rilancia e avanza;
- **i file grandi**, anche per ore, con `retry-after` da 10 a 16 ore. Una
  connessione nuova non cambia niente: il 23/12 la libreria grafica nativa di
  Robolectric (`nativeruntime-dist-compat`, 165 MB) ha preso 60 rifiuti su 60, e
  una preparazione su tre è rimasta ferma lì.

Per questo quella libreria è esclusa in `app/build.gradle.kts`: alle prove di
adesso non serve. Torna, togliendo l'esclusione e riscrivendo le impronte,
quando una prova userà un database (Room, SQLite) o guarderà un'immagine
disegnata (`captureToImage`). Prima di aggiungere un altro file grande si guarda
se una prova lo usa davvero.

`repo1.maven.org` rispondeva sempre 429: è lì che Robolectric cercherebbe da sé
gli archivi `android-all`. Per questo sono una dipendenza di Gradle, e
Robolectric gira in modalità offline.

## Rete, vietato o errore vero

Il comando rilancia solo sulla rete, e la causa la legge dall'uscita. Tre casi in
cui l'uscita normale non la dice:

- il descrittore di un plugin, la prima cosa che Gradle chiede: rifiutato o
  inesistente, scrive uguale «was not found in any of the following sources».
  Il comando rifà quel lancio con `--info`: se ogni deposito ha risposto
  «Resource missing» la versione è sbagliata, altrimenti è la rete;
- l'elenco dei pacchetti dell'SDK: vietato o rifiutato per un momento, sdkmanager
  scrive uguale «Failed to find package». La causa la aggiunge `--verbose`;
- un 403 arriva spesso insieme a una connessione chiusa: vince il codice.

## sdkmanager

Gli strumenti dell'SDK sono fermi alla 20.0, con l'impronta controllata. Dalla
23 sdkmanager è un programma nativo che contatta altri indirizzi e manda dati
d'uso: in cloud quegli indirizzi sono chiusi.

## Le misure

- 10/12, prima di questo progetto: plugin Android 8.5.2, Kotlin 2.0.21,
  Robolectric 4.14.1, compileSdk 34. Dieci lanci per il primo `assembleDebug`,
  cache di Gradle circa 1,4 GB, SDK circa 0,5 GB, prova Robolectric a caldo 4–5 s.
- 22/12, plugin Android 9.5.3, Kotlin 2.4.21, Robolectric 4.18.1, compileSdk 37.2,
  partendo da cartelle vuote: `android:prepara` 5 minuti e mezzo, un lancio e
  nessun rilancio; cache di Gradle 1,7 GB, SDK 0,5 GB. La seconda corsa esce in
  0,3 s. Dipende dalla rete del momento: riscaricando tutto per le impronte, la
  stessa sera, i lanci sono stati quattro. `android:test` 25 s, `android:costruisci` 11 s.
- 23/12, da cartelle vuote, ancora con la libreria grafica nativa: 8 minuti e
  cinque lanci; meno di 4 minuti; ferma dopo 13 lanci e 19 minuti, le mancava
  solo quella. Senza: 3 minuti e mezzo, un lancio; cache di Gradle 1,2 GB, SDK
  0,5 GB; `android:test` 21 s.
- L'emulatore su GitHub Actions parte in 43 s.

## Cosa in routine non si verifica

L'ambiente non ha KVM, quindi niente emulatore. Una prova sotto `androidTest` si
scrive, si compila (lo fa `android:prepara`) e nel report si dichiara
«implementata ma non verificata: manca l'emulatore». Lo screenshot che salva
torna in `android/app/build/outputs/connected_android_test_additional_output/`.

`finish:check` lancia `android:prepara` e `android:test` se il ramo tocca
`android/` o gli strumenti che la provano; sul PC dell'owner li salta e lo dice.
