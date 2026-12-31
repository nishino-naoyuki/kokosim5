# KokoSim 5 引継ぎ資料：3D表示の改善（選手・球場・観客・モーション編集）

**作成日**: 2026年12月24日
**プロジェクト**: `c:\Users\pc\OneDrive - Asojuku\00_JOB\96_repo\kokosim5`
**前提資料**: `doc/claude_handover_2026-12-17.md`（全体の設計原則・ファイル構成は必ずこちらも読むこと）
**Git**: `main` は `origin/main` と同期済み（`b44e6d5` を 2026-12-23 にプッシュ）。本資料は未コミット。

---

## 1. ユーザーの依頼と方針

ユーザーが挙げた問題点：

1. バッター・ピッチャーのポリゴンがしょぼい
2. 球場がリアルではない
3. 観客がリアルではない
4. 投球モーション・バッティングモーションを編集できるようにしたい

ユーザーの承認：**前回提案した推奨案で進めてよい**と回答済み。

### 推奨案（承認済み）

| 項目 | 方針 |
| :--- | :--- |
| モーション編集 | キーフレームを JSON に外出しし、開発専用の編集ページを作る（関節スライダー・タイムライン・ライブプレビュー）。保存は Vite 開発サーバー経由で `public/` へ書き戻す。本番は JSON の読み込み・書き出し |
| 観客 | `THREE.InstancedMesh` で低ポリの人物を大量配置。ヒット時の揺れ・立ち上がり演出も追加。重複している `createGrandstandCrowdTexture()`（`match3d.ts` と `match3d.backup.ts`）は整理 |
| 選手 | 3D キャラクターモデル（glTF/GLB）に差し替え。既存のボーン名・階層にマッピング。描画は `MeshToonMaterial` ＋輪郭線でセルシェーダ風を維持 |
| 球場 | 寸法データ（`stadium.ts` の都道府県別実測値）は維持し、見た目（屋根・看板・照明塔・芝/土テクスチャ）を手続き的に追加 |

**優先順位**：モーション編集 → 観客 → 選手 → 球場

**絶対条件**：描画の変更で**物理判定を変えないこと**。フェンス・壁の形状、ストライクゾーン、リリース位置（`getReleaseWorldPosition`）は物理の入力なので、変更時は関連テストで回帰確認する。

---

## 2. 現状のソース確認結果

| 領域 | 実装の実態 |
| :--- | :--- |
| 野手・審判・捕手 | `src/render/matchPlayers.ts`：`THREE.*Geometry` のプリミティブ約90個で組んだボーン付きリグ。顔・ユニフォーム等はキャンバステクスチャ |
| 打者 | `src/render/batterRig.ts`（3Dボーンリグ、`batterBoneData.ts` のフレームデータで駆動）と `src/render/batterAnimeRig.ts`（11キーフレームを 2D キャンバスに描画、`BATTER_11_KEYFRAMES`） |
| ピッチャー | `src/render/pitcherAnimeRig.ts`：2D アニメ人体スプライトをカラー ID マスクで合成。3D メッシュではない |
| 球場 | `src/render/stadium.ts` の `buildStadium()` が手続き生成。寸法は `PREFECTURE_STADIUMS`（47都道府県） |
| 観客 | 1枚の塗りテクスチャ（`createGrandstandCrowdTexture()`）を傾斜メッシュに貼っているだけ。人の形はない |
| キーフレームの場所 | `public/batting/pose_data_v6.json`（96コマ、打撃）、`batterBoneData.ts`、`BATTER_11_KEYFRAMES`、投手フォームは `pitcherAnimeRig.ts`。**正本は未確定** |
| 既存の確認ページ | `public/batting_storyboard.html`、`public/sprite_viewer.html`（編集ページの参考になる） |
| バックアップ | `src/render/` に `batterRig.ts.bak`、`batterRig.ts.bak2`、`batterBoneData.backup.ts`、`match3d.backup.ts`（整理対象。削除は要確認） |

テスト：`npm test` 146件 PASS、`npx vite build` 成功（2026-12-23 時点）。

---

## 3. キャラクターモデルの調査と選定

### 候補の確認結果（ライセンスは配布ページで確認済み）

