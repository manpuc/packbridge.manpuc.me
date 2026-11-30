/**
 * FSB5 Vorbis/Ogg extractor.
 */

export async function extractFsb5(data: Uint8Array): Promise<Uint8Array | null> {
  if (data.length < 60) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  // Check Magic "FSB5"
  if (view.getUint32(0, true) !== 0x35425346) {
    return null;
  }

  const shdrSize = view.getUint32(12, true);
  const nameSize = view.getUint32(16, true);
  const mode = view.getUint32(24, true);

  if (mode !== 4 && mode !== 5) return null;

  const dataStart = 60 + shdrSize + nameSize;
  if (dataStart >= data.length) return null;

  for (let pos = dataStart; pos <= data.length - 4; ) {
    const idx = data.indexOf(0x4F, pos);
    if (idx === -1 || idx > data.length - 4) return null;
    if (data[idx + 1] === 0x67 && data[idx + 2] === 0x67 && data[idx + 3] === 0x53) {
      return data.slice(idx);
    }
    pos = idx + 1;
  }

  return null;
}
