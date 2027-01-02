# 런타임 구조

Account는 로딩 직후의 로그인 창, 가입, 자동 로그인, 저장 단추를 담당한다. PilotId는 아이디를 NFKC 및 소문자로 정규화하고 SHA-256의 앞 24바이트를 고정 도메인의 내부 별칭으로 변환한다. 이 규칙을 변경하면 기존 사용자 로그인이 깨진다. 비밀번호는 Supabase Auth로만 전송한다. 메일 확인을 끈 전용 프로젝트를 사용하며 별칭이나 표시 이름에 권한을 부여하지 않는다.

## 사용자 설정

Preferences는 게스트일 때만 기존 브라우저 저장소를 사용한다. 인증 세션은 로그아웃할 때까지 localStorage에 둔다. 세션이 있으면 게임 초기화 전에 회원별 서버 스냅숏을 읽어 메모리에서 관리하고, 로딩 뒤에 로그인하면 main.js의 useSettings가 각 모듈의 load로 설정을 다시 읽게 한다. 설정을 읽는 모듈을 추가하면 여기에도 넣어야 한다. Profile은 마지막 저장과 비교해 변경 여부만 알리고 사용자가 누를 때만 쓴다. 게임이 스스로 다시 로딩할 때(지도 변경)는 미저장 변경을 sessionStorage로 넘긴다. 로그인한 아이디와 토큰은 cloud/Pilot.js로 다른 모듈에 알린다. 자동화된 브라우저(navigator.webdriver)에서는 로그인 창을 띄우지 않는다. 업데이트는 사용자와 기존 revision이 모두 일치해야 한다. PostgreSQL이 revision, updated_at을 생성하고 RLS로 회원 간 접근을 차단한다. 저장 충돌 시 쓰기를 중지하고 서버 설정을 불러오게 한다. 연결 조건과 검증 방법은 docs/cloud.md에 있다.

## 송신기 설정과 비행 입력

FlightDeck이 송신기 탭을 열면 RadioMonitor.setPreview()가 기존 캔버스와 SVG를 설정 화면으로 옮긴다. 비행 복귀 시 원래의 위치와 숨김 설정, 불투명도를 복구한다. 설정이 보일 때만 Transmitter.preview()가 40 ms마다 입력을 읽는다. 스틱과 그래프는 같은 샘플을 쓰고 설정의 LCD와 막대는 비행 시동 제한 적용 전 값을 표시한다. 키보드 시험용 스로틀은 비행 입력과 별도로 유지한다.

StickCalibration은 범위와 중립을 임시 보관한다. 마지막 단계에서만 임시값을 decode에 넘기고 스로틀 최저를 다시 확인한 뒤 저장한다. 취소, 탭 전환, 닫기, 연결 해제 시 임시값은 폐기한다. 실비행은 기존 read()의 안전 절차를 거친다.

- AircraftShadow.js는 ANGEL 모델과 조종면 노드의 형상과 자세를 공유한다. 기체 중심을 따라가는 폭 1.88 m의 직교 카메라로 태양 방향에서 깊이와 빛이 가려지는 비율을 그린다. 해상도는 Low부터 Ultra까지 각각 128, 256, 512, 1024 정사각이다. 고속 프로펠러는 원판의 불투명도 분포를 사용한다. 태양광을 따라 기체 중심에서 32~60 m 떨어진 구간에서 그림자를 줄인다. 파손 시 온전한 기체의 투영을 끄며 파편은 기존 환경 그림자를 쓴다.
- 아스팔트의 간접광 차폐는 현재 GLB의 바퀴별 최저점과 지면 간격으로 계산한다. 이는 렌더링 전용이며 ConfiguredFlight의 접지 계산과 독립적이다. 기체 모델을 교체할 때는 바퀴 접점과 그림자 범위를 다시 확인한다.
- SunCascade.js는 세기 0인 두 번째 방향광의 그림자 지도에 고정 지형물만 담고, lights_fragment_begin 셰이더 조각을 바꿔 기체 주변 지도와 이어 쓴다. 움직이는 물체는 이 지도에 넣지 않는다. Low에서는 끈다.
- GroundDetail.js는 잔디 타일을 타일 자신의 평균색으로 나눈 비율만 지표에 곱한다. 타일을 다시 만들어도 구역별 색이 유지된다.
- PlantLighting.js는 갈대·갓길 풀의 컬러 패스와 방향광 깊이 패스에 동일한 정점 변환과 풍속·시간을 넣는다. Landscape는 그림자 범위가 32 m를 넘는 광역 화면에서 잔풀의 그림자 투영을 생략한다. Low에서는 환경의 태양 그림자를 끄고 기체 전용 그림자는 유지한다.
- VergeFloor.js는 실제 인스턴스 뿌리 위치로 활주로 주변 384×96 m의 단일 채널 차폐 지도를 한 번 만들고, 지표면에 절차적으로 만든 마른 풀과 흙 입자층을 더한다. 이 층은 날씨와 관계없는 접지 음영으로 동적 투영 그림자와 분리된다.

