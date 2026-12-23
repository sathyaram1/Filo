import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const RICHIESTA = 'accoda la riga al file';
const chats = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chats(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
const righe = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((r) => r.trim()).length : 0);
const cmd = (id, comando, cosa) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione: cosa }) });
const testoFilo = (p) => p.evaluate(() => [...document.querySelectorAll('.dash-bubble, .dash-activity-row, .dash-action-btn, .dash-bubble-note')].map((n) => `${n.className.split(' ').slice(0, 2).join('.')}${n.disabled ? '[off]' : ''}: ${n.innerText.replace(/\s+/g, ' ').slice(0, 200)}${n.title ? ` {${n.title}}` : ''}`));
const log = (t, x) => console.log(`\n### ${t}\n${typeof x === 'string' ? x : JSON.stringify(x, null, 1)}`);

async function si(page) {
  const { hasInput } = await confirmState(page);
  if (hasInput) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, hasInput ? 'danger' : 'ok');
}
async function prepara(app, shell, giri) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const a = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, giri);
  return a;
}

test('E2 la home che ha dato l\'OK se ne va mentre il comando gira', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('es-');
  const file = join(dir, 'x.txt');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [cmd('c1', `sleep 4; echo riga >> "${file}"`, 'Accodo la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' }]);
    await chiedi(a, RICHIESTA);
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible();
    const b = await openTab('filo://newtab/');
    await expect(b.locator('.dash-bubble-filo .dash-action-btn-primary')).toHaveCount(1, { timeout: 10_000 });
    await shell.locator('.tab').first().click();
    await a.locator('.dash-action-btn-primary').click();
    await expect(a.locator(CONFIRM_HOST)).toBeVisible();
    await si(a);
    await a.waitForTimeout(500);
    log('B durante', await testoFilo(b));
    await a.goto('filo://history/history.html').catch((e) => log('goto', String(e)));
    await expect.poll(() => righe(file), { timeout: 15_000 }).toBe(1);
    await b.waitForTimeout(2500);
    await shell.locator('.tab').nth(1).click();
    log('B dopo', await testoFilo(b));
    log('archivio', (await chatCon(app, RICHIESTA)).messages.map((m) => ({ r: m.role, t: m.text, e: (m.esiti || []).map((v) => [v.type, v.esito, v.motivo]) })));
    await b.reload();
    await b.waitForTimeout(2000);
    log('B ricaricata', await testoFilo(b));
    const btn = b.locator('.dash-action-btn-primary');
    if (await btn.count() && await btn.isEnabled()) {
      await btn.click();
      await expect(b.locator(CONFIRM_HOST)).toBeVisible();
      await si(b);
      await b.waitForTimeout(6000);
      log('B dopo il secondo OK', await testoFilo(b));
      await b.screenshot({ path: 'tests/.shots/es-e2.png' });
      log('righe', String(righe(file)));
      log('chiamate', String((await chiamateAlModello(app)).length));
      await b.reload();
      await b.waitForTimeout(2000);
      log('B ricaricata ancora', await testoFilo(b));
    }
  } finally { await ripristina(app); togliCartella(dir); }
});

test('E3 dopo un no: cosa legge il modello nei tre cammini', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('es-');
  const file = join(dir, 'x.txt');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [cmd('c1', `echo riga >> "${file}"`, 'Accodo la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'R1.' }, { text: 'R2.' }, { text: 'R3.' }]);
    await chiedi(a, RICHIESTA);
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible();
    const b = await openTab('filo://newtab/');
    await expect(b.locator('.dash-bubble-filo .dash-action-btn-primary')).toHaveCount(1, { timeout: 10_000 });
    await shell.locator('.tab').first().click();
    await a.locator('.dash-action-btn-primary').click();
    await expect(a.locator(CONFIRM_HOST)).toBeVisible();
    await a.waitForTimeout(900);
    await a.keyboard.press('Escape');
    await expect(a.locator(CONFIRM_HOST)).toHaveCount(0);
    await a.locator('.dash-activity-head').first().click();
    log('A dopo Esc', await testoFilo(a));
    log('B dopo Esc in A', await testoFilo(b));
    const pezzo = async (n) => { const c = (await chiamateAlModello(app))[n]; return c.filter((m) => m.role !== 'system').map((m) => `${m.role}: ${(typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).slice(-900)}`).join('\n--\n'); };
    await chiedi(a, 'prima domanda');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'R1.' })).toBeVisible({ timeout: 10_000 });
    log('stessa scheda', await pezzo(2));
    await shell.locator('.tab').nth(1).click();
    await b.waitForTimeout(1500);
    await chiedi(b, 'seconda domanda');
    await expect(b.locator('.dash-bubble-filo', { hasText: 'R2.' })).toBeVisible({ timeout: 10_000 });
    log('altra home', await pezzo(3));
    const { id } = await chatCon(app, RICHIESTA);
    await app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
    await b.reload();
    await b.waitForTimeout(1500);
    log('B ricaricata', await testoFilo(b));
    await chiedi(b, 'terza domanda');
    await expect(b.locator('.dash-bubble-filo', { hasText: 'R3.' })).toBeVisible({ timeout: 10_000 });
    log('riavvio', await pezzo(4));
  } finally { await ripristina(app); togliCartella(dir); }
});

