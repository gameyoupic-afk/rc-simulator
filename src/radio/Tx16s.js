// Original vector faceplate. The moving caps and live LCD are driven by RadioMonitor.
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');

function gimbal(x) {
  return `<g transform="translate(${x} 192)">
    <rect x="-82" y="-82" width="164" height="164" rx="35" fill="#0a0b0f" stroke="#535860" stroke-width="2"/>
    <circle r="80" fill="url(#tx-alloy)"/>
    <circle r="76" fill="#22272d" stroke="#15181e" stroke-width="2"/>
    <circle r="72" fill="url(#tx-well)" stroke="#81878e" stroke-width="1.5"/>
    ${repeat(4,i=>`<use href="#tx-screw" transform="rotate(${i*90}) translate(65 65)"/>`)}
    <rect x="-54" y="-54" width="108" height="108" rx="16" fill="#090c11" stroke="#474b51" stroke-width="2"/>
    <rect x="-48" y="-48" width="96" height="96" rx="13" fill="url(#tx-socket)"/>
    <path d="M-51 0H51 M0 -51V51" fill="none" stroke="#abb4bf" stroke-width="2" opacity=".68"/>
    ${repeat(4,i=>`<g transform="rotate(${i*90})" fill="#d8dde1">
      <path d="M0 -55l-4 -8h8z"/>
      ${repeat(9,k=>`<rect x="${(k-4)*9-1}" y="-49" width="2" height="${k%2?4:7}" opacity=".57"/>`)}
    </g>`)}
    <circle r="18" fill="#11151b" stroke="#666c74" stroke-width="3"/>
    <circle r="12" fill="url(#tx-alloy)"/>
  </g>`;
}

function shoulder() {
  return `<path d="M20 231L12 153Q6 133 31 111L42 74Q46 62 69 61L149 54L174 72H240V336H27Z" fill="url(#tx-face)" stroke="#090b0d" stroke-width="5"/>
    <path d="M17 134L47 87L152 70L164 98L52 107L31 149L42 284L11 324Z" fill="#11151a"/>
    <path d="M15 143L35 122L39 254L17 267L9 207Z" fill="url(#tx-rubber)" stroke="#111317" stroke-width="4"/>
    <path d="M35 113L53 74L141 65L147 98L48 106Z" fill="#292d33" stroke="#666a6e" stroke-width="2"/>
    <use href="#tx-switch" transform="translate(54 84) rotate(-19)"/>
    <use href="#tx-switch" transform="translate(91 82) rotate(-9) scale(1 1.34)"/>
    <use href="#tx-switch" transform="translate(127 78) rotate(9)"/>
    <use href="#tx-knob" transform="translate(165 74) rotate(-23)"/>
    <path d="M20 257L42 249L75 284H191L202 321H70L54 396Q46 418 22 415Q5 408 5 372Z" fill="url(#tx-rubber)" stroke="#090b0d" stroke-width="4"/>
    <path d="M22 279L47 276L55 290L35 380Q33 396 15 390Z" fill="#171b1f" stroke="#43474c" stroke-width="2"/>
    <use href="#tx-trim" transform="translate(116 291)"/>
    <use href="#tx-trim" transform="translate(213 208) rotate(90)"/>`;
}

