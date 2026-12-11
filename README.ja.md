# folders-status

[English](README.md) | 日本語

Herdr アプリのサイドバー用モッドです。Space を何段でも入れ子にできるフォルダに分け、各フォルダに、その下にいるエージェントの状態ごとの数を表示します。

Herdr 標準の Spaces サイドバーに、入れ子のフォルダ・ツリーの線・状態の件数を加えたものです。

![folders-status: 2つのレイアウト](preview.ja.png)

```
 Spaces
 projects                      ● 1  ⠋ 1  ○ 3  ❄ 1  ▼   <- 下にあるすべての合計
 ├─ web                             ● 1  ⠋ 1  ○ 1  ▼
 │ ├─ web-app                                       ●   <- その Space で一番急ぎの状態
 │ │ ├╴fix login                                    ●   <- エージェントごとに1行
 │ │ └╴docs                                         ○
 │ └─ api-server                                    ⠋
 │   └╴add endpoint                                 ⠋
 └─ tools                                 ○ 2  ❄ 1  ▶
 misc                                     ! 1  ○ 2  ▶   <- 閉じていても見える
```

上の名前はすべて架空です。画像はサイドバーを描いた見本、図は文字で描いた見本で、どちらも実際の画面ではありません。

## できること

- フォルダの中にフォルダを、何段でも作れます。フォルダには色を付けられます。
- どれが何の中にあるかを、ツリーの線で示します。線は消すこともできます。
- フォルダとマシンの見出しに、下のすべての段を合計した件数を出します。フォルダを閉じても残ります。
- 各 Space の右端に、印を1つ出します。その Space のエージェントの中で、一番急ぎの状態です。リポジトリ本体の Space では、その下に出る worktree の Space の分も含みます。
- 各 Space の下に、エージェントを1つずつ1行で出します（1つだけのときも出します）。行をクリックすると、そのエージェントへ移ります。
- 各 Space の下に、エージェントではないターミナル（シェル、開発サーバー、ssh など）も1つずつ1行で出します。端末のアイコンが付き、状態の印は出しません。行をクリックすると、そのターミナルへ移ります。
- 2つ以上のペインに画面分割したタブには、見出しの行（タブ名と「2 panes」）を出し、そのタブのエージェントとターミナルを見出しの下にまとめます。
- フォルダとマシンの見出しには、下にあるターミナルの台数（端末のアイコンと数）も、エージェントの件数と同じように合計して出します。
- 開いている Space の行をもう一度クリックすると、その下の行を格納します（Space の行には ▶ とターミナルの台数が残ります）。格納した Space をクリックすると、元に戻ります。ほかの Space をクリックしたときは、今までどおりその Space に切り替わります。
- 細いレール表示では、各フォルダはタイルと印1つで表示されます。

## Space とフォルダの移動

### ドラッグ＆ドロップ

どこで離すかで、移動先が決まります。離す前に、線か色で移動先が示されます。

| 離す場所 | 結果 |
|---|---|
| フォルダの行の真ん中 | そのフォルダの中の、末尾へ |
| フォルダの行の上端 7px | そのフォルダの前へ |
| 閉じたフォルダ・空のフォルダの行の下端 7px | そのフォルダの後ろへ |
| Space の上半分（その下の worktree とエージェントの行を含む） | その Space の前へ |
| Space の下半分 | その Space の後ろへ |

- フォルダは、中身ごと移動します。自分自身の中へは入れられません。
- 別のマシンへは移せません。リモートの Space は、そのマシンの下にとどまります。
- ここで並べ替えても、Herdr 本体の Space の順番は変わりません。

### Move to folder…

Space かフォルダを右クリックして、**Move to folder…** を選びます。画面に、**Top level**（最上段）、すべてのフォルダ（`projects / web` のようなパスの形）、**New folder…** が並びます。

