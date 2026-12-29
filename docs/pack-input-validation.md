# 入力判定の仕様とリリース前の確認

`inspectZipPreview` と `convertBuffer` は同じ `packRoot` と `inspectPack` を使う。画面はファイル一覧と容量制限内の宣言を調べる。Worker は展開したデータから再判定し、出力の実体を確認してから成功を返す。ZIP の拡張子は読み込み可否にだけ使う。

| 条件 | 採用する情報と表示 |
| --- | --- |
| 有効な宣言が一方だけ | そのエディションを採用する。逆側のリソースもあれば根拠を通知し、そちらは除外する。逆側しかなければ理由を表示して拒否する。 |
| 同じルートに両方の宣言や素材がある | 混在を通知する。両方とも選べる場合は方向タブ、バージョン変換では変換元エディションの選択を使う。ZIP の順で決めない。 |
| ラッパー内の単独パック | 宣言と素材が対応するルートを使う。独立したパックが複数あれば個別に選ぶよう案内する。Java の宣言済みオーバーレイ内の `pack.mcmeta` と `pack.png` は親を上書きしない。 |
| 宣言の欠損・不備・読み取り上限超過 | 警告を出す。認識できるパスと素材がある部分パックは許可し、版を任意指定できる。任意の `textures` ディレクトリや外部アプリの `manifest.json` だけでは認定しない。 |
| 対応版なし | 互換版がリストにないことを示す。古い側や既定の最新版へ丸めない。 |
| 空、無関係、宣言のみ、データパックのみ、ビヘイビアーのみ | 無効なパックとして拒否する。破損 ZIP や容量制限は別の案内にする。 |
| 正当な入力で出力対象が 0 件 | `ZERO_CONVERTED` と理由を維持する。例はアイコンだけ、OFF の BETA 機能の対象だけ、選択した版に有効なレイヤーがない場合。説明文や生成メタデータだけをダウンロードさせない。 |

## 統合版から Java 版へのサブパック選択

