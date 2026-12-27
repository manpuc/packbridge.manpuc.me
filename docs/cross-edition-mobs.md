# クロスエディションのモブ変換検査

リポジトリ直下で実行する。左は JE の版 ID、右は BE の版 ID。省略すると両方向の全組み合わせを実行する。

```sh
node scripts/audit-cross-edition-mobs.mjs 26.4.0 1.26.70
node scripts/audit-cross-edition-mobs.mjs > /tmp/mob-matrix.tsv
pnpm exec vitest run src/lib/pack/cross-edition-mobs.test.ts
```

各版の実際の `convertBuffer` に座標色だけで作った ZIP を渡す。画像の拡張子・寸法、変換先の版メタデータ、BE のソート済み `textures_list.json` と実ファイルの一致、エラー数を検査する。メタデータ・一覧の不一致または変換エラーで終了コードが 1 になる。各版ペアの未対応箇所は `roles` で区別する。

## 読み方

[scripts/cross-edition-mob-slots.tsv](../scripts/cross-edition-mob-slots.tsv) の見出しを除く各行が `roles` の左から 1 文字に対応する。テスト専用の参照表であり、実行時の対応表からは生成しない。範囲は下記の固定資料がある選択版を両端込みで示す。パスの起点は JE `assets/minecraft/textures/entity/`、BE `textures/entity/`。同じ馬鎧などを複数種が使用する。基本の89種と片版専用の4種を区別し、行数や一致した画像数をモブ数として数えない。

|記号|判定|
|---|---|
|`=`|期待パス、拡張子、基準寸法が出力 ZIP で一致|
|`E`|同じ名前で拡張子が異なる|
|`M`|鞍・首輪用の座標色が、指定した検査点に存在しない|
|`R`|ガストの64×32基準のUVで入力の画素密度を維持。変換先の標準画像と寸法が異なるので、一致数には含めない|
|`D`|期待パスはあるが寸法が異なる、または読めない|
|`S`|期待パスがなく、入力にスキップ記録あり|
|`X`|期待パスを確認できない|
|`V`|入力側だけに登録。変換報告でスキップを確認|
|`O`|入力側だけに登録されているが、同一ファイルを他の役割で使用|
|`>` / `<`|参照表で入力側だけに登録されスキップ未確認 / 出力側だけに登録|
|`-`|この組み合わせに対応する参照が両側ともない|
|`+`|レイヤー合成用の追加入力。単独の対応数には含めない|

`indexed` は下記の BE 固定公式サンプルと JE アセット索引、`legacy` は旧 JE の補助資料。`proxy` は BE 1.26.71 に 1.26.70、1.12.0〜1.19.0 に 1.20.0 の合成パスを流す処理検査であり、その版の正規パスは未確認。未収録の役割、条件分岐、独自モデル、全ての成体・子・装備・発光や UV の保証には使えない。JE giant は zombie と画像を共有する。JE illusioner、BE agent と npc は対になる通常の相手識別子を確定していない。テストはゲームを起動しない。

BE 1.20.0・1.20.50 のシロクマ、スノウゴーレム、アイアンゴーレム、エンダードラゴン、ウィザーは、公式サンプルのクライアント定義にスポーンエッグ以外の描画情報が不足している。1.20.50 のコウモリもコントローラーの裏付けがない。これらの `>` は描画先未確認として扱う。JE 1.13 以前の `cat` 3色は当時の飼いならしたヤマネコ用で、別のネコ種を加算しない。

## 判定の境界

