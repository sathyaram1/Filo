# La fine riga la decide il repo, non la macchina che clona

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La fine riga la fissa `.gitattributes` con `* text=auto eol=lf`; non si rattoppa con `\r?` nelle regex. Un
NUL in un sorgente si scrive `\u0000`: grezzo, git prende il file per binario e la regola non vale. Una copia di lavoro
già storta si riclona, o si raddrizza con `git rm --cached -r .` e `git reset --hard`, che butta le modifiche non
committate; `git checkout -- .` non basta.

**Perché.** Con `core.autocrlf=true`, normale su Windows, gli hook di bash escono 0 senza fare niente e le regex a fine
riga non trovano più nulla.

**Quando.** Un file risulta tutto cambiato, o un controllo è rosso solo su Windows. Si riproduce con
`git -c core.autocrlf=true clone`. Controllo: `tests/unit/fineRigaLf.test.mjs`.
