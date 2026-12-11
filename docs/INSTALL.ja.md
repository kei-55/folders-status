# folders-status の入れ方（Windows）

作業はすべて、**Herdr アプリのウィンドウを表示している Windows PC** で行います（接続先の別のマシンではありません）。

## 0. 用意するもの

このリポジトリのファイル一式を、Windows の分かりやすい場所（例: `ダウンロード\folders-status`）に置きます。使うのは次の3つです。

```
folders-status\
├─ mods\
│   └─ folders-status\               ← (A) フォルダごと
└─ layouts\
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
layouts\folders-status.json        ──→   layouts\folders-status.json
layouts\folders-status-agents.json ──→   layouts\folders-status-agents.json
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

## 3.5 Claude Code のセッションと AI の残り（任意）

入れなくても、フォルダ表示はそのまま使えます。最初はどちらも切です。

1. サイドバーの見出し「Spaces」を右クリックします。
2. 出てきたメニューの **Claude Code sessions** か **AI usage** をクリックします（入っている間はチェックが付きます。もう一度クリックすると切れます）。

| 項目 | 入れると |
|---|---|
| Claude Code sessions | Herdr の画面に出ていないセッションが薄い行で出ます（クリックで選び、Open で開きます）。エージェントの行に、動いている時間が出ます。今いる行に、要約が1行出ます。 |
| AI usage | サイドバーの一番下に、プランの残り（5h・Week）が出ます。Claude Code sessions も入っていれば、今のセッションのコンテキストの残り（Context）も出ます。 |

- 必要なもの: Claude Code（`claude` コマンド）が、Space のあるマシンで使えること。
- Context（コンテキストの残り）を出すには、両方を入れたうえで、Claude Code 側に小さなスクリプトを入れます: [STATUSLINE.ja.md](STATUSLINE.ja.md)。これは Claude Code が動いているマシンでの作業です。
- 切の間は、`claude` の実行も、`~/.claude` の読み取りもしません。読むものの一覧は、README の「この2つが読むもの」にあります。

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
5. **薄い行や AI の残りが出ない** — 見出し「Spaces」の右クリックで、チェックが付いているか確かめます。一覧の下に `Claude Code not found on …` と出るときは、そのマシンで `claude` コマンドが見つかっていません。`Context: needs statusline setup` は、[STATUSLINE.ja.md](STATUSLINE.ja.md) の設定がまだ、という意味です。
6. **`❄` が出ない** — 初めて見たエージェントは、Herdr の中核が記録している「最後に状態を知らせた時刻」から数えます。その時刻が取れない場合は、モッドが初めて見た時点から24時間を数えるので、入れた直後は出ないことがあります。

## 6. アンインストール

1. `Ctrl+Shift+L` で、`folders-status` 以外のレイアウトに切り替えます。
2. 追加した次の3つだけを削除します。
   - `mods\folders-status` フォルダ
   - `layouts\folders-status.json`
   - `layouts\folders-status-agents.json`

statusline の橋渡しを入れていた場合の戻し方は、[STATUSLINE.ja.md](STATUSLINE.ja.md) の「戻し方」にあります（Claude Code 側の設定なので、上の3つを消しても残ります）。

フォルダ分けのデータはアプリ側（共有領域のキー `folders-status`）に残ります。`shared.json` はアプリが管理するファイルなので、手で編集しないでください。
