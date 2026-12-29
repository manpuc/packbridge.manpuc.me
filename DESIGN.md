---
name: PackBridge
description: Borderless, single-card Minecraft resource pack converter designed around "The Quiet Workbench".
colors:
  cta-blue: "#0070e6"
  cta-blue-hover: "#005fcc"
  signal-blue: "#0066cc"
  signal-blue-dark: "#409cff"
  canvas-light: "#f2f2f7"
  surface-light: "#ffffff"
  surface-hover-light: "#f7f7fa"
  track-light: "rgba(0, 0, 0, 0.07)"
  progress-fill-light: "#e3e3ea"
  ink-light: "#000000"
  ink-muted-light: "#636366"
  canvas-dark: "#000000"
  surface-dark: "#18181b"
  surface-hover-dark: "#222226"
  track-dark: "#27272c"
  progress-fill-dark: "#2f2f36"
  ink-dark: "#ffffff"
  ink-muted-dark: "#98989d"
  status-success-light: "#1f7a34"
  status-success-dark: "#30d158"
  status-warning-light: "#b25e00"
  status-warning-dark: "#ffcc00"
  status-danger-light: "#cc0014"
  status-danger-dark: "#ff453a"
  status-danger-tint-light: "rgba(204, 0, 20, 0.09)"
  status-danger-tint-dark: "rgba(255, 69, 58, 0.16)"
  status-warning-tint-light: "rgba(178, 94, 0, 0.10)"
  status-warning-tint-dark: "rgba(255, 204, 0, 0.14)"
  status-success-tint-light: "rgba(31, 122, 52, 0.09)"
  status-success-tint-dark: "rgba(48, 209, 88, 0.15)"
typography:
  display:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Inter", sans-serif'
    fontSize: "clamp(20px, 5.4vw, 26px)"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  metric:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Inter", sans-serif'
    fontSize: "20px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "normal"
  title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Inter", sans-serif'
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "normal"
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Inter", sans-serif'
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "normal"
  control:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Inter", sans-serif'
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "normal"
  label:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Inter", sans-serif'
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "normal"
  caption:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Inter", sans-serif'
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "normal"
rounded:
  sm: "8px"
  inner: "12px"
  md: "16px"
  mobile-card: "20px"
  card: "28px"
  full: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "36px"
components:
  button-primary:
    backgroundColor: "{colors.cta-blue}"
    textColor: "{colors.surface-light}"
    typography: "{typography.body}"
    rounded: "{rounded.full}"
    padding: "0 20px"
    height: "46px"
  button-primary-hover:
    backgroundColor: "{colors.cta-blue-hover}"
  button-select-pill:
    backgroundColor: "{colors.cta-blue}"
    textColor: "{colors.surface-light}"
    typography: "{typography.body}"
    rounded: "{rounded.full}"
    padding: "0 26px"
    height: "46px"
  button-cancel-pill:
    backgroundColor: "{colors.track-light}"
    textColor: "{colors.ink-light}"
    typography: "{typography.control}"
    rounded: "{rounded.full}"
    padding: "0 18px"
    height: "46px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-light}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "44px"
  card-converter:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.card}"
    padding: "20px"
  input-select-tonal:
    backgroundColor: "{colors.track-light}"
    textColor: "{colors.ink-light}"
    typography: "{typography.control}"
    rounded: "{rounded.inner}"
    padding: "12px 38px 12px 16px"
    height: "44px"
  input-select-error:
    backgroundColor: "{colors.status-danger-tint-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.inner}"
  segmented-track:
    backgroundColor: "{colors.track-light}"
    rounded: "{rounded.inner}"
    padding: "4px"
  segmented-thumb:
    backgroundColor: "{colors.surface-light}"
    rounded: "{rounded.sm}"
---

# Design System: PackBridge

## Overview

**Creative North Star: "The Quiet Workbench"**

PackBridge は、余計な装飾・枠線・重複説明を削ぎ落とし、ユーザーがリソースパックの変換作業に集中できる静かなツール台を目指しています。タイトルのすぐ下にドロップゾーンを置く Drop-First 設計を軸に、**空 → 読み込み済み → 変換中 → 完了** の4状態を1枚の持続的なカード面（デスクトップ角丸 `28px` / 内側余白 `20px`）の中で完結させます。

