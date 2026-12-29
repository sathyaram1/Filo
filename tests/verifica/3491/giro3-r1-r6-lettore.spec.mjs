// Giro 3 (gli stessi rilievi del giro 2, ancora aperti): voci del tasto destro su un video del computer, salvataggio appena aperto, copia tenuta a sito giù, figurina
// di un video ruotato, stato dato alla chat, frase sulle cose rimaste fuori.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { chatAccanto } from '../../helpers/chatAccanto.mjs';
import { ffmpegDiProva, videoDiProva } from '../../helpers/ffmpegDiProva.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCon, apriIndirizzo, aspetta, box, classe, dormi, nodi, scritte, sito, trova, usa, video } from './aiuti.mjs';

const ffmpeg = await ffmpegDiProva();
const base = cartellaInCasa('filo-test-g2-');
const file = videoDiProva(ffmpeg, join(base, 'saggio.mp4'), { secondi: 60, w: 640, h: 360 });
const lungo = videoDiProva(ffmpeg, join(base, 'lezione.mp4'), { secondi: 1300, w: 160, h: 90 });
test.use({ envInPiu: { FILO_FFMPEG: ffmpeg } });

const usciti = async (app) => { const d = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR); return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.mp4')) : []; };
const tasto = (re) => (n) => n.tag === 'button' && re.test(n.testo);
async function pronto(app) {
  const p = await apriCon(app, file);
  await dormi(1500);
  await p.keyboard.press(' ');
  return p;
}
async function dalMenu(p, voce) {
  await p.mouse.click(600, 200, { button: 'right' });
  await dormi(700);
  await menuDi(p).scegli(voce);
}

test('r1: «Salva video come…» su un video del computer salva', async ({ app }) => {
  test.setTimeout(60_000);
  const p = await pronto(app);
  await dalMenu(p, 'Salva video come…');
  expect(await aspetta(async () => (await usciti(app)).length, 10000), `si legge: ${(await scritte(p)).join(' · ')}`).toBeTruthy();
});

test('r1: «Trascrivi» su un video del computer comincia a trascrivere', async ({ app }) => {
  test.setTimeout(60_000);
  const p = await pronto(app);
  await dalMenu(p, 'Trascrivi');
  expect(await aspetta(async () => (await scritte(p)).some((t) => /Non sono riuscito a leggere/.test(t)), 5000), 'il video del computer non si legge').toBe(null);
});

test('r2: «Salva» premuto appena aperto il video salva', async ({ app }) => {
  test.setTimeout(60_000);
  const p = await apriCon(app, file);
  await usa(p, 'pezzo');
  const b = await aspetta(() => trova(p, tasto(/^Salva$/)), 5000);
  await p.mouse.click(b.cx, b.cy);
  expect(await aspetta(async () => (await usciti(app)).length, 12000), `si legge: ${(await scritte(p)).join(' · ')}`).toBeTruthy();
});

test('r3: se il sito non risponde più, la copia tenuta si offre lo stesso', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await sito({ file: (n) => (n === 'lezione.mp4' ? lungo : null) });
  const url = `${s.base}/lezione.mp4`;
  try {
    const p = await apriIndirizzo(app, url);
    await aspetta(async () => (await video(p)).t > 0.3);
    await p.keyboard.press(' ');
    const b = await trova(p, tasto(/^Tieni una copia$/));
    await p.mouse.click(b.cx, b.cy);
    expect(await aspetta(async () => (await usciti(app)).length)).toBeTruthy();
    await dormi(1500);
    await app.evaluate(({ BrowserWindow }) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; T.closeTab(T.activeId); });
  } finally { s.chiudi(); }
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, {}); }, url);
  await dormi(3000);
  const q = await aspetta(() => app.windows().filter((w) => /lezione\.mp4/.test(w.url())).pop());
  expect((await scritte(q)).join(' · ')).toMatch(/copia/i);
});

test('r4: ruotato il video, anche la figurina della barra è ruotata', async ({ app }) => {
  test.setTimeout(60_000);
  const p = await pronto(app);
  await usa(p, 'ruota');
  await dormi(600);
  const barra = await trova(p, classe('lv-binario'));
  await p.mouse.move(barra.x + barra.w / 2, barra.cy);
  await dormi(1500);
  let f = null;
  for (const n of (await nodi(p)).filter(classe('lv-figurina'))) f = await box(p, n);
  expect(f.h, `figurina ${Math.round(f.w)}×${Math.round(f.h)} di un video in piedi`).toBeGreaterThan(f.w);
});

test('r5: la chat sa se il video è allo specchio o ruotato', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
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
      const esiti = messages.slice(u + 1).filter((m) => m.role === 'tool').map((m) => String(m.content));
      if (!esiti.length) return { ...b(attempts), text: '', toolCalls: [{ id: `c${u}`, name: 'web', arguments: JSON.stringify({ azione: 'video', cosa: 'stato' }) }], finishReason: 'tool_calls' };
      globalThis.__esito = esiti.join(' ');
      return { ...b(attempts), text: 'Va bene.', toolCalls: [], finishReason: 'stop' };
    };
  });
  const p = await pronto(app);
  await usa(p, 'specchia');
  await usa(p, 'ruota');
  const c = await trova(p, classe('lv-casella'));
  await p.mouse.click(c.cx, c.cy);
  await p.keyboard.insertText('com’è messo il video?');
  await p.keyboard.press('Enter');
  await chatAccanto(app);
  const esito = await aspetta(() => app.evaluate(() => globalThis.__esito || ''), 20000);
  expect(esito).toMatch(/specchi/i);
  expect(esito).toMatch(/ruotat|rotazion|girat/i);
});

test('r6: ciò che resta fuori dal file è detto in italiano', async ({ app }) => {
  test.setTimeout(60_000);
  const p = await pronto(app);
  await usa(p, 'ruota');
  await usa(p, 'condividi');
  const detto = await aspetta(async () => (await scritte(p)).find((t) => /nel file/.test(t)), 8000);
  expect(detto).toMatch(/rotazione/i);
  expect(detto).not.toMatch(/(^|\. )Rotazione non è/);
});
