// #1686.2, giro 1 — la musica messa in pausa a mano nella pagina torna con «rimettimi la musica», qualunque avviso sia
// suonato dopo. `audible` lo dà il test, con l'evento del motore; il modello è finto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const WAV = `const wav = (dur) => { const rate = 8000, n = Math.round(dur * rate), buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  str(36, 'data'); dv.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })); };`;

const pagina = (titolo, js, corpo = '') => `<!doctype html><title>${titolo}</title><p>${titolo}</p>${corpo}<script>${WAV}\n${js}</script>`;
const STACCATA = pagina('Musica', 'window.a = new Audio(wav(60));');

const evento = (app, titolo, audible) => app.evaluate(({ BrowserWindow }, [t, a]) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.tabs.find((x) => x.title === t).view.webContents.emit('audio-state-changed', { audible: a });
}, [titolo, audible]);
const stato = (app, titolo) => app.evaluate(({ BrowserWindow }, t) => {
  const tab = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.title === t);
  return { lettori: Number(tab._mediaInCorso) || 0, inForse: tab._suonoInForse || 0, ultimo: globalThis.SN_AUDIO_STATE.ultimoSuono(tab) };
}, titolo);
const allaHome = (shell) => shell.evaluate(async () => {
  const s = await window.filoShell.tabs.snapshot();
  await window.filoShell.tabs.activate(s.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
});

// L'utente ascolta, poi preme pausa nella pagina.
async function ascoltaEFerma(app, p, titolo = 'Musica') {
  await p.evaluate(() => { a.currentTime = 7; return a.play(); });
  await expect.poll(async () => (await stato(app, titolo)).lettori).toBe(1);
  await evento(app, titolo, true);
  await p.waitForTimeout(400);
  await p.evaluate(() => a.pause());
  await expect.poll(async () => (await stato(app, titolo)).lettori).toBe(0);
  await evento(app, titolo, false);
  await expect.poll(async () => (await stato(app, titolo)).inForse).toBe(0);
  expect((await stato(app, titolo)).ultimo).toBeGreaterThan(0);
}

async function rimettila(app, shell, chat, frase = 'rimettimi la musica') {
  await allaHome(shell);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'v1', name: 'RIPRENDI_AUDIO', arguments: '{}' }] },
    { text: 'Secondo giro.' },
  ]);
  await chiedi(chat, frase);
}

async function tornaLaMusica(app, shell, chat, musica) {
  await rimettila(app, shell, chat);
  await expect.poll(() => musica.evaluate(() => a.paused), { timeout: 6000 }).toBe(false);
  expect(await musica.evaluate(() => a.currentTime)).toBeGreaterThanOrEqual(7);
  await expect(chat.locator('.dash-activity').last()).toContainText('Ripartita Musica', { timeout: 10_000 });
  await ripristina(app);
}

test('musica fuori dal documento fermata a mano, poi tre avvisi di fila da un riquadro di un altro sito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const musica = await testServer.openReady(openTab, STACCATA);
  await ascoltaEFerma(app, musica);
  const dentro = testServer.html(pagina('Riquadro', 'window.b = new Audio(wav(0.5));')).replace('127.0.0.1', 'localhost');
  const posta = await testServer.openReady(openTab, pagina('Posta', '', `<iframe src="${dentro}" allow="autoplay"></iframe>`));
  let f = null;
  await expect.poll(() => { f = posta.frames().find((x) => x !== posta.mainFrame()); return !!f && f.url() === dentro; }).toBe(true);
  await f.waitForFunction(() => !!window.b);
  for (let i = 0; i < 3; i += 1) {
    await evento(app, 'Posta', true);
    await f.evaluate(() => b.play());
    await expect.poll(() => f.evaluate(() => b.ended)).toBe(true);
    await expect.poll(async () => (await stato(app, 'Posta')).lettori).toBe(0);
    await evento(app, 'Posta', false);
  }
  await expect.poll(async () => (await stato(app, 'Posta')).inForse).toBe(0);
  expect((await stato(app, 'Posta')).ultimo).toBe(0);
  await tornaLaMusica(app, shell, chat, musica);
  await rimettila(app, shell, chat);
  expect(JSON.stringify((await chiamateAlModello(app))[0])).not.toContain('[AUDIO FERMO] Posta');
  await ripristina(app);
});

test('l\'avviso suona nella stessa scheda della musica in pausa: torna la musica, non l\'avviso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const musica = await testServer.openReady(openTab, pagina('Musica', 'window.a = new Audio(wav(60)); window.b = document.body.appendChild(document.createElement("audio")); b.src = wav(0.5);'));
  await ascoltaEFerma(app, musica);
  await evento(app, 'Musica', true);
  await musica.evaluate(() => b.play());
  await expect.poll(() => musica.evaluate(() => b.ended)).toBe(true);
  await evento(app, 'Musica', false);
  await tornaLaMusica(app, shell, chat, musica);
  expect(await musica.evaluate(() => b.ended)).toBe(true);
});

test('l\'avviso di Web Audio in una scheda con un video muto in corsa non prende il posto della musica in pausa', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const musica = await testServer.openReady(openTab, STACCATA);
  await ascoltaEFerma(app, musica);
  const social = await testServer.openReady(openTab, pagina('Social', 'window.v = document.body.appendChild(document.createElement("audio")); v.src = wav(60); v.loop = true; v.muted = true;'));
  await social.evaluate(() => v.play());
  await expect.poll(async () => (await stato(app, 'Social')).lettori).toBe(1);
  await evento(app, 'Social', true);
  await social.evaluate(() => new Promise((ok) => { const c = new AudioContext(); const o = c.createOscillator(); o.connect(c.destination); o.onended = ok; o.start(); o.stop(c.currentTime + 0.5); setTimeout(ok, 1500); }));
  await evento(app, 'Social', false);
  await expect.poll(async () => (await stato(app, 'Social')).inForse).toBe(0);
  await tornaLaMusica(app, shell, chat, musica);
});

test('il brano finito e passato al successivo sullo stesso lettore fuori dal documento: riparte quello in pausa', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const musica = await testServer.openReady(openTab, STACCATA);
  await musica.evaluate(() => a.play());
  await expect.poll(async () => (await stato(app, 'Musica')).lettori).toBe(1);
  await musica.evaluate(() => { window.due = wav(45); a.src = due; return a.play(); });
  await ascoltaEFerma(app, musica);
  await tornaLaMusica(app, shell, chat, musica);
  expect(await musica.evaluate(() => a.src === due)).toBe(true);
});
