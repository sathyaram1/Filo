import { casa, voce } from './giro2-banco.mjs';
for (let k = 1; k <= 8; k++) {
  let i = k * 13;
  const linea = { router: 5, get internet() { i = (i * 1103 + 7) % 1000; return 500 + i * 0.6; } };
  const c = casa({ reti: { Casa: linea, 'Casa-5G': linea }, vista: [voce('Casa', 60), voce('Casa-5G', 85)] });
  await c.passa(3 * 3600);
  console.log('linea lenta, due bande dello stesso router, 3 ore:', c.cambi.join(' '));
}
