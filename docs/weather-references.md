# 雨と雪の参照の検証

[基点 #44](https://github.com/manpuc/packbridge.manpuc.me/blob/20dbc9c94ebef4f33e58fdbebbb9feead52cfc74/scripts/generate_mappings.ts#L1060)の表は Java の雨と Bedrock の天候シートを一対一で結ぶ。変換先の全領域に元の画像を貼ると、別の用途の画素が降水面に出る。表の更新で戻らないよう、異種エディションのリソース選択で先にこの組を保留する。

|版と根拠|確認できた役割|未確認|
|---|---|---|
|Bedrock [v1.26.40.05](https://github.com/Mojang/bedrock-samples/tree/7844835b6baad4c0010f46901a4accf87413a022/resource_pack/textures/environment)・[v1.26.70.3](https://github.com/Mojang/bedrock-samples/tree/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/environment)|同じ `weather.png`（Git blob `9d4a653af13356d5d984d18b56a255fb33f92585`）。[補助資料](https://minecraft.wiki/w/Particle)では雨と雪以外にも使う|各効果の境界、時刻別のサンプル位置、アルファ処理|
|Java [1.12.2](https://github.com/InventivetalentDev/minecraft-assets/tree/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/environment)・[26.4](https://github.com/misode/mcmeta/tree/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/environment)|補助索引上は `rain.png` と `snow.png` を別々に持つ|正本クライアント、各版の描画条件、独自シェーダー|

同一エディションでは既存処理を維持。異種間では元画像と専用の付属マップを警告し、他に変換結果があるときに限り `packbridge-originals/` 配下に保存する。天候だけなら変換ゼロ。下位パックの表示に戻ることは、元の雨と雪の移植成功を意味しない。分離・合成は未解決。今後は上記の面境界を固定版で照合し、逆変換では欠落する他の効果を消さない土台が必要。

再現は `pnpm exec vitest run src/lib/pack/water-conduit.test.ts`。合成の共用画像と、透過を含む縦長の雨・雪を別々に渡す。出力の実参照、元バイトの保全、1入力1明細、サブパック、共有材質、雪ブロックを正逆順で検査する。ゲームでは下位パックに既知の雨と雪を用意し、平地・積雪地域の両方で確認する。
