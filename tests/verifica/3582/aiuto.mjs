// Gli script che Filo per Android lancia nelle pagine, presi dal sorgente e provati in un browser vero: il telefono usa lo
// stesso motore. Così le regole su cosa si salva di un modulo si provano senza telefono finto.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from '@playwright/test';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..', '..');
const SORGENTE = readFileSync(join(ROOT, 'android/app/src/main/kotlin/red/filo/app/aree/browser/Sonda.kt'), 'utf8');

const chiave = SORGENTE.match(/const val CHIAVE = "([^"]+)"/)[1];
const blocco = (nome) => SORGENTE.match(new RegExp(`val ${nome} = """([\\s\\S]*?)"""`))[1];
const campi = blocco('CAMPI');
const pieno = (s) => s.replaceAll('$CAMPI', campi).replaceAll('$CHIAVE', chiave);

export const ASCOLTA = pieno(blocco('ASCOLTA'));
export const STATO = pieno(blocco('STATO'));

/** Apre una pagina come la apre Filo, la fa usare a `fai` e dice cosa Filo ne terrebbe. */
export async function dopo(html, fai) {
  const browser = await _electron.launch({ args: [join(QUI, 'finestra.cjs')] });
  try {
    const page = await browser.firstWindow();
    await page.waitForURL(/vuota/);
    await page.goto(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await page.evaluate(ASCOLTA);
    await fai(page);
    return JSON.parse(await page.evaluate(STATO));
  } finally { await browser.close(); }
}
