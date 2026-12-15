// The few pages the server itself shows: the guardian's consent, taking it back, and how to delete an account.
// Plain HTML with no script; every page is sent with a policy that forbids scripts and framing.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const page = (title, body) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font:16px/1.7 system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1c1a17;background:#f4efe4;margin:0;padding:24px}main{max-width:640px;margin:0 auto;background:#fffdf8;border:1px solid #d8cfbd;border-radius:12px;padding:24px 22px}
h1{font-size:22px;margin:0 0 12px}h2{font-size:17px;margin:22px 0 6px}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #d8cfbd;padding:6px 8px;text-align:left;vertical-align:top}
label{display:block;margin:10px 0}input[type=text]{font:inherit;padding:8px 10px;border:1px solid #9a8f7a;border-radius:8px;width:100%;box-sizing:border-box}
button{font:inherit;padding:10px 18px;border-radius:999px;border:1px solid #1c1a17;background:#1c1a17;color:#fff;cursor:pointer;margin:6px 8px 0 0}button.ghost{background:transparent;color:#1c1a17}.en{color:#6b6252;font-size:14px}.warn{color:#9c2b1e}</style></head><body><main>${body}</main></body></html>`;

export const PAGE_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' };

export const guardianPage = ({ token, until, legal, error }) => page('수담: 법정대리인 동의', `
<h1>법정대리인 동의</h1>
<p>만 14세 미만 아동이 실시간 바둑 게임 <b>수담(SUDAM)</b>의 온라인 대국에 가입하려고 합니다. 개인정보 보호법 제22조의2에 따라 법정대리인의 동의가 있어야 가입이 끝납니다. 아래 내용을 읽고 동의 여부를 표시해 주세요.</p>
<p class="en">A child under 14 asked to join online play in SUDAM. Under Korean law the sign-up is complete only with a parent's or guardian's consent.</p>
${error ? `<p class="warn">${esc(error)}</p>` : ''}
<h2>수집하는 개인정보와 목적</h2>
<table><tr><th>항목</th><th>목적</th><th>보유 기간</th></tr>
<tr><td>아동: 로그인 계정을 알아볼 수 없게 바꾼 값, 별명, 대국 기록과 급수, 접속 기기 종류</td><td>회원 식별, 온라인 대국, 순위표, 부정 이용 방지</td><td>탈퇴할 때까지 (탈퇴 신청 뒤 7일 동안은 되돌릴 수 있음)</td></tr>
<tr><td>법정대리인: 전자우편 주소, 성명, 동의한 때</td><td>법정대리인 동의의 확인과 그 증명, 동의 철회 처리</td><td>아동이 탈퇴하거나 동의를 철회할 때까지</td></tr></table>
<p>아동의 이름, 전자우편 주소, 사진, 연락처, 위치는 수집하지 않습니다. 대화(채팅) 기능은 없습니다. 정보는 국외(일본)에 있는 서버에 보관됩니다. 자세한 내용은 <a href="${esc(legal.privacyUrl)}" rel="noopener">개인정보 처리방침</a>과 <a href="${esc(legal.termsUrl)}" rel="noopener">이용약관</a>에 있습니다.</p>
<p>동의를 거부하실 수 있습니다. 거부하시거나 ${esc(day(until))} (UTC)까지 응답이 없으면 가입 신청과 이 전자우편 주소는 지워지며, 아동은 온라인 대국 말고 게임의 나머지를 그대로 즐길 수 있습니다. 동의한 뒤에도 확인 편지에 있는 주소에서 언제든지 철회할 수 있습니다.</p>
<form method="post" action="/guardian">
<input type="hidden" name="t" value="${esc(token)}">
<label>법정대리인 성명 / Your name<input type="text" name="name" maxlength="40" autocomplete="name"></label>
<label><input type="checkbox" name="me" value="1"> 저는 이 아동의 법정대리인(부모 등)입니다.</label>
<label><input type="checkbox" name="ok" value="1"> 위 개인정보의 수집과 이용, 그리고 아동의 가입에 동의합니다.</label>
<button type="submit" name="do" value="agree">동의합니다 / I consent</button>
<button type="submit" name="do" value="refuse" class="ghost">동의하지 않습니다 / I refuse</button>
</form>`);

export const withdrawPage = ({ token }) => page('수담: 동의 철회', `
<h1>법정대리인 동의 철회</h1>
<p>동의를 철회하시면 아동의 계정, 별명, 대국 기록과 법정대리인의 성명, 전자우편 주소가 <b>바로 지워지며 되돌릴 수 없습니다.</b></p>
<p class="en">Taking back your consent erases the child's account and your details at once. This cannot be undone.</p>
<form method="post" action="/guardian/withdraw"><input type="hidden" name="t" value="${esc(token)}"><button type="submit">동의를 철회하고 계정을 지웁니다 / Withdraw and erase</button></form>`);

export const notePage = (title, text, en) => page('수담: ' + title, `<h1>${esc(title)}</h1><p>${esc(text)}</p>${en ? `<p class="en">${esc(en)}</p>` : ''}`);

export const deletePage = ({ contact }) => page('수담: 계정 삭제 안내', `
<h1>계정과 데이터 삭제 안내</h1>
<p>수담(SUDAM, HERSOFT)의 온라인 계정은 다음 방법으로 지울 수 있습니다.</p>
<h2>게임 안에서</h2>
<p>처음 화면에서 <b>둘이서</b>에 들어가 로그인한 뒤 <b>계정 삭제</b>를 누릅니다. 신청한 때부터 7일 동안은 다시 로그인해 되돌릴 수 있고, 그 뒤에는 로그인 식별값, 별명, 동의 기록, 법정대리인 정보가 지워집니다. 순위와 통계를 위해 대국 결과는 누구의 것인지 알 수 없는 상태로 남습니다.</p>
<h2>게임을 열 수 없을 때</h2>
<p>${contact ? `<a href="mailto:${esc(contact)}">${esc(contact)}</a>로 ` : '운영자에게 '}쓰던 별명을 적어 삭제를 요청해 주세요. 본인 확인을 거쳐 처리합니다.</p>
<p class="en">To delete your account: open the game, go to 둘이서 (online play), sign in and press Delete account. It is erased after seven days unless you sign in and take the request back. If you cannot open the game, write to us with your player name.</p>`);
