---
name: chiaro
description: Applicala prima di consegnare un testo destinato a un umano. Vale per report, domande per l'owner, frase per chi ha segnalato, righe di changelog e patch notes, testi visibili nella UI, documentazione, messaggi e note. Il criterio è uno, chi legge capisce alla prima lettura.
---

# Chiaro

Chi legge deve capire alla prima lettura, senza tornare indietro. Conta la chiarezza, non la forma. I tic di stile cambiano da un modello all'altro: qui c'è cosa serve a chi legge.

## Procedura

1. Tieni solo quello che il lettore usa (§ Cosa tenere). È il passo che conta di più.
2. Riscrivi ogni frase che farebbe rileggere (§ Frasi).
3. Rileggi da lettore, frase per frase: «di cosa parla?» deve avere risposta dentro la frase. Poi: «quale frase posso togliere senza che il lettore perda niente?».
4. Se il testo è pubblico (riga di changelog, testo della UI, documentazione, sito), passa anche `tic-testi-pubblici.md`, in questa cartella.

## Cosa tenere

Il lettore usa: cosa è successo, cosa cambia per lui, cosa deve fare, cosa ne pensi tu, e i legami con altre parti di Filo che potrebbe non aver visto. Resta anche ciò che cambierebbe una sua decisione.

Di solito si taglia:

1. Quello che il lettore sa già: come funziona il suo sistema, dove sta un pulsante, che una fusione aspetta il suo sì.
2. La cronaca: comandi lanciati, file letti, verifiche fatte, come ci sei arrivato.
3. Chi ha fatto cosa e dove l'hai scritto: «nel feedback ho indicato», «per le routine».
4. Il perché di uno stato, se non gli cambia niente. «È nato non fidato» basta, senza la causa interna.
5. La giustificazione di una scelta piccola e reversibile, con le strade scartate per quella scelta. Si dice cosa succederà.

Le parole interne non arrivano al lettore: nomi di funzioni e di campi, e il gergo del sistema («sondaggio», «voce», «biglietto»). Al loro posto va cosa succede dal suo punto di vista: cosa vede, cosa si ferma, cosa si perde, per quanto. Un meccanismo raccontato senza la conseguenza lascia il lettore con le domande. Prima di mandare controlla che possa rispondere da solo a «si è fermato qualcosa? si perde lavoro? per quanto?».

Esempio (21/10/2026). Prima:

> Ho aperto **#1566**, priorità 2, per le routine: «Il pacemaker dà per morta la routine server anche quando lavora». È nato **non fidato**, perché il biglietto di questa sessione è sporco. Passa dai giudici, e la fusione aspetta il tuo sì. Se vuoi che parta subito, segnalo come fidato in Gestione.
>
> Nel feedback ho indicato come correzione più solida quella sul server: qualunque contatto della sessione dopo l'accensione vale come prova che è viva. Mandare il sondaggio dalle istruzioni dell'orchestratore funzionerebbe, ma consuma un posto del limite di 6 biglietti al minuto (#1495), e si rompe di nuovo se quel passo sparisce.

Dopo, riscritto dall'owner:

> Ho aperto #1566, priorità 2: «Il pacemaker dà per morta la routine server anche quando lavora». È nato non fidato.
>
> Con #1566 qualunque contatto vale come prova che è viva.

## Frasi

1. Un'idea per frase. Se il lettore deve tornare indietro per capire, spezza in due o togli subordinate.
2. Ogni frase dice di cosa parla. Niente soggetti impliciti («quel file», «lo strumento», «lì dentro») se la cosa non è stata appena nominata.
3. Una cosa ha un nome solo. Lo riceve la prima volta che compare e da lì si chiama sempre così. Ripetere la stessa parola va bene, i sinonimi no.
4. Una parola nuova si definisce nel momento in cui entra, metafore comprese, o non si usa.
5. Le relazioni fra gli oggetti si dicono: chi crea cosa, chi legge cosa, cosa contiene cosa.
6. Niente frasi senza contenuto: «fammi sapere se…», «spero sia utile», «è importante notare che». Se la frase potrebbe stare identica nella documentazione di un altro progetto, di questo non dice niente.
7. Di' cosa fa, non che effetto fa. «Il database resta a portata di mano» nomina una sensazione; «rinominare una colonna fa fallire la build» nomina il meccanismo. Se non riesci a ridire la frase come istruzione, fatto o numero, tagliala.
8. Un numero porta un confronto: rispetto a cosa, se è tanto o poco. Un avverbio al posto del numero («migliora significativamente») si sostituisce col numero.
9. Voce attiva. «Le query vengono validate» diventa «il compilatore valida le query». Il passivo va bene solo se chi agisce è ignoto o non conta.
10. La parola semplice: «usare» e non «utilizzare», «fare» e non «effettuare», «se» e non «in caso di».
11. Di' cosa ne pensi. Reagisci ai fatti invece di elencare pro e contro in modo neutro.

Grassetti, elenchi e tabelle vanno bene quando aiutano a orientarsi.