情報の区切りはボーダーではなく「余白と背景色のトーナルな段差」で行います。面とテキストはモノクローム（ライトは白〜薄灰、ダークは AMOLED の黒〜チャコール）を基調とし、主要アクション（CTA ピル・有効トグルスイッチ）にはアプリアイコン由来の単一ブルー（`#0070e6`）、道標（リンク・矢印・フォーカスリング）にはシグナルブルーのみを使います。状態遷移では、ボタンのホバー拡大やカードの潰れ（`scaleY`）を避け、統一されたスプリング／イージングトークン（`src/lib/motion.ts`）・主要 CTA のピル型モーフ（`layoutId="pb-primary-cta"`）・共有要素の純粋な位置移動（`layout="position"`）で滑らかな手触りを表現します。

**Key Characteristics:**
- **Drop-First Single Card**: 1枚の持続的なカードが4状態すべてを橋渡しする。カード内順序は「ファイル → ストーリー → 方向 → 変換先バージョン → サブパック → ベータ機能 → `[取消] [変換を開始]`」。
- **Borderless Tonal Layering**: カード・ボタン・入力欄・警告文から枠線を排除し、余白と明度差で構造を示す。
- **Monochrome + Single-Hue Action Blue**: 白黒を基調に、ブルー系を主要 CTA・ON スイッチ・方向矢印・フォーカスリングなど機能的な箇所のみに限定する。
- **Non-Squishing Motion System**: 高さ変化は `ResizeObserver` + CSS `height` スプリング、共有要素（パックアイコン・ファイル名・主要 CTA）は統一プリセット（`SPRING_SNAPPY` / `SPRING_MORPH` / `FADE_FAST`）で遷移する。
- **Progressive Disclosure**: ベータ機能はカード内の変換ボタン直上で折りたたみ（ON 時のみ説明文を表示）、詳細レポートは完了カード外の下部ドロワーに、言語・テーマ切替はフッター最上部の透明バーに退避する。

## Colors

モノクロームの静かな面と、単一色相（ブルー）の機能的アクションカラーで構成されます。

### Primary
- **App Action Blue** (`#0070e6`, hover `#005fcc`): ファイルを選択・変換を開始・変換済みパックをダウンロードなどの主要ピル CTA、および有効状態のトグルスイッチに使用する。
- **Signal Blue (Light)** (`#0066cc`) / **Signal Blue (Dark)** (`#409cff`): 変換ストーリーの矢印と変換先テキスト、フォーカスリング、アクティブ言語など「視線の道標」に限定して使用する。

### Neutral
- **Canvas** (`#f2f2f7` light / `#000000` dark): ページ背景。ダークモードは AMOLED 完全黒。
- **Surface** (`#ffffff` light / `#18181b` dark): コンバーターカードやレポート詳細パネルの主要面。ダーク時は純黒から一段持ち上げて輪郭を確保する。
- **Surface Hover** (`#f7f7fa` light / `#222226` dark): ドロップゾーンなどのホバー時の控えめな明度変化。
- **Track / Well** (`rgba(0, 0, 0, 0.07)` light / `#27272c` dark): セグメントトラック、セレクト入力、取消ピル、ゴーストボタンホバーなどの凹み面。
- **Progress Fill** (`#e3e3ea` light / `#2f2f36` dark): 変換中のカード全体を左から右へ満たすモノクロの進捗面。
- **Ink** (`#000000` light / `#ffffff` dark): 見出し・本文・主要アイコン。
- **Ink Muted** (`#636366` light / `#98989d` dark): 補足テキスト、ラベル、控えめなゴーストボタン。

