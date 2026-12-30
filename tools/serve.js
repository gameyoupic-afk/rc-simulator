import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, sep, extname} from 'node:path';
const root = process.cwd();
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.json':'application/json','.bin':'application/octet-stream','.webp':'image/webp'};
mime['.jpg']='image/jpeg';
http.createServer(async (req,res)=>{
  try {
    const url = new URL(req.url,'http://localhost');
    const file = resolve(root,'.'+decodeURIComponent(url.pathname === '/'?'/index.html':url.pathname));
    if (!file.startsWith(root+sep) || !mime[extname(file)] || file.includes(sep+'.')) throw Error();
    const body = await readFile(file);
    res.writeHead(200, {'Content-Type':mime[extname(file)],'Cache-Control':'no-store'}).end(body);
  } catch {res.writeHead(404).end();}
}).listen(8173,'127.0.0.1',()=>console.log('http://127.0.0.1:8173/'));
