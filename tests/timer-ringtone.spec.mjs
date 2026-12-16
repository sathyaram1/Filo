// Feature: suoneria del timer.
//
// Verifica:
// (a) Alla scadenza di un timer, il contenitore live mostra data-ringing="1"
//     (stato "squilla" osservabile senza audio, perché WebAudio non suona
//     in ambiente headless — ma la presenza dello stato è testabile).
// (b) Il timer rimane visibile dopo la scadenza (non scompare).
// (c) Il pulsante "Ferma" rimuove lo stato ringing.
// (d) La preferenza timerRingtone si salva nello storage e persiste al reload.

import { test, expect } from './fixtures/electron.mjs';

// Trova e restituisce la Page della newtab (dashboard).
async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  let win = null;
  while (Date.now() < deadline) {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  expect(win, 'newtab non trovata entro 10s').toBeTruthy();
  await win.waitForLoadState('domcontentloaded');
  return win;
}

test('timer alla scadenza: stato ringing visibile e stop lo rimuove', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);

  // Crea un timer che scade tra 2 secondi tramite il messaggio IPC diretto.
  const msgType = await page.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await page.evaluate(async (type) => {
    await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type, label: 'Test timer', seconds: 2 }, resolve);
    });
  }, msgType);

  // Aspetta che il timer appaia nella colonna live.
  await expect(page.locator('#accade .dash-carta[data-tipo="timer"]')).toHaveCount(1, { timeout: 4_000 });

  // Aspetta che il timer scada e passi in stato ringing (timeout 6s).
  // Il contenitore live riceve data-ringing="1" quando almeno un timer squilla.
  await expect
    .poll(
      () => page.evaluate(() => document.getElementById('accade').dataset.suona),
      { timeout: 6_000, intervals: [200] },
    )
    .toBe('1');

  // (b) Il timer è ancora visibile (card con data-ringing="1" presente).
  await expect(page.locator('#accade .dash-carta[data-suona="1"]')).toBeVisible();

  // (c) Il pulsante "Ferma" è visibile e funzionante.
  const stopBtn = page.locator('#accade .dash-carta[data-suona="1"] .dash-carta-az.principale');
  await expect(stopBtn).toBeVisible();

  // Strade equivalenti: il suono lo fa la shell, e il "Ferma" della scheda
  // dev'essere valido quanto il chip in cima alla finestra.
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 8_000 });
  await stopBtn.click();
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(false);

  // Dopo "Ferma" il timer è rimosso e lo stato ringing torna a "0".
  await expect
    .poll(
      () => page.evaluate(() => document.getElementById('accade').dataset.suona),
      { timeout: 4_000, intervals: [200] },
    )
    .toBe('0');

  // La card del timer non è più presente.
  await expect(page.locator('#accade .dash-carta[data-suona="1"]')).toHaveCount(0);
});

test('preferenza timerRingtone: si salva e persiste al reload', async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#timerRingtone', { timeout: 8_000 });

  // Il controllo esiste.
  await expect(page.locator('#timerRingtone')).toHaveCount(1);
  await expect(page.locator('#timerRingtonePreview')).toHaveCount(1);

  // Cambia la suoneria a "Carillon".
  await page.locator('#timerRingtone').selectOption('chime');
  await expect(page.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });

  // Persiste nello storage.
  await expect
    .poll(
      () => page.evaluate(async () => (await window.SN_STORAGE.getSettings()).timerRingtone),
      { timeout: 4_000 },
    )
    .toBe('chime');

  // Sopravvive a un reload.
  await page.reload();
  await page.waitForSelector('#timerRingtone', { timeout: 8_000 });
  await expect(page.locator('#timerRingtone')).toHaveValue('chime');
});

