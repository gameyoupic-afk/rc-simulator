# Bluesky RC 회원 설정 연결

## 현재 운영 상태

서울 프로젝트의 공개 URL과 브라우저용 키를 설정했다. Supabase의 이메일 인증은 활성화됐고 Google은 비활성 상태다. 프로젝트 소유자가 SQL을 실행했고 익명 접근은 42501로 차단된다. 로그인 요청이나 기존 세션이 없는 게스트는 인증 SDK를 내려받지 않는다.

관리자는 Authentication의 Confirm sign up과 Magic link or OTP 메일 본문에 각각 `<p>Bluesky RC 인증번호는 <strong>{{ .Token }}</strong>입니다.</p>`를 저장한다. 팀원 주소로 받은 번호는 게임 안에만 입력한다. 첫 저장 후 새로고침해 복원을 확인한다. `teamEmailOnly`는 화면 안내용이고 실제 발송 범위는 Supabase 메일 설정이 결정한다.

`node tools/check-cloud-connection.mjs https://gameyoupic-afk.github.io/rc-simulator/`는 실제 공개 키로 인증 설정과 익명 권한을 점검한다. 이 검사에서 인증번호 발송 요청은 네트워크로 보내지 않는다.

## 대상과 범위

- 무료 조직의 전용 프로젝트를 사용한다. 프로젝트 생성 비용이 0인지 확인한다. 무료 할당량이나 인증이 부족하면 결제 없이 게스트 모드를 유지한다.
- 저장 데이터는 그래픽, 시각, 날씨, 풍향, 카메라, 소리, 송신기 표시, 모드, 장치별 축·보정·트림·반전·레이트·엑스포, 배지다. USB 장치명은 해당 기기의 프로필을 찾는 데 쓰인다. 실시간 비행 상태와 스틱 움직임, 계정 비밀번호, 인증 토큰은 설정 데이터에 포함하지 않는다.
- 회원별 현재 설정 한 개를 최대 32 KiB JSON으로 보관한다. 첫 저장은 명시적으로 실행하고 이후 1.8초 동안 변경이 없을 때 동기화한다. 충돌하면 저장을 중단한다. 새로고침 시 저장하지 못한 변경은 사라질 수 있다.

## 운영 연결

1. Supabase SQL 편집기 또는 마이그레이션 도구로 `supabase/migrations/20261231110000_pilot_settings.sql`을 새 프로젝트에 한 번 적용한다. public 스키마의 Data API 접근을 확인한다. 테이블 RLS를 유지한다.
2. Auth의 사이트 URL과 허용 리디렉션에 `https://gameyoupic-afk.github.io/rc-simulator/`를 정확히 등록한다.
3. 사용할 인증 방법을 구성한다. Google은 [공식 절차](https://supabase.com/docs/guides/auth/social-login/auth-google)에 따라 OAuth 클라이언트와 Supabase 콜백을 설정한다. 이메일은 가입 및 매직링크 템플릿에서 `{{ .Token }}`으로 인증번호를 표시한다. [기본 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)는 프로젝트 팀 주소에만 메일을 보낸다. 외부 회원에게 이메일 로그인을 공개하려면 발신 서비스가 필요하다. 인증 수단이 준비된 경우에만 해당 버튼을 활성화한다.
4. `src/cloud/config.js`에 프로젝트 HTTPS URL, 브라우저용 sb_publishable_ 키, 준비된 제공자의 불리언 값만 입력한다. 서비스 역할 키, DB 비밀번호, 관리 토큰 및 OAuth 비밀키는 클라이언트와 저장소에 넣지 않는다.
5. `npm test`, `node tools/check-cloud.mjs`, `node tools/browser.mjs local`을 실행한다. check-cloud는 로컬 코드와 모의 API를 사용한다. 실서비스 인증 확인은 별도다.
6. 실제 두 테스트 계정으로 첫 저장, 다른 브라우저 복원, 서로 다른 장치의 보정값 분리, 동시 저장 충돌과 로그아웃을 확인한다. 이후 공개판을 검증한다. 연결을 중단할 때는 설정 파일에서 제공자 플래그만 끄면 기존 게스트 경로를 사용한다.
