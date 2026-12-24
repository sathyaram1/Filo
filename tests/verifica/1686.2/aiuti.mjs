// Aiuti delle prove di #1686.2. `audible` lo dà il test, con l'evento del motore; il modello è finto.
import { expect } from '../../fixtures/electron.mjs';
import { modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const WAV = `const wav = (dur) => { const rate = 8000, n = Math.round(dur * rate), buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  str(36, 'data'); dv.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })); };`;

export const pagina = (titolo, js, corpo = '') => `<!doctype html><title>${titolo}</title><p>${titolo}</p>${corpo}<script>${WAV}\n${js}</script>`;
export const STACCATA = pagina('Musica', 'window.a = new Audio(wav(60));');

export const evento = (app, titolo, audible) => app.evaluate(({ BrowserWindow }, [t, a]) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.tabs.find((x) => x.title === t).view.webContents.emit('audio-state-changed', { audible: a });
}, [titolo, audible]);
export const stato = (app, titolo) => app.evaluate(({ BrowserWindow }, t) => {
  const tab = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.title === t);
  return { lettori: Number(tab._mediaInCorso) || 0, inForse: tab._suonoInForse || 0, ultimo: globalThis.SN_AUDIO_STATE.ultimoSuono(tab) };
}, titolo);
const allaHome = (shell) => shell.evaluate(async () => {
  const s = await window.filoShell.tabs.snapshot();
  await window.filoShell.tabs.activate(s.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
});

// L'utente ascolta, poi preme pausa nella pagina.
export async function ascoltaEFerma(app, p, titolo = 'Musica') {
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

export async function rimettila(app, shell, chat, frase = 'rimettimi la musica') {
  await allaHome(shell);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'v1', name: 'RIPRENDI_AUDIO', arguments: '{}' }] },
    { text: 'Secondo giro.' },
  ]);
  await chiedi(chat, frase);
}

export async function tornaLaMusica(app, shell, chat, musica) {
  await rimettila(app, shell, chat);
  await expect.poll(() => musica.evaluate(() => a.paused), { timeout: 6000 }).toBe(false);
  expect(await musica.evaluate(() => a.currentTime)).toBeGreaterThanOrEqual(7);
  await expect(chat.locator('.dash-activity').last()).toContainText('Ripartita Musica', { timeout: 10_000 });
  await ripristina(app);
}
