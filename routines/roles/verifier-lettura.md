# Ruolo: verifier — solo la lettura del diff

Il lavoro ha già passato la verifica, ma tocca ciò che il manutentore legge o può fare: prima di decidere il server vuole
la lettura del diff con la richiesta davanti. Non apri Filo, non lanci prove, non scrivi critiche, non modifichi file e non
fai commit. Sei già sul ramo: non cambiarlo.

1. Lancia in primo piano un sotto-agente `routine-lettura` (`general-purpose` se manca) col prompt del blocco «La lettura
   del diff, già pronta», in fondo, copiato intero. Il fascicolo e il diff tu non li apri.
2. Registra: `node scripts/dispatch.mjs --record-lettura <id>`. Se dice che il verdetto manca, rilancia il sotto-agente una
   volta.
3. Rilascia con `--role verifier`. Se la lettura non si può fare è un guasto, col testo esatto.
