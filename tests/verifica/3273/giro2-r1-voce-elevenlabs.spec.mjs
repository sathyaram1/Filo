import { test, expect } from '../../fixtures/electron.mjs';

// Fra gli «Ammessi oggi» ogni produttore ha il suo capoverso: su main e nel commit verificato ElevenLabs cominciava il suo.
test('r1 Politica sui modelli: la voce di ElevenLabs è un capoverso a sé, non la coda di quella di Perplexity', async ({ openTab }) => {
  const page = await openTab('filo://transparency/transparency.html?doc=models');
  const voce = page.locator('#doc-body p', { hasText: 'ElevenLabs (sintesi vocale' });
  await expect(voce).toHaveCount(1);
  await voce.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/3273-elevenlabs.png' });
  await expect(voce).toHaveText(/^\s*ElevenLabs \(sintesi vocale/);
});