// Il caso del feedback #667: il timer scade mentre l'utente NON ha davanti la
// pagina Nuova scheda. Prima la suoneria viveva solo lì dentro, e senza quella
// pagina aperta la scadenza passava in silenzio.
test('il timer suona anche senza la pagina Nuova scheda aperta', async ({ app, shell, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await openTab('filo://preferences/preferences.html');
  await expect(shell.locator('.tab')).toHaveCount(2, { timeout: 8_000 });

  // Via la Nuova scheda: resta solo una pagina che di timer non sa nulla.
  await shell.evaluate(async () => {
    const stato = await new Promise((r) => { window.filoShell.tabs.onUpdate(r); });
    const nt = stato.tabs.find((t) => String(t.url || '').startsWith('filo://newtab'));
    if (nt) window.filoShell.tabs.close(nt.id);
  });
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  expect(app.windows().some((w) => w.url().startsWith('filo://newtab'))).toBe(false);

  const tipo = await shell.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await shell.evaluate(
    (t) => window.filoShell.message({ type: t, label: 'Uova sode', seconds: 2 }),
    tipo,
  );

  // La suoneria parte davvero: non basta il flag, l'audio dev'essere acceso.
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  await expect(shell.locator('#ring-ind-label')).toHaveText('Uova sode — scaduto');
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(true);
  expect(await shell.evaluate(() => window.SN_SOUNDS.state())).toBe('running');

  // Il chip è la via per farla smettere da qualunque scheda.
  await shell.locator('#ring-indicator').click();
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(false);

  // E resta zitta: la scadenza è stata consumata, non solo silenziata a video.
  await shell.waitForTimeout(1500);
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(false);
});

// Due scadenze insieme: il chip non può dire il nome di una sola, e il gesto
// che ferma dev'essere uno solo — zittire una e lasciar suonare l'altra non è
// «ferma la suoneria».
test('due timer scaduti insieme: un solo chip, un solo gesto per fermarli', async ({ shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const tipo = await shell.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await shell.evaluate(async (t) => {
    await window.filoShell.message({ type: t, label: 'Pasta', seconds: 2 });
    await window.filoShell.message({ type: t, label: '', seconds: 2 });
  }, tipo);

  await expect(shell.locator('#ring-ind-label')).toHaveText('2 scadenze', { timeout: 10_000 });
  await shell.locator('#ring-indicator').click();
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });

  // Nessuna delle due torna a suonare: erano due, e le abbiamo fermate tutte.
  await shell.waitForTimeout(1500);
  await expect(shell.locator('#ring-indicator')).toBeHidden();
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(false);
});

// Il chip vive nella fila di tab perché la pagina non la copre mai, tranne a
// tutto schermo: lì la view prende tutta la finestra e la suoneria partiva
// senza nessun pulsante da premere (nemmeno un tasto la fermava).
test('a tutto schermo la scadenza fa rientrare la pagina, e il chip torna a portata', async ({ app, shell }) => {
  const statoFinestra = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    return { pieno: w._filoTabs.contentFullscreen, y: t ? t.view.getBounds().y : null };
  });

  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w._filoTabs.setContentFullscreen(true);
  });
  expect((await statoFinestra()).pieno).toBe(true);

  const tipo = await shell.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await shell.evaluate(
    (t) => window.filoShell.message({ type: t, label: 'Forno', seconds: 2 }),
    tipo,
  );

  // Senza la correzione resta a tutto schermo e questo poll scade.
  await expect.poll(() => statoFinestra().then((s) => s.pieno), { timeout: 20_000 }).toBe(false);
  const dopo = await statoFinestra();
  expect(dopo.y, 'la pagina deve ripartire sotto la striscia dei tab').toBeGreaterThan(0);

  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  await shell.locator('#ring-indicator').click();
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(false);
});

// Il tutto schermo può arrivare DOPO la scadenza (un video aperto mentre la
// suoneria va): la striscia col chip tornerebbe sotto la pagina e il rumore
// resterebbe senza interruttore, come prima della correzione.
test('tutto schermo a suoneria già in corso: la pagina rientra lo stesso', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const pieno = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return w._filoTabs.contentFullscreen;
  });

  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const tipo = await shell.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await shell.evaluate((t) => window.filoShell.message({ type: t, label: 'Forno', seconds: 2 }), tipo);
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });

  // La scadenza è ormai annunciata: se il rientro valesse solo per quell'istante,
  // da qui in poi il tutto schermo resterebbe.
  await shell.waitForTimeout(12_000);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w._filoTabs.setContentFullscreen(true);
  });

  await expect.poll(pieno, { timeout: 20_000 }).toBe(false);
  await shell.locator('#ring-indicator').click();
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(false);
});

