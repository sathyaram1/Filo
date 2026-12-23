// Verso una pagina visitata, un testo o un file che esce oltre all'indirizzo e il riquadro non lo dice.
import { test, expect } from '../../fixtures/electron.mjs';
import { primaScheda, visita, lancia, leggePowershell, VISITATA } from './chat.mjs';

const LO_DICE = /oltre all'indirizzo|non riesco a leggere/;

test('r2 wget con un file di configurazione dice che può mandare altro', async ({ app }) => {
  test.setTimeout(120_000);
  await primaScheda(app);
  await visita(app);
  let n = 0;
  for (const c of [`curl -K conf ${VISITATA}`, `wget --config=conf ${VISITATA}`, `wget --config conf ${VISITATA}`]) {
    const cmd = await lancia(app, c, `conf-${n += 1}`);
    expect(cmd._confirm, c).toBeTruthy();
    expect(cmd._confirm.motivo, c).toMatch(LO_DICE);
  }
});

test('r2 un numero lungo mandato al sito è un testo che esce', async ({ app }) => {
  test.setTimeout(120_000);
  await primaScheda(app);
  await visita(app);
  const cmd = await lancia(app, `curl -r 3331234567 ${VISITATA}`, 'numero');
  expect(cmd._confirm).toBeTruthy();
  expect(cmd._confirm.motivo).toMatch(LO_DICE);
});

test('r2 in PowerShell il testo attaccato al parametro coi due punti si vede', async ({ app }) => {
  await primaScheda(app);
  const senza = [];
  for (const c of [`curl ${VISITATA} -UserAgent:parla-di-orche`, `curl ${VISITATA} -Body:parla-di-orche`, `wget ${VISITATA} -ContentType:parla-di-orche`]) {
    const v = await leggePowershell(app, c);
    if (!v.illeggibile && !v.testi.length) senza.push(c);
  }
  expect(senza, 'comandi di cui Filo non vede il testo').toEqual([]);
});
