// Condividi come su un Mac: il riquadro del sistema (ShareMenu, che qui non c'è) è finto e segna cosa gli si dà.
// Torna `riquadri()`, gli indirizzi per cui si è aperto. La regola provata resta quella vera di services/condividi.js.

export async function condividiComeSuMac(app) {
  await app.evaluate(() => {
    const rq = process.mainModule.require;
    const C = rq(rq('node:path').join(process.cwd(), 'src/main/services/condividi.js'));
    globalThis.__riquadri = [];
    class ShareMenu {
      constructor({ urls }) { this.urls = urls; }
      popup() { globalThis.__riquadri.push(...this.urls); }
    }
    const vera = C.condividi;
    C.condividi = (url, o = {}) => vera(url, { ...o, piattaforma: 'darwin', ShareMenu });
  });
  return () => app.evaluate(() => globalThis.__riquadri);
}
