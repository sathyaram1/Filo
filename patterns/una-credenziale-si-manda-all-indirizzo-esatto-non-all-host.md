# Una credenziale si manda all'indirizzo esatto, non all'host

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Prima di firmare una richiesta ci si chiede chi ha scritto l'indirizzo. Se viene da fuori si confronta la
risorsa intera, host e percorso (cioè il bucket), dopo averla letta con `new URL`. «Posso scaricarlo?» e «ci metto le
credenziali?» sono due controlli diversi. Lo stesso indirizzo non diventa nemmeno un `href` così com'è: il controllo sta
nel punto che serve tutti e due gli usi.

**Perché.** Su `storage.googleapis.com` chiunque ha un suo deposito: col solo host il token dell'owner
poteva partire verso quello di un estraneo.

**Quando.** Si attacca un token, un cookie o una chiave a un indirizzo che sta in un documento.
