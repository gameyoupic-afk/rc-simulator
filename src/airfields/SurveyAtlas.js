import * as THREE from 'three';
import {rng} from './SagotRiLayout.js';
import {flatten,roadField} from './RoadField.js';

// Original vector tracing in the resized reference grid. No satellite pixels.
// Shared registration for albedo, planting exclusions, drainage and collisions.
export const extent=1200;
export const land={short:1,meadow:2,lot:3,forest:10,scrub:20,reed:30,lowReed:40,bank:50,paddy:60,gravel:70,road:80,levee:90,pad:100};
export const waterLevels=[null,-2,-1.5,-1,-1.25,-.78,1.2];
// A deterministic moisture field drives both distant colour and reed stems.
export function standDensity(x,z){
  const seed=(a,b)=>{
    let h=Math.imul(a,7125411)^Math.imul(b,96217);
    h=Math.imul(h^(h>>>16),0x45d9f3b);
    return ((h^(h>>>16))>>>0)/4294967296;
  };
  const noise=(x,z)=>{
    const a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b;
    const s=u*u*(3-2*u),t=v*v*(3-2*v);
    return (seed(a,b)*(1-s)+seed(a+1,b)*s)*(1-t)+(seed(a,b+1)*(1-s)+seed(a+1,b+1)*s)*t;
  };
  const u=.73*x-.68*z,v=.68*x+.73*z;
  const moisture=.46*noise(u/24,v/13)+.34*noise(u/9,v/6)+.2*noise(u/3,v/1.8);
  return Math.min(1,Math.max(0,(moisture-.28)*3.4));
}
export function makeAtlas(){
  const n=3072,scale=n/(2*extent),r=rng(757),unit=1.433;
  function layer(){
    const a=document.createElement('canvas');a.width=a.height=n;
    const ctx=a.getContext('2d');
    ctx.setTransform(scale/unit,0,0,scale/unit,n/2-1317*scale/unit,n/2-1335*scale/unit);
    ctx.lineCap=ctx.lineJoin='round';
    return ctx;
  }
  const paint=layer(),mask=layer();
  const code=(id,w)=>'rgb('+w*32+','+(w?255:0)+','+id+')';
  function draw(ctx,path,col,width){
    if(width){ctx.lineWidth=width;ctx.strokeStyle=col;ctx.stroke(path);}
    else {ctx.fillStyle=col;ctx.fill(path);}
  }
  function area(d,col,id=0,width=0,w=0){
    const p=new Path2D(d);
    draw(paint,p,col,width);
    draw(mask,p,code(id,w),width);
  }
  function water(d,w,width=0){area(d,'#57543b',0,width,w);}
  const roads=[];
  function lane(d,width=9,id=land.gravel){
    for(const run of flatten(d))roads.push({half:width/2/unit,paved:id!==land.gravel,
      points:run.map(([x,y])=>[(x-1317)/unit,(y-1335)/unit])});
    area(d,'#988d6c',id,width+4);
    draw(paint,new Path2D(d),id===land.gravel?'#b4a17b':'#696961',width);
    if(id===land.gravel){
      paint.setLineDash([15,4,56,3]);draw(paint,new Path2D(d),'#9d916b',width*.27);paint.setLineDash([]);
    }else{
      paint.setLineDash([9,8]);draw(paint,new Path2D(d),'#d4be84',1);paint.setLineDash([]);
    }
  }
  // Contoured cultivated parcels and narrow dirt bunds.
  function plots(d,x,y,angle,w,h,palette){
    paint.save();paint.clip(new Path2D(d));paint.translate(x,y);paint.rotate(angle*Math.PI/180);
    for(let i=-9;i<10;i++)for(let j=-9;j<10;j++){
      const a=i*w,b=j*h;
      paint.fillStyle=palette[Math.floor(r()*palette.length)];
      paint.fillRect(a+2,b+2,w-4,h-4);
      paint.fillStyle='#34280729';
      for(let k=7;k<w;k+=5)paint.fillRect(a+k,b+3,1,h-6);
      paint.fillStyle='#eee3ad2e';paint.fillRect(a+4,b+3,w-9,2);
      paint.fillStyle='#473b2650';paint.fillRect(a+3,b+4,2,h-7);
    }
    paint.restore();
  }
  const farmland=['#757e40','#8d8846','#927541','#656f38','#929051','#747a3e','#aaa264'];
  const rough=['#807944','#918554','#958851','#817e4a','#98905e','#73753e'];
  area('M-500 -500H3200V3200H-500Z','#828547');
  plots('M-500 -500H3200V3200H-500Z',2320,1570,-6,182,480,farmland);
  const lots='M-450 1534L290 1532L564 1606L972 1335L1305 1707L638 2358L71 3100H-450Z';
  area(lots,'#97885f',land.lot);
  plots(lots,438,2177,-45,143,121,rough);
  // Lot 35 runs to the south levee and the diagonal access road.
  area('M1104 2659L1617 2030L2033 2458L2073 2568L1619 2618Z','#707d3d',land.meadow);
  lane('M1881 1743L2132 1713L3080 1610M2280 1448L2340 2036L2401 2516M2421 1353L2489 1900L2554 2458M1240 2530L1700 2538L2088 2495L3100 2240',11);
  lane('M-200 1400L644 2358M76 2685L203 2457L435 2184L835 1817L1125 1526',11.5);
  const forest='M-450 328L49 288L298 320L372 430L449 331L619 241L823 205L1011 257Q1112 272 1230 223L1321 241L1371 285Q1409 443 1379 537L1240 579L1127 519L1067 557L1115 731Q1073 842 1112 975L1038 1062L969 1034L883 1232L815 1263L728 1193L540 1287Q450 1470 281 1436L230 1244L147 1148L-450 1480Z';
  area(forest,'#42512e',land.forest);
  paint.save();
  paint.clip(new Path2D(forest));
  draw(paint,new Path2D(forest),'#3243218e',16);
  paint.restore();
  // Alluvial lowland on the village side is not part of the reclaimed fields.
  area('M1274 712L1514 534L1731 737L1906 890L1295 1682L968 1336Q1241 1121 1274 712Z','#647441');
  area('M1108 683L1148 579L1296 586L1205 740L1233 929L1143 1066L1006 1028L1094 969Z','#708241');
  area('M533 1262L733 1190L811 1343L702 1380L560 1411Z','#868d53');
  plots('M417 1514L504 1447L581 1522L528 1609Z',427,1534,-47,16,63,farmland);
  area('M1510 578L1545 326L1761 8L2013 283L1893 409L1700 739Z','#6c743e',land.scrub);
  area('M1721 705L1901 399L2054 377L2164 529L2007 666L1912 579Z','#ae9163');
  area('M2043 760L2189 574L2321 740L2110 855Z','#c49e65');
  area('M1324 763L1526 579L1698 736L1612 954L1488 1106L1334 980Z','#919751',land.short);
  area('M919 1013L971 1018L1026 1056L982 1099Z','#9a593c');
  function rice(d,x,y,angle,width,length){
    area(d,'#867348',land.paddy);
    plots(d,x,y,angle,width,length,['#8e974c','#737c3c','#a39b56','#8c9146']);
    draw(paint,new Path2D(d),'#c5af79',3);
  }
  rice('M884 1293Q908 1214 932 1180L1065 1050Q1081 1037 1137 1079Q1142 1134 1054 1192L959 1295Q929 1321 884 1293Z',907,1290,-49,88,153);
  for(let i=0;i<4;i++)area('M'+(1054+i*19)+' '+(555+i*23)+'q75 -46 152 3l-8 22q-59 -33 -141 2Z',farmland[i+1],land.paddy);
  rice('M584 1445L703 1394Q755 1389 715 1430L612 1489Q596 1490 584 1445Z',601,1470,-25,76,57);
  area('M515 1675Q602 1655 634 1546L721 1465L938 1360L1056 1480L683 1822Z','#637340',land.scrub);
  // 22: shallow flood hollows. Their exact shorelines are estimated.
  water('M607 1622Q632 1614 647 1586T697 1554Q735 1558 714 1572L680 1586Q664 1611 631 1638Z M781 1540Q766 1522 808 1506T841 1518Q833 1526 807 1529Z M862 1465Q881 1433 922 1437Q950 1460 912 1478L869 1473Z M740 1650Q722 1624 756 1616Q780 1613 781 1631L768 1649Z M858 1568Q890 1569 901 1548L937 1533Q958 1555 922 1561L886 1583Z',5);
  water('M632 1620Q657 1667 701 1674L752 1634L817 1577L872 1572M685 1572L728 1628L749 1636M749 1636L731 1693M810 1519Q830 1540 817 1577M897 1461L935 1511L912 1551M901 1460L847 1493L814 1514',5,5);
  water('M1069 551Q1090 503 1140 536L1176 552L1148 576L1099 575Z M1080 890Q1113 862 1137 897L1128 940L1080 933Z',6);
  water('M-400 -198L316 108L893 176Q983 208 1042 198T1168 197C1266 167 1326 139 1436 168L1533 167',3,30);
  area('M1042 220L1170 209L1266 176L1354 178L1399 208L1382 265L1263 230L1046 262Z','#a99f79',land.pad);
  lane('M1060 246L1169 232L1285 198L1382 222L1388 289L1460 267L1683 -20',8);
  lane('M1392 288L1407 480Q1409 547 1346 562L1188 711L1196 960L1139 1062L1081 1031L930 1166L875 1308L830 1339',8);
  lane('M-12 1271L189 1452L410 1539L550 1459L801 1345L936 1336M66 1486L387 1558L563 1472M430 1518L492 1457L567 1452M553 1257L621 1408M632 1220L711 1378M716 1196L792 1342M388 1554L404 1605');
  lane('M-450 1820L-15 1650C192 1576 307 1562 430 1630Q557 1706 606 1588Q642 1495 769 1436L949 1342Q1152 1203 1206 1020C1271 893 1193 746 1296 681C1425 598 1476 583 1453 425C1434 319 1510 245 1581 154L1820 -212',13,land.road);
  lane('M1560 -260L2010 291L2364 795M1992 270L2059 207L2466 204L3048 110',18,land.road);
  area('M1731 728L1912 568L2012 668L1831 847Z','#a19f91',land.pad);
  lane('M1112 1520L1511 1130L1717 732L1902 561L2042 401M1717 731L1839 862L2165 566L2249 652M1827 863L1860 914L1978 792L2106 855L2318 733',10);
  // Boundaries and construction tracks interpreted from the annotated map.
  for(const d of [
    'M1768 663L1905 421L1991 458L2078 403',
    'M1873 508L1904 554L2015 634L2121 545L2056 453L1913 566',
    'M2063 756L2190 662L2233 680L2113 786',
    'M1317 757Q1441 675 1484 661L1630 751L1545 957L1486 1033',
    'M642 1381L752 1344L819 1318M534 1291L713 1210',
    'M1612 169L1553 236L1459 283L1390 290'
  ]){
    const path=new Path2D(d);
    draw(paint,path,'#d8c19d8c',6);
    draw(paint,path,'#88744c99',2);
  }
  // Floodplain, through channel and embankments. Extend well past the flight limit.
  area('M-85 3180L1268 1711L1754 1279L2337 810L3210 400V980L2160 1550L1901 1753L1632 2023L1355 2306L700 3180Z','#65703a',land.bank);
  water('M130 3150L791 2425Q941 2268 1032 2174L1256 1940L1387 1799Q1498 1662 1718 1488L1916 1299Q1990 1228 2182 1114L2387 998L3200 530V868L2382 1296L2197 1370Q2090 1434 1918 1604L1796 1709Q1701 1790 1543 1947L1361 2148Q1232 2242 1087 2415L490 3150Z',1);
  lane('M720 3150L1376 2291L1617 2018L1909 1738L2230 1481L3100 960',13,land.levee);
  lane('M490 2600L627 2337L1266 1686L1694 1294L2085 979L2326 775',8);
  lane('M-30 3150L652 2360L1295 1712L1718 1323L2110 1007Q2277 868 2364 795L3100 482',19,land.levee);
  lane('M946 1344L1115 1519L1295 1712M1617 2018L2036 2448L2108 2604L2240 3100',13,land.road);
  area('M2288 1481L2413 1390L2431 1495L2295 1511Z','#a08b68');
  water('M2303 1479L2345 1453L2350 1495L2308 1501Z M2352 1449L2407 1409L2414 1456L2358 1465Z M2358 1470L2414 1462L2417 1486L2360 1493Z',4);
  // Standing water under the reeds shares H11–13. Gaps expose the water.
  area('M1068 1342L1173 1257L1241 1328L1149 1403Z M1191 1263L1269 1157L1337 1233L1243 1310Z','#81733c',land.reed,0,3);
  area('M1251 1126L1317 958L1489 1108L1346 1221Z','#61713a',land.lowReed,0,3);
  area('M1164 1497L1505 1189L1858 902L1986 785L2091 873L1950 991L1599 1285L1279 1591Z','#4d633a',land.scrub);
  water('M1234 1519Q1248 1477 1292 1461L1357 1399Q1380 1360 1447 1331L1504 1270Q1533 1256 1554 1257Q1522 1302 1516 1328L1452 1361Q1428 1426 1361 1447L1328 1492Q1304 1484 1287 1516T1234 1519Z M1556 1226Q1566 1192 1628 1169Q1639 1122 1691 1102L1726 1063Q1798 1024 1846 948Q1888 936 1911 980Q1889 987 1873 1026L1827 1054L1784 1104Q1702 1123 1677 1173L1606 1228Z M1876 897L1982 792Q2038 828 2073 870L1952 966Z',3);
  area('M1771 1049Q1788 1021 1804 1017L1834 993L1827 1017L1812 1030Z M1868 999L1877 970L1889 977L1880 1004Z','#ad9a70');
  area('M1937 900Q1966 854 2009 851Q1994 889 1947 912Z','#5c6d36',land.scrub);
  const ditch='M1295 705L1284 870L1276 949L1231 1067L1174 1168L1037 1343L1076 1399L1139 1488L1244 1614L1284 1637L1461 1477L1653 1299';
  area(ditch,'#586139',land.scrub,17);
  water(ditch,2,7);
  water('M1166 1533L1193 1518L1234 1565L1233 1597L1205 1589Z',2);
  // Vary the outer reed edge by a few metres. Keep roads and narrow drains intact.
  const pixels=mask.getImageData(0,0,n,n),raw=pixels.data;
  const labels=new Uint8Array(n*n);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i,o=k*4;
    const plant=raw[o+2];
    if(raw[o+1]>245&&(plant===land.reed||plant===land.lowReed)){
      const coverage=standDensity((i+.5-n/2)/scale,(j+.5-n/2)/scale);
      raw[o+2]=(plant===land.reed?120:190)+Math.round(coverage*60);
    }
    labels[k]=raw[o+1]>245&&(plant===land.reed||plant===land.lowReed)?plant:raw[o+1]<128?raw[o+2]:128+Math.min(6,Math.round(raw[o]*255/raw[o+1]/32));
  }
  for(let j=5;j<n-5;j++){
    const offset=2.7*Math.sin(j*.041)+1.35*Math.cos(j*.134);
    for(let i=5;i<n-5;i++){
      const k=j*n+i;
      if(labels[k]!==129&&labels[k]!==land.bank)continue;
      const dx=Math.round(offset+.76*Math.sin(.33*i)+r()-.5);
      const src=k+dx;
      if(labels[src]===129||labels[src]===land.bank)raw[k*4+1]=labels[src]===129?255:0;
    }
  }
  for(let k=0;k<labels.length;k++){
    if(labels[k]===129||labels[k]===land.bank)labels[k]=raw[4*k+1]>127?129:land.bank;
  }
  // Encode shallow margins in unused blue values below the reed codes.
  // Preserve the exact wet/dry and height channels consumed by physics.
  // Two chamfer sweeps give a continuous distance along curved shorelines.
  // Work in the spare blue bytes, keeping the other water/plant codes intact.
  const open=k=>labels[k]===129||labels[k]===131;
  const dist=k=>open(k)?raw[4*k+2]:0;
  for(let k=0;k<labels.length;k++)if(open(k))raw[4*k+2]=100;
  for(const dir of [1,-1]){
    const row=dir*n;
    for(let j=1;j<n-1;j++){
      let k=dir>0?j*n+1:(n-j)*n-2;
      for(let i=1;i<n-1;i++,k+=dir){
        if(!open(k))continue;
        raw[4*k+2]=Math.min(dist(k),dist(k-dir)+7,dist(k-row)+7,
          dist(k-row-dir)+10,dist(k-row+dir)+10);
      }
    }
  }
  for(let k=0;k<labels.length;k++)if(open(k))raw[4*k+2]=100-dist(k);
  mask.putImageData(pixels,0,0);
  const at=(x,z)=>((Math.max(0,Math.min(n-1,Math.floor(z*scale+n/2))))*n+Math.max(0,Math.min(n-1,Math.floor(x*scale+n/2))));
  const wet=(x,z)=>{
    const tile=labels[at(x,z)];
    return tile===land.reed||tile===land.lowReed?3:Math.max(0,tile-128);
  };
  const kind=(x,z)=>labels[at(x,z)];
  const paved=id=>id===land.road||id===land.levee;
  // Ragged banks nibble at the verge; only a parcel that buries the road hides it.
  const roadMap=roadField(roads,extent,(x,z,hard)=>{
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      const id=kind(x+2.6*a,z+2.6*b);
      if(hard?paved(id):id===land.gravel)return false;
    }
    return true;
  });
  // The alpha map uses green. Isolate each water level at its own shoreline.
  const texture=new THREE.CanvasTexture(paint.canvas);
  texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  const shoreline=new THREE.CanvasTexture(mask.canvas);
  shoreline.flipY=false;shoreline.generateMipmaps=false;shoreline.minFilter=THREE.LinearFilter;
  return {texture,shoreline,wet,kind,roadMap};
}
