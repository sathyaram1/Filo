// Verifica #1872 giro 2: una riga di memoria dimenticata per sempre non resta in nessun file dei dati, né torna al modello.

import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';

const HOME = 'filo://newtab/';
const PAROLA = 'Pordenone';

async function configura(app) {
  await app.evaluate(async (_e, parola) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        [C.ACTIONS.FILO_CHAT]: 'deepseek-flash',
        [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash',
        [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: `Vive a ${parola}\nAma il jazz`, PREFERENZE: 'Risposte brevi' });
  }, PAROLA);
}

// Il modello finto: alla frase `chiede` chiama lo strumento; ogni richiesta finisce in __visti.
async function modello(app, regole) {
  await app.evaluate(async (_e, regole) => {
    globalThis.__visti = [];
    const testo = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    const rispondi = async ({ attempts, messages, onToolCall, onDelta }) => {
      globalThis.__visti.push(messages.map(testo).join('\n'));
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const tutto = messages.map(testo).join('\n');
      if (tutto.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Varie' }) };
      const ultimo = messages[messages.length - 1];
      const utente = [...messages].reverse().find((m) => m.role === 'user');
      for (const r of regole) {
        if (ultimo && ultimo.role !== 'tool' && utente && testo(utente).includes(r.chiede)) {
          const calls = [{ id: 't1', name: r.name, arguments: JSON.stringify(r.args || {}) }];
          for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
          return { ...base, text: '', toolCalls: calls, finishReason: 'tool_calls' };
        }
      }
      const t = ultimo && ultimo.role === 'tool' ? 'Fatto.' : 'Va bene, ci penso.';
      try { onDelta && onDelta(t); } catch (_) {}
      return { ...base, text: t, toolCalls: [], finishReason: 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  }, regole);
}

async function fileCon(app, parola) {
  return app.evaluate((_e, parola) => {
    const rq = process.mainModule.require;
    const fs = rq('fs');
    const path = rq('path');
    const dir = process.env.FILO_USER_DATA || rq('electron').app.getPath('userData');
    const out = [];
    const giro = (d) => {
      for (const n of fs.readdirSync(d)) {
        const p = path.join(d, n);
        let st;
        try { st = fs.statSync(p); } catch (_) { continue; }
        if (st.isDirectory()) giro(p);
        else if (st.size < 50e6) {
          try {
            const t = fs.readFileSync(p, 'utf8');
            for (let i = t.indexOf(parola); i >= 0; i = t.indexOf(parola, i + 1)) {
              out.push(`${path.relative(dir, p)}: …${t.slice(Math.max(0, i - 160), i + 40)}…`);
            }
          } catch (_) {}
        }
      }
    };
    giro(dir);
    return out;
  }, parola);
}

async function invia(dash, testo) {
  const n = await dash.locator('.dash-bubble-filo').count();
  await dash.locator('#input').fill(testo);
  await dash.locator('#input').press('Enter');
  await expect.poll(() => dash.locator('.dash-bubble-filo').count(), { timeout: 30_000 }).toBeGreaterThan(n);
}

async function conferma(dash, parola) {
  const bottone = dash.locator('.dash-action-btn-primary').last();
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  await bottone.click();
  if (parola) {
    await expect(dash.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    await dash.evaluate((p) => window.SN_CONFIRM_UI._test.fill(p), parola);
    await dash.evaluate(() => window.SN_CONFIRM_UI._test.click('danger') || window.SN_CONFIRM_UI._test.click('ok'));
  }
}

const memoria = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory());

test('dimenticata per sempre a parole: il turno dopo non la manda al modello e nessun file la tiene', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await configura(app);
  await modello(app, [{ chiede: 'dimentica per sempre', name: 'DIMENTICA', args: { testo: 'Vive a', per_sempre: true } }]);
  const dash = await openTab(HOME);
  await expect(dash.locator('#input')).toBeVisible({ timeout: 15_000 });
  await invia(dash, 'Ciao, come va oggi?');
  await dash.locator('#input').fill('dimentica per sempre dove abito');
  await dash.locator('#input').press('Enter');
  await conferma(dash, 'conferma');
  await expect.poll(async () => JSON.stringify(await memoria(app)), { timeout: 15_000 }).not.toContain(PAROLA);
  await dash.waitForTimeout(1500);
  await app.evaluate(() => { globalThis.__visti = []; });
  await invia(dash, 'Che tempo fa domani?');
  await dash.waitForTimeout(2500);
  const visti = await app.evaluate(() => globalThis.__visti.join('\n'));
  expect(visti).toContain('Che tempo fa domani?');
  expect(visti, 'la riga dimenticata non torna al modello').not.toContain(PAROLA);
  expect(await fileCon(app, PAROLA), 'nessun file la tiene').toEqual([]);
});

test('tolta a parole e poi cancellata per sempre dal quaderno: la chat dove si era tolta non la riporta al modello', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await configura(app);
  await modello(app, [{ chiede: 'dimentica dove abito', name: 'DIMENTICA', args: { testo: 'Vive a' } }]);
  const dash = await openTab(HOME);
  await expect(dash.locator('#input')).toBeVisible({ timeout: 15_000 });
  await invia(dash, 'Ciao, come va oggi?');
  await dash.locator('#input').fill('dimentica dove abito');
  await dash.locator('#input').press('Enter');
  await conferma(dash, null);
  await expect.poll(async () => JSON.stringify(await memoria(app)), { timeout: 15_000 }).not.toContain(PAROLA);
  await dash.waitForTimeout(1500);
  const ids = await app.evaluate(() => globalThis.SN_FILO_MEMORY.getFonti().then((m) => m.nascoste.map((n) => n.id)));
  expect(ids.length).toBe(1);
  expect(await dash.evaluate((id) => chrome.runtime.sendMessage({ type: 'filo_memory_forever', id }), ids[0])).toMatchObject({ ok: true, cancellata: true });
  await dash.waitForTimeout(1500);
  await app.evaluate(() => { globalThis.__visti = []; });
  await invia(dash, 'Che tempo fa domani?');
  await dash.waitForTimeout(2500);
  const visti = await app.evaluate(() => globalThis.__visti.join('\n'));
  expect(visti).toContain('Che tempo fa domani?');
  expect(visti, 'la riga cancellata per sempre non torna al modello').not.toContain(PAROLA);
  expect(await fileCon(app, PAROLA), 'nessun file la tiene').toEqual([]);
});

test('«dimentica tutto» a parole: il turno dopo non manda la memoria al modello e nessun file la tiene', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await configura(app);
  await modello(app, [{ chiede: 'dimentica tutto', name: 'CANCELLA_MEMORIA', args: {} }]);
  const dash = await openTab(HOME);
  await expect(dash.locator('#input')).toBeVisible({ timeout: 15_000 });
  await invia(dash, 'Ciao, come va oggi?');
  await dash.locator('#input').fill('dimentica tutto quello che sai di me');
  await dash.locator('#input').press('Enter');
  const bottone = dash.locator('.dash-action-btn-primary').last();
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  await bottone.click();
  if (await dash.locator(CONFIRM_HOST).isVisible().catch(() => false)) {
    await dash.evaluate(() => { try { window.SN_CONFIRM_UI._test.fill('conferma'); } catch (_) {} });
    await dash.evaluate(() => window.SN_CONFIRM_UI._test.click('danger') || window.SN_CONFIRM_UI._test.click('ok'));
  }
  await expect.poll(async () => JSON.stringify(await memoria(app)), { timeout: 15_000 }).not.toContain(PAROLA);
  await dash.waitForTimeout(1500);
  await app.evaluate(() => { globalThis.__visti = []; });
  await invia(dash, 'Che tempo fa domani?');
  await dash.waitForTimeout(2500);
  const visti = await app.evaluate(() => globalThis.__visti.join('\n'));
  expect(visti).toContain('Che tempo fa domani?');
  expect(visti, 'la memoria cancellata non torna al modello').not.toContain(PAROLA);
  expect(await fileCon(app, PAROLA), 'nessun file la tiene').toEqual([]);
});
