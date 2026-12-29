import type { PackInput } from '../pack-input';

/** Flatten a selected Java pack view only when the output cannot use the
 * target's own overlays. Keep physical names for per-input accounting. */
export function resolveJavaOverlays(
  entries: PackInput['overlays'], from: number, to: number | undefined, root: string,
  paths: string[], files: Record<string, Uint8Array>,
  skip: (path: string, reason: string, conflict: boolean) => void,
) {
  if (!entries.length || from === to) return;
  const layers = new Map<string, number>();
  for (const [order, { directory: dir, range }] of entries.entries()) {
    if (to && range?.matches(to)) return;
    if (range?.matches(from)) layers.set(dir, order + 1);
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
    if (priority === undefined) continue;
    if (rel.slice(slash) === '/pack.png' || rel.slice(slash) === '/pack.mcmeta') {
      layerPaths.push(path);
      skip(path, 'Java ignores the icon and metadata inside an overlay', false);
      continue;
    }
    if (!rel.startsWith('/assets/', slash)) continue;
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
