# Una suite accorpata riparte pulita a ogni prova

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Le prove di un'area stanno in un file con una sola app: `const { test, expect } = appCondivisa();`
(`tests/helpers/appCondivisa.mjs`), che prima di ogni prova riporta l'app com'era appena aperta. Ogni file di prima
diventa un `describe` col corpo intatto, senza `mode: 'serial'`. Una prova che dipende da ciò che non si azzera, o da
un'opzione di lancio sua, resta in un file a parte. Il file si prova anche coi `describe` in ordine inverso.

**Perché.** Un lancio di Electron costa da due a dieci secondi, l'azzeramento meno di uno; un'app sporca fa passare prove
che non provano niente.

**Quando.** Si aggiunge uno spec a un'area che ha già il suo file.