function faceplate() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 440" fill="#e2e7ed" font-family="Arial,sans-serif" font-weight="bold" text-anchor="middle" aria-hidden="true">
  <defs>
    <linearGradient id="tx-face" x2="0" y2="1"><stop stop-color="#51555a"/><stop offset=".22" stop-color="#2f333a"/><stop offset="1" stop-color="#15171b"/></linearGradient>
    <linearGradient id="tx-alloy" x1="0" y1="0" x2=".84" y2="1"><stop stop-color="#404753"/><stop offset=".2" stop-color="#d5dde6"/><stop offset=".47" stop-color="#606670"/><stop offset=".68" stop-color="#272d36"/><stop offset="1" stop-color="#a2abb1"/></linearGradient>
    <linearGradient id="tx-steel"><stop stop-color="#515965"/><stop offset=".3" stop-color="#fff"/><stop offset=".65" stop-color="#9daab5"/><stop offset="1" stop-color="#4c5560"/></linearGradient>
    <radialGradient id="tx-well"><stop stop-color="#505762"/><stop offset=".83" stop-color="#15191f"/><stop offset=".97" stop-color="#060708"/></radialGradient>
    <radialGradient id="tx-socket" cy=".7"><stop stop-color="#454e58"/><stop offset="1" stop-color="#161a20"/></radialGradient>
    <pattern id="tx-rubber" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#17191e"/><path d="M1 1h2v2H1z" fill="#383a40"/></pattern>
    <g id="tx-switch"><ellipse rx="14" ry="10" fill="#000"/><ellipse rx="11" ry="8" fill="url(#tx-alloy)"/><rect x="-5" y="-38" width="10" height="39" rx="4" fill="url(#tx-steel)" stroke="#23282b"/><rect x="-6" y="-39" width="12" height="14" rx="3" fill="url(#tx-steel)"/></g>
    <g id="tx-screw"><circle r="6" fill="url(#tx-alloy)"/><path d="M-3 0h6M0 -3v6" stroke="#17191e" stroke-width="2"/></g>
    <g id="tx-knob"><circle r="19" fill="#0e1116" stroke="#6a727c" stroke-width="2"/><circle r="15" fill="url(#tx-face)" stroke="#14171a" stroke-width="3"/><path d="M0 -15V-4" stroke="white" stroke-width="3"/></g>
    <g id="tx-trim"><rect x="-41" y="-9" width="82" height="18" rx="7" fill="#080a0c" stroke="#595f66"/><rect x="-35" y="-6" width="70" height="11" rx="4" fill="url(#tx-face)"/><path d="M-30 0h7M23 0h7M26 -4v8" stroke="#abb3bc" stroke-width="2"/><rect x="-5" y="-7" width="10" height="14" rx="2" fill="#111317"/></g>
    <g id="tx-side">${shoulder()}</g>
  </defs>
  <path d="M117 72V48Q117 29 142 29H338Q363 29 363 48V72" fill="none" stroke="#1c2025" stroke-width="15"/>
  <rect x="229" y="6" width="22" height="80" rx="8" fill="url(#tx-face)" stroke="#101214" stroke-width="3"/>
  <rect x="225" y="32" width="30" height="36" rx="7" fill="#13171a"/>
  <rect x="43" y="78" width="394" height="347" rx="49" fill="#111317" stroke="#0b0c0f" stroke-width="5"/>
  <use href="#tx-side"/><use href="#tx-side" transform="translate(480) scale(-1 1)"/>
  <path d="M190 64L202 49H278L290 64L276 155H204Z" fill="url(#tx-face)" stroke="#17191c" stroke-width="3"/>
  <rect x="219" y="145" width="42" height="167" fill="#22262c"/>
  <text x="240" y="71" font-size="12" font-style="italic">RADIOMASTER</text>
  ${repeat(6,i=>`<rect x="${174+i*22}" y="85" width="20" height="16" rx="3" fill="${i===0?'#a3eafb':'#0c1014'}" stroke="#737c82"/><text x="${184+i*22}" y="97" font-size="11" fill="${i===0?'#00181d':'#bbc5ce'}">${i+1}</text>`)}
  <rect x="215" y="112" width="50" height="32" rx="9" fill="#12161a" stroke="#646a71" stroke-width="2"/>
  <path d="M235 121a9 9 0 1 0 10 0M240 117v11" fill="none" stroke="#7beeff" stroke-width="3"/>
  <circle cx="240" cy="176" r="14" fill="url(#tx-alloy)"/><circle cx="240" cy="176" r="7" fill="#0b0d0f"/>
  ${repeat(8,i=>`<rect x="227" y="${208+i*6}" width="26" height="3.5" rx="2" fill="#07090c"/>`)}
  ${gimbal(117)}${gimbal(363)}
  <text x="240" y="283" font-size="23" font-style="italic" font-weight="900">TX16S</text>
  <text x="240" y="299" font-size="11" letter-spacing="3" fill="#aeb8c2">MARK II</text>
  <path d="M55 313L117 304H363L425 313L413 401L357 426H123L67 401Z" fill="url(#tx-face)" stroke="#0d0f13" stroke-width="4"/>
  <rect x="132" y="306" width="216" height="120" rx="8" fill="#07090d" stroke="#4a5059" stroke-width="2"/>
  <rect x="141" y="314" width="198" height="103" rx="4" fill="#0c1e2e"/>
  <rect x="141" y="314" width="198" height="25" rx="3" fill="#1d485d"/>
  <text x="150" y="332" font-size="16" text-anchor="start" fill="#fff" data-input></text>
  <text x="330" y="332" font-size="16" text-anchor="end" fill="#bcf6ff" data-mode-label></text>
  <text x="150" y="369" text-anchor="start" font-size="23" font-style="italic" fill="#eff6ff">ANGEL F3A</text>
  <text x="150" y="396" font-size="17" text-anchor="start" fill="#b7cbdc">THR</text>
  <text x="329" y="397" font-size="24" text-anchor="end" fill="#cbfc69" data-throttle></text>
  <rect x="150" y="403" width="180" height="6" rx="3" fill="#314a5c"/><rect x="150" y="403" width="0" height="6" fill="#b7f65b" data-meter/>
  ${repeat(4,i=>`<rect x="76" y="${321+21*i}" width="40" height="18" rx="6" fill="#11151b" stroke="#666d75"/><text x="96" y="${334+21*i}" font-size="11">${['SYS','RTN','PG›','‹PG'][i]}</text>`)}
  <rect x="365" y="320" width="40" height="20" rx="6" fill="#11151b" stroke="#666d75"/><text x="385" y="334" font-size="12">MDL</text>
  <rect x="365" y="352" width="40" height="40" rx="9" fill="url(#tx-alloy)" stroke="#111" stroke-width="4"/>
  ${repeat(7,i=>`<path d="M370 ${356+i*5}h30" stroke="#161b20" stroke-width="2"/>`)}
  <g data-gimbals></g></svg>`;
}

// Every control by the name printed on the radio. `kind` comes from the TX16S
// MKII user manual and EdgeTX hw_defs/tx16s.json. `at` is centre, width and
// height (and tilt) on the 3D picture: x, width and height as a share of its
// width, y of its height. `dot` moves the number aside where levers overlap.
// SF and SH stand behind SE and SG. Another radio needs a list like this one.
const controls=[
  {id:'LX',name:'왼쪽 스틱 좌우',stick:'↔',at:[23.8,41.6,25,13]},
  {id:'LY',name:'왼쪽 스틱 상하',stick:'↕',at:[23.8,41.6,13,25]},
  {id:'RX',name:'오른쪽 스틱 좌우',stick:'↔',at:[76.4,41.6,25,13]},
  {id:'RY',name:'오른쪽 스틱 상하',stick:'↕',at:[76.4,41.6,13,25]},
  {id:'SA',name:'SA',kind:'3단',at:[16.3,22.6,9,10],dot:[14.5,23]},
  {id:'SB',name:'SB',kind:'3단',at:[23.5,20.5,9,11],dot:[24.5,20]},
  {id:'SC',name:'SC',kind:'3단',at:[76.5,20.5,9,11],dot:[75.5,20]},
  {id:'SD',name:'SD',kind:'3단',at:[83.8,22.6,9,10],dot:[85.5,23]},
  {id:'SE',name:'SE',kind:'3단',at:[4.6,16.3,5,8,-24],dot:[2.5,17.5]},
  {id:'SF',name:'SF',kind:'2단',at:[5.6,12.3,5.5,12,-24],dot:[6,8.5]},
  {id:'SG',name:'SG',kind:'3단',at:[95.3,16.6,5,8,24],dot:[97.5,17.5]},
  {id:'SH',name:'SH',kind:'누름',at:[94.5,12.3,5.5,12,24],dot:[94,8.5]},
  {id:'S1',name:'S1 다이얼',at:[39.5,18.6,9,9]},
  {id:'S2',name:'S2 다이얼',at:[60.3,18.6,9,9]},
  {id:'LS',name:'LS 슬라이더',at:[3.4,24.6,6,8]},
  {id:'RS',name:'RS 슬라이더',at:[96.6,24.6,6,8]},
  {id:'6P',name:'1~6번 버튼',presses:true,at:[50.2,26.7,34,6]}
];

export const tx16s = {
  name:'RadioMaster TX16S MKII',
  controls,
  // Where a switch is put on a channel, for the pilot's own radio menu.
  channelHint:(id,channels)=>`조종기의 MDL → MIXES에서 ${channels} 중 빈 채널의 Source를 ${id}로 정`,
  load3D:()=>import('./Tx16sModel.js').then(m=>m.loadTx16s()),
  faceplate,
  centers:[[117,192],[363,192]],
  travel:39
};
