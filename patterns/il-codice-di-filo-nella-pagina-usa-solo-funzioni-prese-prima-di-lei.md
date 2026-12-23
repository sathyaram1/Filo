# Il codice di Filo nella pagina usa solo funzioni prese prima di lei

[← Tutti i pattern](../PATTERNS.md)

Ciò che Filo mette nel mondo della pagina (la guardia anti-fingerprint, la sonda del menu del sito, i preamboli dei
riquadri) gira accanto agli script del sito, che possono riscrivere qualunque cosa: `Function.prototype.apply` e `call`,
i metodi di `Map`, `WeakMap`, `Set`, `RegExp.prototype.exec`, i getter dei prototipi, `Promise.prototype.then`, perfino
`Object.prototype` con dei getter. Ogni chiamata che Filo fa a una di quelle versioni è una chiamata che un browser
normale non fa: il sito riconosce Filo (#1439), e se la sua versione si comporta diversamente rompe Filo o i propri
ascoltatori, o spegne una protezione (#1280).

## La regola

- Ogni funzione si prende all'avvio, prima degli script della pagina, e si chiama con `Reflect.apply` preso anche lui
  all'avvio: `R(mapGet, m, [k])`, mai `m.get(k)`; i getter dai descrittori (`gOPD(P, 'nodeType').get`).
- Gli oggetti che Filo passa a un nativo o legge lui nascono senza prototipo (`{ __proto__: null, … }`): un dizionario
  di opzioni con `Object.prototype` dietro farebbe scattare i getter della pagina.
- Ciò che la pagina passa (le opzioni di `addEventListener`, l'indirizzo di `window.open`) si legge e si converte una
  volta sola, nell'ordine del browser, e al nativo va la copia: due letture le vede un getter della pagina.
- Niente espressioni regolari col metodo (`re.test`): `test`, `split`, `replace` passano da `exec` della pagina. Si
  chiama l'`exec` preso all'avvio.
- Un sostituto è travestito (`sembraNativa.js`): nome, lunghezza, niente `prototype`, testo nativo da `toString`, la
  traccia di un errore senza righe di Filo; un costruttore sostituito (`VideoFrame`) ha `prototype` e `constructor`
  incrociati come il nativo, e il suo errore senza la premessa «Failed to construct» che `Reflect.construct` aggiunge.

## Il rumore è un punto fisso

Il rumore anti-fingerprint dipende da seme, posizione e valore, e applicato due volte dà lo stesso risultato: ogni
valore va al rappresentante della sua coppia (pixel) o del suo blocco di 16 float vicini (audio), coppie e blocchi
scalati dal seme. Così rileggere ciò che si è riscritto non lo annulla, un colore noto non rivela il rumore degli altri,
e ogni strada che porta i pixel di un canvas in un altro canvas letto dalla guardia (bitmap, flusso video) dà lo stesso
rumore della lettura diretta senza bisogno di seguirla.

## I worker

Nessun preload entra in un worker. Il main aggancia il debugger di ogni scheda dei siti
(`services/fingerprintWorker.js`) con `Target.setAutoAttach` e `waitForDebuggerOnStart`: un worker dedicato, anche
annidato, si ferma alla partenza, riceve la guardia col seme della pagina e riparte. Il worker riparte SEMPRE, anche se
la guardia non entra. Conseguenza per chi scrive codice nuovo: il debugger di una scheda è già agganciato, si usa quello
(`if (!wc.debugger.isAttached()) wc.debugger.attach(…)`), non se ne aggancia un altro.

Limiti dichiarati: i worker condivisi e i service worker non arrivano dal debugger di una scheda; una finestra aperta
dalla pagina con un indirizzo web si protegge col suo preload quando carica, non prima (toccata prima lo perderebbe).

Prove: `tests/fingerprint-strade.spec.mjs`, `tests/fingerprint-rumore.spec.mjs`, `tests/menu-del-sito-sonda.spec.mjs`.
