// Verifica #3492 giro 5, rilievo 1: con «Non mandare ai modelli» acceso il testo già trascritto non arriva a nessun modello,
// qualunque strada lo faccia partire.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { parlato, scriviAudio } from '../../helpers/audioDiProva.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { home, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';

const FRASI = ['Il muro della cucina è tre metri e quaranta.', 'Chiama il Ferrari per le piastrelle.', 'Entro venerdì serve il preventivo.'];
const SUE = /tre metri|Ferrari|preventivo/;
const APRE = join(process.cwd(), 'src', 'main', 'services', 'fileDelComputer.js');

// Un vocale già trascritto e poi vietato, come lo farebbe una persona.
async function vocaleVietato(app) {
  await app.evaluate(async (_e, frasi) => {
    await globalThis.SN_STORAGE.setSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry }, models: { ...globalThis.SN_TEST_MODELS.models } });
    let n = 0;
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: frasi[n++ % frasi.length], usage: { seconds: 30, costUsd: 0.0001 }, generationId: null });
  }, FRASI);
  const file = scriviAudio(join(cartellaTemporanea('filo-vocale-'), 'Vocale cantiere.wav'), parlato(70));
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)?._filoTabs;
    const t = tm?.tabs.find((x) => x.id === tm.activeId);
    return !!t && !t.view.webContents.isLoading();
  }), { timeout: 20_000 }).toBe(true);
  await app.evaluate(async ({ BrowserWindow }, [modulo, f]) => {
    await process.mainModule.require(modulo).apriDalSistema([f], BrowserWindow.getAllWindows().find((x) => x._filoTabs));
  }, [APRE, file]);
  const mie = () => app.windows().filter((w) => w.url().startsWith('filo://audio/audio.html'));
  await expect.poll(() => mie().length, { timeout: 20_000 }).toBeGreaterThan(0);
  const p = mie().pop();
  await p.locator('[data-proposta="trascrivi"]').click({ timeout: 20_000 });
  await expect.poll(() => p.evaluate(() => !!window.SN_LETTORE_PAGINA.stato().testo?.completo), { timeout: 30_000 }).toBe(true);
  await p.locator('#titolo').click({ button: 'right' });
  await menuDi(p).scegli('Non mandare ai modelli');
  await expect(p.locator('#dati')).toContainText('non va ai modelli');
  return p;
}

// Ogni chiamata a un modello, da qualunque funzione parta.
const spia = (app) => app.evaluate(() => {
  globalThis.__usciti = [];
  const P = globalThis.SN_PROVIDERS;
  for (const k of Object.keys(P)) {
    if (typeof P[k] !== 'function' || !/complete/i.test(k)) continue;
    P[k] = async (a) => { globalThis.__usciti.push(JSON.stringify(a?.messages || a)); throw Object.assign(new Error('finto'), { status: 500 }); };
  }
});
const conIlTesto = (app) => app.evaluate((_e, r) => globalThis.__usciti.filter((x) => new RegExp(r).test(x)).length, SUE.source);

async function seleziona(p) {
  const b = await p.locator('.au-frase').first().boundingBox();
  const y = b.y + b.height / 2;
  await p.mouse.move(b.x + 5, y); await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.8, y, { steps: 8 }); await p.mouse.up();
  return { x: b.x + 30, y };
}

test('r1 selezionare una frase di un audio vietato non la manda a un modello', async ({ app }) => {
  const p = await vocaleVietato(app);
  await spia(app);
  await seleziona(p);
  await p.waitForTimeout(3000);
  expect(await conIlTesto(app), 'la frase selezionata è partita da sola').toBe(0);
});

test('r1 «Traduci» dal tasto destro su una frase di un audio vietato non la manda a un modello', async ({ app }) => {
  const p = await vocaleVietato(app);
  const dove = await seleziona(p);
  await p.waitForTimeout(3000);
  await spia(app);
  await p.mouse.click(dove.x, dove.y, { button: 'right' });
  await menuDi(p).scegli('Traduci');
  await p.waitForTimeout(3000);  expect(await conIlTesto(app), 'la traduzione è partita senza l\'avviso').toBe(0);
});

test('r1 correggere una frase di un audio vietato non la manda a un modello', async ({ app }) => {
  const p = await vocaleVietato(app);
  await spia(app);
  await p.locator('.au-frase', { hasText: 'piastrelle' }).first().dblclick();
  await p.keyboard.press('End');
  await p.keyboard.type(' anche doamni mattnia presot. ');
  await p.waitForTimeout(6000);
  expect(await conIlTesto(app), 'il correttore ha mandato la frase').toBe(0);
});

test('r1 guardare la finestra di Filo non manda la foto del testo di un audio vietato', async ({ app }) => {
  await vocaleVietato(app);
  await spia(app);
  await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'VEDI_SCHERMO', finestra: 'Filo', domanda: 'cosa dice?' }, { sender: null, win }).catch(() => {});
  });
  const foto = await app.evaluate(() => globalThis.__usciti.filter((x) => /image/.test(x)).length);
  expect(foto, 'la foto della pagina è partita').toBe(0);
});

test('r1 il titolo di un audio vietato, lasciato nella chat della home, non ne porta il testo al modello', async ({ app, openTab }) => {
  const p = await vocaleVietato(app);
  const dati = await p.evaluate(() => {
    const dt = new DataTransfer();
    document.getElementById('titolo').dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
    return dt.getData('text/plain');
  });
  await modelloFinto(app, [{ text: 'Eccomi.' }]);
  await openTab('filo://newtab/dashboard.html');
  const chat = await home(app);
  // Un testo lasciato su una casella ci entra così: un rilascio finto Chromium non lo scrive.
  await chat.locator('#input').click();
  await chat.keyboard.insertText(`${dati}\ndi cosa parla?`);
  await chat.keyboard.press('Enter');
  await expect(chat.locator('.dash-bubble-filo').getByText('Togli e continua')).toBeVisible({ timeout: 20_000 });
  expect(JSON.stringify(await chiamateAlModello(app)), 'la trascrizione è partita dalla chat').not.toMatch(SUE);
});
