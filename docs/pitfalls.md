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

### Hover 改變幾何尺寸時的 Hitbox 嚴格包含（防來回抖動）

- **不變量**：任何由 `hover` / `mouseenter` 觸發的位移、探頭（peek）或展開，新狀態的可互動區域（`pointer-events: auto`）必須嚴格包含舊狀態的觸發區域。
- **踩雷機制**：若容器預設 `pointer-events: none` 而僅子元素（如 `.post-toc-rail`）可互動，探頭或展開將子元素推離原位時，原游標位置會落入死區，引發 `mouseleave` → 縮回 → `mouseenter` 無限抖動。
- **解法**：過渡／中間狀態（如 `#floating-toc.is-peeking`）即需開啟 `pointer-events: auto` 涵蓋整個新舊聯集；展開後以透明緩衝 hitbox（如 `#floating-toc.is-open:not(.is-pinned)::after`）包覆面板與邊框縫隙，防止邊緣誤收合。

### 跨斷點／條件式互動的 `cursor` 狀態不對稱

- 當同一個元件（例如 `<button class="toc-rail-toggle">`）僅在特定視窗斷點或狀態下可點擊（例如窄版與未 pinned 的寬版可點擊展開／收合，而 pinned 的寬版忽略 click），不要將 `cursor: pointer` 無條件套用在不具點擊互動的狀態。
- 應在非互動狀態（如 `#floating-toc.is-pinned .toc-rail-toggle`）顯式指定 `cursor: default`，並將 `cursor: pointer` 嚴格限定在可互動的斷點或狀態 selector 內，確保視覺提示（affordance）與實際行為一致。

### 條件式狀態守衛（`:not(...)`）的權重污染

- **原則**：在 `:hover` 等互動偽類上附加排除守衛（如 `:not(.is-hover-locked)`、`:not(.is-pinned)`）時，一律以零權重的 `:where(...)` 包裹（如 `&:hover:where(:not(.is-hover-locked))`），確保互動偽類維持同權重並依 LVHA（`:hover` → `:active`）順序覆蓋。
- **踩雷機制**：`:not(...)` 會將內部 selector 計入 specificity，導致 `:hover` 權重高於同層 `:active`／`:focus-visible`；當游標同時處於 `:hover` 與 `:active` 時，按下回饋會被 `:hover` 蓋掉。
- **驗證習慣**：新增狀態鎖或條件守衛時，需測試跨狀態連續路徑（如 `切換狀態 → 離開 → 重新 hover → active 按住`），避免只測單一狀態而漏掉重疊偽類衝突。

## 建置與工具鏈 (Build & Tooling)

### Stylus `@import` 建置快取

- 修改被 `themes/frame/source/css/style.styl` `@import` 的子檔時，增量 `npm run build` 可能不會重編 `public/css/style.css`。
- 驗證 CSS 變更需跑 `npm run clean && npm run build`。
