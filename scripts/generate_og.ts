// shortcut: relies on locally installed Chrome/Edge (override via CHROME_PATH); switch to Playwright if CI-side generation is needed
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");

interface OgCopy {
	htmlLang: string;
	subtitle: string;
	dirJ2B: string;
	ver: string;
	start: string;
	dropLabel: string;
	selectFile: string;
	googleFont?: string;
	cjkFont?: string;
}

const OG_COPY: Record<string, OgCopy> = {
	ja: {
		htmlLang: "ja",
		subtitle: "Minecraft リソースパック変換",
		dirJ2B: "Java → Bedrock",
		ver: "バージョン変換",
		start: "変換を開始",
		dropLabel: "ファイルをドロップ",
		selectFile: "ファイルを選択",
		googleFont: "Noto+Sans+JP:wght@600;700",
		cjkFont: '"Noto Sans JP", "PB-JP"',
	},
	en: {
		htmlLang: "en",
		subtitle: "Minecraft Resource Pack Converter",
		dirJ2B: "Java → Bedrock",
		ver: "Change Version",
		start: "Start Conversion",
		dropLabel: "Drop your pack here",
		selectFile: "Select File",
	},
	ko: {
		htmlLang: "ko",
		subtitle: "Minecraft 리소스 팩 변환기",
		dirJ2B: "Java → Bedrock",
		ver: "버전 변경",
		start: "변환 시작",
		dropLabel: "파일을 드롭하세요",
		selectFile: "파일 선택",
		googleFont: "Noto+Sans+KR:wght@600;700",
		cjkFont: '"Noto Sans KR", "PB-KR"',
	},
	zh: {
		htmlLang: "zh-CN",
		subtitle: "Minecraft 资源包转换器",
		dirJ2B: "Java → 基岩",
		ver: "更改版本",
		start: "开始转换",
		dropLabel: "拖放资源包文件",
		selectFile: "选择文件",
		googleFont: "Noto+Sans+SC:wght@600;700",
		cjkFont: '"Noto Sans SC", "PB-SC"',
	},
	tl: {
		htmlLang: "tl",
		subtitle: "Minecraft Resource Pack Converter",
		dirJ2B: "Java → Bedrock",
		ver: "Baguhin ang Bersyon",
		start: "Simulan ang Pag-convert",
		dropLabel: "I-drop ang pack dito",
		selectFile: "Pumili ng File",
	},
	es: {
		htmlLang: "es",
		subtitle: "Convertidor de Resource Packs de Minecraft",
		dirJ2B: "Java → Bedrock",
		ver: "Cambiar Versión",
		start: "Iniciar conversión",
		dropLabel: "Suelta tu paquete",
		selectFile: "Seleccionar archivo",
	},
	fr: {
		htmlLang: "fr",
		subtitle: "Convertisseur de packs Minecraft",
		dirJ2B: "Java → Bedrock",
		ver: "Changer de version",
		start: "Démarrer la conversion",
		dropLabel: "Déposez votre pack",
		selectFile: "Sélectionner un fichier",
	},
	de: {
		htmlLang: "de",
		subtitle: "Minecraft Resource-Pack-Konverter",
		dirJ2B: "Java → Bedrock",
		ver: "Version ändern",
		start: "Konvertierung starten",
		dropLabel: "Datei hier ablegen",
		selectFile: "Datei auswählen",
	},
};

const GRASS_COLORS = [
	"#5b9a3d",
	"#4f8c34",
	"#68ab45",
	"#529136",
	"#70b24d",
	"#5c9b3c",
	"#497d2f",
	"#63a341",
	"#8f603a",
	"#7b502e",
	"#9a6941",
	"#744b2b",
	"#6b4426",
	"#895b36",
	"#724929",
	"#633e22",
];

function grassSvg(sz = 52, rx = 13): string {
	const rects = GRASS_COLORS.map(
		(c, i) => `<rect x="${i % 4}" y="${Math.floor(i / 4)}" width="1" height="1" fill="${c}"/>`,
	).join("");
	return `<svg width="${sz}" height="${sz}" viewBox="0 0 4 4" shape-rendering="crispEdges" style="border-radius:${rx}px;flex-shrink:0;display:block;"><rect width="4" height="4" fill="#5b9a3d"/>${rects}</svg>`;
}

const uploadSvg = `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.25 14.35V15.1C4.25 17.45 6.15 19.35 8.5 19.35H15.5C17.85 19.35 19.75 17.45 19.75 15.1V14.35"/><path d="M7.6 8.95L11.2 5.25Q12 4.45 12.8 5.25L16.4 8.95"/><path d="M12 13.85V5.1"/></svg>`;
const xSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.8 6.8L17.2 17.2"/><path d="M17.2 6.8L6.8 17.2"/></svg>`;
const arrowRightSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;flex-shrink:0;"><path d="M4.8 12H18.4"/><path d="M13.4 6.8L18.1 11.2Q18.9 12 18.1 12.8L13.4 17.2"/></svg>`;
const swapSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;flex-shrink:0;"><path d="M5 8.2H18.2"/><path d="M14.4 4.6L17.9 7.5Q18.6 8.2 17.9 8.9L14.4 11.8"/><path d="M19 15.8H5.8"/><path d="M9.6 12.2L6.1 15.1Q5.4 15.8 6.1 16.5L9.6 19.4"/></svg>`;

