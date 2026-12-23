// #2097 — l'avviso del timer che suona, in cima alla fila, ha il tasto destro: ferma (una scadenza alla volta),
// posponi di 5 o 10 minuti, ripeti con la durata vera anche dopo una pausa, la conversazione, le carte, la suoneria.
// Le stesse voci sulla carta della home, e posponi e ripeti anche a parole.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { aspettaGriglia, aspettaMenu, scegli, fotoDelMenu } from './helpers/menuLinguetta.mjs';
import { menuDi, superficieDelMenu } from './helpers/menuContestuale.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const MIN = 60_000;

// Un timer da 10 minuti partito 25 minuti fa, rimasto in pausa un quarto d'ora e scaduto adesso: `endsAt - startedAt`
// direbbe 25 minuti, la durata vera è 10.
const scaduti = (app, voci) => app.evaluate(async (_e, voci) => {
  const ora = Date.now();
  const lista = voci.map((v) => {
    const fine = new Date(ora - 1000).toISOString();
    return { id: v.id, label: v.label, kind: v.kind || 'timer', startedAt: new Date(ora - 25 * 60000).toISOString(), endsAt: fine,
      paused: false, ringing: true, suonaDa: fine, ...(v.durataMs ? { durataMs: v.durataMs } : {}), ...(v.chat ? { chat: v.chat } : {}) };
  });
  await globalThis.SN_STORAGE.setRaw('filo_timers', lista);
  globalThis.SN_BROADCAST_LIVE?.();
}, voci);
const timers = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getRaw('filo_timers')) || []);
const menuInVista = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')));

// La home si apre dopo la shell: cercata una volta sola, ogni tanto non c'è ancora.
async function laHome(app) {
  let home = null;
  await expect.poll(() => {
    home = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    return !!home;
  }, { timeout: 10_000, message: 'la home non si è aperta' }).toBe(true);
  return home;
}

async function tastoDestroSullAvviso(shell) {
  const avviso = shell.locator('#ring-indicator');
  await expect(avviso).toBeVisible({ timeout: 10_000 });
  await avviso.click({ button: 'right' });
}

test('tasto destro sull\'avviso: Posponi ferma la suoneria e il timer risuona fra 5 minuti; Ripeti riparte con la durata vera', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await scaduti(app, [{ id: 't-pasta', label: 'Pasta', durataMs: 10 * MIN }]);
  await tastoDestroSullAvviso(shell);
  await aspettaGriglia(app, ['Ferma', 'Posponi di 5 minuti', 'Posponi di 10 minuti', 'Ripeti con la stessa durata', 'Apri i timer', 'Cambia suoneria']);
  await fotoDelMenu(app, join(SHOTS, 'suoneria-tasto-destro-2097.png'));
  const t0 = Date.now();
  await scegli(app, 'Posponi di 5 minuti');
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
  let [t] = await timers(app);
  expect(t.ringing, 'non suona più').toBeFalsy();
  expect(new Date(t.endsAt).getTime() - t0).toBeGreaterThan(5 * MIN - 10_000);
  expect(new Date(t.endsAt).getTime() - t0).toBeLessThan(5 * MIN + 10_000);
  expect(t.durataMs, 'posporre non cambia la durata del timer').toBe(10 * MIN);

  // L'orologio va avanti di cinque minuti: risuona, e Ripeti lo fa ripartire coi suoi 10 minuti, non coi 25 della pausa.
  // Prima un giro del guardiano delle sveglie (5 s): così vede che ha smesso, come nei cinque minuti veri.
  await shell.waitForTimeout(6000);
  await app.evaluate(async () => {
    const l = await globalThis.SN_STORAGE.getRaw('filo_timers');
    l[0].endsAt = new Date(Date.now() - 1000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', l);
  });
  await tastoDestroSullAvviso(shell);
  await aspettaGriglia(app, ['Ripeti con la stessa durata']);
  const t1 = Date.now();
  await scegli(app, 'Ripeti con la stessa durata');
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
  [t] = await timers(app);
  expect(t.ringing).toBeFalsy();
  expect(new Date(t.endsAt).getTime() - t1).toBeGreaterThan(10 * MIN - 10_000);
  expect(new Date(t.endsAt).getTime() - t1).toBeLessThan(10 * MIN + 10_000);
});

