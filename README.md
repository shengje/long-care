# long-care

長輩長照紀錄 PWA：攝入、排出、血壓與血氧／體溫／脈搏及重要記事的快速記錄與總覽。

## 線上網址

- **正式版（`main`）**：https://shengje.github.io/long-care/
- **開發試用版列表**：https://shengje.github.io/long-care/preview/
- **`dev` 分支預覽**：https://shengje.github.io/long-care/preview/dev/
- **PR 預覽**：`https://shengje.github.io/long-care/preview/pr-<編號>/`

## 開發版／正式版部署機制

透過 [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) 自動部署到 `gh-pages` 分支：

| 觸發事件 | 部署位置 | 行為 |
| --- | --- | --- |
| `push` 到 `main` | `/` | 更新正式版，保留既有 `preview/` |
| `push` 到 `dev` | `/preview/dev/` | 更新 `dev` 試用版並更新 `/preview/` 列表 |
| `pull_request`（針對 `main` 或 `dev`）開啟／更新／重開 | `/preview/pr-<編號>/`（若來源分支為 `dev` 則共用 `/preview/dev/`） | 部署試用版並在 PR 留言（或更新）預覽網址 |
| `pull_request` 關閉／合併 | `/preview/pr-<編號>/` | 自動刪除該 PR 預覽目錄並更新 PR 留言（`dev` 不會被刪除） |

> 安全防護：來自 fork 的 PR 不會執行具有寫入權限的部署流程。

### 試用版隔離保護

每個試用版在建置時（[`scripts/build-site.mjs`](scripts/build-site.mjs)）與執行期都會與正式版完全隔離：

- **獨立資料空間**：`localStorage` 改用 `eldercare_app_v2_preview_<slug>`，預設為乾淨的本機模式，不會讀寫正式版資料，也不會預設連到正式 Google 試算表。
- **獨立離線快取**：正式版 `sw.js` 跳過 `/preview/` 路徑，且各環境只清理自己 `CACHE_PREFIX` 前綴的舊快取（正式版 `long-care-v*`、預覽版 `long-care-preview-<slug>-*`）。
- **明確視覺與 PWA 區隔**：頂部顯示「開發試用」琥珀色橫幅（含分支／Commit、隔離提示與返回連結），並使用獨立的 `manifest.webmanifest` 名稱與 `#b45309` 主題色，避免安裝到手機桌面時與正式版混淆。

## 首次啟用設定（GitHub 網頁操作一次）

1. 到儲存庫 **Settings → Actions → General → Workflow permissions**，確認已勾選 **Read and write permissions**。
2. 合併本設定到 `main`（確認 Actions 已成功跑完並建立 `gh-pages` 分支）後，到 **Settings → Pages → Build and deployment → Source**，將部署分支從 `main` 切換為 **`gh-pages`**、目錄 **`/ (root)`**，按 Save。

## 本機驗證建置腳本

```bash
# 建置正式版輸出
node scripts/build-site.mjs --mode prod --out dist/prod

# 建置預覽版輸出（範例）
node scripts/build-site.mjs --mode preview --slug dev --label dev --branch dev --commit local --out dist/gh-pages/preview/dev
node scripts/build-site.mjs --mode index --gh-pages-dir dist/gh-pages
```

## 版本管理

每次正式進版時，請同步更新：
- `index.html` 中的 `APP_VERSION` 與 `APP_VERSION_DATE`
- `sw.js` 中的 `CACHE_VERSION`（維持 `long-care-v<版本號>` 格式）
