// Giro 1, rilievi da 7 a 11: peso del fotogramma, «Condividi», la voce che non fa niente, il testo della conferma,
// il messaggio lungo.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { chatAccanto } from '../../helpers/chatAccanto.mjs';
import { ffmpegDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCon, aspetta, classe, dormi, ff, trova, usa, voci } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const file = join(cartellaInCasa('filo-test-r7-'), 'saggio.mp4');
ff(ffmpeg, '-f', 'lavfi', '-i', 'testsrc=size=406x720:rate=10', '-t', '60', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file);
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

async function pronto(app) {
  const p = await apriCon(app, file);
  await dormi(1500);
  await p.keyboard.press(' ');
  return p;
}

const modello = (app, comando) => app.evaluate(async (_e, cmd) => {
  const C = globalThis.SN_CONST;
  await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
  await globalThis.SN_STORAGE.setSettings({
    useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
    models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
  });
  const b = (attempts) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] });
  globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ ...b(attempts), text: JSON.stringify({ text: '', actions: [] }) });
  globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages }) => {
    const u = messages.map((m) => m.role).lastIndexOf('user');
    globalThis.__visto = JSON.stringify(messages[u].content);
    if (cmd && !messages.slice(u + 1).some((m) => m.role === 'tool')) return { ...b(attempts), text: '', toolCalls: [{ id: `c${u}`, name: 'web', arguments: JSON.stringify(cmd) }], finishReason: 'tool_calls' };
    return { ...b(attempts), text: 'Va bene.', toolCalls: [], finishReason: 'stop' };
  };
}, comando);

async function chiedi(p, testo) {
  const c = await trova(p, classe('lv-casella'));
  await p.mouse.click(c.cx, c.cy);
  await p.keyboard.insertText(testo);
  await p.keyboard.press('Enter');
}

test('r7: un fotogramma salvato ha il suo peso, non «0 B»', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const p = await pronto(app);
  await usa(p, 'fotogramma');
  const mini = await aspetta(() => trova(p, classe('lv-mini')), 15000);
  await p.mouse.click(mini.cx, mini.cy, { button: 'right' });
  await dormi(500);
  await menuDi(p).scegli('Salva nei Download');
  const d = await openTab('filo://downloads/downloads.html');
  await expect(d.locator('body')).toContainText('.png', { timeout: 15000 });
  await expect(d.locator('body')).not.toContainText('0 B');
});

test('r8: «Condividi» su un video del computer non dà un indirizzo che funziona solo qui', async ({ app }) => {
  test.setTimeout(90_000);
  const p = await pronto(app);
  await usa(p, 'condividi');
  await dormi(1200);
  const appunti = await app.evaluate(async () => String(await process.mainModule.require('electron').clipboard.readText()));
  expect(appunti).not.toMatch(/^file:/);
});

test('r9: nel lettore non compare «Nascondi questo riquadro», che lì non nasconde niente', async ({ app }) => {
  test.setTimeout(90_000);
  const p = await pronto(app);
  await p.mouse.click(640, 300, { button: 'right' });
  await dormi(600);
  const v = await voci(p);
  expect(v.length).toBeGreaterThan(3);
  expect(v).not.toContain('Nascondi questo riquadro');
});

test('r10: la conferma per salvare un fotogramma non parla di disegnare immagini', async ({ app }) => {
  test.setTimeout(90_000);
  await modello(app, { azione: 'video', cosa: 'fotogramma', da: '0:10' });
  const p = await pronto(app);
  await chiedi(p, 'salva il fotogramma a 0:10');
  const chat = await chatAccanto(app);
  await chat.locator('button.dash-action-btn-primary', { hasText: 'Salvare un fotogramma' }).click({ timeout: 20000 });
  await dormi(800);
  const { root } = await (await chat.context().newCDPSession(chat)).send('DOM.getDocument', { depth: -1, pierce: true });
  const testo = JSON.stringify(root);
  expect(testo).toContain('Te lo chiedo');
  expect(testo).not.toContain('disegnare immagini');
});

test('r11: un messaggio lungo dalla casella arriva intero, come dalla chat', async ({ app }) => {
  test.setTimeout(90_000);
  await modello(app, null);
  const p = await pronto(app);
  await chiedi(p, `${'riga molto lunga '.repeat(1500)}ultima parola`);
  expect(await aspetta(() => app.evaluate(() => globalThis.__visto || ''), 20000)).toContain('ultima parola');
});
