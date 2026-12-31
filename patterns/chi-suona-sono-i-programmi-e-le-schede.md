# Chi suona sono i programmi e le schede, in una lista sola

[← Tutti i pattern](../PATTERNS.md)

**Regola.** I programmi li regola il sistema (`audioSistema.js`), le schede di Filo le regola Filo (`audioSchede.js`): per
il sistema sono un programma solo.

- L'id lo mandano i tasti, il nome la chat: `richiestaDiSistema` toglie gli id scritti dal modello.
- Il titolo vero di una scheda lo vede solo la home: esiti e registro usano `alModello`. Un campo nuovo con un nome va fra
  i `CAMPI_NOME`.
- Un cambio di uscita sposta solo chi stava su quella di prima (`LINUX_CAMBIA`).
- «Annulla» porta lo stato vero di prima (volume, muto, uscita), non il contrario del chiesto; se niente è cambiato non c'è.
- Il volume mosso dal sito vale come scelta solo dopo un gesto.
- Mentre Filo legge i nomi delle uscite, l'elenco chiesto dal sito aspetta (`nomiUscite.js`).

**Perché.** Titoli e nomi li scrive qualcun altro, e un sito non deve leggere i dispositivi.

**Quando.** Si tocca il volume, un'uscita audio o il microfono.
