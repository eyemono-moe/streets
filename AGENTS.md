# AGENTS.md

コーディングエージェント向けの入口。会話・コミット・コメント・ドキュメントは日本語。

## 構成

pnpm workspace の 2 パッケージ。

| パッケージ | 中身 |
| --- | --- |
| `packages/core`（`@streets/core`） | Nostr の読み書き。読み取り層 `read/`、接続 `relay/`、イベントの組み立て `nostr/`、書き込み `write/`、署名者 `signer/`、デッキ `deck/` など。UI を持たない |
| `apps/web`（`@streets/web`） | 画面。`@streets/core` だけを参照する |

用語は [CONTEXT.md](./CONTEXT.md)、後から戻しにくい決定は [docs/adr/](./docs/adr/)。作業に関係する箇所だけを読む。

## 進め方

- **タスクの正は [GitHub Issues](https://github.com/eyemono-moe/streets/issues)。** Issue とチャットでの確認を仕様とし、spec や plan のファイルは作らない
- 着手前に Issue だけでなく、その Issue を進めている open PR も見る。Issue が開いたまま、複数の PR に分けて作業していることがある
- ADR を書くのは、秘密鍵の境界や永続形式など、後から戻しにくい決定だけ。数行で書く
- Issue には優先度（`P1`〜`P3`）のラベルを付ける。何から手を付けるかは優先度で決める
- デバッグ用の画面やルートは作らず、診断値は TanStack Devtools のパネル（`apps/web/src/devtools/`）へ出す
- **作業は `main` から切り、`main` へ PR を出す。** `main` に入れただけでは本番は変わらず、本番はタグで決まる（[docs/release.md](./docs/release.md)）
- PR の `Closes #N` は `main` へのマージで Issue を閉じる
- **別の PR の変更に乗る PR は、`gh stack`（GitHub の stacked PR）で重ねる。** 宛先を手で前のブランチに向けた PR を作らない。作るのは `gh stack init` / `gh stack add`、出すのは `gh stack submit --auto`、マージは `gh stack merge <PR> --yes`。`gh pr merge` で下の PR のブランチを消すと、上の PR が閉じられる。互いに乗らない作業は、別の stack か、`main` 宛ての普通の PR にする

## PR を出す

本文の形は [.github/pull_request_template.md](./.github/pull_request_template.md)。

- **PR の本文には、動作確認の手順と、その手順で確かめた結果の証跡（スクリーンショットか録画）を載せる。** レビューする側が、手順をなぞれば同じものを見られ、なぞらなくても画像で結果が分かるようにする
- 手順には、前提（ログインしているか・どのアカウントやリレーか・変えておく設定）、操作の順、期待する結果を書く。PR ごとのプレビュー（`pr-<番号>` の URL と、その `/storybook/`。[docs/release.md](./docs/release.md)）で辿れる手順にする。ローカルリレーや `vp run seed:dev` が要るものは、そう書く
- 証跡は、手順を辿った結果を撮る。開閉・スクロール・送信の流れのように動きで確かめるものは録画にする。直す前と後で見比べるものは、前後を並べる
- 画面に出ない変更（core のロジック・CI など）も、確かめた結果が見えるものを撮る（devtools のパネル、`nak` で取り出したイベント、Actions のジョブの結果など）。`vp run verify` が通ったことは CI が示すので、証跡にしない
- 文書だけの変更と、Dependabot の依存の更新は除く
- 画像と動画は `gh pr edit <PR 番号> --attach './<名前>.png#<代替テキスト>'` で上げる（`gh pr create`・`gh pr comment` にも同じ `--attach` がある。動画は代替テキストを持たない）。本文に `![…](./<名前>.png)` と書いておくと、その参照が上げたファイルの URL に書き換わり、書いていなければ本文の末尾に足される。幅を決めたいときに使う `<img src="./<名前>.png" width="420">` は書き換わらず、画像は末尾に足される。足された `https://github.com/user-attachments/assets/…` の URL を `<img>` に入れ、末尾の分を消して本文を直す
- `gh stack submit` には `--attach` が無いので、PR ができてから `gh pr edit` で付ける。画像や動画をリポジトリのブランチに push しない

## 何をどこに書くか

| 置き場所 | 書くこと |
| --- | --- |
| コード | どうやるか（How） |
| テスト | 何を守るか（What）。テストの名前に振る舞いを書く |
| コミットメッセージ | なぜ変えたか（Why） |
| コードコメント | なぜ別のやり方をしないか（Why not） |

- コメントは、読み手が「こう書けばいいのに」と思うところにだけ書く。選ばなかったやり方と、選ばなかった理由（隠れた制約、相手のリレーやブラウザの癖など）を書く
- コードを読めば分かること（関数が何をするか、引数が何か）はコメントにしない。型や名前で伝える
- 変更の経緯・Issue や PR の番号・レビューの指摘はコメントに書かず、コミットメッセージと PR に書く

## デザイン

画面の見た目は、いまの画面と `src/ui/` の部品に合わせる。Penpot の Streets ファイルは更新が止まっているので、見た目の正として読まない。

- 新しい画面は、似た役割の既存の画面を探し、同じ部品と同じ大きさ・余白で組む
- ボタン・アイコンだけのボタン・排他の選択（トグルグループ）・スイッチ・色を選ぶ欄・保存先のヒントは、`src/ui/` の primitive を使い、画面ごとに書かない。`class` で大きさや色を上書きして、その場だけの形を作ることもしない。足りない形は primitive に足して、`UI/*` のストーリーで単体で見られるようにする
- アイコンだけのボタンは `src/ui/IconButton.tsx`。`Button` は文字が必須で、アイコンだけの形を持たない。大きさは置く場所で決める（カラムの見出し・投稿やチャットの操作・一覧の行は `sm`、投稿欄の道具・ダイアログの「閉じる」は `md`、サイドバーは `lg`）。入っている状態（お気に入りに入れた、など）は `active`、開いているパネルのボタンは `variant="filled"` で表す。Ark UI の開き口は `asChild` で `IconButton` を描かせる
- 文字を打つ欄は `src/ui/TextField.tsx` の `textInputClass` を使う。角は `rounded-2`、焦点は `focus-visible:ring-2 focus-visible:ring-accent-5`、高さは `h-9`。角を丸めきる（`rounded-full`）のは**検索窓だけ**で、検索窓は `src/ui/SearchInput.tsx` を使う（虫眼鏡を付け、`clearable` で入力を消す × を出す）。設定で値を足す・変える欄は、1 行で横に並べるものも含めてすべて四角にする
- リレーの URL を入れる欄は、`TextField` で書かず `src/deck/RelayInput.tsx` を使う。自分のリレーとフォローしている人のリレーを候補に出し、打った URL の検証もそこで行う。選んだリレーを一覧で見せて外せるようにするなら `src/deck/RelayColumnEditor.tsx` を使う
- フォームの項目名（スイッチの名前・入力欄の名前など）は `truncate` で切らず、折り返す。切れると何を変えるのか分からなくなる。切ってよいのは、切れても中身が分かるもの（投稿の本文・人の名前・URL の続きなど）だけ
- 意味を持つ色は、色の値や `red-500` のような色の名前で書かない。`uno.config.ts` の意味の名前（`danger`・`danger-subtle`・`status-ok`・`status-warn`・`status-off`）で書く（`c-danger`・`border-danger`・`bg-status-ok`・`stroke-status-ok` など）。値はライト／ダークを preflight の変数に置いてある。新しい意味が要るときは、`uno.config.ts` に名前を足す
- 文字・面・枠のような中立の色も、`c-ui-6` のような段を直に書かず、`uno.config.ts` の意味の名前（`c-secondary`・`bg-tertiary`・`border-control`・`bg-scrim`・`border-page` など）で書く。段を直に書いた色は、テーマで色を変えたときに付いてこない
- ボタンは「押すと何かが起きる」ものだけに使う。入り切りは `Switch`、いくつかから 1 つを選ぶのは `SegmentedControl` にし、ボタンの色で状態を表さない。組み合わせに選べないもの（読み込みも書き込みもしない、など）があるなら、入り切りを並べず、選べる組だけを選択肢にする
- 消す操作はアイコンを使い分ける。そのもの自体が無くなる（投稿・カラムの削除）はゴミ箱、一覧から外すだけでそのものは残る（リレーを一覧から外す、ミュートを解く）は ⊖（`do-not-disturb-on-outline-rounded`）、表示や入力を空に戻す・閉じるは ×
- 設定の説明は、Nostr の仕組みを知らない人にも分かる言葉で書く（「kind:10002」「NIP-65」のような語を説明の主語にしない）。保存先（この端末／アカウント）は各項目の名前の横に `StorageHint` で示す
- 設定のページは、よく変える設定を上に、提案や様子を見せるもの（いま使っているリレーなど）をその下に並べる。あまり変えない設定・長い一覧・開発者向けのものは、末尾の `settings/SettingsDetails.tsx`（「詳しく」）に畳む。項目を足すときは、ページの最初の画面に入るかを確かめる
- 値を 1 つ選ぶ設定項目は、`SettingsSection` の `changed` と `onReset` で、既定から変えてあるときだけ名前の横に「既定に戻す」（↺）を出す。ページ全体をまとめて戻すボタンは作らない。一覧の設定（リレー・ミュートなど）には付けない（既定が「空」になり、消す操作になるため）
- ダイアログの高さは `DialogContent` が画面の内側に収める。中身が伸びうる部分は `DialogBody` で包み、流すのはそこだけにする。見出しや送信の行は `shrink-0` にして外に置き、隠れないようにする
- 「保存」を押すフォーム（プロフィールなど）に書きかけがある間は、それを含むダイアログを閉じさせない。閉じようとしたら、そのページへ切り替え、保存の欄まで送って揺らし、「保存するか、元に戻してから閉じてください」と出す。黙って閉じて書きかけを捨てることも、黙って残すこともしない。タブを閉じる・再読み込みも `beforeunload` で確かめる。書きかけは段（Mediator）に持ち、閉じる要求（`deck/close-settings`）をその段で止める
- 操作が失敗したことは、ボタンの脇ではなく画面のトースト（`src/toast.tsx` の `notifyError`）で知らせる。押した場所ごとに出方を変えない。狭いカラムで行が押し出されて本文が動くのも避ける
- 1 列の画面では、トーストは下に出て、投稿ボタンの左か、下のバーや入力欄の上に置かれる。画面の下端に貼る部品を足すときは、`src/toast-dock.ts` の `useToastObstacle` を ref に付けて避けさせる
- リレーへの書き込みは、`src/write-progress.ts` の `trackWrites`／`trackReplaces` に何を書いたか（「リアクション」など）を添えて通す。どれも 1 本のリレーが受け取った時点で返すので、ダイアログやボタンは遅いリレーを待たない。送っている書き込みは列（`src/write-queue/`）に積まれ、設定で進み具合を出しているときは、列全体で 1 枚のトーストに「n 件を送信中」と出し、全部のリレーの結果が揃ったら「保存しました」と知らせる。断ったリレーがある・全部失敗した書き込みは、1 件ずつ別のトーストで理由を出す（同じ失敗の `notifyError` は出ない）。`Writer` を直に呼ぶと、その書き込みは列に出ない
- 投稿・返信・リアクションのように、書いたものがすぐ画面に出る書き込みは `trackQuickWrites` を使う。同じ列に積むが、うまくいったときは知らせず、すぐ終われば列のトーストも出さない
- 開閉するもの（ダイアログ・メニュー・ホバーカード・折りたたみ・重ねたカラム・サイドパネル）には動きを付ける。`uno.config.ts` の `motion-fade` / `motion-pop` / `motion-collapse` と `animate-*` を使い、長さは 100〜180ms に収める。`prefers-reduced-motion` は preflight が 0ms に落とすので、部品ごとに分岐を書かない
- Ark UI の開閉する部品は `lazyMount` と `unmountOnExit` を付ける。閉じている間も中身を作ると、投稿の数だけ DOM が増える

## 文言（i18n）

画面は日本語と英語で出す。仕組みは `@solid-primitives/i18n`。既存の画面には、まだ移していない日本語が多く残っている。触った画面の文言は移す。

- 画面に出る文言は、コードに直に書かない。使う機能のフォルダの `i18n/ja.json` と `i18n/en.json` に置き、`src/i18n/locale.ts` の `t("<フォルダ>.<キー>")` で引く（例: `t("settings.pages.account")`）。新しいフォルダに辞書を作ったら、`src/i18n/dictionaries.ts` にフォルダの名前で登録する。入れ子のフォルダは `"columns.blocks"` のように `.` でつなぐ。VS Code の i18n-ally が同じ置き方で読む（`.vscode/settings.json`）
- 日本語がキーの正。英語に無いキーは型検査が、英語にだけあるキーと `{{ }}` の名前の食い違いは `scripts/i18n.test.mjs` が落とす。訳が抜けたまま出すことはしない
- キーは意味で付ける（`privacy.clientTag.description`）。文をそのままキーにしない
- 値を埋めるときは `{{ name }}` を使う。文を `+` やテンプレートリテラルでつながない（語順が言語で違う）
- 数で形が変わる文（「3 件」「1 reply / 2 replies」）は、`<キー>.one` と `<キー>.other` を書き、`plural("<キー>", count)` で引く。`{{ count }}` に数が入る。日本語は形が変わらないが、両方に同じ文を書く
- 文の途中にリンクや強調を挟むときは、辞書に HTML を書かない。挟むものの前後で文言を分け（`before`・`link`・`after`）、JSX で並べる。分けた片方が空になる言語では `""` を書く
- `src/` の直下にあるファイル（`actions.tsx`・`write-errors.ts` など）の文言は、`src/app/i18n/` に置く（`t("app.<キー>")`）
- 画面に出るエラー（トースト・`notifyError` に渡すもの・`Error` の文で画面に出るもの）も移す。devtools にだけ出るもの、起きないはずの状態で投げる `Error` は移さない
- ストーリーの中の見本の文（投稿の本文・人の名前など）は移さない。部品が描く文言だけを移す
- `t()` はモジュールの最上位で呼ばない。言語を切り替えても変わらなくなる。表（設定の項目・操作の一覧など）には id を持たせ、文言は描くところで引く（`settings/setting-registry.ts` の `settingTitle`）
  - 呼んだ時点の言語で固まってよいもの（書き込みの名前としてトーストに渡す文言、開始時に Ark UI へ渡すツアーの文など）は、使う場面で `t()` を呼んで渡してよい
  - 値からキーを組み立てるときは、取りうる値を型で絞ったテンプレートリテラルにする（`` t(`settings.items.${id}.title`) ``）。型が追えないときは `switch` でキーを書き分け、キャストしない
- 空になりうる値を `{{ }}` で埋めない。ある・ないで文言を分ける（空のとき、英語では空白が残る）
- 書き込みの中身になる既定の文（ステータスの候補など）も辞書に置く。選ぶ人の言語で書かれる
- 複数の画面で使う文言（「閉じる」「操作に失敗しました」など）も、使う側のフォルダの辞書に書く。共通の辞書は作らない
- core は文言を持たない。画面に出す値（カラムの題名・警告・エラーなど）は、キーと引数で返し、web が辞書で引く
- 日付・数・相対時刻は `Intl` に `locale()` を渡して書く。ロケールを固定しない
- 言語は、設定の「表示」の「言語」で選んでいなければブラウザの言語に従う。日本語と英語のどちらでもなければ英語にする。英語は「言語」で切り替えて確かめる（プレビュー環境でも同じ）。Storybook ではツールバーの「言語」で切り替える。ストーリーで英語を並べるときは `globals: { locale: "en" }`

## 画面の組み立て

状態と規則を持つ操作（重ねたカラム、デッキのパネル・並べ替え・一時カラム、投稿や返信の送信中・下書き、通知の既読など）は、次の形で書く。

- View は、押されたことをイベントとして上へ渡すだけにする（`src/ui-events.tsx` の `useDispatch`）。状態の置き場を直接触らない
- 状態の遷移は `(state, event) => state` の純粋関数として `@streets/core` に書き、テストする。初期値は共有の定数にせず、呼ぶたびに作る関数にする
- その段（デッキ・カラムなど）が `<Mediates handle>` でイベントを裁定し、遷移の結果を当てる。裁定しないイベントは親の段へ渡る。書き込みやトーストの呼び出しもここで行う
- イベントは判別可能な union（`UiEvent`）に足す。`handle` では `switch (event.type)` で絞り込み、キャストしない
- 段の状態は `createStore` に持ち、遷移の結果を `reconcile` で当てる（配列の要素は `key` で突き合わせる）。signal に丸ごと入れ替えると、`<For>` が要素を作り直して開閉の動きなどが消える
- 遷移関数は、状態の中の配列やオブジェクトを別の場所へ移すとき作り直す（`saving: [...state.pending]`）。`reconcile` は元の配列をその場で書き換えるので、同じ配列を 2 か所に置くと、片方を空にしたときにもう片方も空になる。`unwrap(state)` で取ったオブジェクトも、`reconcile` の後には当てた後の値に変わっている。当てる前の値で判断したいときは、当てる前に読んで判断を済ませる
- 上へ渡すのに DOM のイベント（CustomEvent）は使わない。メニューやダイアログは Portal で body の末尾に出るので、元の親まで届かない

それ以外はこう扱う。

- 状態を持たない単発の書き込み（いいね・リポスト・ブックマーク・フォローなど）も、イベントとして上へ渡す（`ActionEvent`）。`src/actions-mediator.tsx` が `actions` を呼び、送っている間の二重送信を防ぎ、失敗をトーストに出す。View は `useSending` で押せない見た目にするだけで、遷移関数は要らない
- 読み取り（store・購読）は、Storybook で全状態を並べたい部品から、読み取る部分と描く部分に分ける（例: `ThreadView` と `ThreadSpineView`）。一律には分けない
- Ark UI の開閉・フォーカス・ホバーの遅延は Ark UI に任せる。アプリの動作が開閉に依存するもの（重ねたカラムの段など）だけ `open` を制御する
- 開くまで要らない重い部品（設定・案内・切り抜き・Zap などのダイアログ）は、`src/lazy-part.tsx` の `lazyPart` で別のファイルに分ける。開閉の動きがあるものは `onceTrue` で一度開いたら残し、開くまで待たせたくないものは `whenIdle` で先読みする。Solid の `lazy` は読めなかった結果を覚えるので使わない

### NIP・kind の対応を変える

- Streets の機能追加・削除で対応範囲が変わったら、実装とともに `packages/core/src/nostr/nip-support.json` の対応度・説明・kind・タグ・主な実装ファイル・残る差を直す。該当する kind は `kind-support.json` の状態と説明も直す。新しい NIP・kind は行を足し、扱わなくなったものは実態に合わせて「未対応」へ変える。単にコードから参照が消えただけで、NIP 自体の行を消さない
- kind の「表示対応」は `apps/web/src/note/Event.tsx` に渡すと専用表示がある場合だけ宣言する。kind を `note/event-kinds.ts` の `RENDERED_KINDS` に足し、型検査が求めるとおり `Event.tsx` の `EVENT_VIEWS` に描き方を書く。描き分けのために kind で分岐する場所をほかに作らない。表示対応の kind は、単体・引用・リポストのどこに出ても同じ中身を描く（リポストはどの kind も包める）。枠ごと自分で描く（`standalone`）kind も、リポストの枠に置く中身（`inFrame`）を書く。ストーリーを用意し、`scripts/nip-support.test.mjs` の照合を通す。読み書きだけなら「内部利用」にする。NIP の「対応」と kind の「表示対応」は別に判断する
- NIPs 側の仕様が変わったら、変更箇所を既存の実装・`nip-support.json` の記載と照らす。Streets の動作に影響するなら実装とテストを直し、両一覧の対応度・kind・タグ・実装ファイル・残る差を更新する。未実装の仕様なら差を記録し、対応が必要なら Issue にする。仕様変更だけを理由に対応済みとは宣言しない
- 一覧を直したら `vp run nips:generate` で `docs/nips.md` を再生成し、`vp run verify` を通す。「Streets について」は同じ JSON を読むので別に転記しない
- 他のイベントを指すタグを持つ kind は、組み立てと読み取りを `packages/core/src/nostr/<kind>.ts` の 1 ファイルに置く（`reply.ts`・`comment.ts`・`quote.ts`・`repost.ts`・`reaction.ts`・`channel.ts`）。ファイルの冒頭に、タグの形と根拠の NIP の原文を書く。`e` タグの形は kind で違う（返信とチャンネルは NIP-10 の `["e", id, relay, marker, pubkey]`、それ以外は NIP-01 の `["e", id, relay, pubkey]`）ので、別の kind の書き方を写さない

### カラムを足す

- カラムの種類の知識は 2 つの表にだけ書く。core の `deck/column-kinds.ts`（保存の形・題名・流れる kind・ミュート・警告）と、web の `columns/column-views.tsx`（アイコン・副題・中身・その種類だけの設定）。表は種類をキーにした対応表なので、種類を足すと書き忘れが型検査で落ちる。`source.kind` で分岐する場所をほかに作らない
- 中身は `columns/blocks/` のブロックを組み合わせて書く。取るものは `deck/column-sources.ts` の関数で作り、`() => NostrSource | undefined` で渡す。`undefined`（まだ分からない）の間は購読を張らない
- ブロックはカラムの種類を見ない。見せ方の設定は `useColumnScope()` から読み、セクションは `createBlockSection` で作る（診断値と、警告のための状態がカラムへ届く）
- 投稿を押して重ねて開くときは、`stack/open` に `from`（押した投稿の id）を添える。その投稿を受け取ったリレーをカラムが覚え（`ColumnDef.knownRelays`）、`createBlockSection` がどの取得にも行き先として足す。種類やブロックごとにリレーを持ち回らない。`relays` で行き先を決めた取得（チャンネルなど）には足さない
- イベントを 1 件ずつ `Event` に渡せるものは `EventList` を使う。まとめる・集計する・取り出す・木にするときだけ専用のブロックを足す

## テスト

- テストは core の純粋なロジック（パース、フィルタ、ストア、イベントの組み立て）に書く
- タグの形（位置・印・必須かどうか）を確かめるテストは、NIPs の記述を正にする。期待するイベントは実装の出力ではなく NIPs の文と例から組み立て、テストのコメントに NIP の番号と原文を引く。NIPs に例があれば、それをそのまま読ませる。書く側と読む側が同じ思い込みで作られると、往復のテストは通ってしまう
- 書き込み経路を足すときは、その経路が作る kind を使った core のテストを同じ PR に足し、`assertNip46SignPermission` で NIP-46 の要求権限に含まれることを確かめる。`Writer` のテストは権限検査付きの偽署名器を使い、署名器を直接呼ぶ経路はイベントの組み立てテストで確かめる
- UI コンポーネントの単体テストは原則書かない。画面の確認は手で動かして行う
- E2E（`e2e/`、Playwright）は、ふつうの人がする主な操作の流れ（ログイン・投稿・リアクション・カラムの編集など）が通ることだけを守る。見た目や端の状態は E2E で見ず、Storybook で見る。書いたイベントのタグの形も E2E で見ず、core のテストで見る。書き方は [e2e/README.md](./e2e/README.md)
- 部品の見た目は Storybook（`apps/web/src/**/*.stories.tsx`）で確認する。ストーリーはテストではなく、リレーに繋がずに固定のイベントを並べるカタログ。署名済みイベントの作り方と読み取り層の差し替えは `apps/web/src/storybook/` にある
- ストーリーはリレーや外のサーバーへ繋がない。外の答えで見た目が変わると、レビューする人ごとに違うものを見る。`apps/web/.storybook/offline-guard.ts` が `fetch` と `WebSocket` を手元に限って外へは例外にし、画像と動画は `.storybook/main.ts` の CSP が手元と `data:`・`blob:` に限る。リレーの情報（NIP-11）・NIP-05・リンクのカードは `EventScene` の `relayInfo`・`nip05`・`linkCards` で答えを渡し、画像や動画は `apps/web/src/storybook/` の見本を使う。部品が外の URL を組み立てるもの（YouTube のサムネイルなど）は、差し替える props を足す。読めない URL を見せたいときは実在しない `example.invalid` を使い、実在する `example.com` を使わない
- メディアの URL を本文に入れるストーリーでは、import した fixture のパスを `new URL(asset, location.href).href` で絶対 URL にする。本文の URL パーサーは `http(s)` で始まるものだけを拾う
- **見た目を変えたら、同じ PR で Storybook も更新する**。ストーリーが無い部品なら追加する。レビューする側が、アプリを立ち上げずに変更を見られる状態にしておく
- **見た目を変えた PR には、確かめたストーリーのスクリーンショットも本文に貼る**。変えたストーリーと足した端の状態を、余白を切って撮り、どのストーリーの画像かを添える。上げ方は「PR を出す」の節
- ストーリーには普通の状態だけでなく、崩れやすい端（長い本文、空、取得中、読み込めなかった、プロフィールが無い、幅の狭いカラム）も並べる。手で試した端は、その場でストーリーとして残す
- 読み取り層に繋がる画面は、見た目だけの部品を切り出してストーリーにする（例: `ThreadView` に対する `ThreadSpineView`）
- 既存のテストがリファクタの邪魔になり、バグを捕まえていないなら、その場で消してよい

## 検証

```sh
vp run verify                        # vp check（整形・lint・型検査）+ knip + テスト + ビルド。CI も同じものを呼ぶ
vp run knip                          # 使われていないファイル・export・依存を探す。見つかると落ちる
vp check --fix                       # 整形と import 順、lint の自動修正
vp run @streets/web#storybook:build  # ストーリーを変えたとき。verify には含まれない
vp run @streets/web#build:analyze    # チャンクの中身を apps/web/stats/chunks.html に描く
vp run e2e                           # E2E。nak が要る。verify には含まれず、CI では別のジョブで走る
```

- コマンドは `vp` から呼び、`pnpm` を直に呼ばない。スクリプトは `vp run <名前>`、パッケージのものは `vp run <パッケージ>#<名前>`、全パッケージは `vp run -r <名前>`、依存の追加は `vp add`。pnpm は `vp` が `packageManager` の版で裏で使う
- ツールチェーンは Vite+（`vp`）。整形は Oxfmt、lint は Oxlint、型検査は `vp check` が tsgo で行う。設定はルートの `vite.config.ts` の `fmt` / `lint` にまとめてあり、パッケージごとには置かない
- コミット時に、ステージした分へ `vp check --fix` が走る（`.vite-hooks/pre-commit`）。`vp install` の `prepare` で有効になる
- knip が報告したものは消す。テストや Storybook のストーリーから使われているものは使われているとみなす。わざと残すものは `knip.jsonc` に理由を添えて書く
- lint を 1 か所だけ止めるときは `// oxlint-disable-next-line <規則> -- <理由>` と書く。JSX の中では `{/* … */}` で包む。使われていない止め書きは lint が落とす
- pnpm は公開から 1 日経っていない版を入れない（`minimumReleaseAge`）。依存を上げて入らないときは、1 日前までの版を指定する

## 手で触る

```sh
vp run dev                                        # 5173
vp run storybook                                  # 6006。部品の見た目を固定のイベントで確認する
docker compose up -d nostr-rs-relay nostr-rs-relay-2   # ローカルリレー 8080 / 8081
vp run seed:dev                                   # スレッドの各形をローカルリレーへ
```

## 知らないと踏む罠

### `relays: []` は「未指定」ではない

読み取り層では**空配列は「リレー 0 本の明示指定」**で、そこへは何も送られません。`authors: []` も「該当者なし」であって「誰でもよい」ではありません。「まだ分からない」はキーごと省略します。

### Solid: 購読を作る memo に「settle したら変わる値」を読ませない

カラムの `source` を作る memo がウォームアップの結果を読むと、ウォームアップが片付くたびに全カラムの購読が破棄・再作成されます。`followees` / `readRelays` は遅延アクセサで渡し、必要な分岐の中でだけ呼びます。

### Solid: `onCleanup` で props を読まない

閉じたときの片付けは、開いた側が状態を戻した後に走ります。`target={{ type: open() === "quote" ? "quote" : "reply" }}` のように signal から計算した props を片付けで読むと、閉じた後の値（ここでは `"reply"`）になります。引用の書きかけが返信として下書きに残りました。片付けで使う値は、作ったときに変数へ受け取っておきます。渡す側も、開いているものごとに `<Match>` を分け、値を固定して渡します。

### Nostr の実装にライブラリを使わない

暗号プリミティブ（noble）以外は自前です（[ADR-0020](./docs/adr/0020-no-nostr-library-noble-primitives-only.md)）。射程は Nostr だけで、それ以外（検証は valibot など）はライブラリを使って構いません。開発用スクリプトの `nostr-tools` は射程外です。

### 秘密鍵をアプリが持たない

署名は NIP-07 / NIP-46 の署名者へ委譲します（[ADR-0008](./docs/adr/0008-signer-only-key-handling.md)）。例外は NIP-46 の通信専用 client key だけです（[ADR-0031](./docs/adr/0031-nip46-session-key-boundary.md)）。

### 劣化を隠さない。ただし、取得中を失敗として見せない

ユーザーが行動できる異常だけを画面に出します。取得中と取得失敗を区別せずに「取得できませんでした」と出すのは違反です。

### 接続の上限を理由に、リレーを名指しする取得を避けない

接続の数は 2 つの定数で抑えます（`read/default-relays.ts`）。

- `OUTBOX_RELAY_BUDGET`（30）：フォローしている人の投稿をどのリレーから取るか（Outbox）を選ぶ本数。根拠は実測（[outbox-connection-budget](./docs/research/2026-08-01-outbox-connection-budget.md)）で、40 本以上にしても被覆は 1〜2 ポイントしか増えない。名指しのリレーと既定のリレーはここに数えない
- `MAX_CONNECTIONS`（60）：`ConnectionPool` が同時に開く接続の上限。Outbox の分に、名指し・書き込み・一度きりの取得の分を足した数

リレーを名指しする取得（`NostrSource.relays`・`collect` の行き先）は、件数が決まっているなら（設定や投稿に書かれた数本など）上限を理由に避けず、レビューでも指摘しない。Outbox の本数は減らない。

避けるのは、名指しする URL の数がデータから増える取得（フォローしている人のリレーを全部並べる、など）。60 本を超えた分は開かれず、書き込みは `connection budget exhausted` で失敗します。著者で取れるものは名指しせず Outbox に任せるか、件数に上限を設けます。publish 用の別経路は作らず、`ConnectionPool` 一本に集約します。

NIP-46 の署名器とのやりとりだけは、`ConnectionPool` の中で `lane: "signer"` を付けて読み取りと別のソケットに通します。同じソケットだと、リレーの同時購読の枠（nos.lol などは 20 本）をカラムが埋めている間、返事を受ける購読が送られないまま依頼だけが届き、保存されない返事を取りこぼします（ログインが時間切れになっていました）。

### 文書は描いている窓から取る

カラムはピクチャーインピクチャー（Document Picture-in-Picture）へ出せます。ピクチャーインピクチャーの中の部品は元のタブと同じ JS の場で動きますが、描かれる document は別です。グローバルの `document` や `navigator` を使うと、元のタブの文書を触ります。

- Portal は `src/ui/Portal.tsx` を使う（`solid-js/web` の `Portal` は lint で止めてある）。出し先がいま描いている窓の body になる
- クリップボードは `useAppWindow().navigator.clipboard`。フォーカスの無い文書のクリップボードには書けない
- 選択範囲・フォーカス・id での検索は、要素の `ownerDocument` かイベントの `view` から取る

### UI プリミティブは Ark UI

メニュー・ダイアログ・ポップオーバーは `@ark-ui/solid` を使います。

**閉じている部品には `hidden` 属性が付くだけ**なので、`flex` や `grid` を当てると `display` が勝って閉じなくなります（#348 で踏みました）。`uno.config.ts` の preflight で `[hidden] { display: none !important }` を入れて塞いでありますが、独自の CSS で `display` を上書きするときは同じ罠に注意します。

**ポップオーバーの Trigger は `src/ui/PopoverTrigger.tsx` を使い、`Popover.Trigger` を直に書かない。** Ark UI の Trigger は開いている間 `aria-controls="false"` を出すので、ダイアログの中で開いたポップオーバーの入力欄（絵文字ピッカーの検索欄など）へフォーカスを移すと、ダイアログのフォーカストラップが奪い返します（#559 と、設定ダイアログで 2 回踏みました）。

**重ね順は z-index の数字で決めない。** Ark UI の Positioner は `z-index: var(--z-index)` を inline で当てるので、クラスで `z-80` などを付けても効きません。`#root` を `isolation: isolate` にしてあり、アプリの中の重ね順はアプリの中に閉じます。ポップアップやダイアログは body の末尾へ出るので、DOM の順だけでアプリより上に乗ります。アプリの中で重ねるもの（カラムの重なりなど）も、後ろに置いたものが上に来る DOM の順で決め、中の重ね順が漏れないように `isolate` で区切ります。

### Drawer の閉じる動きは、引き下げた位置から始める

Ark UI の `Drawer` をスワイプで閉じると、引き下げた位置が `--drawer-translate-y` に入ります。閉じる動きの `from` を `transform: none` にすると、指を離した瞬間に元の高さへ戻ってから閉じます（重ねたカラムと、投稿のメニューのシートで 2 回踏みました）。Drawer の Content には `motion-drawer`（下へ抜ける）か、重ねたカラムの `motion-stack`（その場で消える）を当て、`motion-sheet` は使いません。

### transition の対象を `transition-[a,b]` で並べない

UnoCSS は `transition-[scale,opacity]` のようにカンマで並べた指定を CSS にせず、`duration-*` だけが効いて対象が `all` になります。並べるときは `[transition-property:scale,opacity]` と書きます。`all` のままだと、JS で当てる `transform` や、並びを決める `order` まで遅れて動きます（カラム整理パネルで、掴んだ行が遅れ、行が重なって見えました）。

### 画面の外を飛ばす箱と、線を引く箱を分ける

一覧に並ぶもの（投稿・通知・ユーザーの行）は、中身を包む箱に `offscreen-skip`（`content-visibility: auto`）を当てて、画面の外にある分の描画を飛ばします。カラムを並べた画面では要素が数万になり、テーマ色を変えたときのように木全体のスタイル計算が走ると、当てない場合の 3〜4 倍かかります。

**仮想スクロール（`VirtualList`）の行の中では効かせない。** 行は画面から離れると作り直されるので、`auto` が覚えた高さも一緒に消えます。作り直した行は先読みの位置で 160px と測られ、画面に入ると高さが戻って、上へ戻るスクロールで本文が揺れます（#596）。行に付く `data-virtual-row` の中では preflight で打ち消してあります。

**`content-visibility` を当てた箱に 1px の線を引かない。** その箱は端数の位置で丸められるので、下線や枠線が消えることがあります（DPR 1.25 で 5 本に 1 本）。`thin`・inset の影・疑似要素のいずれに変えても消えます。線は外側の箱に引き、`content-visibility` は中身を包む内側の箱に当てます。

トーストやポップアップのように、その箱からはみ出して描くものを中に置かないようにします（`content-visibility` は paint も閉じるため）。

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Imports

Import `defineConfig` from `vite-plus` in `vite.config.ts`. Import test APIs from `vite-plus/test`, for example `import { describe, expect, it } from 'vite-plus/test'`, not from `vitest`. A single `vite-plus` install provides them.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->
