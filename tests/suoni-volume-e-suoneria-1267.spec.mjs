// #1267 — Chiedere un suono vuol dire volerlo sentire: a parole, col volume di quel suono a zero, Filo lo riporta
// udibile e lo dice; «Prova» in Preferenze a volume zero lo dice. La suoneria scelta in Preferenze è quella che
// suona alla scadenza, e scaduta da un pezzo la carta della home dice da quando aspetta, senza suonare più.
// Prima: a volume zero Filo confermava e non si sentiva niente; la suoneria non smetteva mai.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';

function shot(page, name) {
  try { mkdirSync('tests/.shots', { recursive: true }); } catch (_) {}
  return page.screenshot({ path: `tests/.shots/${name}.png` }).catch(() => {});
}

async function trovaPagina(app, prova, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}
const homeDi = (app) => trovaPagina(app, (u) => u.startsWith('filo://newtab') && !u.includes('incognito') && !u.includes('accoglienza'));
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
const imposta = (app, parziale) => app.evaluate(async (_e, p) => globalThis.SN_STORAGE.updateSettings(p), parziale);
const chiedi = (app, chiave, valore) => app.evaluate((_e, [k, v]) =>
  globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: k, valore: v }), [chiave, valore]);

async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
}
async function modelloFinto(app, giri) {
  await app.evaluate(async (_e, g) => {
    const orig = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.__v_restore = () => { globalThis.SN_PROVIDERS.streamCompleteWithFallback = orig; };
    globalThis.__v_tool = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const ultimo = [...messages].reverse().find((m) => m.role === 'tool');
      if (ultimo) globalThis.__v_tool.push(String(ultimo.content || ''));
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, giri);
}

// La shell registra cosa suona invece di suonarlo: WebAudio in un test non si sente.
async function registraSuoni(shell) {
  await shell.evaluate(() => {
    window.__suoni = [];
    window.SN_SOUNDS.ring = (tono, volume) => { window.__suoni.push(['ring', tono, volume]); return true; };
    window.SN_SOUNDS.bip = (tono, volume) => { window.__suoni.push(['bip', tono, volume]); return true; };
  });
}
async function timerDi(page, secondi) {
  const type = await page.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await page.evaluate(async ([t, s]) => new Promise((r) => chrome.runtime.sendMessage({ type: t, label: 'Pasta', seconds: s }, r)), [type, secondi]);
}

test('porta 1: «mettimi la suoneria delicata» col volume a zero la rende udibile, lo dice, e il timer suona', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await configura(app);
  await imposta(app, { timerRingtone: 'default', timerRingtoneVolume: 0 });
  await registraSuoni(shell);

  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'suoneria', valore: 'delicata' }) }] },
    { text: 'Fatto.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('mettimi la suoneria delicata');
  await chat.locator('#sendBtn').click();
  // La conferma nella chat dice anche del volume, e a lavoro finito il turno chiude muto (#1373).
  await expect(chat.getByRole('button', { name: /Cambi fatti: .*standard → delicata.*volume della suoneria del timer: 0% → 100%/ }))
    .toBeVisible({ timeout: 10_000 });
  const s = await impostazioni(app);
  expect(s.timerRingtone).toBe('gentle');
  expect(s.timerRingtoneVolume, 'il volume torna udibile').toBeGreaterThan(0);
  await shot(chat, 'suoni-1267-porta1-chat');
  await app.evaluate(() => { try { globalThis.__v_restore?.(); } catch (_) {} });

  await timerDi(chat, 2);
  await expect.poll(() => shell.evaluate(() => window.__suoni), { timeout: 10_000 }).toContainEqual(['ring', 'gentle', 100]);
  await shell.locator('#ring-indicator').click();
});

test('porte 2 e 3: «carillon per le notifiche» e «accendi il suono delle notifiche» col volume a zero lo rialzano e lo dicono', async ({ app }) => {
  await imposta(app, { notifications: { soundEnabled: false, sound: 'default', soundVolume: 0 } });
  const r2 = await chiedi(app, 'suono notifiche', 'carillon');
  expect(r2.output.etichetta).toBe('Suono degli avvisi → Carillon; il volume era a zero, ora è al 100%');
  let n = (await impostazioni(app)).notifications;
  expect(n).toMatchObject({ soundEnabled: true, sound: 'chime', soundVolume: 100 });

  await imposta(app, { notifications: { soundEnabled: false, soundVolume: 0 } });
  const r3 = await chiedi(app, 'suono delle notifiche', 'accendi');
  expect(r3.output.etichetta).toBe('Suono degli avvisi → acceso; il volume era a zero, ora è al 100%');
  n = (await impostazioni(app)).notifications;
  expect(n).toMatchObject({ soundEnabled: true, soundVolume: 100 });

  // Spegnere non tocca il volume, e col volume già udibile niente frase in più.
  await imposta(app, { notifications: { soundVolume: 0 } });
  await chiedi(app, 'suono delle notifiche', 'spegni');
  expect((await impostazioni(app)).notifications.soundVolume).toBe(0);
  await imposta(app, { notifications: { soundVolume: 40 } });
  const r = await chiedi(app, 'suono notifiche', 'delicata');
  expect(r.output.etichetta).toBe('Suono degli avvisi → Delicata');
  expect((await impostazioni(app)).notifications.soundVolume).toBe(40);
});

