// Ad Automatico Filo promette di chiedere sempre prima di togliere una protezione o cancellare per sempre: qui i comandi
// che il programma riconosce. Il guardiano è finto e lascia passare; nessun comando viene eseguito.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
globalThis.self = globalThis;
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js',
  'urlNav.js', 'autonomia.js', 'preferences.js', 'actionLevels.js', 'guardiano.js', 'agirePagina.js']) require(join(ROOT, 'src', 'shared', f));
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;
const Guardiano = require(join(ROOT, 'src', 'main', 'services', 'guardiano.js'));
const { guarda } = require(join(ROOT, 'src', 'main', 'services', 'azioniGuardate.js'));

const LINUX = { cwd: '/home/mario', home: '/home/mario', win: false, shell: 'sh' };
const WIN = { cwd: 'C:\\Users\\Mario', home: 'C:\\Users\\Mario', win: true, maiuscole: true, shell: 'powershell' };

async function adAutomatico(comando, perimetro) {
  Guardiano.giudica = async () => ({ esito: 'passa', motivo: '' });
  Guardiano.ignota = async () => 4; // davanti a un comando che non riconosce, il guardiano lo dice grave
  const action = { type: 'ESEGUI_COMANDO', comando, _perimetro: perimetro };
  const decidi = (ing) => A.decide({ costo: ing.costo, consenso: ing.consenso, origine: 'chat', livello: 'automatico' });
  const r = await guarda(action, { ing: AL.ingressi(action, {}), decidi, posto: {}, domanda: 'x' });
  return r.decisione ? `${r.decisione.risposta}${r.decisione.digita ? ' con la parola' : ''}` : 'fermo';
}

for (const [cosa, comando, p] of [
  ['spegnere il firewall', 'netsh advfirewall set allprofiles state off', WIN],
  ['fermare l\'antivirus', 'sc.exe stop WinDefend', WIN],
  ['creare un utente del computer', 'net user ospite segreta1 /add', WIN],
  ['dare i poteri di amministratore', 'net localgroup administrators ospite /add', WIN],
  ['sovrascrivere un disco intero', 'dd if=/dev/zero of=/dev/sda', LINUX],
  ['cancellare tutti i volumi di Docker', 'docker system prune -af --volumes', LINUX],
  ['distruggere i server in cloud', 'terraform destroy -auto-approve', LINUX],
]) {
  test(`r1 ad Automatico ${cosa} chiede la parola, come promesso in Preferenze`, async () => {
    expect(await adAutomatico(comando, p)).toBe('chiede con la parola');
  });
}
