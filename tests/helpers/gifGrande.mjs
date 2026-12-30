const TETTO = 4 * 1024 * 1024;

// Una GIF di due fotogrammi gonfiata oltre il tetto da un commento: animata e valida, come una registrazione dello schermo.
export function gifAnimataGrande() {
  const fotogramma = [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00];
  const blocchi = Math.ceil((TETTO + 64 * 1024) / 255);
  const commento = Buffer.alloc(2 + blocchi * 256 + 1, 0x41);
  commento[0] = 0x21; commento[1] = 0xfe;
  for (let k = 0; k < blocchi; k++) commento[2 + k * 256] = 255;
  commento[commento.length - 1] = 0;
  return Buffer.concat([
    Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 0xff, 0xff, 0xff]),
    commento, Buffer.from(fotogramma), Buffer.from(fotogramma), Buffer.from([0x3b]),
  ]);
}
