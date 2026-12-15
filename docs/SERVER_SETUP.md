# 둘이서 서버 올리기 (Fly.io)

서버는 로그인, 동의, 별명, 중계를 하는 Node 프로세스 하나와 SQLite 파일 하나다. 판을 계산하지 않으므로 가장 작은 기계 한 대로 충분하다. 아래에서 계정 가입, 결제, 도메인 구매, 비밀값 입력은 운영자가 직접 한다. 비밀값은 대화나 저장소에 적지 않고 `fly secrets`와 GitHub 시크릿에만 넣는다.

## 0. 비용 (2026-12 기준, 바뀔 수 있음)

| 항목 | 값 |
|---|---|
| Fly.io 기계 shared-cpu-1x 256MB 상시 가동 | 월 2달러쯤 |
| 저장 장치 1GB | 월 0.15달러쯤 |
| Fly.io Free 요금제 | 2026-11에 생긴 요금제로, 매달 5달러어치 사용량을 준다고 공지되어 있다. 조건(카드 등록, 지역)은 가입 화면에서 확인 |
| 도메인 .com (Cloudflare Registrar) | 연 10달러쯤, 갱신도 같은 값 |
| 게임 페이지 (GitHub Pages) | 무료 |

## 1. 순서

도메인 없이도 `https://<앱이름>.fly.dev`로 먼저 올려 시험할 수 있다.

### 가. Fly.io

명령줄 없이 하는 길: Fly.io에 가입해 결제 수단을 등록하고, 대시보드의 Tokens에서 조직 토큰을 만들어 GitHub 저장소 Settings > Secrets and variables > Actions 에 시크릿 `FLY_API_TOKEN`으로 넣는다. Google 클라이언트 ID와 문의 주소는 `fly.toml`에 이미 들어 있다. 그다음 Actions 탭에서 "Server setup (run once)"를 실행하면 앱, 저장 장치, 서버 비밀키를 만들고 배포까지 한다. 서버 비밀키는 그 안에서 만들어져 어디에도 찍히지 않으므로, 배포 뒤 `fly ssh console -C "printenv SUDAM_SECRET"`으로 꺼내 따로 보관한다. 이 작업은 실제 Fly 계정으로 돌려 보지 못했다.

명령줄로 하는 길:

```sh
# flyctl 설치 뒤
fly auth login
fly apps create hersoft-sudam                 # 이름이 이미 있으면 다른 이름으로 만들고 fly.toml의 app도 고친다
fly volumes create sudam_data --region nrt --size 1
fly secrets set SUDAM_SECRET="k1:$(openssl rand -base64 48)"
fly secrets set GOOGLE_CLIENT_IDS="<웹 클라이언트 ID>,<안드로이드 클라이언트 ID>"
fly secrets set PUBLIC_URL="https://hersoft-sudam.fly.dev" CONTACT="<문의 전자우편>"
fly deploy
```

- `SUDAM_SECRET`은 한 번 정하면 잃어버리면 안 된다. 이 값으로 계정을 알아보고 보호자 정보를 암호화하므로, 잃으면 모든 계정이 로그인하지 못한다. 비밀번호 관리자에 따로 보관한다.
- 지역 `nrt`는 도쿄다. Fly.io에는 서울 지역이 없다. 다른 지역으로 바꾸면 개인정보 처리방침의 국외 이전 항목과 보호자 동의 화면(`server/pages.mjs`)의 문구도 고쳐야 한다.
- 기계는 한 대만 둔다. 방 정보가 메모리에 있고 DB가 파일이어서 여러 대로 늘리면 안 된다.

### 나. 자동 배포

```sh
fly tokens create deploy              # 나온 값을 GitHub 저장소 Settings > Secrets > Actions 에 FLY_API_TOKEN 으로 등록
```

등록하면 main에 `server/`가 바뀔 때마다 `.github/workflows/server.yml`이 시험을 돌린 뒤 배포한다. 등록 전에는 시험만 돌고 배포는 건너뛴다.

### 다. Google 로그인

만든 것(2026-12-16): Google Cloud 프로젝트 `hersoft-sudam`(이름 SUDAM, 소유 hersoftproduct@gmail.com), OAuth 동의 화면(앱 이름 수담 SUDAM, 외부, 테스트 중, 지원과 연락처 hersoftproduct@gmail.com), 웹 클라이언트 SUDAM web(원본 `https://hyoungshick.github.io`, `http://localhost`, `http://localhost:8000`), 테스트 사용자 두 명(hyoungshick@gmail.com, hersoftproduct@gmail.com). 테스트 중인 동안은 테스트 사용자만 로그인할 수 있다. 공개 전에 대상 화면에서 앱을 게시한다. 웹 클라이언트에는 보안 비밀번호도 만들어졌지만 수담은 ID 토큰만 쓰므로 쓰지 않는다.