### Semantic
- **Success** (`#1f7a34` light / `#30d158` dark): 変換成功の比率バー、報告送信完了アイコン。トグルスイッチの ON 状態には使わず App Action Blue を使用する。
- **Warning** (`#b25e00` light / `#ffcc00` dark): 大容量・非パック・サブパック不整合の警告テキスト、スキップ比率バー。カード背景は敷かずテキスト色のみで示す。
- **Danger** (`#cc0014` light / `#ff453a` dark): エラーテキスト、サブパック必須マーク（`*`）の未選択警告、取消ピルのホバー時。
- **Danger Tint** (`--color-danger-tint` / `--color-danger-tint-hover`): サイト全体のエラー背景色（ドロップゾーンエラー、サブパック未選択、報告フォームの必須エラー、送信拒否パネル）をこの `:root` トークンに完全統一する。個別の `rgba(...)` を直書きしない。
- **Warning / Success Tint** (`--color-warning-tint` / `--color-warning-text` / `--color-success-tint`): 未確認・受付成功の背景面も `:root` トークンで一元管理する。

### Named Rules
**The Single-Hue Action Rule.** 装飾目的の多色アクセント（紫・ラベンダー・グラデーションテキスト等）は使わない。機能的なアクションと道標はブルー系に統一する。

**The No-Border Separation Rule.** カード・ボタン・入力欄・警告メッセージに `1px` の枠線や破線フレームを引かない。セクション間の区切り線（`border-top` / `border-bottom` / `<hr>` / ヘアラインディバイダー）もサイト全体で禁止し、境界は常に余白（`gap` / `margin`）と背景色のトーナルな段差のみで表現する。

## Typography

**Display & Body Font:** `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Inter", sans-serif`

システムフォント中心のクリーンで高速なサンセリフ構成。日本語・多言語でも自然に馴染み、ウェイト差（`500`〜`800`）と字間調整で明確な階層を作ります。

### Hierarchy
- **Display** (`800`, `clamp(20px, 5.4vw, 26px)`, line-height `1.25`, letter-spacing `-0.025em`): ページ見出し（`h1`）。390px 幅でも孤立文字が出ないコンパクトサイズ。
- **Metric** (`800`, `20px`, line-height `1.1`, `tabular-nums`): 変換中の進捗パーセンテージ表示。
- **Title** (`700`, `16px`, line-height `1.35`): ドロップゾーン見出しやカード内セクション見出し。
- **Body** (`500`, `15px`, line-height `1.5`): 説明文、主要 CTA ラベル（ボタンは `700`）。
- **Control** (`600`, `14px`, line-height `1.4`): セレクト入力、セグメントタブ、取消ピル、ブランド署名（ブランド署名は `700`・`-0.01em`）。
- **Label** (`600`, `13px`, line-height `1.4`): 入力ラベル、ファイルサイズ、ゴーストボタン、フッターリンク。
- **Caption** (`500`, `12px`, line-height `1.4`, `tabular-nums`): 進捗件数、ベータ機能アクティブ件数、詳細レポート補足。

### Named Rules
**The Constant-Underline Link Rule.** すべてのテキストリンクには常時うっすらとした下線（`--color-link-underline`）を引き、リンクであることを一目で示す。ホバー／フォーカス時は `currentColor` へ滑らかに濃くする。

**The Tabular-Readout Rule.** 進捗率（`%`）やファイル件数（`processed / total`、`成功 / 合計`）には必ず `font-variant-numeric: tabular-nums` を適用し、更新時の横揺れを防ぐ。

## Layout

最大幅 `680px` の単一カラム中央寄せレイアウト。

