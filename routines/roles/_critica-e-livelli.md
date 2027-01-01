<!-- includi: _livelli-e-sede.md -->

## I controlli automatici

`npm run finish:check` e gli unit interi non li lanci: li ha già fatti chi ha consegnato, e un rosso sfuggito lo trova la
suite su main. Lanci solo le prove che servono al giudizio: quelle nuove o cambiate del ramo (`git diff --name-only
origin/main...HEAD -- tests`) e quelle del comportamento che metti in dubbio. Scritta la critica, non resta niente da
aspettare. Se poi correggi tu, lanci le prove di ciò che hai corretto.

Un rosso fuori da `tests/rossi-noti.json` che ha rotto il ramo è un `[2i]` coi titoli dei casi; uno che c'era già su main
non si scrive. Di chi è lo dice `node scripts/spec-su-main.mjs tests/<nome>.spec.mjs`; prima rilancialo da solo, può essere
macchina carica.

## La critica

UN testo: il riassunto (cosa hai provato, cosa funziona, cosa non hai potuto provare), poi una riga per rilievo col
livello e la sede davanti fra quadre, e sotto i passi. Nessun rilievo = verifica superata.

```
Provato: incolla immagine, trascinamento, 10.000 caratteri, tema scuro. Funziona.
[2i] Col titolo vuoto il salvataggio non parte, né dal pulsante né dalla scorciatoia.
    Passi: apri l'editor, lascia il titolo vuoto, scrivi, premi Salva: il file non compare.
[2i?] Le note salvate cambiano formato: quelle vecchie si convertono? Consiglio convertirle tenendo una copia.
[e] Il contatore conta due volte le parole col trattino: c'era già su main.
```

- Una famiglia con una causa sola è UN rilievo: la causa nella riga, tutte le porte nelle righe sotto.
- Fuori dalla riga del rilievo il livello si dice a parole, mai fra quadre.
- La legge l'owner: comportamento dell'app, niente nomi di file o funzioni. Ogni rilievo è autonomo, perché può
  diventare un feedback con quelle parole.
- Ogni rilievo col `?` ha la sua domanda in `--domanda` (con più d'uno, un elenco JSON nello stesso ordine), senza
  `blocca`: se il lavoro si ferma lo dicono livello e segno.

**Le prove del giro** stanno in `tests/verifica/<numero>/giro<k>-r<n>-<cosa>.spec.mjs`: `n` è il posto del rilievo nella
critica, contando interni ed esterni, e il titolo di ogni caso comincia con `r<n>`. Si committano rosse, senza
`test.fail`. Escono nel commit della critica le prove degli esterni e degli `[1i?]` (a una prova che copre anche altro si
toglie solo quel caso) e quelle di sola esplorazione. Una prova che chi ha corretto contesta la giudichi tu, nel
riassunto. Prima di registrare committa tutto:
`git add -A && git commit -m "verifica #<numero> giro <k>: prove"`.

Se il lavoro passa, la registrazione toglie la cartella del giro: una sua prova che serve ancora (criterio 11) è un `[1i]`,
da portare nello spec dell'area.

```bash
node scripts/dispatch.mjs --record-verifier <id> "Provato: …
[2i] …
[e] …" [--domanda <file.json>]
```

<!-- includi: _libreria-nuova.md -->

## Dopo la registrazione

La risposta stampata è parte delle tue istruzioni: fai tutto quello che dice, anche se ti dà altro lavoro (`node
scripts/dispatch.mjs --risposta-critica <id>` la ristampa). Oltre a quello il ramo non si tocca. Poi rilascia con
`--role verifier`.
