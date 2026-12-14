# 系統測試與驗收報告

- 專案：VocaTale（`brianchen989/vts5` 本機工作副本）
- 規格：最終系統規格書 v1.0（2026-12-04）＋[系統規格修訂增補 v1.1](../specification/系統規格修訂增補_v1.1.md)
- 程式版本：`main`；工作區含未提交修改，尚未上傳 GitHub；`main` 相對 `origin/main` ahead 1
- 報告日期：2026-12-11（Asia/Taipei）
- 學生操作表：[學生操作測試檢核表.csv](學生操作測試檢核表.csv)
- AI 技術表：[AI技術檢核表_修正重測.csv](AI技術檢核表_修正重測.csv)

## 結果摘要

學生操作表 17 項均依使用者先前回報整理為「通過」。原 CSV 填寫「測試／ok」；這些是修正前部署版本的人工回報，並非本次本機程式修改後的回歸證據。本次修改後，S001–S017 仍需在手動上傳並部署的版本回歸。

AI 技術表：靜態符合 16 項、靜態不符 1 項、未測試 1 項、不適用 2 項。另完成本機 JavaScript 語法檢查，以及匯入統計、SRS 排程、模擬學習完成重送冪等檢查；這些結果不等同 Firebase 雲端實測。

## 規格與基礎標準覆蓋

| 規格／案例 | 判定 | 依據 |
|---|---|---|
| FR-01、Google 登入、訪客限制；S001–S006 | 舊部署版依使用者回報通過；修正版未回歸 | OAuth、授權網域及最新部署均未由本次登入實測 |
| FR-02、資料 UID 隔離；S007–S012、S016 | 程式與 Rules 靜態符合；雲端未驗 | 新 Rules 尚未在 Firebase Console 發布或核對 |
| FR-03、Gemini 生成；規格依增補 v1.1 | BYOK 設計符合修訂方向；真實 API 未測 | Key 僅留瀏覽器，Gemini 呼叫及 Key 限制待使用者驗證 |
| FR-04–FR-06、偏好與字庫匯入；S007–S012 | 程式修正後靜態符合 | 設定路徑、`updatedAt`、來源欄位、錯誤統計及 transaction 已檢視；雲端寫入待驗 |
| FR-07–FR-09、排程與生成；S013–S014 | 本機邏輯檢查通過，生成品質待驗 | 模擬排程檢查通過；Gemini、手機和文章品質未實測 |
| FR-10、SRS 完成與冪等；S015 | 模擬資料檢查通過，Firestore 未驗 | 同一 mock run 重送不重複推進；雲端 transaction/Rules 待發布後驗 |
| FR-11、故事保存與重讀；S016 | 靜態符合，雲端未驗 | 故事新增頂層欄位且 query 限最近 10 筆 |
| FR-12、錯誤處理/RWD；S003、S009、S013、S017 | 靜態複核符合；裝置與 API 異常未實測 | 加入 30 秒逾時及完成錯誤提示；手機與斷網測試待回歸 |
| 基礎覆蓋 A1–E4 | 依 AI 技術表逐項追蹤 | 靜態檢查不視為授權、部署或安全實測 |

## 問題、修正與重測

| 項目 | 初次結果 | 修正 | 本次重測／證據 |
|---|---|---|---|
| T003–T004 Firestore profile/settings | 靜態不符 | 偏好改存 `users/{uid}/settings/preferences`，加入 `updatedAt`；登入時遷移舊內嵌偏好 | 檢視 firebaseService.js 與 Rules；Firebase 雲端讀回待驗 |
| T005–T006 匯入 | 靜態不符 | 加入來源及格式錯誤/重複統計；重複檢查改為分批 transaction，只新增缺少文件 | 匯入器邏輯檢查通過；CSV/TXT UI 與併發雲端寫入待驗 |
| T009、T014 Gemini/API 失敗 | 靜態不符 | Gemini 請求加入 30 秒逾時與網路錯誤訊息；更新進度失敗不顯示完成成功 | 靜態複核通過；未呼叫真實 Gemini API，也未注入斷網/429 |
| T010、T017 逐字回饋與 studyRuns | 靜態不符 | 新增逐字不熟悉標記；以 run transaction 原子更新 SRS 和完成狀態，重送不重複更新 | mock run 重送檢查通過；Firestore transaction/Rules 尚未部署驗收 |
| T011 故事文件 | 靜態不符 | 新增 `title`、`targetWords`、`studyRunId`，歷史查詢改為最近 10 筆 | 程式與 Rules 靜態複核通過；雲端讀回待驗 |
| T012–T013 AI 架構衝突 | 舊 v1.0 不符 | 依使用者決定保留 BYOK，新增 v1.1 修訂增補；Key 不寫 Firestore、不跨裝置同步，明示瀏覽器風險 | 規格與程式靜態比對通過；真實 Key 呼叫未測 |
| T016 刪除入口 | 原表列靜態不符 | 確認站內刪除入口不是必要需求，判為不適用；保留本人 Rules 刪除權限供資料清理 | 依規格範圍判定；未新增產品功能 |
| T018 索引檔 | 原表列靜態不符 | 目前只有 `createdAt` 單欄排序，無複合索引需求，判為不適用 | 靜態檢視目前 query；如增加複合查詢再建立索引 |
| T019、T020 部署/備份 | 未測試／靜態不符 | 未代替使用者推送或部署；保留手動上傳流程 | 本地 git 狀態仍 ahead 1 且有未提交修改；正式網址與備份待確認 |

## 本機重測紀錄

- JavaScript：`js/` 全部 `.js` 檔案執行 `node --check`，通過。
- 匯入器：有效字、大小寫重複、缺單字列及 source 統計檢查通過。
- SRS：忘記後 stage 1 並於隔日到期、台北日期到期篩選及 stage 5 排除檢查通過。
- 模擬學習 run：首次完成更新 stage；同一 run 再送回傳已完成且不重複更新，通過。
- Git：`git diff --check` 通過；目前仍有未提交及未上傳檔案。
- 未執行 Firebase Rules 編譯器/Emulator，也未登入 Firebase、呼叫 Gemini、發布 Rules 或部署 GitHub Pages。

## 未完成及限制

1. 將本機修改手動上傳到 GitHub，確認 GitHub Pages 正式網址及新版本載入。
2. 在 Firebase Console 發布此工作副本的 `firestore.rules`。因設定路徑和 story/studyRun schema 已變更，未發布新 Rules 前，雲端功能可能被拒絕。
3. 部署後由使用者以自己的 Google 測試帳號回歸 S001–S017，特別是 S007–S010、S013–S016 的同步、匯入、逐字標記和完成進度；確認另一裝置讀回一致。
4. 使用者自行輸入 Gemini Key，測試 Key、生成、逾時/配額錯誤，並確認每台裝置的 Key 各自設定。不要把私人 Key 貼到報告或提交至 GitHub。
5. T019 正式 Pages 網址、Firestore Rules 部署狀態及雲端 transaction 均待實際環境驗收。

## 展示判定

**NOT_READY（待部署後回歸）**：原部署版 17 項學生操作由使用者回報通過；然而本次涉及 Firestore 路徑、Rules、studyRuns 與 Gemini 錯誤處理的修改尚未上傳及雲端實測。完成 GitHub Pages 更新、發布 Rules，並由使用者回歸核心同步與學習流程後再重新判定。展示驗收不等於正式上線安全認證。學生確認：待確認。
