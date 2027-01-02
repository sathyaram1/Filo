# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: _audit-4307.spec.mjs >> H1 finito da mezzo minuto e poi ammazzato; video dal tasto destro
- Location: tests/_audit-4307.spec.mjs:388:1

# Error details

```
Error: nessuno strato ha un menu aperto
```

# Page snapshot

```yaml
- banner [ref=e2]:
  - generic [ref=e3]:
    - button "Barra laterale" [ref=e4] [cursor=pointer]
    - tablist [ref=e5]:
      - generic [ref=e6]:
        - generic [ref=e8]: Home
        - img [ref=e10] [cursor=pointer]
      - generic [ref=e13]:
        - img [ref=e15]
        - generic [ref=e19]: 127.0.0.1:40913
        - img [ref=e21] [cursor=pointer]
      - generic [ref=e24]:
        - img [ref=e26]
        - generic [ref=e30]: 127.0.0.1:40913
        - img [ref=e32] [cursor=pointer]
    - button "Nuova scheda" [ref=e35]:
      - img [ref=e36]
    - 'textbox "Scrivi un sito, una ricerca o una domanda: Invio apre una scheda nuova" [ref=e39]':
      - /placeholder: " "
    - generic [ref=e40]:
      - button "Minimizza" [ref=e41]:
        - img [ref=e42]
      - button "Massimizza" [ref=e43]:
        - img [ref=e44]
      - button "Chiudi" [ref=e46]:
        - img [ref=e47]
```

# Test source

