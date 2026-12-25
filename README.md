# furnicrazy-web

傢俱瘋（furnicrazy）的網頁：畫面、操作、聲音、等待室、畫房子的編輯器，以及調整傢俱數值的後台。

## 專案報告

- `index.html` 是遊戲，`editor.html` 是畫房子的編輯器，`workshop.html` 是傢俱後台。
- 介面有中文和英文，由網址的 `lang` 決定：`en` 開頭的語言代碼（`en`、`en-US`、`en-GB`）是英文；`zh` 開頭的、沒有帶的、看不懂的都是台灣繁體中文。不同語言的人可以在同一個房間，伺服器只送代號，句子由各自的網頁組。傢俱後台只有中文。
- 電腦用鍵盤，按鍵可以自己改；手機左手拇指移動，右手按鈕攻擊。
- iPhone 和 iPad 加入主畫面後，從主畫面打開就是全螢幕；Android 的首頁和對戰選單裡有「全螢幕」按鈕。
- 傢俱後台要用 Google 帳號登入，只有伺服器名單上的人進得去。可以單獨看一件傢俱、做每個動作、調整數值、並排比較、存版本，也可以直接用調過的數值試玩。數值清單、上下限和效果都來自 `furnicrazy-core`，新增傢俱不用改後台。
- 聲音全部由程式合成，沒有音檔。只有看得到的東西會出聲。
- 自己的傢俱一按鍵就動：網頁用跟伺服器相同的規則先算，收到伺服器的結果再校正。
- 看不到的地方是黑的，計算方式跟規則相同，邊緣有柔和的漸層。傢俱、人和狗照自己的高度用同一個漸層，所以是一點一點露出來的。漸層的寬度在 `src/render/sight_shade.ts` 的 `SHADE`。

| 資料夾 | 內容 |
|---|---|
| `src/render` | 立體畫面。只讀「要畫什麼」，不知道規則 |
| `src/play` | 按鍵、對戰的預測與播放、練習模式 |
| `src/net` | 連線與接回 |
| `src/account` | 傢俱後台的登入。登入狀態存在瀏覽器裡，重開頁面不用再登入 |
| `src/audio` | 聲音的配方和播放 |
| `src/ui` | 首頁、等待室、對戰畫面、手機按鈕、結算、聊天 |
| `src/words` | 畫面上的字，中文和英文各一份，以及從網址判斷語言 |
| `src/editor` | 畫房子的編輯器 |
| `src/tuning` | 數值的草稿、版本、跟正式數值的差別，以及照規則試打的量測 |
| `src/workshop` | 傢俱後台的畫面 |

## 架設 SOP

需要 Node.js 26。

```bash
npm ci
npm run dev
npm test
npm run build
```

`VITE_SERVER` 指定遊戲伺服器的網址，預設是 `http://localhost:8080`。`VITE_GOOGLE_CLIENT_ID` 是傢俱後台在 Google 的用戶端編號，要跟伺服器的 `GOOGLE_CLIENT_ID` 一樣。本機開發時沒有設定，後台就不鎖；正式網站沒有設定，誰都進不去。

要同時修改 `furnicrazy-core` 時，把它放在旁邊的資料夾，執行 `npm install --no-save ../furnicrazy-core`。

部署到 GitHub Pages：在 repo 的設定裡把 Pages 的來源設成 GitHub Actions，並新增 Actions 變數 `VITE_SERVER` 和 `VITE_GOOGLE_CLIENT_ID`。之後推送到 `main` 就會自動部署。

---

# furnicrazy-web (English)

The web client of furnicrazy: drawing, controls, sound, lobby, a house editor, and a back office for tuning the furniture.

## Project Report

- `index.html` is the game, `editor.html` the house editor, `workshop.html` the back office.
- The pages are in Chinese or English, by `lang` in the address: any kind of `en` (`en`, `en-US`, `en-GB`) is English; any kind of `zh`, nothing at all and whatever is unknown is Traditional Chinese. Players of one room may read different languages: the server sends codes, and each page puts them into words. The back office is in Chinese only.
- Computers use the keyboard, with keys of one's choice; phones use the left thumb to move and buttons on the right.
- On iPhones and iPads the game fills the screen when it is opened from the home screen; on Android there is a button for that on the first page and in the menu of a match.
- The back office takes a sign-in with Google, and only accounts on the server's list get in. It shows a single piece of furniture and everything it can do, and lets its numbers be tuned, compared side by side, kept as versions, and tried out in a match. The list of numbers, their bounds and their effects come from `furnicrazy-core`; a new piece needs no change here.
- All sounds are synthesised, there are no sound files. Only what is in sight can be heard.
- Own furniture answers at once: the page runs the same rules as the server and is corrected by what the server says.
- What cannot be seen is black, computed like in the rules, with a soft edge. Furniture, people and dogs take the same shade, each by its own height, so they come out of the dark bit by bit. The width of the edge is `SHADE` in `src/render/sight_shade.ts`.

| Folder | Contents |
|---|---|
| `src/render` | Drawing. Knows what to draw, not the rules |
| `src/play` | Keys, prediction and playback of a match, practice |
| `src/net` | Connecting and reconnecting |
| `src/account` | Signing in to the back office. It is kept in the browser and survives closing the page |
| `src/audio` | Recipes for sounds, and playing them |
| `src/ui` | First page, lobby, match, phone buttons, results, chat |
| `src/words` | What the pages say, once in Chinese and once in English, and which one an address asks for |
| `src/editor` | House editor |
| `src/tuning` | Draft and versions of the numbers, how they differ from the published ones, and measurements made with the rules |
| `src/workshop` | The back office |

## Setup Guide

Requires Node.js 26.

```bash
npm ci
npm run dev
npm test
npm run build
```

`VITE_SERVER` is the address of the game server, `http://localhost:8080` unless set. `VITE_GOOGLE_CLIENT_ID` is the client id of the back office at Google, the same as the server's `GOOGLE_CLIENT_ID`. Without it the back office is open while developing, and shut for everybody on a published page.

To change `furnicrazy-core` at the same time, put it in the folder next to this one and run `npm install --no-save ../furnicrazy-core`.

To deploy on GitHub Pages, set the source of Pages to GitHub Actions in the repository's settings and add the Actions variables `VITE_SERVER` and `VITE_GOOGLE_CLIENT_ID`. Every push to `main` then deploys.