- index.html의 import map이 Three.js r170과 애드온을 vendor/에 연결한다. main.js에서 장면을 구성하고 렌더러와 물리를 구동한다. 시동 시 외부 API 키나 CDN이 필요 없다.
- 전역 좌표는 활주로 중심 37.151573 N, 126.742989 E에서 X 동, Y 상, Z 남이다. SagotRiLayout.js의 u는 047° 방향, v는 남동 방향이다. 공중 사진 기준점과 추정 형상은 각각 보존한다.
- SagotRiAirfield와 SagotRiEnvironment가 정적 지형을 구성한다. AirfieldSurfaceQuery는 24 m 격자와 레이캐스트, 수목 및 건물의 근사 충돌체를 사용한다. 시각용 외곽 DSM은 접지면에서 제외한다.
- DynamicEnvironment는 한국 시각을 UTC 필드로 전달받아 일조를 산출한다. WindControl의 GustCycle은 240 Hz 고정 스텝에서 풍속과 방위를 갱신한다. 기체, HUD, 바람자루, 식생과 배경음이 같은 바람 값을 읽는다. Landscape가 Sky 산란, 구름 이동, PMREM 환경광, 수면, 지표 색 변화, 수목 주변 음영과 지형을 담당한다. 풍향은 불어오는 방위다.
- Transmitter가 정규화한 스로틀과 세 조종축을 ConfiguredFlight가 1/240초 간격으로 반암시적 Euler 적분한다. 240 Hz 타이머의 누적기는 렌더와 분리되고 정지 후 따라잡기는 dispatch당 최대 0.25초(60스텝)로 제한한다. 입력은 각도나 각속도에 직접 가산하지 않는다. 구 FlightDynamics는 기존 테스트용 참조이며 런타임 기체 생성 경로에서 사용하지 않는다. 기체 좌표는 +X 오른쪽, +Y 위, -Z 전방이다. 양의 피치는 기수 상승이다.
- Angel.js는 Web GLB를 비동기로 로드한다. 원본의 +Z 기수를 회전하고, 시각 기체는 물리 자세를 그대로 사용하고 로딩된 스캔은 모든 거리에서 동일하다. 기체 동역학은 시각 모델에 종속되지 않는다.
- ControlSurfaces.js는 *_rigged.glb 노드의 extras(control, axis, side, gear)를 읽어 flight.servos와 gearExtension으로 회전한다. 뒷전 내림(러더는 오른쪽)이 양수다. ServoBench는 비행 밖에서 같은 FlightControls를 돌리고, RateSettings는 기체별 엑스포와 레이트를 FlightControls.tx에 넣는다.
- Views, Hud, PropAudio가 시점, 표시·조작, Web Audio를 담당한다. 첫 사용자 입력으로 음향을 시작한다. src/audio/Acoustics.js는 LOS의 고정 views.station 또는 이동 카메라 및 청취자의 오른쪽 축을 기준으로 음량, 고역 감쇠, 좌우 위치를 계산한다. 방사 속도에 따라 주파수를 바꾸고 거리/343초 후 도착하는 제어값을 보간한다. 재시작 시 대기열을 지운다. FieldAmbience는 기체음이 클 때 자연음을 줄인다. window.sagotAirfield와 window.airfieldSurfaceQuery로 장면, 구역, 비행 상태 및 성능을 확인할 수 있다.
- WebGL2 렌더러를 유지했다. 식생·포장·수면은 GLSL 주입을 사용한다. WebGPU 도입은 해당 재질 이식과 동일 시점 성능 비교가 선행되어야 한다. Unity로 엔진을 변경하지 않았다.

## 송신기 표시

src/radio/RadioMonitor.js의 radioModels에 ID와 모델 정의를 등록한다. Tx16s.js의 load3D()는 Tx16sModel.js를 동적으로 불러온다. 표시를 꺼 둔 경우 첫 표시까지 로딩을 미룬다. 3D 초기화 전이나 파일 및 그래픽 오류 시 기존 faceplate(), centers, travel 기반 SVG를 사용한다. 스틱 좌표는 기존 sticks()가 계산하며 USB 축과 기체 입력 로직에는 영향을 주지 않는다.

TX16S는 별도의 작은 투명 WebGL 캔버스에 정면 직교 투영한다. 모델의 gimbal_L/R은 X축, 그 자식 stick_L/R은 Y축을 회전한다. 최대 ±30°는 화면 표시용 추정치다. LCD는 현재 입력 장치, 모드와 출력으로 CanvasTexture를 갱신한다. 스틱이나 LCD가 변경될 때만 다시 그린다.

