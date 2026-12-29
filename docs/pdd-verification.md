# PDD / LemmaScript Verification Guide

This branch (`experiment/pdd-mapping-guard`) contains experimental formal proofs
for pure decision cores in `scripts/`. It is **not** required for `pnpm build`
or `pnpm test`.

## Pinned Versions

| Tool | Pinned Version |
| --- | --- |
| PDD Kit | `0.0.15` |
| LemmaScript (`lsc`) | `0.6.19` |
| LemmaScript Lake package | `b360450d23a5b82be14dd40a7e6d861cc537b5b0` |
| Lean toolchain | `leanprover/lean4:v4.34.0` (see `lean-toolchain`) |

The generated CI trust gate files live under `.github/pdd-kit/`:
- `trust-gate.mjs`
- `PddKitAudit.lean`
- `lemmascript-lock.json`

## Clean-Checkout Setup

First-time download size is ~4.5 GB (Lean ~3.2 GB + LemmaScript ~1.3 GB) and
takes roughly 3–8 minutes depending on network speed.

```bash
# 1. Install pinned PDD Kit (minimal: no coding-agent config changes)
curl -fsSL https://raw.githubusercontent.com/githubnext/pdd-kit/main/scripts/install.sh \
  | bash -s -- --version 0.0.15 --minimal
export PATH="$HOME/.local/bin:$PATH"

# 2. Install pinned LemmaScript + Lean toolchain into ~/.pdd-kit/tools/
pdd-kit tool lemmascript install

# 3. Verify toolchain readiness (also runs a smoke build)
pdd-kit tool lemmascript ready
```

> Note on `lakefile.lean`: The legacy `require LemmaScript from ".pdd-kit/vendor/LemmaScript"`
> path is overridden via `.lake/package-overrides.json`, which
> `pdd-kit tool lemmascript install` generates **per checkout** pointing at
> `~/.pdd-kit/tools/lemmascript-lake/b360450d23a5b82be14dd40a7e6d861cc537b5b0`.
> Always run `pdd-kit tool lemmascript install` from inside the repository
> checkout before running `ready` or `trust`.

## Re-running Proofs & Trust Gate

All three target files (including the SPOT property test file) are regenerated
and verified individually:

```bash
# Regenerate Lean mirrors from TypeScript contracts (only when editing *.ts)
LSC="$HOME/.pdd-kit/tools/lemmascript/0.6.19/node_modules/.bin/lsc"
"$LSC" gen --backend=lean scripts/mapping-guard.ts
"$LSC" gen --backend=lean scripts/mapping-guard.spots.test.ts
"$LSC" gen --backend=lean scripts/collision-guard.ts

# Check the committed trust gate matches the installed PDD Kit version
pdd-kit tool lemmascript trust-gate --check

# Build all proof modules and run the full kernel trust gate for all 3 targets
# (including the SPOT test file together with mapping-guard.ts so its imports
# stay inside the gate unit; passing mapping-guard.spots.test.ts alone reports
# UNSOUND/MISSING for retentionGuardPasses and minRequiredCount).
pdd-kit tool lemmascript trust \
  scripts/mapping-guard.ts \
  scripts/mapping-guard.spots.test.ts \
  scripts/collision-guard.ts
```

Expected final line:

```text
trust account: justified
```

To run just the Lean build directly:

```bash
LEAN_BIN="$(dirname "$(find "$HOME/.pdd-kit/tools/lean" -name lake -type f | head -n 1)")"
PATH="$LEAN_BIN:$HOME/.local/bin:$PATH" lake build
```

## Proof Scope vs. Trusted Boundary

### Proven (no `sorry`, `assume`, or `extern`)
- `scripts/mapping-guard.ts`
  - `minRequiredCount`: exact integer `ceil(existingCount * numerator / denominator)` bounds.
  - `retentionGuardPasses`: rejects empty candidates, rejects below-ratio, accepts at-or-above ratio.
- `scripts/mapping-guard.spots.test.ts` (SPOT / executable property proof target)
  - Verified individually via `lsc gen` and `pdd-kit tool lemmascript trust`.
- `scripts/collision-guard.ts` (standalone pure core matching Order 2 / PR #10 commit `924264d`, not yet wired into `src/lib/pack/convert-core.ts`)
  - `decideCollisionAction`: deterministic `WRITE_NEW (0)` / `SKIP_COLLISION (1)` / `REPLACE_EXISTING (2)` priority rules, including the PR #10 early-skip rule (`alreadyWritten && isLowPriorityFallback => 1`, taking precedence over Bedrock→Java PNG→TGA replacement).
  - `nextConvertedCount`, `nextSkippedCount`, `conservedDecisionTotal`: single-winner count accounting and conservation (`Δconverted + Δskipped = 1`).

### Trusted / Out of Scope
- `scripts/generate_mappings.ts`: `parseGeyserSounds`, `buildSoundMappings`, entry counting, HTTP fetch, write ordering, legacy `minRetentionRatio` rejection, and integer-fraction validation at entry (float `0.8` and invalid fractions are rejected before fetch/write).
- `src/lib/pack/convert-core.ts`: wiring `collision-guard.ts` (keep the early-skip guard when integrating), ZIP sorting, path normalization, string processing, and I/O (not merged into this branch; integration happens in a separate PR).
- JavaScript runtime semantics vs. Lean's mathematical `Int` model (equivalence is covered by Vitest unit/exhaustive tests in `scripts/mapping-guard.test.ts` and `scripts/collision-guard.test.ts`).

## Why CI Workflow Is Not Enabled on Every PR Yet

Installing Lean (~3.2 GB) and LemmaScript (~1.3 GB) plus compiling the Lake
package is heavy for normal documentation/web PRs on `packbridge.manpuc.me`.
This is intentional for the draft experiment; when integrating into main, a
path-filtered CI workflow should require Lake build, `trust-gate --check`, and
`trust` for all 3 targets (including SPOT).
