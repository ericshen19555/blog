# Trade-offs & Pitfalls（已知取捨與踩雷紀錄）

> 修改相關 scope 前請先查閱對應條目與檔案內的 inline 註解。新增踩雷紀錄時，依主題補入本文件，並同步在 `AGENTS.md` 的索引補一行摘要。

## 版面與圖層 (Layout & Layering)

### 全螢幕覆蓋層與捲軸位移

- 背景鎖捲動一律透過 `window.ModalLayer.lockScroll(key)` / `unlockScroll(key)`（共用 `html.is-scroll-locked` 與 `--scrollbar-compensation`）。
- 不要自行對 `html` / `body` 寫 `overflow: hidden`，也不要依賴 `scrollbar-gutter: stable`（對 `position: fixed` 的 `.mask-border::before` 無效，捲軸消失時仍會右移）。
- 貼齊右邊界的 `fixed` 覆蓋層需計入 `--scrollbar-compensation`。

### 外框與圖層契約

- `.mask-border::before` 佔用四周 4px（`--layer-frame: 30`）。
- 在其下方的固定元件（如 TOC `--layer-toc: 20`）需內縮 `6px`，避免被外框裁切。

## 互動與響應式狀態 (Interaction & Responsive States)

### JS 定位元件的首次繪製錯位（未載入完閃跳）

- 依賴 `defer` JS 量測 DOM（如 `.header` 高度）決定位置的 `fixed` 元件，在 `DOMContentLoaded`、字型載入或瀏覽器捲動還原完成前，會先以 CSS fallback 繪製而錯位（例如浮動按鈕先蓋到 logo 再跳下來）。
- 應以 CSS 預設隱藏（如 `:not(.is-rail-ready)`）待初次量測完成後顯示，並監聽 `load`、`pageshow`、`document.fonts.ready` 與 `ResizeObserver` 補同步。

### 跨斷點／條件式互動的 `cursor` 狀態不對稱

- 當同一個元件（例如 `<button class="toc-rail-toggle">`）僅在特定視窗斷點或狀態下可點擊（窄版 `@media (max-width: 700px)` 為點擊展開按鈕；寬版改為 hover 展開並忽略 click），不要將 `cursor: pointer` 無條件寫在共用 base style。
- 應在非互動的 base 狀態顯式指定 `cursor: default`，並將 `cursor: pointer` 嚴格限定在對應的 media query 或互動狀態 selector 內，確保視覺提示（affordance）與實際行為一致。

## 建置與工具鏈 (Build & Tooling)

### Stylus `@import` 建置快取

- 修改被 `themes/frame/source/css/style.styl` `@import` 的子檔時，增量 `npm run build` 可能不會重編 `public/css/style.css`。
- 驗證 CSS 變更需跑 `npm run clean && npm run build`。
