// Futaba T18SZ. Names, throws and places of the controls follow the
// instruction manual 1M23N30215, pages 14 to 18.
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const well=x=>`<g transform="translate(${x} 394)"><circle r="68" fill="#1b1c20" stroke="#0b0c0e" stroke-width="2"/>
  <circle r="56" fill="#0b0c0f"/><rect x="-37" y="-32" width="74" height="64" rx="5" fill="#16181c"/>
  <rect x="-27" y="-11" width="54" height="22" fill="url(#tx-steel)"/><path d="M0 -54v12M0 42v12" stroke="#e22c48" stroke-width="3"/></g>`;
const half=`<path d="M52 246L38 206M47 240L24 222" stroke="url(#tx-steel)" stroke-width="9" stroke-linecap="round"/>
  <use href="#fx-switch" transform="translate(67 281)"/><use href="#fx-switch" transform="translate(103 277) scale(1 1.3)"/>
  <circle cx="197" cy="267" r="17" fill="url(#fx-case)" stroke="#5d646f" stroke-width="3"/>
  <rect x="173" y="446" width="13" height="36" rx="3" fill="#15171a"/><rect x="108" y="480" width="38" height="14" rx="3" fill="#15171a"/>`;

// Shown until the 3D model is there, and when it cannot be drawn.
function faceplate() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 692" font-family="Arial,sans-serif" font-weight="bold" text-anchor="middle" aria-hidden="true">
  <defs>
    <linearGradient id="fx-case" x2="0" y2="1"><stop stop-color="#c9cfda"/><stop offset="1" stop-color="#949caa"/></linearGradient>
    <linearGradient id="tx-steel"><stop stop-color="#515965"/><stop offset=".3" stop-color="#fff"/><stop offset=".65" stop-color="#9daab5"/><stop offset="1" stop-color="#4c5560"/></linearGradient>
    <g id="fx-switch"><circle r="15" fill="url(#fx-case)" stroke="#5d646f" stroke-width="2"/><circle r="8" fill="#0c0d10"/><rect x="-5" y="-27" width="10" height="28" rx="2" fill="url(#tx-steel)"/></g>
    <g id="fx-half">${half}</g>
  </defs>
  <rect x="229" y="14" width="22" height="150" rx="10" fill="#15171a"/>
  <path d="M118 232V170H362V232" fill="none" stroke="#a9b0bc" stroke-width="10" stroke-linejoin="round"/>
  <path d="M176 206L190 186H290L304 206Z" fill="#15171a"/>
  <path d="M34 268Q44 230 150 206H330Q436 230 446 268L462 420V600Q456 650 400 662L372 686H108L80 662Q24 650 18 600V420Z" fill="url(#fx-case)" stroke="#5d646f" stroke-width="3"/>
  <path d="M40 498H440V604Q434 640 388 648H92Q46 640 40 604Z" fill="#101114"/>
  <use href="#fx-half"/><use href="#fx-half" transform="translate(480) scale(-1 1)"/>
  ${well(103)}${well(375)}
  <text x="240" y="332" font-size="28" fill="#23262d" textLength="98" lengthAdjust="spacingAndGlyphs">T18SZ</text>
  <rect x="216" y="358" width="48" height="5" fill="#1d5fc4"/>
  ${repeat(2,i=>`<rect x="${187+i*54}" y="402" width="52" height="24" fill="#c3cad5" stroke="#4d535d"/>`)}
  <circle cx="240" cy="470" r="26" fill="url(#fx-case)" stroke="#25496b" stroke-width="3"/><rect x="234" y="454" width="12" height="32" rx="5" fill="url(#tx-steel)"/>
  <rect x="118" y="512" width="244" height="138" fill="#050608" stroke="#5c6069" stroke-width="5"/>
  <text x="128" y="540" font-size="20" text-anchor="start" fill="#fff" data-input></text>
  <text x="352" y="540" font-size="20" text-anchor="end" fill="#ff7b2e" data-mode-label></text>
  <rect x="127" y="552" width="226" height="54" fill="#6d7074"/>
  <text x="136" y="589" font-size="24" text-anchor="start" fill="#fff">THR</text>
  <text x="346" y="594" font-size="40" text-anchor="end" fill="#fff" data-throttle></text>
  <rect x="127" y="616" width="226" height="18" fill="#dfe9ea"/><rect x="150" y="620" width="0" height="10" fill="#1477c4" data-meter/>
  <g data-gimbals></g></svg>`;
}

const controls=[
  {id:'LX',name:'왼쪽 스틱 좌우',stick:'↔',at:[21.5,57,28,14]},
  {id:'LY',name:'왼쪽 스틱 상하',stick:'↕',at:[21.5,57,14,28]},
  {id:'RX',name:'오른쪽 스틱 좌우',stick:'↔',at:[78.2,57,28,14]},
  {id:'RY',name:'오른쪽 스틱 상하',stick:'↕',at:[78.2,57,14,28]},
  {id:'SA',name:'SA',kind:'3단',at:[14.1,40.6,9,11]},
  {id:'SB',name:'SB',kind:'3단',at:[21.6,40,9,13]},
  {id:'SC',name:'SC',kind:'3단',at:[78.4,40,9,13]},
  {id:'SD',name:'SD',kind:'3단',at:[85.9,40.6,9,11]},
  {id:'SE',name:'SE',kind:'3단',at:[4.2,32.2,6,8,-30],dot:[3.4,34.2]},
  {id:'SF',name:'SF',kind:'2단',at:[4.4,29.3,6,14,-21],dot:[5,27.2]},
  {id:'SG',name:'SG',kind:'3단',at:[95.8,32.2,6,8,30],dot:[96.6,34.2]},
  {id:'SH',name:'SH',kind:'누름',at:[95.6,29.3,6,14,21],dot:[95,27.2]},
  {id:'LD',name:'LD 다이얼',at:[41.1,38.5,10,10]},
  {id:'RD',name:'RD 다이얼',at:[57.6,38.5,10,10]},
  {id:'LS',name:'LS 슬라이드 레버',at:[3.4,50.3,6,11]},
  {id:'RS',name:'RS 슬라이드 레버',at:[96.6,50.3,6,11]}
];

export const t18sz = {
  name:'Futaba T18SZ',
  controls,
  note:'T18SZ에는 USB 단자가 없습니다. S-FHSS 무선 동글(후타바 WSC-1)을 PC에 꽂고 조종기 시스템을 S-FHSS로 맞추세요.',
  channelHint:(id,channels)=>`조종기의 링키지 메뉴 → 펑션에서 ${channels} 중 빈 채널의 컨트롤을 ${id}로 정`,
  load3D:()=>import('./T18szModel.js').then(m=>m.loadT18sz()),
  faceplate,
  centers:[[103,394],[375,394]],
  travel:37
};
