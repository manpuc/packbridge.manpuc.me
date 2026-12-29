import «mapping-guard.types»

/-- Helper lemma for `minRequiredCount`: the integer ceiling-division bounds.
    `finish`/`omega` alone cannot discharge these because the goal mentions the
    product `q * denominator` with both factors variable. -/
theorem minRequiredCount_bounds (existingCount numerator denominator : Int)
    (he : 0 ≤ existingCount) (hn : 0 ≤ numerator) (hd : 0 < denominator) :
    0 ≤ Pure.minRequiredCount existingCount numerator denominator ∧
    Pure.minRequiredCount existingCount numerator denominator * denominator ≥
      existingCount * numerator ∧
    (existingCount * numerator > 0 →
      (Pure.minRequiredCount existingCount numerator denominator - 1) * denominator <
        existingCount * numerator) := by
  unfold Pure.minRequiredCount
  have ha : 0 ≤ existingCount * numerator := Int.mul_nonneg he hn
  have hmod := Int.fmod_add_fdiv_mul (existingCount * numerator + denominator - 1) denominator
  have h0 := Int.fmod_nonneg_of_pos (existingCount * numerator + denominator - 1) hd
  have hlt := Int.fmod_lt_of_pos (existingCount * numerator + denominator - 1) hd
  have hexp : (Int.fdiv (existingCount * numerator + denominator - 1) denominator - 1) * denominator =
      Int.fdiv (existingCount * numerator + denominator - 1) denominator * denominator - denominator := by
    rw [sub_mul, one_mul]
  refine ⟨?_, by omega, by intro _; omega⟩
  have hqd : 0 ≤ Int.fdiv (existingCount * numerator + denominator - 1) denominator * denominator := by
    omega
  exact Int.nonneg_of_mul_nonneg_right (by rwa [mul_comm] at hqd) hd
