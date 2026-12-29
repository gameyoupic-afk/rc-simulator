# 런타임 구조

- index.html의 import map이 Three.js r170과 애드온을 vendor/에 연결한다. main.js에서 장면을 구성하고 렌더러와 물리를 구동한다. 시동 시 외부 API 키나 CDN이 필요 없다.
- 전역 좌표는 활주로 중심 37.151573 N, 126.742989 E에서 X 동, Y 상, Z 남이다. SagotRiLayout.js의 u는 047° 방향, v는 남동 방향이다. 공중 사진 기준점과 추정 형상은 각각 보존한다.
- SagotRiAirfield와 SagotRiEnvironment가 정적 지형을 구성한다. AirfieldSurfaceQuery는 24 m 격자와 레이캐스트, 수목 및 건물의 근사 충돌체를 사용한다. 시각용 외곽 DSM은 접지면에서 제외한다.
- DynamicEnvironment는 한국 시각을 UTC 필드로 전달받아 일조·풍향·돌풍을 산출한다. Landscape가 Sky 산란, 구름 이동, PMREM 환경광, 수면, 지표 색 변화, 수목 주변 음영과 지형을 담당한다. 풍향은 불어오는 방위다.
- Transmitter가 정규화한 스로틀과 세 조종축을 FlightDynamics가 1/180초 간격으로 적분한다. 장시간 정지 후 따라잡기는 프레임당 0.1초로 제한한다. 기체 좌표는 +X 오른쪽, +Y 위, -Z 전방이다. 양의 피치는 기수 상승이다.
- Angel.js는 Web GLB를 비동기로 로드한다. 원본의 +Z 기수를 회전하고, 바퀴 접지 자세는 지상에서만 시각적으로 보정한다. 55 m부터 간이 형상으로 바뀐다. 기체 동역학은 시각 모델에 종속되지 않는다.
- Views, Hud, PropAudio가 시점, 표시·조작, Web Audio를 담당한다. 음향은 사용자가 켜야 시작한다. window.sagotAirfield와 window.airfieldSurfaceQuery로 장면, 구역, 비행 상태 및 성능을 확인할 수 있다.
- WebGL2 렌더러를 유지했다. 식생·포장·수면은 GLSL 주입을 사용한다. WebGPU 도입은 해당 재질 이식과 동일 시점 성능 비교가 선행되어야 한다. Unity로 엔진을 변경하지 않았다.

## 송신기 표시

src/radio/RadioMonitor.js의 radioModels에 ID와 모델 정의를 등록한다. Tx16s.js의 faceplate(), centers, travel과 같은 형식을 사용한다. SVG는 data-gimbals와 LCD 필드, tx-steel 그라디언트를 제공한다. 설정 선택지는 이 목록에서 생성한다. 외형 등록은 USB 매핑에 영향을 주지 않는다. Transmitter.settings.mode를 터치, USB와 표시가 공유한다. 매 프레임 입력을 읽은 직후 변경된 스틱과 LCD만 갱신한다.
