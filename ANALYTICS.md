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
3. Raw error messages or stack traces (to prevent path leaks like `C:\Users\<username>\...`). *Exception: Sanitized first-line error messages (up to 200 characters, with filenames, paths, URLs, and PII masked via `sanitizeErrorMessage`) are permitted in `conversion_failed.error_message`.*
4. Pack UUIDs (`manifest.json` UUIDs)
5. User IDs / Persistent tracking tokens
6. Precise file sizes in bytes (all sizes must be bucketed)

---

## 3. Event Schema & Data Dictionary

### Event 1: `file_selected`
Triggered immediately after a valid pack (`.zip` or `.mcpack`) is loaded into the converter interface.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `format` | `"zip"` \| `"mcpack"` | The file extension. `.mcpack` is typically native Bedrock; `.zip` can be Java or Bedrock. |
| `size_tier` | `"<10MB"` \| `"10-50MB"` \| `"50-100MB"` \| `">100MB"` | Binned file size. Heavy packs (`>50MB`) have higher memory and worker crash risks. |
| `input_method` | `"drop"` \| `"file_picker"` | User input UX: dropped via drag-and-drop overlay vs. selected through the file dialog. |

---

### Event 2: `file_abandoned`
Triggered when a user loads a pack but leaves without initiating conversion.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `reason` | `"manual_reset"` \| `"page_unload"` | Whether the user explicitly clicked "Reset" or closed/navigated away from the tab. |
| `has_warning` | `boolean` | `true` if a compatibility or edition warning was visible when abandoned (indicates user confusion or unsupported pack). |

---

### Event 3: `conversion_start`
Triggered when the user clicks the "Convert" button.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `direction` | `"java-to-bedrock"` \| `"bedrock-to-java"` \| `"java-to-java"` \| `"bedrock-to-bedrock"` | The selected conversion direction. Helps identify user demand distribution. |
| `java_version` | String (e.g., `"1.21.4"`, `"1.20.4"`) | Source or target Java Edition version ID. |
| `bedrock_version` | String (e.g., `"1.21.50"`) | Source or target Bedrock Edition version ID. |
| `detection` | `"auto_detected"` \| `"manual_changed"` | `"auto_detected"` = user accepted automatic version detection; `"manual_changed"` = user manually adjusted version/edition. |
| `opt_gui` | `boolean` | Whether beta GUI conversion is enabled. |
| `opt_audio_reencode` | `boolean` | Whether high-load ffmpeg.wasm audio re-encoding is enabled. |
| `user_type` | `"first_time"` \| `"repeat"` | Anonymous client-side determination via localStorage count of completed conversions (no UUID used). |
| `usage_tier` | `"1st"` \| `"2-5th"` \| `"6-10th"` \| `"11th+"` | Cumulative conversion attempt tier based on completed conversions in this browser. Indicates retention. |
| `ui_lang` | String (e.g., `"ja"`, `"en"`, `"zh"`, `"es"`) | Active UI language at conversion time. |

---

### Event 4: `conversion_success`
Triggered when the Web Worker completes conversion without critical failure.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `direction` | Enum (same as `conversion_start`) | Used for cross-tabulating performance across conversion types. |
| `java_version` | String (e.g., `"1.21.4"`, `"1.20.4"`) | Source or target Java Edition version ID at the time of success. |
| `bedrock_version` | String (e.g., `"1.21.50"`) | Source or target Bedrock Edition version ID at the time of success. |
| `duration_tier` | `"<5s"` \| `"5-15s"` \| `"15-30s"` \| `"30-60s"` \| `">60s"` | Total conversion latency. |
| `file_count_tier` | `"<100"` \| `"100-500"` \| `"500-2000"` \| `">2000"` | Scale of internal assets converted. |
| `has_audio` | `boolean` | `true` if the pack contains audio assets (`.ogg`, `.fsb`, sound definitions). |
| `has_animations` | `boolean` | `true` if the pack contains `.mcmeta`, `flipbook_textures.json`, or model/texture animation files. |
| `opt_audio_reencode` | `boolean` | Cross-reference with `duration_tier` to measure ffmpeg processing overhead. |
| `skip_reason_top` | `"NONE"` \| `"NO_MAPPING"` \| `"UNSUPPORTED_FORMAT"` | Primary reason for unmapped files: `"NO_MAPPING"` signals missing asset translation rules in the mapping database. |
| `worker_recovery` | `"WORKER_RETRY_RECOVERED"` *(optional)* | Present only when the first worker script fetch failed before `ready` and the single automatic retry succeeded. Fixed anonymous value. |
| `worker_file` | String (basename only, e.g. `"converter.worker-BofNhgAR.js"`) *(optional)* | Sent only when `worker_recovery` is present. Basename of the worker chunk that recovered on retry, allowing version/deploy comparison. Full URLs and paths are never sent. |

