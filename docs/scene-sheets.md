# 空と粒子の参照と検査

画像が届いたかは、**出力先で使う名前と領域**で調べる。ファイル名が変わらない場合も、基準寸法・番号・対応する現象を確認する。調査には公開された移行仕様と版固定のメタデータを用いた。Java の実レンダラー、ユーザーの入力、ゲームでの表示は未確認。

## 空

- [Java 1.21.11 の公式変更履歴](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-11)と[25w41a の Celestials Atlas](https://feedback.minecraft.net/hc/en-us/articles/40290141596301-Minecraft-Java-Edition-Snapshot-25w41a)に従い、形式75で `textures/environment/` から `celestial/` 以下へ太陽とエンドの閃光が移動。月は `moon_phases.png` から8ファイルに分かれた。[1.21.9](https://github.com/misode/mcmeta/tree/6275b25645f31d5d34431cee6c12db0a612ce336/assets/minecraft/textures/environment)と[1.21.11 のアトラス](https://github.com/misode/mcmeta/blob/c5b876288e0df01b5cd5798434b066ab97eff88c/assets/minecraft/atlases/celestials.json)は補助。閃光は選択版では形式69から。以前の版では参照を確認できず保留。
- 月相は左上から行ごとに4列×2行。上段は `full_moon`、`waning_gibbous`、`third_quarter`、`waning_crescent`。下段は `new_moon`、`waxing_crescent`、`first_quarter`、`waxing_gibbous`。同寸の正方形8枚が揃ったときだけ合成する。[配置の補助資料](https://mctoolkit.net/blog/sky-glint-font-recolour-which-files-a-pack-replaces)。
- Bedrock は [1.26.40.05](https://github.com/Mojang/bedrock-samples/tree/7844835b6baad4c0010f46901a4accf87413a022/resource_pack/textures/environment) と [1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/environment) にも単独の月相シート、通常の太陽と別の `sun_vv`、閃光がある。月相は[位相番号](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/molangreference/examples/molangconcepts/queryfunctions/query_moon_phase?view=minecraft-bedrock-stable)に対応させ、向きとシェーダーについて警告する。月相シートは調べた13選択版で同じファイル識別子。番号や同じ識別子だけではゲーム内の投影を証明できない。通常の太陽を `sun_vv` で上書きしない。

## 粒子

| 元の参照 | 調べた版と行先 | 判定 |
|---|---|---|
| Java 1.13 の `textures/particle/particles.png` | [1.13 の索引](https://github.com/InventivetalentDev/minecraft-assets/tree/b42fce915639d94144c62fffe940b000b81fe185/assets/minecraft/textures/particle) から [1.14 の粒子定義](https://github.com/misode/mcmeta/tree/379009d77a04bffc05ea7ed86b96a0afbe36ae40/assets/minecraft/particles) | いずれも形式4。入力版IDで区別する。256基準の90領域と釣り針。全入力が揃えば逆合成。 |
| Java 1.8～1.12.2 の同名シート | [1.12.2 索引](https://github.com/InventivetalentDev/minecraft-assets/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/particle) と[旧位置の補助資料](https://www.minecraftforum.net/forums/minecraft-java-edition/recent-updates-and-snapshots/2895129-format-for-1-13-particles) | 旧128基準の左上の対応は補助情報による推定として警告。1.13のオウムガイ・泡の破裂5コマを除く。1.8では[1.9開発中の追加](https://minecraft.wiki/w/Particles#History)に当たるダメージ表示も除く。旧シートだけで1.13の新しい枠は作れない。 |
| Java の釣り針 | [1.21.11](https://github.com/misode/mcmeta/tree/c5b876288e0df01b5cd5798434b066ab97eff88c/assets/minecraft/textures/entity) と [26.1](https://github.com/misode/mcmeta/tree/fe583fc51f0176c8aea4ad293167443887e5070e/assets/minecraft/textures/entity/fishing) | 形式84から `entity/fishing_hook.png` が `entity/fishing/fishing_hook.png` へ移動。補助索引で両側の識別子は `e92d4d2779ff964dd9aefb5b6845027529c7f44e`。 |
| Bedrock の `textures/particle/particles.png` | [1.20.80](https://github.com/Mojang/bedrock-samples/tree/e304be6ab8dfa57a11cf5e24a6492794a5637014/resource_pack/particles)・[1.26.70](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/particles) → [Java 26.4 の粒子定義](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/particles) | 128基準。Java 1.14以後へ下表の12領域だけを抽出。ほかの効果・共有・着色・動作は警告と原画保全。Java の個別画像だけで Bedrock シート全体を作る機能は未実装。 |

根拠は [Mojang の 19w06a](https://feedback.minecraft.net/hc/en-us/articles/360023016591-Minecraft-Java-Edition-Snapshot-19W06A)、公開の [Slicer v1.2.1 の座標単位](https://github.com/Mojang/slicer/blob/cc3ef7e12b9cdb188788c2637604b9efb35d18d6/1.14/src/main/java/com/mojang/slicer/Main.java#L39-L65) と[移行領域](https://github.com/Mojang/slicer/blob/cc3ef7e12b9cdb188788c2637604b9efb35d18d6/1.14/src/main/java/com/mojang/slicer/Main.java#L135-L235)。粒子定義で確認した名前のうち、同じ場所を使う効果を二重計上しない。旧版の合成対象は既知の使用領域に限り、未使用部分や独自レイアウトの復元は保証できない。

| Bedrock の定義 | 128シート上の原点（各8角） | Java の画像 |
|---|---|---|
| mycelium_dust | 0,0 | generic_0 |
| [rain_splash](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/particles/rain_splash.json) | x が24、32、40、48。y は8 | splash_0 ～ splash_3 |
| basic_bubble、[basic_flame](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/particles/basic_flame.json) | 0,16 と 0,24 | bubble、flame |
| note、heart | 0,32 と 0,40 | note、heart |
| villager_angry、villager_happy | 8,40 と 16,40 | angry、glint |
| water_drip、lava_drip | 8,56 | drip_fall |

[雨しぶきの Java 定義](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/particles/rain.json)と[画面に降る天候](weather-references.md)は別。しぶきの割り当て成功は、降雨と降雪の移植成功を意味しない。Bedrock の各効果は定義識別子、参照、材質、UVの一致までを対象とする。

[Bedrock 1.26.70 の釣り針本体](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/fishing_hook.entity.json)は [controller](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/fishing_hook.render_controllers.json)で `textures/entity/fishhook` を使う。[形状は24×3](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/fishing_hook.geo.json)で立方体6面と平面がある。[水中の粒子](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/particles/fish_hook.json)はシート上の別の領域。Java の8×8の針から6面と平面への対応は未確定。両方向とも専用の絵を保全する。旧Javaと Bedrock のシート全体は同じ128基準でも、例えば [Bedrock の溶岩](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/particles/lava_particle.json)は4×4部分を使う。共通領域を引き継ぎ、シートの再利用には部分変換の警告を出す。

## 保留と再確認

- 先の版のシートや画像を明示的に同梱していればその色を優先する。元の設定を孤立した転送先の設定で置き換えない。Java 同士では法線と反射の各面を本体と同じ倍率・位置で検査する。完全なレイヤーを用意できない場合はそのレイヤーだけ保留。
- 未確認の Bedrock 1.17.0・1.26.71 や独自アトラス、異なる倍率、アニメーション定義、専用材質を推定で分解しない。変換に使えない入力は警告し、他に有効な出力があれば `packbridge-originals/` に置く。保留のみならダウンロード不可。資料不足や素材不足はエンジンの表現限界と別に記録する。
- `pnpm exec vitest run src/lib/pack/scene-sheets.test.ts` で ZIP 順、端の座標、透過、部分入力、別名、識別子、独自マテリアルとメタデータを確認。実機では下位パックと区別できる印を使い、月の全8相、太陽、エンド、釣り針、泡、炎、雨しぶきと雪を比較する。