- **視線順序**: ブランド署名（`20px` アプリアイコン + テキスト）→ `h1`（大文字アイブロウなし）→ 簡潔な説明 → コンバーターカード（Drop-First）→（完了時のみカード外）詳細レポートドロワー → 既存の紹介・人気変換セクション → フッター。
- **読み込み済みカード内の順序**: ファイルヘッダー（背景なし）→ 変換ストーリー（`変換元 → 変換先`）→ 方向セグメント → 変換先バージョン → サブパック選択（有効候補が2件以上の BE→JE のみ）→ ベータ機能アコーディオン（折りたたみ時は「N件有効」表示）→ `[取消] [変換を開始]`。
- **完了カード下部**: 左端に `変換レポート` ゴーストボタン、右端に `別条件で再変換`・`別のファイルを変換` ゴーストボタンを配置する。
- **人気のバージョン別変換**: 上位4件を表示し、残りは `<details>` 内に折りたたむ（DOM は SEO 用に保持）。
- **フッター設定バー**: 言語切替（上開き同心角丸ポップオーバー）とテーマ切替はフッター最上部にカード背景なしで配置する。
- **報告ページ（`/report`）のカードレス構成**: 報告フォームおよび完了画面は **PC・モバイルともに外側のカード背景を敷かない**。入力欄・セレクト・控えボックスはページ背景（Canvas）の上に直接置き（ライト `#ffffff` / ダーク `#18181b`）、セクション境界は線ではなく余白で表現する。`28px` の持続的なカード面はコンバーター本体のみに限定する。
- **モバイル適応 (`<= 600px`)**:
  - 読み込み済み・完了状態はカード枠（背景・影・角丸）を消してページ背景に直接置くフラット構成。
  - 空のドロップゾーン・変換中カード・詳細パネルは角丸 `20px` の面を維持する。
  - タップターゲットはテキスト内リンクを除き最低 `44px` を確保する。

## Elevation & Depth

トーナルな階層を第一とし、影はごく控えめな補助に留めます。

### Shadow Vocabulary
- **Card Ambient (Light only)** (`box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04)`): ライトモードの主要カード（コンバーターカード、詳細パネル）にのみ付与。ダークモードは `none`。
- **Thumb Lift (Light only)** (`box-shadow: 0 1px 3px rgba(0, 0, 0, 0.07)`): ライトモードのセグメントコントロールのアクティブつまみにのみ付与。ダークモードは `none`。
- **Popover Float** (`box-shadow: 0 12px 32px rgba(0, 0, 0, 0.08)`): 言語ドロップダウンおよびアプリ内ブラウザ警告シート専用。
- **Drag Overlay** (`box-shadow: 0 24px 64px rgba(0, 0, 0, 0.24)`): ウィンドウ全体のファイルドラッグ時に浮かび上がるオーバーレイカード専用。

### Named Rules
**The Tonal-First Depth Rule.** ダークモード（AMOLED）は原則完全フラット・影なしとし、`#000000` → `#18181b` → `#27272c` の面の明度差で階層を示す。ライトモードでも通常カードの影はぼかし `8px` 以下の極薄にとどめ、枠線と大きな影を組み合わせたゴーストカードは作らない。

## Shapes

- **カード角丸と余白**: デスクトップのコンバーターカード・詳細パネル・ドラッグオーバーレイは `28px`（`12px` 内側要素 + `16px` 余白の同心設計）、カード内側余白は `20px`、モバイル（`<= 600px`）のカードは `20px`。
- **同心ポップオーバー**: 言語ドロップダウンとアプリ内ブラウザ警告シートは外側 `16px`（`8px` 内側要素 + `8px` 余白）。
- **コントロール角丸**: セレクト・セグメントトラック・`52px × 52px` パックアイコン・エラー枠は `12px`（`--radius-inner`）。セグメントつまみ・メニュー項目は `8px`（`--radius-sm`）。
- **ピル型ボタン・控えストリップ**: 主要 CTA（高さ `46px`）・取消ピル（`取消`）・完了画面ゴーストボタン・`.btn-link`・非公開の控えストリップ（外側コンテナ＋コピーボタンのピル・イン・ピル構成）はすべて `9999px`（`--radius-full`）。
- **同心ネストエラー枠（案1B）**: デスクトップのエラー表示コンバーターカードは外側 `28px` − 余白 `8px` = 内側 `20px`（エラードロップゾーン・状態パネル共通）、その内部の操作ボタンはピル型（`9999px`）。 PCでは左にコピー／保存、右に「再試行する」を配置する。
- **枠線なし**: 破線・点線のドロップゾーン枠や、カード内カード（ネストカード）は使わない。パックヘッダーにも背景箱を敷かない。完了アイコン上の緑チェックバッジは置かない。

## Components

