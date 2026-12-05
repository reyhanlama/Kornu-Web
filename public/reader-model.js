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

export function captureReaderPosition(scroller) {
  if (!scroller) return null;
  const scrollTop = scroller.scrollTop;
  if (scrollTop < 1) return {scrollTop:0};
  const edge = scroller.getBoundingClientRect().top + 20;
  const block = [...scroller.querySelectorAll('[data-paragraph] .article-paragraph')].find(element => element.getBoundingClientRect().bottom > edge);
  if (!block) return {scrollTop};
  const index = Number(block.closest('[data-paragraph]').dataset.paragraph);
  const walker = scroller.ownerDocument.createTreeWalker(block,4);
  let node, offset = 0;
  while ((node = walker.nextNode())) {
    if (!node.length) continue;
    const range = scroller.ownerDocument.createRange();
    range.selectNodeContents(node);
    if (range.getBoundingClientRect().bottom <= edge) { offset += node.length;continue; }
    let low = 0, high = node.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high)/2);
      range.setStart(node,mid);range.setEnd(node,mid + 1);
      if (range.getBoundingClientRect().bottom > edge) high = mid;else low = mid + 1;
    }
    range.setStart(node,low);range.setEnd(node,low + 1);
    return {index,offset:offset + low,top:range.getBoundingClientRect().top - scroller.getBoundingClientRect().top,scrollTop};
  }
  return {scrollTop};
}

export function restoreReaderPosition(scroller, position) {
  if (!scroller || !position) return;
  const block = Number.isInteger(position.index) && scroller.querySelector(`[data-paragraph="${position.index}"] .article-paragraph`);
  if (!block || !Number.isInteger(position.offset)) { scroller.scrollTo({top:position.scrollTop || 0,behavior:'instant'});return; }
  const walker = scroller.ownerDocument.createTreeWalker(block,4);
  let node, offset = position.offset;
  while ((node = walker.nextNode())) {
    if (offset >= node.length) { offset -= node.length;continue; }
    const range = scroller.ownerDocument.createRange();
    range.setStart(node,offset);range.setEnd(node,offset + 1);
    scroller.scrollBy({top:range.getBoundingClientRect().top - scroller.getBoundingClientRect().top - position.top,behavior:'instant'});
    return;
  }
  scroller.scrollTo({top:position.scrollTop || 0,behavior:'instant'});
}
