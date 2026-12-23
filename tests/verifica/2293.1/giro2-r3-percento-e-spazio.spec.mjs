import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, lancia, legge } from './chat.mjs';

test('r3 col prompt di Windows un indirizzo fra virgolette con un «%» o un «!» si legge', async ({ app }) => {
  for (const indirizzo of ['https://a.example/ricette%20veloci', 'https://a.example/ciao!']) {
    expect.soft(await legge(app, `curl "${indirizzo}"`, 'cmd'), indirizzo).toEqual({ indirizzi: [indirizzo], oltre: '' });
  }
});

test('r3 uno spazio nel percorso non nasconde il sito, che è scritto', async ({ app }) => {
  test.setTimeout(60_000);
  await prepara(app);
  const url = 'https://a.example/?q=ricette veloci';
  const c = await lancia(app, `curl -s -m 1 "${url}"`, `scarica ${url}`);
  expect(c._uscitaComando).not.toBe('illeggibile');
});
