// Un PDF di sei pagine, scritto a mano: in cima alla prima un campo da compilare, largo quasi quanto la pagina.

export function pdfConModulo() {
  const o = [];
  const pagine = [10, 12, 14, 16, 18, 20];
  o[1] = '<</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[5 0 R]/DR<</Font<</Helv 3 0 R>>>>/DA(/Helv 12 Tf 0 g)/NeedAppearances true>>>>';
  o[2] = `<</Type/Pages/Count ${pagine.length}/Kids[${pagine.map((p) => `${p} 0 R`).join(' ')}]>>`;
  o[3] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>';
  o[5] = `<</Type/Annot/Subtype/Widget/FT/Tx/T(nome)/Rect[50 600 550 750]/P ${pagine[0]} 0 R/F 4/DA(/Helv 24 Tf 0 g)/MK<</BC[0 0 0]>>>>`;
  pagine.forEach((p, i) => {
    o[p] = `<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Resources<</Font<</Helv 3 0 R>>>>/Contents ${p + 1} 0 R${i ? '' : '/Annots[5 0 R]'}>>`;
    const s = `BT /Helv 60 Tf 100 300 Td (Pagina ${i + 1}) Tj ET`;
    o[p + 1] = `<</Length ${s.length}>>stream\n${s}\nendstream`;
  });
  let out = '%PDF-1.7\n';
  const pos = {};
  o.forEach((c, i) => { pos[i] = out.length; out += `${i} 0 obj\n${c}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${o.length}\n`;
  for (let i = 0; i < o.length; i++) out += o[i] ? `${String(pos[i]).padStart(10, '0')} 00000 n \n` : '0000000000 65535 f \n';
  return Buffer.from(`${out}trailer<</Size ${o.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, 'latin1');
}
