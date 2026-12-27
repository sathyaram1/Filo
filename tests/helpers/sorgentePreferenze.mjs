// Le Preferenze sono divise per area (#3523): chi ne legge il sorgente come testo lo legge intero da qui, o una sentinella
// resta verde perché guarda il file da cui il pezzo è uscito.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const nella = (cartella, re) => readdirSync(join(ROOT, cartella)).filter((f) => re.test(f)).sort().map((f) => `${cartella}/${f}`);
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

// Percorsi relativi alla radice del repo.
export const fileDellaPagina = () => nella('src/pages/preferences', /^preferences(-[\w-]+)?\.js$/);
export const fileDelModulo = () => nella('src/shared', /^(preferences|preferenze[A-Z]\w*)\.js$/);

export const sorgentePagina = () => fileDellaPagina().map(leggi).join('\n');
export const sorgenteModulo = () => fileDelModulo().map(leggi).join('\n');
