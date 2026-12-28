# アイテムとブロックの版別参照

[画面で選べる版](../src/lib/pack/versions.ts)を単位に、出力 ZIP から**どの画像を選ぶか**を検査する。ファイルが書けても、モデル、アトラス、状態、アニメが別の素材を指していれば未解決。実機での色や描画は別に確認する。

## 対応範囲

| 方向 | 検査・変換するもの | 警告、保留、対象外 |
|---|---|---|
| JE → JE | 1.12.2 と 1.13 の間の `blocks/`・`items/`、鉄格子、地図の記号、革の上貼り。`blockstates` の variants・multipart、モデルの親、面・レイヤーから実画像への参照。`#` 変数、独自名前空間、回転・重みは保持 | 1.8 の multipart、旧版にない状態、条件・着色付きの新しいアイテム選択は自動で同じ動作にできない。複雑な定義は残し、対象版用の再設定を促す |
| JE → BE | 同梱された単一面の立方体と道具の静的な1層、アトラス別名、標準の石・土・板材・花・草・上下、剣などの材質順。木の槍のアイコンと手持ち、乾燥ガストの各段階は既存の別処理を使う | 複数の道具で共有する別名、欠損や循環、複数層や独自形状から特定の色を選ばない。独自3Dモデルの再現は別のBETA機能 |
| BE → JE | `blocks.json` と地形・アイテムのアトラスで、標準の役割と配列位置が分かる別名を優先。花崗岩、剣、鉄兜などで色・付属材質・フレームを同じ採用元から解決 | 共有・欠損・不明なスロットは一意に割り当てない。持ち物の兜から着用画像を生成しない。個別の着用対応は[旧モデルの記録](legacy-model-compatibility.md)を参照 |
| BE → BE | 旧配列と独立キーの間で役割を移し、材質の配列・`atlas_index`・明示参照を更新。既存の移行先と衝突した場合は明示された定義を優先 | 非標準配列や未確認の登録は保全。未登場の既知の役割は警告して除外し、残る別の役割が参照する画像は維持 |

同版では版移行を行わない。上記は限定した役割の対応範囲であり、独自の変形・発光・バイオームの色・全アイテムの条件分岐や全エンジンでの見え方は未確認。アトラス配列の未変更箇所は下層の標準パックを参照するため、その画像全てを結果 ZIP に同梱する必要はない。

## 判定の根拠と境界

