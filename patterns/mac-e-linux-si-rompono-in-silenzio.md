# Mac e Linux si rompono in silenzio

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Quelle di `CLAUDE.md` § Filo gira anche su Mac e Linux, e in più:

- Mac: la barra dei menu vede i tasti per prima. I `role` di Electron solo per i tasti che non sono di Filo
  (`src/main/menu.js`).
- Mac: le copie Intel e Apple Silicon non si firmano, si firma il pacchetto fuso, dopo aver scritto i fusibili.
- Linux: `scripts/after-pack-linux.js` mette un lanciatore che toglie la sandbox solo dove il kernel la rifiuta e parte su
  X. I nomi in `build.linux` sono fissi.
- Linux ha caratteri più larghi: si misura, non si contano i pixel di Windows.

**Perché.** Nessuno qui ha quelle macchine: il guasto arriva da un utente, settimane dopo.

**Quando.** Si toccano tasti, shell, percorsi o pacchetti. Per i pacchetti si lanciano i lavori GitHub «Verifica build».
