# I compiti ricorrenti tornano solo col nuovo

[← Tutti i pattern](../PATTERNS.md)

Un compito (#3452) è un argomento della riflessione scritto a parole dall'utente:
gira dopo gli altri, nei giorni della sua cadenza, con un tetto di spesa suo.

- **Il modello sceglie, il codice garantisce.** Una novità vale solo con una fonte
  letta in quel giro; il già detto è nella memoria del compito. Un giro senza novità
  non lascia righe. Quello che di giorno chiederebbe conferma non si fa.
- **Il bonus ha due fasi.** La ricerca sa solo comune e regione; il confronto ha il
  profilo ma non il web, così una pagina non può farlo uscire. «Ti spetta» lo calcola
  il codice, da tutti i requisiti.
- **Il profilo esce da un cancello solo**: `profiloBonus.js` cifrato, la pagina
  Ricorrenti, le chiamate `riservata` (ritenzione zero, senza ripiego). Un dato nuovo
  che ne deriva sta in quel file, e nella pagina sotto `data-riservato`, che le foto
  coprono. Nel filo, nei contatori e in chat solo quanti sono.
