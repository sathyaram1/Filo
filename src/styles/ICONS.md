# Guida di stile — Icone Filo

Questo documento è la fonte di verità per disegnare nuove icone o ridisegnare quelle esistenti. Vale per tutta l'estensione: menu contestuale, sidebar, popup, pagine interne (Home, Cronologia, Opzioni, Feedback).

> **Regola d'oro.** Mai usare emoji. Le icone vivono in [`src/shared/icons.js`](../shared/icons.js) come stringhe SVG e si consumano via `SN_ICONS.<nome>(size)`.

## Filosofia

1. **Semplice e minimale.** Pochi tratti, leggibili a 16-20px, niente decorazioni superflue.
2. **Familiare.** Quando esiste una convenzione consolidata (lente per "cerca", bookmark, ingranaggio, ecc.) la rispettiamo: la familiarità batte la novità.
3. **Fisico quando ha senso.** Se l'azione richiama un oggetto reale (pipetta, aeroplanino di carta, segnalibro), il disegno evoca quell'oggetto. Il "fisico" rende più memorabile dell'astratto.
4. **Mai grigio o colore per ragioni non funzionali.** Il colore deve sempre veicolare informazione (stato attivo, errore, accent del brand). Per default l'icona è monocroma e segue `currentColor`, ereditando dal contesto. L'unico colore "di brand" è `--sn-accent`.

## Regole del disegno (#3131)

1. **L'icona disegna ciò che l'utente direbbe a Filo**, non il meccanismo: «leggi a voce» è una lettera che parla, non un altoparlante; «condividi» è un aeroplanino, non un indirizzo copiato negli appunti.
2. **Due azioni diverse per l'utente hanno due disegni diversi**, in tutto Filo. La stessa azione sotto due nomi può avere lo stesso disegno, scritto come coppia voluta.
3. **Due icone dello stesso menu non si somigliano**: chi le vede accanto non deve doverle confrontare.
4. **Un segno aggiunto ha un significato solo in tutto Filo.** La barra obliqua vuol dire spento, bloccato o nascosto, e nient'altro; la croce al posto di un pezzo vuol dire fermo o tolto.

