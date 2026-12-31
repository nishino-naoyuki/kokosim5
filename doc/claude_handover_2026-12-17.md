# KokoSim 5（高校野球シミュレーション5）Claude 引継ぎ資料

**作成日**: 2026年12月17日  
**対象リポジトリ**: `https://github.com/nishino-naoyuki/kokosim5.git`  
**ブランチ / HEAD**: `main` / `b44e6d5`（ローカルコミット済み・`origin/main` より `ahead 1` 未プッシュ）

---

## 1. プロジェクト概要・技術スタック

プレイヤーが高校野球部の監督となり、育成・練習機材整備・オーダー編成・3D試合采配を通じて甲子園優勝を目指すブラウザ向けシミュレーションゲームです。

- **言語 / フレームワーク**: TypeScript 5.6 + Vite 6 + Three.js 0.170（Vanilla TS、React等フレームワーク不使用）
- **テスト**: Vitest 2.1（Node 環境、現在 **10ファイル / 146テスト全件 PASS**）
- **永続化**: 現在は `localStorage` (`kokosim5.save.v1`)。Phase 4 で Firebase / Firestore 同期予定（`firebase ^11.0.0` 導入済み）
- **画面構成（全10画面）**: `src/main.ts` のハッシュルーティングで `setup`, `entrance`, `graduation`, `main`, `players`, `training`, `order`, `facility`, `records`, `match` を切替

---

## 2. 開発コマンド・環境上の注意点

```powershell
# 開発サーバー起動 (http://localhost:5173/)
npm run dev

# 全単体テスト実行（約6秒で完了）
npm test

# プロダクションビルド検証（約6秒・高速）
npx vite build

# 型チェック（※OneDrive配下では node_modules 読み込みが非常に遅いため注意）
npm run typecheck
```

### Windows / OneDrive 環境の注意点
- ワークスペースが OneDrive 配下にあるため、OneDrive クライアントが停止していると `git add -A` 等で `fatal: mmap failed: Invalid argument` が出る場合があります（個別ファイル指定 `git add <path>` で回避可能）。
- 変更後は必ず **`npm test`** と **`npx vite build`** の両方が通ることを確認してください。

---

## 3. 設計上の重要原則（引き継ぐべき不変条件）

1. **物理主導（Physics-First）＆ 見た目と判定の100%一致**
   - **投球**: 事前の確率抽選でストライク／ボールを決めず、`src/core/pitch.ts` の `samplePitchLocation()` で投手の制球力・スタミナ・調子・カウント・球種からホームベース通過実座標 `(plateX, plateZ)` を算出。実寸ストライクゾーン（`±0.2535m`, 高さ `0.46m〜1.04m`）との幾何判定でストライク／ボール／死球を決定し、同じ `(plateX, plateZ)` を `src/render/match3d.ts` に渡す（矛盾 0 件を維持）。
   - **打球・守備**: `src/core/battedBallPhysics.ts` と `src/core/fieldingPhysics.ts` で打球軌道（重力・空気抵抗・土/芝反発・フェンス判定）と全9野手の移動・捕球・送球・リレー・走者進塁を物理計算し、結果と3D演出を完全一致させる（捕っていないフライアウト等の矛盾 0 件を維持）。
   - **ベースランニング**: 二塁・三塁到達時間は直線距離ではなく、ベース通過時の外側膨らみ（バナナターン）とコーナー減速を反映済み（2B: `57.8m + 0.38s`、3B: `89.2m + 0.95s`）。
2. **高校野球のリアルな統計バランス（ALL-50 基準）**
   - `tests/strike_zone_physics.test.ts` と `tests/fielding_physics_balance.test.ts` がバランス回帰テストとして機能しています。
   - 現在の基準値（ALL-50・9回平均）:
     - ストライク率: **63.5%**（`control=0`: 52.2% / `control=100`: 75.6%）
     - 球数: **126.9球**（`control=0`: 167.3球 / `control=100`: 102.9球）
     - 与四球: **3.38個**（`control=0`: 9.63 / `control=100`: 0.57）
     - 奪三振: **5.30個** / 安打: **11.05本** / 二塁打: **2.98本** / 本塁打: **0.20本** / 得点: **5.6点**
