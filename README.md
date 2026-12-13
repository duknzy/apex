# APEX PACE

F1 マシンの走行映像とテレメトリーと一緒に勉強に集中し、学習ログを記録する PWA です。

## 公開 URL

https://apex-pace-f1.web.app

## 開発

```bash
bun install
bun run dev
```

依存関係は `bun.lock` で管理しています。`npm install` では esbuild の
peer dependency 競合が発生するため、bun を使用してください。

## ビルド・デプロイ

```bash
bun run build
bun run deploy
```

デプロイ先は Firebase Hosting の `apex-pace-f1` プロジェクトです（`.firebaserc`）。
初回のみ Firebase CLI へのログインが必要です。

```bash
firebase login
```

## データの保存について

- 未ログイン時は、学習データをブラウザの localStorage に端末ごとに保存します。
- ヘッダーの「Google同期ログイン」から Google アカウントでログインすると、
  Firebase Authentication + Cloud Firestore（`apex-pace-f1` プロジェクト）に
  学習データが保存され、複数の端末で同期できます（再読み込み時に最新化）。
- ログイン前に端末内へ保存したデータは、自動ではクラウドに移行されません。
- `firebase.json` には Hosting / Authentication / Firestore の設定が含まれます。
  `bun run deploy` でまとめてデプロイできます。