### Buttons
- **Shape:** すべてピル型（`9999px`）。主要 CTA と取消ピルは高さ `46px`、ゴーストボタンは最低高さ `44px`・左右余白 `16px`。
- **Primary:** App Action Blue（`#0070e6`、ホバー `#005fcc`）、文字白、`15px` / `700`。`layoutId="pb-primary-cta"` で「ファイルを選択」「変換を開始」「変換済みパックをダウンロード」の間を滑らかにモーフする。
- **Hover / Focus / Active:** ホバー時の拡大（`scale`）は禁止し、背景色の変化で応答する。押下時のみ `scale(0.97)`〜`0.98`。
- **Cancel Pill & Ghost:** 変換開始ボタンの左に `×` アイコンなしのテキストピル `取消`（ホバーで Danger 色の薄背景＋赤文字）。完了画面の下部は `変換レポート`（左）と `別条件で再変換` / `別のファイルを変換`（右）のピル型ゴーストボタン。

### Cards / Containers
- **Corner Style:** `28px`（モバイル `20px` またはフラット）。
- **Background:** `#ffffff`（light）/ `#18181b`（dark）。
- **Border:** なし。警告・エラー・非パック通知もカード背景を持たないプレーンな色付きテキストにする。

### Inputs / Fields
- **Tonal Select:** 枠線なしのトーナル `<select>`（Track 背景、角丸 `12px`、最低高さ `44px`）。ブラウザ標準の矢印（`::picker-icon` / `::-ms-expand`）は隠し、全セレクトを共通の `ChevronDown` アイコンで統一する。先頭項目には `(最新)`、Bedrock の推奨既定バージョンには `(推奨)` を付与する。デスクトップ Chromium（`appearance: base-select` + `pointer: fine`）では不透明なフラット面（`#ffffff` light / `#222226` dark）、同心角丸 `16px`、自作 `Check` マスク、スライドするフォーカスピル（`150ms`）、ホバーで太くなるピル型スクロールバー、ビューポート高に応じた動的リスト高＋上下フェード、フォーカス時のみ有効なホイール切替を採用し、モバイル・Safari・Firefox はネイティブ表示を維持する。
- **Required Input Error Shake:** 必須入力が空のまま送信された場合や、バリデーション違反の送信時（サブパック選択、`/report` の必須概要、掲載希望の表示名など）は、`transitions-dev` の `12-error-state-shake` による横揺れアニメーションと枠線なしの薄赤背景（`--color-danger-tint`）で通知する。赤いアウトライン枠は使わず、`prefers-reduced-motion: reduce` では揺れを無効化する。
- **Subpack Select:** 有効なサブパックが2件以上ある BE→JE 変換のみ表示。ラベル左に必須マーク `*` を揃え、プルダウン内に無効項目として全サブパック一括変換を表示する。未選択で変換開始すると `*` が赤くなり、`12-error-state-shake` の横揺れと薄赤背景（Danger Tint）で通知する。
- **Fluid Segmented Control:** `4px` パディング、`12px` トラック、`8px` つまみ。
- **Beta Features Accordion:** カード内の変換ボタン直上にボーダーレスで配置し、`BETA` チップは置かない。パネル開閉は `ResizeObserver` との競合を防ぐため不透明度のみで切り替え、説明文は ON の項目にだけ表示する（「機能 → 影響・注意点」の順）。トグルスイッチの ON 色は `#0070e6`。

### Navigation
- **Footer Settings Bar:** 透明背景・カードなし。言語ドロップダウンは下端から上向きに中央揃えで開く。
- **Links & Breadcrumbs:** 常時薄い下線（`--color-link-underline`）＋ホバー／フォーカスで `currentColor` へ遷移。