## 착륙과 충돌

GroundContact와 ConfiguredFlight는 바퀴별 접촉점 속도를 지면 법선에 투영하고 기체 골격의 지면 접촉을 검사한다. 충돌 직전의 속도, 각속도, 접촉 부위와 법선은 impact에 저장한다. 수면과 경계에서는 이 값을 만들지 않는다. 애니메이션 시간은 시뮬레이션 시간으로 계산한다.

Breakup.js는 원본 기체의 삼각형을 부위별로 한 번 분류하고 버텍스와 재질을 공유한다. 파손 후에는 비행 적분을 멈추고 파편만 120 Hz로 회전·이동한다. 지면 질의와 외곽 접촉점으로 충격과 마찰을 근사한다. 추적·FPV는 잔해 중심을 바라보고 재시작 시 원래 카메라와 온전한 기체로 돌아간다.

## 기본 정밀 지도 · 39개 지점

SurveyField가 기본 주소에서 동적으로 로드된다. SurveyAtlas가 직접 그린 벡터 경계에서 색상, 수면·식생 마스크를 만든다. SurveyHeights는 GLO-30 표고와 SurveyData의 보정값을 사용한다. SurveyMesh는 지면과 물을 분리하고 지면 삼각형 보간식을 AirfieldSurfaceQuery에 연결한다. SurveyStructures의 남양교는 차도·아치·교각을 따로 판정한다. 수목과 건물은 단순화된 충돌 상자를 사용한다. 기존 37개 구역은 ?terrain=classic에서 불러온다. SurveyData.zoneData는 39개 구역의 표식 좌표와 실제 높이 표본 좌표를 분리한다.

## 비행 준비와 일시정지

- FlightDeck이 준비 화면, 일시정지, 환경 설정 및 배지를 관리한다. 준비와 일시정지 중에는 물리와 돌풍 시계가 진행되지 않는다. 바람자루 회전축은 최단 각도로 바람을 따르고 꼬리는 늦게 따라온다.
- Showroom은 동일한 WebGL 2 컨텍스트에서 별도 카메라로 기체를 보여준다. GLSL ES 3.00 필터가 로그 깊이를 복원하고 기체 뒤쪽만 흐린다. Low 또는 부동소수점 다중 샘플 미지원 시 일반 렌더링으로 전환한다. 비행 진입 시 준비 화면용 렌더 타깃을 해제한다.
- 사곶리 비행장은 상대 URL과 기존 기체 파일을 유지한다. 사용자 제공 참조 화면에서 메뉴 흐름을 참고했고 외부 게임 코드, 폰트, 텍스처, 음악을 포함하지 않았다.

## 공통 기체 데이터와 공간 공기

manifest.json → Registry → ConfiguredFlight / ConfiguredPowertrain / FlightControls / GroundContact. 모든 기체가 동일한 접지 solver와 240 Hz clock을 사용하며 각 블록의 누락 허용 항목만 지정 fallback으로 정규화한다. Wing strip 국소 속도는 선속도 + ω×r − WindField(p,t)이다. AirfieldSurfaceQuery의 sampleGround는 장애물 상면을 분리하고 sweepObstacle은 격자형 3D 충돌체를 탐색한다. 바람자루 swivel은 physics timer에서만 적분하고 렌더링 패스에서는 cloth geometry를 갱신한다.

## 함께 비행

`src/net/Multiplayer.js`가 명단, 상대 기체(`Fleet`), 네임택(`Bubbles`), 공통 바람을 묶고 `FieldLink`가 서버와 연결한다. 서버(`server/src/index.js`)는 물리를 계산하지 않고 자리와 자세만 중계한다. 누가 들어올 수 있는지는 서버의 `pilot()` 한 곳에서 정한다. 시험: `server/`에서 `npm run dev` 뒤 `node check.mjs`, 게임은 `?multi=local`.

관전(`src/spectator/`)은 자리 번호 -1로 들어오는 접속이다(`watch=1`). 서버는 관전자를 좌석과 따로 세고 `crowd` 메시지로 이름만 알리며, 관전자가 보낸 자세는 버린다. 관전자가 있으면 혼자 나는 사람도 자세를 보내지만 그 사람의 바람과 하늘은 바뀌지 않는다. 물리, 기록, 좌석은 관전 중에 멈춘다. 손은 사용자가 준 그림에서 배경을 지운 것(`tools/spectator-hand/cut.py`)이고, 자기 렌즈를 쓰는 별도 장면으로 마지막에 덧그리므로 확대해도 커지지 않는다. 밝기와 색은 태양과 하늘빛을 따른다.
