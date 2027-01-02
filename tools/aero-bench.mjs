// npm run bench            print the manoeuvre table, compared with the saved one
// npm run bench -- --save  also store it as the new reference
import fs from 'node:fs';
import {runBench} from './bench/maneuvers.js';
import {markdown,rows} from './bench/report.js';
import {aircraftConfig} from './aircraft-config.mjs';

const root=new URL('../',import.meta.url),file=path=>new URL(path,root);
const json=path=>JSON.parse(fs.readFileSync(file(path),'utf8'));
const store='docs/aircraft/aero-bench.json',page='docs/aircraft/aero-bench.md';
const results=json('data/aircrafts/manifest.json').aircrafts.map(entry=>{
  const config=aircraftConfig(entry.config_path);
  return {id:entry.aircraft_id,name:entry.display_name,rows:rows(runBench(config),config)};
});
const previous=fs.existsSync(file(store))?json(store):[];
const text=markdown(results,previous);
console.log(text);
if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'# 곡예 시험표\n\n'+text+'\n');
if(process.argv.includes('--save')){
  fs.writeFileSync(file(store),JSON.stringify(results,null,1)+'\n');
  fs.writeFileSync(file(page),['# 곡예 시험표','',
    '`npm run bench -- --save`로 만든 표입니다. 무풍, 하이 레이트, 엑스포 없음, 자이로 끔 조건에서 화면 없이 계산합니다.',
    '“추정” 기준은 공개 논문과 설정 파일의 값이며 실기 기록으로 확인하지 않았습니다. 호버링과 옆미끄럼은 기체를 붙잡아 둔 상태에서 잰 값입니다.','',
    markdown(results,results).replaceAll(' | 이전 대비 |',' |').replaceAll('| --- | --- | --- | --- | --- |','| --- | --- | --- | --- |').replaceAll(' | 같음 |',' |')].join('\n'));
}