### Unified Converter Card (Signature Component)
- **4状態統合**: 空（裸のカスタム丸み・太線 SVG アップロードアイコン＋内蔵「ファイルを選択」ピル）→ 読み込み済み（背景なしパックヘッダー＋`1 MB` 未満は KB 表示のメタ情報＋`変換元 → 変換先` ストーリー行＋設定＋ベータ機能＋`[取消] [変換を開始]`）→ 変換中（`border-radius: inherit` のモノクロ背景フィル進捗面＋右端 `tabular-nums` 進捗表示）→ 完了（ダウンロード最優先のミニマル画面＋再変換導線＋カード外の展開式詳細ドロワーと `6px` 比率バー）。
- **モーション共通化 (`src/lib/motion.ts`)**:
  - `SPRING_SNAPPY` (`stiffness: 460, damping: 34, mass: 0.8`): カード高さ伸縮、セグメントつまみ、スイッチ、フィルタつまみ、アイコン出現。
  - `SPRING_MORPH` (`stiffness: 360, damping: 32, mass: 0.9`): 主要 CTA モーフ（`layoutId="pb-primary-cta"`）、パックアイコン・ファイル名の `layout="position"` 移動、ドラッグオーバーレイ。
  - `FADE_FAST` (`duration: 0.22, ease: [0.22, 1, 0.36, 1]`): CTA ラベルやカード内要素のクロスフェード。
  - CSS トークン: `--duration-micro: 80ms` / `--duration-quick: 150ms` / `--duration-fast: 240ms` / `--duration-medium: 360ms`、`--ease-smooth-out: cubic-bezier(0.22, 1, 0.36, 1)`。
  - ドロップ時の飛来タイル演出（`420ms` / カード受け止め `460ms` / リング `680ms`）とアップロードアイコンのホバー時「クレイドル・キャッチ」（`920ms`）は専用タイミングとして維持する。
  - 完了画面の `Download` アイコンは `PackUploadIcon` と対になる `2.6px` 丸みトレイ＋下矢印で統一し、クリック時に `680ms` の Cradle-Drop アニメーションを再生する。
  - パックアイコンがない場合や読込失敗時は 4×4 ピクセルアートの草ブロック SVG を表示し、実アイコン読込後にフェードで切り替える。

## Do's and Don'ts

### Do:
- **Do** 情報の区切りはサイト全体で余白（`gap` / `margin`）と背景色のトーナルな段差のみで行う。
- **Do** 報告ページ（`/report`）は PC・モバイルともに外側のカード背景を敷かず、入力欄をキャンバス上に直接配置する。
- **Do** 必須項目の未入力・検証エラー時は、`transitions-dev` の `12-error-state-shake` と枠線なしの `--color-danger-tint` で通知する。
- **Do** デスクトップのカード角丸 `28px`・内側余白 `20px`・モバイル角丸 `20px` と、ポップオーバーの同心角丸 `16px = 8px + 8px` を保持する。
- **Do** 変換ボタンはベータ機能を含むすべての設定の下（カード最下部）に置く。
- **Do** バージョン表記は中央の `変換元 → 変換先` 行に一本化し、ヘッダー下にはサイズ（`1 MB` 未満は KB）と自動検出のみを表示する。
- **Do** ボタンのホバー応答は拡大ではなく背景色の変化で示し、主要 CTA と ON スイッチは `#0070e6` に統一する。
- **Do** すべてのテキストリンクに常時薄い下線を引き、進捗率・件数には `font-variant-numeric: tabular-nums` を付ける。
- **Do** タップターゲットは最低 `44px` を維持し、スマホ幅（`<= 600px`）では不要なカード枠を省く。

### Don't:
- **Don't** カード・ボタン・入力欄・警告メッセージに `1px` 枠線や破線／点線フレームを付けない。
- **Don't** セクション間に `border-top` / `border-bottom` / `<hr>` などのヘアライン区切り線を引かない。
- **Don't** 報告ページ（`/report`）を PC・モバイル問わず外側のカード背景で囲まない。
- **Don't** ボタンをホバー時に `scale()` で拡大させない。
- **Don't** カードの中にカードを入れ子にしない。
- **Don't** `BETA` チップの重複表示、完了ヘッダーの件数重複、自動検出時の切替通知バナー、完了アイコン上の緑チェックバッジを出さない。
- **Don't** 状態遷移で共有要素やカード全体を `scaleY` で潰したり、異なる文字列同士で `layoutId` を共有したりしない。
- **Don't** 紫・ラベンダーやグラデーションテキストなど、Single-Hue Action Rule に反する装飾色を使わない。
