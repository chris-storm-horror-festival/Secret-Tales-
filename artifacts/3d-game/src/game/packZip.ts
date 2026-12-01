const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipStore(files: { name: string; data: Uint8Array }[]) {
  const names = files.map((file) => new TextEncoder().encode(file.name));
  let size = 22;
  for (let i = 0; i < files.length; i++) size += 76 + names[i].length * 2 + files[i].data.length;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let cursor = 0;
  const offsets: number[] = [];
  const sums: number[] = [];
  for (let i = 0; i < files.length; i++) {
    offsets.push(cursor);
    const sum = crc32(files[i].data);
    sums.push(sum);
    view.setUint32(cursor, 0x04034b50, true);
    cursor += 4;
    view.setUint16(cursor, 20, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint32(cursor, sum, true);
    cursor += 4;
    view.setUint32(cursor, files[i].data.length, true);
    cursor += 4;
    view.setUint32(cursor, files[i].data.length, true);
    cursor += 4;
    view.setUint16(cursor, names[i].length, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    out.set(names[i], cursor);
    cursor += names[i].length;
    out.set(files[i].data, cursor);
    cursor += files[i].data.length;
  }
  const central = cursor;
  for (let i = 0; i < files.length; i++) {
    view.setUint32(cursor, 0x02014b50, true);
    cursor += 4;
    view.setUint16(cursor, 20, true);
    cursor += 2;
    view.setUint16(cursor, 20, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint32(cursor, sums[i], true);
    cursor += 4;
    view.setUint32(cursor, files[i].data.length, true);
    cursor += 4;
    view.setUint32(cursor, files[i].data.length, true);
    cursor += 4;
    view.setUint16(cursor, names[i].length, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint16(cursor, 0, true);
    cursor += 2;
    view.setUint32(cursor, 0, true);
    cursor += 4;
    view.setUint32(cursor, offsets[i], true);
    cursor += 4;
    out.set(names[i], cursor);
    cursor += names[i].length;
  }
  const centralSize = cursor - central;
  view.setUint32(cursor, 0x06054b50, true);
  cursor += 4;
  view.setUint16(cursor, 0, true);
  cursor += 2;
  view.setUint16(cursor, 0, true);
  cursor += 2;
  view.setUint16(cursor, files.length, true);
  cursor += 2;
  view.setUint16(cursor, files.length, true);
  cursor += 2;
  view.setUint32(cursor, centralSize, true);
  cursor += 4;
  view.setUint32(cursor, central, true);
  cursor += 4;
  view.setUint16(cursor, 0, true);
  return out;
}

const NOTE = `Secret of Bergheim — komplette Dateien

models/  Karte, Marius, Monster, Tankstelle, Auto, Medikit
audio/   Musik und Geräusche
art/     Bilder
images/  Karte von Bergheim
draco/   Entpacker für die Karte

Das ist die ganze Dateisammlung. Mac und Windows auf der Seite sind nur kleine Starter, nicht diese Dateien.
`;

export async function downloadGameZip(prefix: string, onProgress: (text: string) => void) {
  onProgress("Liste wird gelesen");
  const listed = (await fetch(`${prefix}/download/files.json`).then((res) => res.json())) as string[];
  const files: { name: string; data: Uint8Array }[] = [];
  const paths = listed.filter((rel) => !rel.startsWith("__grok/"));
  for (let i = 0; i < paths.length; i++) {
    onProgress(`Datei ${i + 1} von ${paths.length}`);
    const rel = paths[i].replace(/^\/+/, "");
    const res = await fetch(`${prefix}/${rel}`);
    if (!res.ok) continue;
    files.push({ name: rel, data: new Uint8Array(await res.arrayBuffer()) });
  }
  files.push({ name: "LESEN.txt", data: new TextEncoder().encode(NOTE) });
  onProgress("Zip wird gepackt");
  const blob = new Blob([zipStore(files)], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "Secret-of-Bergheim-Dateien.zip";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
