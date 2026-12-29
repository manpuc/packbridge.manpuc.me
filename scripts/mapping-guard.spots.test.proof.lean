import «mapping-guard.spots.test.def»

set_option velvet.semantics.termination "total"

prove_correct spotExactlyEightyPercent by
  velvet_vcgen [spotExactlyEightyPercent] with (expose_names; try finish)
  all_goals
    simp only [Pure.spotExactlyEightyPercent]
    have h := retentionGuardPasses_spec 80 100 4 5 (by norm_num) (by norm_num) (by norm_num) (by norm_num) (by norm_num)
    simp at h ⊢
    omega

prove_correct spotBelowEightyPercent by
  velvet_vcgen [spotBelowEightyPercent] with (expose_names; try finish)
  all_goals
    simp only [Pure.spotBelowEightyPercent]
    have h := retentionGuardPasses_spec 79 100 4 5 (by norm_num) (by norm_num) (by norm_num) (by norm_num) (by norm_num)
    simp at h ⊢
    omega

prove_correct spotEmptyCandidate by
  velvet_vcgen [spotEmptyCandidate] with (expose_names; try finish)
  all_goals
    simp only [Pure.spotEmptyCandidate]
    have h := retentionGuardPasses_spec 0 0 4 5 (by norm_num) (by norm_num) (by norm_num) (by norm_num) (by norm_num)
    simp at h ⊢
    omega

prove_correct spotMinRequired by
  velvet_vcgen [spotMinRequired] with (expose_names; try finish)
  all_goals
    simp only [Pure.spotMinRequired]
    have h := minRequiredCount_spec 101 4 5 (by norm_num) (by norm_num) (by norm_num)
    omega
