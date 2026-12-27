import http from 'node:http'; import {readFile,writeFile,readdir} from 'node:fs/promises'; import path from 'node:path'
const root=path.resolve(process.argv[2]), save=path.resolve(process.argv[3])
const walk=async d=>(await Promise.all((await readdir(d,{withFileTypes:true})).map(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]))).flat()
http.createServer(async(q,r)=>{ try{
  const u=decodeURIComponent(new URL(q.url,'http://x').pathname)
  if(q.method==='POST'){ const b=[]; for await(const c of q) b.push(c); await writeFile(path.join(save,path.basename(u)),Buffer.concat(b)); r.end('ok'); return }
  if(u==='/'){ r.setHeader('content-type','text/html'); r.end('<!doctype html><meta charset=utf-8><title>w</title><body>'); return }
  if(u==='/list'){ r.end(JSON.stringify((await walk(root)).filter(f=>f.includes(path.sep+'out'+path.sep)&&/\.(ogg|wav)$/.test(f)).map(f=>path.relative(root,f).replaceAll('\\','/')))); return }
  const base=u.startsWith('/save/')?save:root, f=path.join(base,u.replace(/^\/save/,'')); if(!path.resolve(f).startsWith(base)) throw 0
  r.setHeader('content-type',f.endsWith('.js')?'text/javascript':'application/octet-stream'); r.end(await readFile(f)) }catch{ r.statusCode=404; r.end() } }).listen(5188,'127.0.0.1')
