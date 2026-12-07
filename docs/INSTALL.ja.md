# folders-status の入れ方（Windows）

作業はすべて、**Herdr アプリのウィンドウを表示している Windows PC** で行います（接続先の別のマシンではありません）。

## 0. 用意するもの

このリポジトリのファイル一式を、Windows の分かりやすい場所（例: `ダウンロード\folders-status`）に置きます。使うのは次の3つです。

```
folders-status\
├─ mods\
│   └─ folders-status\               ← (A) フォルダごと
└─ layout\
    ├─ folders-status.json           ← (B)
    └─ folders-status-agents.json    ← (C)
```

## 1. アプリのフォルダを探す

> Windows では、通常 `%USERPROFILE%\.config\herdr-app` です（Windows の実機で確認済み）。
> 環境変数 `HERDR_APP_HOME` が設定されていれば、その場所になります（アプリ同梱の手引きによる）。

確かめ方:

1. エクスプローラーを開き、上のアドレスバーに `%USERPROFILE%\.config\herdr-app` と入力して Enter。
2. 開いたフォルダに、次のものがそろっていれば、それがアプリのフォルダです。
   - `AGENTS.md`
   - `layouts` フォルダ
   - `mods` フォルダ
   - `keys.json`
3. 開けない、またはそろっていない場合は、PowerShell で `echo $env:HERDR_APP_HOME` を実行し、何か表示されたらその場所を同じように確かめます。
4. それでも見つからない場合は、**コピーを始めないでください**。

## 2. コピーする

先にモッド (A)、次にレイアウト (B)(C) の順にコピーします。

```
コピー元                                  コピー先（アプリのフォルダの中）
mods\folders-status\               ──→   mods\folders-status\
layout\folders-status.json         ──→   layouts\folders-status.json
layout\folders-status-agents.json  ──→   layouts\folders-status-agents.json
        ↑ こちらは layout                        ↑ こちらは layouts（s が付く）
```

### 上書きしてはいけないもの

- `layouts\main.json`（いつもの画面）
- `keys.json`（キー設定）
- `settings.json`
- `mods` の中の、ほかのフォルダ（`spaces`、`agents` など）

コピー中に「ファイルを置き換えますか」と聞かれたら、**いったん中止**して、何と重なっているかを確かめてください。初めて入れるときは、聞かれないはずです。自分で入れた旧版を更新する場合だけ、置き換えてかまいません。

## 3. レイアウトを切り替える

`Ctrl+Shift+L` を押すたびに、レイアウトが順に切り替わります。左のサイドバーがフォルダ表示になるまで押してください。設定画面（左下の Settings）にも、追加したレイアウトが出ます。

| レイアウト名 | 左のサイドバー |
|---|---|
| `folders-status` | フォルダ表示だけ（縦いっぱい） |
| `folders-status-agents` | 上がフォルダ表示、下が Agents 一覧 |

## 4. 元に戻す

### ふだんの戻し方

`Ctrl+Shift+L` を、いつもの画面になるまで押します。ファイルは何も変わりません。

### 緊急の戻し方（画面が操作できないときだけ）

`Ctrl+Alt+Shift+Esc` を押すと、既定の `main` レイアウトに戻ります。

**注意:** このキーは、表示中のレイアウトだけでなく、**`keys.json` もよけます**（どちらも `〜.reset-<日時>` という名前に変わります）。キーを自分で変えていた場合は、よけられたファイルの名前を `keys.json` に戻してください。新しい `keys.json` ができていたら、そちらは消さずに別の名前に変えてから戻します。

（このキーが Windows で実際に効くかは、未確認です。）

## 5. うまく表示されないとき

上から順に確かめます。

1. **ファイルの場所** — `mods\folders-status\main.js` がありますか。`mods\folders-status\folders-status\...` のように二重になっていませんか。
2. **エラーファイル** — アプリのフォルダに `layout.error` ができていれば、中に理由が書かれています（レイアウトが不正なときは、直前の正しい画面のままになります）。
3. **状態の確認** — PowerShell で `herdr-app` コマンドを使います（Windows でも使えることを確認済み）。「認識されません」と出る場合は、そのターミナルの PATH にアプリの場所が入っていません。別のターミナルで開いた PowerShell で試してください:
   ```powershell
   herdr-app status
   herdr-app check "$env:USERPROFILE\.config\herdr-app\mods\folders-status"
   ```
   `status` は、表示中のレイアウトと、ファイルやモッドのエラーを表示します。`check` は、モッドを1回読み込んで確かめます（アプリのフォルダが別の場所なら、パスを読み替えます）。
4. **画面の確認** — `herdr-app shot` で、ウィンドウの画像を保存できます。画像には Space 名などが写るので、人に見せる前に確かめてください。
5. **`❄` が出ない** — 初めて見たエージェントは、Herdr の中核が記録している「最後に状態を知らせた時刻」から数えます。その時刻が取れない場合は、モッドが初めて見た時点から24時間を数えるので、入れた直後は出ないことがあります。

## 6. アンインストール

1. `Ctrl+Shift+L` で、`folders-status` 以外のレイアウトに切り替えます。
2. 追加した次の3つだけを削除します。
   - `mods\folders-status` フォルダ
   - `layouts\folders-status.json`
   - `layouts\folders-status-agents.json`

フォルダ分けのデータはアプリ側（共有領域のキー `folders-status`）に残ります。`shared.json` はアプリが管理するファイルなので、手で編集しないでください。
