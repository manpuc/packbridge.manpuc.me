import «mapping-guard.def»

set_option velvet.semantics.termination "total"

prove_correct retentionGuardPasses by
  velvet_vcgen [retentionGuardPasses] with (expose_names; try finish)
  all_goals simp [Pure.retentionGuardPasses]

prove_correct minRequiredCount by
  velvet_vcgen [minRequiredCount] with (expose_names; try finish)
  all_goals
    have h := minRequiredCount_bounds _ _ _ require_1 require_2 require_3
    omega
