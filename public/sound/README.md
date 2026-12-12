# カスタム効果音（sound フォルダ）設定ガイド

このフォルダ（`public/sound/`）に音声ファイル（`.mp3` / `.wav` / `.ogg` / `.m4a` 等）を置き、
同じフォルダ内の `sound_config.json` にファイル名を指定すると、デフォルトの合成音の代わりにその音声が再生されます。

※空文字 `""` のまま、またはファイルが存在しない場合は自動的にデフォルトの効果音が鳴ります。
※設定変更後はブラウザをリロードするだけで反映されます（ビルド不要）。

## 効果音キー一覧

| キー名 | 説明 |
| :--- | :--- |
| `catcher_mitt` | キャッチャーミットに収まる音 |
| `fielder_catch` | 野手の捕球音（フライ・ゴロ・送球捕球） |
| `bat_just_meet` | ミート音：ジャストミート（本塁打・痛烈な打球） |
| `bat_normal` | ミート音：普通 |
| `bat_weak` | ミート音：当たり損ね（詰まった打球・ボテボテ・バント・ポップフライ） |
| `fence_hit` | ボールがフェンスに当たった時の音 |

## 設定例（`sound_config.json`）

ファイル名だけで指定する場合：
```json
{
  "catcher_mitt": "mitt_catch.mp3",
  "fielder_catch": "glove_catch.wav",
  "bat_just_meet": "bat_just.mp3",
  "bat_normal": "bat_normal.mp3",
  "bat_weak": "bat_weak.mp3",
  "fence_hit": "fence_hit.mp3"
}
```

音量を個別に調整したい場合（`volume`: 0.0 〜 2.0、デフォルト 1.0）：
```json
{
  "catcher_mitt": { "file": "mitt_catch.mp3", "volume": 0.9 },
  "bat_just_meet": { "file": "bat_just.mp3", "volume": 1.2 }
}
```