test('E4 cancellata col popup aperto e poi OK; cancellata e bottone premuto', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('es-');
  const file = join(dir, 'x.txt');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [cmd('c1', `echo riga >> "${file}"`, 'Accodo la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'R1.' }, { text: 'R2.' }]);
    await chiedi(a, RICHIESTA);
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible();
    const b = await openTab('filo://newtab/');
    await expect(b.locator('.dash-bubble-filo .dash-action-btn-primary')).toHaveCount(1, { timeout: 10_000 });
    await shell.locator('.tab').first().click();
    await a.locator('.dash-action-btn-primary').click();
    await expect(a.locator(CONFIRM_HOST)).toBeVisible();
    const { id } = await chatCon(app, RICHIESTA);
    await b.evaluate((c) => chrome.runtime.sendMessage({ type: 'filo_chat_delete', id: c }), id);
    await a.waitForTimeout(800);
    log('A cancellata col popup', { popup: await confirmState(a), t: await testoFilo(a) });
    if (await confirmState(a)) { await si(a); await a.waitForTimeout(3000); }
    log('A dopo OK', await testoFilo(a));
    await a.screenshot({ path: 'tests/.shots/es-e4.png' });
    log('righe', String(righe(file)));
    log('chats', (await chats(app)).map((c) => ({ id: c.id === id ? 'VECCHIA' : c.id, m: c.messages.map((m) => m.text) })));
    log('chiamate', (await chiamateAlModello(app)).length);
    await chiedi(a, 'grazie');
    await a.waitForTimeout(2500);
    log('chats dopo grazie', (await chats(app)).map((c) => ({ id: c.id === id ? 'VECCHIA' : c.id, m: c.messages.map((m) => m.text) })));
    const ch = await chiamateAlModello(app);
    log('ultima chiamata cita la vecchia?', String(JSON.stringify(ch[ch.length - 1]).includes('Accodo la riga')));
  } finally { await ripristina(app); togliCartella(dir); }
});

test('E15 confermata in B, A vive continua: storia e bolla nuova', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('es-');
  const file = join(dir, 'x.txt');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [cmd('c1', `echo riga >> "${file}"`, 'Accodo la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' }, { text: 'R2.' }]);
    await chiedi(a, RICHIESTA);
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible();
    const b = await openTab('filo://newtab/');
    await expect(b.locator('.dash-bubble-filo .dash-action-btn-primary')).toHaveCount(1, { timeout: 10_000 });
    await b.locator('.dash-action-btn-primary').click();
    await expect(b.locator(CONFIRM_HOST)).toBeVisible();
    await si(b);
    await expect(b.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' })).toBeVisible({ timeout: 10_000 });
    await shell.locator('.tab').first().click();
    await a.waitForTimeout(1500);
    log('A tornata', await testoFilo(a));
    await a.screenshot({ path: 'tests/.shots/es-e15.png' });
    await chiedi(a, 'grazie');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'R2.' })).toBeVisible({ timeout: 10_000 });
    const c = (await chiamateAlModello(app))[3];
    log('A al modello', c.filter((m) => m.role !== 'system').map((m) => `${m.role}: ${(typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).slice(-700)}`).join('\n--\n'));
  } finally { await ripristina(app); togliCartella(dir); }
});
