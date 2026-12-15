// Makes the published terms.html and privacy.html from docs/legal/*.ko.md (the Korean text is the one that applies),
// with a short summary in English, Japanese and Chinese under it.   node tools/legal.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/(https?:\/\/[^\s<)]+[^\s<).,])/g, '<a href="$1">$1</a>')
  .replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.]+[a-z])/g, '$1<a href="mailto:$2">$2</a>');

export function md(text) {
  const lines = text.replace(/<!--[\s\S]*?-->\n?/g, '').split('\n'), out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const h = /^(#{1,3}) (.*)$/.exec(l);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (l.startsWith('|')) {
      const rows = []; while (i < lines.length && lines[i].startsWith('|')) { if (!/^\|[-| ]+\|$/.test(lines[i])) rows.push(lines[i].slice(1, -1).split('|').map((c) => c.trim())); i++; }
      out.push('<table>' + rows.map((r, k) => '<tr>' + r.map((c) => (k ? '<td>' : '<th>') + inline(c) + (k ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table>'); continue;
    }
    const li = /^(\d+\.|-) (.*)$/.exec(l);
    if (li) {
      const tag = li[1] === '-' ? 'ul' : 'ol', items = [];
      while (i < lines.length && (/^(\d+\.|-) /.test(lines[i]) || /^ {2,}- /.test(lines[i]))) {
        const sub = /^ {2,}- (.*)$/.exec(lines[i]);
        if (sub && items.length) items[items.length - 1].sub.push(sub[1]); else items.push({ t: lines[i].replace(/^(\d+\.|-) /, ''), sub: [] });
        i++;
      }
      out.push(`<${tag}>` + items.map((it) => '<li>' + inline(it.t) + (it.sub.length ? '<ul>' + it.sub.map((s) => '<li>' + inline(s) + '</li>').join('') + '</ul>' : '') + '</li>').join('') + `</${tag}>`); continue;
    }
    const para = []; while (i < lines.length && lines[i].trim() && !/^(#|\||\d+\. |- )/.test(lines[i])) { para.push(lines[i]); i++; }
    out.push('<p>' + inline(para.join(' ')) + '</p>');
  }
  return out.join('\n');
}

const page = (title, body) => `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { margin: 0; background: #efe7d6; color: #201f23; font: 16px/1.7 "Gowun Batang", serif; }
  main { max-width: 760px; margin: 0 auto; padding: 32px 20px 60px; }
  h1 { font-weight: 400; font-size: 28px; margin: 0 0 4px; } h2 { font-weight: 400; font-size: 20px; margin: 32px 0 6px; border-top: 1px solid #c9bea8; padding-top: 18px; }
  h3 { font-weight: 400; font-size: 17px; margin: 20px 0 4px; }
  p, li { margin: 6px 0; } a { color: #8a2a1f; word-break: break-all; }
  table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 14px; } th, td { border: 1px solid #c9bea8; padding: 6px 8px; text-align: left; vertical-align: top; } th { background: #e6dcc6; font-weight: 400; }
  nav { font-size: 14px; margin: 0 0 18px; } .other { margin-top: 40px; }
</style>
</head>
<body>
<main>
<nav><a href="#en">English</a> · <a href="#ja">日本語</a> · <a href="#zh">中文</a></nav>
${body}
</main>
</body>
</html>
`;

const PRIVACY_OTHER = `
<section class="other">
<h2 id="en">English (summary)</h2>
<p>The Korean text above is the policy that applies; this is a summary.</p>
<ul>
<li>Playing alone and the lessons collect no personal data. Progress and settings stay on your device.</li>
<li>Online games need a Google sign-in. We keep a keyed hash of your Google account identifier (not the identifier itself), the nickname you choose, your consents, sign-in sessions (as hashes), and your online game records and rating. We do not receive or keep your e-mail address, name or photo.</li>
<li>For each game we keep both devices' reports of the result and any note that the board showed something the rules do not allow; these are used to check results, to catch cheating and to decide which device runs a rated game.</li>
<li>No ads, advertising identifiers or third-party analytics. We do not sell or share personal data. Other players see only your nickname, rank and record.</li>
<li>Data is stored by Fly.io, Inc. (a US company) on servers in Tokyo, Japan.</li>
<li>You can see your records and download a copy of your data in the online screen, and delete your account there or at <a href="https://hersoft-sudam.fly.dev/delete">https://hersoft-sudam.fly.dev/delete</a>. Deletion takes effect after 7 days (you may cancel by signing in again); backups are kept for 7 days.</li>
<li>Accounts are for people aged 14 and over.</li>
<li>Contact and privacy officer: Hyoungshick Kim, <a href="mailto:hersoftproduct@gmail.com">hersoftproduct@gmail.com</a></li>
</ul>
<h2 id="ja">日本語 (要約)</h2>
<p>適用されるのは上の韓国語の本文です。以下は要約です。</p>
<ul>
<li>一人対局と練習は個人情報を収集しません。進行記録と設定は端末にだけ保存されます。</li>
<li>オンライン対局には Google ログインが必要です。Google アカウント識別子をサーバーの秘密鍵で変換した値(識別子そのものは保存しません)、ニックネーム、同意の記録、ログイン状態(変換値)、オンライン対局の記録と段級位を保存します。メールアドレス、名前、写真は受け取りません。</li>
<li>対局ごとに両方の端末が送った結果と、盤面にルール上ありえない値が見えたという記録を残し、結果の確認、不正の検出、段級位戦で盤面を計算する端末の割り当てに使います。</li>
<li>広告、広告識別子、外部の分析ツールは使いません。個人情報を販売したり第三者に提供したりしません。</li>
<li>データは Fly.io, Inc.(米国法人)が東京のサーバーに保管します。</li>
<li>アカウントはオンライン画面または <a href="https://hersoft-sudam.fly.dev/delete">https://hersoft-sudam.fly.dev/delete</a> で削除できます。削除は7日後に確定し、バックアップは7日間保管されます。</li>
<li>アカウントは14歳以上の方が対象です。お問い合わせ: <a href="mailto:hersoftproduct@gmail.com">hersoftproduct@gmail.com</a></li>
</ul>
<h2 id="zh">中文 (摘要)</h2>
<p>以上韩文正文为适用的版本，以下为摘要。</p>
<ul>
<li>单人对局和练习不收集个人信息，进度和设置只保存在设备上。</li>
<li>在线对局需要 Google 登录。我们保存用服务器密钥转换后的 Google 账户标识(不保存标识本身)、你设定的昵称、同意记录、登录状态(转换值)以及在线对局记录和段级位。不接收电子邮件地址、姓名或照片。</li>
<li>每局保存双方设备上报的结果以及棋盘出现规则上不可能的数值的记录，用于核对结果、发现作弊和分配段级位战中计算棋盘的设备。</li>
<li>不使用广告、广告标识或第三方分析工具，不出售或向第三方提供个人信息。</li>
<li>数据由 Fly.io, Inc.(美国公司)保存在东京的服务器上。</li>
<li>可在在线画面或 <a href="https://hersoft-sudam.fly.dev/delete">https://hersoft-sudam.fly.dev/delete</a> 删除账户，7 天后生效，备份保存 7 天。</li>
<li>账户仅面向 14 岁及以上用户。联系: <a href="mailto:hersoftproduct@gmail.com">hersoftproduct@gmail.com</a></li>
</ul>
</section>`;

const TERMS_OTHER = `
<section class="other">
<h2 id="en">English (summary)</h2>
<p>The Korean text above is the agreement that applies; this is a summary.</p>
<ul>
<li>Playing alone and the lessons need no account. Online games need an account made with Google sign-in, by people aged 14 and over, one per person.</li>
<li>The service is free. Ranks and records have no money value.</li>
<li>In an online game one of the two devices runs the game and the server passes messages between them. A player whose link stays cut, or whose device stops running the game, loses. Games with conflicting reports or impossible boards may be left out of ratings.</li>
<li>Do not use modified clients, bots or tools, fix results, use several accounts, disconnect on purpose, harass others or abuse the servers. Breaking these rules may lead to warnings, voided games, rating resets or suspension. You may object within 15 days.</li>
<li>You can delete your account at any time; it is removed after 7 days, and the same Google account cannot sign up again for 30 days.</li>
<li>Korean law applies. Operator: HERSOFT (individual developer Hyoungshick Kim), <a href="mailto:hersoftproduct@gmail.com">hersoftproduct@gmail.com</a></li>
</ul>
<h2 id="ja">日本語 (要約)</h2>
<p>適用されるのは上の韓国語の本文です。以下は要約です。</p>
<ul>
<li>一人対局と練習にアカウントは要りません。オンライン対局には Google ログインで作るアカウントが必要で、14歳以上、一人一つです。</li>
<li>サービスは無料です。段級位と戦績に財産的価値はありません。</li>
<li>オンライン対局は片方の端末が盤面を計算し、サーバーが通信を中継します。接続が切れたまま戻らない場合や、盤面を計算する端末が止まった場合は負けになります。</li>
<li>改造したクライアントや自動操作、八百長、複数アカウント、故意の切断、嫌がらせは禁止です。違反には警告、対局の無効、段級位の調整、利用停止などの措置があり、15日以内に異議を申し立てられます。</li>
<li>アカウントはいつでも削除でき、7日後に削除され、30日間は同じ Google アカウントで再登録できません。お問い合わせ: <a href="mailto:hersoftproduct@gmail.com">hersoftproduct@gmail.com</a></li>
</ul>
<h2 id="zh">中文 (摘要)</h2>
<p>以上韩文正文为适用的版本，以下为摘要。</p>
<ul>
<li>单人对局和练习无需账户。在线对局需要用 Google 登录创建账户，限 14 岁及以上，每人一个。</li>
<li>服务免费，段级位和战绩没有财产价值。</li>
<li>在线对局由其中一方设备计算棋盘，服务器转发双方的通信。断线后未在规定时间内返回，或计算棋盘的设备停止运行，判为负。</li>
<li>禁止使用改造客户端或自动工具、操纵胜负、多账户、故意断线和骚扰。违规可能受到警告、对局无效、段级位调整或停用等处理，可在 15 天内提出异议。</li>
<li>账户可随时删除，7 天后生效，30 天内同一 Google 账户不能重新注册。联系: <a href="mailto:hersoftproduct@gmail.com">hersoftproduct@gmail.com</a></li>
</ul>
</section>`;

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [src, dst, title, other] of [['PRIVACY', 'privacy.html', '수담 개인정보 처리방침 / Privacy Policy', PRIVACY_OTHER], ['TERMS', 'terms.html', '수담 이용약관 / Terms of Service', TERMS_OTHER]]) {
    const text = readFileSync(root + 'docs/legal/' + src + '.ko.md', 'utf8');
    if (/\[[^\]]*\]/.test(text.replace(/<!--[\s\S]*?-->/g, ''))) throw new Error(src + ': a [ ] still to fill in');
    writeFileSync(root + dst, page(title, md(text) + other));
    console.log('wrote', dst);
  }
}
