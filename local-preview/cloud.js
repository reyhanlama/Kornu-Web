// Development-only account adapter, served exclusively by local-preview/server.js.
const user = {id:'local-design-preview', email:'local@kornu.preview', user_metadata:{full_name:'Local preview'}};
const storeKey = 'kornu.web.v1.account.local-design-preview';
if (!localStorage.getItem(storeKey)) localStorage.setItem(storeKey, "{\"readings\":[{\"id\":\"sample-noticing\",\"title\":\"The Practice of Noticing\",\"source\":\"Kornu sample\",\"subtitle\":\"A small field guide to paying attention\",\"url\":\"https://example.com/kornu/noticing\",\"status\":\"ready\",\"savedAt\":\"2026-12-01T18:58:18.401Z\",\"paragraphs\":[\"There is a kind of attention that asks nothing of us except that we stay a little longer. We look again at the room, the street, the familiar face, and something ordinary begins to acquire its own shape.\",\"A notebook can hold these moments before they disappear. Not because each one is important, but because writing it down gives us permission to notice what we might otherwise pass by.\",\"At first, the record is modest: a line of light across the table, a sentence overheard on the train, a question that arrives while walking home. Over time, the fragments begin to speak to one another.\",\"The page makes a little room between an experience and the next thing we need to do. In that room, thought has time to arrive.\",\"Paying attention is not a way to collect more. It is a way to be more fully present with what is already here.\"],\"images\":[{\"url\":\"/editorial.png\",\"caption\":\"A place to pause and look again.\",\"afterParagraph\":1}]},{\"id\":\"sample-room\",\"title\":\"A Room for Thought\",\"source\":\"Kornu sample\",\"subtitle\":\"On reading slowly and leaving a mark\",\"url\":\"https://example.com/kornu/room-for-thought\",\"status\":\"ready\",\"savedAt\":\"2026-11-30T18:58:18.406Z\",\"paragraphs\":[\"Reading is often treated as something to finish. Yet the most useful pages may be the ones that interrupt us, asking for a note in the margin or a moment of quiet before we continue.\",\"A mark is a record of meeting an idea. It tells a future reader where we paused, what seemed strange, and what we wanted to remember.\",\"When we return, the page is no longer quite the same. It carries the first reading alongside the second, and our earlier questions become part of the conversation.\"],\"images\":[]}],\"marks\":[{\"id\":\"local-mark-0\",\"readingID\":\"sample-noticing\",\"paragraphIndex\":0,\"start\":68,\"end\":88,\"quote\":\"stay a little longer\",\"kind\":\"note\",\"note\":\"What changes if I give an idea one more minute before moving on?\",\"createdAt\":\"2026-12-01T18:58:18.407Z\"},{\"id\":\"local-mark-1\",\"readingID\":\"sample-noticing\",\"paragraphIndex\":1,\"start\":104,\"end\":149,\"quote\":\"writing it down gives us permission to notice\",\"kind\":\"highlight\",\"note\":\"\",\"createdAt\":\"2026-12-01T18:58:18.407Z\"},{\"id\":\"local-mark-2\",\"readingID\":\"sample-noticing\",\"paragraphIndex\":2,\"start\":156,\"end\":199,\"quote\":\"the fragments begin to speak to one another\",\"kind\":\"underline\",\"note\":\"\",\"createdAt\":\"2026-12-01T18:58:18.407Z\"},{\"id\":\"local-mark-3\",\"readingID\":\"sample-noticing\",\"paragraphIndex\":3,\"start\":99,\"end\":125,\"quote\":\"thought has time to arrive\",\"kind\":\"note\",\"note\":\"A little space between reading and reacting. Try this today.\",\"createdAt\":\"2026-12-01T18:58:18.407Z\"}],\"articleNotes\":{},\"progress\":{}}");
let onChange;
const remoteKey='kornu.local-preview.remote.v1';
let offline=false,conflictNext=false;
export const cloud = {
  configured:true,
  async session(){return {user};},
  onAuthChange(callback){onChange=callback;},
  async readings(){if(offline)throw new Error('Simulated connection interruption.');return JSON.parse(localStorage.getItem(remoteKey) || '[]');},
  async saveReading(userID,readingID,data,expectedRevision=null){
    const rows=await this.readings(),index=rows.findIndex(row=>row.reading_id===readingID);
    let existing=rows[index];
    if(conflictNext){conflictNext=false;existing={reading_id:readingID,revision:(existing?.revision || 0)+1,data:{...structuredClone(data),articleNote:'A thought saved on another device.'}};if(index<0)rows.push(existing);else rows[index]=existing;localStorage.setItem(remoteKey,JSON.stringify(rows));}
    if(existing && (existing.revision || 1)!==expectedRevision)return {status:'conflict',revision:existing.revision || 1,data:existing.data};
    if(!existing && expectedRevision!==null)return {status:'conflict',revision:null,data:null};
    const row={reading_id:readingID,data:structuredClone(data),revision:(existing?.revision || 0)+1};
    const at=rows.findIndex(entry=>entry.reading_id===readingID);if(at<0)rows.push(row);else rows[at]=row;
    localStorage.setItem(remoteKey,JSON.stringify(rows));return {status:'saved',revision:row.revision};
  },
  async uploadAsset(){if(offline)throw new Error('Simulated connection interruption.');},
  async uploadBook(){if(offline)throw new Error('Simulated connection interruption.');},
  async downloadAsset(){throw new Error('This asset is unavailable in the local preview.');},
  async downloadBook(){throw new Error('This book is unavailable in the local preview.');},
  async signIn(){onChange?.(user);},
  async signOut(){onChange?.(null);}
};
// These controls are injected only by the development server, never into the deployed app.
document.addEventListener('click',event=>{
  if(event.target.id==='preview-offline'){offline=!offline;event.target.textContent=offline?'Reconnect profile':'Simulate sync interruption';if(!offline)window.dispatchEvent(new Event('online'));}
  if(event.target.id==='preview-conflict'){conflictNext=true;event.target.textContent='Next edit will conflict';}
});
