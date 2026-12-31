import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('real PostgreSQL enforces owner-only reads and writes, revision conflicts and size limits',async()=>{
  const db=new PGlite();
  const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
  const data={version:1,values:{'sagot.stickMode':2}};
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${a}'),('${b}');
      create function auth.uid() returns uuid language sql stable as
        $$ select current_setting('test.uid',true)::uuid $$;
      grant usage on schema auth to authenticated;`);
    await db.exec(await readFile(new URL('../supabase/migrations/20261231110000_pilot_settings.sql',import.meta.url),'utf8'));
    const save=(id,settings=data)=>db.query('insert into pilot_settings(user_id,settings) values ($1,$2) returning revision',[id,settings]);
    const change=()=>db.query('update pilot_settings set settings=$1 where user_id=$2 and revision=1 returning revision',[data,a]);
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from pilot_settings'),{code:'42501'});
    await assert.rejects(save(a),{code:'42501'});
    await db.exec(`set role authenticated; set test.uid='${a}'`);
    await assert.rejects(save(b),{code:'42501'});
    await assert.rejects(save(a,{version:1,values:{extra:'x'.repeat(33000)}}),{code:'23514'});
    assert.equal((await save(a)).rows[0].revision,1);
    await assert.rejects(save(a),{code:'23505'});
    await db.exec(`set test.uid='${b}'`);
    assert.equal((await db.query('select * from pilot_settings')).rows.length,0);
    assert.equal((await change()).rows.length,0);
    await save(b);
    await db.exec(`set test.uid='${a}'`);
    assert.equal((await change()).rows[0].revision,2);
    assert.equal((await change()).rows.length,0);
    await assert.rejects(db.query('update pilot_settings set revision=999'),{code:'42501'});
    await assert.rejects(db.query('delete from pilot_settings'),{code:'42501'});
  }finally{await db.close();}
});