function findBrowser(): string {
	const candidates = [
		process.env.CHROME_PATH,
		"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
		"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
		process.env.LOCALAPPDATA
			? path.join(process.env.LOCALAPPDATA, "Google\\Chrome\\Application\\chrome.exe")
			: undefined,
		"C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
		"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
		"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
		"/usr/bin/google-chrome",
		"/usr/bin/chromium",
		"/usr/bin/chromium-browser",
	].filter((p): p is string => Boolean(p));

	for (const candidate of candidates) {
		if (fs.existsSync(candidate)) return candidate;
	}
	throw new Error("No Chrome or Edge binary found. Set CHROME_PATH to your browser executable.");
}

function renderHtml(copy: OgCopy, iconSvg: string): string {
	const fontUrl = `https://fonts.googleapis.com/css2?family=Inter:wght@600;700;800${
		copy.googleFont ? `&family=${copy.googleFont}` : ""
	}&display=block`;
	const fontFamily = `"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", ${
		copy.cjkFont ? `${copy.cjkFont}, ` : ""
	}sans-serif`;

	return `<!doctype html>
<html lang="${copy.htmlLang}">
<head>
  <meta charset="UTF-8" />
  <link rel="stylesheet" href="${fontUrl}" />
  <style>
    @font-face {
      font-family: "PB-JP";
      font-weight: 100 900;
      size-adjust: 93%;
      src: local("Noto Sans JP"), local("Hiragino Sans"), local("Yu Gothic UI"), local("Meiryo");
    }
    @font-face {
      font-family: "PB-KR";
      font-weight: 400 500;
      size-adjust: 91%;
      src: local("Noto Sans KR"), local("Apple SD Gothic Neo"), local("Malgun Gothic");
    }
    @font-face {
      font-family: "PB-KR";
      font-weight: 600 800;
      size-adjust: 91%;
      src: local("Noto Sans KR Bold"), local("Noto Sans KR"), local("Apple SD Gothic Neo"), local("Malgun Gothic Bold"), local("Malgun Gothic");
    }
    @font-face {
      font-family: "PB-SC";
      font-weight: 400 500;
      size-adjust: 88%;
      src: local("Noto Sans SC"), local("PingFang SC"), local("Microsoft YaHei UI"), local("Microsoft YaHei");
    }
    @font-face {
      font-family: "PB-SC";
      font-weight: 600 800;
      size-adjust: 88%;
      src: local("Noto Sans SC Bold"), local("Noto Sans SC"), local("PingFang SC"), local("Microsoft YaHei UI Bold"), local("Microsoft YaHei Bold"), local("Microsoft YaHei UI"), local("Microsoft YaHei");
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 1200px;
      height: 630px;
      overflow: hidden;
      background: #f2f2f7;
      font-family: ${fontFamily};
      -webkit-font-smoothing: antialiased;
      color: #000000;
    }
    .og-canvas {
      width: 1200px;
      height: 630px;
      position: relative;
      overflow: hidden;
      background: #f2f2f7;
    }
    .og-card {
      background: #ffffff;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.07);
      border-radius: 28px;
    }
    .og-cta {
      background: #0070e6;
      color: #ffffff;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .pb-icon {
      width: 72px;
      height: 72px;
      border-radius: 20.5%;
      overflow: hidden;
      flex-shrink: 0;
    }
    .pb-icon svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .og-perimeter {
      position: absolute;
      inset: 0;
      box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.06);
      pointer-events: none;
    }
  </style>
</head>
<body>
  <div class="og-canvas">
    <!-- Left peeking loaded card -->
    <div class="og-card" style="position:absolute;left:-140px;top:155px;width:410px;padding:22px;display:flex;flex-direction:column;gap:14px;">
      <div style="display:flex;align-items:center;gap:14px;padding:12px;border-radius:14px;background:rgba(0,0,0,0.065);">
        ${grassSvg(52, 13)}
        <div style="min-width:0;flex:1;">
          <div style="font-size:16px;font-weight:700;">Texture_16.zip</div>
          <div style="font-size:13px;color:#636366;margin-top:2px;">11.00 MB</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;justify-content:center;gap:8px;font-size:15px;font-weight:700;">
        <span>Java 26.4</span><span style="color:#636366;display:inline-flex;">${arrowRightSvg}</span><span>Bedrock 26.7</span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;padding:4px;border-radius:12px;background:rgba(0,0,0,0.065);font-size:13px;font-weight:600;">
        <div style="height:40px;border-radius:8px;background:#ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.08);display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 6px;">${copy.dirJ2B}</div>
        <div style="height:40px;display:flex;align-items:center;justify-content:center;color:#636366;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 6px;">${copy.ver}</div>
      </div>
      <div style="display:flex;gap:10px;">
        <div style="width:48px;height:48px;border-radius:12px;background:rgba(0,0,0,0.065);color:#636366;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${xSvg}</div>
        <div class="og-cta" style="flex:1;height:48px;border-radius:12px;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 12px;">${copy.start}</div>
      </div>
    </div>

    <!-- Right peeking drop + progress cards -->
    <div style="position:absolute;right:-140px;top:145px;width:410px;display:flex;flex-direction:column;gap:18px;">
      <div class="og-card" style="padding:28px 24px;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center;">
        <span style="color:#000000;">${uploadSvg}</span>
        <div style="font-size:15px;font-weight:700;white-space:nowrap;">${copy.dropLabel}</div>
        <div class="og-cta" style="height:44px;padding:0 26px;border-radius:9999px;font-size:15px;white-space:nowrap;">${copy.selectFile}</div>
      </div>
      <div class="og-card" style="position:relative;overflow:hidden;padding:18px 20px;display:flex;align-items:center;justify-content:space-between;">
        <div style="position:absolute;inset:0 auto 0 0;width:68%;border-radius:inherit;background:#e3e3ea;"></div>
        <div style="position:relative;z-index:1;display:flex;align-items:center;gap:12px;">
          ${grassSvg(48, 12)}
          <div>
            <div style="font-size:15px;font-weight:700;">Texture_16.zip</div>
            <div style="font-size:13px;color:#636366;">142 / 210</div>
          </div>
        </div>
        <div style="position:relative;z-index:1;font-size:22px;font-weight:800;font-variant-numeric:tabular-nums;">68%</div>
      </div>
    </div>

    <!-- Center Swiss 8pt Grid Lockup -->
    <div style="position:absolute;left:270px;top:0;width:660px;height:630px;display:flex;align-items:center;justify-content:center;">
      <div style="display:flex;flex-direction:column;align-items:center;text-align:center;transform:translateY(-16px);">
        <div class="pb-icon">${iconSvg}</div>
        <div style="height:24px;"></div>
        <div style="font-size:72px;font-weight:800;letter-spacing:-0.03em;line-height:1;">PackBridge</div>
        <div style="height:16px;"></div>
        <div style="font-size:24px;font-weight:600;color:#636366;line-height:1.33;max-width:560px;text-wrap:balance;">${copy.subtitle}</div>
        <div style="height:32px;"></div>
        <div style="font-size:16px;font-weight:600;color:#636366;opacity:0.85;">
          <span style="display:inline-flex;align-items:center;gap:8px;"><span>Java</span>${swapSvg}<span>Bedrock</span><span style="opacity:0.5;">·</span><span>.zip / .mcpack</span></span>
        </div>
      </div>
    </div>

    <div class="og-perimeter"></div>
  </div>
</body>
</html>`;
}

