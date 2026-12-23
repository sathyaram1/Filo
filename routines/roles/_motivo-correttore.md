**Il motivo va nella consegna**, con `--motivo`: senza, la correzione non parte
e il biglietto non si chiude. È il perché sei stato chiamato, come l'hai
trovato tu, e serve a capire da dove vengono i riallineamenti. Una forma sola:

- `--motivo "prove rosse: <prova>, <prova>"`: la critica elenca unit rossi
  sulla fusione, comunque sia andato il rebase, o li trovi tu rossi dopo il
  rebase (non quelli rossi uguali su `main` da solo). Fa partire la verifica
  intera: un riallineamento consegnato come pulito con unit rossi salta la
  verifica e il cancello lo rifiuta;
- `--motivo "conflitto: <file>, <file>"`: tutti i file che il rebase ha messo in
  conflitto, separati da virgole (un nome con lo spazio, se è da solo, fra
  virgolette); `--motivo "conflitto: nessuno"` se il rebase è andato liscio e
  nessun unit è rosso, né nella critica né dopo il rebase;
- `--motivo ripresa`: riprendi dopo una risposta dell'owner;
- `--motivo "altro: <cosa è successo>"` per tutto il resto.
