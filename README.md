# Kirari Art Club — GitHub 版（v79，扁平結構）

> 注意：呢個 repo 係扁平結構。相片檔案全部喺根目錄，`index.html` 直接搵 `xxx.jpg`，唔係 `assets/xxx.jpg`。原因係第一次上傳時，`assets/` 入面嘅檔案被攤平咗上傳去根目錄。為咗等網站即刻用到，`index.html` 已經改咗做搵根目錄，內容、文案、設計規則同 v79 一樣。
>
> 如果日後想還原原版 `assets/` 結構，要同時做兩樣：將 51 個相片檔案搬返去 `assets/`，再將 `index.html` 入面 69 處路徑改返 `assets/`。

## 結構
- `index.html` — 網站主頁（v79，路徑已改做根目錄）
- `*.jpg` / `*.png` / `*.mp4` — 全部圖片、logo、影片，喺根目錄
- `auth.html` / `register.html` / `mypage.html` / `members.css` / `members.js` / `config.js` — 會員系統檔案，同 `index.html` 同一層
- `config.js` 入面嘅 Supabase URL 同 key 仲係 placeholder，未填。主網站照常睇到，但會員登入／報名功能要等 Supabase 開好、填返先用到。

## GitHub Pages
Repo → `Settings` → `Pages` → Source 揀 `Deploy from a branch`，Branch 揀 `main` / `root`，Save。等 1–2 分鐘，網站網址係 `https://kirariartclub-glitch.github.io/Kirari/`。
