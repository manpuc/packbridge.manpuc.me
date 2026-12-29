# PackBridge Analytics Specification & AI Context

This document defines the analytics tracking schema, data dictionary, and analysis guidelines for **PackBridge** (Minecraft Resource Pack Converter).
It is formatted to serve both as a development specification and as context for AI assistants analyzing Umami metrics.

---

## 1. Product Overview & Architecture Context

- **Product**: PackBridge ([packbridge.manpuc.me](https://packbridge.manpuc.me))
- **Purpose**: Bidirectional conversion and version updating of Minecraft resource/texture packs between Java Edition and Bedrock Edition.
- **Core Architecture**:
  - **100% Client-side Processing (Zero-server-upload)**: Conversion runs via Web Workers, fflate, and ffmpeg.wasm in the user's browser. Files are never uploaded to any server.
  - **Privacy Guarantee**: No pack names, texture images, UUIDs, or personal identifiable information (PII) are ever sent to analytics.
  - **Analytics Engine**: Umami (Privacy-focused, cookie-less, lightweight).

---

## 2. Absolute Prohibitions (Data Integrity & Privacy)

The following fields are strictly forbidden from being collected or ingested:
1. `file.name` / Pack names / Descriptions in `pack.mcmeta`
2. Texture / asset internal paths (e.g., `textures/entity/...`)
3. Raw or redacted error text and stack traces. Use fixed error codes only. Report text, contact details and diagnostic logs must never enter analytics.
4. Pack UUIDs (`manifest.json` UUIDs)
5. User IDs / Persistent tracking tokens
6. Precise file sizes in bytes (all sizes must be bucketed)
7. Arbitrary worker or script filenames (`worker_file` is strictly allowlisted to `converter.worker*.js|mjs|ts` or `"unknown"`, and `worker_error_file` is strictly bucketed into `"worker_script" | "app_asset" | "other_script"`).

---

## 3. Event Schema & Data Dictionary

### Archive load on existing events

`conversion_start`, `conversion_success`, `conversion_failed`, `file_abandoned` and `file_rejected` carry the same optional `pack_load` classification. This adds no events or identifiers.

- `large` when the scan finds at least 20,000 ZIP entries or either archive length or declared expanded length reaches 64 MiB. File-count, entry-count and expanded-size guard failures already establish a high load.
- `standard` after a complete scan below all three advisory thresholds.
- `unknown` when evidence is incomplete. Keep missing fields from earlier builds separate. `file_selected` fires before scanning and retains its existing size tier.

`too_many_entries` means over 30,000 entries including directories. `too_many_files` means over 25,000 entries charged as files. Only valid empty directory records are exempt from that second count. Never interpret these refusals as conversion failures.

Compare failures and successes per start in the same build, direction, target and existing device class. Inspect resets and refusals separately. A manual reset is an idle selection action, not proof of a mid-conversion cancellation. Starts without results are an aggregate discrepancy. A closed tab, telemetry quota, network loss, reporting delay or a crash can all cause it. Do not join analytics to reports or infer individual outcomes. Review confirmed severe failures and reproducible differences before a human decision about restricting large packs.

### Event 1: `file_selected`
Triggered when a selected or dropped file passes the `.zip` or `.mcpack` extension check. Archive validation can still trigger `file_rejected` for the same file.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `format` | `"zip"` \| `"mcpack"` | The file extension. `.mcpack` is typically native Bedrock; `.zip` can be Java or Bedrock. |
| `size_tier` | `"<10MB"` \| `"10-50MB"` \| `"50-100MB"` \| `">100MB"` | Binned file size. Heavy packs (`>50MB`) have higher memory and worker crash risks. |
| `input_method` | `"drop"` \| `"file_picker"` | User input UX: dropped via drag-and-drop overlay vs. selected through the file dialog. |

---

### Event 2: `file_abandoned`
Triggered only when the user resets a selected file while conversion is idle and no report is displayed. Closing or leaving the page sends no abandonment event.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `reason` | `"manual_reset"` | The user explicitly reset the selection. |
| `has_warning` | `boolean` | Whether the converter had a warning at the time of reset. |

---

### Event 3: `conversion_start`
Triggered when the user clicks the "Convert" button.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `direction` | `"java-to-bedrock"` \| `"bedrock-to-java"` \| `"java-to-java"` \| `"bedrock-to-bedrock"` | The selected conversion direction. Helps identify user demand distribution. |
| `java_version` | String (e.g., `"1.21.4"`, `"1.20.4"`) | For cross-edition conversion: source or target Java Edition version ID. For same-edition update (`"java-to-java"`): **output (target)** Java Edition version ID. |
| `bedrock_version` | String (e.g., `"1.21.50"`) | For cross-edition conversion: source or target Bedrock Edition version ID. For same-edition update (`"bedrock-to-bedrock"`): **output (target)** Bedrock Edition version ID. |
| `source_java_version` | String *(optional)* | Present only for `"java-to-java"` updates with a known input version, detected or explicitly selected. |
| `source_bedrock_version` | String *(optional)* | Present only for `"bedrock-to-bedrock"` updates with a known input version, detected or explicitly selected. |
| `detection` | `"auto_detected"` \| `"manual_changed"` | `"auto_detected"` = user accepted automatic version detection; `"manual_changed"` = user manually adjusted version/edition. |
| `opt_gui` | `boolean` | Whether beta GUI conversion is enabled. |
| `opt_audio_reencode` | `boolean` | Whether high-load ffmpeg.wasm audio re-encoding is enabled. |
| `user_type` | `"first_time"` \| `"repeat"` | Anonymous client-side determination via localStorage count of completed conversions (no UUID used). |
| `usage_tier` | `"1st"` \| `"2-5th"` \| `"6-10th"` \| `"11th+"` | Cumulative conversion attempt tier based on completed conversions in this browser. Indicates retention. |
| `ui_lang` | String (e.g., `"ja"`, `"en"`, `"zh"`, `"es"`) | Active UI language at conversion time. |
| `worker_file` | String (allowlisted build identifier, e.g. `"converter.worker-BofNhgAR.js"` or `"unknown"`) | Fixed allowlisted worker chunk identifier for the current page load. Sent on every start so total attempts per build can be used as the denominator for failure rate and retry incidence rate (NOT retry recovery rate — use `worker_retry_started` for that). Note that `worker_file` is a content-hashed chunk identifier, not a unique deploy ID: separate deploys whose worker chunk did not change emit the same `worker_file` and cannot be distinguished by `worker_file` alone (cross-check deploy timestamps). Full URLs and paths are never sent. |

---

### Event 4: `conversion_success`
Triggered when the Web Worker completes conversion without critical failure. Note that worker startup retry recovery is tracked separately via Event 10 (`worker_retry_recovered`) so worker recovery and conversion success are never conflated.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `direction` | Enum (same as `conversion_start`) | Used for cross-tabulating performance across conversion types. |
| `java_version` | String (e.g., `"1.21.4"`, `"1.20.4"`) | Same semantics as `conversion_start` (output version for `"java-to-java"`). |
| `bedrock_version` | String (e.g., `"1.21.50"`) | Same semantics as `conversion_start` (output version for `"bedrock-to-bedrock"`). |
| `source_java_version` | String *(optional)* | Present only for `"java-to-java"` updates with a known input version, detected or explicitly selected. |
| `source_bedrock_version` | String *(optional)* | Present only for `"bedrock-to-bedrock"` updates with a known input version, detected or explicitly selected. |
| `duration_tier` | `"<5s"` \| `"5-15s"` \| `"15-30s"` \| `"30-60s"` \| `">60s"` | Total conversion latency. |
| `file_count_tier` | `"<100"` \| `"100-500"` \| `"500-2000"` \| `">2000"` | Scale of internal assets converted. |
| `has_audio` | `boolean` | `true` if the pack contains audio assets (`.ogg`, `.fsb`, sound definitions). |
| `has_animations` | `boolean` | `true` if the pack contains `.mcmeta`, `flipbook_textures.json`, or model/texture animation files. |
| `opt_audio_reencode` | `boolean` | Cross-reference with `duration_tier` to measure ffmpeg processing overhead. |
| `skip_reason_top` | `"NONE"` \| `"NO_MAPPING"` \| `"UNSUPPORTED_FORMAT"` | Primary reason for unmapped files: `"NO_MAPPING"` signals missing asset translation rules in the mapping database. |
| `worker_file` | String (allowlisted build identifier or `"unknown"`) | Fixed allowlisted worker chunk identifier for per-build comparison. |
| `worker_attempt` | `1` \| `2` | Worker attempt number that completed the conversion (`1` = initial attempt, `2` = single automatic startup retry). |

---

### Event 5: `conversion_failed`
Triggered when a conversion attempt throws, the worker fails, or the worker returns a report with zero converted files.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `direction` | Enum (same as `conversion_start`) | The conversion direction where the failure occurred. |
| `java_version` | String (e.g., `"1.21.4"`, `"1.20.4"`) | Same semantics as `conversion_start` (output version for `"java-to-java"`). |
| `bedrock_version` | String (e.g., `"1.21.50"`) | Same semantics as `conversion_start` (output version for `"bedrock-to-bedrock"`). |
| `source_java_version` | String *(optional)* | Present only for `"java-to-java"` updates with a known input version, detected or explicitly selected. |
| `source_bedrock_version` | String *(optional)* | Present only for `"bedrock-to-bedrock"` updates with a known input version, detected or explicitly selected. |
| `error_category` | `"INVALID_ARCHIVE"` \| `"INVALID_PACK"` \| `"OUT_OF_MEMORY"` \| `"WORKER_CRASH"` \| `"FFMPEG_ERROR"` \| `"ZERO_CONVERTED"` \| `"UNKNOWN"` | Abstracted category of failure (raw stack traces are never recorded). **Precedence note**: `FFMPEG_ERROR` and `OUT_OF_MEMORY` take precedence over `WORKER_CRASH` in `categorizeError`, so worker-diagnostic failures matching audio/FFmpeg or memory patterns are categorized as `FFMPEG_ERROR` or `OUT_OF_MEMORY` while still carrying `worker_crash_reason`. **Comparability note**: `WORKER_CRASH` now also matches errors carrying a valid `workerDiagnostics.worker_crash_reason` even when the message lacks `"worker"`/`"terminated"`, widening its scope compared to the previous implementation; raw week-over-week comparisons across the rollout boundary are invalid. |
| `error_message` | Fixed enum | A worker diagnostic code, a recognized pack validation code, `ZERO_CONVERTED` or the fixed category above. No exception text, paths or other free text. |
| `opt_audio_reencode` | `boolean` | Correlates whether ffmpeg.wasm was active during the failure. |
| `size_tier` | Enum (same as `file_selected`) | Pack size tier that caused the failure. |
| `zero_converted_reason` | `"UNSUPPORTED_TARGET"` \| `"FORMAT_OR_DECODE_FAILED"` \| `"NO_CONVERTIBLE_ASSETS"` \| `"MIXED_OR_UNKNOWN"` *(optional)* | Sent only with `ZERO_CONVERTED`. Reports a confirmed unsupported destination, a confirmed format or decode failure, or an input with only recognized non-resource files or no files to process. Mixed causes, unclassified files or outcomes, and reports without the field use `MIXED_OR_UNKNOWN`. Contains only a fixed category. |
| `input_file_count` | Number *(optional)* | Sent only with `ZERO_CONVERTED`. Total input files in the pack. Count only. |
| `convertible_candidate_count` | Number *(optional)* | Sent only with `ZERO_CONVERTED`. Files classified as conversion candidates (unsupported target or format/decode failure evidence). Count only. |
| `detected_pack_format` | Number *(optional)* | Sent only with `ZERO_CONVERTED` when a `pack_format` was detected in `pack.mcmeta`. Numeric format only. |
| `worker_crash_reason` | `"WORKER_STARTUP_FAILED"` \| `"WORKER_RUNTIME_ERROR"` \| `"WORKER_MESSAGE_ERROR"` *(optional)* | Emitted **only** when `workerDiagnostics` is present (omitted for caught conversion errors or errors without diagnostics — never falls back to `WORKER_RUNTIME_ERROR`). `"WORKER_STARTUP_FAILED"` = synchronous `new Worker()` failure or error before `ready`; `"WORKER_RUNTIME_ERROR"` = worker `onerror` after `ready`; `"WORKER_MESSAGE_ERROR"` = `onmessageerror` deserialization failure or `postMessage` throw. Because `FFMPEG_ERROR` and `OUT_OF_MEMORY` take precedence over `WORKER_CRASH`, aggregate `worker_crash_reason` **across all `error_category` values** (not filtered solely to `error_category === "WORKER_CRASH"`). Fixed anonymous enum only. |
| `worker_event_kind` | `"error_event"` \| `"plain_event"` *(optional)* | Present only for `worker.onerror` failures (omitted for constructor throws and `onmessageerror`/`postMessage` failures). `"plain_event"` indicates the script load/runtime event carried no `ErrorEvent` details (possible causes include stale-tab chunk 404, network failure, or client-side blocking — treated as hypotheses rather than confirmed causes). `"error_event"` indicates an uncaught error event from the worker. |
| `worker_file` | String (allowlisted build identifier or `"unknown"`) | Fixed allowlisted worker chunk identifier for the page load. Always sent so failures can be compared against `conversion_start` per build. Note that `worker_file` is a content-hashed chunk identifier, not a unique deploy ID: separate deploys emitting the same worker chunk share the same `worker_file` and cannot be distinguished without deploy timestamps. Seeing an older build identifier than the current deploy is consistent with the stale-tab 404 hypothesis, but should be verified against deploy timing and is not definitive proof on its own. Full URLs, paths, and non-allowlisted names are never sent. |
| `worker_error_file` | `"worker_script"` \| `"app_asset"` \| `"other_script"` *(optional)* | Fixed category derived from `ErrorEvent.filename` when provided by the browser. `"worker_script"` = converter worker chunk; `"app_asset"` = same-origin `/_astro/` or `/ffmpeg/` asset; `"other_script"` = any other origin/path. Raw filenames and URLs are never sent. |
| `worker_phase` | `"startup"` \| `"converting"` *(optional)* | Aligned with worker `ready`: `"startup"` = failure before the worker emitted `ready`; `"converting"` = failure after `ready` (including input transfer / `postMessage` and conversion execution). |
| `worker_attempt` | `1` \| `2` *(optional)* | Worker attempt number when the failure occurred (`1` = initial attempt, `2` = single automatic startup retry). Distinguishes first-attempt failures from retry failures (e.g., two consecutive startup failures), and is preserved across post-worker failures (such as output `URL.createObjectURL` failure after retry completion). |

---

### Event 6: `pack_download`
Triggered when the user clicks the "Download" button on the conversion report.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `format` | `"zip"` \| `"mcpack"` | Final output package format chosen by the user. |
| `direction` | String | Conversion direction of the downloaded pack. |

---

### Event 7: `report_click`
Triggered when the user clicks a bug reporting link.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `source` | `"error_banner"` \| `"report_summary"` \| `"footer"` | Origin of the user's report navigation: critical failure banner, report summary with skips, or standard footer link. |

---

### Event 8: `file_rejected`
Triggered whenever a presented file is rejected before or during initial archive validation. A ZIP with no recognizable resources can now be rejected before a conversion starts. Use `pack_validation` to distinguish this from ZIP parsing or a safety limit. If a plausible resource fails content validation in the worker, count the started attempt under `conversion_failed` with `INVALID_PACK`. Disabled and unsupported resources in a valid pack still use `ZERO_CONVERTED`. Compare start and failure rates by release because invalid inputs can leave the funnel earlier.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `stage` | `"extension_check"` \| `"archive_parse"` \| `"pack_validation"` \| `"safety_limit"` | Distinguishes the extension check, ZIP parsing, pack recognition and safety limits. |
| `reason` | `"unsupported_extension"` \| `"corrupt_or_unreadable"` \| `"invalid_pack"` \| `"unsupported_version"` \| `"compression_ratio"` \| `"too_many_files" \| "too_many_entries"` \| `"uncompressed_too_large"` \| `"empty_drop"` | Abstracted rejection reason. `"empty_drop"` indicates a file drop where `DataTransfer.files` was empty. |
| `ext_class` | `"rar"` \| `"jar"` \| `"7z"` \| `"folder_or_none"` \| `"other"` | Bucketed extension category (raw filenames and arbitrary extensions are never sent). Desktop folder drops typically appear as `"folder_or_none"`. |
| `input_method` | `"drop"` \| `"file_picker"` | User input UX: dropped via drag-and-drop vs. selected through the file dialog. |
| `size_tier` | `"<10MB"` \| `"10-50MB"` \| `"50-100MB"` \| `">100MB"` *(optional)* | Binned file size. Omitted when size is unavailable or `0` (e.g., `empty_drop` or folder drops). |

---

### Event 9: `open_external_browser`
Triggered when a user clicks the "Open in external browser" button on the in-app browser notice sheet (e.g. within LINE).

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `browser` | `"line"` \| `"other"` | The in-app browser environment triggering the external launch. |
| `trigger` | `"notice_sheet"` | The UI trigger source where the external browser transition was initiated. |

---

### Event 10: `worker_retry_recovered`
Triggered immediately when the single automatic startup retry worker (attempt `2`) emits `ready`. Tracked independently from `conversion_success` and `conversion_failed` so worker startup recovery is counted even if the subsequent conversion later fails or yields `ZERO_CONVERTED`. Use Event 11 (`worker_retry_started`) as the denominator for the retry recovery rate (`worker_retry_recovered / worker_retry_started`).

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `direction` | Enum (same as `conversion_start`) | The conversion direction being executed. |
| `java_version` | String | Same semantics as `conversion_start` (output version for `"java-to-java"`). |
| `bedrock_version` | String | Same semantics as `conversion_start` (output version for `"bedrock-to-bedrock"`). |
| `source_java_version` | String *(optional)* | Present only for `"java-to-java"` updates with a known input version, detected or explicitly selected. |
| `source_bedrock_version` | String *(optional)* | Present only for `"bedrock-to-bedrock"` updates with a known input version, detected or explicitly selected. |
| `worker_recovery` | `"WORKER_RETRY_RECOVERED"` | Fixed anonymous status indicating the retry worker reached `ready`. |
| `worker_file` | String (allowlisted build identifier or `"unknown"`) | Fixed allowlisted worker chunk identifier for per-build recovery rate comparison. |
| `worker_attempt` | `2` | Fixed attempt number (only the single automatic retry can emit this event). |

---

### Event 11: `worker_retry_started`
Triggered after the 500ms retry delay immediately before the single automatic startup retry worker (attempt `2`) is created. Serves as the denominator for retry recovery rate (`worker_retry_recovered / worker_retry_started`) and ensures `0 <= worker_retry_recovered <= worker_retry_started`.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `direction` | Enum (same as `conversion_start`) | The conversion direction being executed. |
| `java_version` | String | Same semantics as `conversion_start` (output version for `"java-to-java"`). |
| `bedrock_version` | String | Same semantics as `conversion_start` (output version for `"bedrock-to-bedrock"`). |
| `source_java_version` | String *(optional)* | Present only for `"java-to-java"` updates with a known input version, detected or explicitly selected. |
| `source_bedrock_version` | String *(optional)* | Present only for `"bedrock-to-bedrock"` updates with a known input version, detected or explicitly selected. |
| `worker_retry` | `"WORKER_RETRY_STARTED"` | Fixed anonymous status indicating attempt `2` has started. |
| `worker_file` | String (allowlisted build identifier or `"unknown"`) | Fixed allowlisted worker chunk identifier for per-build retry rate comparison. |
| `worker_attempt` | `2` | Fixed attempt number (only the single automatic retry can emit this event). |

---

## 4. Key Performance Indicators & AI Analysis Prompts

When evaluating analytics data, use the following formulas and perspectives:

### 1. Funnel Conversion Rate (CVR) & File Input
- **No recorded input (Group A)** includes converter sessions with neither `file_selected` nor `file_rejected`. We can no longer measure abandonment before selection because canceling the picker or dragging without dropping leaves no event.
- **Rejected input only (Group B)** includes sessions with `file_rejected` and no `file_selected`.
- **In-App Browser Recovery**: Count of `open_external_browser` events indicates how many users successfully followed guidance to switch from restricted in-app WebViews (such as LINE) to Safari or Chrome.
- **Start-to-Download CVR**: `pack_download (count) / conversion_start (count)`
- **Full Funnel Drop-off** starts with sessions containing `file_selected` or `file_rejected`. Follow `file_selected` → `conversion_start` → `conversion_success` → `pack_download` for the conversion path. Record every attempt, including repeat conversions in the same session.
- For **input diagnostics**, inspect `file_rejected.reason` and `ext_class`. The `file_abandoned.has_warning` flag describes manual resets only.
- **Historical comparisons** across this change are invalid for Group A/B, full-funnel rates and total `file_abandoned` counts. Earlier entry metrics used the first picker open or drag, and abandonment included page exits.

### 2. Mapping Quality Assessment
- Look at `conversion_success.skip_reason_top === "NO_MAPPING"`.
- *AI Diagnostic*: A high frequency of `NO_MAPPING` indicates that users' packs contain textures/sounds not yet covered by `scripts/generate_mappings.ts` (GeyserMC/PrismarineJS data).

### 3. Client Stability & Resource Bottlenecks
- **Week-over-week comparability caveat**: The classification scope of `error_category === "WORKER_CRASH"` changed in this release (it now also includes errors carrying a valid `workerDiagnostics.worker_crash_reason` even when the message lacks `"worker"`/`"terminated"`). Do **not** compare raw `WORKER_CRASH` counts week-over-week across the rollout boundary without separating by `worker_crash_reason` and `worker_file`.
- Look at `conversion_failed.error_category === "OUT_OF_MEMORY"` grouped by `size_tier`.
- Correlate `conversion_failed.error_category === "FFMPEG_ERROR"` with `opt_audio_reencode === true`.
- **Per-build denominators (grouped by `worker_file`)**:
  - **Failure rate**: `conversion_failed / conversion_start`
  - **Retry incidence rate**: `worker_retry_started / conversion_start`
  - **Retry recovery rate**: `worker_retry_recovered / worker_retry_started` (`worker_retry_recovered / conversion_start` is **not** the retry recovery rate — it only measures the share of all conversion starts that retried and recovered).
- **Deploy-identity caveat**: `worker_file` is a content-hashed worker chunk identifier, not a unique deploy ID. Separate deploys that emit the same worker chunk hash share the same `worker_file` and cannot be distinguished by `worker_file` alone — cross-check deploy timestamps.
- **Cross-category aggregation of `worker_crash_reason`**: Because `OUT_OF_MEMORY` and `FFMPEG_ERROR` take precedence over `WORKER_CRASH` in `categorizeError`, aggregate `worker_crash_reason` (`"WORKER_STARTUP_FAILED"` / `"WORKER_RUNTIME_ERROR"` / `"WORKER_MESSAGE_ERROR"`) **across all `conversion_failed` events regardless of `error_category`**, rather than filtering solely to `error_category === "WORKER_CRASH"`. Cross-tabulate `worker_crash_reason` × `error_category` and `worker_attempt` (`1` vs `2`) when breaking down causes, and treat omitted `worker_crash_reason` under `error_category === "WORKER_CRASH"` separately as unclassified/non-diagnostic errors.
- Track `worker_retry_recovered` **separately** from `conversion_success` and `conversion_failed` — a recovered worker may still finish in `conversion_success`, `conversion_failed`, or `ZERO_CONVERTED`.
- For same-edition updates (`"java-to-java"`, `"bedrock-to-bedrock"`), inspect `source_java_version` → `java_version` and `source_bedrock_version` → `bedrock_version` separately instead of treating a single version field as both input and output.
- Treat stale-tab chunk 404s as one hypothesis (alongside network errors and client-side blocks) when `worker_event_kind === "plain_event"` or `worker_file` differs from the latest deploy; verify against deploy timestamps rather than assuming causation.
- *AI Diagnostic*: Suggests whether audio re-encoding should default to off on mobile or if chunking memory optimizations are needed.

### 4. User Loyalty & Retention
- Ratio of `conversion_start.user_type === "repeat"` vs. `"first_time"`.
- Distribution across `usage_tier` (`2-5th`, `6-10th`, `11th+`).