- 文字を入力すると、一覧を絞り込めます。`↑` `↓` で選び、`Enter` で移動、`Esc` で閉じます。クリックでも選べます。
- 今いる場所には `(current)` と付き、選べません。
- 移動したものは、選んだフォルダの末尾に入ります。
- フォルダを移すときは、そのフォルダ自身と、その中のフォルダは候補に出ません。別のマシンのフォルダも出ません。リモートのものでは、**Top level** はそのマシンの最上段です。
- **New folder…** は名前を聞いて、最上段にフォルダを作り、そこへ移します。
- リポジトリ本体の下に出る worktree の Space は、本体と一緒に移動するので、この項目はありません。

### フォルダを作る

- サイドバーの見出しにあるフォルダのボタンで、最上段に作れます（細いレール表示では出ません）。
- フォルダかマシンを右クリックして、**New folder here** を選びます。
- Move to folder の画面の **New folder…** でも作れます。

### ツリーの線

サイドバーの見出しを右クリックして、**Show tree lines** を選ぶと、線の表示を切り替えられます。線を消すと、行は字下げだけになります。細いレール表示には、線は出ません。

## 状態の印

急ぎの順に並べています。

| 印 | 状態 | 意味 |
|---|---|---|
| `!` | blocked | エージェントが、あなたの確認を待っています。 |
| `●` | done | 見ていない間に、エージェントの作業が終わりました。 |
| 回転する印（図では `⠋`） | working | エージェントが作業中です。 |
| `○` | idle | エージェントが、次の依頼を待っています。 |
| `❄` | 24時間以上 idle | 待機したまま、24時間以上変化がありません。 |

件数が0の状態は表示しません。

24時間の数え方:

- モッドは、エージェントごとに、最後に状態が変わった時刻を記録します。初めて見たエージェントは、Herdr の中核がそのエージェントから最後に知らせを受けた時刻から数えます（中核がその時刻を渡す場合）。渡されない場合は、モッドが初めて見た時点から数えるので、入れた直後の1日は `❄` が出ないことがあります。
- 終わったエージェントを見ただけ（done から idle への変化）は、動きとして数えません。

## 入れ方

アプリに付いている手引き（アプリのフォルダの `AGENTS.md`）によると、アプリのフォルダは `~/.config/herdr-app` です（`$HERDR_APP_HOME` が設定されていれば、その場所）。Windows では `%USERPROFILE%\.config\herdr-app` です（Windows の実機で確認済み）。実際に Herdr アプリが使っているフォルダを使ってください。`AGENTS.md`・`layouts`・`mods`・`keys.json` が入っているフォルダがそれです。

1. `mods/folders-status` フォルダを、アプリのフォルダの `mods/` にコピーします。
2. `layouts/folders-status.json` と `layouts/folders-status-agents.json` を、アプリのフォルダの `layouts/` にコピーします。
3. サイドバーがフォルダ表示になるまで、`Ctrl+Shift+L` を押します。

何も上書きしないでください。`layouts/main.json` と `keys.json` は、そのまま残ります。同じ名前のファイルやフォルダがすでにある場合は、いったん止めて、それが何かを確かめてください。

`herdr-app` コマンドで、モッドを確かめられます（Windows でも使えます。ターミナルで「見つからない」と出る場合は、そのターミナルの PATH にアプリの場所が入っていません）。

```sh
herdr-app check ~/.config/herdr-app/mods/folders-status
```

Windows での詳しい手順: [docs/INSTALL.ja.md](docs/INSTALL.ja.md)

## 2つのレイアウト

| レイアウト | 左のサイドバー | エージェントのショートカット（`agent.next`、`agent.prev`、`agent.select`） |
|---|---|---|
| `folders-status` | フォルダ表示だけ（縦いっぱい） | フォルダ表示の順に従う |
| `folders-status-agents` | 上がフォルダ表示、下が Herdr の Agents 一覧 | Agents 一覧の順に従う |

