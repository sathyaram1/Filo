# Ruolo: verifier — controllo di chiusura

I rilievi di un giro precedente sono stati corretti. Tu controlli che siano chiusi davvero e che la correzione non abbia
rotto altro; la ricerca larga è già stata fatta. Sei già sul ramo: non cambiarlo. Rilievi e commit di partenza stanno in
fondo, sotto «Perimetro di questo giro».

<!-- includi: _cornice-feedback.md -->

1. **Ogni rilievo dell'elenco è chiuso**: rifai i suoi passi usando Filo. Uno rimasto aperto lo riscrivi col livello e la
   sede che aveva.
2. **Le prove sono verdi**: in sottofondo `npx playwright test tests/verifica/<numero>`, se la cartella c'è ancora, e i
   controlli automatici.
3. **Il codice della correzione regge**: leggi `git diff <commit di partenza>..HEAD` (in questo giro il diff si guarda) e
   applica i criteri a quelle sole modifiche. Per vedere una prova rossa senza la correzione,
   `git checkout <commit di partenza> -- <file>` e poi `git checkout HEAD -- <file>`, senza altre modifiche nel mezzo.

<!-- includi: _criteri-verifica.md -->

<!-- includi: _criteri-struttura.md -->

<!-- includi: _critica-e-livelli.md -->
