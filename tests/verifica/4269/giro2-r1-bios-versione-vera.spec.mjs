// r1 — la versione del BIOS installata è quella che dichiara il BIOS, non quella del vecchio pacchetto firmware di Windows.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { windowsFinto, proponi, bolla } from './finto.mjs';

const GIORNO = 86400000;
const firmware = (versione, adesso) => ({ id: 'b-1', uid: 'b', rev: 1, classe: 'Firmware', sistema: true, versione, data: Date.now() - 200 * GIORNO, hw: '', adesso });

test('r1 BIOS 1.12.0 messo a mano, Windows Update offre la 1.8.0: non si propone', async ({ app }) => {
  await windowsFinto(app, { installati: [], offerte: { windows: [], bios: { versione: '1.12.0', data: Date.now() - 30 * GIORNO }, driver: [firmware('1.8.0', { versione: '1.5.0', data: Date.now() - 700 * GIORNO, fornitore: 'Dell Inc.' })] } });
  const casa = await home(app);
  const r = await proponi(app, { gruppo: 'bios' });
  expect(r.testo).toContain('Non trovo un BIOS più nuovo');
  await expect(bolla(casa, 'bios')).toHaveCount(0);
});

test('r1 mai aggiornato da Windows: il driver generico di Microsoft (10.0…) non nasconde il BIOS più nuovo', async ({ app }) => {
  await windowsFinto(app, { installati: [], offerte: { windows: [], bios: { versione: '1.1.0', data: Date.now() - 900 * GIORNO }, driver: [firmware('1.8.0', { versione: '10.0.19041.1', data: Date.UTC(2006, 5, 21), fornitore: 'Microsoft' })] } });
  const casa = await home(app);
  await proponi(app, { gruppo: 'bios' });
  await expect(bolla(casa, 'bios')).toContainText('1.8.0');
});