[Bedrock の仕様](https://learn.microsoft.com/en-us/minecraft/creator/documents/buildingsubpacks?view=minecraft-bedrock-stable)に沿い、`manifest.json` の `subpacks[].folder_name` とパック直下の `subpacks/<folder_name>/` を対応させる。ゲームで最後に使った設定や端末のメモリは ZIP から分からない。ファイル数、表示名、`memory_tier` や実験的な `memory_performance_tier` で自動選択しない。

- 画面と Worker は[同じ判定](../src/lib/pack/subpacks.ts)を行う。宣言なしは通常変換、有効な候補が 1 件なら自動、複数なら宣言順に表示して選択必須。フォルダ名の大文字・小文字を区別し、重複や大小だけが異なる競合は候補から外して通知する。表示名が同じ場合も ID で区別する。
- 明示した空のディレクトリまたは安全な子孫エントリが存在すれば候補に含める。ZIP 作成時に空のフォルダが取り除かれた場合は欠落として扱う。宣言の一部が使えない場合は警告する。有効な候補が 0 件なら通常の開始を止める。
- 宣言があるときだけ「ベースのみ抽出」を表示する。初期値は OFF。ON なら選択より優先し、不整合時にもベースから復旧できる。別ファイル・別方向へ引き継がない。実素材がなければダウンロードを作らない。
- 選択したフォルダの同じ相対パスをベースより優先し、それ以外はベースを参照する。画像、材質、アニメーション、モデル、音、GUI はこの集合だけを読む。除外した入力や出力競合の相手は実際の ZIP 内のパスで報告する。変換件数は生成ファイルを含み、分割・合成でも変わる。入力数との差から生成件数は逆算できない。
- 先頭の `./` は受け付ける。サブパック内の空の区間や単独の `.` を含むパスは候補や大文字・小文字の衝突の根拠にせず、ディレクトリも再出力しない。予約名の宣言は無効として扱う。
- 統合版どうしでは選択を適用しない。空の候補を含めフォルダを維持する。一括変換は未実装。

### 選択層を含む画像の競合

1. ブロック、アイテム、UI の同一フォルダ・同一名の画像で形式が競合するときは、[Microsoft の Texture Sets の拡張子優先順](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/texturesetsreference/texturesetsconcepts/texturesetsintroduction?view=minecraft-bedrock-stable)を重ね合わせ後の集合に適用する。TGA を優先し、読めなければ PNG を使う。採用しなかった画像は警告とともに `packbridge-originals/` に退避する。資料は異なる層に分かれた場合の全世代・端末の実挙動までは規定していない。
2. `textures/block/` と `textures/blocks/` の競合は、解決できる `blocks.json` と `terrain_texture.json` の参照を優先する。石の場合、[v1.21.0.3 のブロック](https://github.com/Mojang/bedrock-samples/blob/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/blocks.json#L4484)と[地形アトラス](https://github.com/Mojang/bedrock-samples/blob/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/textures/terrain_texture.json#L134)は `stone` の先頭、[v1.26.70.3 のブロック](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/blocks.json#L6130)と[地形アトラス](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json#L4796)は `flattened_stone` を使い、どちらも `textures/blocks/stone` を参照する。1.17.0、1.26.71、一覧外版には同じ裏付けがない。参照を特定できない衝突は両方を退避し、未解決として扱う。
3. 材質も色の採用元と突き合わせる。選択層で別名の色や法線だけが置き換わる場合も定義の参照をたどる。色・参照ファイルが欠けた定義の専用マップや、競合に負けた色にしか結び付かない暗黙のマップを混ぜない。独立した有効なベース画像や明示参照の共有元は残す。

### サブパックの色・材質・合成で確認すること

- **画像形式**　選択層とベースを重ねてから、同じ画像参照に限って上記の形式順を使う。例は [v1.26.70.3 のクリーパー](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/entity/creeper.entity.json#L11-L14)と[通常描画の参照](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/render_controllers/creeper.render_controllers.json#L5-L7)、[ハートが使う粒子シート](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/particles/heart.json#L6-L8)、[ブロック粒子の個別画像](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json#L5735-L5737)。未知のエンティティ・粒子の PNG と TGA が競合し、確認済みの参照先も入力内の明示参照もなければ両方を退避する。独自定義で参照名が分かっても、描画条件や Java での効果までは保証しない。
- **材質**　色は PBR 設定と独立して選ぶ。明示された別名は同じパックの選択後の集合で解決し、専用画像を余分に出力しない。他の材質との共有、入力の独立した参照も確認する。例として [item_texture.json](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/item_texture.json#L217-L218) の単一画像キー `diamond` などが同じ画像を使う場合は用途を分ける。欠損・破損や競合する MER と MERS などでは、予備の色にその定義の法線などを付けず、問題の定義・専用画像を警告付きで退避する。参照や UV が不明な場合の保全は変換完了に含めない。
- **版境界**　[Texture Sets の定義例](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/texturesetsreference/texturesetsconcepts/texturesetsintroduction?view=minecraft-bedrock-stable) の `1.16.100` を下限とし、それ以前の入力に選択層の材質定義を適用しない。[1.16.200 での Windows 向けリリース](https://feedback.minecraft.net/hc/en-us/articles/360052712132-Minecraft-1-16-200-Bedrock)と形式の境界を区別する。端末ごとの描画は未確認。
- **一覧外の画像候補**　石・土だけでなく板材や植物も対象。既知の版のスロット一覧は候補の発見に使い、別の版での配列の順番は採用根拠にしない。一覧外の 1.21.30・1.21.60 や資料のない 1.17.0・1.26.71 で画像が競合した場合、直前版のスキーマや地形キー名だけで決めない。入力の `blocks.json` にある一意の指定から `terrain_texture.json` を通り、実在する単一画像までたどれる場合に限り、標準配置が未確認である旨を添えて採用する。複数候補や参照不足は原本を保全し、未解決とする。
- **同じ名前の画像と単色指定**　有効な色指定が直接画像と競合する通常のブロックやアイテムでは、ルートと選択層で同じ指定色を使う。PNG と TGA が両方あれば双方を退避する。単色でモデルの面や時計・コンパスのコマを復元できない場合、未対応版や必須チャンネルの欠損時は定義を退避し、元の画像の処理を維持する。水と専用の面指定はそれぞれの規則で検査する。
- **雪草**　[土の指定](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/blocks.json#L2283-L2287)と[地形画像](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/terrain_texture.json#L5123-L5125)を照合する。退避した土を使わず、別名や材質解決後の Java 出力の土を雪の下に合成する。合成に必要な土がないときは従来の近似を明記し、雪の原本を残す。単色を指定したときは `texture_set.json` を原本として残す。透ける単色の雪に法線などの画像がなければ、採用した土の解像度で合成する。粒子や天候の退避でも元のサブパック階層を保つ。実機の表示と分けて、旧版 `blocks/` と現行 `block/` の両方を合成パックで検査する。[Texture Sets の単色指定](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/texturesetsreference/texturesetsconcepts/texturesetsintroduction?view=minecraft-bedrock-stable#specifying-uniform-values) が有効なら、数値配列は RGBA、16進の色は ARGB として読み、同名 PNG を重ねない。指定チャンネルが不足する場合は定義を退避し、直接画像に戻す。
- **退避名**　選択した Bedrock のサブパックや適用した Java のオーバーレイは、判定用にルートへ重ねる。未束縛粒子や旧版非対応の法線などの原本は、明細で確定した物理入力名から外側のパックルートだけを外して保存する。変換用の仮想名を退避パスに使わない。

回帰では、通常パックでも完了カード・詳細・TXT に件数の説明があること、キーボードで移動した版・層選択と未選択エラーのフォーカスが明暗ともに見えることを確認する。

確認には `pnpm exec vitest run src/lib/pack/subpacks.test.ts src/lib/pack/security.test.ts` を使用する。実画面でも README の追加・ZIP 順の反転・未宣言層の追加で選択結果が変わらず、選択を切り替えたときだけ色と材質・フレーム参照が切り替わることを確認する。

## 互換版の読み方

- [Java 1.20.2](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-20-2) より前の版は `pack_format` を読む。それ以降の旧形式では `supported_formats` の上下限を含める。形式 4 の 1.13 と 1.14 など候補が複数ある場合、既定は適合するリストの先頭。Java 宛ても Bedrock 宛ても変換元を選び直せる。
- [Java 1.21.9](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-9) の `min_format` と `max_format` は整数、1 要素または 2 要素の配列。省略した minor は下端で 0、上端で同一 major の全 minor を含む。[26.3](https://www.minecraft.net/en-us/article/minecraft-java-edition-26-3) は 97.1、[26.4](https://www.minecraft.net/en-us/article/minecraft-java-edition-26-4) は 104.0。新形式で `pack_format` しかない入力は不完全と通知し、認識できれば版の候補に使う。
- 旧形式を含む場合は旧クライアント向けの範囲も照合する。オーバーレイの形式はレイヤーの採否にだけ使う。標準名前空間の `blocks/items` と `block/item` の片側だけが宣言と矛盾する場合に警告し、旧新併存、別名前空間、重ね合わせには年代を断定しない。
- [Bedrock manifest](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/addonsreference/examples/addonmanifest?view=minecraft-bedrock-stable) の `resources` モジュールと `min_engine_version` を確認する。最低互換版を表示し、それ以降の候補を許可する。新しい素材があるだけで矛盾扱いしない。
- 検証するのは版・役割の判定と、有効な出力が少なくとも 1 件あること。画像はヘッダー、定義は形式ごとの項目などを調べる。全ファイルの復号、全参照の解決、すべての MOD 形式やゲーム内の表示は保証しない。

## 一覧外の Bedrock 最低互換版

[変換元の解決](../src/lib/pack/pack-input.ts)は画面と Worker で共通。宣言値を表示し、範囲内の明示選択を優先する。自動の場合は宣言した下限を数値比較と対応表の検索に残す。一覧で管理するモデルやアトラスには宣言を超えない直近の参照情報を使い、素材や実際の参照と照合する。下限から作成版は確定できないため、一覧外では画面とレポートに注意を出す。参照情報もない場合や旧新の定義が衝突する場合は自動変換の成功を前提にしない。

| 合成入力と操作 | 確認する出力・根拠 |
| --- | --- |
| [1.20.60.4 の宣言](https://github.com/Mojang/bedrock-samples/blob/8a7cb6d0b655041a0e89babf64ebdcb3f37cd0a9/resource_pack/manifest.json) → 1.20.80。モデル ON と OFF、変換元の自動と 1.20.80 明示を比較 | [ペール種の被覆](same-edition-mobs.md)が一致した旧素材は ON で毛の α 0→4。首輪・余白・RGB・法線は保持。既に新しいマスクは変更せず、自動で確認できない場合は警告。[1.20.80 の種類変更](https://www.minecraft.net/en-us/article/minecraft-bedrock-1-20-80)を最低互換版だけで判定しない。 |
| 1.21.30 / 1.21.40 → 1.21.0 / 1.21.50。石とマグマキューブを同梱 | 石・土の参照が [1.21.30.3](https://github.com/Mojang/bedrock-samples/blob/14404383059147f3f19aae34836c1e8f209bd2df/resource_pack/blocks.json) と [1.21.40.3](https://github.com/Mojang/bedrock-samples/blob/6e0daa70a8c94130fd04f65295e672f99d7adc6d/resource_pack/blocks.json) で変わる。石のアニメは `stone` と `flattened_stone` を区別。一方でマグマキューブは [1.21.40.3](https://github.com/Mojang/bedrock-samples/blob/6e0daa70a8c94130fd04f65295e672f99d7adc6d/resource_pack/models/entity/magma_cube.geo.json) が64×32、[1.21.50.7](https://github.com/Mojang/bedrock-samples/blob/5ce65764d3426f2a1f600f4156412f829c178b55/resource_pack/models/entity/magma_cube.geo.json) が64×64。両方の別名が既にあれば一方を捨てない。 |
| 1.16.200 → 1.16.0 / 1.26.70 / Java 1.16.2 系、1.20.40 → 1.20.50 | 非対応の材質・牛・コウモリの変更点と未検証 GUI に警告。Java の対応表は `1.16.5_to_1.16.200`。下限未満の指定は無視して通知し、上限超過で候補がなければ拒否。 |
| プリセットと独自 GUI | 同エディションは既定の変換先またはプリセットを維持し、手動変更に従う。`my.ns:custom/heart.v1` は実画像を採用し、空区間や相対パスを許可しない。 |

## パックアイコンと通常の画像

4方向とも、採用された `pack.png` または `pack_icon.png` の中身を調べる。既存の TGA 入力も維持する。

- PNG は寸法、チャンク長、CRC、画像データと終端を調べ、入力バイトをそのまま出力する。全画像の展開や再圧縮はしない。圧縮データ内部の完全性までは保証しない。
- 拡張子と実形式が異なる場合、8ビットの基本・プログレッシブ JPEG と単一の VP8/VP8L は寸法検査後にブラウザでデコードする。出力は PNG。透過 VP8L は非乗算の色を取得できる場合に限る。辺 8,192、面積 16,777,216 画素を超える入力は復号しない。
- 非対応、破損検出、二重拡張子、デコーダー不足は警告し、ほかに変換対象がある場合は `packbridge-originals/` に元のパスで保全する。アイコンだけで成功にしない。選択層では物理フォルダも照合する。
- 通常の PNG/TGA テクスチャに JPEG/WebP が入っていた場合、法線や染色マスクを推測して変換しない。該当する画像は警告と退避を確認する。再検査には自作の透過グリッドと非正方形の写真形式のマーカーを使い、ZIP 内のシグネチャと復号後の寸法・画素を別のデコーダーで照合する。

## 炎の画像と時間

Bedrock 1.21.0.3 の [地形キー](https://github.com/Mojang/bedrock-samples/blob/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/textures/terrain_texture.json#L1921-L1926) と [コマ順](https://github.com/Mojang/bedrock-samples/blob/c989e80c35508d658eb4a11932a04382feee4217/resource_pack/textures/flipbook_textures.json#L4-L77)、[1.26.70.3](https://github.com/Mojang/bedrock-samples/blob/8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/textures/flipbook_textures.json#L4-L43) では `fire_0` と `fire_1` が採用名。選択層にある `fire_layer_0` 等は、明示された実参照がなければ同じ役割に昇格させない。競合は物理パスを示して退避する。

32コマで明示の時間指定がないとき、[Java 1.12.2](https://github.com/InventivetalentDev/minecraft-assets/blob/3360cc4a4e7be0183be2fae38622dfece4468401/assets/minecraft/textures/blocks/fire_layer_0.png.mcmeta) と [26.4](https://github.com/misode/mcmeta/blob/b0868e027879f26de600f9b480102a2743d579e4/assets/minecraft/textures/block/fire_0.png.mcmeta) の補助資料に合わせて炎0は16〜31→0〜15、炎1は0〜31にする。画像を並べ替えず、再生順を `.mcmeta` に記録する。明示されたコマ・間隔を上書きしない。確認時は32コマすべての色を変え、時刻0、15、16、31と透過域、同じ面の法線を別々に照合する。

## リリース前の再現手順

1. `pnpm exec vitest run src/lib/pack/input.test.ts src/lib/pack/security.test.ts src/lib/analytics.test.ts` を実行する。パス、展開量、件数、圧縮率の制限は小さなデータと境界値で確認する。
2. 外部送信を遮断したブラウザで `/ja/` を開く。形式 4 の ZIP に異なる色の `item/rose_red.png` と `item/red_dye.png` を入れる。1.13 と 1.14 を選び、実 Worker の出力 `textures/items/dye_powder_red.png` の採用元が切り替わることを確認する。Java 1.12.2 宛ても `assets/minecraft/textures/items/dye_powder_red.png` で比較する。
3. 拡張子だけを `.mcpack` に変えた Java パック、宣言混在、入れ子、互換範囲の両端、レイヤーだけ、無関係な写真 ZIP、破損 ZIP を試す。入力差し替え、再選択、再試行、方向変更後のダウンロードで前の結果や設定が混ざらないことを確認する。
4. [計測の定義](../ANALYTICS.md)に従いローカルのモックで照合する。事前拒否は `file_rejected`、開始後は `conversion_start` ごとに成功または失敗を 1 回記録する。拒否・失敗時に成功もダウンロードも出さない。ファイル名、パス、宣言の本文を送らない。
5. Java 32 候補と Bedrock 15 候補の全 2,209 組で、通常入力の出力と明細を直前候補と比較する。自動・明示、同版、ZIP 正逆順、BETA と PBR の設定を区別する。実機は別途、テスト用ワールドとバックアップを使い、変換先の採用素材・警告・再読み込みを確認する。通常変換の欠落、異版の誤採用、誤成功があれば公開を保留し、直前の検証済み候補と比較する。
