# マッピングの更新と互換性の確認

`pnpm run update-mappings` は既存の [版別17表](../src/lib/pack/mappings/) と [共通の1表](../src/lib/pack/mappings.json) を入力にも使う。初期化のために JSON を空にしない。実行時・デプロイ時の自動取得は不要。

## どの入力を変更するか

|対象|入力と優先関係|
|---|---|
|テクスチャ、アイテム、既存ファイルパス|[生成器](../scripts/generate_mappings.ts) の `applyTextureOverrides` が既存表を補正する。版別表の Java パスは `assets/minecraft/`、共通表は `assets/`。専用処理の対象を無条件にパス表へ追加しない。|
|正引きと逆引き|通常の逆引きは有効な既存選択を残し、新規の同順位はキー順で決める。`AUTHORITATIVE_TEXTURE_OVERRIDES`、次に `AUTHORITATIVE_B2J_ONLY_OVERRIDES` が優先。明示的な正引きが多対一なら逆を指定する。例として `tallgrass.png` は `grass.png` を選び、対象版の改名を後段で扱う。未登録の逆引き専用キーが別の正引きで隠れる場合も停止する。|
|音声イベント名|[GeyserMC/mappings の固定 JSON](https://github.com/GeyserMC/mappings/blob/03224e6f18805cfccff3bea37770320cb62193d2/sounds.json) のみ取得する。入力の SHA-256 は `40caea9b5dfe121eebdd8758a78c95d7b0cf9b7df90d622f192579fac9e30432`。音源は不要。文字列・`play_sound` と名前空間を正規化し、競合は拒否する。|
|音声の例外|専用パックを要する候補を除き、[保留表](../scripts/mapping-sources.ts)と一致した提案だけ既存の選択または未登録を維持する。`REVIEWED_SOUND_ALIASES` の既存ペアを反映した正引きから逆引きを再構成する。逆の既存別名は新しい逆引きがない場合に限り補う。ゲームの版別イベントや起動条件は [変換処理](../src/lib/pack/processors/sounds.ts) も確認する。|
|言語キー|[ロックファイル](../pnpm-lock.yaml) の [minecraft-data 3.120.0](https://www.npmjs.com/package/minecraft-data/v/3.120.0) を使用。入力ラベルは [LANGUAGE_SOURCES](../scripts/mapping-sources.ts) で指定。完全一致、構造と例外（階段・雪など）、カテゴリ別の英語表記を順に照合する。同じ英語の別用途は要レビュー。|

### 版ラベルと実データ

登録値は [#38 の保存済み全表](https://github.com/manpuc/packbridge.manpuc.me/tree/bea76393b6c4313b8a3749407783942ac2f950dd/src/lib/pack/mappings) の言語キーを両方向で再現できる組み合わせ。配布物内の `minecraft-data/data/dataPaths.json` で言語の共有元も確認する。

- Java 1.13.2、1.16.5、1.18.2 は順に 1.13、1.16、1.18 を使う。1.16 の実データは 1.16.1。1.12.2 は 1.12、1.20.4 は 1.20.3、26.3.0 は 26.1 を参照する。
- Bedrock 1.12.0～1.16.200 の登録表には 1.16.201 を使う。1.20.80 と 1.21.50 は 1.20.10 の言語データを共有する。1.26.0・1.26.50・1.26.60 は 1.21.70 を共有し、1.26.50 用の入力ラベルは 1.26.51。共通表の組は `FALLBACK_PAIR` で固定する。
- 生成時は未登録ペア、登録済みファイルの欠落、入力版の不在を拒否する。[実行時](../src/lib/pack/rules.ts) は一致表、方向と世代を考慮した近い表、共通表を使い分け、専用の参照・改名・変換規則も適用する。Java 26.4、Bedrock 1.26.70・1.26.71 などの専用表が新たに検証できたことを意味しない。

## 変更と検証の手順

1. 独立したクリーンな作業ツリーで入力と出力の版を記録する。定義、正引き、逆引き、共通表、専用処理を検索し、失敗する合成 ZIP を先に用意する。手動の例外は根拠となる固定版の参照先と一緒に生成規則に残す。
2. 版を追加する場合は版別表と `LANGUAGE_SOURCES` を併せて追加し、入力版の実在と両方向の差分を確認する。上流を更新する場合は Geyser のコミットと生バイトのハッシュ、または依存の版とロックを一緒に見直す。保留は転送用イベントが単独パックでも参照されると確認したものから解除する。削除は誤りを追跡し、承認済みの変更を既存表にも反映してから再実行する。
3. リポジトリ直下で実行する。初回は変更理由と一致する差分だけ、2回目はファイル差分ゼロを要求する。以下は Node 24 と pnpm 10.32.1 での例。

```sh
set -eu
export LC_ALL=C
sums=$(mktemp -d)
tables() {
  sha256sum src/lib/pack/mappings.json src/lib/pack/mappings/*.json
}
pnpm install --frozen-lockfile
tables > "$sums/before"
pnpm run update-mappings
tables > "$sums/first"
pnpm run update-mappings
tables > "$sums/second"
sha256sum "$sums/before" "$sums/first" "$sums/second"
cmp "$sums/first" "$sums/second"
git diff --stat -- src/lib/pack/mappings.json src/lib/pack/mappings/
git status --short
pnpm exec vitest run scripts/mapping-guard.test.ts scripts/generate_mappings.test.ts scripts/mapping-update-regression.test.ts
pnpm exec astro check
pnpm exec tsc --noEmit
pnpm build
```

4. 全体テストと実変換を比較する。既知の時間切れで一部を外す場合は条件と未実施件数を記録する。4方向の版境界・同版、ZIP 正逆順、各 BETA の有効・無効・未指定で、出力 ZIP の実ファイル、参照、画素・透過、採用元、アニメ、PBR、警告・件数を検査する。ランダムな manifest UUID は比較から除く。[入力判定](pack-input-validation.md)、[モデル](legacy-model-compatibility.md)、革、コンジットと水、音声イベント、[アイテムとブロック](item-block-references.md)、[GUI](gui-sheet-references.md) を含める。実ブラウザから Worker を通してダウンロードを照合する。実機結果と BETA の扱いは別に記録する。

## 部分更新と復旧

- `--textures-only` はパス、`--lang-only` は言語、`--sounds-only` はローカルの音声正引きに基づく再構成に限る。最後のモードでは未登録の古い逆引きだけの項目は除かれ得る。各モードは単独指定し、通常更新の確認も行う。
- 音声・言語は両方向で形式、空、既存件数の 4/5 未満を検査する。通常更新は別の追加で隠れたキー消失も止める。取得や検査の失敗時は書き込まない。終了値に加え、対象数と差分を確認する。
- [保存処理](../scripts/mapping-files.ts) は全候補を検査した後、変更があるものだけ同じファイルシステムで作業用ファイルと元ファイルの控えを準備し、1ファイルずつ原子的に置換する。通常の失敗時は逆順に復元する。途中の手動編集を検知した場合は上書きせず、復旧できない元ファイルの位置をエラーに残す。
- バッチ全体のクラッシュ耐性や並行更新の排他は保証しない。実行中の編集・多重起動を避け、中断時は残った `.packbridge-*/original`、Git の元の表、手動変更を退避・照合し、不足した表を復旧してから上記の検査をやり直す。