---

### Event 5: `conversion_failed`
Triggered when a conversion attempt throws, the worker fails, or the worker returns a report with zero converted files.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `direction` | Enum (same as `conversion_start`) | The conversion direction where the crash occurred. |
| `java_version` | String (e.g., `"1.21.4"`, `"1.20.4"`) | Source or target Java Edition version ID at the time of failure. |
| `bedrock_version` | String (e.g., `"1.21.50"`) | Source or target Bedrock Edition version ID at the time of failure. |
| `error_category` | `"INVALID_ARCHIVE"` \| `"OUT_OF_MEMORY"` \| `"WORKER_CRASH"` \| `"FFMPEG_ERROR"` \| `"ZERO_CONVERTED"` \| `"UNKNOWN"` | Abstracted category of failure (raw stack traces are never recorded). `WORKER_CRASH` is retained for backward compatibility across worker startup, runtime, and message failures. |
| `error_message` | String (max 200 chars) | Sanitized first-line error message with filenames, paths, URLs, and PII masked (`[file]`, `[path]`, `[url]`, `[email]`). |
| `opt_audio_reencode` | `boolean` | Correlates whether ffmpeg.wasm was active during the failure. |
| `size_tier` | Enum (same as `file_selected`) | Pack size tier that caused the failure. |
| `zero_converted_reason` | `"UNSUPPORTED_TARGET"` \| `"FORMAT_OR_DECODE_FAILED"` \| `"NO_CONVERTIBLE_ASSETS"` \| `"MIXED_OR_UNKNOWN"` *(optional)* | Sent only with `ZERO_CONVERTED`. Reports a confirmed unsupported destination, a confirmed format or decode failure, or an input with only recognized non-resource files or no files to process. Mixed causes, unclassified files or outcomes, and reports without the field use `MIXED_OR_UNKNOWN`. Contains only a fixed category. |
| `input_file_count` | Number *(optional)* | Sent only with `ZERO_CONVERTED`. Total input files in the pack. Count only. |
| `convertible_candidate_count` | Number *(optional)* | Sent only with `ZERO_CONVERTED`. Files classified as conversion candidates (unsupported target or format/decode failure evidence). Count only. |
| `detected_pack_format` | Number *(optional)* | Sent only with `ZERO_CONVERTED` when a `pack_format` was detected in `pack.mcmeta`. Numeric format only. |
| `worker_crash_reason` | `"WORKER_STARTUP_FAILED"` \| `"WORKER_RUNTIME_ERROR"` \| `"WORKER_MESSAGE_ERROR"` *(optional)* | Sub-classification for `WORKER_CRASH` (keeps `error_category = "WORKER_CRASH"` for backward compatibility). `"WORKER_STARTUP_FAILED"` = synchronous `new Worker()` failure or error before `ready`; `"WORKER_RUNTIME_ERROR"` = worker `onerror` after `ready`; `"WORKER_MESSAGE_ERROR"` = `onmessageerror` deserialization failure or `postMessage` throw. Fixed anonymous enum only — never contains PII, filenames, or raw exception messages. |
| `worker_recovery` | `"WORKER_RETRY_RECOVERED"` *(optional)* | Sent on `ZERO_CONVERTED` only when the first worker script fetch failed before `ready` and the single automatic retry completed with zero converted files. Fixed anonymous value. |
| `worker_event_kind` | `"error_event"` \| `"plain_event"` *(optional)* | Present only for `worker.onerror` failures (omitted for constructor throws and `onmessageerror`/`postMessage` failures). `"plain_event"` = the worker script fetch failed (404 / network / client-side block); `"error_event"` = an uncaught error inside the worker. Distinguishes stale-tab chunk loss from in-worker crashes. |
| `worker_file` | String (basename only, e.g. `"converter.worker-BofNhgAR.js"`) *(optional)* | Basename of the worker chunk the page attempted to load (sent across worker failure paths and retry-recovered `ZERO_CONVERTED`). If it differs from the chunk served by the current deploy, the failure came from a stale tab holding a previous deploy (its chunk now returns 404). Full URLs and paths are never sent. |
| `worker_error_file` | String (basename only) *(optional)* | Basename of `ErrorEvent.filename` when the browser provides one; may point at the script that raised the error. Omitted when unavailable. |
| `worker_phase` | `"startup"` \| `"converting"` *(optional)* | `"startup"` = failure before the conversion payload was posted to the worker (load-time failure); `"converting"` = failure after posting (mid-conversion crash). |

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