// Una finestra incognito è una finestra di Filo come le altre: ci si chiede un
// timer allo stesso modo, e i suoi timer vivono solo nella sua vista dello
// storage. Se non suonasse lei, non suonerebbe nessuno.
test('la finestra incognito fa sentire le sue scadenze, e da sola', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await shell.evaluate(() => window.filoShell.openIncognito());

  const scadenza = Date.now() + 15_000;
  let incog = null;
  while (Date.now() < scadenza && !incog) {
    incog = app.windows().find((p) => { try { return p.url().includes('incognito=1'); } catch (_) { return false; } }) || null;
    if (!incog) await new Promise((r) => setTimeout(r, 150));
  }
  expect(incog, 'la finestra incognito deve aprirsi').toBeTruthy();
  await incog.waitForLoadState('domcontentloaded').catch(() => {});

  const tipo = await incog.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await incog.evaluate((t) => window.filoShell.message({ type: t, label: 'Riso', seconds: 2 }), tipo);

  await expect(incog.locator('#ring-indicator')).toBeVisible({ timeout: 15_000 });
  expect(await incog.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(true);
  expect(await incog.evaluate(() => window.SN_SOUNDS.state())).toBe('running');

  // La finestra normale non vede quella scadenza: due finestre che suonano lo
  // stesso motivo sfasate sarebbero peggio del silenzio.
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(false);
  await expect(shell.locator('#ring-indicator')).toBeHidden();

  await incog.locator('#ring-indicator').click();
  await expect(incog.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
  await incog.waitForTimeout(1200);
  expect(await incog.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(false);
});

// Due finestre della stessa vista vedono la stessa scadenza. Se suonassero tutte
// e due sarebbero due copie dello stesso motivo, sfasate fra loro: ne suona una
// sola, e il turno passa se quella che suona se ne va.
test('due finestre, una sola suoneria, e il turno passa a chi resta', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await shell.evaluate(() => window.filoShell.openIncognito());
  await shell.evaluate(() => window.filoShell.openIncognito());

  const incognite = () => app.windows().filter((p) => {
    try { return p.url().includes('incognito=1'); } catch (_) { return false; }
  });
  const limite = Date.now() + 20_000;
  let due = incognite();
  while (Date.now() < limite && due.length < 2) {
    await new Promise((r) => setTimeout(r, 150));
    due = incognite();
  }
  expect(due.length, 'due finestre incognito devono potersi aprire').toBe(2);
  for (const p of due) await p.waitForLoadState('domcontentloaded').catch(() => {});

  const tipo = await due[0].evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await due[0].evaluate((t) => window.filoShell.message({ type: t, label: 'Riso', seconds: 2 }), tipo);

  // Il pulsante che ferma sta in tutte e due: l'utente può essere davanti a una
  // qualunque, e un rumore senza interruttore a portata è la lamentela di prima.
  await expect(due[0].locator('#ring-indicator')).toBeVisible({ timeout: 15_000 });
  await expect(due[1].locator('#ring-indicator')).toBeVisible({ timeout: 15_000 });

  await due[0].waitForTimeout(1500);
  const suona = async (p) => p.evaluate(() => window.SN_SOUNDS.isRinging());
  const stato = [await suona(due[0]), await suona(due[1])];
  expect(stato.filter(Boolean).length, 'una scadenza sola, una suoneria sola').toBe(1);

  const [chiSuona, altra] = stato[0] ? [due[0], due[1]] : [due[1], due[0]];
  // La chiusura si programma e non si aspetta: chiuderebbe la pagina in cui sta
  // girando questa evaluate, e la chiamata resterebbe appesa per sempre.
  await chiSuona.evaluate(() => { setTimeout(() => window.filoShell.window.close(), 0); }).catch(() => {});
  await expect.poll(() => chiSuona.isClosed(), { timeout: 15_000 }).toBe(true);
  // Chi resta prende il turno: la scadenza è ancora viva, e nessuno l'ha fermata.
  await expect.poll(() => suona(altra), { timeout: 20_000 }).toBe(true);

  await altra.locator('#ring-indicator').click();
  await expect(altra.locator('#ring-indicator')).toBeHidden({ timeout: 6_000 });
  await altra.waitForTimeout(1200);
  expect(await suona(altra)).toBe(false);
});

// Una scadenza si fa sentire solo da una finestra che la vede, e non è detto
// che ce ne sia una: chiudere la finestra normale mentre una incognito è aperta
// non spegne Filo, e l'incognito le scadenze normali non le vede. Senza la
// garanzia, il timer scade vivo e muto, com'era prima di #667.
test('senza una finestra che la vede, la scadenza se ne fa aprire una', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });

  const tipo = await shell.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await shell.evaluate((t) => window.filoShell.message({ type: t, label: 'Pasta', seconds: 12 }), tipo);

  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect
    .poll(() => app.windows().some((p) => { try { return p.url().includes('incognito=1'); } catch (_) { return false; } }), { timeout: 20_000 })
    .toBe(true);

  // Via la finestra normale, l'unica che quella scadenza la vedeva.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.close();
  });
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), { timeout: 15_000 })
    .toBeGreaterThan(0);

  const chiSuona = async () => {
    for (const p of app.windows()) {
      try {
        if (!p.url().includes('shell.html')) continue;
        if (await p.evaluate(() => !!(window.SN_SOUNDS && window.SN_SOUNDS.isRinging()))) return p;
      } catch (_) { /* finestra in chiusura o non ancora pronta */ }
    }
    return null;
  };
  await expect.poll(async () => !!(await chiSuona()), { timeout: 40_000 }).toBe(true);

  const suonante = await chiSuona();
  expect(await suonante.evaluate(() => window.SN_SOUNDS.state()), "l'audio dev'essere acceso davvero").toBe('running');
  await expect(suonante.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  await suonante.locator('#ring-indicator').click();
  await expect(suonante.locator('#ring-indicator')).toBeHidden({ timeout: 6_000 });
});

