# 株価予測アプリ

日本株の銘柄を指定すると、過去の株価と将来の株価予測をグラフで表示する、個人専用の PWA です。
Next.js (App Router) を Vercel にデプロイして利用します。

> 本アプリの予測情報は投資助言ではありません。投資判断はご自身の責任で行ってください。

## アクセス制限

このアプリは個人専用のため、`src/proxy.ts` で全ルート(`/login` を除く)にログインを
要求しています。未ログインのリクエストは `/login` にリダイレクトされます。

当初は Basic 認証で保護していましたが、iOS で「ホーム画面に追加」した PWA
(スタンドアロン表示)では Safari とは別の独立したコンテナになるため認証情報が
引き継がれず、さらに 401 応答に対する Basic 認証ダイアログ自体が表示されないことが
多いという問題があり、**ログインフォーム + 署名付きセッション Cookie 方式**
(`src/app/login/page.tsx` / `src/lib/auth/`)に切り替えました。一度ログインすれば
Cookie は同じコンテナ内で保持されるため、PWA を再起動しても(Cookie の有効期限内は)
再ログイン不要です。

`BASIC_AUTH_USER` / `BASIC_AUTH_PASSWORD`(ログイン画面で入力する ID/パスワード、
env var 名は移行前のまま)と `SESSION_SECRET`(Cookie 署名用の秘密鍵)が必要です。
いずれか欠けている場合はすべてのリクエストを拒否します(fail closed)。

### ローカル開発

```bash
cp .env.local.example .env.local
# .env.local に BASIC_AUTH_USER / BASIC_AUTH_PASSWORD / SESSION_SECRET / JQUANTS_API_KEY を設定
npm run dev
```