- 画面は保存値がなければモデル BETA が ON。手動 OFF は保持。Worker と直接 API の指定なしは OFF のまま。JE 32 選択肢と BE 15 選択肢の 480 組を両方向で実行する。26.4 と 26.4.1 は pack 104 の同じ選択肢。BE の固定サンプルがある 8 版は 512 方向、残る 7 版は代替入力の 448 方向。後者への新しい UV 適用は行わない。
- 現行の 89 共通種には重複する参照も含めて 498 役割を置く。たとえば同じ革馬鎧を馬とゾンビ馬が使う。全役割の一覧を網羅したという意味ではない。片版専用の 4 種、BE 特有の 10 役割、合成用の 14 補助画像は別枠。旧版の欠落や版限定の役割は該当版の分母から外す。
- この表の `=` は ZIP 内の検査。色、透過、合成時の欠損、UV の左右や各面の向きは個別のテストを確認する。たとえば合成入力のドラウンドは二値アルファ。公式 TGA には非二値もあり、未確定の材質は警告してスキップする。
- 成体ドラウンドに PBR が付いていても、JE の内外 2 枚、BE の TGA は色の UV 変換を優先し、対応を確定できない付属マップは警告して除外する。従来の単独 PNG と PBR だけの組み合わせは JE 26.4 ↔ BE 1.26.70 以外で旧経路を維持し、内外の UV を再配置しない旨を警告する。
- クモの目、オオカミとネコの首輪、ウマやストライダーの鞍は複数の本体が同じ Java ファイルを使う。逆変換で内容が競合したときは本体を残して警告し、共有マスクを出力しない。覆われた色は復元できない。ドラゴンの独立した目のマスクを BE の本体から逆算しない。
- Java の革馬鎧に固定色の別レイヤーがあるのは pack 75 以降。旧版で固定色を保持できないときは警告してスキップする。BE の低い非ゼロ値 2・3・4 は固定色として区別し、出力は 3 に統一する。この近似は実機での確認が必要。
- パス検証を通っても、個別モデルの表示、装備、発光、染色、PBR、独自モデルの動作を保証しない。ゲーム内確認は元のワールドをバックアップし、使い捨てワールドで実施する。元のパックを無効化し、変換後だけを適用して両方向で成体・子・装備・状態を撮り比べる。

- 旧世代のウサギ、馬系、職業と本体が一体の旧村人、口元の面が異なるウシ等は、不整合のある組合せを警告付きで除外する。BE の旧オオカミは通常の体色がアルファ 0 になるため、輪郭は同じ解像度の通常画像で確認する。
- 旧マグマキューブで共有される面に異なる画素を書き込む必要がある場合は除外する。逆方向では同じ面の画素を個別の割り当て先に展開する。旧ガストの発光には24テクセル分の指定領域を使用する。ブタの鞍は独立したシートと本体に合成済みのシートを分けて処理する。

- 馬系とラクダ系の鞍、ネコの首輪、ストライダーの鞍は同じ出力パスに別の役割が含まれるため、検査点で RGBA も確認する。全画素の照合は各機能の合成テストで行う。
- BE 1.26 系の攻撃中ガストは同じパスに PNG と TGA がある。JE と可視範囲が一致する PNG で表を作成した。旧 BE のヤマネコは描画側が 3 色の追加候補を持つが、対応する状態を行動定義から確定できない。これらの別候補は未検証。

## 独立照合した代表的な根拠

