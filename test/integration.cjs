const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { createServer } = require('node:net')

async function freePort() { return new Promise((res,rej)=>{const server=createServer();server.once('error',rej);server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>res(port))})}) }
async function exercise(backend) {
  const root=resolve(__dirname,'..'), directory=mkdtempSync(join(tmpdir(),'mood-api-test-')), port=await freePort()
  const env={...process.env,PORT:String(port),JWT_SECRET:'integration-test-secret-long-enough-1234567890'}
  delete env.VERCEL; delete env.DATABASE_URL; delete env.NODE_OPTIONS
  const args=[]
  if(backend==='postgres') { env.DATABASE_URL='postgresql://test:test@localhost/test'; args.push('--require',join(root,'test/mock-postgres.cjs')) }
  args.push(join(root,'dist/main.js'))
  const child=spawn(process.execPath,args,{cwd:directory,env,stdio:['ignore','pipe','pipe']})
  let logs='';child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x)
  const base=`http://127.0.0.1:${port}`
  const call=async(path,method='GET',body,token)=>{const res=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});return {status:res.status,body:await res.json()}}
  try {
    let ready=false
    for(let i=0;i<100;i++){if(child.exitCode!==null)throw new Error(`Server exited: ${logs}`);try{const r=await fetch(base+'/api-json');if(r.ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,100))}
    if(!ready)throw new Error(`Server did not start: ${logs}`)
    let r=await call('/auth/register','POST',{email:'test@example.test',password:'password-123'});assert.equal(r.status,201);const token=r.body.accessToken
    r=await call('/auth/register','POST',{email:'test@example.test',password:'password-123'});assert.equal(r.status,409)
    r=await call('/profile','PATCH',{name:'Test'},token);assert.equal(r.status,200);assert.equal(r.body.name,'Test')
    const entry={mood:1,feelings:['Calm'],journalEntry:'A good day',sleepHours:7.5,date:'2026-12-31'}
    r=await call('/entries','POST',entry,token);assert.equal(r.status,201)
    r=await call('/entries','POST',entry,token);assert.equal(r.status,409)
    r=await call('/entries','GET',undefined,token);assert.equal(r.status,200);assert.equal(r.body.length,1);assert.deepEqual(r.body[0].feelings,['Calm'])
    r=await call('/auth/register','POST',{email:'second@example.test',password:'password-123'});const second=r.body.accessToken
    r=await call('/entries','GET',undefined,second);assert.deepEqual(r.body,[])
    r=await call('/auth/login','POST',{email:'test@example.test',password:'password-123'});assert.equal(r.status,201)
    r=await call('/entries');assert.equal(r.status,401)
  } finally {
    child.kill();await new Promise(resolve=>child.once('exit',resolve));
    if(!resolve(directory).startsWith(resolve(tmpdir())+require('node:path').sep))throw new Error('Unexpected temporary path')
    rmSync(directory,{recursive:true,force:true})
  }
}
test('SQLite supports authentication and isolated daily entries',()=>exercise('sqlite'),{timeout:30000})
test('PostgreSQL supports authentication and isolated daily entries',()=>exercise('postgres'),{timeout:30000})
