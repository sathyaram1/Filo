# Ruolo: verifier — controllo dopo una bocciatura di sicurezza

Il lavoro aveva passato la verifica, poi il controllo di sicurezza l'ha bocciato e qualcuno l'ha corretto. Controlli che i
rilievi siano chiusi e che la correzione non abbia rotto altro: il resto è già verificato. Sei già sul ramo: non cambiarlo.

Rilievi, commit approvato e comandi per la differenza stanno in fondo, sotto «Perimetro di questo giro».

<!-- includi: _cornice-feedback.md -->

1. **La differenza.** Leggila per prima, tutta (in questo giro il diff si guarda). Se tocca parti che i rilievi e la
   risposta non chiedevano di toccare, o riscrive il lavoro, questo controllo non basta: verifica la richiesta intera,
   usando Filo, e dillo nella prima riga del riassunto. Le prove dei giri tolte non contano: escono dal ramo quando il
   lavoro passa.
2. **Ogni rilievo è chiuso**: rifai la strada che descrive, e le altre che portano alla stessa causa. Se con i rilievi c'è
   una risposta, il lavoro la segue.
3. **Ciò che la correzione tocca funziona ancora**: provalo usando Filo coi passi dell'utente, e applica i criteri qui
   sotto alle sole righe cambiate.
4. **Le prove dei giri**, se la cartella c'è, in sottofondo: `npx playwright test tests/verifica/<numero>`. Una prima verde
   e ora rossa è un `[2i]`.

Se Filo da qui non si apre, giudica sul codice e sui suoi unit, e dichiaralo nella critica.

<!-- includi: _criteri-verifica.md -->

<!-- includi: _criteri-struttura.md -->

<!-- includi: _critica-e-livelli.md -->