3. **効果音の差し替え容易性**
   - `src/audio/sfx.ts` はデフォルトで Web Audio API 合成音を鳴らしつつ、`public/sound/sound_config.json` にファイル名を指定すれば `public/sound/` 配下の音声ファイル（`.mp3` / `.wav` / `.ogg` 等）をビルド不要・リロード即反映で優先再生する設計です。

---

## 4. 主要ファイルマップ

| 領域 | ファイルパス | 役割 |
| :--- | :--- | :--- |
| **投球・ストライクゾーン物理** | `src/core/pitch.ts` | 投球軌道、`STRIKE_ZONE_*` 定数、`samplePitchLocation()`、`isPointInStrikeZone()` |
| **打球物理** | `src/core/battedBallPhysics.ts` | 3D打球軌道、土/芝バウンド反発、フェンス直撃・柵越え判定 |
| **9野手守備・走塁物理** | `src/core/fieldingPhysics.ts` | 全9野手の捕球・送球ブレ・エラー・外野中継リレー・走塁判定 |
| **能力変換** | `src/core/abilities.ts` | 球速計算、走者スプリントプロファイル、野手移動プロファイル |
| **試合進行エンジン** | `src/match/engine.ts` | `createLiveMatch()`, `stepPitch()`, イニング進行、ボックススコア・打席履歴記録 |
| **試合型定義** | `src/match/types.ts` | `LiveMatchState`, `PitchOutcome`, `TrackingStats`, `PaResultTile` 等 |
| **3D試合シーン本体** | `src/render/match3d.ts` | Three.js シーン、投球・打球・走塁・守備・出塁済み3Dランナー（`baseRunners`）アニメーション |
| **3D球場マスタ** | `src/render/stadium.ts` | 全国47都道府県球場データ＆3D球場メッシュ生成 |
| **3Dカメラ・リグ** | `src/render/broadcastCamera.ts`, `batterRig.ts`, `fielderRig.ts`, `pitcherAnimeRig.ts`, `matchPlayers.ts` | TV中継カメラワーク、打者・野手・投手・審判・捕手のアニメ調3Dリグ |
| **効果音エンジン** | `src/audio/sfx.ts`, `public/sound/sound_config.json`, `public/sound/README.md` | 6種カスタム差し替え対応SFX＋`AudioContext` 自動アンロック |
| **試合画面UI** | `src/ui/screens/match.ts` | 試合HUD、作戦ドロワー、イニング間チェンジスコアボード、公式リザルト画面、開発者検証パネル |
| **スタイル・エントリ** | `src/ui/app.css`, `src/main.ts` | 全画面CSS、仮想1280×720スケーリング、ルーティング、キー操作（Space / Enter / Esc） |
| **ゲーム全体状態** | `src/game/state.ts` | `GameState`、チーム・日程・資金・施設・`localStorage` 保存 |
| **設計書・仕様書** | `doc/kokosim5_design_document.md`, `doc/stadium_master_specification.md` 他 | 基本設計書および各画面・システム詳細仕様書 |

---

## 5. 直近までに完了済みの機能・修正

1. **物理座標ベース・ストライクゾーン統一 ＆ 高校野球統計バランス調整**（完了・テスト済）
   - ど真ん中ボールバグ、見逃し三振時のスイング誤判定、左打席の内外角反転漏れをすべて解消。
2. **チェンジ後・イニング間ランニングスコアボード表示**（完了）
   - 3アウト交代時に1〜9回（延長対応）のランニングスコアと **R / H / E**、次イニング予告を表示。クリック / `Space` / `Enter` で進行（自動進行ON時は2.6秒後に自動閉鎖）。
3. **打者HUD・公式スコアカードの実データ化**（完了）
   - 打席結果タイルの固定ダミー撤廃、実際の打席結果（三振・ゴロ・飛球・直飛・併殺・犠打・犠飛・安打・二塁打・三塁打・本塁打・四球・死球・失策）を表示。
   - 打者HUDの `AVG` / `HR`、投手 `ERA`、リザルト画面のスコア・ラインスコア・R/H/E・自校打撃成績を実データ連動。
4. **3D出塁済みランナーの常駐表示＆進塁アニメーション**（完了）
   - 一〜三塁の3Dランナー人形を追加し、次打者移行時に消えないよう `setBaseRunners()` で同期。インプレー時の進塁アニメーションも実装。
