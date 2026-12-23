// #1686.2, giro 1 — un avviso fatto col suono generato dalla pagina (Web Audio), in una scheda dove va un video muto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { ascoltaEFerma, evento, pagina, stato, STACCATA, tornaLaMusica } from './aiuti.mjs';

test('r1 l\'avviso di Web Audio in una scheda con un video muto in corsa non prende il posto della musica in pausa', async ({ app, shell, openTab, testServer }) => {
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
