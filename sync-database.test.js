import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const owner='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const payload=(id,note)=>({item:{id,title:'A reading'},marks:[],articleNote:note});

test('revision migration protects both-device edits, isolates accounts, and rejects old writes after cutover',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`
  create role anon;create role authenticated;
  create schema storage;create table storage.objects(id uuid);
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
  create table public.kornu_readings(user_id uuid not null,reading_id text not null,data jsonb not null,updated_at timestamptz default now(),primary key(user_id,reading_id));
  alter table public.kornu_readings enable row level security;
  create policy own_readings on public.kornu_readings to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
  grant select,insert,update,delete on public.kornu_readings to authenticated;
 `);
 const migration=await readFile(new URL('./supabase/migrations/20261205_revision_saves.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration); // migration is safe to reapply
 await db.exec(await readFile(new URL('./supabase/migrations/20261205_revision_cutover.sql',import.meta.url),'utf8'));
 await db.exec(`set role authenticated;set request.jwt.claim.sub='${owner}';`);
 const save=async(id,data,revision=null)=>(await db.query('select public.save_kornu_reading($1,$2::jsonb,$3::bigint) as result',[id,JSON.stringify(data),revision])).rows[0].result;
 const first=await save('reading-a',payload('reading-a','Initial'));
 assert.deepEqual(first,{status:'saved',revision:1});
 const second=await save('reading-a',payload('reading-a','Device A'),1);
 assert.deepEqual(second,{status:'saved',revision:2});
 const conflict=await save('reading-a',payload('reading-a','Stale device B'),1);
 assert.equal(conflict.status,'conflict');assert.equal(conflict.data.articleNote,'Device A');assert.equal(conflict.revision,2);
 // An older client with no expected revision also cannot overwrite an existing reading.
 assert.equal((await save('reading-a',payload('reading-a','Legacy pending'))).status,'conflict');
 assert.deepEqual(await save('recovered-b',payload('recovered-b','Stale device B')),{status:'saved',revision:1});
 await assert.rejects(db.query('update public.kornu_readings set data=$1::jsonb where reading_id=$2',[JSON.stringify(payload('reading-a','Unsafe legacy update')),'reading-a']),/permission denied/);
 await assert.rejects(db.query('insert into public.kornu_readings(user_id,reading_id,data) values($1,$2,$3::jsonb)',[owner,'legacy',JSON.stringify(payload('legacy','Old insert'))]),/permission denied/);
 await assert.rejects(save('reading-a',payload('wrong-id','Mismatch'),2),/Invalid reading payload/);
 await db.exec(`set request.jwt.claim.sub='${other}';`);
 assert.equal((await db.query('select * from public.kornu_readings')).rows.length,0);
 assert.deepEqual(await save('reading-a',payload('reading-a','Other account')),{status:'saved',revision:1});
 await db.exec(`set request.jwt.claim.sub='${owner}';`);
 assert.equal((await db.query('select data from public.kornu_readings where reading_id=$1',['reading-a'])).rows[0].data.articleNote,'Device A');
 await db.exec(`set request.jwt.claim.sub='';`);
 await assert.rejects(save('anonymous',payload('anonymous','No session')),/Sign in/);
 await db.exec('set role anon;');
 await assert.rejects(save('anonymous',payload('anonymous','No access')),/permission denied/);
});