どちらも、Herdr の `main` レイアウトを写して、サイドバーだけを変えたものです。あとで Herdr が `main` を変えても、この写しには反映されません。

macOS では、Herdr の細いレール表示は Agents 一覧のボタンで広げます。`folders-status` レイアウトにはその一覧が無いので、`folders-status-agents` を使うか、サイドバーの端をドラッグしてください。

## 元に戻す

- `Ctrl+Shift+L` でレイアウトを切り替えます。いつものレイアウトに戻るまで押してください。ほかには何も変わりません。
- `ctrl-alt-shift-escape` は、既定の `main` レイアウトに戻す Herdr の緊急用キーです。**画面が操作できないときだけ使ってください。** このキーは、表示中のレイアウトと一緒に `keys.json` もよけます（どちらも `*.reset-<日時>` という名前に変わります）。キー設定を戻すには、そのファイルの名前を `keys.json` に戻します。

アンインストール: 先に別のレイアウトに切り替えてから、`mods/folders-status` と、追加した2つのレイアウトファイルを削除します。

## データの保存先

| 内容 | 保存先 |
|---|---|
| フォルダのツリー（フォルダ、順番、色、開閉） | Herdr の共有領域、キー `folders-status`（と `folders-status.pending`） |
| 各エージェントの、最後に状態が変わった時刻 | 共有領域、キー `folders-status.track`（2つのレイアウトで共有） |
| マシンの再接続の途中状態（Connect を押したあと） | 共有領域、キー `folders-status.reconnecting` |
| ツリーの線を出すかどうか | 共有領域、キー `folders-status.lines`（未設定なら出す） |

いなくなってから30日たったエージェントの記録は、消します。

[herdr-folders](https://github.com/chrisggraham/herdr-folders) を使っていた場合: 初めて動いたときに、`folders-status` のツリーがまだ無ければ、`herdr-folders` のツリーを写します。元のツリーは消しません。

## 実行するもの

土台にした Herdr 標準の Spaces サイドバーと同じく、このモッドは次のプログラムを実行します。

- `git`（読み取りだけのコマンド）。各 Space のリポジトリとブランチの状態を表示するためです（その Space があるマシンで実行します）。
- `hc machine ...`。マシンの一覧を出すためと、Connect を押したときにマシンへ接続し直すためです。

ここで追加したフォルダと状態の機能は、プログラムの実行もネットワーク通信も使いません。

## このプロジェクトの状態

Herdr アプリ 0.1.18 の Spaces モッドを土台にしています。Windows で動作を確かめています。macOS と Linux では、まだ試していません。

## 謝辞とライセンス

このプロジェクトで新しく書いたコードは MIT License です（[LICENSE](LICENSE)）。Herdr から来た部分は Apache License 2.0 です（[LICENSE-APACHE](LICENSE-APACHE)）。どのファイルがどちらかは、[NOTICE](NOTICE) に書いてあります。

- [Herdr](https://github.com/herdrdev/herdr-app): Spaces モッド、menu モッドと Agents モッドの一部（Apache-2.0）
- [chrisggraham/herdr-folders](https://github.com/chrisggraham/herdr-folders): 入れ子のフォルダのツリー、そのメニューとテスト（MIT、Copyright (c) 2026 Chris Graham）
- 考え方だけを参考にしたもの（コードは写していません）: [jankeesvw/herdr-space-folders](https://github.com/jankeesvw/herdr-space-folders)、[RofieSagara/herdr-space-folders](https://github.com/RofieSagara/herdr-space-folders)、[llehouerou/herdr-space-groups](https://github.com/llehouerou/herdr-space-groups)

これは Herdr の公式プロジェクトではありません。

ライセンスの効力を持つのは、英語の [LICENSE](LICENSE)・[LICENSE-APACHE](LICENSE-APACHE)・[NOTICE](NOTICE) です。この日本語版と英語版の README の内容が食い違う場合は、英語版を正とします。
