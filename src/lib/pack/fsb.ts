/**
 * Extracts an embedded Ogg stream from non-standard FSB5 Vorbis (mode=15) containers.
 * Does not decode PCM (mode 4/5) or standard raw-packet FSB5 Vorbis.
 */

function findOggStreamEnd(data: Uint8Array, view: DataView, start: number, limit: number): number | null {
  if (start + 27 > limit) return null;
  if (data[start + 4] !== 0) return null; // Ogg stream_structure_version must be 0
  const firstType = data[start + 5];
  if ((firstType & 0x02) === 0 || (firstType & 0x01) !== 0) return null; // Must be BOS and not continued

  const serial = view.getUint32(start + 14, true);
  let offset = start;

  while (offset + 27 <= limit) {
    if (
      data[offset] !== 0x4f ||
      data[offset + 1] !== 0x67 ||
      data[offset + 2] !== 0x67 ||
      data[offset + 3] !== 0x53 ||
      data[offset + 4] !== 0
    ) {
      return null;
    }

    const headerType = data[offset + 5];
    if (offset > start) {
      if ((headerType & 0x02) !== 0) return null;
      if (view.getUint32(offset + 14, true) !== serial) return null;
    }

    const segments = data[offset + 26];
    if (offset + 27 + segments > limit) return null;

    let bodyLen = 0;
    for (let i = 0; i < segments; i++) {
      bodyLen += data[offset + 27 + i];
    }

    const nextOffset = offset + 27 + segments + bodyLen;
    if (nextOffset > limit) return null;

    offset = nextOffset;
    if ((headerType & 0x04) !== 0) {
      return offset;
    }
  }

  return null;
}

export async function extractEmbeddedOggFromFsb5(data: Uint8Array): Promise<Uint8Array | null> {
  if (data.length < 60) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  // Check Magic "FSB5"
  if (view.getUint32(0, true) !== 0x35425346) {
    return null;
  }

  const shdrSize = view.getUint32(12, true);
  const nameSize = view.getUint32(16, true);
  const dataSize = view.getUint32(20, true);
  const mode = view.getUint32(24, true);

  // shortcut: scans mode=15 (Vorbis) for embedded OggS only; standard FMOD FSB5 Vorbis strips Ogg framing and needs codebook reconstruction — upgrade with an FSB5 Vorbis rebuilder/WASM if full .fsb decoding is needed
  if (mode !== 15) return null;

  const dataStart = 60 + shdrSize + nameSize;
  const dataEnd = dataSize > 0 ? Math.min(data.length, dataStart + dataSize) : data.length;
  if (dataStart >= dataEnd) return null;

  for (let pos = dataStart; pos <= dataEnd - 27; ) {
    const idx = data.indexOf(0x4f, pos);
    if (idx === -1 || idx > dataEnd - 27) return null;
    if (data[idx + 1] === 0x67 && data[idx + 2] === 0x67 && data[idx + 3] === 0x53) {
      const streamEnd = findOggStreamEnd(data, view, idx, dataEnd);
      if (streamEnd !== null) {
        return data.slice(idx, streamEnd);
      }
    }
    pos = idx + 1;
  }

  return null;
}