function assertValidPng(filePath: string, expectedWidth: number, expectedHeight: number): number {
	const buf = fs.readFileSync(filePath);
	assert.ok(buf.length > 5000, `${filePath} is unexpectedly small (${buf.length} bytes)`);
	assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${filePath} is not a valid PNG`);
	assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR", `${filePath} missing IHDR chunk`);
	assert.equal(buf.readUInt32BE(16), expectedWidth, `${filePath} width mismatch`);
	assert.equal(buf.readUInt32BE(20), expectedHeight, `${filePath} height mismatch`);
	return buf.length;
}

async function main() {
	const browser = findBrowser();
	const iconSvg = fs.readFileSync(path.join(PUBLIC_DIR, "app-icon.svg"), "utf-8");
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "packbridge-og-"));

	const server = http.createServer((req, res) => {
		const url = new URL(req.url || "/", "http://127.0.0.1");
		const lang = url.searchParams.get("lang") || "en";
		const copy = OG_COPY[lang] || OG_COPY.en;
		res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
		res.end(renderHtml(copy, iconSvg));
	});

	try {
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		const { port } = server.address() as AddressInfo;

		for (const lang of Object.keys(OG_COPY)) {
			const outPath = path.join(PUBLIC_DIR, `og-image-${lang}.png`);
			await execFileAsync(
				browser,
				[
					"--headless=new",
					"--disable-gpu",
					"--no-first-run",
					"--no-default-browser-check",
					"--disable-extensions",
					"--force-device-scale-factor=1",
					"--hide-scrollbars",
					"--virtual-time-budget=3000",
					"--window-size=1200,630",
					`--user-data-dir=${tmpDir}`,
					`--screenshot=${outPath}`,
					`http://127.0.0.1:${port}/?lang=${lang}`,
				],
				{ timeout: 30_000 },
			);

			const bytes = assertValidPng(outPath, 1200, 630);
			console.log(`Generated og-image-${lang}.png (1200x630, ${(bytes / 1024).toFixed(1)} KB)`);
		}
	} finally {
		server.close();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