| 候補 | ライセンス | 形式 | 評価 |
| :--- | :--- | :--- | :--- |
| plewr「3D Rigged Character」 | CC0 | GLB（`characterRIGGED.glb` 993 kB）ほか | 低ポリの基本形。未ダウンロード |
| **Kenney「Blocky Characters」** | **CC0**（`License.txt` で確認） | **GLB** 18体（a〜r）、各 約111 KB | **ダウンロード・展開済み（下記）** |
| Quaternius「LowPoly RPG Characters」 | CC0 | FBX / OBJ / Blend（GLB なし） | GLB 変換が必要 |
| Barnabe Wild「Low-poly rigged character」 | CC0 | ZIP（中身未確認） | IK 付きリグ。PS1 風 |
| Standout 7「LOWPO」 | **独自規約**（再配布不可・AI 学習不可） | FBX / GLB 等 | **CC0 ではないため同梱は不可** |

**Mixamo**：フォーラムの情報では商用ゲームでの利用は可能だが、**再配布が禁止**とされている。ブラウザゲームはモデルを配信するため、使用は避ける方針（公式 FAQ での最終確認は未実施）。

### ユーザーの選択：Kenney「Blocky Characters」

- **ダウンロード許可**：ユーザーが「ダウンロードする」と回答済み。
- **取得元**：https://opengameart.org/content/blocky-characters （作者 Kenney、CC0）
- **ファイル**：`kenney_blocky-characters_2.0.zip`（2,148,510 バイト）
- **保存場所（一時）**：`C:\Users\pc\AppData\Local\Temp\claude\s\478584557436\scratchpad\kenney_dl\`
  - zip 本体：同フォルダ直下
  - 展開先：同フォルダ内 `extracted\`
  - **注意**：scratchpad は一時フォルダで、再起動や整理で消える可能性がある。プロジェクトに残すなら、下記の手順でコピーが必要。
- **未実施**：プロジェクトへのコピーはまだ。`public/models/` への配置は、ユーザーの確認後に行う。

### Kenney モデルの中身（重要）

- **GLB**：`Models\GLB format\character-a.glb` 〜 `character-r.glb`（各 約111 KB）
- **テクスチャ**：`Models\GLB format\Textures\texture-a.png` 〜 `texture-r.png`
- **ライセンス**：`License.txt`（CC0。商用可。クレジット表記は任意）
- **アニメーション**：27 個（`static`、`idle`、`walk`、`sprint`、`sit`、`drive`、`die`、`pick-up`、`emote-yes`、`emote-no`、`holding-right`、`holding-left`、`holding-both`、`holding-right-shoot`、`holding-left-shoot`、`holding-both-shoot`、`attack-melee-right`、`attack-melee-left`、`attack-kick-right`、`attack-kick-left`、`interact-right`、`interact-left`、`wheelchair-sit`、`wheelchair-move-forward`、`wheelchair-move-back`、`wheelchair-move-left`、`wheelchair-move-right`）
- **骨格（最重要の制約）**：**スキン（骨格で皮膚を動かす仕組み）はなし**。ノードの親子関係だけで、次の8パーツで構成されている。
  - `root`、`torso`、`head`、`arm-left`、`arm-right`、`leg-left`、`leg-right`
  - 肘・膝・手首・肩・脊椎の分節がない。

### この制約による影響

- 既存の `rigBones`（約15関節：骨盤・脊椎・肩・肘・股関節・膝・足首）と **1対1では対応しない**。
- 既存の打撃・投球のキーフレームは、**そのままでは再現できない**（肘・膝がない）。
- モーション編集機能は、Kenney の8パーツ単位での編集になる。細かい編集が必要なら、次のいずれか：
  1. **Blender で Kenney のモデルにボーンを入れ直す**（見た目はブロック調のまま、関節を増やせる）
  2. **ボーン付きの別モデルに替える**（plewr の `characterRIGGED.glb` など。ただし見た目は別）

**未決定**：上記 1 と 2 のどちらで進めるか。ユーザーへの確認が必要。

---

## 4. ユーザーとのやり取りで決まったこと

- 前回提案の推奨案は**すべて承認**。
- ファイルのダウンロード・外部への送信は、**事前にファイル名・取得元・サイズを示して許可を得る**こと（ユーザーの指示）。
- 回答は**日本語**。
- ライセンスは**必ず配布ページ（または同梱の License）で確認**してから使う。検索結果の要約だけで判断しない。

---

## 5. 次のステップ（提案）

### 直近（ユーザー確認待ち）

1. **Kenney モデルをプロジェクトに取り込んでよいか**
   - 取り込み先：`public/models/kenney-blocky/`（`character-a.glb` ＋ `texture-a.png` ＋ `License.txt`）
   - 提案：まず `character-a` 1体だけを配置し、読み込みと表示を確認する。
2. **骨格の方針**（Kenney のまま 8 パーツで進める ／ Blender でボーンを入れ直す）

### 実装タスク（上記の承認後）

1. **モーション編集（最優先）**
   - キーフレームの正本を決める（`pose_data_v6.json` ／ `batterBoneData.ts` ／ `BATTER_11_KEYFRAMES` ／ 投手フォーム）。**未確定**。
   - キーフレームを JSON に外出し。
   - 開発専用の編集ページを作る（`public/batting_storyboard.html` を参考に）。
   - 既存テストの `strike_zone_physics.test.ts`、`match_engine.test.ts` で回帰確認。
2. **観客**：`InstancedMesh` で人物を配置。重複関数を整理。
3. **選手**：GLB 読み込みの仕組みを作り、`character-a` でボーン（Kenney の8パーツ）に対応づける。
4. **球場**：見た目の追加（寸法・フェンス形状は変えない）。
5. **整理**：`.bak` 系ファイルの削除（削除前に内容を確認し、ユーザーに許可を得る）。

---

## 6. 作業上の注意

- **Git**：OneDrive 配下のため、`git add -A` が失敗する場合がある。個別ファイル指定で `git add <path>` を使う。コミット・プッシュはユーザーの指示があったときのみ。
- **テスト**：変更後は必ず `npm test` と `npx vite build` の両方を実行する。
- **型チェック**：OneDrive 配下では遅いため注意（`npm run typecheck`）。
- **ダウンロード**：外部からのファイル取得は、ユーザーの許可を得てから行う。取得したアーカイブは専用の空フォルダに展開し、中のスクリプトは実行しない。
- **ライセンス**：CC0 以外（Standout 7 など）はゲームに同梱しない。使用するモデルの License ファイルを `public/models/` 配下に残す。
- **画面確認**：ソースのみでは見た目の品質は判断できない。`npm run dev` でブラウザ確認し、スクリーンショットをユーザーに送ってもらうのが効率的。

---

## 7. 参考リンク

- Kenney Blocky Characters：https://opengameart.org/content/blocky-characters
- plewr 3D Rigged Character（CC0）：https://plewr.itch.io/3d-rigged-character
- Standout 7 LOWPO（独自規約）：https://standout7.itch.io/lowpo-base
- Quaternius LowPoly RPG Characters（CC0）：https://opengameart.org/content/lowpoly-rpg-characters
- Barnabe Wild Low-poly rigged character（CC0）：https://barnabe-wild.itch.io/low-poly-rigged-characters
- Mixamo（再配布制限の確認が必要）：https://community.adobe.com/t5/mixamo-discussions/mixamo-faq-licensing-royalties-ownership-eula-and-tos/td-p/13234775

---

## 8. 新しいスレッドの最初のプロンプト例

> このプロジェクト（KokoSim 5）の3D表示改善を引き継ぎます。まず `doc/claude_handover_2026-12-17.md` と `doc/claude_handover_characters_2026-12-24.md` を読み、設計原則・ファイル構成・現状・未決定事項を把握してください。特に、Kenney の Blocky Characters（scratchpad 内に展開済み）が**スキンのない8パーツ構造**であることを踏まえ、次の判断をユーザーに確認してから進めてください：(1) プロジェクトへの取り込み（`public/models/kenney-blocky/` に `character-a` 1体）の可否、(2) 骨格を 8 パーツのまま使うか Blender でボーンを入れ直すか、(3) キーフレームの正本。把握できたら、モーション編集（JSON 外出し＋編集ページ）から着手する計画を提案してください。
