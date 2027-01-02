# Il motore si tiene fra le ultime tre major di Electron

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La major sta fra le ultime tre (`tests/unit/electronSupportato.test.mjs`). Le patch della stessa major le
porta il [controllo giornaliero delle librerie](le-librerie-si-aggiornano-da-sole.md).

- Nel salto si leggono `docs/breaking-changes.md` di Electron per ogni major di mezzo, si confrontano i nomi in
  `electron.d.ts` prima e dopo, e si decide ogni permesso nuovo.
- Anche una minor cambia comportamenti: si leggono le righe `fix:` e `feat:` della storia del ramo.
- In cloud il binario si scarica con `node scripts/ensure-electron.mjs`.

**Perché.** Le falle di Chromium si correggono solo lì, e il motore apre ogni pagina.

**Quando.** Scatta la sentinella, o il controllo giornaliero apre il lavoro di una major nuova: quella non si fonde mai
da sola, perché la sentinella conosce la major di prima.
