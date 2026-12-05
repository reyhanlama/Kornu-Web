// Only explicit, single-word lookups leave the reader. Cache for this page visit.
const cache = new Map();

export function dictionaryWord(text) {
  const word = String(text || '').trim().normalize('NFC')
    .replace(/^[^\p{L}\p{M}]+|[^\p{L}\p{M}]+$/gu,'').replaceAll('’',"'");
  return word.length <= 64 && /^[\p{L}][\p{L}\p{M}]*(?:['-][\p{L}][\p{L}\p{M}]*)*$/u.test(word) ? word.toLowerCase() : null;
}

export async function lookupDefinition(text, {signal,fetcher=fetch}={}) {
  const word = dictionaryWord(text);
  if (!word) throw new Error('Select one word to look it up.');
  if (cache.has(word)) return cache.get(word);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  const timer = setTimeout(abort,8000);
  try {
    const response = await fetcher(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,{
      signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'
    });
    if (response.status === 404) return {word,meanings:[]};
    if (!response.ok) throw new Error('Dictionary unavailable');
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error('Invalid dictionary response');
    const meanings = entries.flatMap(entry => (entry.meanings || []).flatMap(meaning => (meaning.definitions || [])
      .filter(definition => typeof definition.definition === 'string' && definition.definition.trim())
      .slice(0,1).map(definition => ({partOfSpeech:String(meaning.partOfSpeech || ''),definition:definition.definition,
        example:typeof definition.example === 'string' ? definition.example : ''})))).slice(0,3);
    const entry = entries[0];
    const licenseURL = typeof entry?.license?.url === 'string' && /^https:\/\/creativecommons\.org\/licenses\//.test(entry.license.url) ? entry.license.url : '';
    const result = {word,phonetic:typeof entry?.phonetic === 'string' ? entry.phonetic :
      entry?.phonetics?.find(value => typeof value.text === 'string')?.text || '',meanings,
      license:licenseURL ? {name:String(entry.license.name || 'License'),url:licenseURL} : null};
    if (meanings.length) {
      if (cache.size >= 80) cache.delete(cache.keys().next().value);
      cache.set(word,result);
    }
    return result;
  } finally { clearTimeout(timer);signal?.removeEventListener('abort',abort); }
}
