# 分帳小幫手

多人共用的旅行分帳網頁。朋友點邀請連結即可使用，不用註冊。

## 建立 Firebase（只需做一次）

1. 開啟 https://console.firebase.google.com ，用 Google 帳號「建立專案」。Google Analytics 可關閉。
2. 「建構 → Authentication → 開始使用 → 登入方式」，啟用「匿名」。
3. 「建構 → Firestore Database → 建立資料庫」，選正式版模式，地區選 asia-east1（台灣）。建立後地區不能改。
4. 在 Firestore 的「規則」分頁貼上 `firestore.rules` 全部內容，按「發布」。
5. 「專案設定 → 一般 → 你的應用程式」，新增「網頁」應用程式，複製 `firebaseConfig`。
6. 把它貼進 `config.js`，取代 `null`。

## 部署

整個資料夾是靜態網站，可放在 Firebase Hosting（`npx firebase-tools deploy --project 你的專案ID`）或 GitHub Pages。

## 注意

- 拿到帳本邀請連結的人可以看和改該帳本。
- 匯率來自 fawazahmed0/currency-api，是參考值，記帳時可自行修改。
- 原型裡的單機帳本不會自動上傳到雲端。
