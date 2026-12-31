# Ogni affermazione, e dove è garantita

Ciò che dicono la scheda (`it/`, `en/`), i permessi, le risposte della Console e l'informativa, col punto del codice che lo
rende vero. Chi cambia quel punto controlla la frase.

I file sono sotto `android/app/src/main/kotlin/red/filo/app/`, tranne quelli che cominciano con `android/` o `scripts/`.

| Affermazione | Dove la diciamo | File | Nome nel codice |
|---|---|---|---|
| Funziona come schermata iniziale | scheda, permessi | `android/app/src/main/AndroidManifest.xml` | `android.intent.category.HOME` |
| Trova anche con gli errori di battitura | scheda | `aree/ricerca/Motore.kt` | `erroriAmmessi` |
| Le frasi semplici funzionano senza rete | scheda | `comune/PrimaLeFrasi.kt` | `senzaModello` |
| Risponde Claude, di Anthropic, e nessun altro | scheda, dati, informativa | `aree/chiedi/Chiamata.kt` | `soloAnthropic` |
| Con la chiave propria si parla direttamente ad Anthropic | scheda, informativa | `aree/chiedi/Anthropic.kt` | `https://api.anthropic.com/` |
| Escono al più tre giorni di filo e 100.000 token | dati, informativa | `aree/chiedi/Contesto.kt` | `TRE_GIORNI`, `STORIA_MASSIMA` |
| Le foto partono senza i dati dello scatto (Filo ne scrive una nuova) | informativa | `aree/condividere/Foto.kt` | `compress` |
| Una chiamata si prepara, e la fa partire la persona | scheda | `aree/azioni/Messaggio.kt` | `ACTION_DIAL` |
| Un messaggio si prepara, e lo manda la persona | scheda | `aree/azioni/Messaggio.kt` | `ACTION_SENDTO` |
| Un impegno si prepara, e lo salva il calendario | scheda, permessi | `aree/azioni/Aperture.kt` | `ACTION_INSERT` |
| La barra sopra le altre app, senza leggere lo schermo | scheda, permessi | `aree/sopraleapp/AttivitaSopra.kt` | `ACTION_ASSIST` |
| Filo non può leggere né usare le altre app | permessi | `scripts/lib/android-edizioni.mjs` | `BIND_ACCESSIBILITY_SERVICE` |
| La riga delle notifiche del giorno non arriva al modello | scheda, permessi, dati, informativa | `aree/ascolto/Registro.kt` | `soloQui = true` |
| «Togli il rumore dalle notifiche», che le manda ad Anthropic, parte spento | scheda, permessi, dati, informativa | `aree/filtro/Filtro.kt` | `filtro.acceso` |
| Prima di accenderlo Filo dice cosa manda | permessi, informativa | `aree/filtro/Pagine.kt` | `fraseDiConsenso` |
| Una notifica esce anche se la si porta in una domanda, mai se è riservata o coperta | permessi, dati, informativa | `aree/ascolto/Registro.kt` | `daChiedere` |
| I codici riconosciuti si coprono | scheda, permessi | `comune/Copertura.kt` | `CODICE_COPERTO` |
| Di banche, pagamenti e salute si segna solo l'arrivo | scheda, permessi | `comune/Copertura.kt` | `riservata` |
| Una notifica tolta si cancella dopo sette giorni | informativa | `aree/ascolto/Registro.kt` | `SETTE_GIORNI` |
| Dalla rubrica escono il nome e il numero di chi si chiama, o a cui si scrive, con Filo: ciò che resta nel filo | permessi, dati, informativa | `aree/azioni/Messaggio.kt` | `Numero pronto`, `Preparato per` |
| La riga dei codici QR letti non arriva al modello | dati, informativa | `aree/qr/Codici.kt` | `soloQui = true` |
| Un codice QR esce solo se lo si porta in una domanda, trascinandolo o con «Chiedi a Filo» | dati, informativa | `aree/qr/Elenco.kt` | `mossa.cosa` |
| Un sito usa fotocamera, microfono e posizione solo dopo un sì a quel sito | permessi, dati, informativa | `aree/browser/Clienti.kt` | `consente` |
| Del meteo nel riquadro di casa esce solo la zona della città detta, con un decimale | dati, informativa | `aree/riquadro/Descrizione.kt` | `lat.zona()` |
| Meteo, cambi e criptovalute del riquadro vengono da MET Norway, Frankfurter e Coinbase, e solo da loro | informativa | `aree/riquadro/Fonti.kt` | `api.met.no`, `api.frankfurter.dev`, `api.coinbase.com` |
| Il testo di una pagina esce solo con una domanda su di lei, | dati, informativa | `aree/browser/Risposta.kt` | `SullaPagina` |
| o se si chiede a Filo di lavorarci | dati, informativa | `aree/browserazioni/Compito.kt` | `siPuoLeggere` |
| Su banche, sanità, pagine con una password e in incognito Filo chiede prima di mandarlo | informativa | `aree/browser/Delicate.kt` | `chiedePrima` |
| Dentro un sito Filo non paga, manda, cancella o accetta niente senza un sì, e non scrive password, codici e carte | permessi | `aree/browserazioni/Compito.kt` | `tasto.chiede`, `tasto.riservato` |
| La riga delle pagine viste non arriva al modello | dati, informativa | `aree/browser/Ricordo.kt` | `soloQui = true` |
| Di banche, sanità, posta, enti pubblici e pagine con una password Filo tiene solo il titolo e l'indirizzo, dell'incognito niente | informativa | `aree/browser/Pagina.kt` | `soloIlNome`, `ricordo == null` |
| Per leggere un codice QR la fotocamera resta accesa due secondi al più | permessi, informativa | `aree/qr/Occhio.kt` | `ACCESA_AL_PIU = 2_000L` |
| La lettura dei QR parte spenta | permessi | `comune/Partenze.kt` | `const val QR = false` |
| La registrazione si cancella appena è testo | permessi, informativa | `aree/voce/AllaBarra.kt` | `buttaLAudio` |
| Se non si sa chi riceverebbe la registrazione, non parte | informativa | `aree/voce/Politica.kt` | `escluso` |
| Per dettare serve una chiave di OpenRouter | scheda, permessi | `aree/voce/Voce.kt` | `voce.chiave` |
| «Impara di notte» parte spento nel Play Store | dati, permessi, informativa | `aree/riflessione/Argomento.kt` | `!PER_IL_PLAY_STORE` |
| Prima di accenderlo Filo dice cosa manda | informativa | `aree/riflessione/Argomento.kt` | `accendiSeAccetta` |
| Di notte escono al più 40 ricerche | informativa | `aree/riflessione/Materiale.kt` | `PER_VOLTA = 40` |
| Prima di ogni permesso che legge qualcosa: cosa, perché, dove va | scheda, permessi | `comune/PermessiAndroid.kt` | `haAccettato` |
| I testi di quelle dichiarazioni | permessi | `comune/contratti/Permessi.kt` | `dichiarazione` |
| Una risposta si segnala tenendola premuta | scheda, dati | `comune/componenti/MenuDelFilo.kt` | `perSegnalare` |
| Una segnalazione parte cifrata | dati, informativa | `aree/edizioni/Lucchetto.kt` | `CHIAVE_DI_FILO` |
| Con la segnalazione vanno solo le versioni di Filo e di Android, e l'identità anonima | dati, informativa | `aree/edizioni/Coda.kt`, `aree/edizioni/Edizioni.kt` | `Build.VERSION.RELEASE`, `feedbackSubmit` |
| Nessun account: un'identità anonima e casuale | scheda, dati | `aree/ingresso/Servizio.kt` | `accounts:signUp` |
| Le chiavi sono cifrate con la sicurezza del telefono | informativa | `comune/Cifra.kt` | `AndroidKeyStore` |
| I dati si salvano in un file | scheda | `aree/dati/Copia.kt` | `class Contenuto` |
| «Cancella tutto» cancella tutto dal telefono | scheda, informativa | `aree/dati/Cancellazione.kt` | `completa` |
| La copia automatica di Google non prende i dati | informativa | `android/app/src/main/AndroidManifest.xml` | `android:allowBackup="false"` |
| Nemmeno il passaggio a un telefono nuovo | informativa | `android/app/src/main/res/xml/regole_dati.xml` | `device-transfer` |
| L'app chiede quei permessi e nessun altro | permessi | `android/app/src/test/kotlin/red/filo/app/comune/ManifestoTest.kt` | `soloDaFile` |
| Android 8 o più nuovo | scheda | `android/gradle/libs.versions.toml` | `sdkMinimo = "26"` |
| Niente pubblicità e niente servizi di analisi: nessuna libreria di quel tipo | scheda, dati | `android/gradle/libs.versions.toml` | `[libraries]` |

## Ciò che il codice non garantisce

Tre affermazioni valgono per impegni di altri o tuoi, non per una riga di codice:

1. Anthropic non addestra i modelli con le domande, e le tiene al più un mese: lo dicono i suoi termini commerciali.
2. I dati sul server si cancellano su richiesta: lo fai tu quando arriva la mail a `hello@filo.red`.
3. Il posto è gratis e ha un limite settimanale: lo decide il server di Filo.
