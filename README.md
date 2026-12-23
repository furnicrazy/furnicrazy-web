# furnicrazy-web

傢俱瘋（furnicrazy）的網頁：畫面、操作、聲音、等待室、畫房子的編輯器，以及單獨檢視物件的工作檯。

## 專案報告

- `index.html` 是遊戲，`editor.html` 是畫房子的編輯器，`workshop.html` 是物件工作檯。
- 電腦用鍵盤，按鍵可以自己改；手機左手拇指移動，右手按鈕攻擊。
- 聲音全部由程式合成，沒有音檔。只有看得到的東西會出聲。
- 自己的傢俱一按鍵就動：網頁用跟伺服器相同的規則先算，收到伺服器的結果再校正。
- 看不到的地方是黑的，計算方式跟規則相同，邊緣有柔和的漸層。漸層的寬度在 `src/render/sight_shade.ts` 的 `SHADE`。

| 資料夾 | 內容 |
|---|---|
| `src/render` | 立體畫面。只讀「要畫什麼」，不知道規則 |
| `src/play` | 按鍵、對戰的預測與播放、練習模式 |
| `src/net` | 連線與接回 |
| `src/audio` | 聲音的配方和播放 |
| `src/ui` | 首頁、等待室、對戰畫面、手機按鈕、結算、聊天 |
| `src/editor` | 畫房子的編輯器 |
| `src/workshop` | 物件工作檯 |

## 架設 SOP

需要 Node.js 26。

```bash
npm ci
npm run dev
npm test
npm run build
```

`VITE_SERVER` 指定遊戲伺服器的網址，預設是 `http://localhost:8080`。

要同時修改 `furnicrazy-core` 時，把它放在旁邊的資料夾，執行 `npm install --no-save ../furnicrazy-core`。

部署到 GitHub Pages：在 repo 的設定裡把 Pages 的來源設成 GitHub Actions，並新增 Actions 變數 `VITE_SERVER`。之後推送到 `main` 就會自動部署。

---

# furnicrazy-web (English)

The web client of furnicrazy: drawing, controls, sound, lobby, a house editor, and a workshop for looking at single objects.

## Project Report

- `index.html` is the game, `editor.html` the house editor, `workshop.html` the workshop.
- Computers use the keyboard, with keys of one's choice; phones use the left thumb to move and buttons on the right.
- All sounds are synthesised, there are no sound files. Only what is in sight can be heard.
- Own furniture answers at once: the page runs the same rules as the server and is corrected by what the server says.
- What cannot be seen is black, computed like in the rules, with a soft edge. Its width is `SHADE` in `src/render/sight_shade.ts`.

| Folder | Contents |
|---|---|
| `src/render` | Drawing. Knows what to draw, not the rules |
| `src/play` | Keys, prediction and playback of a match, practice |
| `src/net` | Connecting and reconnecting |
| `src/audio` | Recipes for sounds, and playing them |
| `src/ui` | First page, lobby, match, phone buttons, results, chat |
| `src/editor` | House editor |
| `src/workshop` | Workshop |

## Setup Guide

Requires Node.js 26.

```bash
npm ci
npm run dev
npm test
npm run build
```

`VITE_SERVER` is the address of the game server, `http://localhost:8080` unless set.

To change `furnicrazy-core` at the same time, put it in the folder next to this one and run `npm install --no-save ../furnicrazy-core`.

To deploy on GitHub Pages, set the source of Pages to GitHub Actions in the repository's settings and add the Actions variable `VITE_SERVER`. Every push to `main` then deploys.
