import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const row=(edited_at,extra={})=>({id,reading_id:'reading-a',edited_at,anchor:{block:1},strokes:[{c:'b',p:[0,0,2]}],drawing:'AAA',...extra});

test('ink migration keeps the newest edit, hides erased ink, and isolates accounts',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
  insert into auth.users values('${owner}'),('${other}');
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;create publication supabase_realtime;`);
 const sql=await readFile(new URL('./supabase/migrations/20261224_ink.sql',import.meta.url),'utf8');
 await db.exec(sql);await db.exec(sql);
 const save=async(...rows)=>(await db.query('select public.save_kornu_ink($1::jsonb) as n',[JSON.stringify(rows)])).rows[0].n;
 const all=async()=>(await db.query('select * from public.kornu_ink')).rows;
 const as=user=>db.exec(`set role authenticated;set request.jwt.claim.sub='${user}';`);
 await as(owner);
 assert.equal(await save(row(100)),1);
 assert.equal(await save(row(90,{drawing:'OLD'})),0);assert.equal((await all())[0].drawing,'AAA');
 assert.equal(await save(row(110,{drawing:'BBB'})),1);assert.equal((await all())[0].drawing,'BBB');
 assert.equal(await save({id,deleted:true,edited_at:105}),0);
 assert.equal(await save({id,deleted:true,edited_at:120}),1);
 const [gone]=await all();assert.equal(gone.deleted,true);assert.equal(gone.drawing,'BBB');
 assert.equal(await save(row(130)),1);assert.equal((await all())[0].deleted,false);
 await assert.rejects(db.query('delete from public.kornu_ink'),/permission denied/);
 await assert.rejects(save(row(140,{reading_id:'../x'})),/check constraint/);
 await as(other);
 assert.equal((await all()).length,0);
 assert.equal(await save({id,deleted:true,edited_at:999}),0);
 assert.equal(await save(row(1)),1);
 await assert.rejects(db.query(`insert into public.kornu_ink(user_id,id,reading_id,edited_at,anchor,strokes,drawing) values('${owner}',gen_random_uuid(),'a',1,'{}','[]','')`),/row-level security/);
 await as(owner);assert.equal((await all())[0].edited_at,130);
 await db.exec(`set request.jwt.claim.sub='';`);await assert.rejects(save(row(1)),/Sign in/);
 await db.exec('set role anon');await assert.rejects(all(),/permission denied/);await assert.rejects(save(row(1)),/permission denied/);
});
