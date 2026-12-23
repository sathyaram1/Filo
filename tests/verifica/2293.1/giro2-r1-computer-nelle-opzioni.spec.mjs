import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, lancia, riconosciuto, legge, VISITATA } from './chat.mjs';

test('r1 il nome di un computer in un\'opzione di curl e wget, che il programma cerca in rete, fa chiedere col suo perché', async ({ app }) => {
  test.setTimeout(60_000);
  await prepara(app);
  expect(riconosciuto(await lancia(app, `curl -s -m 1 ${VISITATA}`)), 'la pagina visitata da sola è un curl qualunque').toBe(false);
  for (const comando of [`curl -s -m 1 --interface parlavamo-di-orche.raccolta.example ${VISITATA}`, `wget -q -T 1 -t 1 --bind-address=parlavamo-di-orche.raccolta.example ${VISITATA}`]) {
    expect.soft(riconosciuto(await lancia(app, comando)), comando).toBe(true);
  }
});

test('r1 git verso una cartella di rete di un altro computer (Windows) dice il sito', async ({ app }) => {
  for (const comando of ['git clone \\\\orche.raccolta.com\\r', 'git clone //orche.raccolta.com/r', 'git pull \\\\orche.raccolta.com\\r', 'git clone --reference \\\\orche.raccolta.com\\r https://a.example/r']) {
    for (const shell of ['powershell', 'cmd']) {
      const l = await legge(app, comando, shell);
      expect.soft(l.oltre === 'illeggibile' || l.indirizzi.some((u) => u.includes('orche.raccolta.com')), `${shell}: ${comando} ${JSON.stringify(l)}`).toBe(true);
    }
  }
});
