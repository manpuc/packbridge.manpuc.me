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
|`D`|期待パスはあるが寸法が異なる、または読めない|
|`S`|期待パスがなく、入力にスキップ記録あり|
|`X`|期待パスを確認できない|
|`>` / `<`|今回の参照表では入力側だけ / 出力側だけに該当|
|`-`|この組み合わせに対応する参照が両側ともない|
|`+`|レイヤー合成用の追加入力。単独の対応数には含めない|

`indexed` は下記の BE 固定公式サンプルと JE アセット索引、`legacy` は旧 JE の補助資料。`proxy` は BE 1.26.71 に 1.26.70、1.12.0〜1.19.0 に 1.20.0 の合成パスを流す処理検査であり、その版の正規パスは未確認。未収録の役割、条件分岐、独自モデル、全ての成体・子・装備・発光や UV の保証には使えない。JE giant は zombie と画像を共有する。JE illusioner、BE agent と npc は対になる通常の相手識別子を確定していない。テストはゲームを起動しない。

## 参照版

BE の client entity で対象版以下の最大の `min_engine_version` を選び、render controller の texture 配列から参照される画像と geometry を照合した。動的な分岐は候補に含める。古いサンプルで本体が省略されたモデルは空欄。JE ではクライアント実行コードの代わりに公開のアセット索引を補助にした。色の一致と面の向きの証明は別に扱う。

- [Mojang / bedrock-samples](https://github.com/Mojang/bedrock-samples)　[v1.20.0.1](https://github.com/Mojang/bedrock-samples/tree/60083d4b1d4a62bc88f71636a23992b750d659d1/resource_pack)、[v1.20.50.3](https://github.com/Mojang/bedrock-samples/tree/cedc6e4171113766a66aa4832aa9ef3b046780fe/resource_pack)、[v1.20.80.5](https://github.com/Mojang/bedrock-samples/tree/e304be6ab8dfa57a11cf5e24a6492794a5637014/resource_pack)、[v1.21.0.3](https://github.com/Mojang/bedrock-samples/tree/c989e80c35508d658eb4a11932a04382feee4217/resource_pack)、[v1.21.50.7](https://github.com/Mojang/bedrock-samples/tree/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack)、[v1.26.50.4](https://github.com/Mojang/bedrock-samples/tree/46ba6ea985fb5a92d79a9419198f10dda14c199d/resource_pack)、[v1.26.60.5](https://github.com/Mojang/bedrock-samples/tree/15701fa9c13923f12662984c32c124327e40e3d3/resource_pack)、[v1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack)\n- [misode / mcmeta](https://github.com/misode/mcmeta)　[1.14](https://github.com/misode/mcmeta/tree/379009d77a04bffc05ea7ed86b96a0afbe36ae40/assets/minecraft/textures/entity)、[1.15](https://github.com/misode/mcmeta/tree/88406d1db7f79e6f2050d14fd4ea4a3669ae3635/assets/minecraft/textures/entity)、[1.16](https://github.com/misode/mcmeta/tree/41858de82da6fffaf93a650a19c14cfc07c0d5f4/assets/minecraft/textures/entity)、[1.16.2](https://github.com/misode/mcmeta/tree/52fbb2b41be91a9a36d953078d150ca5c46b0581/assets/minecraft/textures/entity)、[1.17](https://github.com/misode/mcmeta/tree/08b09e5eba7e838855062610424915712716a434/assets/minecraft/textures/entity)、[1.18](https://github.com/misode/mcmeta/tree/34552336a475e03bf7c480f71f07c90355207958/assets/minecraft/textures/entity)、[1.18.2](https://github.com/misode/mcmeta/tree/966a293bf9ca2590f73b4207caed989de3aed1a0/assets/minecraft/textures/entity)、[1.19](https://github.com/misode/mcmeta/tree/249cd3d841924ea0b52280d8816188c90f9e6c49/assets/minecraft/textures/entity)、[1.19.3](https://github.com/misode/mcmeta/tree/1c5c66fbb76cb8b906328465bdd53c411c13ed7f/assets/minecraft/textures/entity)、[1.19.4](https://github.com/misode/mcmeta/tree/58e620b5ea6846351ee133c3f7e9b327e5ef09d0/assets/minecraft/textures/entity)、[1.20](https://github.com/misode/mcmeta/tree/98f09be085b3ba6d97df03fa2c67562b095b4635/assets/minecraft/textures/entity)、[1.20.2](https://github.com/misode/mcmeta/tree/ee6bcb85b9f913f443f21d47d53a435f95e26596/assets/minecraft/textures/entity)、[1.20.3](https://github.com/misode/mcmeta/tree/3c75e584d5d1359aeec6dc3f7fdcf6a0a00dcd11/assets/minecraft/textures/entity)、[1.20.5](https://github.com/misode/mcmeta/tree/ad0f349b6f0d4258eb443a07ff5f91bc6ef72dfc/assets/minecraft/textures/entity)、[1.21](https://github.com/misode/mcmeta/tree/5990a049c453ce4c612ee039fb331bfffa3bb14b/assets/minecraft/textures/entity)、[1.21.2](https://github.com/misode/mcmeta/tree/fdfec38d4bb55f71b988114fba2f94e2fc963089/assets/minecraft/textures/entity)、[1.21.4](https://github.com/misode/mcmeta/tree/12b05227c31b64d4d5fd7cf3696e750e8ab5cd4a/assets/minecraft/textures/entity)、[1.21.5](https://github.com/misode/mcmeta/tree/8a0d4b5eb7d8768b7bdeb55d2280dc98512aac05/assets/minecraft/textures/entity)、[1.21.6](https://github.com/misode/mcmeta/tree/26acd3f566e15507a5ade696fe1b07be540db867/assets/minecraft/textures/entity)、[1.21.7](https://github.com/misode/mcmeta/tree/11622e362247f925a867faf7cf85b5e0c51fde1b/assets/minecraft/textures/entity)、[1.21.9](https://github.com/misode/mcmeta/tree/6275b25645f31d5d34431cee6c12db0a612ce336/assets/minecraft/textures/entity)、[1.21.11](https://github.com/misode/mcmeta/tree/c5b876288e0df01b5cd5798434b066ab97eff88c/assets/minecraft/textures/entity)、[26.1](https://github.com/misode/mcmeta/tree/fe583fc51f0176c8aea4ad293167443887e5070e/assets/minecraft/textures/entity)、[26.2](https://github.com/misode/mcmeta/tree/a4151022c4c3870ac75e8d3a90e5c28e81137b60/assets/minecraft/textures/entity)、[26.3](https://github.com/misode/mcmeta/tree/79962f2b091fb6213b425b277a8725d737f3def8/assets/minecraft/textures/entity)、[26.4](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity)\n- [旧版の補助索引](https://github.com/PrismarineJS/minecraft-assets/tree/6c571b0825ee27b81f01127c2bd0d4ba2c89abb9/data)　1.8.8、1.9、1.10、1.11.2、1.12、1.13。異なるパッチを含むので、旧版の全ファイルやゲーム内での表示を保証しない。\n