test('con due scadenze Ferma ne ferma una sola; una sveglia non ha Ripeti; Cambia suoneria apre la sua voce', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await scaduti(app, [{ id: 's-uno', label: 'Palestra', kind: 'alarm' }, { id: 's-due', label: 'Riunione', kind: 'alarm' }]);
  await tastoDestroSullAvviso(shell);
  // «Ferma» c'è per tutte e due le scadenze appena il menu si apre, scritta col suo nome.
  const voci = await aspettaMenu(app, (v) => ['Ferma «Palestra»', 'Ferma «Riunione»', 'Posponi di 5 minuti', 'Posponi di 10 minuti',
    'Apri le sveglie', 'Cambia suoneria'].every((n) => v.some((x) => x.testo === n)));
  expect(voci.map((v) => v.testo), 'una sveglia ha un orario, non una durata').not.toContain('Ripeti con la stessa durata');
  await fotoDelMenu(app, join(SHOTS, 'suoneria-due-scadenze-2097.png'));
  await scegli(app, 'Ferma «Palestra»');
  await expect.poll(async () => (await timers(app)).map((x) => x.id)).toEqual(['s-due']);
  await expect(shell.locator('#ring-ind-label')).toHaveText('Sveglia — Riunione', { timeout: 8_000 });

  await tastoDestroSullAvviso(shell);
  await aspettaGriglia(app, ['Cambia suoneria']);
  await scegli(app, 'Cambia suoneria');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).url;
  }), { timeout: 8_000 }).toBe('filo://preferences/preferences.html#timerRingtone');
  await expect.poll(() => menuInVista(app)).toBe(false);
});

test('a parole e dalla carta della home: posponi e ripeti fanno la stessa cosa del tasto destro sull\'avviso', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await scaduti(app, [{ id: 't-te', label: 'Tè', durataMs: 3 * MIN }]);
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  const t0 = Date.now();
  const r = await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'MODIFICA_SVEGLIA', etichetta: 'Tè', posponi: 10 }));
  expect(r && r.executed).toBe(true);
  let [t] = await timers(app);
  expect(t.ringing).toBeFalsy();
  expect(new Date(t.endsAt).getTime() - t0).toBeGreaterThan(10 * MIN - 10_000);
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 8_000 });

  await scaduti(app, [{ id: 't-te', label: 'Tè', durataMs: 3 * MIN }]);
  const home = await laHome(app);
  const carta = home.locator('#accade .dash-carta[data-tipo="timer"]');
  await expect(carta).toHaveAttribute('data-suona', '1', { timeout: 10_000 });
  await carta.click({ button: 'right', position: { x: 30, y: 12 } });
  const menu = menuDi(home);
  for (const v of ['Posponi di 5 minuti', 'Posponi di 10 minuti', 'Ripeti con la stessa durata', 'Cambia suoneria']) {
    await expect(menu.voce(v), v).toHaveCount(1);
  }
  await superficieDelMenu(home).screenshot({ path: join(SHOTS, 'suoneria-carta-home-2097.png') });
  await home.keyboard.press('Escape');

  const t1 = Date.now();
  const rip = await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'MODIFICA_SVEGLIA', etichetta: 'Tè', riparti: true }));
  expect(rip && rip.executed).toBe(true);
  [t] = await timers(app);
  expect(new Date(t.endsAt).getTime() - t1).toBeGreaterThan(3 * MIN - 10_000);
  expect(new Date(t.endsAt).getTime() - t1).toBeLessThan(3 * MIN + 10_000);
});

const urlAttiva = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).url;
});

