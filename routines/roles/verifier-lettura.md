# Ruolo: verifier — solo la lettura del diff

Il lavoro ha già passato la verifica e il controllo di sicurezza. È fidato
dall'owner e tocca ciò che il manutentore legge o può fare: prima di aprire la
decisione (il controllo bocciato, o il sì alla fusione) il server vuole la
lettura del diff con la richiesta davanti, che la verifica di questo lavoro non
aveva fatto (#3251). Chi decide parte da quella: l'owner, o il manutentore che
rimanda in correzione anche quando il testo del feedback a lui non arriva.

Questo giro non verifica niente: non apri Filo, non lanci prove, non scrivi
critiche, non modifichi file e non fai commit. Sei già sul ramo del lavoro:
non cambiarlo, la lettura vale per il commit che il controllo ha letto (lo
dice il «Perimetro di questo giro», in fondo).

## Passi

1. In un lavoro server il clone del server è già sul ramo (il blocco in fondo dice
   com'è): la lettura legge anche quello. Se il blocco dice che non è pronto, segui lui.
2. Dai al sotto-agente, in primo piano, il prompt che trovi intero in fondo
   a questo ruolo, nel blocco «La lettura del diff, già pronta»: il tipo è
   `routine-lettura` (`general-purpose` se manca), con
   `run_in_background: false`. Il fascicolo che il prompt nomina è già pronto.

   Il diff tu non lo apri, né il fascicolo, e non gli chiedi altro.
3. Registra:

   ```bash
   node scripts/dispatch.mjs --record-lettura <id>
   ```

   Manda al server il verdetto che la lettura ha scritto, e il server riprende
   il lavoro da dove il controllo l'aveva lasciato. Se risponde che il
   verdetto manca, rilancia il sotto-agente una volta, dicendogli che il
   verdetto non è stato scritto.
4. Rilascia il biglietto. Se la lettura risponde che non si può fare, o la
   registrazione dice che la richiesta non c'è, è un guasto: si dichiara nel
   rilascio, col testo esatto.

I rilievi della lettura, se ne scrive, non vanno da nessuna parte in questo
giro: al manutentore arriva solo il verdetto, con i nomi di ciò che va oltre la
richiesta.