- **画像とIDを分ける。** [1.12.2](https://github.com/InventivetalentDev/minecraft-assets/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft) と [1.13](https://github.com/InventivetalentDev/minecraft-assets/tree/b42fce915639d94144c62fffe940b000b81fe185/assets/minecraft) の補助資料で、草ブロック・短い草・背の高い草は別。1.13 と 1.14 は両方ともフォーマット4なので、看板、染料、石のハーフブロックは明示版を使う。カメの旧 `scute` とアルマジロを混ぜない。ヤグルマギクとスズランは JE 1.14 から。
- **画像より先にレイヤーを選ぶ。** [1.20.2](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-20-2) の宣言順と [1.21.9](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-9) の版範囲に従う。出力側で宣言を使えなければ、入力で有効な最後のファイルをパス単位で採用。上層が色だけを置き換えたときは下層の独立した設定も有効。
- **参照先をたどる。** [1.19.3](https://feedback.minecraft.net/hc/en-us/articles/11280166737293-Minecraft-Java-Edition-1-19-3) のアトラスでは単純な `single`・`directory`、[1.21.4](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-4) 以降の `items/*.json` は静的なモデル指定を扱う。[1.21.11](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-11) からアイテムのアトラスが独立。規則が複合するフィルターや混在する参照は要確認。
- **状態の意味を合わせる。** [1.21.5](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-5) でクリーキングの心臓の活動中は `awake`。1.21.2 の `creaking`、1.21.4 の `active`、1.21.5 以降の `creaking_heart_state` を区別。BE は 1.21.50 で活動中が添字1、1.26.50 以降の確認版で添字2。休眠がない出力先には休眠用アニメを割り当てない。
- **キーの存在と実際の選択を分ける。** 石を選択する定義は [BE 1.21.0](https://github.com/Mojang/bedrock-samples/blob/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/blocks.json) の `stone` から [1.21.50](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/blocks.json) の `flattened_stone` へ移る。[地形](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json)・[アイコン](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/item_texture.json)の配列を丸ごと1枚で置き換えない。

### ハチと行商人のスポーンエッグ

- Bedrock の `spawn_egg_bee` と `spawn_egg_wandering_trader` はキーが同じでも画像の場所が変わる。[1.21.50.7 の登録](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/textures/item_texture.json#L932-L952)では `items/egg_bee` と `items/egg_wanderingtrader`、[1.26.70.3 の登録](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/item_texture.json#L956-L978)では `items/spawn_eggs/<キー>` を選ぶ。元画像と別の参照（配列 `egg_bee` 等）を維持し、版間で参照先が変わる場合だけ、足りないキーを出力の `item_texture.json` に補う。独自の明示参照は上書きしない。
- 照合した選択版は、行商人のみ [1.12.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/db6c57e9a7d5b470471c120dc966745e17266062/textures/item_texture.json#L879)・1.14.0・1.16.0、両キーが旧配置 [1.18.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/681c5b1d804c84879775e1341c5a9eec3e0640f4/textures/item_texture.json#L888-L895)・1.19.0・1.20.0・1.20.50・1.20.80・1.21.0・1.21.50、両キーが別フォルダー 1.26.50・1.26.60・1.26.70。1.19.0以前は補助索引。1.17.0、1.26.71、一覧外の最低宣言だけから配置を推測しない。各中間リリースの導入時期は未確定。
- Java 向けには入力で選ばれる色とその材質を追う。行商人の区切りは `wandering_trader`。Java の補助資料で [1.21.4 の共通モデルと着色](https://github.com/misode/mcmeta/blob/12b05227c31b64d4d5fd7cf3696e750e8ab5cd4a/assets/minecraft/items/bee_spawn_egg.json) と [1.21.5 の個別画像](https://github.com/misode/mcmeta/blob/8a0d4b5eb7d8768b7bdeb55d2280dc98512aac05/assets/minecraft/models/item/wandering_trader_spawn_egg.json) を区別する。旧共通モデルへの個別柄の焼き込みや、多値のカスタム配列からの状態選択は未対応。
- 検査は `pnpm exec vitest run src/lib/pack/pack-references.test.ts -t 'spawn egg'`。既定キー、別名の単独参照、古い画像の共存、色画像不足、無関係な項目、法線とZIP順を含める。実機では2種の卵の模様を区別して、クリエイティブ画面、手持ち、下位パックを外した状態でも確認する。

### Bedrock 版間のクォーツ階段とハーフブロックの下面

- [面指定](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/blocksjsonfilestructure) は `blocks.json` の `textures.down` から `terrain_texture.json` のキー、色画像またはマテリアルまで追う。上面・側面も使うファイルを丸ごと改名しない。
- 階段は `stair_quartz_block_bottom`。補助資料の [1.16.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/7df867b98480aae050d716b41d6eceb4e7c59326/textures/terrain_texture.json#L711) で `quartz_block_bottom`、[1.18.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/681c5b1d804c84879775e1341c5a9eec3e0640f4/textures/terrain_texture.json#L2682) で `quartz_block_top`。照合した1.12.0・1.14.0は前者、1.19.0以降の確認版は後者。1.17.0、1.26.71、一覧外の宣言値で変更時期を推定しない。
- 通常ハーフの `quartz_slab_bottom` は [1.21.0 の面](https://github.com/Mojang/bedrock-samples/blob/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/blocks.json#L3864-L3871)で[下面画像](https://github.com/Mojang/bedrock-samples/blob/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/textures/terrain_texture.json#L4702)を使う。[1.21.50](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/blocks.json#L4449-L4476) と1.26.50・60・[70](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/blocks.json#L5278-L5305) では二重ハーフと同じキーで[上面画像](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json#L4652)。新しい版へ移すときは通常ハーフの下面だけを別名に分ける。既に明示した共有キーは保持し、他の面にも適用される旨を警告する。旧版の複数素材配列や二重ハーフの由来は未検証。
- `pnpm exec vitest run src/lib/pack/pack-references.test.ts -t quartz`。両面に違う印を入れ、ZIP順、別名、他ブロック・アニメとの競合、素材不足を検査する。実機では階段、ハーフ、二重ハーフの上下と側面を個別に見る。

### ブロック破壊時のわらのベッドとキノコの粒子

| エディション | 確認した版 | 読み出し先 |
| --- | --- | --- |
| Java | 26.3 / 26.4 | `assets/minecraft/textures/block/{ID}.png` |
| Bedrock | 1.26.50 / .60 / .70 | `textures/terrain_texture.json` の同名キー → `textures/particle/{ID}` |

- 対象 ID は `straw_bed_particle` と `shelf_mushroom_particle` のみ。Java はブロックモデルが指定する。補助索引で [頭側](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/block/straw_bed_head.json)・[足側](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/block/straw_bed_foot.json)とキノコの [段階0](https://github.com/misode/mcmeta/blob/79962f2b091fb6213b425b277a8725d737f3def8/assets/minecraft/models/block/shelf_mushroom_stage0.json)・[段階1の間接参照](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/block/shelf_mushroom_stage1.json)を照合した。クライアント描画は未確認。
- Bedrock では [公式の地形定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json#L5729-L5737)を照合した。独自の単一参照を優先し、旧変換結果の `textures/blocks` もその参照があれば読む。同名の別フォルダーは採用根拠にならない。複数候補や欠損、異なる色画像に結び付いた法線は警告対象。フレーム指定は採用した画像とタイル、先頭スロットが一致するものだけを使う。
- 上記の版以外や独自のブロック描画は未照合。警告付きでの保留と同版コピーは実機検証に数えない。実機では頭・足および両成長段階で、ブロックそのものと壊した瞬間の粒子を別々に見る。

### マングローブの立て看板・壁掛け看板

地形に使われる画像を BE の `blocks.json` → `terrain_texture.json` で照合した。看板本体の UV、インベントリ用の絵、編集画面は別の役割なので、画像の改名や上書きはしない。

- [1.19.0 のブロック](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/44213405854e5651c574bda5d945291da2422481/blocks.json#L2035) と [地形定義](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/44213405854e5651c574bda5d945291da2422481/textures/terrain_texture.json#L1667) は補助資料。2種の看板が `mangrove_sign` → `textures/entity/mangrove_sign` を使う。
- [1.20.0.1](https://github.com/Mojang/bedrock-samples/blob/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/textures/terrain_texture.json#L1667)、1.20.50、1.20.80、1.21.0、1.21.50、1.26.50、1.26.60、[1.26.70.3](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json#L3465) の公式サンプルでは [吊り看板と共用](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/blocks.json#L3960)し、`textures/blocks/mangrove_planks` を使う。
- 1.19.0 からは元の2種だけ専用の地形キーへ接続し、追加された吊り看板の既定を残す。逆向きでは元の板材を地形に指定する。独自のキーと明示参照が優先。既存の共通キーの指定が吊り看板にも効く場合や、画像欠損、競合、未照合版は警告を確認する。
- 1.19.x 途中の切替時期は未確定。出力 ZIP の参照を通した合成画像を比較している。実機でのパーティクル・文字編集・光源・下位パック併用は別に確認する。

### 旧式の石切台と現行の石切台

- Bedrock の [ブロック定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/blocks.json) は旧式の `stonecutter` と作業台の `stonecutter_block` を区別する。後者の上・下・南北・東西は [地形アトラス](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json) の `stonecutter2_top / bottom / side / saw` を参照する。[刃の定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/flipbook_textures.json) はコマ 0, 1, 2 を各1ティックで使う。[1.20.0以降の公式サンプル](https://github.com/Mojang/bedrock-samples/tree/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack) 8版と[旧版の補助索引](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/db6c57e9a7d5b470471c120dc966745e17266062/blocks.json) 5版で一致。1.17.0、1.26.71、一覧外の自動推定は未照合。
- Java は1.14から作業台の1種類。[1.14のモデル](https://github.com/misode/mcmeta/blob/379009d77a04bffc05ea7ed86b96a0afbe36ae40/assets/minecraft/models/block/stonecutter.json) から [26.4](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/block/stonecutter.json) までの26版で、天面・下面は16×16、側面は下9行、両側から見る刃は (1,9) から14×7。刃の南面は1.14〜1.16.2の採用4版で左から右、1.17以降の22版で左右反転。1枚の画像を使うため片面の変化を画像全体の反転では補えない。アイテムも [1.21.4の定義](https://github.com/misode/mcmeta/blob/12b05227c31b64d4d5fd7cf3696e750e8ab5cd4a/assets/minecraft/items/stonecutter.json) などを通じ同じモデルを使う。Java は版固定の補助メタデータで照合し、クライアントの描画は未確認。
- Bedrock → Java で旧式の面だけを同名の作業台に転用しない。作業台が明示参照した画像は旧名でも使い、色と同じ採用元の法線・コマ設定を調べる。旧式の独立したブロック、Java 1.13以前に作業台がないこと、別名の共有・複数候補を解決できないことは別の理由。元画像の退避を成功に含めない。下記の共有面では宣言された複数の宛先へ展開する。
- 再現は下記のテストに `-t stonecutter` を追加する。実機では使い捨てワールドで単独パックを有効にし、設置した4方位の上下面・側面・刃の両面とアニメーション、持ち物・手持ち、破壊時の下面、無関係な鉱石ブロックを確認する。

### 照合範囲の更新方法

[固定リビジョン一覧](same-edition-mobs.md#検査に使った版の固定先)と同じ版で、JE は `assets/minecraft`、BE はリソースパックのルートを起点にする。JE 32枠は補助資料。BE は公式試料8枠、旧版の補助資料5枠。BE 1.17.0 と 1.26.71 は厳密な資料がないため、近接版を登録の根拠から外す。選択枠ごとの比較であり、間のパッチ版すべてを検査したわけではない。

1. [版別一覧](../src/lib/pack/processors/texture-versions.tsv) はタブ区切りで、版系、種別、初出と最終の**選択枠**、空白区切りの名前。`textures/{block,blocks,item,items}/` 直下の PNG・TGA を拡張子を除いて比較。JE 2,640、BE 2,040の種別別の名前が対象。全範囲での連続性を確認し、再登場や別役割への転用を連続区間にしない。
2. JE の `+block` は `blockstates`、`+item` は 1.21.4 以降で `items`、以前は `models/item` の同名IDと画像の存在期間が全標本で一致した1,148件の判定に使用。独自定義から再利用される画像を無断削除しない。新しい版を追加したら画像一覧、ID、別名と参照元を再照合する。
3. [BEの登録](../src/lib/pack/processors/bedrock-atlas.ts) は版別に `terrain_texture.json` と `item_texture.json` の配列全体を比較。`blocks.json` でブロックと面が一致することも確認する。画像名だけで登録先を決めない。

## 再現と実機確認

```sh
pnpm exec vitest run src/lib/pack/pack-references.test.ts --maxWorkers=1
```

[合成ZIP試験](../src/lib/pack/pack-references.test.ts)では版の境界前後・両向き、ZIP順、透明画素、静的参照・独自ID、上書きと警告を検査する。旧版用の標準画像がある場合、物理パスとJSONが解決した先の両方で色マーカーを確認する。

実機ではコピーした検査用ワールドで、JE 1.12.2 ⇄ 1.13 の鉄格子、地図、草、石と剣、JE 1.21.9 ⇄ 1.21.11 の持ち物と手持ち、BE 1.21.50 ⇄ 1.26.70 の石と心臓（側面、上面、状態、速度）を見比べる。JE ⇄ BE では花の上下、木の槍の手持ちとアイコン、乾燥ガスト、水、コンジット、革を確認する。使用した版・設定・入力・出力・警告とゲーム側のログを同じ行で記録する。原素材は公開リポジトリに置かない。

### ピストンの内面、先端と手持ち

- Bedrock で `piston_top` は [設置定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/blocks.json) のキーで、[アトラス](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json) 上の画像は `piston_inner`。一方、手持ちの上面は通常が `piston_top_normal`、粘着が `piston_top_sticky`。両方の下面と側面は `piston_bottom` と `piston_side` を共有する。これら5枠の対応は1.20.0〜1.26.70の公式8版と1.12.0〜[1.19.0の補助資料](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/44213405854e5651c574bda5d945291da2422481/blocks.json) 5版で一致。1.17.0、1.26.71、一覧外をこの証拠の分母に含めない。
- Java は伸長時の [旧本体](https://github.com/InventivetalentDev/minecraft-assets/blob/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/models/block/piston_extended_normal.json) と [新版の本体](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/block/piston_base.json) が `piston_inner` を使う。通常の先端は1.12.2まで `blocks/piston_top_normal`、[1.13](https://github.com/InventivetalentDev/minecraft-assets/blob/b42fce915639d94144c62fffe940b000b81fe185/assets/minecraft/models/block/piston.json) から `block/piston_top`。32版の補助メタデータで通常と粘着、伸縮と先端を追跡。1.8の分割ロッドは後世代と形が異なるため、部品のUVを他版に一括適用しない。
- 明示したキーから画像へ進み、色、法線、材質、アニメーションの採用元を揃える。単一素材で複数面を兼ねる指定は各宛先に展開する。未参照の同名画像、独立した衝突判定用の上書き、色欠損、Javaで同じ面を使う通常と粘着の異なる指定は警告対象。独立した色画像や共有したマップの直接利用は維持する。実機、動的描画、独自モデルは未確認。

### コマンドブロックの面と再生元

- Bedrock の通常・チェーン・反復は [設置時の向きと状態](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/blocks.json)、[静止画のキー](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json)、[再生する画像](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/flipbook_textures.json) を区別する。13版で各4役を照合した。たとえば `command_block_conditional_side` の静止画は `command_block_conditional_mipmap`、再生元は `command_block_conditional`。独自指定で再生元が変わる場合、標準名だけでは決められない。
- 別名の画像、法線・材質と再生設定を同じ指定から取り、Java の [1.9 通常](https://github.com/InventivetalentDev/minecraft-assets/blob/158eec467cc709675d99595aa1e22a53ee1c2d18/assets/minecraft/models/block/command_block.json)・[条件付き](https://github.com/InventivetalentDev/minecraft-assets/blob/158eec467cc709675d99595aa1e22a53ee1c2d18/assets/minecraft/models/block/command_block_conditional.json) から [26.4 条件付き](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/block/command_block_conditional.json) までの正面・背面・側面・条件付き側面に割り当てる。未選択の独立した静止画は保全対象。静止画のみの場合はアニメーションを推定しない。再生元の競合・欠落を通知し、無関係のタイルの再生順を維持する。別のブロックと再生元を共有したときは、対象版に実在する面ごとに再生時刻を解決する。
- Java は版固定の補助資料。単一画像の [1.8](https://github.com/InventivetalentDev/minecraft-assets/blob/1e85337bfe282696856231ae061f7ee8636f3fa7/assets/minecraft/models/block/command_block.json) と、参照定義未取得の Bedrock 1.17.0・1.26.71 は今回の照合外。実機では条件の有無と設置する向きを変え、正面・背面、四つの側面、コマ順、破壊時の粒子を別々に確認する。

### Java 1.8 のコマンドブロックを新しい版に渡すとき

- [1.8 のモデル](https://github.com/InventivetalentDev/minecraft-assets/blob/1e85337bfe282696856231ae061f7ee8636f3fa7/assets/minecraft/models/block/command_block.json) は cube_all で手持ちと設置が1枚を共有する。[1.9 の向き／条件](https://github.com/InventivetalentDev/minecraft-assets/blob/158eec467cc709675d99595aa1e22a53ee1c2d18/assets/minecraft/blockstates/command_block.json) と以降のモデルは面を分ける。旧版の textures/blocks/command_block.png を通常ブロックの front、back、side、conditional に展開する。対象は Java 1.9 以降の選択31版と、上で照合した Bedrock 13版。1.8 同士はそのまま。
- 各面の色が既に指定されているときは色と同じフォルダの付属画像を優先。1枚の立方体に元からなかった矢印、条件の印、反復・チェーンの別素材は作らない。向きで絵が回る場合があることを明細に残す。独立したモデルが共有画像を参照していれば、その画像も残す。
- 位置の異なる孤立した法線や設定、裏付けのない版、フレームが合わない画像は理由を明記して保全する。独自モデルの面を推測しない。逆方向の1.8単一画像への統合は別の検証対象。設置方向、粒子、手持ち、材質の実機確認が必要。

### Java 1.8 で通常のコマンドブロックを描くとき

[1.8 の normal](https://github.com/InventivetalentDev/minecraft-assets/blob/1e85337bfe282696856231ae061f7ee8636f3fa7/assets/minecraft/blockstates/command_block.json) と [手持ち](https://github.com/InventivetalentDev/minecraft-assets/blob/1e85337bfe282696856231ae061f7ee8636f3fa7/assets/minecraft/models/item/command_block.json) は同じブロックモデルを参照する。[同版の面回転例](https://github.com/InventivetalentDev/minecraft-assets/blob/1e85337bfe282696856231ae061f7ee8636f3fa7/assets/minecraft/models/block/piston.json) と [1.9 の親モデル](https://github.com/InventivetalentDev/minecraft-assets/blob/158eec467cc709675d99595aa1e22a53ee1c2d18/assets/minecraft/models/block/cube_directional.json) を補助資料として照合した。

- 3Dモデル変換ON、Java 1.9以降の31版または上記Bedrock 13版からの変換で、使える通常面がある場合に限り、北向き固定の立方体を生成する。正面は北、背面は南と破壊粒子。側面は上0度、下180度、東90度、西270度。画像自体は回さない。欠けた面は1.8の通常画像への参照を残し、代用箇所があることを通知する。
- 既存の1.8用単一画像や独自のモデル定義を優先する。色と同じ出所の材質、アニメーション、選択中のサブパックを確認する。上書きできない素材の原本はほかに有効な出力がある場合に限り退避できる。
- 1.8には後代の向きの切替、条件付き、チェーン、反復の状態がない。これら専用の画像を通常面として流用しない。固定した向きは表示の近似で、素材の透過・明るさや設置時の見え方は実機で再確認する。

### 共有する画像とアニメーション

- Bedrock の [terrain_texture.json](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json) と [flipbook_textures.json](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/flipbook_textures.json) で役割ごとに参照する。静止用のコマンドブロック、ピストン、石切台の刃以外には、別の面での再生や縦長の形状だけを理由に再生設定を補わない。
- 明示された再生設定は同じタイルの出力先で色・法線・反射に引き継ぐ。別名の色画像だけが採用された場合も、共有元の制限と出力できない役割を明細に残す。縦長の静止画の表示や PBR の質感は実ゲーム・利用するシェーダーで再確認する。

### 1枚を複数の面が参照するとき

- [Bedrock の面指定](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/blocksjsonfilestructure?view=minecraft-bedrock-stable)を各面で解決する。方角の個別指定を優先し、未指定の水平面には `side`、残りに `*` を使う。文字列は全方向に適用する。[1.21.50 の標準ブロック](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/blocks.json)と併せて確認する。
- コマンドブロック3種、石切台とピストンの検証済みの面では、同じ入力を使っても Java の出力先、法線・反射、コマの速度と再生順は個別に決める。ファイル名に依存せず、後で評価する面の名前でも同じ扱いにする。鉱石など独立した用途がある画像を専有しない。
- Java の1面に東西で異なる指定が必要なときは競合箇所を警告する。片方の画像だけを選ばない。Java 1.13 以前で石切台の役割がなくても、同じ画像を使うピストン側面は変換できる。対象版に存在しない役割、設定による保留、未検証のレイアウトは別に記録する。

### 明示されたキーと資料にない配置の区別

- ハチと行商人の卵で、変換元の版の配置やアトラスを特定できない場合、Java 向けの旧名・新名を両方退避し、確認できないキーを明細に示す。[Bedrock 1.16.0 の補助資料](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/7df867b98480aae050d716b41d6eceb4e7c59326/textures/item_texture.json#L889)で確認できる行商人のキーから、ハチの専用キーまで類推しない。画像を退避したものは未解決として残す。
- クォーツハーフで `sound` だけの上書きは標準の面を引き継ぐ。`textures` が文字列なら全面、オブジェクトなら実際に旧キーを使う面を対象に、通常ハーフと二重ハーフの参照を分離する。別のキーで指定された面は保持する。
- マングローブの看板の地形素材では、`{ path }`、拡張子付き指定とテクスチャセットの参照色を追う。参照色が欠けていれば、同名のPNGがあっても新しい指定を生成しない。明示された共通キーを吊り看板も使う場合は、その影響を別に知らせる。看板のエンティティUVや文字描画はこの検査の対象外。

### ファイル名とアトラス名が異なる6役

- Bedrock の [アイテム表](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/item_texture.json) で `dragon_breath` は `items/dragons_breath`、`nautilus_shell` は `items/nautilus` を指す。Java の補助資料で [1.9のブレス](https://github.com/InventivetalentDev/minecraft-assets/blob/158eec467cc709675d99595aa1e22a53ee1c2d18/assets/minecraft/models/item/dragon_breath.json)、[1.13の殻](https://github.com/InventivetalentDev/minecraft-assets/blob/b42fce915639d94144c62fffe940b000b81fe185/assets/minecraft/models/item/nautilus_shell.json) を確認。対象版に役割がないときは画像を有効な素材として数えない。
- [設置面](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/blocks.json) と [地形表](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json) の矢細工台は `fletching_table_` のキーから `fletcher_table_` のファイルを参照する。上面、南北、東西に対応する [Java 1.14 のモデル](https://github.com/misode/mcmeta/blob/379009d77a04bffc05ea7ed86b96a0afbe36ae40/assets/minecraft/models/block/fletching_table.json) は top、front、side の3役。焚き火は炎の `campfire_fire` と画像 `blocks/campfire`、[再生設定](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/flipbook_textures.json) をまとめて確認する。炎板の [Java 26.4 補助資料](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/models/block/template_campfire.json)。薪や煙への転用はしない。
- 矢細工台の上面・南北・東西に対し、`blocks.json` で決まるキーごとに `flipbook_textures.json` を確認する。有効な指定が一つならその画像と付属画像に同じ面のコマ順・時間を付ける。1枚を複数面で共有しても時間は各面から取る。Java 1.13以前に矢細工台の面はない。単独参照でも、明示されたアニメ画像・材質と不採用の静止画像を `packbridge-originals/` に保全する。重複や画像欠損を既定の静止画で埋めず、警告し、他の有効な面は移す。再検査には3コマ、7・9・11 tick、既定画像の有無と ZIP 正逆順を使う。
- 固定先は上記の一覧。版を追加したら標準名と指定先が別の画像、別名だけの入力、複数役の共有、競合する方向、欠落した別キーを同梱して ZIP の両順で確認する。表の一項目が欠けても、別の有効な面は移す。Java 出力では独立した役割がない競合画像を有効な参照先から外す。Bedrock 1.17.0、1.26.71、一覧外の自動判定は標準レイアウト未照合。実ゲームと独自の表示処理は別確認。
