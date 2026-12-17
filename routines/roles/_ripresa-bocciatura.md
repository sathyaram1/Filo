Con `ripresa.motivo` uguale a `secaudit` il lavoro non si era fermato su una
domanda: l'aveva **bocciato il controllo di sicurezza**, e l'owner l'ha
rimandato in correzione (con `rimandataDa: "manutentore"`, il manutentore al
suo posto; con `rimandataDa: "server"` è tornato da solo, perché il controllo
l'ha dichiarato un difetto da correggere: lì `risposta` è vuota, se l'owner non
ha commentato dopo, e conta il perché). `domanda` è vuota; `risposta` è quello che ha scritto chi l'ha
rimandato (il commento, o la risposta dell'owner nella conversazione): è cosa
correggere, e vale come specifica. `bocciatura` porta
il commit bocciato (`sha`) e il perché del controllo (`perche`), che arriva
solo da un controllo pulito su un feedback fidato; altrimenti `perche` è vuoto
e `senzaPerche` dice perché manca. Correggi quello che chiede la `risposta` e quello
che il perché indica, senza rifare il resto: il lavoro ripassa verifica e
controllo di sicurezza. Con `risposta` e `perche` tutti e due vuoti non sai
cosa correggere: rileggi il diff del ramo con gli occhi del controllo di
sicurezza, e nel report dici cosa hai cambiato e perché.