[http://localhost:3000](http://localhost:3000) を開くと `/login` にリダイレクトされるので、
設定した ID/パスワードでログインします。

### Vercel へのデプロイ(初めての方向け手順)

Vercel はこのアプリを公開するためのホスティングサービスです。GitHub アカウントがあれば
無料(Hobby プラン、クレジットカード不要)で使えます。以下は初回のみ必要な手順です。

1. **Vercel アカウント作成**
   - https://vercel.com/signup を開き、「Continue with GitHub」を選択
   - このリポジトリがある GitHub アカウントでログインし、連携を許可する

2. **プロジェクトのインポート**
   - Vercel のダッシュボードで「Add New...」→「Project」
   - リポジトリ一覧から `my-claude-dev/stock-forecast-app` を選択して「Import」
     (表示されない場合は「Adjust GitHub App Permissions」からアクセスを許可)
   - Framework Preset は自動で「Next.js」になるので変更不要

3. **環境変数の設定(これを忘れると `/login` から先に進めません)**
   - 同じ画面の「Environment Variables」で以下を追加
     - `BASIC_AUTH_USER` : 好きなユーザー名
     - `BASIC_AUTH_PASSWORD` : 好きなパスワード(推測されにくいもの)
     - `SESSION_SECRET` : ランダムな長い文字列(`openssl rand -base64 32` 等で生成)
     - `JQUANTS_API_KEY` : [J-Quants](https://jpx-jquants.com/) のダッシュボード(設定 » APIキー)で発行した API キー
   - 「Deploy」をクリック
   - 既にデプロイ済みのプロジェクトに後から追加する場合は、Settings → Environments →
     Production の「Environment Variables」から追加し、追加後に Redeploy してください
     (環境変数の変更は新しいビルドから反映されます)

4. **公開するブランチの切り替え**
   - 開発中のコードは `main` ではなく `claude/stock-forecast-app-design-kdhyz1` ブランチにあるため、
     最初の Production デプロイはビルドに失敗しますが問題ありません
   - プロジェクトの「Settings」→「Git」→「Production Branch」を
     `claude/stock-forecast-app-design-kdhyz1` に変更して保存
   - 「Deployments」タブの最新デプロイの「...」メニューから「Redeploy」を実行

5. **動作確認**
   - デプロイ完了後に発行される `https://xxxxx.vercel.app` のような URL を開く
   - `/login` にリダイレクトされるので、手順 3 で設定した ID/パスワードを入力してログイン
   - 「株価予測アプリ」というホーム画面が表示されれば成功

以後はこのブランチに push するたびに自動で再デプロイされます。将来 `main` に機能をマージしたら、
Production Branch を `main` に戻すか、そのまま運用するかを選べます。

## コマンド

```bash
npm run dev     # 開発サーバー起動(webpack)
npm run build   # 本番ビルド(webpack)
npm run start   # 本番サーバー起動
npm run lint    # ESLint
npm run test    # 単体テスト(Vitest)
```

Next.js 16 は既定で Turbopack を使いますが、Service Worker のビルドを担う
`@serwist/next` が現時点で Turbopack 未対応のため、`--webpack` を指定しています。
(Turbopack 対応の `@serwist/turbopack` は執筆時点で experimental のため見送りました)

## PWA 対応

- `src/app/manifest.ts` : Web App Manifest(`/manifest.webmanifest`)
- `src/app/sw.ts` : Service Worker のソース(ビルド時に `public/sw.js` へバンドル、Git管理外)
- `src/app/icon.tsx` / `apple-icon.tsx` / `icons/*` : アプリアイコン(`next/og` の `ImageResponse` でコード生成、画像ファイルは未使用)

Basic 認証の対象から `manifest.webmanifest` / `sw.js` / `icon` 系のパスのみ除外しています。
ブラウザによっては manifest 等を認証情報なしで取得しようとし、保護したままだと
「ホーム画面に追加」が失敗する場合があるためです。アプリ名・アイコン・キャッシュ用の
汎用コードのみが公開され、実際のページ・株価データ・予測結果は引き続き Basic 認証で保護されます
(`src/proxy.ts` 参照)。開発中は `disable: true` にしており、Service Worker は本番ビルドでのみ有効です。

## テスト・CI

`src/lib/` 配下のロジック(銘柄コード検証・予測計算・J-Quants レスポンス解析)は Vitest で単体テスト済みです
(`npm run test`)。外部APIへの実通信はモックしており、ネットワークには依存しません。

`.github/workflows/ci.yml` により、`main` への push と Pull Request で
lint・test・build が自動実行されます。

## 開発状況

- [x] プロジェクト初期セットアップ(雛形作成・Basic 認証・セキュリティヘッダー)
- [x] 銘柄コード入力 → 過去株価・将来予測グラフ表示(`/` → `/stocks/[code]`)
- [x] PWA 対応(manifest・Service Worker・アイコン)
- [x] 単体テスト・CI(GitHub Actions)整備
- [x] Vercel へのデプロイ
- [x] J-Quants API への切り替え
- [x] 銘柄名での検索
- [x] 移動平均線(5日/25日)の重ね描画
- [x] 予測モデルの高度化(指数平滑法)
- [x] 銘柄詳細画面に会社名を表示
- [x] 予測グラフに信頼区間(予測レンジ)の帯を追加

### データソースと予測方式について

日本株の日次終値は [J-Quants API](https://jpx-jquants.com/)(JPX公式)の
`/v2/equities/bars/daily` から取得しています(`src/lib/stocks/jquantsClient.ts`)。
`JQUANTS_API_KEY` 環境変数が必要です。

銘柄コード(4桁)に加えて、会社名での検索にも対応しています。`/v2/equities/master`
(銘柄マスタ、全プランで利用可能)から取得した一覧を `/api/stocks/search` で
前方一致・部分一致検索し(`src/lib/stocks/jquantsListedInfo.ts`)、ホーム画面で
入力に応じて候補を表示します。取得に失敗した場合は検索候補が出ないだけで、
4桁コードの直接入力は引き続き機能します。同じ銘柄マスタを使って銘柄詳細画面
(`/stocks/[code]`)の見出しにも会社名を表示します(`findCompanyName` 関数)。
取得に失敗した場合は会社名を省略し、銘柄コードのみ表示します。

> **注記**: J-Quants API V2 の公式リファレンスサイトは、開発時点でこの環境から
> 到達できず(DNS解決不可)、レスポンスのフィールド名を一次情報で確認できていません。
> `jquantsClient.ts` の `extractBars` / `pickString` / `pickNumber` は、ラッパーキー
> (`daily_quotes` / `daily_bars` / `bars` / `data`)や日付・終値のキー名の候補を
> 複数チェックする防御的な実装にしてあります。想定外のレスポンス形式の場合は
> `console.error` でレスポンスの先頭部分をログ出力するので、Vercel の Logs で
> 実際のJSON構造を確認し、必要なら候補キーを追加してください。

J-Quants 無料プランは直近約12週間分のデータを提供しないため(実機で確認した
400エラーのメッセージより判明)、その期間は [Yahoo!
ファイナンスの非公式チャートエンドポイント](https://query1.finance.yahoo.com/v8/finance/chart/)
(登録不要)から補完を試みます(`src/lib/stocks/yahooFinanceClient.ts` /
`stockHistory.ts`)。非公式のため将来的に仕様変更・ブロックされる可能性があり、
失敗した場合は J-Quants のみのデータ(直近約3ヶ月の空白あり)に自動的に
フォールバックします。

予測は直近30営業日の終値に線形回帰を当てはめ、**直近の実績値を起点に(シームレスに)**
90営業日先まで延長するフェーズ1の方式です(`src/lib/forecast/linearRegression.ts`)。
終値の推移だけでなく、[Frankfurter API](https://frankfurter.dev/)(ECB公式レート、
登録不要)から取得した米ドル/円の為替レートも説明変数に加えた重回帰分析を行い、
為替の影響を統計的に除いた「純粋な価格トレンド」を傾きとして採用しています
(`src/lib/stocks/fxClient.ts`)。

為替データが取得できない、または直近30営業日分を揃えられない場合は、
**Holtの線形指数平滑法**にフォールバックします。固定ウィンドウ全体の平均的な
傾きを見る単純な線形回帰と異なり、直近の値動きほど重みを大きくしながら
レベル・トレンドを逐次更新する手法で、途中でトレンドが変化した場合に
追従しやすくなります。平滑化係数(α・β)は、直近データへの当てはまり誤差が
最小になる組み合わせを総当たりで探索して選んでいます
(`fitExponentialSmoothingTrend` 関数)。

加えて、グラフには5日・25日の単純移動平均線を重ねて表示しています
(`src/lib/forecast/movingAverage.ts`)。こちらは予測の計算には使っておらず、
あくまで値動きの参考情報です。

予測線が「単調な一本線」に見えて実際の値動きらしくないという指摘を受け、
予測の不確実性を表現する**信頼区間の帯**を追加しています。帯の幅は
直近30営業日の当てはめ誤差(残差の標準偏差)から算出し、予測先になるほど
`√(何営業日先か)` に比例して広がります(統計的には「約68%の確率でこの
範囲に収まる」という目安に相当)。将来の値動きをランダムに捏造して
ギザギザに見せているわけではなく、あくまで実績のばらつきに基づく
誤差の目安です。チャートの実装メモですが、このグラフで使っている Recharts
(v3系)は `LineChart` に `Area` 要素を混在させても描画されない挙動が
確認できたため、`ComposedChart` に切り替えて描画しています
(`src/components/StockChart.tsx`)。

なお、**将来の為替レート自体は予測していません**(直近レートで横ばいと仮定)。
為替を予測に使うのは「過去の値動きから為替の影響を取り除いて純粋なトレンドを
見積もる」ためであり、為替の先行き予想を株価に反映しているわけではない点にご注意
ください。債券相場やニュースなど、為替以外の要因は考慮していません(自由に使える
信頼性の高い無料データソースが見つからなかったため)。

実績データが検索時点より古い場合、実績と予測のあいだに空白期間が生じます。
予測はあくまで参考情報であり、投資助言ではありません。
