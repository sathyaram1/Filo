# Il tasto destro è a icone, e ogni sua azione sta nell'elenco unico

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Una voce nuova entra in `VERBI` (`src/shared/disposizioneIcone.js`) con nome breve, icona, verbo e tasto, e
in `CONTESTI` se è del tasto destro.

- Un verbo, un'icona, un disegno. Lo stesso verbo su più oggetti è un'icona sola, con gli altri nel suo menu.
- Il clic fa quello che dice il nome. Copia è la cosa, Condividi il suo indirizzo.
- Il nome sta nella riga fissa del menu, senza ritardo e senza spostare le icone.
- Scelte alla pari non si nascondono fra le varianti. Un nome o una parola resta scritto (`dato: true`), un
  numero va nel disegno (`posponi5`).
- Un'icona messa a mano resta ferma. L'anteprima disegna sopra la pagina.

**Perché.** Due elenchi danno alla stessa azione due nomi e due disegni.

## Ordine, tasti e anteprima (#2556)

- **L'ordine lo fa l'uso, piano.** I conti sono per (contesto, azione), solo sul computer, mai dall'incognito. Si
  ricalcola al primo uso di un giorno nuovo, mai a menu aperto; due icone si scambiano solo con una differenza netta.
  Griglia e «+» sono una fila sola col confine fermo. Soglie e funzioni: `src/shared/ordineIcone.js`; scrive solo il
  main (`src/main/services/layoutIcone.js`).
- **Ciò che una mano ha messo non si muove.** Lasciare un'icona su un'altra le scambia; sul «+» la mette fra le rare;
  nel vuoto la inserisce. Trascinata, anche a parole dalla chat, resta bloccata (`bloccate` nella disposizione).
  Annullare lo scambio rimette tutte e due, e il blocco com'era (`spostate`).
- **Il menu dell'icona è l'ultimo livello**: varianti, spiegazione (`src/shared/spiegazioniAzioni.js`, una per verbo),
  combinazione, blocca o sblocca, «Altro». Un verbo nuovo vuole la sua spiegazione: la sentinella la chiede. La frase di
  un verbo è vera in tutti i suoi menu; una voce che fa altro ha la sua in `PER_VOCE`. L'icona di un menu proprio di una
  pagina di Filo non si sposta e non si conta: il suo menu lo dice.
- **I tasti si ascoltano in un modo solo** (`src/shared/ascoltoTasti.js`): nel menu e in Preferenze ciò che è scritto
  sulla riga è già scelto, e chi chiude subito non lo perde.
- **Una combinazione vale quanto un tasto destro lì e il clic sull'icona**: passa dalla stessa descrizione del menu, non
  da una strada sua (`src/content/combinazioni.js`, `src/main/combinazioni.js`). Regole, rifiuti e nomi dei tasti in
  `src/shared/combinazioni.js`, per Preferenze, menu dell'icona e chat. Sui siti vince Filo; una sequenza senza
  Ctrl, Alt o Cmd vale solo fuori dai campi.
- **L'anteprima disegna sopra, non tocca la pagina** (`src/content/anteprimaIcona.js`): l'effetto, se no il posto, se no
  niente. Un verbo che leva qualcosa dalla vista entra in `SBIADISCONO`. Il colore sotto lo dà una funzione sola
  (`coloreSotto` in `src/content/pageColor.js`). Chi chiama `apriVoci` passa l'`elemento` di cui parla il menu, sennò
  non c'è niente da sbiadire: la sentinella è `tests/unit/menuPaginaFiloBersaglio.test.mjs`. Si spegne (`menuIcone.anteprima`).
- **Ciò che non si annulla chiede prima**, anche per una cosa sola (una pagina del filo, una voce della Cronologia AI,
  una segnalazione mai partita, i cookie di un sito, «Togli per sempre»). Dove si può, meglio la via del ritorno:
  l'appunto tolto si rimette dalla stessa riga; il timer, lo scaricamento, la riga della memoria e la carta di un mazzo
  dall'avviso.
- Prove: `tests/unit/ordineIcone.test.mjs`, `tests/unit/combinazioni.test.mjs`, `tests/combinazioni.spec.mjs`,
  `tests/menu-dell-icona.spec.mjs`, `tests/menu-icone-pagine-di-filo.spec.mjs`.

## Dove sta

- Elenco e disposizione: `src/shared/disposizioneIcone.js`. Chi costruisce la griglia: `src/content/menuIcons.js`
  (`fila`, `apriVoci`, e il passaggio che porta nella griglia ogni voce scritta rimasta fuori). Chi la disegna:
  `src/content/menu.js` (`costruisciGriglia`), anche nello strato (`src/pages/menu/menu.js` porta i contorni nei suoi
  px e fa Incolla dal main).
- Le azioni di ogni contesto e chi le esegue: `azioniDelContesto` in `src/content/content.js`.
- Grandezza delle icone e colonne: `menuIcone` nelle impostazioni (Preferenze → Avanzate → Tasto destro, e a parole).
- Il tasto destro della barra delle schede (linguetta e «+»), della barra laterale e degli avvisi sta nella finestra
  del menu della shell (`src/main/popup-menu.js`): `{ type: 'griglia' }` in testa alle voci lo fa a icone dall'elenco
  unico, con la riga del nome, le frecce, il tasto singolo e la grandezza e le colonne delle Preferenze (`segui`);
  `info: true` tiene testo una riga di stato, `dato: true` una riga che è un dato (le pagine di Indietro); `subAction`
  è il menu dell'icona. `oggetto` in testa (una chiave di `OGGETTI`, con `di` per il nome dell'elemento) è la riga del
  nome a riposo, come nelle pagine (#2555.7): la sentinella la vuole in ogni chiamante.
- Ogni menu che il main compone sopra una vista è a icone, coi verbi dichiarati (#2555.4): l'avviso del sito
  pericoloso, la pillola dello schermo intero, la proposta dell'email, e dalla shell il file del pannello degli
  scaricamenti. La sentinella vuole la griglia in ogni chiamante di `showPopupMenu`; fuori solo il menu di riserva,
  che dà le azioni del browser quando quello di Filo non parte. Un menu della shell non si disegna nel pannello: la
  finestra del menu sta sopra la pagina. Lì il tasto destro risponde in ogni stato del file, con le azioni dei pulsanti
  della riga (una lista sola, `azioniRiga`) e il nome sensato a file arrivato (#2555.7).
- I valori della dimensione della pagina sono gli scatti di Ctrl +/− (`scatti` in `src/shared/zoomPagina.js`).
- Prove: `tests/menu-a-icone.spec.mjs`, `tests/menu-linguetta-icone.spec.mjs`, `tests/menu-voci-scritte.spec.mjs`.

## Fuori

Il riquadro di sistema della home (ora, rete, volume) non è un menu ma un riquadro con i suoi comandi: resta com'è.
I menu a icone della finestra (linguette, barra laterale, avvisi) non hanno ordine dall'uso, blocco, combinazioni né
anteprima (#2556): sono un altro elenco, composto dal main per una cosa sola alla volta.