|処理|照合した資料・条件|
|---|---|
|マグマキューブ|BE の `geometry.lavaslime` と `geometry.magma_cube_v2`。8 枚の薄い箱と中心の 4×4×4 の箱で、面位置とアルファ符号が異なる|
|発光|BE の `controller.render.spider` と `controller.render.enderman`。目の位置はそれぞれ 20、6 テクセル。ファントムは 4 テクセル。色から範囲を推定しない|
|羊|成体の `geometry.sheep.v1.8` と `geometry.sheep.sheared.v1.8`、子の `geometry.sheep.baby` を区別。子は JE の矩形 2 枚から BE の正方形 1 枚へ。2 枚で同じ面の色が食い違う場合は合成しない|
|子ドラウンド|BE の `controller.render.zombie.v2` と `geometry.zombie.baby`。頭 2 個と胴・手足で重複を除いた 684 テクセルを検査。胴と手足は可視色だけを転送する|
|ドラゴン|BE の `geometry.dragon` は翼膜の表裏を別々に参照。JE 1.15 から片側に集約。BE の通常時の裏面で同じ向きの表面と 3,922 可視テクセルが一致。死亡演出のランダムな透過分布の完全再現は未確認|
|ウマ・ラクダ系の鞍|BE の geometry.horse.v3 等の鞍の面 924 テクセル、ラクダは 4,144 テクセル。体の面との交差は 0。JE 1.21.5 から独立した鞍の画像、ハスクラクダは 1.21.11 から。毛色間で共有する鞍が一致しないときは警告する|
|ネコ|飼いネコ用 TGA の毛のアルファは成体 4、子 1、首輪は 255。通常の皮毛と飼育状態を別に扱い、異なる首輪を一枚に集約しない|
|ストライダー|温暖時・低温時それぞれ通常と鞍付きの画像を比較する。胴の面に載る不透明な別画像だけを合成する。JE の標準鞍にある半透明画素、温度間の差を一意に復元できないときは本体を残して警告する|
|ウィザー|白い防具は JE 全選択版で可視画素とアルファが一致。透明部分の RGB は保持する。青い別画像は対象外|
|革馬鎧|BE の `controller.render.horse.v4` の装備レイヤー、JE の [1.21.11 の装備定義](https://github.com/misode/mcmeta/blob/c5b876288e0df01b5cd5798434b066ab97eff88c/assets/minecraft/equipment/leather.json) と [26.4 の装備定義](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/equipment/leather.json)|

## 成体馬の鞍を両版で照合する

BE 1.18.0・1.19.0 では、JE 1.21.5〜26.4 の標準馬7毛色だけを追加で合成・分離する。BE の同名の `textures/entity/saddle.png` に出力しても馬の鞍には使われない。モデル BETA が ON のときは、JE の `entity/equipment/horse_saddle/saddle.png` と BE の各 `entity/horse2/horse_*.png` の該当面を対応させる。鞍なしの入力で他の馬から色を補わない。

- [BE 1.20.0.1 の馬定義](https://github.com/Mojang/bedrock-samples/blob/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/entity/horse_v3.entity.json#L4-L30)は最低版 1.17.10。描画材質は `horse_leather_armor`。[制御器](https://github.com/Mojang/bedrock-samples/blob/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/render_controllers/horse_v3.render_controllers.json#L4-L49)は毛色別の本体を参照し、鞍と頭絡は装着中、手綱はさらに騎乗中に表示する。[箱の UV](https://github.com/Mojang/bedrock-samples/blob/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/models/entity/horse_v3.geo.json#L285-L298) を展開すると64×64のうち鞍522、頭絡とはみ306、手綱96の計924テクセル。体の参照2,600テクセルとは重ならない。
- [1.18.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/681c5b1d804c84879775e1341c5a9eec3e0640f4) と [1.19.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/tree/44213405854e5651c574bda5d945291da2422481) の補助索引で、上記3定義と7毛色の Git blob が公式 1.20.0.1 と一致する。JE 側は9選択版で同じ鞍の登録ハッシュ `ad5809e1be18341143f81a88956409b475ba9900` を確認。正本 JAR の描画と実機の材質は未確認。
- 既存の全種検査の `proxy` と区別し、`pnpm exec vitest run src/lib/pack/cross-edition-mobs.test.ts -t 'horse tack|keeps the horse_v2|never resolves conflicting riding|uses the same riding faces'` で個別に検査する。共有先の異なる色、PBR、PNG/TGA の競合、モデル OFF・未指定、一覧外版、独自モデルを対照にする。幼体・別種・他の旧 BE はこの根拠から推定しない。

### BE 1.12.0・1.14.0・1.16.0 の馬具

対象は JE 1.21.5〜26.4 の標準馬7毛色と `horse2/horse_*.png`。モデル ON の場合だけ、色と対応する PBR で同じ領域を合成・分離する。

- [定義の選択規則](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/entityreference/examples/cliententitydocumentation/cliententitydocumentationintroduction?view=minecraft-bedrock-stable) に沿って旧版の [horse](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/7df867b98480aae050d716b41d6eceb4e7c59326/entity/horse.entity.json) と [horse_v2](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/7df867b98480aae050d716b41d6eceb4e7c59326/entity/horse_v2.entity.json) を区別する。3版の補助資料は同じ v2 定義・7つの毛色名・[鞍用の材質指定](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/7df867b98480aae050d716b41d6eceb4e7c59326/render_controllers/horse.render_controllers.json) を持つ。旧 `horse/` の 128×128 は合成元にしない。
- [1.12.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/db6c57e9a7d5b470471c120dc966745e17266062/models/entity/horse_v2.geo.json) と [1.14.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/69d79342ee8de908a64c8010c78b860400288af3/models/entity/horse_v2.geo.json)・[1.16.0](https://github.com/YozakuraStudios/MCBVanillaResourcePack/blob/7df867b98480aae050d716b41d6eceb4e7c59326/models/entity/horse_v2.geo.json) の各箱を、公式 1.20.0.1 に残る [v2](https://github.com/Mojang/bedrock-samples/blob/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/models/entity/horse_v2.geo.json) と [v3](https://github.com/Mojang/bedrock-samples/blob/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/models/entity/horse_v3.geo.json) で照合した。鞍522、頭絡とはみ306、手綱96の論理画素はすべて一致する。立体の基点や階層は異なるので UV だけを共用する。
- 公式の [v2 制御器](https://github.com/Mojang/bedrock-samples/blob/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack/render_controllers/horse_v1_and_v2.render_controllers.json) は鞍を装着時、手綱を装着かつ騎乗時に表示する。旧3版は制御器との結合や表示条件が明示されないため、変換した馬体ごとにその旨を警告する。旧版の実機確認では装着前・装着後・騎乗・降車・鎧と併用を別々に見る。1.17.0、一覧外の最低版、子馬、独自制御器は推定対象にしない。

## 参照版

BE の client entity で対象版以下の最大の `min_engine_version` を選び、render controller の texture 配列から参照される画像と geometry を照合した。動的な分岐は候補に含める。古いサンプルで本体が省略されたモデルは空欄。JE ではクライアント実行コードの代わりに公開のアセット索引を補助にした。色の一致と面の向きの証明は別に扱う。

- [Mojang / bedrock-samples](https://github.com/Mojang/bedrock-samples)　[v1.20.0.1](https://github.com/Mojang/bedrock-samples/tree/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack)、[v1.20.50.3](https://github.com/Mojang/bedrock-samples/tree/cedc6e4171113766a66aa4832aa9ef3b046780fe/resource_pack)、[v1.20.80.5](https://github.com/Mojang/bedrock-samples/tree/e304be6ab8dfa57a11cf5e24a6492794a5637014/resource_pack)、[v1.21.0.3](https://github.com/Mojang/bedrock-samples/tree/c989e80c35508d658eb4a11932a04382feee4217/resource_pack)、[v1.21.50.7](https://github.com/Mojang/bedrock-samples/tree/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack)、[v1.26.50.4](https://github.com/Mojang/bedrock-samples/tree/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack)、[v1.26.60.5](https://github.com/Mojang/bedrock-samples/tree/15701fa9c13923f12662984c32c124327e40e3d3/resource_pack)、[v1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack)
- [misode / mcmeta](https://github.com/misode/mcmeta)　[1.14](https://github.com/misode/mcmeta/tree/379009d77a04bffc05ea7ed86b96a0afbe36ae40/assets/minecraft/textures/entity)、[1.15](https://github.com/misode/mcmeta/tree/88406d1db7f79e6f2050d14fd4ea4a3669ae3635/assets/minecraft/textures/entity)、[1.16](https://github.com/misode/mcmeta/tree/41858de82da6fffaf93a650a19c14cfc07c0d5f4/assets/minecraft/textures/entity)、[1.16.2](https://github.com/misode/mcmeta/tree/52fbb2b41be91a9a36d953078d150ca5c46b0581/assets/minecraft/textures/entity)、[1.17](https://github.com/misode/mcmeta/tree/08b09e5eba7e838855062610424915712716a434/assets/minecraft/textures/entity)、[1.18](https://github.com/misode/mcmeta/tree/34552336a475e03bf7c480f71f07c90355207958/assets/minecraft/textures/entity)、[1.18.2](https://github.com/misode/mcmeta/tree/966a293bf9ca2590f73b4207caed989de3aed1a0/assets/minecraft/textures/entity)、[1.19](https://github.com/misode/mcmeta/tree/249cd3d841924ea0b52280d8816188c90f9e6c49/assets/minecraft/textures/entity)、[1.19.3](https://github.com/misode/mcmeta/tree/1c5c66fbb76cb8b906328465bdd53c411c13ed7f/assets/minecraft/textures/entity)、[1.19.4](https://github.com/misode/mcmeta/tree/58e620b5ea6846351ee133c3f7e9b327e5ef09d0/assets/minecraft/textures/entity)、[1.20](https://github.com/misode/mcmeta/tree/98f09be085b3ba6d97df03fa2c67562b095b4635/assets/minecraft/textures/entity)、[1.20.2](https://github.com/misode/mcmeta/tree/ee6bcb85b9f913f443f21d47d53a435f95e26596/assets/minecraft/textures/entity)、[1.20.3](https://github.com/misode/mcmeta/tree/3c75e584d5d1359aeec6dc3f7fdcf6a0a00dcd11/assets/minecraft/textures/entity)、[1.20.5](https://github.com/misode/mcmeta/tree/ad0f349b6f0d4258eb443a07ff5f91bc6ef72dfc/assets/minecraft/textures/entity)、[1.21](https://github.com/misode/mcmeta/tree/5990a049c453ce4c612ee039fb331bfffa3bb14b/assets/minecraft/textures/entity)、[1.21.2](https://github.com/misode/mcmeta/tree/fdfec38d4bb55f71b988114fba2f94e2fc963089/assets/minecraft/textures/entity)、[1.21.4](https://github.com/misode/mcmeta/tree/12b05227c31b64d4d5fd7cf3696e750e8ab5cd4a/assets/minecraft/textures/entity)、[1.21.5](https://github.com/misode/mcmeta/tree/8a0d4b5eb7d8768b7bdeb55d2280dc98512aac05/assets/minecraft/textures/entity)、[1.21.6](https://github.com/misode/mcmeta/tree/26acd3f566e15507a5ade696fe1b07be540db867/assets/minecraft/textures/entity)、[1.21.7](https://github.com/misode/mcmeta/tree/11622e362247f925a867faf7cf85b5e0c51fde1b/assets/minecraft/textures/entity)、[1.21.9](https://github.com/misode/mcmeta/tree/6275b25645f31d5d34431cee6c12db0a612ce336/assets/minecraft/textures/entity)、[1.21.11](https://github.com/misode/mcmeta/tree/c5b876288e0df01b5cd5798434b066ab97eff88c/assets/minecraft/textures/entity)、[26.1](https://github.com/misode/mcmeta/tree/fe583fc51f0176c8aea4ad293167443887e5070e/assets/minecraft/textures/entity)、[26.2](https://github.com/misode/mcmeta/tree/a4151022c4c3870ac75e8d3a90e5c28e81137b60/assets/minecraft/textures/entity)、[26.3](https://github.com/misode/mcmeta/tree/79962f2b091fb6213b425b277a8725d737f3def8/assets/minecraft/textures/entity)、[26.4](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity)
- [旧版の補助索引](https://github.com/PrismarineJS/minecraft-assets/tree/6c571b0825ee27b81f01127c2bd0d4ba2c89abb9/data)　1.8.8、1.9、1.10、1.11.2、1.12、1.13。異なるパッチを含むので、旧版の全ファイルやゲーム内での表示を保証しない。
