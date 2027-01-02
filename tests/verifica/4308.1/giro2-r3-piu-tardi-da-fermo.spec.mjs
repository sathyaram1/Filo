import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { finto, chat, avanti, giri, carta } from './finto.mjs';

test('r3: fermato per quattro giorni, «Più tardi» non promette di riavviare appena i programmi sono chiusi', async ({ app }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const casa = await home(app);
  await finto(app);
  await chat(app, 'annulla', 4 * 24 * 60);
  await avanti(app, 24);
  await giri(app, 1);
  const tasto = carta(casa).getByRole('button', { name: 'Più tardi' });
  await expect(tasto).toBeVisible();
  await expect(tasto).not.toHaveAttribute('title', 'Lo faccio io quando i programmi sono chiusi e non usi il PC');
});
