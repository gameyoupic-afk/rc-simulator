# 워버드 지상 쏠림

대상은 FMS P-51 Voodoo 1100 mm와 F4U 콜세어 1700 mm다(콜세어는 2027-01-02에 1400 mm에서 바뀌었다. 1700 mm 후기와 값은 맨 아래). 2027-01-02에 조사했다. 실기 기록으로 잰 값은 없다.

## 조종자가 한 말

| 기체 | 내용 | 출처 |
| --- | --- | --- |
| Voodoo 1100 (같은 모델) | 4엽 프롭의 토크가 커서 연습이 필요하다. 러더가 들을 때까지 업 엘리베이터로 꼬리를 누른다. 출력을 갑자기 올리거나 러더가 늦으면 반드시 그라운드 루프가 난다 | [Model Airplane News 비행 후기, FMS 게시](https://fmshobby.com/blogs/rc-airplanes/fms-mustangs-review) |
| Dago Red 1100 (같은 크기의 레이서) | 풀 스로틀을 바로 넣으면 꼬리가 뜰 속도가 될 때까지 왼쪽으로 세게 끌린다. 스로틀과 러더를 부드럽게 쓰면 된다 | [Model Aviation](https://www.modelaviation.com/fmsp51d-mustang-dago) |
| 콜세어 1400 (같은 제조사의 작은 모델) | 지상 이동은 풀 업 엘리베이터, 이륙 초반에 오른쪽 러더. 프롭 토크 때문에 그라운드 루프 경향이 있다. 일찍 띄우면 왼쪽으로 기운다. 플랩을 많이 쓰면 앞으로 넘어간다 | [Hobby Squawk](https://www.hobbysquawk.com/forum/rc-airplanes/rc-propeller-airplanes/121134-fms-1400mm-corsair-taxi-trouble) |
| 콜세어 1.2 m (다른 모델) | 착륙 후 오른쪽으로 급하게 돌아 활주로를 벗어남. 반대 러더와 업 엘리베이터로도 잡지 못함 | [RCTech](https://www.rctech.net/forum/rc-flight/1089597-corsair-1-2-ground-looping.html) |
| 동렬 님 | 이륙은 왼쪽으로 많이 틀어지고, 착륙은 좌우 구분 없이 돌아 버린다 | 이 게임의 사용자 |

후기에는 각도나 속도 수치가 없다. RC Groups 글은 열 수 없어 반영하지 못했다.

## 원리와 값

| 항목 | 값 | 근거 |
| --- | --- | --- |
| 후류 회전 | 프롭 토크 / (공기 유량 × 반지름)의 40% (swirl_survival) | 식은 운동량 보존. 40%는 추정이며 후기의 쏠림 정도에 맞춤 |
| 자이로 효과 | 100% | 물리 법칙. 프롭 관성은 기존 추정값 |
| 주바퀴 옆마찰 | 0.85 | 사용자가 준 콜세어 physics.json. Voodoo에도 같은 값을 추정으로 적용 |
| 꼬리바퀴 옆마찰, 미끄럼각 | 0.5, 13° | 추정. 작고 단단한 바퀴와 가는 지지대가 주바퀴보다 늦게, 약하게 잡는 것을 나타냄 |
| 주바퀴 미끄럼각 | 7° | [소형 무인기 타이어 시험](https://www.mdpi.com/2226-4310/11/8/620)에서 5~10°까지 선형 |
| 노면 차이 | 구름저항 ±80%, 0.4 m 칸마다 고정 | 추정. 같은 경로는 늘 같은 결과 |

착륙 회전은 미리 정한 효과가 아니다. 주바퀴가 무게중심보다 앞에 있어서 조금이라도 비스듬하면 옆힘이 더 돌리려 한다([Kitplanes 설명](https://www.kitplanes.com/design-process-landing-gear-part-4/)). 방향은 옆바람, 접지 각도, 노면에 따라 정해진다.

## 한계

- 사람의 조종을 흉내 낸 계산으로 시험했다. 키보드 모의 조종은 이전 1400 mm 콜세어의 옆바람 2 m/s, 기수 3° 비뚤어진 접지에서 회전을 잡지 못한 경우가 있었다.
- 후류가 수직꼬리날개에 더 세게 닿으면서 호버링 회전 반력이 모터 토크의 약 33%로 줄었다(이전 44~49%). 시험표의 추정 하한을 이 두 기체만 40%에서 25%로 낮췄다.
- FMS 게시 후기는 Voodoo의 꼬리바퀴가 고정식이라고 적었다. 게임은 기존대로 러더를 따라 조향한다. 접히지 않는다는 뜻인지 조향도 안 된다는 뜻인지 확인이 필요하다.
- 같은 후기는 착륙 후 약 15 m 안에 선다고 했지만 게임의 활주는 40 m가 넘는다. 노면을 알 수 없어 구름저항은 바꾸지 않았다.

# 콜세어 1700 mm: 후기와 적용한 값

대상은 FMS F4U V3 1700 mm(FMS130P, 5060-KV300, 18×11 4엽, 6S)다. 2027-01-02에 조사했다. V2는 프로펠러(17×10)와 기어가 다른 이전 판이고, FlightLine 1600은 크기가 비슷한 다른 회사 기체다.

## 제원

[FMS 제품 페이지](https://fmshobby.com/products/fms-1700mm-66-9-f4u-v3-corsair-blue-pnp)와 사용자가 준 표가 거의 같다(무게만 5300 g과 5200 g). [설명서](https://gigaplus.makeshop.jp/TRAXXAS/FMS%20PDF/fms_1700m_f4u.pdf)에서 타각(높음/낮음: 에일러론 20/16 mm, 엘리베이터 18/14 mm, 러더 24/20 mm), 무게중심 115~125 mm, 셀당 2.85 V 차단을 가져왔다.

## 후기에서 나온 내용과 적용

| 후기 | 기체 | 게임에 적용한 것 |
| --- | --- | --- |
| 순정 상태에서 96.9 A, 2265 W. 첫 비행은 훌륭했지만 힘이 부족하다. 모터를 키우거나 8S로 바꿔야 한다 ([Hobby Squawk V3](https://www.hobbysquawk.com/forum/rc-airplanes/rc-propeller-airplanes/284393-new-fms-1700mm-corsair-v3)) | V3 | 정지 최대 전류 97 A, 배터리 내부저항 0.0188 Ω(전압 강하에서 계산) |
| 5873 RPM, 78.4 A, 1741 W, 추력 13 lb(5.9 kg), 무게 13 lb 4.5 oz ([Hobby Squawk V2](https://www.hobbysquawk.com/forum/rc-airplanes/rc-warbirds/66457-official-fms-1700mm-f4u-corsair-v2-thread)) | V2 | 18×11로 환산해 정지 추력 68 N, 5750 RPM |
| 추력 6.08 kg에 64 A. 비행 무게 약 5.5 kg ([RC-Network](https://www.rc-network.de/threads/f4u-corsair-1700-von-fms.665897/)) | V2 | 위 추력의 교차 확인 |
| 로켓은 아니지만 수평 비행에서 큰 루프는 문제없다 ([V2 글 5쪽](https://hobbysquawk.com/forum/rc-airplanes/rc-warbirds/66457-official-fms-1700mm-f4u-corsair-v2-thread/page5)) | V2 | 최고 수평 속도 약 29 m/s, 루프 높이 33 m |
| 플랩을 다 내리고 시속 35~40 km로 착륙 ([RC-Network 3쪽](https://www.rc-network.de/threads/f4u-corsair-1700-von-fms.665897/page-3)) | V2 | 풀 플랩 실속 9.6 m/s(34 km/h), 풀 플랩 35° |
| 100 mm는 기수가 너무 무겁고 110 mm에서 잘 난다 ([Hobby Squawk](https://www.hobbysquawk.com/forum/rc-airplanes/rc-propeller-airplanes/63821-fms-f4u-1700mm-corsair), [RC-Network](http://www.rc-network.de/forum/showthread.php/486386-Giant-Corsair-F4U-Spw-1700mm-von-FMS)). V3는 기수에 추를 10 oz 넣은 뒤 아주 잘 난다 | V2, V3 | 제원 범위 115~125 mm에서 가장 앞인 115 mm |
| 러더는 출고 상태에서 한쪽 50 mm로 설명서보다 훨씬 크다. 저율도 에일러론과 엘리베이터는 남는다 | V3 | 러더 최대 26°, LOW는 설명서 수준인 12°. 에일러론 18°, 엘리베이터 12° |
| 이륙에 플랩을 많이 쓰면 앞으로 넘어간다 ([1400 글 안의 1700 언급](https://www.hobbysquawk.com/forum/rc-airplanes/rc-propeller-airplanes/121134-fms-1400mm-corsair-taxi-trouble)) | 1700 | 풀밭에서는 넘어진다. 아스팔트에서는 기수가 내려가지만 넘어지지 않는다 |
| 무난한 착륙에도 기어의 얇은 플라스틱이 부러진다 (V2 글 5쪽). 옆바람 착륙에 기어가 안쪽으로 접혔다 (RC-Network 3쪽) | V2 | 기어 파손 기준을 무게 비율보다 약 10% 낮춤 |
| 조금만 속도가 붙어도 오른쪽 러더를 써도 왼쪽으로 세게 끌린다 ([구매 후기](https://www.reviews.io/product-reviews/store/motionrc.com/FLW3041P?page=2)) | FlightLine 1600 | 러더를 쓰지 않은 이륙은 왼쪽으로 40~43° |
| 실속은 온순하다. 완전히 당겨야 한쪽 날개가 떨어지며 스핀에 든다. 플랩 착륙은 약 40% 스로틀이 필요하다 ([Model Aviation](https://www.modelaviation.com/flightline-f4u-1d-corsair)) | FlightLine 1600 | 스로틀 약 50%로 11.5 m/s 수평 접근. 실속 성질은 이전 값 유지 |
| 이착륙은 문제없었다. 플랩을 쓰면 항력이 크고, 방심하면 실속한다 ([구매 후기](https://www.reviews.io/product-reviews/store/motionrc.com/FLW3041P?page=15)) | FlightLine 1600 | 꼬리바퀴 옆마찰 0.65. 스틱과 키보드 모의 조종 모두 착륙 회전을 잡는다 |
| 스로틀을 부드럽게 올리면 러더로 방향을 충분히 잡는다. 풀 플랩에서도 트림이 거의 변하지 않는다 ([Giant Scale News](https://www.giantscalenews.com/threads/blast-from-the-past-top-flite-giant-scale-f4u-corsair-with-test-flight-video.9903)) | Top Flite 24 lb | 플랩-엘리베이터 믹스 −2.0/−4.5° |

## 추정값

- 정지 추력과 회전수는 V2 실측을 프로펠러 크기로 환산한 값이다. V3의 추력 실측은 찾지 못했다.
- 관성, 항력(보조 탱크와 로켓 포함), 꼬리 면적, 꼬리바퀴 마찰, 기어 스프링, 파손 기준은 계산이나 추정이다.
- 서보 각도는 설명서의 mm를 3D 모델의 조종면 폭으로 나눈 것이다. 플랩 중간 20°는 1400 글의 이륙 플랩이다.
- 기어는 3초에 접히고 꼬리바퀴도 함께 접힌다(실기를 가진 사용자가 확인, 2027-01-02). 내려가는 시간은 따로 듣지 못해 같은 3초로 두었다.
- V2 사용자는 바퀴가 날개 앞전에서 35 mm 뒤에 있다고 쟀다. 게임은 3D 모델을 따라 약 10 mm 뒤다.
- RC Groups의 1700 전용 글(700쪽 이상)과 RCUniverse, 유튜브 영상은 클라우드에서 열 수 없어 반영하지 못했다.
