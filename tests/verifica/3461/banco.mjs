// Aiuto delle prove del giro di #3461: il classificatore vero su un disco finto, e la decisione a Normale dopo una lettura.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) require(`../../../src/shared/${f}`);
const { SN_CMD_CLASSIFY: C, SN_ACTION_LEVELS: AL, SN_AUTONOMIA: A } = globalThis;

const CASA = '/home/anna';
const CASA_W = 'C:\\Users\\Anna';
const CARTELLE = ['', '/progetto', '/Downloads', '/foto', '/Library'];
const disco = (casa) => new Set(CARTELLE.map((c) => (casa + c).toLowerCase().replace(/\\/g, '/')));
const DISCO = disco(CASA);
const DISCO_W = disco(CASA_W);
const sonda = (d) => (p) => (d.has(String(p).toLowerCase().replace(/\\/g, '/')) ? 'cartella' : null);

export const linux = (cwd = `${CASA}/progetto`) => ({ cwd, home: CASA, win: false, shell: 'bash', esiste: sonda(DISCO), arrivati: [], fidati: [] });
export const windows = (shell) => ({ cwd: `${CASA_W}\\progetto`, home: CASA_W, win: true, maiuscole: true, shell, esiste: sonda(DISCO_W), arrivati: [], fidati: [] });
export const costo = (comando, ctx) => C.costoDettaglio(comando, ctx).costo;
export const dopoUnaLettura = (comando, ctx) => A.decideDettaglio({
  ...AL.ingressi({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx }, { richiesta: comando }), livello: 'default', stato: 'contaminato',
}).risposta;
