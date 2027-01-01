import { createRequire } from 'node:module';
import { test, expect } from '../../fixtures/electron.mjs';
import { DISCO_JS } from './aiuto.mjs';

const { differenza } = createRequire(import.meta.url)(DISCO_JS);

test('r12: Chrome cresciuto di 4 GB resta nominato anche con altri 2 GB sparsi', () => {
  const GB = 1024 ** 3;
  const prima = { '/casa': { d: 50 * GB }, '/casa/.config': { d: 10 * GB }, '/casa/.config/chrome': { d: 2 * GB } };
  const dopo = { '/casa': { d: 56 * GB }, '/casa/.config': { d: 14 * GB }, '/casa/.config/chrome': { d: 6 * GB } };
  expect(differenza(prima, dopo).map((x) => x.p)).toContain('/casa/.config/chrome');
});
