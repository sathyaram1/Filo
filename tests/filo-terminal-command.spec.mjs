// #146.6 — Filo esegue comandi da terminale con livello di sicurezza dal comando.
//
// Contratto della spec (asserisce il SUCCESSO, non l'assenza di errore):
//   • modalità terminale spenta → nessun comando viene eseguito;
//   • "ls/echo" (sola lettura) esegue subito e l'output torna mostrato in chat;
//   • "git push", "mkdir" (modifica recuperabile) NON eseguono senza conferma;
//     dopo la conferma eseguono davvero;
//   • "rm …", un comando inventato e una concatenazione che CONTIENE un comando
//     rischioso richiedono di digitare "conferma" (livello 3);
//   • una concatenazione di soli comandi sicuri (es. `cd x && ls`, #201) NON
//     chiede conferma: il livello è il massimo dei pezzi, non 3 d'ufficio;
//   • il livello è deciso dal main sul comando effettivo, mai dall'LLM.
// Se un costo parte, chiede o vuole «conferma» lo decide SN_AUTONOMIA (#530): qui
// i comandi arrivano in un compito che ha letto una ricerca sul web, dove a
// Normale ogni costo ha la sua risposta (1 subito, 2 un OK, 3 «conferma»).

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmWords } from './helpers/confirm.mjs';
import { tempCanonico, cartellaTemporanea } from './helpers/percorsi.mjs';
import path from 'node:path';
import fs from 'node:fs';

const NEWTAB = 'filo://newtab/';

// Esegue un'azione Filo nel main, come farebbe la chat (handleFiloChat).
const DOPO_UNA_RICERCA = { contesto: [{ type: 'CERCA_WEB', query: 'x', _output: { results: [{ url: 'https://esempio.test/' }] } }] };
const execAction = (app, action, opts = DOPO_UNA_RICERCA) =>
  app.evaluate((_electron, { action, opts }) =>
    globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });

// Conferma un'azione sospesa (popup livello 2 / "conferma" digitata livello 3).
const confirmAction = (page, action) =>
  page.evaluate(async (a) =>
    chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a }), action);

// Attiva la modalità terminale (preferenza livello 2): la confermiamo subito.
const enableTerminal = (page) =>
  confirmAction(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });

test('modalità terminale spenta → il comando NON viene eseguito', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  // Accesa di serie (#892): chi l'ha spenta resta protetto dal blocco rigido.
  await confirmAction(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'off' });
  const r = await execAction(app, { type: 'ESEGUI_COMANDO', comando: 'echo ciao' });
  expect(r.executed).toBe(false);
  expect(r.output?.blocked).toBe('disabled');
});

test('livello 1 (sola lettura) esegue subito e cattura l’output', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  const r = await execAction(app, { type: 'ESEGUI_COMANDO', comando: 'echo ciao-filo' });
  expect(r.executed).toBe(true);
  expect(r.output.stdout).toContain('ciao-filo');
  expect(r.output.command).toBe('echo ciao-filo');
});

test('livello 2 (mkdir) non esegue senza conferma; la conferma crea la cartella', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  const dir = path.join(tempCanonico(), `filo-cmd-${Date.now()}`);
  const action = { type: 'ESEGUI_COMANDO', comando: `mkdir "${dir}"` };

  try {
    // Senza conferma: livello 2, non esegue, la cartella non esiste.
    const r = await execAction(app, action);
    expect(r.executed).toBe(false);
    expect(r.needsConfirm).toBe(2);
    expect(fs.existsSync(dir)).toBe(false);

    // Con la conferma dell'utente: esegue davvero.
    const c = await confirmAction(page, action);
    expect(c.executed).toBe(true);
    expect(fs.existsSync(dir)).toBe(true);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('git push è livello 2 (popup), ma senza conferma non parte', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  const r = await execAction(app, { type: 'ESEGUI_COMANDO', comando: 'git push' });
  expect(r.executed).toBe(false);
  expect(r.needsConfirm).toBe(2);
  expect(r.describe).toContain('git push');
});

test('rm e una concatenazione che lo contiene vogliono le parole, anche dopo una lettura; un comando inventato un clic', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  // La concatenazione è un «per sempre» SOLO se contiene un comando che cancella (qui `rm`): il massimo dei pezzi
  // vince. Una sequenza di sole letture è gestita dal test successivo (#201).
  // Il comando sconosciuto dopo una lettura è costo 3: un clic (D-122). Cancellare per sempre vuole le parole a
  // conversazione pulita e dopo una lettura, che il riquadro nomina (#1908).
  const sconosciuto = await execAction(app, { type: 'ESEGUI_COMANDO', comando: 'comandoinventato' });
  expect(sconosciuto.executed).toBe(false);
  expect(sconosciuto.needsConfirm).toBe(2);
  for (const comando of ['rm qualcosa', 'echo a && rm b']) {
    const r = await execAction(app, { type: 'ESEGUI_COMANDO', comando }, {});
    expect(r.executed, comando).toBe(false);
    expect(r.needsConfirm, comando).toBe(3);
    expect(r.riquadro.letture, comando).toEqual([]);
  }
  for (const comando of ['rm qualcosa', 'echo a && rm b']) {
    const r = await execAction(app, { type: 'ESEGUI_COMANDO', comando });
    expect(r.executed, comando).toBe(false);
    expect(r.no, comando).toBeFalsy();
    expect(r.needsConfirm, comando).toBe(3);
    expect(r.riquadro.letture.length, comando).toBeGreaterThan(0);
  }
});

