# AGENTS.md

## 工作流與規範 (Workflow & Rules)

- **預設分段 Commit**：完成修改與驗證後，若沒有特別需要使用者先檢查的項目，直接依邏輯拆成乾淨的 Conventional Commits 提交（無需另行詢問；有需要使用者會手動 rebase）。
- **修改前先查閱踩雷紀錄**：在修改任何與 `docs/pitfalls.md` 或對應 `docs/` 相關的 scope 之前，先閱讀相關紀錄與檔案內的 inline 註解，避免重踩已知的雷。
- **新增或修改動畫先閱讀 Motion 原則**：凡新增或調整 UI 的 `transition` / `animation`，先閱讀 `docs/motion.md` 並一一配對 `themes/frame/source/css/motion.styl` 的 `--ease-*` 與 `--duration-*` token（裝飾性特效除外）。

## 相關文件 (Docs)

- `docs/motion.md` — 全站動畫曲線與時長規範（新增動畫必讀）
- `docs/pitfalls.md` — 已知取捨與踩雷紀錄（版面圖層、互動狀態、建置快取）
- `docs/image-loading.md` — 圖片載入與最佳化規範
- `docs/text_fx.md` — 文字特效用法
- `themes/frame/features/content/README.md` — Floating TOC 模組結構

## 已有紀錄的取捨與雷點 (Trade-offs & Pitfalls)

> 詳細說明已移至 `docs/pitfalls.md`；新增條目請寫入 `docs/pitfalls.md` 並在此維護極簡索引。

- **版面與圖層**：全螢幕覆蓋層鎖捲軸與 `--scrollbar-compensation`；`.mask-border::before` 4px 外框與 `6px` 內縮契約（見 `docs/pitfalls.md#版面與圖層-layout--layering`）。
- **互動與響應式狀態**：`defer` JS 定位元件的首次繪製錯位；hover 變形時的 hitbox 嚴格包含（防來回抖動）；跨斷點／條件式互動的 `cursor` 狀態不對稱；條件式狀態守衛以 `:where(...)` 維持零權重（防蓋過 `:active`）（見 `docs/pitfalls.md#互動與響應式狀態-interaction--responsive-states`）。
- **建置與工具鏈**：Stylus `@import` 增量快取，驗證 CSS 需 `npm run clean && npm run build`（見 `docs/pitfalls.md#建置與工具鏈-build--tooling`）。
