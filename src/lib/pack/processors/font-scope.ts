import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';

const javaFont = /^assets\/[^/]+\/(?:(?:textures|optifine|mcpatcher)\/)?font\//i;
const bedrockFont = /^(?:textures\/|texts\/[^/]+\/)?font\//i;

// A bitmap provider can put its sheet outside textures/font. Collect the exact
// names before releasing ZIP entries. Ordinary game textures may be shared.
export function createFontAssetFilter(toBedrock: boolean, entries: () => Iterable<[string, Uint8Array]>) {
  if (!toBedrock) return (path: string) => bedrockFont.test(path);

  const sheets = new Set<string>();
  for (const [path, bytes] of entries()) {
    if (!/^assets\/[^/]+\/font\/.+\.json$/i.test(path)) continue;
    try {
      const font = parseJsonc(strFromU8(bytes)) as { providers?: { type?: string; file?: string }[] };
      if (!Array.isArray(font?.providers)) continue;
      for (const provider of font.providers) {
        if (provider?.type !== 'bitmap' && provider?.type !== 'minecraft:bitmap') continue;
        if (typeof provider.file !== 'string') continue;
        const ref = /^(?:([a-z0-9_.-]+):)?([a-z0-9_./-]+)\.png$/i.exec(provider.file);
        if (!ref || /^(?:blocks?|items?|entity|gui|models|painting|particle|environment|mob_effect|map|colormap)\//i.test(ref[2])) continue;
        sheets.add(('assets/' + (ref[1] ?? 'minecraft') + '/textures/' + ref[2]).toLowerCase());
      }
    } catch {
      // A malformed provider cannot establish ownership of other files.
    }
  }
  // A bitmap shared with a model is also a regular texture.
  if (sheets.size) {
    for (const [path, bytes] of entries()) {
      if (!/^assets\/[^/]+\/models\/.+\.json$/i.test(path)) continue;
      try {
        const model = parseJsonc(strFromU8(bytes)) as { textures?: Record<string, unknown> };
        for (const value of Object.values(model?.textures ?? {})) {
          if (typeof value !== 'string' || value.startsWith('#')) continue;
          const [ns, name] = value.includes(':') ? value.split(':') : ['minecraft', value];
          sheets.delete(('assets/' + ns + '/textures/' + name).toLowerCase());
        }
        if (!sheets.size) break;
      } catch {
        // Malformed models provide no texture bindings.
      }
    }
  }
  return (path: string) => {
    if (javaFont.test(path)) return true;
    if (!sheets.size || !/\.png(?:\.mcmeta)?$/i.test(path)) return false;
    const stem = path.toLowerCase().replace(/\.png(?:\.mcmeta)?$/, '');
    return sheets.has(stem) || sheets.has(stem.replace(/_[ns]$/, ''));
  };
}
