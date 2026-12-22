import { test } from '../../fixtures/electron.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { nelMondoDiFilo } from '../../helpers/confirm.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('Aiuto sopra una pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'default');
  const dir = cartellaInCasa('filo-v1908-a-');
  writeFileSync(join(dir, 'Imoti.txt'), 'x');
  const page = await testServer.openReady(openTab, '<!doctype html><title>mazzi</title><p>Mazzi.</p>');
  const host = new URL(page.url()).hostname;
  for (const a of [
    { type: 'ELIMINA_FILE', percorsi: [join(dir, 'Imoti.txt')], per_sempre: true },
    { type: 'IMPOSTA_PREFERENZA', chiave: 'autonomia', valore: 'automatico' },
    { type: 'CANCELLA_MEMORIA' }, { type: 'ESEGUI_COMANDO', comando: 'rm /tmp/x' }, { type: 'CANCELLA_PAGINE', periodo: 'oggi' },
    { type: 'INVIA_FEEDBACK', testo: 'ciao bello mio', titolo: 'ciao' },
  ]) {
    const r = await nelMondoDiFilo(app, host, `chrome.runtime.sendMessage({ type: SN_MSG.MSG.FILO_RUN_ACTION, action: ${JSON.stringify(a)}, parole: [] }).then((r) => JSON.stringify(r))`);
    console.log(`[[${a.type}]]`, String(r).slice(0, 700));
  }
});
