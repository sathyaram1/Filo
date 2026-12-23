// #3487 giro 1: una cosa che la versione nuova NON porta. Le righe sono quelle vere della 0.3.37: finché parlano d'altro Filo
// non deve prometterla, e la segnalazione deve restare possibile come senza aggiornamento.

import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';

const RIGHE = [
  'Se chiedi a Filo un parere su una sua pagina, come la home, ora vede la foto della pagina e non solo la descrizione. Vale con i modelli che accettano immagini.',
  'Lo zoom che dai a un sito resta anche dopo aver chiuso Filo: lo imposti una volta e lo ritrovi a ogni avvio.',
  'Un file ripartito con «Riprova» nei Download si mette di nuovo in pausa e riprende da solo dopo un calo di rete. Se l\'avevi scaricato da una scheda aperta da un altro paese, «Riprova» e «Ri-scarica» lo riprendono da quel paese anche dopo aver chiuso la scheda o Filo, invece che dalla tua connessione.',
  'In chat «timer 10 minuti» parte subito, senza ripescare conversazioni che non c\'entrano.',
];
const CASI = [
  ['rinomina il file scaricato', 'Mi dispiace, non posso ancora rinominare un file scaricato: questa funzione non esiste in Filo.'],
  ['converti il file scaricato in pdf', 'Mi dispiace, non posso ancora convertire un file in pdf: questa funzione non esiste in Filo.'],
  ['scarica tutte le foto della pagina', 'Mi dispiace, non posso ancora scaricare tutte le foto insieme: questa funzione non esiste in Filo.'],
];

async function esceLa37(app, testServer) {
  const novita = testServer.asset(JSON.stringify({
    formato: 1, versione: '0.3.37', capacita: [],
    note: [{ versione: '0.3.37', righe: RIGHE.map((testo) => ({ testo })) }, { versione: '0.3.36', righe: [{ testo: 'Una cosa di prima.' }] }],
  }), 'application/json');
  await app.evaluate((_e, a) => {
    globalThis.__prova = globalThis.__filoUpdater.perProva(a);
    globalThis.__prova.finto.emit('update-available', { version: '0.3.37', tag: 'v0.3.37', files: [] });
  }, { piattaforma: 'win32', versione: '0.3.36', cartella: cartellaTemporanea('filo-arriva-'), avvisoVero: false, novita });
}

for (const [chiede, risponde] of CASI) {
  test(`r1 «${chiede}»: la versione nuova non lo fa, e Filo non lo promette`, async ({ app, testServer }) => {
    await esceLa37(app, testServer);
    await modelloFinto(app, [{ text: risponde }]);
    const page = await home(app);
    await chiedi(page, chiede);
    const risposta = page.locator('.dash-bubble-filo').last();
    await expect(risposta).toContainText('non posso ancora', { timeout: 15_000 });
    // La proposta di segnalazione è il segno che il turno è finito: senza aggiornamento esce sempre.
    await expect(page.locator(CONFIRM_HOST).first().or(page.locator('.dash-aggiorna').first())).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: 'tests/.shots/verifica-3487-r1.png' });
    await expect(risposta).not.toContainText('Arriva con');
    await expect(page.locator('.dash-aggiorna')).toHaveCount(0);
    await expect(page.locator(CONFIRM_HOST).first()).toBeVisible();
  });
}
