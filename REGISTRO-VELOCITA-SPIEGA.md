# Registro: velocità della spiegazione (tasto destro su una selezione)

Modello finto: primo pezzo dopo 400 ms, gli altri ogni 60. Costo, qualità e tempi veri restano da misurare.

## Prima (codice di origine, 3 giri di tests/spiega-veloce.spec.mjs)
- pronta → riquadro pieno: 95 / 74 / 93 ms
- non pronta → prime parole: 1770 / 1727 / 1727 ms (arrivava tutto insieme)
- riaperta → 132 / 88 / 68 ms (la salvava la cache su disco)

## Passo 1 e 2: pezzi, e spiegazioni tenute per la pagina
- pronta 73 ms; non pronta prime parole 559, intera 1651; riaperta 53
- trovato: la chiave di prima era la sola selezione, e la stessa parola in un'altra frase riusava la risposta vecchia
- fallito: il modulo nuovo in page-preload.js. Anche le pagine interne caricano actions.js, e contentScriptPreload.test
  era rosso. Ora lo carica actions.js con require.

## Passo 3: attesa dopo la selezione (2.000 selezioni simulate, tests/unit/spiegaAttesa.test.mjs)
Mix ipotizzato: 48% trascinamenti (14% con un ritocco), 40% doppi clic (20% diventano tripli, 6% ritoccati), 12% tastiera.

| attesa | richieste | buttate | attesa media |
|---|---|---|---|
| 400 ms per tutti (prima) | 2243 | 243 | 378 ms |
| 200 ms per tutti (scartata) | 2625 | 625 | 182 ms |
| subito (scartata) | 3877 | 1877 | 0 |
| 60 rilascio, 250 doppio clic, 400 altro (scelta) | 2252 | 252 | 134 ms |

- fallito: primo giro della simulazione con attese medie di 5 s: l'orologio finto saltava alla fine del passo

## Passo 4: spiegazioni preparate per la pagina
Stima: 450 pagine lette al mese (ipotesi: 15 al giorno), 4.500 token in e 1.200 out. Prezzi OpenRouter del 22/12/2026.

| modello | $/M in / out | $ al mese |
|---|---|---|
| anthropic/claude-haiku-5.5 | 0,10 / 0,50 | 0,47 |
| deepseek/deepseek-v4.1-flash | 0,13 / 0,59 | 0,58 |
| google/gemma-4-26b-a4b-it | 0,0638 / 0,1913 | 0,23 |
| anthropic/claude-haiku-4.5 | 1 / 5 | 4,73 |

## Passo 4: esito
- Preparata con la pagina: 95 ms, nessuna richiesta alla selezione. Il primo tentativo falliva perché lo scorrimento che carica il modulo non veniva contato (corretto, test unit).
- Finti degli spec che rispondevano solo interi: contatori-riquadri, spiega-conversione-valuta (corretti).
- `spiegazione-che-arriva-intera` 76, 91, 111: rossi identici su base-main (stessi testi ricevuti), quindi di prima di questo ramo.
- `agent-style:34` e `chiamate-automatiche-solo-da-gesto:210`: «openTab non arrivata», verdi al secondo giro.
- Altri finti corretti: conti-nelle-chat, chatFinta (chat-accanto), pagine-delicate, riquadri-solo-utente, popup-copia-risposta, ripiego-crediti (T, selettore).
- Rossi uguali su base-main: avviso-crediti:384, livelli-privacy:216, ragiona-sempre:60, rimedio-ovunque 175/556/670, ripiego-crediti A/Q/U, fila-contestuale:109, aiuto-campi-segreti 551/604 (tempi).
