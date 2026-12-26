# Voce, dettatura e vettori passano dal router come le chat (niente API del produttore)

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Lettura, dettatura e vettori usano gli endpoint di OpenRouter con la stessa lista di esclusione delle chat.

- Sull'audio il router ignora la lista: si parte solo se gli host del modello sono noti e tutti ammessi
  (`ensureAllowedHost`), se no `NO_ALLOWED_HOST` col motivo.
- La lista dipende dalla chiave con cui parte la chiamata: coi crediti di Filo vale intera, con ritenzione zero.
- Chi ha servito si chiede dopo a `/generation` e si registra.
- Un fornitore nuovo si registra per nome (`SN_PROVIDER_<NOME>`), non in un `if`.

**Perché.** Un cammino speciale fa valere la politica sui modelli a metà.

**Quando.** Si aggiunge una funzione che chiama un modello fuori dalle chat.
