# Portare Filo nel Play Store, passo per passo

I passi sono in ordine: ognuno dice cosa aprire, cosa incollare e da quale file. I file senza percorso stanno in questa
cartella, `android/play/`. Nomi e regole della Console sono quelli del 30 dicembre 2026; dalla macchina che ha preparato
tutto questo le pagine di aiuto di Google erano chiuse, quindi dove la Console dice altro **vale la Console**.

## 1. Prima di aprire l'account

1. **Completa l'informativa.** Apri `transparency/privacy-completa.md`, cerca «Chi risponde di questi dati» e al posto di
   «Io, Sathya» scrivi il tuo **nome legale** e il tuo **indirizzo**. Poi lancia `npm run transparency`.
2. **Pubblicala.** Aggiungi `-- --site-out "<cartella del sito>"` al comando e pubblica il sito. Apri
   <https://filo.red/transparency/privacy-completa.html#filo-sul-telefono> dal telefono: deve comparire «Filo sul telefono».
   Se la pagina non si apre, Google rifiuta l'app.
3. **Prepara un invito per chi controlla l'app.** In Filo: Gestione, «Inviti e utenti». Alza «Persone per link» a 20, premi
   «Genera» con 1 e tieni il codice: serve al passo 5. Poi rimetti «Persone per link» com'era.

## 2. L'account

1. Apri <https://play.google.com/console/signup>. Costa 25 dollari, una volta sola.
2. Scegli fra personale e organizzazione. **Personale**: prima di pubblicare servono 12 persone che provano l'app per 14
   giorni di fila (passo 7). **Organizzazione**: niente prova obbligatoria, ma serve un numero D-U-N-S.
3. Google verifica documento e indirizzo. Nome e, in certi casi, indirizzo si vedono nella pagina dell'app.
4. Alla domanda se sei un commerciante secondo le regole europee, rispondi per com'è la tua attività: solo tu lo sai.

## 3. Costruire il pacchetto

Sul tuo PC serve [Android Studio](https://developer.android.com/studio), che porta con sé Java. Da PowerShell, nella cartella di Filo:

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
npm run android:prepara
npm run android:costruisci -- play 1
```

Il numero in fondo è la versione: **ogni caricamento ne vuole uno più alto** (2, 3, 4…). Il pacchetto esce in
`android/app/build/play/outputs/bundle/release/app-release.aab`.

## 4. Firmarlo

Google tiene la chiave vera dell'app («Play App Signing»). A te serve una chiave **di caricamento**, che si crea una volta:

```powershell
& "$env:JAVA_HOME\bin\keytool" -genkeypair -v -keystore "$HOME\filo-caricamento.jks" -alias caricamento -keyalg RSA -keysize 4096 -validity 10000
```

Tieni il file `filo-caricamento.jks` e la password fuori dalla cartella di Filo, che è pubblica, e fanne una copia. Poi, a ogni versione:

```powershell
& "$env:JAVA_HOME\bin\jarsigner" -keystore "$HOME\filo-caricamento.jks" android\app\build\play\outputs\bundle\release\app-release.aab caricamento
```

La chiave della versione scaricata dal sito è un'altra, e non serve qui. **Chi ha già Filo dal sito** non può passare a quella
del Play Store senza disinstallare: prima salva i dati in un file dalla pagina di Filo, poi li rimette.

## 5. Creare l'app e rispondere alle domande

In <https://play.google.com/console> premi **Crea app**: nome da `it/nome.txt`, lingua italiano, app, gratuita.

Poi **Norme e programmi > Contenuti dell'app**, un riquadro per volta. Le risposte sono tutte in `dati.md`:

1. Norme sulla privacy, annunci, ID pubblicità, notizie, app governativa, funzioni finanziarie, salute: «Il resto della pagina».
2. Accesso all'app: le istruzioni in fondo a `dati.md`, col codice del passo 1 al posto di `XXXX-XXXX`.
3. Classificazione dei contenuti.
4. Pubblico di destinazione: solo 18 anni e oltre.
5. Sicurezza dei dati, riga per riga.

## 6. La pagina dell'app

**Crescita > Presenza sullo Store > Scheda dello Store principale**:

| Campo | Italiano | Inglese (Aggiungi traduzione) |
|---|---|---|
| Nome dell'app | `it/nome.txt` | `en/nome.txt` |
| Descrizione breve | `it/breve.txt` | `en/breve.txt` |
| Descrizione completa | `it/lunga.txt` | `en/lunga.txt` |
| Icona | `immagini/icona-512.png` | la stessa |
| Immagine in evidenza | `immagini/grafica-1024x500.png` | la stessa |
| Schermate del telefono | da `immagini/schermata-1.png` a `immagini/schermata-8.png`, in ordine | le stesse: l'app è in italiano |

In **Impostazioni dello Store**: categoria «Personalizzazione», email `hello@filo.red`, sito <https://filo.red>.

## 7. La prova e la pubblicazione

1. **Test e release > Test > Test chiuso**: crea una release, carica il pacchetto firmato e incolla `it/novita.txt` e `en/novita.txt`.
   Accetta «Play App Signing» quando lo propone.
2. Se la Console apre un modulo su un permesso, il testo è in `permessi.md`, sotto «Testi da incollare», in inglese. Se chiede un
   video, `copione.md` dice cosa riprendere in 30 secondi.
3. Con un account personale aggiungi almeno 12 email, manda a tutti il link e aspetta 14 giorni di fila. Poi la Console apre
   **Richiedi l'accesso alla produzione**.
4. **Test e release > Produzione**: crea la release con lo stesso pacchetto, scegli i paesi e manda in revisione.

## 8. Date da ricordare

| Quando | Cosa |
|---|---|
| 27 gennaio 2027 | Chi legge la rubrica deve compilare un modulo: il testo è in `permessi.md`, `READ_CONTACTS` |
| Ogni agosto | Google alza la versione di Android minima da dichiarare. Filo dichiara già l'ultima (37; oggi basta 36) |

## A ogni versione nuova

1. Scrivi le novità in `it/novita.txt` e `en/novita.txt` (500 caratteri al massimo).
2. Se è cambiata una schermata: `npm run android:immagini -- play` rifà le otto immagini e la grafica.
3. Se è cambiato cosa Filo legge o manda: `garanzie.md` dice quali frasi ricontrollare.
4. Rifai i passi 3, 4 e 7, col numero successivo.
