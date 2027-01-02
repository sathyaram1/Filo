// «libera spazio, docker si è mangiato tutto»: guardare quanto spazio occupa è una lettura, e pulire la cache la guarda il guardiano.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('r3 le letture di docker partono, e una pulizia della sola cache arriva al guardiano', async ({ app }) => {
  await home(app);
  const di = (comando) => app.evaluate((_e, c) => globalThis.SN_ACTION_LEVELS.ingressi({ type: 'ESEGUI_COMANDO', comando: c }, {}), comando);
  for (const c of ['docker system df', 'docker ps', 'docker images']) expect((await di(c)).costo, c).toBeLessThan(2);
  for (const c of ['docker builder prune -f', 'docker image prune -f']) expect((await di(c)).ignota, c).toBe(true);
  expect((await di('docker system prune -a --volumes -f')).costo).toBe(4);
});