### Event 8: `upload_interact`
Triggered once per page view on the first user action indicating intent to upload a pack (opening the file picker or dragging files over the window).

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `action` | `"picker_open"` \| `"drag_enter"` | `"picker_open"` = clicked dropzone to open file dialog; `"drag_enter"` = started dragging files over the browser window. |
| `ui_lang` | String (e.g., `"ja"`, `"en"`) | Active UI language at interaction time. |

---

### Event 9: `file_rejected`
Triggered whenever a presented file is rejected before or during initial archive validation.

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `stage` | `"extension_check"` \| `"archive_parse"` \| `"safety_limit"` | Rejection stage: file extension check, initial ZIP preview parsing, or Zip Bomb / safety threshold check. |
| `reason` | `"unsupported_extension"` \| `"corrupt_or_unreadable"` \| `"too_many_files"` \| `"uncompressed_too_large"` \| `"empty_drop"` | Abstracted rejection reason. `"empty_drop"` indicates a file drop where `DataTransfer.files` was empty. |
| `ext_class` | `"rar"` \| `"jar"` \| `"7z"` \| `"folder_or_none"` \| `"other"` | Bucketed extension category (raw filenames and arbitrary extensions are never sent). Desktop folder drops typically appear as `"folder_or_none"`. |
| `input_method` | `"drop"` \| `"file_picker"` | User input UX: dropped via drag-and-drop vs. selected through the file dialog. |
| `size_tier` | `"<10MB"` \| `"10-50MB"` \| `"50-100MB"` \| `">100MB"` *(optional)* | Binned file size. Omitted when size is unavailable or `0` (e.g., `empty_drop` or folder drops). |

---

### Event 10: `open_external_browser`
Triggered when a user clicks the "Open in external browser" button on the in-app browser notice sheet (e.g. within LINE).

| Property | Type / Enum | Definition & AI Interpretation |
| :--- | :--- | :--- |
| `browser` | `"line"` \| `"other"` | The in-app browser environment triggering the external launch. |
| `trigger` | `"notice_sheet"` | The UI trigger source where the external browser transition was initiated. |

---

## 4. Key Performance Indicators & AI Analysis Prompts

When evaluating analytics data, use the following formulas and perspectives:

### 1. Funnel Conversion Rate (CVR) & Pre-Upload Drop-off
- **No-Intent Bounce (Group A)**: `pageview_only_sessions - upload_interact_sessions` (mismatch in search intent or first impression).
- **Input Friction Drop-off (Group B)**: Sessions with `upload_interact` or `file_rejected` but no `file_selected` (dialog canceled or unsupported formats like `.rar`, `.jar`, or unarchived folders).
- **In-App Browser Recovery**: Count of `open_external_browser` events indicates how many users successfully followed guidance to switch from restricted in-app WebViews (such as LINE) to Safari or Chrome.
- **Start-to-Download CVR**: `pack_download (count) / conversion_start (count)`
- **Full Funnel Drop-off**: `upload_interact` → `file_selected` → `conversion_start` → `conversion_success` → `pack_download`
- *AI Diagnostic*: If `file_selected` to `conversion_start` drop-off is high, check `file_abandoned.has_warning` to determine if users are hitting version/format confusion. If `file_rejected` is high, inspect `reason` and `ext_class` (`"rar"`, `"jar"`, `"folder_or_none"`) to guide input UX improvements.

### 2. Mapping Quality Assessment
- Look at `conversion_success.skip_reason_top === "NO_MAPPING"`.
- *AI Diagnostic*: A high frequency of `NO_MAPPING` indicates that users' packs contain textures/sounds not yet covered by `scripts/generate_mappings.ts` (GeyserMC/PrismarineJS data).

### 3. Client Stability & Resource Bottlenecks
- Look at `conversion_failed.error_category === "OUT_OF_MEMORY"` grouped by `size_tier`.
- Correlate `conversion_failed.error_category === "FFMPEG_ERROR"` with `opt_audio_reencode === true`.
- Break down `conversion_failed.error_category === "WORKER_CRASH"` by `worker_crash_reason` (`"WORKER_STARTUP_FAILED"` / `"WORKER_RUNTIME_ERROR"` / `"WORKER_MESSAGE_ERROR"`), compare against `worker_recovery === "WORKER_RETRY_RECOVERED"`, and segment by `worker_file` and `java_version`/`bedrock_version` to compare across deploys and Minecraft versions.
- *AI Diagnostic*: Suggests whether audio re-encoding should default to off on mobile or if chunking memory optimizations are needed.

### 4. User Loyalty & Retention
- Ratio of `conversion_start.user_type === "repeat"` vs. `"first_time"`.
- Distribution across `usage_tier` (`2-5th`, `6-10th`, `11th+`).
