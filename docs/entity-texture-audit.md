# Java 26.4 / Bedrock 1.26.70 entity texture audit

- Java reference. The 26.4 client asset mirror at [misode/mcmeta b0868e0](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity) and the [Mojang release notes](https://www.minecraft.net/en-us/article/minecraft-java-edition-26-4).
- Bedrock reference. Mojang's [1.26.70.3 sample resource pack, 8f675ac](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack). The comparison enumerates 133 client entity identifiers, 225 geometry identifiers, and 762 directly named Bedrock texture references. Dynamic texture selection, geometry inheritance and runtime materials need game verification.
- PackBridge reference. Integration base [069ba3b](https://github.com/manpuc/packbridge.manpuc.me/commit/069ba3bf0cbf2e941dd02686c9051247120b03db). The audit reads Vanilla file headers and JSON. It invokes the actual converter on synthetic images at each Vanilla sheet's native dimensions and at twice those dimensions. It compares output paths and dimensions with the corresponding reference files and records the Bedrock client entity bindings. An output with the same extensionless path and a different image format is recorded separately. The audit does not embed original images or run either game client.

## Path and scale results

Counts are per image and scale, so each input contributes two observations. The inventory includes renderer textures under the Vanilla entity directories, including block renderers, and omits Bedrock PBR companion maps. The same image may appear in multiple revisioned asset paths.

| Direction and base | Candidate images | Dimensions match, UV unverified by this scan | Candidate target absent in Vanilla | Expected output absent | Scale mismatch |
| --- | ---: | ---: | ---: | ---: | ---: |
| Java → Bedrock, integration base | 746 | 916 | 524 | 0 | 52 |
| Java → Bedrock, this fix | 746 | 926 | 524 | 2 | 40 |
| Bedrock → Java, integration base | 851 | 910 | 736 | 6 | 50 |
| Bedrock → Java, this fix | 851 | 918 | 736 | 4 | 44 |

There were 710 Java → Bedrock and 836 Bedrock → Java observations outside the generated tables. These may use a built-in path rule or an explicit processor. A candidate target absent in Vanilla needs reference review, since models and textures can be edition-specific. An output absent in the fixed version includes intentionally skipped, unverified layouts. Auditing dimensions cannot establish the correct UV for the remaining matching sheets. Bat and brown mooshroom are examples of remaining scale candidates; skulls and villager variants also require a renderer-level review.

Run the audit with pinned packs extracted locally. Use the fourth argument to compare a different PackBridge worktree. The JSON includes the full candidate list, source and output dimensions, generated-table membership, direct Bedrock references, and conversion outcomes.

```sh
node scripts/audit-entity-textures.mjs /path/to/java-client-root /path/to/bedrock-resource-pack [packbridge-worktree] > audit.json
```

## Layouts verified for this fix

| Entity | Findings and handling | Remaining check |
| --- | --- | --- |
| Adult zombie and husk | The 26.70 [zombie](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/zombie.geo.json) and [husk](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/husk.geo.json) use the head at (0,0), torso at (16,16), arms at (40,16), legs at (0,16), and mirrored left limbs. The visible texels of the Java top half equal Bedrock's 64×32 sheets. Java needs the transparent atlas padding to reach 64×64. Synthetic face tests include 128×64 ↔ 128×128 without filtering or alpha changes. | The reported user pack was unavailable. Baby zombie and husk, drowned, zombie villagers, and custom UVs have separate layouts or references. |
| Adult sheep | The [Bedrock geometry](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/sheep.geo.json) uses one 64×64 atlas, with sheared body faces above wool faces. The Java 26.4 assets use 64×32 body, wool and undercoat sheets. The converter splits or combines those regions and handles the alpha markers confirmed in the official Bedrock TGA. A Java pack must supply both the body and wool to replace the combined atlas. | Baby sheep uses a separate 32×32 Bedrock geometry and a distinct Java layout. It is skipped with a warning. In-game rendering of the adult wool, sheared and dyed states still needs confirmation. |
| Current adult donkey and baby | The [donkey client entity](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/donkey_v3.entity.json) refers to the `horse2` atlases. The [adult geometry](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/horse_v3.geo.json) places the saddle, reins, bit and bridle on faces disjoint from the body. Java uses those faces in its separate donkey saddle sheet. The 64×64 adult body and saddle now split or merge. The 64×64 baby sheets had identical visible pixels and use the current path in both directions. | The legacy Bedrock 128×128 `horse/donkey.png` is skipped for the modern pair. A Java body alone produces a warning because the Bedrock saddle faces need the matching Java saddle. Test saddled and chested variants in game. |
| Other Vanilla entities | The audit records candidates per source and identifies missing target paths, scale mismatches and same-size outputs. The fixes do not infer face mappings from these dimensions. | The remaining UV equivalences are unverified and model-dependent. |

## Leather and the model beta

- The four inventory icons and the two adult armor sheets use separate paths. Java supplies a dyeable base and a fixed-color overlay. The verified Bedrock TGA marker is 3 for icons and 1 for armor sheets. A fixed-color marker represents an opaque overlay pixel in Java. Modern Bedrock vanilla armor item atlas entries already refer to the extensionless leather paths. Conversion leaves those entries intact.
- A plain Bedrock PNG or an unrecognized alpha encoding is preserved in the Java base. Ambiguous visible colors are reported. The transparent overlay does not infer trim. For partially transparent Java base/overlay combinations where a tint mask is unavailable, the flattened PNG preserves visible colors and opacity and carries a warning.
- The existing 3D Model conversion option remains the gate. A cross-edition run with the option off skips identified model assets before the PBR path can claim or synthesize them. Regular block/item conversion, leather inventory icons and same-edition conversions remain available.
- The adapter is scoped to Java 26.4 and Bedrock 1.26.70. The tests exercise reference-aligned synthetic cases. The original failing user pack, game rendering, metadata-only packs that rely on external custom models, and behavior on other game versions require separate confirmation.
