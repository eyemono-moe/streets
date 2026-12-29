---
status: accepted
---

# 貼られた埋め込みの HTML は変えられないので、その形を固定する

投稿の埋め込みは、引用文とスクリプトをコピーして貼ってもらう。貼られた HTML は後から直せない。次のものは、増やすことはあっても、変えたり消したりしない。

- `https://streets.eyemono.moe/embed.js`。`type="module"` の無い `<script async>` で読まれる
- `<blockquote class="streets-embed" data-streets-entity="nevent1…">`。値は `note`・`nevent`・`naddr`
- `/embed/<値>` のページ
- ページから貼った先への知らせ `{ type: "streets-embed:height", height }`
- `window.streetsEmbed.scan(root?)`

## なぜ iframe だけでなく引用文とスクリプトか

- 投稿の高さは中身で変わり、iframe だけでは合わせられない
- リレーから投稿が消えることがある。引用文なら、投稿を取れないときも読める。スクリプトは、カードを描けたという知らせが来るまで引用文を残す

投稿の本文は貼った先の HTML に残るので、投稿者が後で削除しても引用文は消えない。
