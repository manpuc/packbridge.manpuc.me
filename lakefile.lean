import Lake
open Lake DSL
require LemmaScript from ".pdd-kit/vendor/LemmaScript"
package packbridge where
  packagesDir := ".pdd-kit/vendor/LemmaScript/.lake/packages"
@[default_target]
lean_lib Scripts where
  srcDir := "scripts"
  roots := #[`«mapping-guard.types», `«mapping-guard.def», `«mapping-guard.spec», `«mapping-guard.proof», `«mapping-guard.spots.test.types», `«mapping-guard.spots.test.def», `«mapping-guard.spots.test.proof», `«collision-guard.types», `«collision-guard.def», `«collision-guard.proof»]
