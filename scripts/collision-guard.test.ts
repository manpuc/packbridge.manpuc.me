import { describe, expect, it } from 'vitest';
import {
  conservedDecisionTotal,
  decideCollisionAction,
  nextConvertedCount,
  nextSkippedCount,
} from './collision-guard.ts';

// Reference semantics mirroring PR #10 (924264d) src/lib/pack/convert-core.ts
// L1325/L1557 (early skip when isLowPriorityFallback && alreadyWritten) and L1833-L1865.
function referenceCollisionDecision(
  alreadyWritten: boolean,
  isLowPriorityFallback: boolean,
  targetIsFallback: boolean,
  isBedrockToJava: boolean,
  isTgaSource: boolean,
  targetIsTga: boolean
): 0 | 1 | 2 {
  if (!alreadyWritten) return 0;
  if (isLowPriorityFallback) return 1;
  const replacedFallback = targetIsFallback;
  const replacingTga = isBedrockToJava && !isTgaSource && targetIsTga;
  if (!replacedFallback && !replacingTga) return 1;
  return 2;
}

describe('collision decision core (matching 924264d)', () => {
  it('matches reference behavior across all 64 boolean input combinations', () => {
    const bools = [false, true];
    for (const alreadyWritten of bools) {
      for (const isLowPriorityFallback of bools) {
        for (const targetIsFallback of bools) {
          for (const isBedrockToJava of bools) {
            for (const isTgaSource of bools) {
              for (const targetIsTga of bools) {
                const action = decideCollisionAction(
                  alreadyWritten,
                  isLowPriorityFallback,
                  targetIsFallback,
                  isBedrockToJava,
                  isTgaSource,
                  targetIsTga
                );
                const expected = referenceCollisionDecision(
                  alreadyWritten,
                  isLowPriorityFallback,
                  targetIsFallback,
                  isBedrockToJava,
                  isTgaSource,
                  targetIsTga
                );
                expect(action).toBe(expected);

                // Count conservation and single-winner invariant
                const c = nextConvertedCount(10, action);
                const s = nextSkippedCount(4, action);
                expect(c + s).toBe(15);
                expect(conservedDecisionTotal(10, 4, action)).toBe(15);
                if (alreadyWritten) {
                  expect(c).toBe(10);
                  expect(s).toBe(5);
                } else {
                  expect(c).toBe(11);
                  expect(s).toBe(4);
                }
              }
            }
          }
        }
      }
    }
  });

  it('pins boundary cases from PR #10 (924264d)', () => {
    // 1. Fresh write (e.g. first oak_planks.png)
    expect(decideCollisionAction(false, false, false, false, false, false)).toBe(0);
    // 2. Normal collision (oak_planks vs planks_oak, neither fallback nor TGA) -> keep existing
    expect(decideCollisionAction(true, false, false, false, false, false)).toBe(1);
    // 3. Explicit PNG replaces GUI-sliced fallback (bedrock-to-bedrock) -> replace & demote old detail
    expect(decideCollisionAction(true, false, true, false, false, false)).toBe(2);
    // 4. Low-priority fallback cannot overwrite explicit file -> keep existing
    expect(decideCollisionAction(true, true, false, false, false, false)).toBe(1);
    // 5. Bedrock -> Java: explicit PNG replaces TGA -> replace & demote TGA detail
    expect(decideCollisionAction(true, false, false, true, false, true)).toBe(2);
    // 6. Bedrock -> Java: TGA does NOT replace PNG -> keep PNG
    expect(decideCollisionAction(true, false, false, true, true, false)).toBe(1);
    // 7. Non-Bedrock->Java (e.g. bedrock-to-bedrock): PNG does NOT replace TGA -> keep existing
    expect(decideCollisionAction(true, false, false, false, false, true)).toBe(1);
    // 8. Bedrock -> Java early-skip precedence (both orders, e.g. leaves/grass TGA vs low-priority fallback PNG):
    //    Order A: TGA written first, then low-priority fallback PNG arrives -> early skip keeps TGA
    expect(decideCollisionAction(false, false, false, true, true, false)).toBe(0);
    expect(decideCollisionAction(true, true, false, true, false, true)).toBe(1);
    //    Order B: low-priority fallback PNG written first, then explicit TGA arrives ->
    //    incoming TGA is NOT a low-priority fallback, so replacedFallback replaces the fallback PNG
    expect(decideCollisionAction(false, true, false, true, false, false)).toBe(0);
    expect(decideCollisionAction(true, false, true, true, true, false)).toBe(2);
  });
});
