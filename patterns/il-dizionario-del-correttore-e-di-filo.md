# Il dizionario del correttore è di Filo

[← Tutti i pattern](../PATTERNS.md)

Quali parole sono sbagliate lo dice il dizionario di Filo (Hunspell in WebAssembly, `src/main/services/dizionarioDiFilo.js`),
mai `webFrame.isWordMisspelled` né `getWordSuggestions`. Le pagine lo chiedono con `SN_DIZIONARIO`
(`src/preload/dizionario.js`), e il browser risponde solo finché quello di Filo non è pronto.

Il motore (`dizionarioMotore.js`) gira in un thread del processo principale, mai nel processo stesso: caricare
italiano e inglese tiene la CPU per oltre un decimo di secondo, e una domanda di ventimila parole altrettanto. Fermo il
processo principale, si fermano anche i clic e i tasti di tutte le schede (#1612, l'ha visto la prova dei 5.000 link
di `tests/safebrowse-link-prima-del-clic.spec.mjs`). La pagina chiede sincrona e aspetta il thread; il principale
risponde quando il thread ha risposto. Se il thread non parte, il motore si carica nel processo, come ripiego.

Il perché (#1585). Su Windows Chromium controlla l'ortografia in due posti: le lingue che il sistema ha installate le
controlla il correttore di Windows, nel processo del browser; le altre Hunspell, nella pagina. `isWordMisspelled`
interroga solo la parte della pagina, e una lingua lasciata al sistema lì è «spenta»: con nessuna lingua accesa la
risposta è «giusta» per ogni parola. Su un Windows italiano l'italiano è del sistema, quindi i candidati del correttore
(#1446) non nascevano mai, e col modello spento non c'era nessun segno. Su un Windows inglese col solo italiano di
Hunspell nella pagina, ogni parola inglese nasceva sbagliata. Non c'è un'opzione per spegnere il correttore di
Windows (Chromium la tiene solo per le sue prove), e il menu nativo intanto funziona: il guasto si vede solo dove Filo
chiede alla pagina. Su Mac la pagina chiede al correttore del sistema parola per parola, con un dizionario diverso da
quello degli altri sistemi e che nessuna prova può guardare: anche lì vale quello di Filo.

Le sorgenti sono le stesse ovunque: l'italiano da `assets/dizionari/sorgenti` (Latin-9 con CRLF, convertito al
caricamento, più il delta che Chromium aggiunge al suo `.bdic`), l'inglese dai pacchetti `dictionary-en` e
`dictionary-en-gb`. Le lingue di serie le sceglie `spellLanguages.js` come per il browser: l'italiano sempre, l'inglese
se è la lingua del sistema. L'inglese però si carica sempre (#2756). Una parola è sbagliata se nessuna lingua caricata
la conosce: «feature» in una frase italiana è un prestito, non un errore. La lingua conta per le proposte e per il
modello: la pagina la riconosce per frase (`lingueDelTesto` in `src/content/correttoreRegole.js`; #2756.2: in una
riga italiana e inglese, «andatto» riceveva «mandatory») dalle parole grammaticali della frase, poi da quelle della
riga, poi dal dizionario chiesto lingua per lingua (le risposte brevi: «great video! loved the ending»), poi
dal testo intero e dalla lingua dichiarata dalla pagina; le lingue di serie valgono quando niente lo dice. La calcola un
posto solo (`lingueDelCampo` in `src/content/spellcheck.js`) per dizionario, menu, modello e ciò che Filo impara. Una
correzione che è una parola di un'altra lingua non si propone (`nellaSuaLingua`), salvo il refuso di un prestito a una
o due lettere («selfei» → «selfie»). Le risposte del browser, che risponde finché quello di Filo non è pronto e non sa
le lingue, non si ricordano. Prove:
`tests/unit/correttoreLingua.test.mjs`, `tests/correttore-lingua.spec.mjs`. I limiti di parola sono quelli di Chromium
(64 byte per il controllo, 24 per le proposte, al più cinque proposte alternate fra le lingue).

Il correttore chiede le parole nuove di un testo in un viaggio solo (`pareriDelTesto` in `src/content/spellcheck.js`):
con una domanda sincrona per parola, il primo ingresso in un campo lungo fermerebbe la pagina per centinaia di viaggi.

Una parola col punto attaccato (`stnaco.no`, `amazon.it`) è un indirizzo o uno spazio dimenticato (#1690.1). Lo dice
`src/main/services/puntoAttaccato.js`, nel main perché servono dizionario, siti più visitati e Public Suffix List: è uno
spazio dimenticato se la fine è una parola della lingua della frase (fra i domini veri solo quelle grammaticali: «no»,
«ma», «la») e l'inizio è giusto o a un tasto da una parola vera. «it» conta solo in inglese. Un campione dell'elenco dei
siti, letto come se non fosse in elenco, sbaglia l'1% delle volte; coi siti in elenco mai. Il segno sbagliato su un sito
sconosciuto è sbiadito, e il modello lo toglie. Ogni parola nuova costa circa 20 ms, una volta per pagina.
Prove: `tests/unit/puntoAttaccato.test.mjs`.

Prove: `tests/unit/dizionarioDiFilo.test.mjs` (gira anche nel lavoro Windows della suite) e, con il browser lasciato
senza lingue come su Windows, `tests/correttore-dizionari.spec.mjs`. Per Mac nessuna prova lo dice senza una macchina
vera.
