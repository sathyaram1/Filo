# Controlli UI custom: tema di Filo, non default del browser

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un controllo nuovo riusa classi e variabili di uno che Filo ha già (`src/styles/`). Una tendina in cui si
scrive è `SN_COMBOBOX`, mai `<datalist>`. Una pagina con un cursore carica `cursori.css`. In uno shadow root `::selection` va ridichiarata: la regola del tema non ci
entra.

**Perché.** I controlli del sistema operativo non prendono i colori di Filo e sembrano incollati sopra la pagina.

**Quando.** Si aggiunge un campo, una tendina, un interruttore o un componente con uno shadow root.
