# 変換後の ZIP を立体で調べる

このローカル検査は、版の違うモデルに同じ画像を貼って崩れるケースを見つけるためのもの。元版には元版の計測形状を使い、出力と対照には移行先の計測形状を使う。全て自作のマーカーで、ゲームの画像やコード、モデルファイル、音声は不要。

## 再現

リポジトリ直下で未使用の出力先を指定する。通常の実行は変換結果に既知の不一致が含まれても検査表を作る。全行一致を求める場合は `--strict` を付ける。

```sh
pnpm exec vitest run scripts/model-visual/model-visual.test.mjs
node scripts/audit-model-visual.mjs --scale 2 --out /tmp/packbridge-control
```

1. 出力先の `index.html` をローカルで開く。左は元の ZIP 用マーカー、中央は変換した ZIP の対象版参照先、右は対象版用に別に作成したマーカー。斜め前・反対側・真上・下方を順に表示する。市松模様は透明。マグマキューブの separated は内部を見せるための分離図。
2. `audit.json` に入力と出力の SHA-256、対象版、パス、利用した設定、警告と明細、面・部位別の RGBA 差がある。ファイル名の先頭で画像とログを対応させる。物理画像の画素数と面別サンプル数は別。共用セルは面ごとに、隠れた面も含めて数える。
3. 実画面でも確認する場合は下表の生成済み入力だけを日本語画面に入れ、選択版とモデル BETA を確認して変換する。ほかの BETA は OFF。ダウンロードを指定名で新しい一つのフォルダーに置く。以下は出力の画像を実際のダウンロードから読む。対象 PNG のハッシュが同じ入力のコア再実行と異なれば停止する。レポートは ZIP にないため再実行のもの。Worker の警告と画面の表示は別途照合する。

|生成済み入力|変換|モデル|保存名|
|---|---|---|---|
|bed.mcpack|BE 1.26.70 → JE 1.12.2|OFF|bed.output.zip|
|compatible.zip|JE 26.4 → 1.12.2|ON|compatible.output.zip|
|conflict.zip|同上|ON|conflict.output.zip|
|beta-off.zip|同上|OFF|beta-off.output.zip|

```sh
node scripts/audit-model-visual.mjs --scale 2 --downloads /tmp/packbridge-downloads --out /tmp/packbridge-worker
```

入力倍率は 1/2/3/4/8/16。ダウンロード時と同じ値で再実行する。任意の第三者 ZIP の検査用ではない。通常のゲームでは参照がないと既定リソースが出るが、検査では欠落を欠落として表示する。

## 参照の範囲

- [BE 1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack) の `geometry.bed` と [JE 1.12.2 の頭・足・脚](bed-sheets.md) に基づく。接する内部面を除く。追加レールはマーカーで透明。頭側は白、足側は赤い印、脚は位置で変色する。JE 1.12.2 の二つの箱と脚回転を、BE の一体型とは別に投影する。
- [旧版の参照](https://github.com/KealJones/mc-1.12.2-source_files/tree/12ae74ca50912e7f3fe279eeabd3ec02526856e6/src/minecraft/net/minecraft/client) は RenderMagmaCube、ModelMagmaCube、RenderAbstractHorse、ModelHorse、ModelBox の経路・論理寸法・面座標。画像の存在は [1.12.2](https://github.com/InventivetalentDev/minecraft-assets/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/entity) と [26.4](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/entity) の版固定一覧で照合した。Java はいずれも補助資料。本人のクライアントや正本 JAR を使用していない。
- マグマキューブは箱8段と中心。旧版 64×32 の 1,376 面サンプルは768固有セルを使い、うち224セルを複数面が共有する。新版 64×64 は1,376固有セル。JE 1.21.4 前後の画像、[BE の世代別資料](same-edition-mobs.md) の geometry.lavaslime と geometry.magma_cube_v2 の同じ面割当を参照。新旧の版で同じパスを持つ。compatible は共有先の色が一致する入力。conflict は2段目上面だけに緑を入れ、同一セルに複数の色を要求する。右は競合前の基準で、失われた色の正解を決めるものではない。
- 馬は [17w45a のモデル変更](https://www.minecraft.net/en-us/article/minecraft-snapshot-17w45a) を境に、旧128角の上下顎、12分割の脚、3分割の尾と、現行64角の一体の口、4本の脚、尾を分けている。新側は [22w43a の HorseModel と ChestedHorseModel](https://github.com/mahtomedi/minecraft/tree/6c42d10e59249c5074e581e1b188e7bcc4cd6d9a/src/main/java/net/minecraft/client/model) の部位測定値を基に、26.4 の胴・頭・脚の被覆を点検した近似。頭は橙、胴は青、脚は水色。耳、脚、たてがみの動きや姿勢・倍率は参考。右は旧版の部位色対照で、見つからない旧版の画素の復元ではない。
- 検査は不透明な成体の静止ポーズと透過穴を対象にする。最近傍の座標、深度、面の向きと一定の照明を使用する。表示用に alpha 26 未満を透過とした。数値検査では低 alpha と透明画素の RGB も比較する。材質、影、発光、バイオーム、アニメーション、子、鞍、装備、PBR、独自モデル、リソーススタックはゲームと未照合。未検証の版へ同じ形を流用しない。

マーカー一致はこのテストの入力と参照に限る。1画素の故意のずれ、欠落、上から見えない脚の欠損が検出できることをテストする。原画保持の警告や ZIP の存在だけで互換としない。実ゲームではバックアップ後の別ワールドで、16色の頭と足、前後左右、マグマの跳躍、ロバとゾンビホースの脚・耳・尾を照合する。
