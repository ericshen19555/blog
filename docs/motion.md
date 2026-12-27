# Motion Guidelines（全站動畫規範）

> 新增或修改任何 UI `transition` / `animation` 前，請先閱讀本文件，並一一配對 `themes/frame/source/css/motion.styl` 中的 `--ease-*` 與 `--duration-*` token。

## Tokens

定義於 `themes/frame/source/css/motion.styl` 的 `:root`：

| Token | 值 | 物理語意 |
| :--- | :--- | :--- |
| `--ease-enter` | `cubic-bezier(0.16, 1, 0.3, 1)` | 指數 ease-out：零起跑延遲、快速接近、長尾平滑煞停 |
| `--ease-move` | `cubic-bezier(0.2, 0, 0, 1)` | 強減速對稱感：起點與終點皆在畫面內的平順位移／變形 |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | 加速離場：主動關閉、淡出消失，俐落不拖尾 |
| `--ease-micro` | `ease` | 無空間慣性的純色彩／透明度／陰影微互動 |

| Token | 值 | 用途 |
| :--- | :--- | :--- |
| `--duration-fast` | `150ms` | hover、色彩、框線、按鈕顯示/隱藏 |
| `--duration-exit` | `200ms` | 退場與主動關閉（通常比進場短） |
| `--duration-base` | `240ms` | popup / lightbox 開啟、`☰ ↔ X` 變形、手勢慣性滑出 |
| `--duration-slow` | `300ms` | 大面積／長距離位移（TOC 展開、`.wrapper` 推開、窄版按鈕上下平移） |

## 情境配對表

| 情境 | Easing | Duration | 範例 |
| :--- | :--- | :--- | :--- |
| 進場／展開／滑到定位點 | `--ease-enter` | `--duration-base` / `--duration-slow` | TOC 面板展開、窄版按鈕開合對位、Search / Lightbox 開啟、Tooltip 出現 |
| 畫面內對等平移／變形 | `--ease-move` | `--duration-base` / `--duration-slow` | `.wrapper` 推開、`☰ ↔ X` 圖示變形、Search 框尺寸變化 |
| 主動退場／消失出畫面 | `--ease-exit` | `--duration-exit` | Search popup / Lightbox 關閉、backdrop 淡出 |
| 觸控手勢放手後的滑出 | `--ease-enter` | `--duration-base` | 窄版 TOC 左滑關閉（承接既有初速度，禁用 `--ease-exit`） |
| 純色彩／透明度／陰影 hover | `--ease-micro` | `--duration-fast` / `--duration-exit` | 連結 hover、`.toc-pin`、`.toc-entries a`、按鈕背景框線 |
| 裝飾性／氛圍特效（例外） | 依視覺獨立設定 | 依視覺獨立設定 | `text_fx.styl` 火焰循環、`media.styl` 圖片 blur-up |

## 設計原則

1. **Motion Choreography（連動同步）**：同時移動的耦合元件（例如 TOC 面板與窄版浮動按鈕）應共用同一個 `--ease-*` 與相符的 `--duration-*`，避免體感脫節。
2. **Exit 短於 Enter**：使用者主動關閉時（如 popup / lightbox），退場時長應短於進場（`--duration-exit` `200ms` < `--duration-base` `240ms`）。
3. **滑回定位點 ≠ 離場**：元素收合但終點仍在畫面內（例如窄版 TOC 按鈕從頂部滑回 `.header` 分隔線下方），仍屬於到位煞停，應使用 `--ease-enter`。
4. **尊重 `prefers-reduced-motion: reduce`**：新增覆蓋層或大面積動畫時，記得補上 `transition none` 降級。
