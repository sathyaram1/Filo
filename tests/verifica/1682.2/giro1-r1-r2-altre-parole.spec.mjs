// #1682.2, giro 1: gli stessi due rifiuti detti dal servizio con altre parole.
import { test, expect } from '../../fixtures/electron.mjs';
import { rifiutaFoto, mandaFoto } from './router-finto.mjs';

for (const rifiuto of ['The GIF format is not supported', 'Unsupported format: gif']) {
  test(`r1 una GIF rifiutata nominando solo il formato parla della foto: ${rifiuto}`, async ({ app, openTab }) => {
    test.setTimeout(60_000);
    await rifiutaFoto(app, rifiuto);
    const { bolla } = await mandaFoto(openTab, 'gif');
    await expect(bolla).toContainText('rimandala come PNG o JPEG');
  });
}

for (const rifiuto of ['This model only accepts text input. Invalid image input.', "'image_url' is not one of ['text'] - 'messages.0.content.1.type'", 'content type image_url not supported']) {
  test(`r2 un modello di solo testo manda a cambiarlo: ${rifiuto}`, async ({ app, openTab }) => {
    test.setTimeout(60_000);
    await rifiutaFoto(app, rifiuto);
    const { bolla } = await mandaFoto(openTab, 'png');
    await expect(bolla).toContainText('Il modello scelto non legge le immagini');
  });
}
