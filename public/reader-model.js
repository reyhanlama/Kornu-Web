// Reader presentation helpers never mutate imported text or annotation offsets.
export function readingOutline(item) {
  return (item.blocks || []).filter(block => block.kind === 'heading' && Number.isInteger(block.index))
    .map(block => ({index:block.index,level:block.level || 2,label:item.paragraphs?.[block.index]?.trim()}))
    .filter(section => section.label);
}

export function markFitsParagraph(mark, paragraphs) {
  const text = paragraphs?.[mark.paragraphIndex];
  return typeof text === 'string' && Number.isInteger(mark.start) && Number.isInteger(mark.end) &&
    mark.start >= 0 && mark.end > mark.start && mark.end <= text.length && text.slice(mark.start,mark.end) === mark.quote;
}

// A note keeps the look it was given: a highlight colour, or ink under the words ('b').
// Marks saved before colours existed have none: highlights are yellow, underlines and notes are blue ink.
export function markStyle(mark) {
  return mark.kind === 'highlight' || (mark.kind === 'note' && ['y','r','g'].includes(mark.color)) ? 'hl' : 'ul';
}

// A plain note on a whole paragraph sits beside it without underlining every line.
export function wholeParagraphNote(mark, paragraphs) {
  const text = paragraphs?.[mark.paragraphIndex];
  return mark.kind === 'note' && !mark.color && mark.start === 0 && typeof text === 'string' && mark.end >= text.length;
}

const segmenter = typeof Intl === 'object' && Intl.Segmenter ? new Intl.Segmenter(undefined,{granularity:'sentence'}) : null;
export function sentencesOf(text) {
  const parts = segmenter ? [...segmenter.segment(text)].map(part => [part.index,part.segment]) :
    [...text.matchAll(/[^.?!]+[.?!]*/g)].map(match => [match.index,match[0]]);
  const out = [];
  for (const [index,part] of parts) {
    const a = index + part.search(/\S/), b = index + part.trimEnd().length;
    if (b <= index) continue;
    const last = out.at(-1);
    // Keep "Dr. Smith" and "J. Alvarez" in one sentence.
    if (last && /(?:^|[\s(])(?:\p{Lu}|Mr|Mrs|Ms|Dr|Prof|St|vs|No|e\.g|i\.e)\.$/u.test(text.slice(last.a,last.b))) last.b = b;
    else out.push({a,b});
  }
  return out;
}

// Neighbouring paragraphs drawn as one piece of the progress strip, so long articles stay legible.
export function textChunks({paragraphs = [], blocks = []}, limit) {
  if (paragraphs.length <= limit) return paragraphs.map((_,index) => ({from:index,to:index}));
  const headings = new Set(blocks.filter(block => block.kind === 'heading').map(block => block.index));
  const total = paragraphs.reduce((sum,text) => sum + text.length,0), size = total / (limit * .6), out = [];
  let length = 0;
  paragraphs.forEach((text,index) => {
    const last = out.at(-1), room = out.length < limit;
    if (!last || (room && (length >= size || (headings.has(index) && length >= size * .5)))) { out.push({from:index,to:index});length = 0; }
    else last.to = index;
    length += text.length;
  });
  return out;
}
