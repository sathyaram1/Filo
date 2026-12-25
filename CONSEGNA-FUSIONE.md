# Consegna di `claude/velocita-fusione`

Questo file e `REGISTRO-VELOCITA.md` stanno solo sul ramo `claude/velocita-registro` e non arrivano su main.
Il ramo contiene tutto il lavoro di #3636 (`velocita-unione` e `velocita-download`), che non va più fuso a parte.
Non serve un lavoro server. Le righe di novità stanno già in `patchNotes.js`.

## Segnalazione

Titolo: Filo più veloce e più leggero

Testo: Con venti schede aperte Filo ci metteva quasi due secondi ad aprirsi, mezzo secondo per una scheda nuova o una sua pagina, e teneva 4 GB di memoria. Il ramo claude/velocita-fusione porta l'avvio sotto il secondo, le pagine intorno a due decimi e la memoria a circa 1,4 GB. Contiene anche il lavoro di #3636.

## Frase per chi ha segnalato

Filo si apre in meno di un secondo, le sue pagine compaiono subito e con tante schede aperte occupa circa un terzo della memoria di prima.

## Report

Filo è più veloce e più leggero, misurato su Windows con venti schede contro la versione di main del 24/12.

Tre cose da sapere:

1. Le schede che non guardi da mezz'ora si mettono a riposo. Quando ci torni passano circa 0,15 secondi, prima era immediato. Si cambia o si spegne in Preferenze, avanzate, Schede ferme.
2. Gestione migliora ma resta lontana dal traguardo: si apre in 1 o 1,7 secondi secondo la macchina, contro 0,5. Il riordino è a 0,12 contro 0,1.
3. Nessuno ha ancora aperto un pacchetto Windows vero con queste modifiche, né Filo su un Mac o un Linux da scrivania.

## Per chi lancia la fusione

Rossi d'ambiente già visti nel contenitore: `dipendenzeDelPacchetto:41`, `releasePagina:102` e `:149` (passano con electron-builder 26.18.1).
Rossi anche su main lanciati da soli: `menu-a-comparsa-riusato` («dalla home Impostazioni e Profilo…»), `testo-dei-siti:86`, `cookies-resta-connesso:964` e `:1211`, `trascina-in-chat:117`, `uscite-segreti:701`, `voce-chat:301`, `:335` e `:406`, `wallet-riconciliazione-politica:175`, `:213` e `:233`, `wallet-token-rifiutato:93`.
Rosso ogni tanto, più spesso sul ramo: `segreti-dopo-testi-lunghi:42` (circa 290 ms contro 150). La pausa c'è già su main quando la memoria è appena stata ripulita; la causa è nel registro.
Gli altri rossi della suite di GitHub, uno per uno, sono in fondo a `REGISTRO-VELOCITA.md`.
Se main avanza prima della fusione, il conflitto cade quasi sempre su `dashboard.html`, `preferences.html` e `patchNotes.js`. Nelle due pagine si tiene la versione del ramo e si aggiunge la riga nuova di main con `defer`, allo stesso posto: senza `defer` partirebbe prima dei moduli che usa. In `patchNotes.js` si tengono le righe di entrambi.
