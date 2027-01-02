# 에셋 출처

- 클라우드 기능을 활성화한 경우에만 @supabase/supabase-js 2.121.0 (MIT, https://github.com/supabase/supabase-js)을 jsDelivr에서 무결성 확인 후 불러온다. 로컬 DB 검증에는 @electric-sql/pglite 0.6.4 (Apache-2.0, https://github.com/electric-sql/pglite)를 사용한다.

- `assets/club/bluesky-rc.jpg`는 모임에서 사용하는 구름 배경, Bluesky RC 로고, 손글씨와 네 가지 색상 견본이 담긴 사용자 제공 이미지다. 사용자가 이 시뮬레이터에서 이름과 디자인을 사용하도록 요청했다. 원본 JPEG를 그대로 보존하고 index.html의 SVG에서 영문과 한글을 밝은 색으로 표시한다. 네모 네 개와 그 위에 겹치는 y의 끝부분은 원본을 참고해 SVG로 그렸다. 별도의 재사용 허가는 확인되지 않았다.

- `assets/terrain/ground_turf_{diff,nor}.jpg`는 `tools/bake-ground.mjs`가 직접 작성한 풀잎 모형을 렌더링한 결과다. 외부 사진은 사용하지 않았다.

- `assets/buildings/*.jpg`는 `tools/bake-buildings.mjs`가 만든 절차적 질감이다. 외부 사진은 사용하지 않았다.

- VergeFloor.js의 토양 입자와 마른 풀 텍스처, SurveyVerge.js의 풀잎, SurveyReeds.js의 가는 이삭은 직접 작성한 생성 코드로 만든다. 새 외부 원본과 드론 촬영물은 사용하지 않았다.

- SurveyRange.js의 확대 식생은 프로젝트 코드로 생성한다. 기존 Three.js의 BufferGeometryUtils를 사용한다. 새 외부 사진이나 원본 드론 자료는 아직 포함하지 않았다.

- `SurveyWoodland.js`의 줄기, 큰 가지, 잔가지, 잎 무리 형상과 투명도 텍스처를 프로젝트 코드에서 생성한다. 별도의 나무 모델이나 사진 텍스처는 사용하지 않았다.

- `assets/terrain/asphalt_02_{diff,nor_gl,rough}_2k.jpg` 세 장은 Rob Tuytel의 [Asphalt 02](https://polyhaven.com/a/asphalt_02) 원본이다. [Poly Haven CC0](https://polyhaven.com/license), 폭 3 m, 2048×2048. 정면 활주로의 색상·법선·거칠기 채널을 셰이더로 혼합한다.
- `SurveyReeds.js`의 줄기·잎·이삭은 코드에서 생성한다. 사용자 비교 사진은 게임 에셋에 포함하지 않는다.

- assets/aircraft/angel-web.glb는 사용자가 제공한 ANGEL F3A.glb(약 200만 삼각형)를 `tools/refine-aircraft/aircraft.py`로 12만 5천 삼각형으로 줄이고 뭉개진 글자와 무늬를 다시 그린 파생본이다. 원본은 저장소에 포함하지 않는다. 기체 도장, 로고 및 모델에 별도 오픈소스 라이선스를 부여하지 않는다.
- vendor/three의 Three.js 0.170.0과 애드온은 [MIT](vendor/three/LICENSE)다. 개발 검사에 사용하는 playwright-core는 Apache-2.0이다.
- assets/terrain/sagot-glo30.bin은 [AWS 공개 데이터](https://registry.opendata.aws/copernicus-dem/)에서 2026-12-29에 받은 Copernicus_DSM_COG_10_N37_00_E126_00_DEM 타일을 발췌·재표본화했다. [이용 조건](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM)

  produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
- 활주로 수치, 지형 앵커와 사진 판독값은 기존 프로젝트와 사용자 인수인계서에서 가져왔다. 원본 항공사진은 배포하지 않는다.
- 포장 질감, 식생 마스크, 지표와 물결은 코드로 생성한다. 기체음, 새소리와 바람은 직접 작성한 Web Audio 발진기와 필터 노이즈로 합성한다. 녹음된 사운드와 음악은 포함하지 않는다.
- TX16S MKII의 대체 2D 표시는 [RadioMaster 제품 정보](https://radiomasterrc.com/products/tx16s-mark-ii-radio-controller)를 참고해 직접 만든 SVG다. 제품명은 모델 식별용이다. 제조사 사진과 RealFlight의 그래픽은 포함하지 않는다.
- 39개 지점 정밀 지도는 사용자가 표시한 200 m 격자와 지형 설명을 참고해 벡터 도형 및 절차적 식생을 직접 만들었다. 바탕 항공사진과 생성 시안은 포함하지 않는다. 표고 원본과 가공 지형에는 위 Copernicus DEM 고지를 적용한다.
- 비행 준비 화면의 날개 문양과 아이콘은 직접 그린 SVG다. 배경과 일시정지 카드 이미지는 실행 중인 사곶리 3D 장면에서 렌더링한다. 참조 게임의 스크린샷과 음원을 배포하지 않는다.
- assets/radio/tx16s_web.glb는 사용자가 이 게임의 송신기 교체 및 공개 배포를 위해 제공한 3D 모델이다. 원본과 동일한 파일을 사용하며 LCD 표시만 실행 중에 바꾼다. 별도의 외부 재사용 허가는 확인되지 않았다.

- assets/radio/t18sz_web.glb는 사용자가 이 게임에 쓰도록 제공한 T18SZ 3D 모델(약 200만 삼각형)을 `tools/build-t18sz`로 고치고 줄인 파생본이다. 원본은 저장소에 포함하지 않는다. 스위치 배치는 [후타바 설명서](https://futabausa.com/wp-content/uploads/2018/09/18SZ.pdf)를 참고했고 설명서의 그림과 사진은 포함하지 않는다. 제품명과 로고는 모델 식별용이며 별도의 외부 재사용 허가는 확인되지 않았다.

## Additional aircraft (2027-01-01)
- `assets/models/voodoo_optimized.glb`: user-provided optimized model, preserved byte-for-byte, used by a physics test only. `assets/models/vulcan_70mm_optimized.glb`: derived from the user-provided `vulcan.glb` (same mesh as the earlier optimized file, 4096 textures; not in the repository) by `tools/refine-aircraft/aircraft.py vulcan` (dents smoothed, lettering and trim redrawn). Original modeling provenance and redistribution license were not independently verified; repository owner should confirm rights before redistribution.
- `data/aircrafts/*.json`: user-supplied simulation data preserved byte-for-byte. Values are not independently certified manufacturer data.
- EDF, propeller and impact sound synthesis, wingtip ribbons, nozzle shimmer and test code are original procedural implementation.
- `assets/models/voodoo_sealed.glb`: derived from the user-provided 2 M triangle `voodoo.glb` by `tools/refine-aircraft/aircraft.py voodoo` (aligned to game coordinates, reduced, rotor separated, lettering redrawn). Same unverified provenance. The original is not in the repository.
- `assets/models/dago_red_sealed.glb`, `assets/models/dago_red_rigged.glb`: derived from the user-provided 2 M triangle Dago Red GLB by `tools/refine-aircraft/aircraft.py dago` and `node tools/rig-aircraft.mjs dago`. Lettering redrawn with Paytone One, Barlow Condensed, Crimson Text, Jost and Damion (OFL). The maker's product photographs were only looked at, none is included. Dago Red, FMS and AeroShell are marks of their owners.
- `assets/models/f4u_corsair_sealed.glb`, `assets/models/f4u_corsair_rigged.glb`: derived from the user-provided 2 M triangle Corsair GLB by `tools/refine-aircraft/aircraft.py corsair` and `node tools/rig-aircraft.mjs corsair` (levelled, reduced, brought to 1700 x 1360 mm, rotor squared to 18 in, unreadable lettering removed, wing markings redrawn with Barlow Condensed, OFL). Same unverified provenance. The original is not in the repository.
- Lettering on the three aircraft was rasterised into the textures with Racing Sans One, Exo 2, Montserrat and Damion ([Google Fonts](https://github.com/google/fonts), SIL OFL 1.1). Font files are not distributed.
- `assets/aircraft/angel_rigged.glb`, `assets/models/voodoo_rigged.glb`, `assets/models/vulcan_rigged.glb`: derived from the three files listed here by `node tools/rig-aircraft.mjs` (control surfaces and gear legs cut into separate nodes). Same textures, provenance and terms as their sources.
- `assets/thumbnails/*.webp`: rendered from the game's own aircraft models by `tools/bake-thumbnails.mjs`. Same provenance and terms as those models.
- `assets/loading/scene.webp`: loading picture supplied by the project owner, with its drawn title and progress bar taken out by `tools/loading-picture.py`. `assets/loading/steam.webp`: computed noise, made for this project.

- assets/voice/timer.mp3는 tools/bake-voice.py가 [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)(Apache-2.0)의 합성 음성 af_heart로 만든 영어 타이머 안내다. 모델 가중치는 저장소에 포함하지 않는다.

- `assets/obstacles/tank_truck.glb`, `tank_truck_far.glb`: 사용자가 비행장 장애물로 쓰도록 만들어 제공한 탱크 트럭 모델(약 48만 삼각형)을 `tools/refine-aircraft/obstacles.py`로 줄이고 빠진 오른쪽 뒷바퀴를 왼쪽에서 본떠 채운 파생본이다. 원본은 저장소에 포함하지 않는다. 차량 형태와 로고는 식별용이며 별도의 외부 재사용 허가는 확인되지 않았다.

- `assets/obstacles/green_container.glb`, `green_container_far.glb`: 사용자가 비행장 장애물로 쓰도록 제공한 철제 컨테이너 모델을 같은 도구로 줄이고, 사용자 요청대로 앞뒤를 막고 위 뚜껑을 가운데로 열리는 양쪽 문으로 바꾼 파생본이다. 원본은 저장소에 포함하지 않는다. 별도의 외부 재사용 허가는 확인되지 않았다.

## Spectator hands (2027-01-02)
- `assets/spectator/hands.glb`: two poses derived with `tools/spectator-hand/build.py` from the generic hand of [@webxr-input-profiles/assets 1.0.20](https://www.npmjs.com/package/@webxr-input-profiles/assets), MIT License, Copyright (c) 2019 Amazon. The knit of the glove, the sleeve, the paper cup, the coffee, the fish cake and the steam are made by the code in `src/spectator`.
