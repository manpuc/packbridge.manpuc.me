import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

type MappingOutput = { filePath: string; content: unknown };

/**
 * Stage every replacement on the destination filesystem. A rename is atomic
 * for one file. On a normal I/O failure, restore any earlier replacements
 * before reporting failure. A process crash can still interrupt the batch.
 */
export async function writeMappingFiles(outputs: MappingOutput[]) {
  const staged: Array<{ target: string; temp: string; backup: string }> = [];
  const dirs = new Set<string>();
  const installed: typeof staged = [];
  try {
    for (const { filePath: target, content } of outputs) {
      const next = JSON.stringify(content, null, 2);
      if (next === await fs.readFile(target, 'utf8')) continue;
      await fs.access(target, constants.W_OK);
      const { mode } = await fs.stat(target);
      const dir = await fs.mkdtemp(path.join(path.dirname(target), '.packbridge-'));
      dirs.add(dir);
      const temp = path.join(dir, 'new');
      const backup = path.join(dir, 'original');
      await fs.writeFile(temp, next, { mode });
      await fs.copyFile(target, backup);
      staged.push({ target, temp, backup });
    }
    for (const file of staged) {
      await fs.rename(file.temp, file.target);
      installed.push(file);
    }
  } catch (error) {
    const failures: Error[] = [];
    for (const { target, backup } of installed.reverse()) {
      try {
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