test('premute: Posponi e Ripeti dalla carta nella home, «Apri nel filo» e «Apri i timer» dall\'avviso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await scaduti(app, [{ id: 't-uovo', label: 'Uovo', durataMs: 4 * MIN }]);
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  const home = await laHome(app);
  const carta = home.locator('#accade .dash-carta[data-tipo="timer"]');
  await expect(carta).toHaveAttribute('data-suona', '1', { timeout: 10_000 });
  await carta.click({ button: 'right', position: { x: 30, y: 12 } });
  let t0 = Date.now();
  await menuDi(home).voce('Posponi di 5 minuti').first().click();
  await expect.poll(async () => (await timers(app))[0].ringing || false).toBe(false);
  let [t] = await timers(app);
  expect(new Date(t.endsAt).getTime() - t0).toBeGreaterThan(5 * MIN - 10_000);
  expect(new Date(t.endsAt).getTime() - t0).toBeLessThan(5 * MIN + 10_000);

  await scaduti(app, [{ id: 't-uovo', label: 'Uovo', durataMs: 4 * MIN }]);
  await expect(carta).toHaveAttribute('data-suona', '1', { timeout: 10_000 });
  await carta.click({ button: 'right', position: { x: 30, y: 12 } });
  t0 = Date.now();
  await menuDi(home).voce('Ripeti con la stessa durata').first().click();
  await expect.poll(async () => (await timers(app))[0].ringing || false).toBe(false);
  [t] = await timers(app);
  expect(new Date(t.endsAt).getTime() - t0).toBeGreaterThan(4 * MIN - 10_000);
  expect(new Date(t.endsAt).getTime() - t0).toBeLessThan(4 * MIN + 10_000);

  // Dall'avviso, con Filo su una pagina: «Apri i timer» porta alla home, «Apri nel filo» alla conversazione del timer.
  await testServer.openReady(openTab, '<!doctype html><title>Altrove</title><p>x</p>');
  // Con una conversazione «Apri i timer» ha lo stesso disegno di «Apri nel filo» e sta fra le sue varianti.
  // Il nome nuovo sull'avviso dice che la shell ha visto la scadenza scritta qui.
  await scaduti(app, [{ id: 't-uovo-home', label: 'Uovo sodo', durataMs: 4 * MIN }]);
  await expect(shell.locator('#ring-ind-label')).toHaveText('Uovo sodo — scaduto', { timeout: 10_000 });
  await tastoDestroSullAvviso(shell);
  await aspettaGriglia(app, ['Apri i timer']);
  await scegli(app, 'Apri i timer');
  await expect.poll(() => urlAttiva(app), { timeout: 8_000 }).toMatch(/^filo:\/\/newtab\//);
  await testServer.openReady(openTab, '<!doctype html><title>Altrove ancora</title><p>x</p>');
  await scaduti(app, [{ id: 't-uovo-filo', label: 'Uovo in camicia', durataMs: 4 * MIN, chat: 'c-uovo-2097' }]);
  await expect(shell.locator('#ring-ind-label')).toHaveText('Uovo in camicia — scaduto', { timeout: 10_000 });
  await tastoDestroSullAvviso(shell);
  await aspettaGriglia(app, ['Apri nel filo']);
  await scegli(app, 'Apri nel filo');
  await expect.poll(() => urlAttiva(app), { timeout: 8_000 }).toMatch(/^filo:\/\/newtab\/.*chat=c-uovo-2097/);
});

// Senza un nome, come lo dice l'utente: Filo vede chi suona, e l'azione senza etichetta va a lui. Un timer che conta
// ancora, posposto, si sposta più avanti invece di ripartire da adesso.
test('a parole senza nome «posponi» va al timer che suona e lascia quello che conta; posporre chi conta non gli toglie tempo', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await scaduti(app, [{ id: 't-pasta', label: 'Pasta', durataMs: 10 * MIN }]);
  await app.evaluate(async () => {
    const l = await globalThis.SN_STORAGE.getRaw('filo_timers');
    const ora = Date.now();
    l.push({ id: 't-forno', label: 'Forno', kind: 'timer', startedAt: new Date(ora).toISOString(), endsAt: new Date(ora + 40 * 60000).toISOString(), paused: false, durataMs: 40 * 60000 });
    await globalThis.SN_STORAGE.setRaw('filo_timers', l);
  });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  const contesto = await app.evaluate(async () => {
    const S = globalThis.SN_FILO_STATE;
    const a = await S.assemble();
    return S.renderForPrompt(a.state || a);
  });
  expect(contesto, 'Filo sa chi suona').toMatch(/Timer "Pasta": STA SUONANDO/);
  const resto = async () => Object.fromEntries((await timers(app)).map((t) => [t.id, { suona: !!t.ringing, ms: new Date(t.endsAt).getTime() - Date.now() }]));

  const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'MODIFICA_SVEGLIA', posponi: 5 }));
  expect(r && r.executed).toBe(true);
  let t = await resto();
  expect(t['t-pasta'].suona).toBe(false);
  expect(t['t-pasta'].ms).toBeGreaterThan(5 * MIN - 15_000);
  expect(t['t-pasta'].ms).toBeLessThan(5 * MIN + 15_000);
  expect(t['t-forno'].ms, 'il forno conta ancora i suoi 40 minuti').toBeGreaterThan(39 * MIN);

  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'MODIFICA_SVEGLIA', etichetta: 'Forno', posponi: 5 }));
  t = await resto();
  expect(t['t-forno'].ms, 'da 40 a 45 minuti, non 5').toBeGreaterThan(44 * MIN);
});
