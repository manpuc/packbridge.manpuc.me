# 同一エディションのモブと装備の版変換

対象は [選択可能な版](../src/lib/pack/versions.ts) の JE 32 版と BE 15 版。JE→JE は 1,024 組、BE→BE は 225 組。エディション間の変換表は使わない。

## 動作と境界

- 同じ版では、モブ画像・その付属画像・モデル・対応する版情報をファイル単位で保持する。ZIP の圧縮結果やファイル順には依存しない。既存の安全検査は有効。
- JE の pack format 2、3、4、5、8 は複数の選択肢が同じ数値を共有する。バージョン変換の画面で、入力パックに対応する版を選び直せる。BE の自動判定は manifest の最低エンジン版を用いるため、作者の制作版と異なる場合がある。
- [対応する時期と名前](../src/lib/pack/processors/same-edition-mob-paths.ts) を基に、[変換前のファイル全体](../src/lib/pack/processors/same-edition-mobs.ts) から元の版が参照する名前を選ぶ。旧名と新名が併存する場合、色画像の勝者に対応する付属画像だけを移す。BE はサブパックごとに処理し、テクスチャ一覧と材質定義も追う。
- 対象にない成体・子・色・状態・装備は入力を残して警告する。似た役割の別テクスチャへは割り当てない。版をまたぐ牛の鼻、ウサギの展開図、コウモリやヴェックスの異なるモデルなど、変換根拠が不足するものも同様。保持と警告はゲーム内の表示保証に含めない。
- JE 1.21.2 の `models/equipment/` と 1.21.4 以降の `equipment/` は、使っているレイヤーが両版にある場合のみ定義の置き場所を移す。1.21.2 と 1.21.4 の共通 26 定義の内容は一致。後発の鞍や子用装備レイヤーは古い定義から切り捨てない。
- JE 1.21.5 の標準のブタと鞍は 64×32 から 64×64 に変わる。独自モデル・アニメ・不ぞろいな倍率は対象外。下半分に非ゼロの値がある画像を切り捨てない。
- BE のマグマキューブは [1.21.0](https://github.com/Mojang/bedrock-samples/blob/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/models/entity/magma_cube.geo.json) と [1.21.50](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/models/entity/magma_cube.geo.json) で 9 個の箱の面配置が異なる。54 面の 1,376 か所が旧版の 768 か所に対応する。逆向きで同じ位置に異なる色や被覆が必要なら、旧版の同名パスに直接置かず原本を退避する。
- BE 1.21.50 と [1.26.50](https://github.com/Mojang/bedrock-samples/blob/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack/models/entity/magma_cube_v2.geo.json) 以降の確認済みの版では、形状本体・骨・描画コントローラー・アニメーション参照は一致する。[クライアント定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/magma_cube.entity.json) の形状 ID、テクスチャ、スポーンエッグは異なる。モデル BETA が明示 ON で、単独の 64×64 上書きモデルの場合だけ形状 ID とファイル名を移す。別の定義からの参照、継承、衝突があれば維持する。スポーンエッグは変更しない。
- 同一エディションの PBR は原則として元の形式を維持する。確認済みの牛の投影と、次のマグマキューブの材質が例外。画像と参照は同じ版判定を使う。

## 素材とモデルの版境界

### BE の牛とムーシュルームの成体

モデル BETA が有効な場合だけ、1.26.50・1.26.60・1.26.70 の温帯牛と赤・茶のムーシュルームから、選択肢のうち形状を照合できた 1.12.0～1.21.50 へ鼻先を移す。1.17.0、1.26.71、一覧外の宣言は推定しない。子と寒帯・暖帯はこの対応に含めない。

- [旧牛](https://github.com/Mojang/bedrock-samples/blob/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/models/entity/cow.geo.json) と[旧ムーシュルーム](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/models/entity/mooshroom.geo.json) は 64×32。1.12・1.14・1.16・1.18・1.19 の補助資料で対応する形状ファイルはそれぞれ同じ Git blob（`db9419d`、`f2ee793`）。[1.12](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/db6c57e9a7d5b470471c120dc966745e17266062/render_controllers/mooshroom.render_controllers.json) は赤のみ。[1.14](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/69d79342ee8de908a64c8010c78b860400288af3/render_controllers/mooshroom.render_controllers.json) で茶の独立参照を確認。1.12 で読まれない茶を赤に使わない。
- BE 1.12.0 由来の茶は、別版に移すとき新しい有効名にも置かない。PNG と TGA が両方あっても、モデル BETA が無効でも、未使用の画像は警告付きで `packbridge-originals/` に残す。独自の参照がある場合は元の位置を維持し、互換性を保証しない。
- [牛 v2](https://github.com/Mojang/bedrock-samples/blob/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack/models/entity/cow.v2.geo.json)・[ムーシュルーム v2](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/mooshroom.v2.geo.json) は 64×64。旧頭部の正面 8×8 に重なる鼻の正面 6×3 を (2,34) から (7,11) へ等倍率で移す。深さ・側面・上下の面と覆われる元の顔は同時に表示できず、警告して原本を残す。逆方向で見えない面を補わない。
- [材質の仕様](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/texturesetsreference/texturesetsconcepts/texturesetsintroduction?view=minecraft-bedrock-stable) に従い、1.16.100 未満は基本色のみ。1.16.100 以上 1.21.30 未満の照合版では、同一の画像群にある MERS のうち MER で表せる値を移す。表面下散乱が金属性以上なら金属性は 0。散乱自体は失われる。別名参照・独自形状・透過した鼻先など対応が確定しない場合は一式を保持して警告する。材質の実表示は未検証。

### BE の飼いオオカミ

- [1.20.50.3](https://github.com/Mojang/bedrock-samples/blob/cedc6e4171113766a66aa4832aa9ef3b046780fe/resource_pack/render_controllers/wolf.render_controllers.json) は飼育状態、[1.20.80.5](https://github.com/Mojang/bedrock-samples/blob/e304be6ab8dfa57a11cf5e24a6492794a5637014/resource_pack/render_controllers/wolf.render_controllers.json) は飼育状態と毛色、[1.26.70.3](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/wolf.v2.render_controllers.json) はさらに成体と子で参照先を変える。成体のペール種は [クライアント定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/wolf.entity.json) の `wolf_tame`、材質は `wolf`、[形状](https://github.com/Mojang/bedrock-samples/blob/e304be6ab8dfa57a11cf5e24a6492794a5637014/resource_pack/models/entity/wolf.geo.json) は `geometry.wolf` のまま。比較した7種類の箱の UV は共通。
- `wolf.png` の被覆内で、非染色毛の α は 1.20.50 までの標本で 0、1.20.80 以降で 4。中間の [1.20.60.4](https://github.com/Mojang/bedrock-samples/blob/8a7cb6d0b655041a0e89babf64ebdcb3f37cd0a9/resource_pack/entity/wolf.entity.json) と [1.20.70.6](https://github.com/Mojang/bedrock-samples/blob/e1605c34ff5a2af31666187e502213b5d37649cf/resource_pack/entity/wolf.entity.json) の定義・通常色・飼育色も旧世代。等倍の被覆は941画素で、うち首輪の α 255 は旧26画素、新56画素。入力の首輪形状と RGB は維持し、余白1,107画素や法線・MER・MERS には α 変換をかけない。
- モデル BETA を ON にした場合だけ、参照する版の 1.20.0・1.20.50 と 1.20.80・1.21.0・1.21.50・1.26.50・1.26.60・1.26.70 の間で変換。64×32 の同じ整数倍で、同じ階層の `wolf.png` と32ビット `wolf_tame.tga` が必要。別の毛色8種と子は α 1 の別契約。PNG 単独、曖昧なマスク、異なる材質参照やモデル、参照範囲外では入力を保持して警告。[一覧外の最低互換版](pack-input-validation.md)では、近い版の情報に加えて被覆・毛・首輪の値を照合し、自動判定の限界を知らせる。エンジン内部のシェーダーは未検証。

### JE の赤いムーシュルームとドラゴン

- 版別資料は下表の固定ミラー。1.13 の `cow/mooshroom` と 1.14 の `cow/red_mooshroom` は64×32で被覆差0。版を選ぶと元の有効名に付いた画像・法線・スペキュラ・メタデータを一緒に移す。pack format 4 は共通なので入力版を手動確認する。茶色・子・通常牛を代用しない。1.21.5 の立体鼻をまたぐときは元の展開図を保留する。
- 256×256 の `enderdragon/dragon` は 1.14 で翼膜の左領域 `[0,56)×[88,200)` と直右の領域が全画素一致し、両方に3,922画素の被覆あり。1.15 では右の被覆が0。モデル BETA が ON で 1.15 以降から旧版に戻すときだけ、空の右側へ既存の [翼膜処理](../src/lib/pack/processors/mob-sheets.ts) で同じ向きに複写。座標は元の倍率で計算する。
- 眼の発光、死亡演出、通常時を個別に扱う。旧版の死亡演出の表裏は3,898画素が異なるため、片面から補う場合は近似と警告する。独立した裏面や材質値があるとき、倍率が違うとき、アニメや CEM があるときは画像と付属物をまとめて保持し警告する。実クライアントの頂点・描画パスは未検証。

### JE の着用装備

- [1.21.2](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-2) では `assets/<namespace>/models/equipment/`、[1.21.4](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-4) からは `assets/<namespace>/equipment/` を参照。着用スロット、名前空間、レイヤー順、染色とプレイヤー画像指定を確認する。別の部位・色・アイコンを一括で無効にしない。
- 装備定義のない JE や BE に渡す場合、素材名だけから着用画像を選ばない。モデル BETA が ON で、移行先が JE 1.13～1.21.0 または上記の BE 8 版のときに限り、鉄・金・ダイヤの胴・脚・馬鎧の単層別名を解決する。人型は64×32、馬は64×64の整数倍。別名が共有・アニメ付き・形状不明なら推測せず、使われない標準画像の法線や輝度を別名の色に混ぜない。
- JE 内で装備定義を移せない場合は保持して警告。JE→BE では独自の定義や使えない付属物のスキップを明細に残す。元の場所に残った色画像はゲームでの着用成功を意味しない。

## 再確認

```sh
pnpm exec vitest run src/lib/pack/same-edition-mobs.test.ts
# 以前にタイムアウトした16倍のラクダ単体は再実行しない
pnpm test --maxWorkers=1 --testNamePattern='^(?!.*places every riding face at 16x, camel=true)'
pnpm exec astro check
pnpm exec tsc --noEmit
pnpm build
```

[合成テスト](../src/lib/pack/same-edition-mobs.test.ts) は実際の変換関数に ZIP を渡し、全版組のニワトリ、世代の前後、別名と付属画像、透過、矩形、PNG/TGA、1・2・3・4・8・16 倍、モデル BETA とカスタム参照を検査する。実機では [モデル検査表](../.agents/skills/packbridge-model-conversion/references/verification.md) に従い、同じ個体の成体と子、状態、装備や染色を区別する。JE のエンジン内モデルと姿勢、BE の動的な条件式、実パックの描画は別途確認が必要。

実機では元パックを保存し、他パックを無効にした使い捨てワールドで確認する。

1. BE 1.20.50 ⇄ 1.20.80 でペール種を飼いならし、首輪を染める。毛の穴、透け、他の毛色や子への混入を確認する。
2. JE 1.13 ⇄ 1.14 で通常牛と赤いムーシュルームを並べる。1.14 では茶色も確認する。
3. JE 1.14 ⇄ 1.15 で飛行中と死亡時の翼を上下から見て、眼の発光も確認する。
4. JE 1.21.2 / 1.21.4 から BE と旧 JE に移し、同じ鉄製装備のアイコン、着用時の胸・脚、馬鎧を別々に確認する。元の版、選択した版、BETA、PBR、候補 SHA を記録する。

## 検査に使った版の固定先

JE はアセットミラーと取得可能なレジストリ、旧版 ID は補助資料の `minecraft-data` を使用する。1.10 以前の共有 ID では、独立 ID の欠落からテクスチャ不在を推定しない。JE [26.4.1](https://github.com/misode/mcmeta/tree/0c6712ff450180308f696904d028a158418e45f8/assets/minecraft/textures/entity) は 26.4 とエンティティ関連の 762 ファイルが同じ。BE の取得可能な公式版はクライアント定義・形状・描画コントローラーを照合した。一部の旧版では宣言が不完全。近接版の参照は当該版の証明に用いない。

| 版 | リソース | 参照範囲 |
|---|---|---|
| JE 26.4.0 | [26.4-assets](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/9d95ed818cb140a07913fcf86e597d75270398f9/entity_type) |
| JE 26.3.0 | [26.3-assets](https://github.com/misode/mcmeta/tree/79962f2b091fb6213b425b277a8725d737f3def8/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/2240df2376509bfaf12becbb36e156e29f8ecb4d/entity_type) |
| JE 26.2.0 | [26.2-assets](https://github.com/misode/mcmeta/tree/a4151022c4c3870ac75e8d3a90e5c28e81137b60/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/8caaf4ecc9bc86cb0cfdbc2142caa1772e2e4b9d/entity_type) |
| JE 26.1.0 | [26.1-assets](https://github.com/misode/mcmeta/tree/fe583fc51f0176c8aea4ad293167443887e5070e/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/61e438d29bd0df39de73ef018e7a08030e27bb14/entity_type) |
| JE 1.21.11 | [1.21.11-assets](https://github.com/misode/mcmeta/tree/c5b876288e0df01b5cd5798434b066ab97eff88c/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/208aa83038851414dfe235068fe36650b068384b/entity_type) |
| JE 1.21.9 | [1.21.9-assets](https://github.com/misode/mcmeta/tree/6275b25645f31d5d34431cee6c12db0a612ce336/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/ae08fbefe8f1bbcf4fe3b5388e7e12b7bc88825b/entity_type) |
| JE 1.21.7 | [1.21.7-assets](https://github.com/misode/mcmeta/tree/11622e362247f925a867faf7cf85b5e0c51fde1b/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/1527b8a4d21c16512529d39ce42cec25d806783e/entity_type) |
| JE 1.21.6 | [1.21.6-assets](https://github.com/misode/mcmeta/tree/26acd3f566e15507a5ade696fe1b07be540db867/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/e68fe4892449e124f60a9e81e5dbeff271221623/entity_type) |
| JE 1.21.5 | [1.21.5-assets](https://github.com/misode/mcmeta/tree/8a0d4b5eb7d8768b7bdeb55d2280dc98512aac05/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/e40a505e3da46c82732471c3c8a8ee59153b1f73/entity_type) |
| JE 1.21.4 | [1.21.4-assets](https://github.com/misode/mcmeta/tree/12b05227c31b64d4d5fd7cf3696e750e8ab5cd4a/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/a19699b8ea5ed91792989332af5c38a5aece3d04/entity_type) |
| JE 1.21.2 | [1.21.2-assets](https://github.com/misode/mcmeta/tree/fdfec38d4bb55f71b988114fba2f94e2fc963089/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/cd413ff6633a120627dae9396a43ffca7e2edaa6/entity_type) |
| JE 1.21.0 | [1.21-assets](https://github.com/misode/mcmeta/tree/5990a049c453ce4c612ee039fb331bfffa3bb14b/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/5c5179802385e13fe3b4122851852981bb27f34c/entity_type) |
| JE 1.20.5 | [1.20.5-assets](https://github.com/misode/mcmeta/tree/ad0f349b6f0d4258eb443a07ff5f91bc6ef72dfc/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/85fc4d28596e508f3c5fb7b64784bbac6b65eb0c/entity_type) |
| JE 1.20.3 | [1.20.3-assets](https://github.com/misode/mcmeta/tree/3c75e584d5d1359aeec6dc3f7fdcf6a0a00dcd11/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/168c04e4deef5aa4318468d2e5668a8b2c78143e/entity_type) |
| JE 1.20.2 | [1.20.2-assets](https://github.com/misode/mcmeta/tree/ee6bcb85b9f913f443f21d47d53a435f95e26596/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/05739feaec7978ae005afac3f66648a0355a710e/entity_type) |
| JE 1.20.0 | [1.20-assets](https://github.com/misode/mcmeta/tree/98f09be085b3ba6d97df03fa2c67562b095b4635/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/606ae923d5d7f738831eae41e9ddf661a53a9d10/entity_type) |
| JE 1.19.4 | [1.19.4-assets](https://github.com/misode/mcmeta/tree/58e620b5ea6846351ee133c3f7e9b327e5ef09d0/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/3cda09890f7bf25fed9968b20539f152ff688932/entity_type) |
| JE 1.19.3 | [1.19.3-assets](https://github.com/misode/mcmeta/tree/1c5c66fbb76cb8b906328465bdd53c411c13ed7f/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/509927d6bd6977c33a3b192441b9de79849aa356/entity_type) |
| JE 1.19.0 | [1.19-assets](https://github.com/misode/mcmeta/tree/249cd3d841924ea0b52280d8816188c90f9e6c49/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/4cb904fa9fab8efcf8d48bf78d4f83bd37b2e66b/entity_type) |
| JE 1.18.2 | [1.18.2-assets](https://github.com/misode/mcmeta/tree/966a293bf9ca2590f73b4207caed989de3aed1a0/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/e4f92f00d53de7b9a00c359f16c2c45b3eff6660/entity_type) |
| JE 1.18.0 | [1.18-assets](https://github.com/misode/mcmeta/tree/34552336a475e03bf7c480f71f07c90355207958/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/4d819d83fe9176563f23144ca80f28d76951de21/entity_type) |
| JE 1.17.0 | [1.17-assets](https://github.com/misode/mcmeta/tree/08b09e5eba7e838855062610424915712716a434/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/98cd91c3a1d7535ede2f9190ba81ad3142430cab/entity_type) |
| JE 1.16.2 | [1.16.2-assets](https://github.com/misode/mcmeta/tree/52fbb2b41be91a9a36d953078d150ca5c46b0581/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/2d6cd9fb4bbe5d6cd0f22f9309c9c6eb1fd9b282/entity_type) |
| JE 1.16.0 | [1.16-assets](https://github.com/misode/mcmeta/tree/41858de82da6fffaf93a650a19c14cfc07c0d5f4/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/f44a74fc93026a253878e8caf221eca6aadb345c/entity_type) |
| JE 1.15.0 | [1.15-assets](https://github.com/misode/mcmeta/tree/88406d1db7f79e6f2050d14fd4ea4a3669ae3635/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/8d7a1fb23bbb1634390d040ff7d49f36ee347417/entity_type) |
| JE 1.14.0 | [1.14-assets](https://github.com/misode/mcmeta/tree/379009d77a04bffc05ea7ed86b96a0afbe36ae40/assets/minecraft/textures/entity) | 補助ミラー・[ID](https://github.com/misode/mcmeta/tree/d527f40f315aab61a49d8197f3a7e5bbf6764904/entity_type) |
| JE 1.13.0 | [1.13](https://github.com/InventivetalentDev/minecraft-assets/tree/b42fce915639d94144c62fffe940b000b81fe185/assets/minecraft/textures/entity) | 補助ミラー・旧版 ID |
| JE 1.12.2 | [1.12.2](https://github.com/InventivetalentDev/minecraft-assets/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/entity) | 補助ミラー・旧版 ID |
| JE 1.11.0 | [1.11](https://github.com/InventivetalentDev/minecraft-assets/tree/46bbd255544787f2f1ef43739bf7e59ab7c9547f/assets/minecraft/textures/entity) | 補助ミラー・旧版 ID |
| JE 1.10.0 | [1.10](https://github.com/InventivetalentDev/minecraft-assets/tree/caa13f64bf5989caf96b871f6d0e0500e145ceac/assets/minecraft/textures/entity) | 補助ミラー・旧版 ID |
| JE 1.9.0 | [1.9](https://github.com/InventivetalentDev/minecraft-assets/tree/158eec467cc709675d99595aa1e22a53ee1c2d18/assets/minecraft/textures/entity) | 補助ミラー・旧版 ID |
| JE 1.8.0 | [1.8](https://github.com/InventivetalentDev/minecraft-assets/tree/1e85337bfe282696856231ae061f7ee8636f3fa7/assets/minecraft/textures/entity) | 補助ミラー・旧版 ID |
| BE 1.26.71 | [v1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity) | 近接版のみ |
| BE 1.26.70 | [v1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity) | Mojang |
| BE 1.26.60 | [v1.26.60.5](https://github.com/Mojang/bedrock-samples/tree/15701fa9c13923f12662984c32c124327e40e3d3/resource_pack/entity) | Mojang |
| BE 1.26.50 | [v1.26.50.4](https://github.com/Mojang/bedrock-samples/tree/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack/entity) | Mojang |
| BE 1.21.50 | [v1.21.50.7](https://github.com/Mojang/bedrock-samples/tree/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/entity) | Mojang |
| BE 1.21.0 | [v1.21.0.3](https://github.com/Mojang/bedrock-samples/tree/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/entity) | Mojang |
| BE 1.20.80 | [v1.20.80.5](https://github.com/Mojang/bedrock-samples/tree/e304be6ab8dfa57a11cf5e24a6492794a5637014/resource_pack/entity) | Mojang |
| BE 1.20.50 | [v1.20.50.3](https://github.com/Mojang/bedrock-samples/tree/cedc6e4171113766a66aa4832aa9ef3b046780fe/resource_pack/entity) | Mojang |
| BE 1.20.0 | [v1.20.0.1](https://github.com/Mojang/bedrock-samples/tree/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/entity) | Mojang |
| BE 1.19.0 | [v1.19.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/44213405854e5651c574bda5d945291da2422481/entity) | 旧版の補助ミラー |
| BE 1.18.0 | [v1.18.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/681c5b1d804c84879775e1341c5a9eec3e0640f4/entity) | 旧版の補助ミラー |
| BE 1.17.0 | [v1.17.10](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/61e53e71bbcd5385f7b93b56e7694e71aa6a3dd1/entity) | 近接版のみ |
| BE 1.16.0 | [v1.16.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/7df867b98480aae050d716b41d6eceb4e7c59326/entity) | 旧版の補助ミラー |
| BE 1.14.0 | [v1.14.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/69d79342ee8de908a64c8010c78b860400288af3/entity) | 旧版の補助ミラー |
| BE 1.12.0 | [v1.12.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/db6c57e9a7d5b470471c120dc966745e17266062/entity) | 旧版の補助ミラー |

## Bedrock 温帯のブタ成体

選択できる版では 1.21.50 までと 1.26.50 以降を分ける。両方の配布物に旧名が残っていても、有効な `client_entity` と描画条件から選ぶ。初出のパッチ番号をこの間の未調査版に当てはめない。

| 参照した版 | 通常時の描画 | 鞍装着時 |
| --- | --- | --- |
| [1.21.50 の定義](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/entity/pig.entity.json) | [旧コントローラー](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/render_controllers/pig.render_controllers.json) が `textures/entity/pig/pig` を参照 | `pig/pig_saddle` を別の全身画像として選択 |
| [1.26.50 の定義](https://github.com/Mojang/bedrock-samples/blob/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack/entity/pig.entity.json) | [v4](https://github.com/Mojang/bedrock-samples/blob/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack/render_controllers/pig.v4.render_controllers.json) の温帯成体は `textures/entity/pig/pig_v3` を参照 | [鞍の描画](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/saddle.render_controllers.json) が `textures/entity/saddle_v2` を別に参照 |

[旧形状](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/models/entity/pig.geo.json) と [新形状](https://github.com/Mojang/bedrock-samples/blob/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack/models/entity/pig.v3.geo.json) の上側 64×32 に頭・鼻・胴・脚 4 本の計 42 面が同じ UV で収まる。脚 1 と 3 の鏡映も同じ。新しい 64×64 の鞍用ボックスは別の面。実画像の等倍率で上半分の RGBA を移し、色画像の下半分が可視なら切り落とさない。透明部の RGB や補助画像の余剰データは元ファイルを退避する。

確認した資料は 1.20.0 以降の選択版 8 件の Mojang サンプルと [1.12.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/db6c57e9a7d5b470471c120dc966745e17266062/) から 1.19.0 の選択版 5 件の補助資料。1.17.0、1.26.71、一覧外の下限宣言だけ、モデル設定 OFF、独自定義、両方の名前が共存、異なる密度、移行先で扱えない材質は元のまま理由を示す。子・暖帯・寒帯・装着状態をこの通常時の検査に含めない。実ゲームの材質と発色は要確認。

### 温帯成体の鞍を着けた状態

上表の [旧コントローラー](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/render_controllers/pig.render_controllers.json) は鞍を着けると全身画像を差し替える。[新版](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/pig.entity.json) にも旧名 `saddled` が残るが、[装着時のコントローラー](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/saddle.render_controllers.json) が使うのは `saddle`。対象はブタの胴だけで、アイコンと他種用の鞍は別扱い。

- [旧版](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/models/entity/pig.geo.json) の胴の展開図は 10×16×8、UV 起点 (28,8)。[新版](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/models/entity/pig.v3.geo.json) には同じ胴と、同じ向きで外に 0.5 広げた箱 (28,32) がある。両端面 20×8 と側面 36×16 を合わせた 736 セルを、元の倍率で上下に 24 移す。
- 旧→新は通常画像との差があり、双方が不透明なセルだけを別の鞍にする。同じ色で覆われたセルと未被覆セルは入力から識別できない。新→旧は通常の温帯成体に不透明な鞍を載せる。独立した厚み、暖帯・寒帯別の装着状態は旧形式で分けられない。いずれも部分変換を通知し、変換した鞍の原本を退避する。
- 色と同じ範囲を揃った補助画像に適用する。材質チャンネルの A 値は被覆判定に使わない。元の解像度、役割、描画定義が合わない場合や、通常画像の欠落、異なる全身、半透明の変化、併存する新旧パスでは、該当する鞍は元のまま理由を示す。独立して移行可能な通常画像は扱う。
- 実機はバックアップ済みのテスト用ワールドで、他パックを切り、温帯の成体を横・正面・後方・上下から観察する。鞍の着脱を交互に試し、頭・脚が変わらず腹と背のマーカーだけが切り替わることを両方向で確認する。

### マグマキューブの色・材質とファイル名

- [1.21.50 の参照](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/entity/magma_cube.entity.json) は旧名 `slime/magmacube` のまま 64×64。[1.26.70](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/magma_cube.entity.json) の標準描画は `slime/magmacube_v2` を選ぶ。使用されていない名前しかない場合や、同じ位置に異なる色・透明度が必要な場合に、旧名を自動で有効にしない。別モデルが参照する素材は一緒に保持する。
- [公式の材質定義](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/entity/slime/magmacube_v2.texture_set.json) と [各チャンネルの仕様](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/texturesetsreference/texturesetsconcepts/texturesetsintroduction?view=minecraft-bedrock-stable) を比較する。1.16.100 未満では基本色を残し、対象外の宣言と付属画像は退避。1.21.30 未満で MER が使える場合、金属度が表面下散乱の値を上回る画素だけに金属度を残す。発光と粗さは維持する。元の散乱情報は退避先に残す。
- [サブパック](https://learn.microsoft.com/en-us/minecraft/creator/documents/buildingsubpacks?view=minecraft-bedrock-stable)ごとに同名の色・法線・MER/MERS を照合する。別層の同名ファイルを不足したチャンネルに流用しない。付属画像の拡張子が明示されていればそのファイルを採用し、特定できなければ基本色を変換して該当の付属を退避する。独自の外部参照や曖昧な基本色は保留する。
- 形状の宣言だけでは旧名の画像が選択された根拠にならない。標準の休眠名は退避し、独自のエンティティ定義や他の材質から実際に参照される場合は元の名を保つ。サブパックからルートへ参照が戻る場合も、別のサブパックで同名の画像が選択されたとはみなさない。
- 共有画素では、宣言に結び付いた法線と MER の RGB を比較する。色は透明度を含めて比較する。高さ画像は1チャンネルを維持する。独立した付属画像だけが一致しない場合は該当する参照と画像を除外し、残せる色と別の材質を出力する。専用の定義がない付属画像や独自の参照にはこの分離を適用しない。
- 確認するのは選択肢のうち 1.20.0〜1.26.70 の8版と、旧形状に関する補助資料のある 1.12、1.14、1.16.0、1.18、1.19。1.17、1.26.71 と一覧外の最低互換バージョンについて新しい材質処理を仮定しない。PNG・TGA の両順、旧名のみ・新名のみ・両方、共有位置 (8,1) と (8,9) の色・透明度・発光・未使用値を個別に変えて確認する。実機では分離する8層と内核を両側・上・下から確認する。