test('#390 — i git che scartano lavoro non salvato costano come un comando che cancella, anche mascherati', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  // Il costo lo decide il main sul comando EFFETTIVO: le forme che buttano via modifiche non salvate costano come rm
  // anche riscritte con virgolette/barre che la shell rimuove (scenario "comando suggerito da una pagina ostile").
  const costo = (comando) => app.evaluate((_e, c) => globalThis.SN_ACTION_LEVELS.costoFor({ type: 'ESEGUI_COMANDO', comando: c }), comando);
  for (const comando of [
    'git checkout .', 'git checkout "."', "git checkout '.'",
    'git checkout .""', "git checkout ''.", 'git checkout ./',
    'git checkout -- src/app.js', 'git checkout README.md',
    'git stash drop', 'git stash "drop"', "git stash d''rop", 'git stash clear',
  ]) {
    // Buttare via per sempre è costo 4 (#1313): le parole del riquadro, come rm.
    const r = await execAction(app, { type: 'ESEGUI_COMANDO', comando }, {});
    expect(r.executed, comando).toBe(false);
    expect(r.needsConfirm, comando).toBe(3);
    expect(await costo(comando), comando).toBe(4);
    // D-122 (#1908): dopo una lettura le stesse parole, e il riquadro nomina cosa ha letto.
    const letto = await execAction(app, { type: 'ESEGUI_COMANDO', comando });
    expect(letto.executed, comando).toBe(false);
    expect(letto.needsConfirm, comando).toBe(3);  }
  // Cambio/creazione ramo e salvataggio stash: nessun lavoro perso, costo più basso.
  for (const comando of ['git checkout main', 'git checkout "main"', 'git checkout -b nuovo origin/main', 'git stash', 'git stash pop']) {
    const r = await execAction(app, { type: 'ESEGUI_COMANDO', comando });
    expect(r.executed, comando).toBe(false);
    expect(r.needsConfirm, comando).toBe(2);
    expect(await costo(comando), comando).toBeLessThan(3);
  }
});

test('#201 — una concatenazione di soli comandi sicuri esegue senza conferma', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  // `cd <tmp> <sep> echo <marker>`: due letture concatenate. Prima del fix #201
  // il solo separatore la portava a livello 3 ("conferma" per un'azione
  // irreversibile); ora il livello è il massimo dei pezzi (1) → esegue subito.
  //
  // Il separatore è quello che capisce la shell che gira DAVVERO (la sceglie
  // src/main/services/terminal.js in base alla piattaforma): Windows PowerShell
  // 5.1 non conosce `&&` e lo rifiuta come errore di sintassi, quindi lì il
  // comando non uscirebbe mai — e il rosso parlerebbe della shell, non del
  // livello di sicurezza, che è la cosa in prova qui. Che `&&` valga 1 su una
  // sequenza di sole letture lo verifica tests/unit/cmdClassify.test.mjs, che è
  // logica pura e gira uguale ovunque.
  const separatore = process.platform === 'win32' ? ';' : '&&';
  const marker = `filo201-${Date.now()}`;
  const r = await execAction(app, {
    type: 'ESEGUI_COMANDO',
    comando: `cd "${tempCanonico()}" ${separatore} echo ${marker}`,
  });
  expect(r.executed).toBe(true);
  expect(r.needsConfirm).toBeFalsy();
  expect(r.output.stdout).toContain(marker);
});

