// Same pinned r170 sources for offline Pages and local development.
import {copyFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
for (const name of ['LICENSE','build/three.module.min.js',...['objects/Sky','controls/OrbitControls','loaders/GLTFLoader','utils/BufferGeometryUtils'].map(file=>'examples/jsm/'+file+'.js')]) {
  const path = 'vendor/three/'+name;
  await mkdir(dirname(path),{recursive:true});
  await copyFile('node_modules/three/'+name,path);
}
