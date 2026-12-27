// Un SOCKS5 locale che porta ogni nome su 127.0.0.1: il «paese» delle prove che instradano una scheda.

import { createServer, connect } from 'node:net';

export async function startSocks5() {
  const vive = new Set();
  const nomi = [];
  const server = createServer((socket) => {
    vive.add(socket);
    socket.on('close', () => vive.delete(socket));
    socket.on('error', () => {});
    socket.once('data', (saluto) => {
      if (saluto[0] !== 5) { socket.end(); return; }
      socket.write(Buffer.from([5, 0]));
      socket.once('data', (r) => {
        // Solo CONNECT verso un nome o un IPv4: Chromium qui non manda altro.
        if (r[0] !== 5 || r[1] !== 1 || (r[3] !== 1 && r[3] !== 3)) { socket.end(); return; }
        const fine = r[3] === 3 ? 5 + r[4] : 8;
        nomi.push(r[3] === 3 ? r.subarray(5, fine).toString('utf8') : r.subarray(4, 8).join('.'));
        const verso = connect(r.readUInt16BE(fine), '127.0.0.1', () => {
          socket.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]));
          socket.pipe(verso);
          verso.pipe(socket);
        });
        verso.on('error', () => socket.destroy());
        socket.on('close', () => verso.destroy());
      });
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    indirizzo: `socks5://127.0.0.1:${server.address().port}`,
    nomi,
    async close() {
      for (const s of vive) s.destroy();
      await new Promise((ok) => server.close(ok));
    },
  };
}
