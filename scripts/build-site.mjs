#!/usr/bin/env node
/**
 * 靜態建置與預覽索引產生腳本（零外部依賴）
 *
 * 用法：
 *   1. 建置正式版：
 *      node scripts/build-site.mjs --mode prod --out dist/prod
 *
 *   2. 建置分支 / PR 預覽版：
 *      node scripts/build-site.mjs --mode preview --slug dev --label dev \
 *        --branch dev --commit <sha> --out dist/preview [--pr-url <url>]
 *
 *   3. 產生預覽列表頁 preview/index.html：
 *      node scripts/build-site.mjs --mode index --gh-pages-dir gh-pages
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_FILES = ['index.html', 'sw.js', 'manifest.webmanifest'];
const STATIC_DIRS = ['icons'];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

function assertSlug(slug) {
  if (!slug || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(slug)) {
    throw new Error(`無效的 preview slug: "${slug}"（只允許小寫英數、-、_）`);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function replaceExact(content, pattern, replacement, label) {
  if (!pattern.test(content)) {
    throw new Error(`找不到預期標記：${label}`);
  }
  return content.replace(pattern, replacement);
}

function copyStaticAssets(srcDir, outDir) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  for (const file of STATIC_FILES) {
    fs.copyFileSync(path.join(srcDir, file), path.join(outDir, file));
  }
  for (const dir of STATIC_DIRS) {
    fs.cpSync(path.join(srcDir, dir), path.join(outDir, dir), { recursive: true });
  }
}

function buildProd(args) {
  const outDir = path.resolve(args.out || 'dist/prod');
  copyStaticAssets(ROOT_DIR, outDir);
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
  console.log(`Built production site -> ${outDir}`);
}

function buildPreview(args) {
  const slug = String(args.slug || '').trim().toLowerCase();
  assertSlug(slug);
  const branch = String(args.branch || slug).trim();
  const label = String(args.label || branch).trim();
  const commit = String(args.commit || '').trim();
  const shortSha = (commit.slice(0, 7) || 'local').replace(/[^a-zA-Z0-9]/g, '');
  const prUrl = typeof args['pr-url'] === 'string' ? args['pr-url'].trim() : '';
  const prTitle = typeof args['pr-title'] === 'string' ? args['pr-title'].trim() : '';
  const builtAt = new Date().toISOString();
  const outDir = path.resolve(args.out || `dist/preview-${slug}`);

  copyStaticAssets(ROOT_DIR, outDir);

  const meta = {
    slug,
    branch,
    label,
    commit,
    shortSha,
    prUrl,
    prTitle,
    builtAt
  };

  // 1) 注入 index.html 的 PREVIEW_META 與預覽版標題／主題色
  const shortName = slug.length <= 10 ? `試用:${slug}` : `試用:${slug.slice(0, 9)}`;
  const indexPath = path.join(outDir, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  html = replaceExact(
    html,
    /const PREVIEW_META = null;/,
    `const PREVIEW_META = ${safeJsonForScript(meta)};`,
    'PREVIEW_META'
  );
  html = replaceExact(
    html,
    /<meta name="theme-color" content="[^"]*" \/>/,
    '<meta name="theme-color" content="#b45309" />',
    'meta theme-color'
  );
  html = replaceExact(
    html,
    /<meta name="apple-mobile-web-app-title" content="[^"]*" \/>/,
    `<meta name="apple-mobile-web-app-title" content="${escapeHtml(shortName)}" />`,
    'meta apple-mobile-web-app-title'
  );
  html = replaceExact(
    html,
    /<title>[^<]*<\/title>/,
    `<title>[試用: ${escapeHtml(label)}] 長輩照護紀錄 | ElderCare Log</title>`,
    'title'
  );
  fs.writeFileSync(indexPath, html, 'utf8');

  // 2) 獨立 manifest.webmanifest，讓手機安裝成獨立的試用 App
  const manifestPath = path.join(outDir, 'manifest.webmanifest');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.name = `[試用] 長輩照護紀錄 (${label})`;
  manifest.short_name = shortName;
  manifest.theme_color = '#b45309';
  manifest.id = './';
  manifest.scope = './';
  manifest.start_url = './';
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 3) 獨立 SW cache prefix 與 version，避免覆蓋正式版或其他預覽版快取
  const swPath = path.join(outDir, 'sw.js');
  let sw = fs.readFileSync(swPath, 'utf8');
  const cachePrefix = `long-care-preview-${slug}-`;
  const cacheVersion = `${cachePrefix}${shortSha}`;
  sw = replaceExact(
    sw,
    /const CACHE_PREFIX = '[^']*';/,
    `const CACHE_PREFIX = '${cachePrefix}';`,
    'sw CACHE_PREFIX'
  );
  sw = replaceExact(
    sw,
    /const CACHE_VERSION = '[^']*';/,
    `const CACHE_VERSION = '${cacheVersion}';`,
    'sw CACHE_VERSION'
  );
  fs.writeFileSync(swPath, sw, 'utf8');

  // 4) 寫入 meta.json 供 preview/index.html 彙整
  fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  console.log(`Built preview site (${label} @ ${shortSha}) -> ${outDir}`);
}

function buildIndex(args) {
  const ghPagesDir = path.resolve(args['gh-pages-dir'] || 'gh-pages');
  const previewRoot = path.join(ghPagesDir, 'preview');
  fs.mkdirSync(previewRoot, { recursive: true });

  const entries = [];
  for (const name of fs.readdirSync(previewRoot)) {
    const metaPath = path.join(previewRoot, name, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (meta && typeof meta.slug === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(meta.slug)) {
        entries.push(meta);
      }
    } catch {
      // 忽略損壞的 meta.json
    }
  }

  // dev 排最前面，其餘依建置時間新到舊
  entries.sort((a, b) => {
    if (a.slug === 'dev') return -1;
    if (b.slug === 'dev') return 1;
    return String(b.builtAt || '').localeCompare(String(a.builtAt || ''));
  });

  const rows = entries.length
    ? entries.map((e) => {
        const title = e.prTitle
          ? `<div class="sub">${escapeHtml(e.prTitle)}</div>`
          : '';
        const prLink = e.prUrl && /^https:\/\/github\.com\//.test(e.prUrl)
          ? `<a class="pill" href="${escapeHtml(e.prUrl)}" target="_blank" rel="noopener">PR</a>`
          : '';
        const ts = e.builtAt ? e.builtAt.replace('T', ' ').slice(0, 16) + ' UTC' : '';
        return `
      <div class="card">
        <div class="card-main">
          <div class="card-title">
            <span class="badge">${escapeHtml(e.slug === 'dev' ? 'DEV' : 'PR')}</span>
            <a class="link" href="./${escapeHtml(e.slug)}/">${escapeHtml(e.label || e.slug)}</a>
            ${prLink}
          </div>
          ${title}
          <div class="meta">分支：<code>${escapeHtml(e.branch || e.slug)}</code> · Commit：<code>${escapeHtml(e.shortSha || '-')}</code>${ts ? ` · 更新：${escapeHtml(ts)}` : ''}</div>
        </div>
        <a class="open-btn" href="./${escapeHtml(e.slug)}/">開啟試用 →</a>
      </div>`;
      }).join('\n')
    : `<div class="empty">目前沒有啟用中的開發試用版。<br>push 到 <code>dev</code> 分支或開啟 PR 後會自動出現在這裡。</div>`;

  const indexHtml = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#b45309" />
  <title>長輩照護紀錄 · 開發試用版列表</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Noto Sans TC", "Segoe UI", sans-serif;
      background: #f3f7f6;
      color: #0f172a;
      line-height: 1.5;
    }
    .wrap { max-width: 720px; margin: 0 auto; padding: 24px 16px 48px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 20px; }
    h1 { margin: 0; font-size: 20px; }
    .prod-link {
      display: inline-block; padding: 8px 14px; border-radius: 10px;
      background: #0f766e; color: #fff; text-decoration: none; font-size: 13px; font-weight: 600;
    }
    .notice {
      background: #fef3c7; border: 1px solid #fcd34d; color: #78350f;
      border-radius: 12px; padding: 12px 14px; font-size: 13px; margin-bottom: 18px;
    }
    .card {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 16px;
      padding: 16px; margin-bottom: 12px;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
      box-shadow: 0 2px 10px rgba(15, 76, 68, 0.05);
    }
    .card-main { min-width: 0; flex: 1 1 260px; }
    .card-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .badge {
      font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px;
      background: #78350f; color: #fffbeb;
    }
    .link { font-size: 16px; font-weight: 700; color: #0f172a; text-decoration: none; }
    .link:hover { text-decoration: underline; }
    .pill {
      font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 999px;
      background: #f1f5f9; color: #334155; text-decoration: none;
    }
    .sub { font-size: 13px; color: #334155; margin-top: 4px; }
    .meta { font-size: 12px; color: #64748b; margin-top: 6px; word-break: break-all; }
    .meta code { background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-size: 11px; }
    .open-btn {
      display: inline-block; padding: 10px 14px; border-radius: 10px;
      background: #b45309; color: #fff; text-decoration: none; font-size: 13px; font-weight: 600;
      white-space: nowrap;
    }
    .empty {
      background: #fff; border: 1px dashed #cbd5e1; border-radius: 16px;
      padding: 28px 16px; text-align: center; color: #64748b; font-size: 14px;
    }
    footer { margin-top: 24px; text-align: center; font-size: 12px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>長輩照護紀錄 · 開發試用版列表</h1>
      <a class="prod-link" href="../">回到正式版</a>
    </header>
    <div class="notice">
      所有試用版皆與正式版<strong>完全隔離</strong>（各自獨立的瀏覽器儲存空間、Service Worker 快取與 PWA 名稱，且預設不會連到正式 Google 試算表）。
    </div>
    ${rows}
    <footer>長輩照護紀錄 · Preview Environments（由 GitHub Actions 自動更新）</footer>
  </div>
</body>
</html>
`;
  const outPath = path.join(previewRoot, 'index.html');
  fs.writeFileSync(outPath, indexHtml, 'utf8');
  console.log(`Generated preview index (${entries.length} active) -> ${outPath}`);
}

const args = parseArgs(process.argv.slice(2));
switch (args.mode) {
  case 'prod':
    buildProd(args);
    break;
  case 'preview':
    buildPreview(args);
    break;
  case 'index':
    buildIndex(args);
    break;
  default:
    console.error('請指定 --mode prod | preview | index');
    process.exit(1);
}
