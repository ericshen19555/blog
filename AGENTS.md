# AGENTS.md

## 工作流與規範 (Workflow & Rules)

- **預設分段 Commit**：完成修改與驗證後，若沒有特別需要使用者先檢查的項目，直接依邏輯拆成乾淨的 Conventional Commits 提交（無需另行詢問；有需要使用者會手動 rebase）。
- **修改前先查閱踩雷紀錄**：在修改任何與下方「已有紀錄的取捨與雷點」或對應 `docs/` 相關的 scope 之前，先閱讀相關紀錄與檔案內的 inline 註解，避免重踩已知的雷。
- **新增或修改動畫先閱讀 Motion 原則**：凡新增或調整 UI 的 `transition` / `animation`，先閱讀 `docs/motion.md` 並一一配對 `themes/frame/source/css/motion.styl` 的 `--ease-*` 與 `--duration-*` token（裝飾性特效除外）。

## 相關文件 (Docs)

- `docs/motion.md` — 全站動畫曲線與時長規範（新增動畫必讀）
- `docs/image-loading.md` — 圖片載入與最佳化規範
- `docs/text_fx.md` — 文字特效用法
- `themes/frame/features/content/README.md` — Floating TOC 模組結構

## 已有紀錄的取捨與雷點 (Trade-offs & Pitfalls)

> **維護原則**：當本節條目膨脹（例如超過 5–6 條或單條內容變長）時，應將條目拆移至 `docs/` 依主題分類，並把本節改成極簡索引，避免污染日常上下文。

1. **全螢幕覆蓋層與捲軸位移**：背景鎖捲動一律透過 `window.ModalLayer.lockScroll(key)` / `unlockScroll(key)`（共用 `html.is-scroll-locked` 與 `--scrollbar-compensation`）。不要自行對 `html` / `body` 寫 `overflow: hidden`，也不要依賴 `scrollbar-gutter: stable`（對 `position: fixed` 的 `.mask-border::before` 無效，捲軸消失時仍會右移）。貼齊右邊界的 `fixed` 覆蓋層需計入 `--scrollbar-compensation`。
2. **外框與圖層契約**：`.mask-border::before` 佔用四周 4px（`--layer-frame: 30`），在其下方的固定元件（如 TOC `--layer-toc: 20`）需內縮 `6px`，避免被外框裁切。
3. **Stylus `@import` 建置快取**：修改被 `themes/frame/source/css/style.styl` `@import` 的子檔時，增量 `npm run build` 可能不會重編 `public/css/style.css`；驗證 CSS 變更需跑 `npm run clean && npm run build`。
4. **JS 定位元件的首次繪製錯位（未載入完閃跳）**：依賴 `defer` JS 量測 DOM（如 `.header` 高度）決定位置的 `fixed` 元件，在 `DOMContentLoaded`、字型載入或瀏覽器捲動還原完成前，會先以 CSS fallback 繪製而錯位（例如浮動按鈕先蓋到 logo 再跳下來）。應以 CSS 預設隱藏（如 `:not(.is-rail-ready)`）待初次量測完成後顯示，並監聽 `load`、`pageshow`、`document.fonts.ready` 與 `ResizeObserver` 補同步。
