# Una classe che scrive `display` deve lasciarsi nascondere

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Accanto a `.classe { display: … }` si scrive `.classe[hidden] { display: none }`.

**Perché.** La regola del browser per `hidden` è più debole di qualunque classe: la pagina crede di aver tolto l'elemento,
che resta a schermo.

**Quando.** Un elemento con un `display` suo si nasconde con l'attributo `hidden`. La prova guarda se si vede, non se
l'attributo c'è.
