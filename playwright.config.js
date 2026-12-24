// Config Playwright per Filo (Electron).
// I test usano _electron.launch via fixtures/electron.js — questo file
// configura solo timeout/retries/output paths.

import { basename } from 'node:path';
import { defineConfig } from '@playwright/test';
import { passaAlNodeDelProgetto } from './scripts/lib/node-del-progetto.cjs';
import { usaSchermoDelLavoratore } from './scripts/lib/schermo-virtuale.mjs';
import { senzaFirma } from './scripts/lib/git-senza-firma.cjs';

// Solo il comando di Playwright: i lavoratori ereditano il suo Node, e una prova che importa questo file non si rilancia.
// `__dirname`: Playwright carica la config come CommonJS, e con `import.meta` non si carica più.
if (/^(cli\.js|playwright)$/.test(basename(process.argv[1] || ''))) passaAlNodeDelProgetto(__dirname);

// Con `--workers` > 1 nel contenitore ogni lavoratore apre Electron sullo schermo virtuale suo (#2133).
usaSchermoDelLavoratore();

// I depositi git delle prove non firmano: lo dice scripts/lib/git-senza-firma.cjs.
Object.assign(process.env, senzaFirma(process.env));

// Finestre invisibili per TUTTA la suite (vedi src/main/test-window-mode.js).
// Sta qui e non nella fixture perché una cinquantina di spec lancia Electron per
// conto proprio (`tests/agent/driver.mjs`, `_electron.launch` diretto) e la
// fixture non li copre: bastava uno di quelli per far comparire una finestra a
// schermo per dieci secondi in mezzo a `npm test`. Questo file lo carica ogni
// worker, e ogni lancio eredita l'ambiente del worker → nessuna via di mezzo.
// `FILO_TEST_VISIBLE=1` rimette la finestra a schermo quando la si vuole vedere.
//
// Restano visibili anche i modi in cui GUARDARE l'app È lo scopo del comando
// (`--headed`, `--ui`, `--debug`): nasconderli sarebbe un comando che promette
// una cosa e ne fa un'altra. `npm run test:headed` passa proprio di qui.
//
// ATTENZIONE, ci si sbaglia facilmente: questo file viene rivalutato DENTRO
// OGNI WORKER, e al worker arriva l'ambiente ma NON gli argomenti della riga di
// comando (il suo `argv` è solo `node …/workerProcessEntry.js`). Quindi non
// basta "non nascondere" quando si vede `--headed`: il worker non lo vedrebbe e
// si rimetterebbe il nascondimento da solo. Il riconoscimento va TRADOTTO in una
// variabile d'ambiente, che i worker ereditano.
if (process.argv.some((a) => a === '--headed' || a === '--ui' || a === '--debug')) {
  process.env.FILO_TEST_VISIBLE = '1';
}
if (process.env.FILO_TEST_VISIBLE !== '1') process.env.FILO_HIDE_WINDOW = '1';
// Ogni Filo aperto da una prova parte già accolto (src/main/shim/storage.js); chi prova l'accoglienza passa '0'.
process.env.FILO_TEST_ACCOLTO = '1';
// Bacheca e Deck builder (#1592) nelle prove sono aperti a tutti, anche dove Filo si lancia senza la fixture; chi prova
// la pausa li chiude con l'opzione `inPausaAperte` della fixture.
process.env.FILO_TEST_IN_PAUSA_APERTE = '1';
// La home nascosta pronta per la scheda nuova (#1128) è una pagina in più che conta come home: le prove che contano o
// cercano le viste partono senza; tests/riserva-nuova-scheda.spec.mjs la riaccende. `=1` la tiene accesa ovunque.
if (process.env.FILO_RISERVA_NUOVA_SCHEDA !== '1') process.env.FILO_RISERVA_NUOVA_SCHEDA = '0';
// Lo stesso per la voce del menu Impostazioni preparata a menu aperto (#1129): tests/riserva-menu-impostazioni.spec.mjs
// la riaccende con `envInPiu`.
if (process.env.FILO_PREPARA_IMPOSTAZIONI !== '1') process.env.FILO_PREPARA_IMPOSTAZIONI = '0';
// E per la pagina del link sotto il mouse (#1986), che è una richiesta e una vista in più:
// tests/pagina-precostruita.spec.mjs la riaccende con `envInPiu`.
if (process.env.FILO_PAGINA_PRONTA !== '1') process.env.FILO_PAGINA_PRONTA = '0';

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.(js|mjs)$/,
  // Le prove dei giri di verifica (tests/verifica/<numero>/) restano nel ramo
  // ma NON entrano nella suite completa: quelle di un solo feedback costano
  // otto minuti e mezzo (misurato il 9/09/2026 su #495), e la suite completa
  // dal 2026-09-15 gira SOLO in GitHub Actions, a ogni fusione su main
  // (suite.yml): nessun ruolo e nessuna sessione la lancia.
  // Si lanciano per numero (`npx playwright test tests/verifica/<numero>`:
  // il filtro si spegne da solo quando la cartella è nominata sulla riga di
  // comando), oppure tutte con FILO_TEST_VERIFICA=1.
  testIgnore: (process.env.FILO_TEST_VERIFICA === '1' || process.argv.some((a) => /tests[\\/]verifica/.test(a)))
    ? []
    : [/[\\/]tests[\\/]verifica[\\/]/],
  // In GitHub (CI=true) una prova lasciata «a fuoco» fa girare solo sé stessa: la suite risulterebbe verde e il
  // commit si pubblicherebbe senza essere provato. Lì si rifiuta; in locale resta lo strumento di chi prova.
  forbidOnly: !!process.env.CI,
  globalSetup: './tests/fixtures/prima-della-corsa.mjs',
  timeout: 60_000,
  expect: { timeout: 5_000 },
  fullyParallel: false, // 1 worker: Electron + globalShortcut non amano la concorrenza
  workers: 1,
  // La suite lancia+chiude Electron centinaia di volte in serie (misura in
  // tests/suite-misura.json: più di mezz'ora in cloud, quasi sette ore sulla macchina di chi
  // sviluppa Filo, con un solo worker). Sotto questo
  // carico prolungato, una manciata di spec sensibili al timing falliscono in
  // modo NON deterministico (stile computato non ancora applicato, page chiusa
  // durante un evaluate, suggestion spellcheck lente): ogni spec passa quando
  // gira da sola, ma il blip cambia run-per-run. Con retries:0 un singolo blip
  // tingeva di rosso l'intera `npm test` delle routine cloud (falsi "main rotto",
  // feedback errati). Con 2 retry il blip occasionale viene assorbito al re-run,
  // mentre una regressione VERA continua a fallire tutti e 3 i tentativi → resta
  // rossa. I retry rigirano solo gli spec falliti, non l'intera suite.
  retries: 2,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'tests/.report' }]],
  use: {
    trace: 'on-first-retry',
    actionTimeout: 10_000,
  },
});