test('porta 4: «Prova» a volume zero dice che il volume è a zero, sopra zero suona', async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#timerRingtonePreview');
  await page.evaluate(() => {
    window.__provati = [];
    window.SN_SOUNDS.play = (tono, vol) => { window.__provati.push([tono, vol]); return true; };
  });
  for (const [volume, prova, hint] of [
    ['timerRingtoneVolume', 'timerRingtonePreview', 'timerRingtonePreviewHint'],
    ['notifSoundVolume', 'notifSoundPreview', 'notifSoundPreviewHint'],
  ]) {
    await page.locator(`#${volume}`).evaluate((el) => { el.value = '0'; el.dispatchEvent(new Event('input')); });
    await page.click(`#${prova}`);
    await expect(page.locator(`#${hint}`)).toHaveText('Il volume è a zero: alzalo per sentirlo');
    await expect(page.locator(`#${hint}`)).toHaveClass(/sn-show/);
    expect(await page.evaluate(() => window.__provati.length)).toBe(0);
  }
  await page.locator('#timerRingtonePreview').scrollIntoViewIfNeeded();
  await shot(page, 'suoni-1267-prova-volume-zero');
  await page.locator('#timerRingtoneVolume').evaluate((el) => { el.value = '50'; el.dispatchEvent(new Event('input')); });
  await page.click('#timerRingtonePreview');
  expect(await page.evaluate(() => window.__provati)).toEqual([[await page.locator('#timerRingtone').inputValue(), 50]]);
});

test('la suoneria scelta in Preferenze è quella che suona alla scadenza, e c’è il campanello', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForSelector('#timerRingtone');
  const opzioni = await pref.locator('#timerRingtone option').evaluateAll((os) => os.map((o) => o.value));
  expect(opzioni).toEqual(expect.arrayContaining(['bell', 'default', 'gentle', 'urgent', 'chime']));
  await pref.selectOption('#timerRingtone', 'urgent');
  await expect.poll(async () => (await impostazioni(app)).timerRingtone).toBe('urgent');
  await registraSuoni(shell);
  await timerDi(pref, 2);
  await expect.poll(() => shell.evaluate(() => window.__suoni.map((x) => x.slice(0, 2))), { timeout: 10_000 }).toContainEqual(['ring', 'urgent']);
  await shell.locator('#ring-indicator').click();
});

test('scaduto da un pezzo: niente suoneria, un bip al minuto, la carta dice da quando; Ferma chiude tutto', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await homeDi(app);
  await registraSuoni(shell);
  // Un timer scaduto 15 minuti fa e mai fermato: oltre i 10 minuti di suoneria, dentro l'ora dei bip.
  // Il guardiano delle sveglie la vede al suo giro (5 s) e sveglia home e barra.
  const ora = await app.evaluate(async () => {
    const da = new Date(Date.now() - 15 * 60000);
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{
      id: 't-vecchio', kind: 'timer', label: 'Pasta', createdAt: da.toISOString(), endsAt: da.toISOString(),
      ringing: true, suonaDa: da.toISOString(),
    }]);
    return `${String(da.getHours()).padStart(2, '0')}:${String(da.getMinutes()).padStart(2, '0')}`;
  });
  const carta = home.locator('#accade .dash-carta[data-tipo="timer"]');
  await expect(carta).toContainText(`scaduto alle ${ora}, non fermato`, { timeout: 10_000 });
  await expect(carta, 'calmata, la carta non pulsa più').not.toHaveAttribute('data-suona', '1');
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => shell.evaluate(() => window.__suoni.filter((x) => x[0] === 'bip').length), { timeout: 8_000 }).toBeGreaterThan(0);
  expect(await shell.evaluate(() => window.__suoni.filter((x) => x[0] === 'ring').length), 'la suoneria non riparte').toBe(0);
  await shot(home, 'suoni-1267-carta-non-fermato');

  await carta.locator('.dash-carta-az.principale').click();
  await expect(carta).toHaveCount(0, { timeout: 5_000 });
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
});

// #1877 — i campi di Avanzate, non solo le parole: i minuti scritti lì arrivano alla frase e alla suoneria vera.
test('i minuti scritti in Avanzate arrivano alla frase della suoneria e alla suoneria che suona', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForSelector('#suoneriaMinuti', { state: 'attached' });
  await pref.locator('#suoneriaMinuti').scrollIntoViewIfNeeded();
  await pref.fill('#suoneriaMinuti', '2');
  await pref.locator('#suoneriaMinuti').dispatchEvent('change');
  await pref.fill('#suoneriaBipMinuti', '0');
  await pref.locator('#suoneriaBipMinuti').dispatchEvent('change');
  await expect.poll(async () => (await impostazioni(app)).suoneriaDurata).toEqual({ minuti: 2, bipMinuti: 0 });
  await expect(pref.locator('#suoneriaDurataTesto')).toContainText('2 minuti');
  await expect(pref.locator('#suoneriaDurataTesto')).not.toContainText('bip al minuto per');

  await registraSuoni(shell);
  // Scaduto da 3 minuti: con 10 minuti di serie suonerebbe ancora, con i 2 scritti in Avanzate tace.
  await app.evaluate(async () => {
    const da = new Date(Date.now() - 3 * 60000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 't-av', kind: 'timer', label: 'Pasta', createdAt: da, endsAt: da, ringing: true, suonaDa: da }]);
  });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  await shell.waitForTimeout(3000);
  expect(await shell.evaluate(() => window.__suoni), 'calmata dai minuti di Avanzate: niente suoneria né bip').toEqual([]);
  await shell.locator('#ring-indicator').click();
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
});
