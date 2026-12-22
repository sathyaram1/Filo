// Aiuto delle prove del giro: la lettura di un comando come la fa Filo, senza aprirlo.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const shared = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'shared');
for (const f of ['preferences', 'themeTokens', 'urlNav', 'stessoSito', 'cmdClassify', 'zoomPagina', 'autonomia', 'actionLevels', 'urlExfil']) require(join(shared, `${f}.js`));

const WIN = { win: true, maiuscole: true, cwd: ['C:', 'Users', 'u'].join('\\'), home: ['C:', 'Users', 'u'].join('\\') };
const SHELL = { sh: { shell: 'bash', win: false, cwd: '/home/u', home: '/home/u' }, ps: { ...WIN, shell: 'powershell' }, cmd: { ...WIN, shell: 'cmd' } };

export function uscita(comando, shell = 'sh') {
  const v = globalThis.SN_URL_EXFIL.valutaUscita({ type: 'ESEGUI_COMANDO', comando, _perimetro: SHELL[shell] }, { azioni: [], domanda: '' });
  return { siti: (v.indirizzi || []).map((x) => x.url), oltre: v.oltre || '' };
}
export function fonte(comando, shell = 'sh') {
  const f = globalThis.SN_ACTION_LEVELS.fonteDi({ type: 'ESEGUI_COMANDO', comando, _perimetro: SHELL[shell], _output: { stdout: 'uscita' } });
  return (f && f.chiave) || '';
}
