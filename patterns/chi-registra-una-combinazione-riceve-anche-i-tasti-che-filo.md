# Chi registra una combinazione riceve anche i tasti che Filo si prende

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La pagina che fa premere una scorciatoia chiede l'ascolto al main (`MSG.REGISTRA_TASTI`) e lo rinnova
finché ascolta. Ogni ascoltatore di `before-input-event` che si prende un tasto chiede prima
`staRegistrandoTasti(wc)` e lascia passare; su Mac le voci di menu con un acceleratore passano da `oRegistra`.
Lettura e rifiuti stanno in `SN_TASTI`, e il main li riapplica prima di salvare.

**Perché.** Senza, Ctrl+T apre una scheda mentre l'utente sta scegliendo la combinazione, e il rifiuto non dice il
motivo.

**Quando.** Si aggiunge un campo che registra tasti, o un ascoltatore del main che ne prende.
