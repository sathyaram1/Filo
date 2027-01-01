// Giro 4 di #4296: il menu con la versione, le Preferenze, la chat; e altre pagine a metà.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { menuAperto } from '../../helpers/barra.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const dice = (...x) => console.log('ESITO |', ...x);
const tema = (app, v) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: x }, { sender: null }), v);

test('r3 menu, copia, preferenze, chat', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await home(app);
  for (const t of ['chiaro', 'scuro']) {
    await tema(app, t);
    await shell.waitForTimeout(500);
    await shell.evaluate(() => document.getElementById('nav-settings').click());
    const m = await menuAperto(app);
    await m.waitForTimeout(400);
    await m.screenshot({ path: join(SHOTS, `g4-menu-${t}.png`) });
    dice('voce', JSON.stringify(await m.locator('.item', { hasText: 'Novit' }).innerText()));
    if (t === 'chiaro') { await m.keyboard.press('Escape'); await shell.waitForTimeout(300); continue; }
    await m.locator('.item', { hasText: 'Novit' }).click({ button: 'right' });
    await shell.waitForTimeout(700);
    const m2 = await menuAperto(app);
    await m2.screenshot({ path: join(SHOTS, 'g4-menu-copia.png') });
    dice('secondo menu', JSON.stringify(await m2.locator('body').innerText()));
    await m2.locator('button', { hasText: 'Copia' }).or(m2.locator('[aria-label="Copia la versione"]')).first().click();
    await shell.waitForTimeout(700);
    dice('appunti', await app.evaluate(({ clipboard }) => clipboard.readText()), await app.evaluate(({ app: a }) => a.getVersion()));
  }
  await tema(app, 'chiaro');
  await app.evaluate((_e, a) => { globalThis.__prova = globalThis.__filoUpdater.perProva(a); }, { piattaforma: 'win32', versione: '0.2.233', cartella: join(SHOTS, '..', '.shots') });
  const pref = await openTab('filo://preferences/preferences.html');
  const sez = pref.locator('#sec-aggiornamenti');
  await sez.scrollIntoViewIfNeeded();
  await pref.waitForTimeout(600);
  await sez.screenshot({ path: join(SHOTS, 'g4-pref.png') });
  dice('opzioni', await pref.locator('#aggiornamentiFermoMinuti option').allInnerTexts(), 'visibile', await pref.locator('#aggiornamentiFermo').isVisible());
  for (const v of ['30 minuti', "mezz'ora", '7 minuti', '2 ore', '0', 'un\'ora']) {
    const r = await app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'attesa a computer fermo', valore: x }, { sender: null }), v);
    dice('a parole', v, JSON.stringify(r).slice(0, 260), 'ora', await pref.locator('#aggiornamentiFermoMinuti').inputValue());
  }
  await pref.locator('#aggiornamentiAutomatici').uncheck();
  await pref.waitForTimeout(500);
  dice('spento: visibile', await pref.locator('#aggiornamentiFermo').isVisible());
  await pref.locator('#aggiornamentiAutomatici').check();
  const h = await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs[0].id); }).then(() => home(app));
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'INSTALLA_AGGIORNAMENTO', arguments: JSON.stringify({ operazione: 'stato' }) }] }, { text: 'Ecco.' }]);
  await chiedi(h, 'che versione hai?');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Ecco.' })).toBeVisible({ timeout: 10_000 });
  const ultimo = (await chiamateAlModello(app)).at(-1).filter((x) => x.role === 'tool').at(-1);
  dice('stato', JSON.stringify(ultimo).slice(0, 700));
});

test.describe('siti delicati', () => {
  test.use({ hostInPiu: ['telematici.agenziaentrate.gov.it', 'www.paginaquiz.it'] });
  test('r3 altre pagine: editor, riquadro con due clic, ufficio pubblico', async ({ app, openTab }) => {
    test.setTimeout(150_000);
    const QUIZ = '<h1 id="q">Domanda 1</h1><button id="x">Roma</button><script>let n=1;x.onclick=()=>{q.textContent="Domanda "+(++n)}</script>';
    const PA = '<form><label><input type="radio" name="r" id="r1">Residente</label><label><input type="radio" name="r">Non residente</label><select id="s"><option>Scegli<option>Roma</select><div id="f"></div></form><script>s.onchange=()=>fetch("/postback",{method:"POST",body:"{}"}).then(()=>{f.textContent="Roma (RM)"});r1.onchange=()=>fetch("/postback",{method:"POST",body:"{}"})</script>';
    const sito = createServer((q, r) => {
      if (q.method === 'POST') { q.resume(); q.on('end', () => r.end('{}')); return; }
      r.setHeader('content-type', 'text/html');
      const porta = sito.address().port;
      if (q.url === '/fuori') { r.end(`<title>Fuori</title><iframe src="http://www.paginaquiz.it:${porta}/quiz" width="600" height="400"></iframe>`); return; }
      r.end(`<title>Pagina</title>${q.url === '/quiz' ? QUIZ : PA}`);
    });
    await new Promise((r) => sito.listen(0, '127.0.0.1', r));
    const porta = sito.address().port;
    try {
      // Il modello finto direbbe «perde» a chi glielo chiede.
      await app.evaluate(async () => {
        await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'test-key', tavily: '' }, models: { ...globalThis.SN_TEST_MODELS.models }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry } });
        globalThis.__chiesto = 0;
        globalThis.SN_PROVIDERS.completeWithFallback = async ({ messages }) => { if (/sta per chiudersi da solo/.test(JSON.stringify(messages))) globalThis.__chiesto++; return { text: '{"perde": true}', provider: 'openrouter', model: 'finto', usage: {} }; };
      });
      const pa = await openTab(`http://telematici.agenziaentrate.gov.it:${porta}/modulo`);
      await pa.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      await pa.locator('#r1').check();
      await pa.locator('#s').focus(); await pa.keyboard.press('ArrowDown');
      await pa.waitForTimeout(3500);
      dice('ufficio pubblico, scelte col postback', await impedimento(app), 'chiesto al modello', await app.evaluate(() => globalThis.__chiesto));
      await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: 'delicate' } } }));
      await pa.waitForTimeout(500);
      await pa.locator('#s').focus(); await pa.keyboard.press('ArrowUp');
      await pa.waitForTimeout(3500);
      await app.evaluate(() => { globalThis.__chiesto = 0; });
      dice('lo stesso a «Chiedi sulle delicate»', await impedimento(app), 'chiesto al modello', await app.evaluate(() => globalThis.__chiesto));
      await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; for (const s of [...t.tabs]) if (!s.isInternal) t.closeTab(s.id); });
      const p = await openTab(`http://127.0.0.1:${porta}/fuori`);
      await p.waitForTimeout(1500);
      const f = p.frames().find((x) => x.url().includes('/quiz'));
      await f.locator('#x').click(); await p.waitForTimeout(1500);
      dice('quiz in un riquadro, un clic', await impedimento(app));
      await f.locator('#x').click(); await p.waitForTimeout(1500);
      dice('quiz in un riquadro, due clic', await impedimento(app));
      await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; for (const s of [...t.tabs]) if (!s.isInternal) t.closeTab(s.id); });
      const e = await openTab('filo://editor/editor.html');
      await e.waitForTimeout(2000);
      dice('editor: caselle', await e.evaluate(() => [...document.querySelectorAll('textarea,[contenteditable=true]')].filter((n) => n.offsetParent).map((n) => n.id || n.className)));
      await e.screenshot({ path: join(SHOTS, 'g4-editor.png') });
    } finally { sito.closeAllConnections(); sito.close(); }
  });
});