```ts
  1   | // Dove sta il menu del tasto destro, per le prove: l'unico punto che lo sa (#1052). Gli spec lo trovano da qui, mai
  2   | // con un selettore sulla pagina, perché il menu uscirà dalla pagina del sito in uno strato di Filo sopra la scheda.
  3   | // Sentinella: tests/unit/menuSoloDallAiuto.test.mjs (il marcatore per lo script del sito che cerca il menu sta lì).
  4   | 
  5   | import { createRequire } from 'node:module';
  6   | 
  7   | // Dove sta il menu (lo strato, le viste che non sono schede, i selettori dei pannelli) lo dice src/main/postoDelMenu.js,
  8   | // che usa anche la prova a fumo dal main (#1052.3).
  9   | const { MONDO_CONTENT_SCRIPT, STRATO, NON_SCHEDE, SELETTORI } = createRequire(import.meta.url)('../../src/main/postoDelMenu.js');
  10  | 
  11  | function paginaDi(scheda) {
  12  |   if (typeof scheda.context === 'function') return scheda;
  13  |   if (typeof scheda.page === 'function') return scheda.page();
  14  |   if (typeof scheda.owner === 'function') return scheda.owner().page();
  15  |   return null;
  16  | }
  17  | 
  18  | // Il menu sta nella vista filo://menu/ sopra la scheda, qualunque riquadro l'abbia aperto, anche sulle pagine di Filo
  19  | // (#1055.1, #1056). Con più finestre c'è uno strato per finestra: qui il primo, e `stratoConMenu` trova quello col menu
  20  | // aperto.
  21  | export function superficieDelMenu(scheda) {
  22  |   const pagina = paginaDi(scheda);
  23  |   if (pagina && pagina.url().startsWith(STRATO)) return pagina;
  24  |   if (pagina && NON_SCHEDE.test(pagina.url())) return scheda;
  25  |   const strato = pagina && pagina.context().pages().find((p) => p.url().startsWith(STRATO));
  26  |   return strato || scheda;
  27  | }
  28  | 
  29  | /**
  30  |  * Porta davanti la scheda di `pagina`: lo strato sta sopra la scheda davanti, e un tasto destro dato a una di dietro
  31  |  * (che l'utente non può dare) non apre nessun menu.
  32  |  */
  33  | export function davanti(app, pagina) {
  34  |   return app.evaluate(({ BrowserWindow }, u) => {
  35  |     for (const w of BrowserWindow.getAllWindows()) {
  36  |       const t = w._filoTabs?.tabs.find((x) => x.view.webContents.getURL() === u);
  37  |       if (t) { w._filoTabs.activate(t.id); return; }
  38  |     }
  39  |   }, pagina.url());
  40  | }
  41  | 
  42  | /** Lo strato che ha un menu aperto, fra quelli di tutte le finestre: si passa a `menuDi` al posto della scheda. */
  43  | export async function stratoConMenu(scheda, { timeout = 5000 } = {}) {
  44  |   const fine = Date.now() + timeout;
  45  |   for (;;) {
  46  |     for (const p of paginaDi(scheda).context().pages().filter((x) => x.url().startsWith(STRATO))) {
  47  |       if (await p.locator('.sn-menu').count().catch(() => 0)) return p;
  48  |     }
> 49  |     if (Date.now() > fine) throw new Error('nessuno strato ha un menu aperto');
      |                                  ^ Error: nessuno strato ha un menu aperto
  50  |     await new Promise((ok) => setTimeout(ok, 100));
  51  |   }
  52  | }
  53  | 
  54  | /**
  55  |  * Il menu del tasto destro di una scheda (Page, Frame o FrameLocator), dovunque sia disegnato.
  56  |  * `locator(sel)` cerca nella superficie del menu con i selettori di oggi (`.sn-menu-item`…); `valuta(fn, arg)` esegue
  57  |  * nel documento dove il menu è disegnato (non su un FrameLocator). La cronologia degli appunti si legge con
  58  |  * `statoCronologia`.
  59  |  */
  60  | export function menuDi(scheda) {
  61  |   const superficie = superficieDelMenu(scheda);
  62  |   const locator = (sel, opzioni) => superficie.locator(sel, opzioni);
  63  |   const voce = (testo) => locator('.sn-menu-item, .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)', { hasText: testo });
  64  |   const piu = locator('.sn-menu-griglia .sn-menu-row-overflow');
  65  |   // Il gesto dell'utente: un'azione rara sta dietro il «+», e prima di cliccarla si apre il «+» (#2555).
  66  |   // Un nome che non è un'icona è una variante: sta nel menu di un'icona dello stesso verbo, e la si cerca lì.
  67  |   // Il menu di un'icona si chiude con la freccia a sinistra (Esc chiuderebbe tutto): sennò copre le icone accanto.
  68  |   async function chiudiSub() {
  69  |     const prima = locator('.sn-menu-sub .sn-menu-item').first();
  70  |     if (!(await prima.isVisible().catch(() => false))) return;
  71  |     await prima.press('ArrowLeft');
  72  |     await locator('.sn-menu-sub').first().waitFor({ state: 'detached', timeout: 2000 }).catch(() => {});
  73  |   }
  74  |   // Apre uno dopo l'altro i menu delle icone che hanno varianti, finché uno ha `testo`: la voce, col suo menu aperto.
  75  |   async function fraLeVarianti(testo) {
  76  |     const conVarianti = locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-varianti="1"]:not([data-sn-verbo="paste"])');
  77  |     for (let i = 0, n = await conVarianti.count(); i < n; i++) {
  78  |       await scegli(conVarianti.nth(i), { button: 'right' });
  79  |       await locator('.sn-menu-sub').first().waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
  80  |       const sub = locator('.sn-menu-sub .sn-menu-item', { hasText: testo }).first();
  81  |       if (await sub.isVisible().catch(() => false)) return sub;
  82  |       await chiudiSub();
  83  |     }
  84  |     return null;
  85  |   }
  86  |   async function scegli(icona, opzioni) {
  87  |     if (typeof icona === 'string') {
  88  |       await locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  89  |       if (!(await voce(icona).count())) {
  90  |         const sub = await fraLeVarianti(icona);
  91  |         if (sub) return sub.click(opzioni);
  92  |       }
  93  |     }
  94  |     const v = typeof icona === 'string' ? voce(icona).first() : icona;
  95  |     await v.waitFor({ state: 'attached' });
  96  |     if (!(await v.isVisible()) && await v.evaluate((b) => !!b.closest('.sn-menu-altro'))) await piu.click();
  97  |     await v.click(opzioni);
  98  |   }
  99  |   // Una variante sta nel menu della sua icona, che si apre col tasto destro sull'icona.
  100 |   async function variante(icona, testo) {
  101 |     await scegli(icona, { button: 'right' });
  102 |     await locator('.sn-menu-sub .sn-menu-item', { hasText: testo }).first().click();
  103 |   }
  104 |   return {
  105 |     superficie,
  106 |     locator,
  107 |     valuta: (fn, arg) => superficie.evaluate(fn, arg),
  108 |     /** Il mouse sopra il menu (la rotella su un'icona o sul menu): quello dello strato, se il menu sta lì. */
  109 |     mouse: (superficie.mouse || paginaDi(scheda)?.mouse || null),
  110 |     /**
  111 |      * La tastiera del menu aperto (frecce, Invio, tasto singolo, Maiusc+F10 su un'icona). Nello strato è la sua: dal vero
  112 |      * il main gli passa i tasti dati alla scheda, ma i tasti del protocollo di debug non passano dal main. Anche Esc: dato
  113 |      * alla scheda arriva prima ai suoi ascoltatori, che dal vero non lo vedrebbero.
  114 |      */
  115 |     tastiera: (superficie.keyboard || paginaDi(scheda)?.keyboard || null),
  116 |     /** Ogni pannello del menu aperto, principale e sottomenu. */
  117 |     pannelli: locator(SELETTORI.pannelli),
  118 |     principale: locator(SELETTORI.principale),
  119 |     /** La prima voce del pannello principale: la prima icona della griglia, che sta sempre in cima (#1434, #2555). */
  120 |     primaVoce: locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:visible').first(),
  121 |     /** La prima proposta del correttore: il primo testo del menu, subito sotto la griglia delle icone (#2555). */
  122 |     primaCorrezione: locator('.sn-menu:not(.sn-menu-sub) > .sn-menu-griglia + .sn-menu-correction'),
  123 |     /** Le voci: le icone della griglia (il nome sta nell'icona, nascosto alla vista) e le voci scritte dei sottomenu. */
  124 |     voci: locator(SELETTORI.voci),
  125 |     voce,
  126 |     /** Clic su una voce per il suo nome, aprendo prima il «+» se sta fra le rare. */
  127 |     scegli,
  128 |     /** Tasto destro sull'icona (nome o locator) e clic sulla variante col testo dato. */
  129 |     variante,
  130 |     /** Le voci scritte dalla pagina come le elencava il menu a testo: ogni icona seguita dalle sue varianti. */
  131 |     vociScritte: async () => {
  132 |       const icone = locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow):not([data-sn-icon-id])');
  133 |       const out = [];
  134 |       for (let i = 0, n = await icone.count(); i < n; i++) {
  135 |         const b = icone.nth(i);
  136 |         out.push(await b.getAttribute('aria-label'));
  137 |         if ((await b.getAttribute('data-sn-varianti')) !== '1') continue;
  138 |         await scegli(b, { button: 'right' });
  139 |         await locator('.sn-menu-sub').first().waitFor({ state: 'visible', timeout: 2000 });
  140 |         out.push(...(await locator('.sn-menu-sub .sn-menu-item:not([data-sn-comune])').allTextContents()).map((t) => t.trim()));
  141 |         await chiudiSub();
  142 |       }
  143 |       return out;
  144 |     },
  145 |     /** Vero se `testo` è un'icona del menu o una variante nel menu di un'icona (che resta aperto). */
  146 |     haVoce: async (testo) => (await voce(testo).count()) > 0 || !!(await fraLeVarianti(testo)),
  147 |     /** I nomi delle icone del menu principale, in ordine, anche quelle dietro il «+» (per `expect.poll`). */
  148 |     nomi: () => locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)')
  149 |       .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))),
```