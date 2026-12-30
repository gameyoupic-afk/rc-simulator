# 런타임 구조

- index.html의 import map이 Three.js r170과 애드온을 vendor/에 연결한다. main.js에서 장면을 구성하고 렌더러와 물리를 구동한다. 시동 시 외부 API 키나 CDN이 필요 없다.
- 전역 좌표는 활주로 중심 37.151573 N, 126.742989 E에서 X 동, Y 상, Z 남이다. SagotRiLayout.js의 u는 047° 방향, v는 남동 방향이다. 공중 사진 기준점과 추정 형상은 각각 보존한다.
- SagotRiAirfield와 SagotRiEnvironment가 정적 지형을 구성한다. AirfieldSurfaceQuery는 24 m 격자와 레이캐스트, 수목 및 건물의 근사 충돌체를 사용한다. 시각용 외곽 DSM은 접지면에서 제외한다.
- DynamicEnvironment는 한국 시각을 UTC 필드로 전달받아 일조를 산출한다. WindControl의 GustCycle은 180 Hz 고정 스텝에서 풍속과 방위를 갱신한다. 기체, HUD, 바람자루, 식생과 배경음이 같은 바람 값을 읽는다. Landscape가 Sky 산란, 구름 이동, PMREM 환경광, 수면, 지표 색 변화, 수목 주변 음영과 지형을 담당한다. 풍향은 불어오는 방위다.
- Transmitter가 정규화한 스로틀과 세 조종축을 FlightDynamics가 1/180초 간격으로 적분한다. 장시간 정지 후 따라잡기는 프레임당 0.1초로 제한한다. 기체 좌표는 +X 오른쪽, +Y 위, -Z 전방이다. 양의 피치는 기수 상승이다.
- Angel.js는 Web GLB를 비동기로 로드한다. 원본의 +Z 기수를 회전하고, 바퀴 접지 자세는 지상에서만 시각적으로 보정한다. 55 m부터 간이 형상으로 바뀐다. 기체 동역학은 시각 모델에 종속되지 않는다.
- Views, Hud, PropAudio가 시점, 표시·조작, Web Audio를 담당한다. 첫 사용자 입력으로 음향을 시작한다. src/audio/Acoustics.js는 고정된 views.station과 활주로 047° 오른쪽 축을 기준으로 음량, 고역 감쇠, 좌우 위치를 계산한다. 방사 속도에 따라 주파수를 바꾸고 거리/343초 후 도착하는 제어값을 보간한다. 재시작 시 대기열을 지운다. FieldAmbience는 기체음이 클 때 자연음을 줄인다. window.sagotAirfield와 window.airfieldSurfaceQuery로 장면, 구역, 비행 상태 및 성능을 확인할 수 있다.
- WebGL2 렌더러를 유지했다. 식생·포장·수면은 GLSL 주입을 사용한다. WebGPU 도입은 해당 재질 이식과 동일 시점 성능 비교가 선행되어야 한다. Unity로 엔진을 변경하지 않았다.

## 송신기 표시

src/radio/RadioMonitor.js의 radioModels에 ID와 모델 정의를 등록한다. Tx16s.js의 load3D()는 Tx16sModel.js를 동적으로 불러온다. 표시를 꺼 둔 경우 첫 표시까지 로딩을 미룬다. 3D 초기화 전이나 파일 및 그래픽 오류 시 기존 faceplate(), centers, travel 기반 SVG를 사용한다. 스틱 좌표는 기존 sticks()가 계산하며 USB 축과 기체 입력 로직에는 영향을 주지 않는다.

TX16S는 별도의 작은 투명 WebGL 캔버스에 정면 직교 투영한다. 모델의 gimbal_L/R은 X축, 그 자식 stick_L/R은 Y축을 회전한다. 최대 ±30°는 화면 표시용 추정치다. LCD는 현재 입력 장치, 모드와 출력으로 CanvasTexture를 갱신한다. 스틱이나 LCD가 변경될 때만 다시 그린다.

## 착륙과 충돌

FlightDynamics는 바퀴별 접촉점 속도를 지면 법선에 투영하고 기체 골격의 지면 접촉을 검사한다. 충돌 직전의 속도, 각속도, 접촉 부위와 법선은 impact에 저장한다. 수면과 경계에서는 이 값을 만들지 않는다. 애니메이션 시간은 시뮬레이션 시간으로 계산한다.

Breakup.js는 원본 기체의 삼각형을 부위별로 한 번 분류하고 버텍스와 재질을 공유한다. 파손 후에는 비행 적분을 멈추고 파편만 120 Hz로 회전·이동한다. 지면 질의와 외곽 접촉점으로 충격과 마찰을 근사한다. 추적·FPV는 잔해 중심을 바라보고 재시작 시 원래 카메라와 온전한 기체로 돌아간다.

## 기본 정밀 지도 · 39개 지점

SurveyField가 기본 주소에서 동적으로 로드된다. SurveyAtlas가 직접 그린 벡터 경계에서 색상, 수면·식생 마스크를 만든다. SurveyHeights는 GLO-30 표고와 SurveyData의 보정값을 사용한다. SurveyMesh는 지면과 물을 분리하고 지면 삼각형 보간식을 AirfieldSurfaceQuery에 연결한다. SurveyStructures의 남양교는 차도·아치·교각을 따로 판정한다. 수목과 건물은 단순화된 충돌 상자를 사용한다. 기존 37개 구역은 ?terrain=classic에서 불러온다. SurveyData.zoneData는 39개 구역의 표식 좌표와 실제 높이 표본 좌표를 분리한다.

## 비행 준비와 일시정지

- FlightDeck이 준비 화면, 일시정지, 환경 설정 및 배지를 관리한다. 준비와 일시정지 중에는 물리와 돌풍 시계가 진행되지 않는다. 바람자루 회전축은 최단 각도로 바람을 따르고 꼬리는 늦게 따라온다.
- Showroom은 동일한 WebGL 2 컨텍스트에서 별도 카메라로 기체를 보여준다. GLSL ES 3.00 필터가 로그 깊이를 복원하고 기체 뒤쪽만 흐린다. Low 또는 부동소수점 다중 샘플 미지원 시 일반 렌더링으로 전환한다. 비행 진입 시 준비 화면용 렌더 타깃을 해제한다.
- 사곶리 비행장은 상대 URL과 기존 기체 파일을 유지한다. 사용자 제공 참조 화면에서 메뉴 흐름을 참고했고 외부 게임 코드, 폰트, 텍스처, 음악을 포함하지 않았다.
