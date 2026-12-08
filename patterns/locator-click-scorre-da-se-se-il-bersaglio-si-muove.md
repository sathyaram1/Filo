# `locator.click` scorre da sé se il bersaglio si muove

[← Tutti i pattern](../PATTERNS.md)

Una prova che misura uno scorrimento (o una posizione) dopo un clic non usa
`locator.click`: fa il gesto col mouse, `page.mouse.click(x, y, { button })` sul
centro letto da `boundingBox()`, o con la tastiera.

## Il caso (#2798)

Su una finestra bassa il tasto destro sul «+» della home sembrava far scorrere la
colonna fino a portarlo in cima (scrollTop da 0 a 376). Nessuno script di Filo
scorreva: lo faceva Playwright. Il «+» col fuoco si alza di un pixel con una
transizione (`:focus-visible`), e `locator.click` partito durante la transizione
trova l'elemento «non stabile» e riprova; a ogni nuovo tentativo scorre il bersaglio
in vista con un allineamento diverso (nessuno, `end`, `center`, `start`). Al terzo
tentativo il «+» finisce in cima alla colonna. Lo stesso gesto col mouse vero, o con
Shift+F10, non muove niente.

Anche la tastiera ha il suo scorrimento, ed è del browser: Shift+F10 (o il tasto
Menu) su un elemento col fuoco ma mezzo coperto dal bordo lo porta in vista prima del
`contextmenu` (#2985: icone della griglia più alte, e il «+» finito 14 pixel sotto il
bordo). Nessuno script lo chiama, e `focus()` da solo non lo fa. La prova del gesto da
tastiera parte col bersaglio tutto in vista, e il caso mezzo coperto lo misura a
parte: la colonna sale solo di quanto serve a scoprirlo.

Lo stesso vale per un bersaglio che si muove sotto il mouse vero: `boundingBox()`
letto un attimo prima, e la colonna che intanto scorre, fanno cadere il clic su chi
sta sotto. Si misura subito prima del clic, e si prende il bersaglio dalla parte
che resta sotto il puntatore più a lungo.

## Come si riconosce

- lo scorrimento arriva **prima** del `pointerdown` (un ascoltatore in cattura sul
  documento lo mostra), e nessun `scrollBy`/`scrollIntoView`/`focus` della pagina lo
  chiama;
- il valore cambia da una corsa all'altra (184, 375…): sono gli allineamenti dei
  tentativi;
- `DEBUG=pw:api` scrive «element is not stable» e «retrying click action» prima del
  clic.

La prova che lo tiene: `tests/home-piu-finestra-bassa.spec.mjs` (#2798).
