# furnicrazy-web

傢俱瘋（furnicrazy）的網頁：畫面、操作、等待室，以及單獨檢視物件的工作檯。

## 專案報告

- `index.html` 是遊戲，`workshop.html` 是物件工作檯。
- 自己的傢俱一按鍵就動：網頁用跟伺服器相同的規則先算，收到伺服器的結果再校正。
- 看不到的地方是黑的，計算方式跟規則相同，邊緣有柔和的漸層。漸層的寬度在 `src/render/sight_shade.ts` 的 `SHADE`。

| 資料夾 | 內容 |
|---|---|
| `src/render` | 立體畫面。只讀「要畫什麼」，不知道規則 |
| `src/play` | 按鍵、對戰的預測與播放、練習模式 |
| `src/net` | 連線與接回 |
| `src/ui` | 首頁、等待室、對戰畫面、結算、聊天 |
| `src/workshop` | 物件工作檯 |

## 架設 SOP

需要 Node.js 26，以及放在旁邊資料夾的 `furnicrazy-core`。

```bash
npm install
npm run dev
npm test
npm run build
```

`VITE_SERVER` 指定遊戲伺服器的網址，預設是 `http://localhost:8080`。

---

# furnicrazy-web (English)

The web client of furnicrazy: drawing, controls, lobby, and a workshop for looking at single objects.

## Project Report

- `index.html` is the game, `workshop.html` the workshop.
- Own furniture answers at once: the page runs the same rules as the server and is corrected by what the server says.
- What cannot be seen is black, computed like in the rules, with a soft edge. Its width is `SHADE` in `src/render/sight_shade.ts`.

| Folder | Contents |
|---|---|
| `src/render` | Drawing. Knows what to draw, not the rules |
| `src/play` | Keys, prediction and playback of a match, practice |
| `src/net` | Connecting and reconnecting |
| `src/ui` | First page, lobby, match, results, chat |
| `src/workshop` | Workshop |

## Setup Guide

Requires Node.js 26 and `furnicrazy-core` in the folder next to this one.

```bash
npm install
npm run dev
npm test
npm run build
```

`VITE_SERVER` is the address of the game server, `http://localhost:8080` unless set.