5. **差し替え可能な効果音システム（6種）**（完了）
   - `catcher_mitt`, `fielder_catch`, `bat_just_meet`, `bat_normal`, `bat_weak`, `fence_hit` を `public/sound/sound_config.json` で差し替え可能に実装。初回ユーザー操作での `AudioContext` 自動アンロック対応済み。
6. **ベースランニング物理（膨らみ距離＋コーナー減速）反映**（完了・テスト済）
   - 三塁打が出すぎる問題を解消し、高校野球水準の二塁打・三塁打・得点バランスへ改善。

---

## 6. 残課題・今後の優先タスク

### 優先度：高（直近のユーザー確認・仕上げ）
1. **GitHub へのプッシュ完了**
   - ローカルの `main` ブランチに未プッシュのコミット `b44e6d5`（＋本引継ぎ資料）があります。GitHub 認証後に `git push origin main` が必要です。
2. **効果音の実機確認 ＆ チューニング / 実音声ファイル導入**
   - ユーザーが「効果音は？」と確認中の状態。実機ブラウザで 🔊 ボタン・投球・ミート3種・捕球・フェンス直撃の聞こえ方を確認し、必要なら音量・音色調整または `public/sound/` への実音声（`.wav` / `.mp3`）配置を行う。
3. **リザルト画面（投手成績）＆ 詳細ボックススコアモーダルの実データ化**
   - `src/ui/screens/match.ts` の以下の箇所にモックアップ時代の固定テキスト（`小林 健`、`松田 秀一`、`小手川 拓也`、`九州国際大付` 等）が残存しているため、`activeMatch.pitcherBoxA/B`・`boxScoreA/B`・`playLog` からの動的生成へ置き換える：
     - `renderOfficialResultScreen()` 内の右ペイン（投手成績テーブル・試合総括スタッツ）
     - `openBoxScoreModal()`（詳細ボックススコア画面全体）

### 優先度：中（クリーンアップ・ゲームループ完成）
4. **試合結果の大会進行・育成状態への反映**
   - 試合終了時（`finish-match`）に勝敗・選手成長（度胸・経験値）・疲労・大会トーナメント進行を `GameState` へ反映する連携の仕上げ。
5. **不要バックアップファイルの整理**
   - `src/render/` 配下の `.bak` / `.backup.ts`（`batterRig.ts.bak`, `batterRig.ts.bak2`, `batterBoneData.backup.ts`, `match3d.backup.ts`）を確認のうえ削除。

### 優先度：低（次フェーズ）
6. **Phase 4: Firebase / Firestore 同期 ＆ 認証・ランキング等**
   - `doc/kokosim5_design_document.md` の Phase 4 設計に沿って実装。

---

## 7. テストファイル一覧（全10ファイル・146テスト PASS）

| テストファイル | 検証内容 |
| :--- | :--- |
| `tests/strike_zone_physics.test.ts` | 実寸ストライクゾーン幾何判定矛盾0件、制球力別(0/50/100)のストライク率・球数・与四球バランス |
| `tests/fielding_physics_balance.test.ts` | 1000打球連続矛盾0件、ALL-50 9回統計バランス、送球コントロール・悪送球検証 |
| `tests/batted_ball_runner.test.ts` | 打球物理・走者到達時間の単体テスト |
| `tests/match_engine.test.ts` | 試合初期化、1球進行、バント、投手交代、伝令、代打、9回完走テスト |
| `tests/match_tournament.test.ts` | トーナメント・大会進行ロジック |
| `tests/stadium.test.ts` | 全国47都道府県球場マスタ・フェンス距離計算 |
| `tests/calendar_pitch.test.ts` | カレンダー進行・投球軌道計算 |
| `tests/pitch_easing.test.ts` | 投球モーション緩急イージング |
| `tests/growth_fatigue.test.ts` | 選手成長・疲労・ケガ確率 |
| `tests/newcomers_monster.test.ts` | 新入生生成・怪物選手出現ロジック |

---

## 8. Claude へ引き継ぐ際の最初のプロンプト例

Claude（Claude Code / Claude Desktop 等）で作業を始めるときは、以下をそのまま送ってください：

> このプロジェクト（KokoSim 5）の作業を引き継ぎます。まず `doc/claude_handover_2026-12-17.md` を読んで全体の設計原則・ファイル構成・残課題を把握してください。把握できたら、現在の状態を確認したうえで最初にどのタスクから進めるか提案してください。