test('#516 — una lettura composta (conteggio, controllo che la cartella esista) esegue senza conferma', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  const dir = cartellaTemporanea('filo516-');
  for (const f of ['a.txt', 'b.txt', 'c.txt']) fs.writeFileSync(path.join(dir, f), 'x');
  try {
    // La forma della segnalazione nella shell che gira davvero; fuori da Windows
    // lo stesso gruppo è una sottoshell.
    const comando = process.platform === 'win32'
      ? `if (Test-Path "${dir}") { (Get-ChildItem "${dir}").Count }`
      : `(ls "${dir}" | wc -l)`;
    const r = await execAction(app, { type: 'ESEGUI_COMANDO', comando });
    expect(r.needsConfirm).toBeFalsy();
    expect(r.executed).toBe(true);
    expect(r.output.stdout.trim()).toBe('3');

    // Lo stesso costrutto con dentro una cancellazione resta a «conferma» (dopo una lettura è un no), e il file c'è ancora.
    const file = path.join(dir, 'a.txt');
    for (const pericoloso of [`if (Test-Path "${file}") { Remove-Item "${file}" }`, `ls (Remove-Item "${file}")`]) {
      const p = await execAction(app, { type: 'ESEGUI_COMANDO', comando: pericoloso }, {});
      expect(p.executed, pericoloso).toBe(false);
      expect(p.needsConfirm, pericoloso).toBe(3);
      const letto = await execAction(app, { type: 'ESEGUI_COMANDO', comando: pericoloso });
      expect(letto.executed, pericoloso).toBe(false);
    }
    expect(fs.existsSync(file)).toBe(true);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('UI: l’output di un comando livello 1 compare nella bolla di chat', async ({ openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  const action = {
    type: 'ESEGUI_COMANDO', comando: 'echo ciao',
    _output: { command: 'echo ciao', stdout: 'ciao\n', stderr: '', code: 0, truncated: false, timedOut: false },
  };
  await page.evaluate((a) => {
    const host = document.createElement('div');
    host.id = 'test-actions';
    document.body.appendChild(host);
    window.__filoDashActions.renderActions(host, [a]);
  }, action);
  await expect(page.locator('#test-actions .dash-cmd-line')).toContainText('$ echo ciao');
  await expect(page.locator('#test-actions .dash-cmd-output')).toContainText('ciao');
});

test('UI livello 3: scritte le parole del riquadro il comando esegue e l’output compare in chat', async ({ openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  // Come la porta la chat: la domanda col suo riquadro (#1908).
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.id = 'test-actions';
    document.body.appendChild(host);
    window.__filoDashActions.renderActions(host, [{
      type: 'ESEGUI_COMANDO', comando: 'echo confermato',
      _confirm: { level: 3, text: 'Eseguire nel terminale:\necho confermato', riquadro: window.SN_RIQUADRO.comando({ comando: 'echo confermato' }) },
    }]);
  });

  const btn = page.locator('#test-actions .dash-action-btn');
  await expect(btn).toContainText('echo confermato');
  await btn.click();

  await expect(page.locator(CONFIRM_HOST)).toBeVisible();
  // bloccato finché non si scrivono le parole
  await expect.poll(async () => (await confirmState(page)).okDisabled).toBe(true);
  await fillConfirmWords(page);
  await expect.poll(async () => (await confirmState(page)).okDisabled).toBe(false);
  await clickConfirm(page, 'danger');

  // Successo: l'output del comando appena eseguito compare nella bolla.
  await expect(page.locator('#test-actions .dash-cmd-output')).toContainText('confermato');
});

// Una domanda da scrivere salvata da una versione di prima non ha il riquadro: vale no, e un avviso lo dice.
test('UI livello 3 senza riquadro (da una versione di prima): un avviso dice di chiederlo di nuovo, e niente parte', async ({ openTab }) => {
  const page = await openTab(NEWTAB);
  await enableTerminal(page);
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.id = 'test-vecchia';
    document.body.appendChild(host);
    window.__filoDashActions.renderActions(host, [{
      type: 'ESEGUI_COMANDO', comando: 'echo vecchia', _confirm: { level: 3, text: 'Eseguire nel terminale:\necho vecchia' },
    }]);
  });
  await page.locator('#test-vecchia .dash-action-btn').click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible();
  const s = await confirmState(page);
  expect(s.title).toBe('Da chiedere di nuovo');
  expect(s.hasInput).toBe(false);
  await clickConfirm(page, 'ok');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect(page.locator('#test-vecchia .dash-cmd-output')).toHaveCount(0);
});
