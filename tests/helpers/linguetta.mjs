// La barra destra aperta come la apre un utente: il mouse va verso il bordo, esce il pezzo di carta (o il cartellino, la
// prima volta), e fermandosi lì sopra la barra si apre (src/shared/linguettaDestra.js).

import { expect } from '@playwright/test';

export const barraAperta = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));

// Il punto del bordo, a metà dei pezzi.
export const puntoLinguetta = (p) => p.evaluate(() => {
  const r = document.querySelector('.pd-linguetta').getBoundingClientRect();
  return { x: r.right - 7, y: r.top + r.height / 2 };
});

export async function apriDallaLinguetta(p) {
  const { x, y } = await puntoLinguetta(p);
  await p.mouse.move(x - 90, y - 20);
  await p.mouse.move(x, y, { steps: 8 });
  await expect.poll(() => barraAperta(p)).toBe(true);
}
