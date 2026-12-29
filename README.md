# SAGOT RC · 사곶리 비행장

[브라우저에서 비행하기](https://gameyoupic-afk.github.io/rc-simulator/)

Chrome 등 WebGL 2가 지원되는 브라우저에서 실행한다. ANGEL F3A가 활주로 중앙에서 227°를 향한다. 기본 시점은 기체 가까이에서 시작해 가속하면 뒤로 물러나는 추적 카메라다.

## 첫 비행

W를 눌러 스로틀을 올린다. 대기 속도 55~65 km/h 부근에서 ↓를 약 0.3초 당겼다가 놓는다. 상승하면 S로 출력을 줄이고 ↑와 ↓로 자세를 조절한다. X는 출력 차단, A/D는 러더, ←/→는 롤이다. 바람이 불면 정지 중에도 대기 속도가 표시된다. 고도는 이륙 지점 기준이다.

| 입력 | 동작 |
|---|---|
| 1 / 2 / 3 / 4 | 조종자 추적 / 기체 추적 / FPV / 자유 |
| 드래그 · 휠 | 추적 방향과 거리, 자유 카메라 회전과 확대 |
| Space / R | 일시정지 / 재배치와 배터리 초기화 |
| M / F / H | 소리 / 성능 수치 / 조작법 |
| 설정 | 시각, 바람, 날씨, 화질, 자동 해상도, USB 송신기 |

터치 화면은 왼쪽 스틱에 스로틀과 러더, 오른쪽에 롤과 피치를 배치한다. USB 송신기는 브라우저에서 인식된 4축 이상 장치를 선택해 보정한다. 초기화 후 스로틀을 최저로 내려야 활성화된다.

## 개발

Node.js 22 이상에서 `npm ci`, `npm test`, `npm start` 순서로 실행한다. 주소는 http://127.0.0.1:8173/ 이다. 배포 파일은 정적이며 로컬 Three.js 사본을 포함한다.

- `node tools/browser.mjs local`은 설치된 Chrome과 로컬 파일 응답으로 통합 검사를 수행한다.
- `node tools/browser.mjs live https://gameyoupic-afk.github.io/rc-simulator/`은 배포본을 직접 읽는다.
- 캡처는 captures/에 저장한다. `node tools/vendor.js`로 잠금 파일에 맞춰 Three.js 사본을 갱신한다.

[개발 현황](PROGRESS.md) · [구조](ARCHITECTURE.md) · [제약](KNOWN_ISSUES.md) · [로드맵](ROADMAP.md) · [출처](ASSET_LICENSES.md)
