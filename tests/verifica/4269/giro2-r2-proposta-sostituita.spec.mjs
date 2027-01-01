// r2 — una richiesta nuova non butta via il BIOS che aspetta, né ciò che Filo ha promesso di riproporre.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { windowsFinto, mettiSis, proponi, bolla } from './finto.mjs';

const GIORNO = 86400000;
const bios = () => ({ id: 'b-1', uid: 'b', rev: 1, classe: 'Firmware', sistema: true, versione: '1.5.0', data: Date.now() - 20 * GIORNO, hw: '', adesso: null });

test('r2 col BIOS che aspetta, «togli Opera» gli lascia il suo pulsante', async ({ app }) => {
  await windowsFinto(app, { offerte: { driver: [bios()], windows: [] } });
  const casa = await home(app);
  await proponi(app, { gruppo: 'bios' });
  const vai = bolla(casa, 'bios').getByRole('button', { name: 'Aggiorna e riavvia' });
  await expect(vai).toBeVisible();
  await proponi(app, { nome: 'Opera' });
  await expect(bolla(casa, 'proposta')).toContainText('tolgo il programma');
  await expect(vai).toBeVisible();
});

test('r2 «fallo stasera» vale anche se intanto si chiede di togliere un programma', async ({ app }) => {
  await windowsFinto(app, { installati: [{ id: 'p-opera', nome: 'Opera' }, { id: 'p-word', nome: 'Word' }] });
  const casa = await home(app);
  await proponi(app, {});
  await expect(bolla(casa, 'proposta')).toContainText('il driver della scheda video');
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.rimanda(0.05));
  await proponi(app, { nome: 'Word' });
  await expect(bolla(casa, 'proposta')).toContainText('il programma che hai chiesto');
  await mettiSis(app, {});
  await expect.poll(async () => { await app.evaluate(() => globalThis.SN_SALUTE_MAIN.controlla()); return bolla(casa, 'proposta').innerText(); }, { timeout: 8000 }).toContain('il driver della scheda video');
});
