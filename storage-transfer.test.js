import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {stageRestoreFiles,discardRestoreFiles,getSnapshot,getAsset,getBook} from './public/storage.js';

test('restore stages snapshots, images, and books in one transaction and rolls back interrupted file installation',async()=>{
 const prefix='account:restore-test:';
 const first={item:{id:'reading-a'},snapshot:{id:'reading-a',paragraphs:['Preserved text.']},assets:[{key:'reading-a:image:0',blob:new Blob(['image'],{type:'image/png'})}],book:{blob:new Blob(['book'])}};
 await stageRestoreFiles([first],prefix);
 assert.equal((await getSnapshot(prefix+'snapshot:reading-a')).paragraphs[0],'Preserved text.');
 assert.equal(await (await getAsset(prefix+'asset:reading-a:image:0')).text(),'image');
 assert.equal(await (await getBook(prefix+'book:reading-a')).text(),'book');
 const fresh={item:{id:'fresh'},snapshot:{id:'fresh',paragraphs:['Must roll back.']},assets:[]};
 await assert.rejects(stageRestoreFiles([fresh,first],prefix));
 assert.equal(await getSnapshot(prefix+'snapshot:fresh'),undefined);
 assert.equal((await getSnapshot(prefix+'snapshot:reading-a')).paragraphs[0],'Preserved text.');
 await discardRestoreFiles([first],prefix);
 assert.equal(await getSnapshot(prefix+'snapshot:reading-a'),undefined);
 assert.equal(await getAsset(prefix+'asset:reading-a:image:0'),undefined);
 assert.equal(await getBook(prefix+'book:reading-a'),undefined);
});