Google Cloud 콘솔에서 프로젝트를 만들고 OAuth 동의 화면을 채운 뒤 클라이언트 ID를 만든다.

- 웹: 승인된 JavaScript 원본에 게임 주소(`https://hyoungshick.github.io`, 도메인을 사면 그 주소도)를 넣는다.
- 안드로이드: 패키지 이름과 서명 키의 SHA-1 지문이 필요하다. 지금 APK는 디버그 서명이라 지문이 고정되지 않으므로, 고정 서명 키를 먼저 만들어 저장소 시크릿에 넣어야 한다(미뤄 둔 항목).
- iOS: 앱을 만들 때 추가한다. `GOOGLE_CLIENT_IDS`에 쉼표로 덧붙이면 된다.

### 라. 도메인

1. Cloudflare Registrar에서 도메인을 산다.
2. 서버: `fly certs add api.<도메인>` 을 실행하면 넣어야 할 DNS 값(CNAME `api` → `<앱이름>.fly.dev` 등)을 알려 준다. Cloudflare DNS에 그대로 넣되 프록시(주황 구름)는 끈다. 그 뒤 `fly secrets set PUBLIC_URL="https://api.<도메인>"`.
3. 게임: GitHub 저장소 Settings > Pages 에서 사용자 지정 도메인을 넣고, 안내되는 DNS 값을 Cloudflare에 넣는다. 그 뒤 `fly secrets set ORIGINS="https://<도메인>,https://localhost,capacitor://localhost"`.

### 마. 만 14세 미만 가입 (꺼 둠)

지금은 만 14세 이상만 받는다. 나중에 보호자 동의를 받아 14세 미만도 받으려면 메일 발송 서비스(코드는 Resend의 HTTP API에 맞춰져 있다)에 도메인을 등록하고 아래 값을 넣는다. 켜기 전에 약관과 처리방침을 그에 맞게 고치고 법률 검토를 받아야 한다.

```sh
fly secrets set UNDER14=1 RESEND_API_KEY="<키>" MAIL_FROM="수담 <no-reply@<도메인>>"
```

만 14세 미만으로 확인된 계정은 `fly ssh console -C "node admin.mjs erase <별명> 14세 미만"`으로 바로 지운다.

### 바. 게임에서 서버 쓰기

지금 게임은 주소에 `?api=https://<서버 주소>`를 붙였을 때만 둘이서가 열린다. 공개할 때(6단계) 기본 주소를 코드에 넣는다.

## 2. 운영

```sh
fly logs
fly ssh console -C "node admin.mjs stats"
fly ssh console -C "node admin.mjs show <별명>"
fly ssh console -C "node admin.mjs suspend <별명> 7 욕설"
fly ssh console -C "node admin.mjs rename <별명> 부적절한 별명"
fly ssh console -C "node admin.mjs ban <별명> 부정행위"
```

- 백업: 서버가 하루 한 번 `/data/backup/`에 DB 사본을 떠 7개를 둔다. Fly도 저장 장치의 사본을 날마다 뜬다(보관 기간은 Fly 문서에서 확인). 서버 밖으로 내려받으려면 `fly ssh sftp get /data/backup/sudam-<날짜>.db`. 내려받은 파일에는 개인정보가 들어 있으므로 암호화해 보관하고 처리방침의 백업 보관 기간 안에 지운다.
- 비밀키 바꾸기: `fly secrets set SUDAM_SECRET="k2:<새 값>,k1:<옛 값>"`. 옛 기록은 옛 키로 읽히고, 이용자가 다시 로그인할 때 새 키로 옮겨진다. 옛 키는 지우지 않고 둔다.
- 앱 강제 업데이트: 통신 규약을 바꾼 새 앱이 충분히 퍼진 뒤 `fly secrets set NET_MIN=<판 번호>`.
- 배포와 재시작: 서버는 내려가라는 신호를 받으면 새 방을 받지 않고 두고 있는 판이 끝나기를 최대 4분 기다린다. 그래도 배포는 사람이 적은 시간에 한다. 서버가 갑자기 죽으면 두던 판은 양쪽 모두 무효로 끝난다.
- 약관이나 처리방침을 바꾸면 `TERMS_VERSION`, `PRIVACY_VERSION`을 새 날짜로 올린다. (기존 회원에게 다시 동의를 받는 화면은 아직 없다. 5단계에서 만든다.)

## 3. 올리기 전에 확인할 것

- [ ] `SUDAM_SECRET`을 따로 보관했다
- [ ] `/health`가 `{"ok":true}`를 준다
- [ ] 웹에서 실제 Google 로그인이 된다
- [ ] 약관과 처리방침의 빈칸을 채우고 법률 검토를 받았다
- [ ] Play Console의 데이터 보안 양식과 계정 삭제 주소(`<서버 주소>/delete`)를 넣었다
