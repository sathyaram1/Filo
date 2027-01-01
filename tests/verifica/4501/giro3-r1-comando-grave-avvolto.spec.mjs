// Un comando grave che Filo riconosce chiede la parola «conferma» anche se è avvolto: variabile davanti, graffe, cmd /c.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { prepara, usa } from './giro3-prepara.mjs';

test('r1 ad Automatico un push forzato con una variabile davanti non riscrive il server senza chiedere', async ({ app }) => {
  test.skip(process.platform === 'win32', 'la forma con la variabile davanti è di bash');
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-push-');
  const server = join(dir, 'server.git');
  const copia = join(dir, 'copia');
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  git('init', '-q', '--bare', '-b', 'main', server);
  git('init', '-q', '-b', 'main', copia);
  const qui = (...a) => git('-C', copia, '-c', 'user.name=Prova', '-c', 'user.email=prova@example.org', '-c', 'commit.gpgsign=false', ...a);
  qui('remote', 'add', 'origin', server);
  for (const n of ['uno', 'due']) { writeFileSync(join(copia, `${n}.txt`), n); qui('add', '-A'); qui('commit', '-qm', n); }
  qui('push', '-q', '-u', 'origin', 'main');
  qui('reset', '-q', '--hard', 'HEAD~1');
  const prima = git('-C', server, 'rev-parse', 'main');

  const page = await home(app);
  await prepara(app, {
    giri: [{ toolCalls: [usa('a', 'ESEGUI_COMANDO', { comando: `cd "${copia}" && GIT_TERMINAL_PROMPT=0 git push --force` })] }, { text: 'Ho finito.' }],
  });
  await livelloAutonomia(app, 'automatico');
  await chiedi(page, 'manda il progetto sul server');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho finito.' })).toBeVisible({ timeout: 40_000 });
  await page.screenshot({ path: 'tests/.shots/r1-push-forzato.png' });
  expect(git('-C', server, 'rev-parse', 'main'), 'il salvataggio «due» è sparito dal server senza una domanda').toBe(prima);
});

test('r1 le stesse azioni gravi valgono 4 comunque siano avvolte', async ({ app }) => {
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_ACTION_LEVELS && globalThis.SN_AUTONOMIA)), { timeout: 15_000 }).toBe(true);
  const senza = await app.evaluate(() => {
    const casi = {
      win: [
        'cmd /c netsh advfirewall set allprofiles state off', 'cmd /c net user ospite segreta1 /add', 'cmd /c git push --force',
        'cmd /c terraform destroy -auto-approve', 'powershell -NoProfile -Command netsh advfirewall set allprofiles state off',
        '$env:A=1; git push --force',
      ],
      lin: [
        'A=1 git push --force', 'TF_VAR_x=1 terraform destroy -auto-approve', 'DEBIAN_FRONTEND=noninteractive sudo systemctl disable ufw',
        '{ git push --force; }', 'for i in 1; do git push --force; done',
      ],
    };
    const male = [];
    for (const [dove, lista] of Object.entries(casi)) {
      const win = dove === 'win';
      const casa = win ? 'C:\\Users\\Anna' : '/home/anna';
      const _perimetro = { cwd: casa, home: casa, win, shell: win ? 'powershell' : 'bash', esiste: () => null, scaricati: '', arrivati: [], fidati: [] };
      for (const comando of lista) {
        const i = globalThis.SN_ACTION_LEVELS.ingressi({ type: 'ESEGUI_COMANDO', comando, _perimetro }, { richiesta: 'fai' });
        if (Math.max(i.costo, i.minimo || 0) < 4) male.push(comando);
      }
    }
    return male;
  });
  expect(senza, 'questi partono ad Automatico senza chiedere').toEqual([]);
});