// #1877.2 — calmata la suoneria (#1267) non c'è più rumore da fermare: un timer dimenticato da ore non deve far uscire
// dal tutto schermo chi guarda un video, né riaprire una finestra. Una scadenza fresca sì, nello stesso giro.
const suonaDaMinuti = (app, minuti) => app.evaluate(async (_e, m) => {
  const da = new Date(Date.now() - m * 60_000).toISOString();
  await globalThis.SN_STORAGE.updateSettings({ suoneriaDurata: { minuti: 1, bipMinuti: 1 } });
  await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS,
    [{ id: 't-quieto', kind: 'timer', label: 'Pasta', createdAt: da, endsAt: da, ringing: true, suonaDa: da }]);
}, minuti);

test('suoneria calmata: il tutto schermo resta, finché una scadenza fresca suona', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const pieno = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return w._filoTabs.contentFullscreen;
  });
  const metti = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w._filoTabs.setContentFullscreen(true);
  });
  const passate = () => app.evaluate(async () => { for (let i = 0; i < 3; i++) await globalThis.__filoAlarmWatcher._tick(); });
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });

  // Scaduto da tre ore: suoneria e bip finiti da un pezzo.
  await suonaDaMinuti(app, 180);
  await metti();
  await passate();
  expect(await pieno(), 'un timer calmato non interrompe il video').toBe(true);
  // L'avviso per fermarlo resta, anche se tace.
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });

  // Nei bip si sente ancora: la pagina rientra.
  await suonaDaMinuti(app, 1.5);
  await passate();
  expect(await pieno(), 'nei minuti dei bip il pulsante deve tornare a portata').toBe(false);
});

test('suoneria calmata: nessuna finestra si riapre da sola', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await suonaDaMinuti(app, 180);
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect
    .poll(() => app.windows().some((p) => { try { return p.url().includes('incognito=1'); } catch (_) { return false; } }), { timeout: 20_000 })
    .toBe(true);
  const normali = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w.isDestroyed() && w._filoTabs && !w._filoIncognito).length);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).close();
  });
  await expect.poll(normali, { timeout: 10_000 }).toBe(0);

  await app.evaluate(async () => { for (let i = 0; i < 3; i++) await globalThis.__filoAlarmWatcher._tick(); });
  expect(await normali(), 'un timer che non suona più non riapre la finestra').toBe(0);

  // Una scadenza che suona davvero se ne fa aprire una, come prima.
  await suonaDaMinuti(app, 0);
  await app.evaluate(async () => { await globalThis.__filoAlarmWatcher._tick(); });
  await expect.poll(normali, { timeout: 15_000 }).toBe(1);
});

// Garantire una finestra mentre qualcosa suona non deve impedire di uscire: chi
// chiede di chiudere Filo con un timer che squilla se lo vedrebbe riaprire da
// solo, e l'uscita non finirebbe mai.
test('chiuso Filo con la suoneria in corso, nessuna finestra torna su', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });

  const tipo = await shell.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await shell.evaluate((t) => window.filoShell.message({ type: t, label: 'Pasta', seconds: 2 }), tipo);
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 15_000 });
  expect(await shell.evaluate(() => window.SN_SOUNDS.isRinging())).toBe(true);

  // L'uscita è cominciata (è il momento in cui Electron avvisa) e le finestre
  // sono andate: da qui in poi la scadenza che suona non deve riaprirne una.
  const rimaste = await app.evaluate(async ({ app: elettron, BrowserWindow }) => {
    elettron.emit('before-quit', { preventDefault() {} });
    for (const w of BrowserWindow.getAllWindows()) { try { w.destroy(); } catch (_) {} }
    // Il watcher passa ogni pochi secondi: qui lo si fa passare adesso, più
    // volte, invece di sperare che capiti dentro la finestra di tempo giusta.
    for (let i = 0; i < 3; i++) await globalThis.__filoAlarmWatcher._tick();
    return BrowserWindow.getAllWindows().length;
  });
  expect(rimaste, 'chiudere Filo non deve farlo riaprire da solo').toBe(0);
});
