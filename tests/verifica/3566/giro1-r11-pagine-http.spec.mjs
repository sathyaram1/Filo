// Giro 1, rilievo 11: il componente dei link prende gli indirizzi http, e Android li lascia caricare solo se l'app lo dichiara.

import { test, expect } from '@playwright/test';
import { manifesto } from './aiuto.mjs';

test('r11 chi apre i link http li può anche caricare', () => {
  test.skip(!/android:scheme="http"/.test(manifesto()), 'i link http non si aprono in Filo');
  expect(manifesto()).toMatch(/android:usesCleartextTraffic="true"|android:networkSecurityConfig=/);
});
