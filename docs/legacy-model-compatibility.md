# 旧モブ・着用装備の移行（モデル BETA）

[選択可能な版](../src/lib/pack/versions.ts) と[版ごとの照合元](same-edition-mobs.md)を基準にした合成 ZIP の判定。版は UI の選択肢を表す。JE は公開リリースノートと補助アセット索引を使用した。クライアント JAR のレンダラーと実ゲームは未確認。変換先にファイルがあっても、未対応の警告がある場合は実際に表示されるとは限らない。

## マグマキューブ

| 方向 | 面を照合できる条件 | 保留条件 |
|---|---|---|
| JE → JE | `entity/slime/magmacube.png` のまま [1.21.4](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-4) で 64×32 から 64×64。22 旧版 × 10 新版 × 往復の 440 組を明示 ON で移行。同じ世代の 584 組は維持 | OFF・未指定、色なし、CEM、アニメ、解像度不一致、共有面の値が衝突する場合は警告して元の一式を保持 |
| BE → BE | 既存処理。1.21.0 まで 64×32、[1.21.50](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/models/entity/magma_cube.geo.json) で 64×64、1.26.50 から `magmacube_v2.tga`。近接資料だけの版を除く 13×13 組で合成面を照合 | 1.17.0 または 1.26.71 を含む 56 組は正確な版の参照が未確認 |
| JE → BE / BE → JE | 下記の BE 8 版 × JE 32 版で各 256 組。色と材質のアルファは別契約。OFF・未指定ならモデルをスキップ | 各 224 組は変換先の参照と材質の一致を保証できない。類似版の結果を流用して合格にしない |

