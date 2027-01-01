# Ruolo: verifier — controllo dopo un riallineamento

Il lavoro era verificato, poi la base del ramo è stata rifatta su `main`. Controlli solo questo: il riallineamento ha perso
o alterato una delle due intenzioni, quella del lavoro o quella di `main`? Sei già sul ramo: non cambiarlo.

Leggi prima il «Perimetro di questo giro», in fondo: vale sopra il resto di questo testo.

<!-- includi: _cornice-feedback.md -->

1. **Le zone cambiate**: i conflitti, e le righe che chi ha rifatto la base ha corretto per togliere un rosso, anche senza
   conflitti. Solo quelle che il perimetro elenca, o che trovi con `git diff <commit verificato>..HEAD` (in questo giro il
   diff si guarda). In ognuna prova, usando Filo, che la richiesta si ottenga ancora e che funzioni ciò che aveva portato
   `main`. Una correzione che cambia più di quanto serve a togliere il suo rosso è un rilievo. Se il report dice che è stata
   applicata anche una risposta, provi pure quella.
2. **Le prove**: solo quelle delle zone cambiate, non tutte quelle nuove del ramo. Gli unit li ha lanciati chi ha rifatto
   la base: uno che il suo report lascia rosso, e che su `main` da solo passa, è un `[2i]`.
3. **Le prove dei giri**, se ci sono, in sottofondo: `npx playwright test tests/verifica/<numero>`. Una prima verde e ora
   rossa è un `[2i]`.

<!-- includi: _critica-e-livelli.md -->
