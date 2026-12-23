// Verifica #3577, giro 1, rilievo 2: rilanciare una corsa di GitHub ferma non deve far uscire codice più vecchio di quello
// già pubblicato, con un numero più alto. GitHub rilancia una corsa sul commit di allora.
import { test, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
// prova riparata: lanciava il comando col nome che aveva alla critica, e il rilievo 1 gliel'ha cambiato.
const COMANDO = ['scripts/release-android.mjs', 'scripts/android-rilascio.mjs'].find((f) => existsSync(join(ROOT, f)));
const REPO = 'prova/filo';

test('r2 la corsa di un commit più vecchio di quello uscito non prepara una versione nuova', async () => {
  const casa = mkdtempSync(join(tmpdir(), 'filo-3577-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=p', '-c', 'user.email=p@p', ...a], { cwd: casa, encoding: 'utf8' }).trim();
  mkdirSync(join(casa, 'scripts', 'lib'), { recursive: true });
  mkdirSync(join(casa, 'android'));
  for (const f of ['scripts/android-rilascio.mjs', 'scripts/lib/android-rilascio.mjs', 'scripts/lib/android-firma.mjs']) cpSync(join(ROOT, f), join(casa, f));
  writeFileSync(join(casa, 'android', 'settings.gradle.kts'), '// uno\n');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'merge-gate: #1 via server');
  const vecchio = git('rev-parse', 'HEAD');
  writeFileSync(join(casa, 'android', 'settings.gradle.kts'), '// due\n');
  git('commit', '-qam', 'merge-gate: #2 via server');
  const uscito = git('rev-parse', 'HEAD');

  const apk = Buffer.from('il file uscito dal commit nuovo');
  const scheda = { versione: 5, file: 'Filo-5.apk', sha256: createHash('sha256').update(apk).digest('hex'), firma: 'a'.repeat(64), commit: uscito };
  const server = createServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    if (req.url.endsWith('/a/1')) return res.end(JSON.stringify(scheda));
    if (req.url.endsWith('/a/2')) return res.end(apk);
    return res.end(JSON.stringify({ id: 1, tag_name: 'android', assets: [
      { id: 1, name: 'filo-android.json', state: 'uploaded', url: `${base}/a/1` },
      { id: 2, name: 'Filo-5.apk', state: 'uploaded', url: `${base}/a/2` },
    ] }));
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  const numero = () => new Promise((ok) => {
    const p = spawn(process.execPath, ['scripts/android-rilascio.mjs', 'numero', join(casa, 'dist')], { cwd: casa, env: {
      ...process.env, GITHUB_OUTPUT: '', GITHUB_STEP_SUMMARY: '', GITHUB_REPOSITORY: REPO, GITHUB_RUN_NUMBER: '3', GH_TOKEN: 't',
      GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
    } });
    let uscita = '';
    p.stdout.on('data', (d) => { uscita += d; });
    p.stderr.on('data', (d) => { uscita += d; });
    p.on('close', (codice) => ok({ codice, uscita }));
  });
  try {
    // Controprova: dal commit uscito in poi la versione si prepara.
    const dopo = await numero();
    expect(dopo.uscita).toContain('pronta=si');
    git('checkout', '-q', vecchio);
    const prima = await numero();
    expect(prima.uscita, `il codice di prima uscirebbe sopra quello nuovo:\n${prima.uscita}`).not.toContain('pronta=si');
  } finally {
    server.close();
    rmSync(casa, { recursive: true, force: true });
  }
});