[旧配置](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/magma_cube.geo.json)と[新配置](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/magma_cube_v2.geo.json)の8段と核の計54面を確認。1倍で1,376点が旧配置の768点を共有する。重なる画素は色と各付属画像でそれぞれ一致が必要。JE の補助資料で [1.21.3](https://github.com/misode/mcmeta/tree/98ac808fc7f3f7c8fc94f1114948d2d570032aa7/assets/minecraft/textures/entity/slime) と [1.21.4](https://github.com/misode/mcmeta/tree/12b05227c31b64d4d5fd7cf3696e750e8ab5cd4a/assets/minecraft/textures/entity/slime) を比較すると1,360点のRGBAが一致し、16点に透過差があった。入力の透過を維持する。

## 旧モデルの参照と制限

特記のないエディション間の変換は BE 1.20.0 / 1.20.50 / 1.20.80 / 1.21.0 / 1.21.50 / 1.26.50 / 1.26.60 / 1.26.70 の範囲。1.12.0 / 1.14.0 / 1.16.0 / 1.17.0 / 1.18.0 / 1.19.0 / 1.26.71 はモデルの確定対象外。

| 版・方向 | 役割と採用条件 | 未対応・警告 |
|---|---|---|
| BE 1.26.50以降 → JE 1.21.4以前、JE 1.21.5以降 → BE 1.21.50以前 | 温帯の成牛・ムーシュルーム。BEに対象と同じ平面スキンがあれば優先。立体版だけなら[頭と鼻](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/cow.v2.geo.json)の前面 6×3 を (2,34) から[平面](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/cow.geo.json)の (7,11) へ同倍率で投影。PBRも同じ採用元・座標 | 側面・奥行きが失われるため警告。平面からの立体化、半透明の鼻、下半分の独自描画、JE 1.13以前の茶色種は非対応 |
| JE 1.21.5～26.4 → JE 1.21.4以前 | モデル BETA 使用時、温帯の成牛と赤、1.14以降は茶も対象。[1.21.5](https://github.com/misode/mcmeta/tree/8a0d4b5eb7d8768b7bdeb55d2280dc98512aac05/assets/minecraft/textures/entity/cow)の `temperate_cow` と [26.4](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity/cow) の `cow_temperate` は `cow` へ。[1.21.4](https://github.com/misode/mcmeta/tree/12b05227c31b64d4d5fd7cf3696e750e8ab5cd4a/assets/minecraft/textures/entity/cow) と 1.21.5 の赤・茶はファイル名が同じでも 64×32 と 64×64。[1.13](https://github.com/InventivetalentDev/minecraft-assets/tree/b42fce915639d94144c62fffe940b000b81fe185/assets/minecraft/textures/entity/cow) 以前は赤を `mooshroom` に投影 | バニラの旧モデルに鼻の側面・上下の独立した場所がない。元の両側・奥行きと鼻の下の頭部は別保管。JE は補助索引と既存の異種間変換の顔対応による部分移行。公式クライアントと実機は未確認 |
| BE 1.26.50 / .60 / .70 → BE 1.20.0 / .50 / .80 / 1.21.0 / .50 | モデル BETA 使用時、[現行の成牛](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/cow.v3.render_controllers.json)と[ムーシュルーム](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/mooshroom.v2.render_controllers.json)の `cow_v2` / `mooshroom_v2` / `brown_mooshroom_v2` を旧名へ。対象15組の各種について、旧9箱54面は部位・箱寸法・UV・向きが一致。立体鼻の前面だけ前行と同じ位置に投影 | 姿勢・原点・材質の見え方は別途要確認。子・暖寒・独自モデル・一覧外の最低宣言版・未照合版へ拡大しない。BE 1.26.71 を .70 で代用しない |
| BE → JE 1.12.2以前 | [旧馬](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/horse_v1.entity.json)の `horse/` の128×128単位の毛色・模様・ロバ・ラバ・スケルトンホース・鉄金ダイヤ馬鎧。JE 1.13からは `horse2/` の世代を区別 | `horse2/` だけから旧面を復元できない。BE 1.26.50以降の旧名ゾンビ馬は64×64。装備なし画像と逆方向の旧馬→現行馬は対象外 |
| BE → JE 1.13以前 | [旧村人](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/villager.entity.json)の素体・職業別一枚絵。村人ゾンビの独立職業はJE 1.9から | [現行](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/zombie_villager_v2.geo.json)と[旧](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/zombie_villager.geo.json)で腕のUV、頭飾り、重ね順が異なる。v2の職業・地域・素体からの焼き込みと逆分離は対象外 |
| JE → JE / JE → BE | JE 1.8 → 1.9～1.16.2 は `zombie/zombie_villager` と同名別階層が共存し、旧パスを保持して警告。通常村人のレベル章は独立 | BE の[村人ゾンビ用描画定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/zombie_villager_v3.render_controllers.json)にレベル章なし |
| BE ⇄ JE | 着用甲羅は[BEの装備](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/attachables/turtle_shell_helmet.player.json) `turtle_1` ⇄ JE 1.13から `turtle_layer_1`、[JE 1.21.2](https://github.com/misode/mcmeta/blob/fdfec38d4bb55f71b988114fba2f94e2fc963089/assets/minecraft/models/equipment/turtle_scute.json)から `equipment/humanoid/turtle_scute`。アイコンと分離 | JEの開始版はエリトラ1.9、甲羅1.13、ネザライト1.16、銅1.21.9、装備の子専用画像26.1。未登場の対象は警告。旧革の染色・固定色は要手動確認 |
| BE ⇄ JE / JE ⇄ JE | 看板はJE 1.13まで `entity/sign`、1.14～26.1は `entity/signs/oak`。本は26.1から `entity/enchantment/` 配下。BE `chest/double_normal` は色で、JE 1.14まで `chest/normal_double` | JE 1.15でのチェストの面変更・左右分割、[26.2の看板](https://github.com/misode/mcmeta/blob/a4151022c4c3870ac75e8d3a90e5c28e81137b60/assets/minecraft/blockstates/oak_sign.json)のブロック化は警告して元画像を保全。新モデルの組み立ては未対応 |

[JE 1.12.2 の補助索引](https://github.com/misode/mcmeta/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/entity)と BE 1.26.70.3 の旧画像を比較した。白馬、鉄馬鎧、ロバ、村人と村人ゾンビの素体・農家は画素単位で RGBA が一致。旧牛は透明領域が一致し、色には差がある。これらは画像の比較であり、現行の描画が旧画像を選ぶ保証はない。

## 再現とゲーム確認

1. `pnpm exec vitest run src/lib/pack/same-edition-mobs.test.ts src/lib/pack/cross-edition-mobs.test.ts --maxWorkers=1 -t 'adult nose|adult coats|Bedrock set|prepared flat|active adult|mooshroom|magma|muzzle|flat|legacy sheets|horse and village|villager badge|worn|oak sign|double_normal|original sign|zombie villager'` で合成ZIPを確認。色と法線に異なる目印を使う。
2. BE 1.26.70 → JE 1.12.2 は14画像で比較。モデル BETA を ON にしてゾンビ・羊（素体と毛）・ブレイズ・平面牛を出力。残り10入力は牛v2の重複、旧馬なし、村人v2と村人ゾンビv2の素体・平原・農家各3枚、子ゾンビの独立画像、1.13で登場するファントム。OFFは全14入力を除外して石を保持。別途、本来の旧馬と旧職業画像も入れて正逆順で確認する。
3. 実機はバックアップ後の検証用ワールドで、マグマキューブの跳躍中の核・上下・各側面、牛の鼻、馬の左右・模様・馬鎧、職業・子・外層、甲羅の着用、看板・本・チェストを確認。画像と同じ倍率のPBRあり／なしを比較し、各方向のゲーム版と警告を記録する。
