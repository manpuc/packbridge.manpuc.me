// Java overlays stack in declaration order. Before 1.21.9 arrays meant a
// range, whereas the new min_format/max_format endpoints are major/minor.
function matches(entry: Record<string, any>, major: number) {
  if (major < 18) return false;
  if (major >= 69 && ('min_format' in entry || 'max_format' in entry)) {
    const [min, a = 0] = [entry.min_format].flat();
    const [max, b = Infinity] = [entry.max_format].flat();
    const minor = major === 97 ? 1 : 0;
    return (major > min || (major === min && minor >= a)) &&
      (major < max || (major === max && minor <= b));
  }
  const f = entry.formats;
  if (typeof f === 'number') return f === major;
  const [first, last] = Array.isArray(f) ? f : [f?.min_inclusive, f?.max_inclusive];
  return first <= major && major <= last;
}

/** Flatten a selected Java pack view only when the output cannot use the
 * target's own overlays. Keep physical names for per-input accounting. */
export function resolveJavaOverlays(
  entries: unknown, from: number, to: number | undefined, root: string,
  paths: string[], files: Record<string, Uint8Array>,
  skip: (path: string, reason: string, conflict: boolean) => void,
) {
  if (!Array.isArray(entries) || !entries.length || from === to) return;
  const layers = new Map<string, number>();
  for (const [order, entry] of entries.entries()) {
    const dir = entry?.directory;
    if (typeof dir !== 'string' || !/^[a-z0-9_-]+$/.test(dir)) continue;
    // Old formats ranges alone cannot activate an overlay on 1.21.9+.
    if (to && (to < 69 || (entry.min_format != null && entry.max_format != null)) && matches(entry, to)) return;
    if (matches(entry, from)) layers.set(dir, order + 1);
    else if (!layers.has(dir)) layers.set(dir, -1);
  }
  if (!layers.size) return;
  const selected = new Map<string, { source: string; priority: number }>();
  const layerPaths: string[] = [];
  for (const path of paths) {
    if (!path.startsWith(root)) continue;
    const rel = path.slice(root.length);
    const slash = rel.indexOf('/');
    const priority = slash < 0 ? undefined : layers.get(rel.slice(0, slash));
    if (priority === undefined || !rel.startsWith('/assets/', slash)) continue;
    layerPaths.push(path);
    const name = root + rel.slice(slash + 1);
    const previous = selected.get(name);
    if (priority < 0) skip(path, 'Inactive Java overlay for the source version', false);
    else if (previous && previous.priority > priority) skip(path, 'Shadowed by a later Java overlay', true);
    else {
      if (previous) skip(previous.source, 'Shadowed by a later Java overlay', true);
      selected.set(name, { source: path, priority });
    }
  }
  const origins = new Map<string, string>();
  // Resource lookup is per path. Replacing just the color is not a
  // deletion of an independently supplied .mcmeta or material map.
  for (const [path, { source }] of selected) {
    if (files[path]) skip(path, 'Shadowed by a Java overlay', true);
    files[path] = files[source];
    origins.set(path, source);
  }
  for (const path of layerPaths) delete files[path];
  return origins;
}
