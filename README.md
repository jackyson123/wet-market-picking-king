# 街市揀餸王

教人喺街市揀新鮮食材嘅遊戲＋工具（廣東話、繁體中文）。

## 內容

- **36 樣食材圖鑑**：菜、魚、海鮮、肉、乾貨、菇類，逐樣有紙藝圖、點睇／點聞／點摸、新鮮警號、當造月份表、參考價、保存貼士同煮法建議（點煮、招牌餸、配咩餸）。
- **四種遊戲**（各 8 題）：揀餸挑戰、當造季節測驗、價錢估算、影相認餸，答啱有紙屑慶祝、計分同六級稱號（街市新手 → 揀餸王）。
- **每日挑戰**：每日一題（日期種子，同一日人人同一題），完成後可複製成績同朋友比拼，完成後自動上傳排行榜。
- **成就收藏**：12 個徽章、36 格圖鑑收藏進度。
- **買餸清單**：快手加餸、自訂項目、改數量、剔走已買、自動估算總價，可複製成文字貼去其他 app。
- 主頁有 Three.js 紙藝街市場景，按當前月份自動列出今期當造食材。

## 收費／帳戶

全部免費，唔使登入、唔使畀錢。遊戲進度（分數、收藏、徽章、清單）只儲喺用家自己瀏覽器嘅 localStorage；暱稱同排行榜分數先會上傳伺服器。

## 網上功能（API）

前端用 4 秒逾時連線，攞唔到就用本地後備，唔會令遊戲停低。

| 端點 | 作用 |
| --- | --- |
| `GET /api/leaderboard` | 頭 50 名 `{entries: [{name, score, date}], total}` |
| `POST /api/leaderboard` | 上傳分數 `{name, score, date}`；同時更新玩家數（`jsw:players` set）同完成次數（`jsw:completions` counter） |
| `GET /api/daily` | 今日每日挑戰 `{date, seed, foodId, food, foodName, type, typeName}`；揀題公式同前端本地日期種子一模一樣（FNV-1a hash 過 `YYYY-M-D`），伺服器有冇返都係同一題 |
| `POST /api/report` | 報錯 `{type, note, food}`，type：錯價錢／錯季節／錯煮法／其他；在 GitHub 開一個 Issue 通知擁有人 |
| `GET /api/stats` | 玩法統計 `{players, completions}` |
| `assets/foods.json` | 36 樣食材公開資料（連煮法建議） |
| `assets/og-cover.png` | 分享封面圖（1200×600） |

Redis key 前綴係 `jsw:`（`jsw:lb`、`jsw:players`、`jsw:completions`、`jsw:reports`），同填詞王（`tcw:`）同歇後語共用同一個免費 Upstash 資料庫都唔會撞。

## 環境變數（Vercel）

| 變數 | 用途 | 未設定會點 |
| --- | --- | --- |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN`（或 `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`） | Upstash Redis（排行榜、統計） | 排行榜／統計回 503 `KV_UNAVAILABLE`，遊戲本地功能唔受影響 |
| `GITHUB_REPO` | 報錯 Issue 嘅 repo，例如 `jackyson123/xxx` | 報錯回 503 `REPORT_NOT_CONFIGURED` |
| `GITHUB_TOKEN` | 細分 token，Issues 讀寫權限，限 repo | 報錯回 503 `REPORT_NOT_CONFIGURED` |

每日挑戰唔使 KV、唔使 token，只讀 `assets/foods.json`。

## 部署（Vercel）

1. 將呢個資料夾嘅內容推上 GitHub repo（`index.html` 喺 repo 根目錄）。
2. 喺 Vercel 新增 Project，揀呢個 repo，Framework Preset 揀 **Other**（或留空），唔使設定 Build Command 同 Output Directory。
3. 喺 Vercel Storage 連結 Upstash Redis（同填詞王共用現有免費資料庫 `upstash-kv-blue-button` 就得，唔使開新），再喺 Environment Variables 設定 `GITHUB_REPO` 同 `GITHUB_TOKEN`。
4. Deploy 完成即有公開連結；`vercel.json` 已設定 `api/daily.js` 打包 `assets/foods.json`。

## 技術

- 單一 `index.html`（約 178 KB），所有遊戲邏輯同內容都係內聯 JavaScript；`assets/foods.json`（36 樣食材）同 `assets/og-cover.png`（分享封面）係獨立檔案。
- 唯一外部依賴係 CDN（版本已鎖定）：Three.js 0.147.0 + three.quarks 0.10.5（jsDelivr）同 Google Fonts（LXGW WenKai TC、Noto Sans TC）。3D 場景載入唔到時有後備靜態版面，遊戲其他功能不受影響。
- 後端係 Vercel Serverless Functions（`api/*.js`），用 `@vercel/kv`（Upstash Redis）。`index.html` 唯一改過匯出版本嘅地方係兩個 OG 標籤：匯出時將封面圖內聯成 data URI（WhatsApp／Facebook 抓取器讀唔到），改為指去 `assets/og-cover.png`，其餘內容同匯出一模一樣。
