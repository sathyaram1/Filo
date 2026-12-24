// Le release di GitHub in memoria, con le regole che contano per chi pubblica: il nome di un allegato è unico, e «latest»
// è la più recente che non sia bozza né anteprima, o quella segnata.

export const REPO = 'sathyaram1/Filo';

export class GitHubFinto {
  constructor() { this.release = []; this.id = 0; this.passi = []; this.guasti = []; }

  aggiungi({ tag, allegati = {}, prerelease = false, make_latest = 'true', body = '', name = tag }) {
    const r = { id: ++this.id, tag_name: tag, name, body, draft: false, prerelease, make_latest, assets: [], upload_url: '', html_url: `https://github.com/${REPO}/releases/tag/${tag}` };
    r.upload_url = `https://uploads.github.com/repos/${REPO}/releases/${r.id}/assets{?name,label}`;
    this.release.unshift(r);
    for (const [nome, dati] of Object.entries(allegati)) this.#allega(r, nome, Buffer.from(dati));
    return r;
  }

  #allega(r, name, dati) {
    const id = ++this.id;
    const a = {
      id, name, state: 'uploaded', dati, url: `https://api.github.com/repos/${REPO}/releases/assets/${id}`,
      get browser_download_url() { return `https://github.com/${REPO}/releases/download/${r.tag_name}/${this.name}`; },
    };
    r.assets.push(a);
    return a;
  }

  del(tag) { return this.release.find((r) => r.tag_name === tag); }
  nomi(tag) { return this.del(tag).assets.map((a) => a.name).sort(); }
  file(tag, nome) { return this.del(tag)?.assets.find((a) => a.name === nome)?.dati; }
  /** Cosa scarica chi apre un indirizzo pubblico; undefined se lì non c'è niente. */
  scarica(indirizzo) { return this.release.flatMap((r) => r.assets).find((a) => a.browser_download_url === indirizzo)?.dati; }

  ultima() {
    const buone = this.release.filter((r) => !r.draft && !r.prerelease && r.make_latest !== 'false');
    return buone[0] || null;
  }

  /** `guasti`: espressioni su «METODO percorso»; la prima che combacia fa cadere quella chiamata, una volta. */
  fetch = async (indirizzo, { method = 'GET', body } = {}) => {
    const u = new URL(indirizzo);
    const dove = u.pathname.replace(`/repos/${REPO}/`, '');
    const passo = `${method} ${dove}${u.search}`;
    this.passi.push(passo);
    const rotto = this.guasti.findIndex((g) => g.test(passo));
    if (rotto >= 0) { this.guasti.splice(rotto, 1); throw new Error('connessione caduta'); }
    const dai = (stato, corpo) => new Response(corpo === undefined ? null : Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo), { status: stato });
    const no = () => dai(404, { message: 'Not Found' });
    let m;
    if (method === 'GET' && (m = /^releases\/tags\/(.+)$/.exec(dove))) return this.del(m[1]) ? dai(200, this.del(m[1])) : no();
    if (method === 'GET' && dove === 'releases/latest') return this.ultima() ? dai(200, this.ultima()) : no();
    if (method === 'POST' && dove === 'releases') {
      const c = JSON.parse(body);
      return dai(201, this.aggiungi({ tag: c.tag_name, ...c }));
    }
    if ((m = /^releases\/assets\/(\d+)$/.exec(dove))) {
      const r = this.release.find((x) => x.assets.some((a) => a.id === Number(m[1])));
      const a = r?.assets.find((x) => x.id === Number(m[1]));
      if (!a) return no();
      if (method === 'GET') return dai(200, a.dati);
      if (method === 'DELETE') { r.assets = r.assets.filter((x) => x !== a); return dai(204); }
      const { name } = JSON.parse(body);
      if (r.assets.some((x) => x.name === name)) return dai(422, { message: 'already_exists' });
      a.name = name;
      return dai(200, a);
    }
    if ((m = /^releases\/(\d+)(\/assets)?$/.exec(dove))) {
      const r = this.release.find((x) => x.id === Number(m[1]));
      if (!r) return no();
      if (method === 'GET') return dai(200, r);
      if (method === 'PATCH') { Object.assign(r, JSON.parse(body)); return dai(200, r); }
      const nome = u.searchParams.get('name');
      if (r.assets.some((x) => x.name === nome)) return dai(422, { message: 'already_exists' });
      return dai(201, this.#allega(r, nome, body));
    }
    return no();
  };
}
