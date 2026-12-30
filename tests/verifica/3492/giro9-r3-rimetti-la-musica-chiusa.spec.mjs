// Verifica #3492 giro 9, rilievo 3: «rimettimi la musica» detto in chat riapre anche il brano del lettore la cui scheda è
// stata chiusa, come fa per ogni altra scheda che suonava e come «Riprendi» sulla carta della home.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { musica, scriviAudio } from '../../helpers/audioDiProva.mjs';
import { modelloFinto, home, chiedi } from '../../helpers/chatFinta.mjs';
import { apri, lettori } from './lettore.mjs';

test('r3 «rimettimi la musica» riapre il brano del lettore chiuso', async ({ app, shell, openTab }) => {
  const p = await apri(app, scriviAudio(join(cartellaTemporanea('filo-musica-'), 'Brano.wav'), musica(60)));
  await expect.poll(() => p.evaluate(() => document.getElementById('suono').currentTime), { timeout: 20_000 }).toBeGreaterThan(5);
  await openTab('filo://newtab/dashboard.html');
  await shell.evaluate(() => window.filoShell.tabs.snapshot().then((s) => window.filoShell.tabs.close(s.tabs.find((t) => t.url.startsWith('filo://audio')).id)));
  await expect.poll(() => lettori(app).length).toBe(0);
  await modelloFinto(app, [{ text: '', toolCalls: [{ id: 'a1', name: 'scheda', arguments: '{"azione":"riprendi_audio"}' }] }, { text: 'Riparte.' }]);
  const chat = await home(app);
  await chiedi(chat, 'rimettimi la musica');
  await expect.poll(() => lettori(app).length, { timeout: 20_000 }).toBe(1);
  await expect.poll(() => lettori(app)[0].evaluate(() => !document.getElementById('suono').paused), { timeout: 15_000 }).toBe(true);
});
