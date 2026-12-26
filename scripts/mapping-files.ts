import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

type MappingOutput = { filePath: string; original: string; content: unknown };

/**
 * Stage every replacement on the destination filesystem. A rename is atomic
 * for one file. On a normal I/O failure, restore any earlier replacements
 * before reporting failure. A process crash can still interrupt the batch.
 */
export async function writeMappingFiles(outputs: MappingOutput[]) {
  const staged: Array<{ target: string; temp: string; backup: string; original: string; next: string }> = [];
  const dirs = new Set<string>();
  const installed: typeof staged = [];
  try {
    for (const { filePath: target, original, content } of outputs) {
      if (isDeepStrictEqual(JSON.parse(original), content)) continue;
      const next = JSON.stringify(content, null, 2);
      await fs.access(target, constants.W_OK);
      const { mode } = await fs.stat(target);
      const dir = await fs.mkdtemp(path.join(path.dirname(target), '.packbridge-'));
      dirs.add(dir);
      const temp = path.join(dir, 'new');
      const backup = path.join(dir, 'original');
      await fs.writeFile(temp, next, { mode });
      await fs.copyFile(target, backup);
      staged.push({ target, temp, backup, original, next });
    }
    for (const file of staged) {
      if (await fs.readFile(file.target, 'utf8') !== file.original) {
        throw new Error(`Mapping changed during generation: ${file.target}`);
      }
      await fs.rename(file.temp, file.target);
      installed.push(file);
    }
    return installed.length;
  } catch (error) {
    const failures: Error[] = [];
    for (const { target, backup, next } of installed.reverse()) {
      try {
        if (await fs.readFile(target, 'utf8') !== next) throw new Error('Installed mapping was edited');
        await fs.rename(backup, target);
      } catch (cause) {
        // Leave the original available for manual recovery.
        dirs.delete(path.dirname(backup));
        failures.push(new Error(`Restore ${target} from ${backup}`, { cause }));
      }
    }
    if (failures.length) {
      throw new AggregateError([error, ...failures], 'Mapping update failed and rollback was incomplete');
    }
    throw error;
  } finally {
    for (const dir of dirs) {
      await fs.rm(dir, { recursive: true, force: true }).catch(error => {
        console.warn(`Could not clean mapping staging directory ${dir}`, error);
      });
    }
  }
}