Le regole 2 e 4 le tiene la sentinella `tests/unit/iconeDisegniUnici.test.mjs` (disegni uguali anche spostati di un'unità; la barra solo sulle icone spente). La 1 e la 3 le controlla la prova alla cieca: `node scripts/prova-icone-alla-cieca.mjs` mostra a un modello solo il disegno e gli chiede cosa farebbe il tasto, poi quali due icone dello stesso menu si scambierebbero.

## Movimento (#3136)

Regole dell'owner, decise provando 114 movimenti uno per uno. Valgono per ogni icona aggiunta da qui in poi. La parte misurabile la tiene `tests/unit/iconeMoto.test.mjs`.

### I tipi

Sono tre, più uno per l'errore. Un'icona può averne più d'uno: il Wi-Fi ha il passaggio fra acceso e spento (la barra) e il movimento mentre si collega (gli archi).

1. **In corso.** L'icona si muove finché dura la cosa che rappresenta, al posto della rotella (Ricarica gira, Salva scende, Detta pulsa, Trascrivi muove le barre e scrive le righe).
2. **Al clic.** Un movimento solo, quando l'utente clicca (Copia diventa una spunta, il coperchio del cestino si alza).
3. **Due stati.** L'icona passa da uno stato all'altro e ci resta (Bluetooth acceso e spento, Riproduci e Pausa).
4. **Errore.** Se l'azione non riesce l'icona si scuote in orizzontale, uguale per tutte, insieme all'avviso. È l'unico scuotimento ammesso.

### Quando si muove

- **In corso finché la cosa dura, anche per ore** (un download lungo, una registrazione). Conta che stia succedendo qualcosa che finirà. Uno stato che non finisce da solo (Bluetooth acceso, schermo intero, sito bloccato, batteria in carica) ha solo il passaggio, e poi sta fermo.
- **In corso solo dove si conosce lo stato vero.** Un posto che non sa se la cosa sta succedendo lascia l'icona ferma: un «in corso» non si finge.
- **Al clic solo se l'icona resta visibile dopo il clic** (barre, pagine, pannelli). Nel menu del tasto destro si vede solo con la prova «resta circa 200 ms» (`menuIcone.chiusura`).
- **Niente movimento al passaggio del mouse.** Al passaggio risponde lo sfondo della cella.
- **Un'icona senza una parte mobile naturale resta ferma.** Una pulsazione generica per dare un movimento a tutte non si aggiunge.

### Come si muove

- **Si muove la parte mobile dell'oggetto disegnato**, come si muoverebbe l'oggetto vero: le lancette girano, le lame si chiudono, il pomello scorre, la matita scrive. L'icona intera non si scuote e non pulsa quando una parte mobile c'è.
- **Le frecce si muovono nel verso che indicano**, con una spinta breve, o strisciano lungo il loro percorso tenendo la forma dell'icona («Ripeti»).
- **Il resto dell'icona sta fermo**, e l'icona non esce dalla sua cella di 24×24.
- **A metà movimento l'icona non diventa un'altra icona.** Il più di «Aggiungi» ruotato di 45 gradi è la croce di «Chiudi»: per questo si allarga e non ruota.
- **Il movimento finisce sul disegno fermo**, o su quello dell'altro stato. Mai uno scatto alla fine.
- **Una coppia di stati è un disegno solo che cambia.** La barra obliqua si disegna quando si spegne e si ritira quando si accende. Se il passaggio porta a un'altra icona che esiste già, finisce esattamente su quella (Traduci finisce su «Originale»).

### Tempi

- Al clic e due stati: sotto mezzo secondo. I pochi più lunghi li ha approvati l'owner a quella durata e stanno per nome nella sentinella; la spunta di «Copia» resta leggibile circa un secondo.
- In corso: un giro dura fra 0,7 e 2 secondi e si ripete finché la cosa dura. Quando finisce, l'icona completa il giro e si ferma.
- **Il movimento non ritarda mai l'azione**: l'azione parte al clic, il movimento la accompagna.
- Le durate stanno in `src/shared/iconeMoto.js`, e i token `icone.corso.durata`, `icone.clic.durata` e `icone.stato.durata` le moltiplicano (Preferenze → Avanzate).

### Si spegne

Il token `icone.movimento` («Movimento delle icone») vale `sistema`, `acceso` o `spento`; con «riduci il movimento» del sistema parte spento. A movimento spento gli stati cambiano di colpo e «in corso» torna alla rotella o al segno che c'era.

### Dove si dichiara

Una volta sola, accanto al disegno, nella tabella `TUTTE` di `src/shared/icons.js`. Barra, menu, pagine e chat la ricevono da lì, e nessun posto si scrive il suo.

```js
broom: [broom, clic('scopa', '*')],              // '*': si muove il disegno intero
trash: [trash, clic('coperchio', 'p p . . .')],  // una parte per elemento, '.' sta fermo
globe: [globe, stato('sito')],                   // la coppia sta in COPPIE
```

- I gesti (`coperchio`, `gira`…) coi loro fotogrammi e le durate stanno in `src/shared/iconeMoto.js` (`SN_MOTO`): uno nuovo si aggiunge lì. Una coppia nuova va in `COPPIE`, con le due chiavi e il tipo di passaggio.
- **Al clic e due stati non chiedono niente a chi mostra l'icona**: il motore guarda i clic, e i disegni sostituiti dentro lo stesso bottone. Per questo un bottone che cambia stato cambia solo il suo `innerHTML`: rifatto da capo, il passaggio non si vede.
- **In corso lo dice chi conosce lo stato**: `SN_MOTO.inCorso(bottone, vero)`, o l'attributo `data-in-corso` nel markup. Dove c'era una rotella si usa `SN_MOTO.alPosto`, che a movimento spento la rimette.
- **Dentro una radice shadow** il motore non guarda da sé: `SN_MOTO.guarda(radice)`.
- **La prova alla cieca giudica l'icona ferma**: il movimento non può essere ciò che la rende comprensibile.

### Per un'icona nuova

Le domande, in quest'ordine:

1. Rappresenta una cosa che dura secondi? Allora «in corso».
2. Resta visibile dopo il clic? Allora «al clic».
3. Ha un'altra icona che è il suo stato opposto? Allora «due stati», nella stessa coppia.
4. Ha una parte mobile? È quella che si muove.

Se tutte le risposte sono no, dichiara «ferma».

## Parametri tecnici (famiglia)

Tutte le icone funzionali condividono questi parametri.

| Parametro | Valore |
|---|---|
| Griglia | `viewBox="0 0 24 24"` |
| Disegno utile | entro ~20×20 (margine di sicurezza 2px per lato) |
| Tratto | `stroke-width="1.75"` |
| Terminazioni | `stroke-linecap="round" stroke-linejoin="round"` |
| Raggio angoli interni | 2 |
| Stile | outline puro: `fill="none"`, mai riempimenti |
| Colore | `stroke="currentColor"` (eredita) |

Dimensioni di render correnti (impostate da chi consuma l'icona):

- 16px → cronologia incolla, badge inline
- 18px → fila del menu contestuale e griglia «Altro…»
- 20px → default della libreria, per quando non viene specificato

## API della libreria

```js
// src/shared/icons.js espone:
self.SN_ICONS = {
  filoLogo: (size) => '<svg>…</svg>',
  zoom:     (size) => '<svg>…</svg>',
  // …
};
self.SN_ICONS_UTIL = { isSvgIcon, wrap, moto, COPPIE }; // moto(chiave): 'ferma' o { corso, clic, stato }
```

- Ogni entry è una **funzione** `(size) => string`. Il consumer può quindi chiedere taglie diverse senza ricreare il wrapper.
- L'output è **stringa**. I consumer la iniettano via `innerHTML` o helper centralizzati (`setIconContent` in `src/content/menu.js`). È sicuro: l'input non viene mai dall'utente.
- `isSvgIcon(s)` è la heuristica usata dal menu per decidere fra SVG (innerHTML) e glifo testuale residuo (textContent).

## Aggiungere un'icona nuova

1. Decidi il nome semantico (camelCase, es. `pinTab`, non `pin_tab` né `tab-pin`).
2. Disegna entro 24×24 rispettando i parametri sopra. Lascia 2px di margine.
3. Aggiungi il disegno in `src/shared/icons.js` e la sua riga nella tabella `TUTTE`, col movimento o fra le `ferme` (le domande stanno in § Movimento).
4. Documentala in fondo a questo file nella sezione **Registro** con una riga "nome — descrizione concettuale".
5. Mai aggiungere una nuova icona "per provare" senza che sia richiesta da una azione reale.

## Errori da evitare

- ❌ Tratti di spessori diversi nella stessa icona (rompe la famiglia).
- ❌ `stroke-linecap="butt"`/`square` (rompe lo stile round).
- ❌ Riempimenti pieni "decorativi" (rompe l'outline puro).
- ❌ Disegnare a 16×16 e poi scalare: parti SEMPRE da 24×24.
- ❌ Usare `<text>` con font di sistema per icone "veloci": la libreria deve essere autosufficiente e indipendente dal font dell'host. Eccezione: glifi linguistici non rappresentabili visivamente (es. `traduzione` con `文` e `A`, dove tipograficamente l'oggetto È il glifo) — in quel caso disegna **anche quei caratteri come path**, non come `<text>`.
- ❌ Dipendere dal tema: l'icona è monocroma e usa `currentColor`. Il contesto decide il colore.

## Registro delle icone esistenti

> Concetto, non descrizione del path. Se il disegno cambia ma il concetto resta, questa tabella non si tocca.

| Nome | Concetto |
|---|---|
| `filoLogo` | Una "f" corsiva con asola alta e traversa: il logo di Filo |
| `zoom` | 4 frecce diagonali che puntano verso gli angoli (espandi a schermo intero) |
| `screenshot` | Cerchio centrale circondato da 4 angoli a L (mirino di cattura) |
| `image` | Cornice rettangolare con sole in alto a sinistra e profilo di montagne (quadro paesaggio) |
| `saveForLater` | Segnalibro classico con punta a V in basso |
| `share` | Aeroplanino di carta in volo |
| `translate` | Glifo 文 in alto a sinistra, freccia diagonale, lettera A in basso a destra |
| `showOriginal` | Variante inversa di `translate`: A → 文 (usata quando una traduzione è già attiva) |
| `back` | Freccia orizzontale verso sinistra con corpo pieno |
| `forward` | Freccia orizzontale verso destra con corpo pieno |
| `reload` | Doppio arco circolare con due frecce contrapposte (ricarica) |
| `close` | Croce X centrata |
| `options` | Ingranaggio a 8 denti con foro centrale |
| `colorPicker` | Contagocce: pompetta in alto, punta in basso. Solo «Contagocce»: Preferenze è l'ingranaggio |
| `incognito` | Cappello in alto e occhiali staccati sotto: finestra incognito |
| `readAloud` | Una «A» con le onde della voce: leggi a voce (l'altoparlante è il volume) |
| `stopReading` | La stessa «A» con la croce al posto delle onde: ferma la lettura |
| `transcribe` | Tre barre del suono e tre righe di testo: trascrivi |
| `reopen` | Una finestra con la freccia che torna: riapri |
| `credits` | Due monete, la prima con l'«1»: uso di Filo, chiave e conto |
| `run` | Finestra con ">_": esegui un comando |
| `plus` | Croce simmetrica (nuova scheda) |
| `minimize` | Singola linea orizzontale in basso (minimizza finestra) |
| `maximize` | Quadrato vuoto (massimizza finestra) |
| `restore` | Due quadrati sovrapposti (ripristina da massimizzata) |
| `home` | Tetto a triangolo sopra corpo casa |
| `openForLater` | Alias di `filoLogo` — "Salvati per dopo" mostra il logo |
| `openTab` | Finestra con freccia che esce dall'angolo: Filo apre una scheda |
| `folder` | Cartella con linguetta: apre un file |
| `timer` | Cronometro con pulsante in alto e lancetta |
| `alarm` | Sveglia con due campanelle e piedini |
| `alarmOff` | La stessa sveglia con una X al posto delle lancette (tolta) |
| `alarmShift` | Orologio con freccia ad arco sopra (spostata) |
| `posponi5`, `posponi10` | Giro in avanti coi minuti dentro: posponi di 5, di 10 minuti |
| `pin` | Puntina da disegno: una lezione fissata nella memoria |
| `searchWeb` | Lente con un globo dentro: cerca sul web |
| `checklist` | Tre righe con spunte: l'intervista di benvenuto |
| `clipboard` | Cartellina con molletta e righe: il manifesto delle capacità |
| `readDocument` | Foglio con angolo piegato e lente in basso a destra: legge un documento |
| `calendar` | Calendario con anelli e "+" nel foglio: evento creato |
| `broom` | Scopa: pulisce le schede |
| `archive` | Scatola d'archivio col coperchio e la maniglia: archivia |
| `trash` | Cestino con coperchio: elimina definitivamente |
| `eraser` | Gomma da cancellare: cancella la memoria |
| `palette` | Rullo da imbianchino: estetica, l'aspetto di Filo |
| `terminal` | Un riquadro col puntatore sopra: ispeziona la pagina |
| `globe` | Globo con equatore e meridiano: scheda da un altro paese |
| `globeOff` | Globo barrato: connessione diretta |
| `globePinned` | Globo con segnalibro nell'angolo: regola "sempre da un altro paese" |
| `battery` | Pila con il polo a destra; con un livello (0-100) la carica è una barra dentro il corpo |
| `batteryCharging` | La stessa pila con un fulmine dentro: in carica |
| `batteryPlugged` | La stessa pila con una spina dentro: alla corrente ma ferma (piena o al limite di carica) |
| `wifi` | Tre archi e un punto: collegato al Wi-Fi |
| `wifiOff` | Gli stessi archi barrati: nessuna rete |
| `ethernet` | Presa di rete vista di fronte, coi contatti: collegato via cavo |
| `bluetooth` | La runa del Bluetooth: acceso |
| `bluetoothOff` | La runa barrata: Bluetooth spento |
| `volume` | Altoparlante a cono con due onde: il volume del computer |
| `volumeMute` | Lo stesso altoparlante con una croce al posto delle onde: muto |
| `volumeLivello(size, livello)` | Lo stesso altoparlante con una colonna piena fino al livello (0-100): porta il volume lì |
| `dispInEar`, `dispCuffie`, `dispCassaPiccola`, `dispCassaGrande`, `dispHifi`, `dispTelefono`, `dispTablet`, `dispComputer`, `dispAuto`, `dispOrologio`, `dispTastiera`, `dispMouse`, `dispController`, `dispAltro` | La serie dei dispositivi Bluetooth nel riquadro della home (#2395): cuffiette, cuffie, cassa piccola e grande, impianto, telefono, tablet, portatile, auto, orologio, tastiera, mouse, controller; «altro» è la runa |
| `reteCasa`, `reteUfficio`, `reteHotspot`, `retePubblico`, `reteViaggio`, `reteAltro` | La serie delle reti Wi-Fi nell'app Wi-Fi della home (#2400): casa, palazzo d'uffici, telefono che trasmette, tazza di un locale, treno visto di fronte; «altro» sono gli archi del Wi-Fi |
| `reteSegnale(size, tacche)` | Gli archi del Wi-Fi con quelli che il segnale non raggiunge velati: la forza di una rete, da 1 a 4 |
| `windowFrame` | Cornice con barra del titolo e due pallini: comando della finestra |
| `desktopIcons` | Schermo col piede e piccole icone in fila: le icone del desktop messe in ordine |
| `brush` | Pennello: stile della pagina |
| `undo` | Freccia che torna indietro: ripristina |
| `mailOpen` | Busta aperta: posta letta (prevista) |
| `mailSend` | Busta con freccia: posta inviata (prevista) |
| `readPage` | Finestra con righe di testo: legge la pagina aperta (prevista) |
| `click` | Freccia del puntatore: clicca nella pagina (prevista) |
| `typeText` | Casella con cursore: scrive in un campo (prevista) |
| `testoGrezzo` | Due parentesi angolari: mostra il testo com'è scritto nel file (lettore) |
| `pencil` | Matita: modifica un file (prevista) |
| `fileNew` | Foglio con "+": crea un file (prevista) |
| `attach` | Graffetta: allega (prevista) |
| `camera` | Macchina fotografica: foto/telecamera (prevista) |
| `mic` | Microfono: ascolta (prevista) |
| `memory` | Cervello a due lobi: la memoria di Filo (prevista) |
| `copy` | Due fogli sovrapposti: copia (prevista) |
| `bold` | La «B» a due pance: grassetto (fila del tasto destro) |
| `italic` | La «I» inclinata fra due traversine: corsivo |
| `underline` | La «U» sopra una riga: sottolineato |
| `strike` | La «S» tagliata da una riga: barrato |
| `link` | Due anelli di catena: collegamento |
| `highlight` | Evidenziatore inclinato col segno che lascia: evidenzia |
| `cut` | Forbici coi manici a sinistra e le lame a circa 70 gradi verso destra: taglia |
| `play` | Triangolo che punta a destra: riproduci (fila su un filmato) |
| `pause` | Due sbarre verticali: pausa |
| `pip` | Schermo con la finestrella nell'angolo: finestra mobile |
| `bell` | Campanella: promemoria/notifica (prevista) |
| `repeat` | Due frecce a ciclo: automazione ricorrente (prevista) |
| `question` | Cerchio con "?": Filo chiede all'utente (prevista) |
| `tabs` | Finestra con due linguette: le schede aperte (prevista) |
| `location` | Goccia del segnaposto: posizione (prevista) |
| `list` | Elenco puntato: piano di lavoro (prevista) |
| `sparkles` | Due scintille: genera (prevista) |
| `reasoning` | Nuvola di pensiero: sta ragionando (stato) |
| `check` | Spunta: fatto (stato) |
| `warning` | Triangolo con "!": avviso (stato) |
| `blocked` | Cerchio barrato: bloccato (stato) |
| `osserva` | Occhio con tre raggi sopra: Filo di guardia su una scheda, che fa da solo quello che ci arriva |
| `chip` | Processore con due piedini per lato: la pagina Modelli |
| `colonne` | Tre colonne di altezza diversa, come una lavagna di lavoro: la pagina Gestione |
| `correttore` | "A" con la spunta: la correzione del testo |
| `righeTesto` | Quattro righe di testo, l'ultima corta: un file di testo |
| `tabella` | Griglia di celle: un foglio di calcolo |
| `musica` | Due note legate: un file audio |
| `codice` | Parentesi angolari con la barra: un file di codice |
| `pdf` | Il ricciolo che tutti associano al PDF: un file PDF |
| `filmato` | Riquadro col triangolo: un file video |
| `foglioVuoto` | Foglio con l'angolo piegato, senza niente scritto: un file di tipo sconosciuto |

### Icone delle azioni dell'agente

La corrispondenza azione → icona (`NAVIGA` → `openTab`, …) vive in
`src/shared/actionIcons.js` (`SN_ACTION_ICONS.svg(type, size)`): l'icona di
un'azione sta in un posto solo, e una sentinella (`tests/unit/actionIcons.test.mjs`)
diventa rossa se un'azione registrata in `actionLevels.js` resta senza icona.
Le icone marcate "prevista" sono disegnate per poteri che l'agente non ha
ancora: quando l'azione nasce, si sposta da `PREVISTE` ad `AZIONI` col nome vero.

## Note operative

- L'overflow del menu (`▸`) e gli arrow di sotto-menu (`▾`, `▸`) sono volutamente lasciati come glifi unicode: sono indicatori di affordance UI, non icone semantiche. Cambiarli in SVG appesantirebbe senza beneficio.
- Le icone dell'app (`assets/icons/icon-*.png` e `icon.ico`: finestra, barra di sistema, installatore, linguette delle pagine interne) sono indipendenti da questa libreria: sono il logo a colori, la f cucita su un bottone, e nascono dai due SVG `assets/icons/filo-logo.svg` e `filo-logo-piccolo.svg` con `node scripts/rigenera-icone.mjs`. `SN_ICONS.filoLogo` resta la f di linea, monocroma: il bottone a colori nell'interfaccia non regge, e il suo rosso non è un colore dell'interfaccia.
- Il file `src/shared/icons.js` è caricato dal manifest sia nei content script sia (se ne avranno bisogno) nelle pagine interne: aggiungere `<script src="../../shared/icons.js"></script>` nell'HTML prima del bootstrap.

## Quando un'icona NON va aggiunta alla libreria

- È usata in un solo posto come decorazione una tantum (es. illustrazione di onboarding) → resta inline.
- È un grafo/forma dinamica generata da dati (es. sparkline) → vive col suo componente.
- È fornita dal browser/SO (favicon, emoji nativo nei contenuti dell'utente) → non è "nostra".

---

_Manutentore implicito: chi tocca un'icona aggiorna anche questa pagina._
