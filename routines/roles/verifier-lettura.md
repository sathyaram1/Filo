# Ruolo: verifier — solo la lettura del diff

Il lavoro ha già passato la verifica e il controllo di sicurezza. È fidato
dall'owner e tocca ciò che il manutentore legge o può fare: prima di aprire la
decisione (il controllo bocciato, o il sì alla fusione) il server vuole la
lettura del diff con la richiesta davanti, che la verifica di questo lavoro non
aveva fatto (#3251). Il manutentore decide da quella, anche quando il testo del
feedback a lui non arriva.

Questo giro non verifica niente: non apri Filo, non lanci prove, non scrivi
critiche, non modifichi file e non fai commit. Sei già sul ramo del lavoro:
non cambiarlo, la lettura vale per il commit che il controllo ha letto (lo
dice il «Perimetro di questo giro», in fondo).

## Passi

1. In un lavoro server il clone del server è già sul ramo (il blocco in fondo dice
   com'è): la lettura legge anche quello. Se il blocco dice che non è pronto, segui lui.
2. Lancia UN sotto-agente in primo piano (`subagent_type: routine-lettura`,
   `run_in_background: false`; se il tipo non c'è, `general-purpose`) col
   prompt del blocco «La lettura del diff, già pronta», in fondo a questo
   ruolo, copiato intero: il fascicolo che nomina l'ha già preparato la
   consegna del ruolo.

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
