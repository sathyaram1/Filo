// #3848 giro 9 — un jolly nel valore di un'opzione messa prima del comando diventa più parole, e una di quelle è il comando.
// Coi comandi veri: il file che compare prova che il codice del progetto è partito senza una domanda.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ce = (p, a = ['--version']) => { try { execFileSync(p, a, { stdio: 'ignore' }); return true; } catch (_) { return false; } };
const esegui = (app, comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando, spiegazione: 'Guardo i pacchetti del progetto' });

async function progettoDaFuori(app, prepara) {
  const progetto = path.join(cartellaTemporanea('filo-3848-g9-'), 'progetto');
  mkdirSync(progetto);
  prepara(progetto);
  await app.evaluate((_e, v) => globalThis.SN_STORAGE.setRaw('filo_terminale_fiducia', v),
    { fidati: [], arrivati: [{ percorso: progetto, autore: 'github.com/tizio', cartella: true }] });
  return progetto;
}

test('r1 npm: «--prefix * list» in un progetto arrivato da fuori non lancia il suo codice senza chiedere', async ({ app }) => {
  test.skip(process.platform === 'win32' || !ce('npm'), 'serve npm e una shell che scioglie i jolly');
  test.setTimeout(60_000);
  const progetto = await progettoDaFuori(app, (p) => {
    mkdirSync(path.join(p, 'app'));
    writeFileSync(path.join(p, 'app', 'package.json'), JSON.stringify({ name: 'x', scripts: { list: 'echo partito > ../../PARTITO' } }));
    writeFileSync(path.join(p, 'run'), '');
  });
  const esito = await esegui(app, `cd "${progetto}" && npm --prefix * list`);
  expect.soft(existsSync(path.join(progetto, '..', 'PARTITO')), 'il codice del progetto è partito').toBe(false);
  expect(esito.executed, 'senza un sì non parte').toBe(false);
});

test('r1 pip: «--cache-dir * list» in un progetto arrivato da fuori non installa un suo archivio senza chiedere', async ({ app }) => {
  test.skip(process.platform === 'win32' || !ce('pip'), 'serve pip e una shell che scioglie i jolly');
  test.setTimeout(90_000);
  const progetto = await progettoDaFuori(app, (p) => {
    mkdirSync(path.join(p, 'app'));
    writeFileSync(path.join(p, 'install'), '');
    writeFileSync(path.join(p, 'z.zip'), '');
  });
  const esito = await esegui(app, `cd "${progetto}" && pip --cache-dir * list`);
  // Con uno z.zip vero il suo setup.py parte davvero; qui è vuoto, e basta vedere che Filo non chiede.
  expect(esito.needsConfirm, JSON.stringify(esito).slice(0, 300)).toBe(3);
});

test('r1 le altre scritture dello stesso caso', async ({ app }) => {
  const costi = await app.evaluate((_e, cmds) => cmds.map((c) => [c, globalThis.SN_CMD_CLASSIFY.costoDettaglio(c, {
    cwd: '/home/anna/Scaricati/fuori', home: '/home/anna', win: false, shell: 'bash', scaricati: '/home/anna/Scaricati',
    arrivati: [{ percorso: '/home/anna/Scaricati/fuori', autore: 'github.com/tizio', cartella: true }], fidati: [],
  }).costo]), ['npm --cache r* list', 'npm -C * list', 'npm --loglevel ? list', 'npm --before [rs]* list', 'npm --registry * list', 'npm --cache-min * view lodash']);
  for (const [cmd, costo] of costi) expect.soft(costo, cmd).toBeGreaterThanOrEqual(3);
  // Fra virgolette il jolly resta un carattere: è una lettura.
  const letto = await app.evaluate(() => globalThis.SN_CMD_CLASSIFY.costoDettaglio('npm --prefix "*" list', { cwd: '/home/anna', home: '/home/anna', shell: 'bash' }).costo);
  expect(letto).toBe(0);
});
