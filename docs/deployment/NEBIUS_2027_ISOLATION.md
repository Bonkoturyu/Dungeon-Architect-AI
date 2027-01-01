# Nebius AI Builder Hackathon 2027 - 開発分離計画

- 開発ブランチ: `hackathon/nebius-2027`
- 基準: `568eedf0fe9468b13f122fca55e71eb9fac7157b` (2027-01-01 の main)
- 公開済み DAAI / Deploy Now 審査版・既存 main のリリースは変更しない。
- 提出期間: 2026-12-19 03:00 JST ～ 2027-03-12 05:00 JST（公式規約）。大会用の大幅な機能追加はこの期間のコミットとして記録する。最終提出時は `nebius-2027-submission` タグを固定する。

## 環境分離

| 項目 | 既存版 | Nebius 専用版 |
|---|---|---|
| ソース | main | hackathon/nebius-2027 |
| デプロイ | 既存 Cloudflare Pages / Deploy Now | 独立した大会用プロジェクト・URL（未作成） |
| 推論 | 従来の OpenAI | Nebius Token Factory API 直接呼び出し（未実装） |
| 資格情報 | 既存 OPENAI_API_KEY | 専用サーバー側 NEBIUS_API_KEY（未設定） |
| ローカル作業 | 既存作業ディレクトリ | 独立した checkout、独立した依存キャッシュと .dev.vars |
| 保存 | 既存公開版の保存領域 | 専用 URL と実装時の専用保存名前空間 |

- 初回のブランチ作成コミットには Cloudflare の公式スキップ指示 `[CF-Pages-Skip]` を使用する。既存の Pages プロジェクトへの自動プレビューを意図しない。
- 既存 Cloudflare の実設定はダッシュボード未認証のため未確認。**次の実装 Push 前に** Settings → Build → Branch control にて本番ブランチ main を維持し、プレビュー除外に `hackathon/nebius-2027` を追加済みか確認する（既存の他ブランチ設定を保存）。分離完了まではローカル作業のみ、または同じ公式スキップ指示のコミットを使用する。手動デプロイ・Deploy Hook は利用しない。
- 大会用の独立した Pages プロジェクトを作る場合は、上記除外を確認後に別名・別 URL・大会用ブランチ指定で新規作成。既存 production/preview bindings、既存 Deploy Now の公開 URL、課金設定、main には手を加えない。
- API キーは作業環境にもコピーしない。Nebius 用資格情報は本人の許可と取得後、サーバー側の Secret にのみ設定する。secret 未設定の環境は実推論を行わない。APIキー、入力プロンプトや個人データを提出資料・コミットに含めない。既存の .gitignore は .dev.vars* と .env.* を除外する。

## 実装前の確認

- 現在の Pages Functions: `functions/api/design-intent.js`, `functions/api/natural-edit.js`。両方の hosted inference を Nebius Token Factory に移植し、外部ルーターや OpenAI へのフォールバックを行わない。既存のオフライン処理は別扱いにし、Nebius 利用の証拠を明示する。
- 現在の公開版の振る舞いとテストを基準として記録し、正常・NG テスト（未設定、期限切れ/無効キー、429、5xx、タイムアウト、不正応答、入力検証）を追加する。
- API の差し替えのみで終えず、ダンジョン生成→経路・構造検証→改善提案・修復を候補に、大幅な機能向上を測定する。具体仕様は次の作業で決定する。
- 提出物: 公開 OSS リポジトリ、root LICENSE (Apache-2.0)、README、独立した動作デモ、3分以内の英語説明動画、差分・テスト記録。
- ローカル起動は専用ポート (run-ui: 8011 / Vite: 4174) に分離。従来の DAI_LOCAL_API_BASE / DAI_PUBLIC_URL は参照せず、`DAI_NEBIUS_API_BASE` で明示したループバック HTTP オリジンのみ許可。未設定は両 API を503で停止する。公開URL・リダイレクトへの転送は禁止。旧公開版向け smoke スクリプトは大会ブランチで実行しない。
- Nebius 推論・大会用クラウドデプロイは未実装・未実施。

公式参照:
- https://nebiusaibuilderhackathon.devpost.com/rules
- https://developers.cloudflare.com/pages/configuration/branch-build-controls/
