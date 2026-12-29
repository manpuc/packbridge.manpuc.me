import «collision-guard.def»

set_option velvet.semantics.termination "total"

prove_correct decideCollisionAction by
  velvet_vcgen [decideCollisionAction] with (expose_names; try finish)
  all_goals
    simp [Pure.decideCollisionAction]
    all_goals (first | rfl | decide | (cases alreadyWritten <;> cases isLowPriorityFallback <;> cases targetIsFallback <;> cases isBedrockToJava <;> cases isTgaSource <;> cases targetIsTga <;> simp))

prove_correct nextConvertedCount by
  velvet_vcgen [nextConvertedCount] with (expose_names; try finish)
  all_goals
    simp [Pure.nextConvertedCount]
    try split <;> omega

prove_correct nextSkippedCount by
  velvet_vcgen [nextSkippedCount] with (expose_names; try finish)
  all_goals
    simp [Pure.nextSkippedCount]
    try split <;> omega

prove_correct conservedDecisionTotal by
  velvet_vcgen [conservedDecisionTotal] with (expose_names; try finish)
  all_goals
    simp [Pure.conservedDecisionTotal, Pure.nextConvertedCount, Pure.nextSkippedCount]
    try split <;> omega
