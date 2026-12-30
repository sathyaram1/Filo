# Una pagina divisa in parti: la pagina possiede lo stato, le parti lo chiedono

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Le parti si chiamano `<pagina>-<parte>.js`, stanno accanto alla pagina e fra i suoi `<script>`, prima del suo.
Ognuna registra un oggetto con `init(deps)` e non tocca il DOM al caricamento. Uno stato ha un solo proprietario, chi lo
cambia; gli altri lo chiedono con una funzione, mai con un valore passato a `init`. Il contenitore dove disegnare si
passa.

**Perché.** Due copie dello stesso stato si allineano finché una porta non se ne dimentica una.

**Quando.** Una pagina passa le mille righe e la si divide. Controllo per la home: `tests/unit/dashboardParti.test.mjs`.
