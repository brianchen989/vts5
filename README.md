# VocaTale 前端模擬版

本階段依最終系統規格完成 HTML、CSS 與原生 JavaScript ES Modules 前端。登入、資料存取和故事內容皆使用本機模擬服務；目前不連接 Firebase、GitHub API 或外部 AI。

## 本機預覽

在此資料夾開啟終端機並執行：

```powershell
py -m http.server 4173
```

開啟 `http://localhost:4173`，按「以模擬帳號開始」。

## 可操作流程

- 首頁查看每日新字、到期複習、熟練數量與最近故事。
- 字庫頁可搜尋、依分類或熟練度篩選，手動新增單字，或匯入 CSV／TXT。
- 開始學習會模擬產生單字卡、目標字加粗文章及每批最多 6 字的複習文章；內容不呼叫 AI。
- 按「完成今日複習」或「還不熟悉」更新模擬 SRS 進度；間隔為 1、3、7、21 天，日期採 Asia/Taipei。
- 設定頁可調整抽字方式、風格標籤及自訂提示。資料以 `localStorage` 保存在目前瀏覽器。
- 登出會回到模擬登入頁；再次登入後可繼續本機資料。

舊版存在瀏覽器的 Gemini API Key 不會被讀取或上傳；設定頁只會提示使用者清除舊值。資料服務集中在 `js/modules/dataService.js`，之後可替換為 Firebase adapter。
