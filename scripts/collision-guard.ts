// Pure collision-resolution and count-accounting core extracted from
// Order 2 (PR #10, commit 924264d, src/lib/pack/convert-core.ts) so it can be
// formally verified with LemmaScript. Not wired into convert-core.ts on this
// branch; integration happens separately after PR #10 and PR #9 merge.
//
// Action codes:
//   0 = WRITE_NEW        (output path not yet written)
//   1 = SKIP_COLLISION   (keep existing output; report current entry as skipped+warning)
//   2 = REPLACE_EXISTING (overwrite existing output; demote previous detail to skipped+warning)

//@ requires true
//@ ensures \result === (!alreadyWritten ? 0 : ((!isLowPriorityFallback && targetIsFallback) || (isBedrockToJava && !isTgaSource && targetIsTga) ? 2 : 1))
//@ ensures alreadyWritten && isLowPriorityFallback && !(isBedrockToJava && !isTgaSource && targetIsTga) ==> \result === 1
//@ ensures alreadyWritten && !isLowPriorityFallback && targetIsFallback ==> \result === 2
//@ ensures alreadyWritten && isBedrockToJava && !isTgaSource && targetIsTga ==> \result === 2
//@ ensures !alreadyWritten ==> \result === 0
export function decideCollisionAction(
  alreadyWritten: boolean,
  isLowPriorityFallback: boolean,
  targetIsFallback: boolean,
  isBedrockToJava: boolean,
  isTgaSource: boolean,
  targetIsTga: boolean
): number {
  if (!alreadyWritten) {
    return 0;
  }
  const replacedFallback = !isLowPriorityFallback && targetIsFallback;
  const replacingTga = isBedrockToJava && !isTgaSource && targetIsTga;
  if (replacedFallback || replacingTga) {
    return 2;
  }
  return 1;
}

//@ requires prevConverted >= 0
//@ requires action >= 0
//@ requires action <= 2
//@ ensures \result >= prevConverted
//@ ensures (action === 0) ==> \result === prevConverted + 1
//@ ensures (action !== 0) ==> \result === prevConverted
export function nextConvertedCount(prevConverted: number, action: number): number {
  return action === 0 ? prevConverted + 1 : prevConverted;
}

//@ requires prevSkipped >= 0
//@ requires action >= 0
//@ requires action <= 2
//@ ensures \result >= prevSkipped
//@ ensures (action === 0) ==> \result === prevSkipped
//@ ensures (action !== 0) ==> \result === prevSkipped + 1
export function nextSkippedCount(prevSkipped: number, action: number): number {
  return action === 0 ? prevSkipped : prevSkipped + 1;
}

//@ requires prevConverted >= 0
//@ requires prevSkipped >= 0
//@ requires action >= 0
//@ requires action <= 2
//@ ensures \result === prevConverted + prevSkipped + 1
export function conservedDecisionTotal(
  prevConverted: number,
  prevSkipped: number,
  action: number
): number {
  return nextConvertedCount(prevConverted, action) + nextSkippedCount(prevSkipped, action);
}
