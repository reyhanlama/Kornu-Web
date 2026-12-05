import test from 'node:test';
import assert from 'node:assert/strict';
import {dictionaryWord,lookupDefinition} from './public/dictionary.js';

test('dictionary accepts a single word with punctuation but rejects passages and URLs',()=>{
  assert.equal(dictionaryWord('“Attention,”'),'attention');
  assert.equal(dictionaryWord('well-being'),'well-being');
  assert.equal(dictionaryWord('reader’s'),"reader's");
  for (const input of ['two words','https://example.com','123','a'.repeat(65),'']) assert.equal(dictionaryWord(input),null);
});

test('lookup sends only a normalized word without cookies/referrer and caches successful meanings',async()=>{
  let calls=0;
  const fetcher=async(url,options)=>{
    calls++;assert.equal(url,'https://api.dictionaryapi.dev/api/v2/entries/en/serendipity');
    assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
    return {ok:true,json:async()=>[{phonetic:'/test/',meanings:[{partOfSpeech:'noun',definitions:[{definition:'A fortunate discovery.',example:'A chance meeting.'}]}]}]};
  };
  const result=await lookupDefinition('Serendipity!',{fetcher});
  assert.deepEqual(result.meanings,[{partOfSpeech:'noun',definition:'A fortunate discovery.',example:'A chance meeting.'}]);
  assert.equal((await lookupDefinition('serendipity',{fetcher})).phonetic,'/test/');assert.equal(calls,1);
});

test('dictionary distinguishes no match from service failure and forwards cancellation',async()=>{
  assert.deepEqual(await lookupDefinition('zznotaword',{fetcher:async()=>({status:404})}),{word:'zznotaword',meanings:[]});
  await assert.rejects(lookupDefinition('unavailable',{fetcher:async()=>({ok:false,status:503})}));
  const controller=new AbortController();controller.abort();
  await assert.rejects(lookupDefinition('cancelled',{signal:controller.signal,fetcher:async(url,{signal})=>{assert.equal(signal.aborted,true);throw new Error('Aborted');}}));
});
