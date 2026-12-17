/* Portable deck geometry and Tabletop Simulator layout planner.
 * Browser global: CardLayout. Node: require('./deck-layout.js').
 * Keep this file dependency-free so tests run without a browser.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CardLayout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MAX_TEXTURE = 4096;
  const MAX_PER_SHEET = 69; // 10x7, final cell reserved for hidden face.

  function planSheet(cardCount, cardWidth, cardHeight) {
    if (!Number.isInteger(cardCount) || cardCount < 1 || cardCount > MAX_PER_SHEET) {
      throw new RangeError('A sheet requires between 1 and 69 card faces.');
    }
    if (![cardWidth, cardHeight].every(n => Number.isFinite(n) && n > 0)) {
      throw new RangeError('Card dimensions must be positive.');
    }
    let best;
    for (let columns = 2; columns <= 10; columns++) {
      for (let rows = 2; rows <= 7; rows++) {
        const cells = columns * rows;
        if (cells < cardCount + 1) continue;
        const scale = Math.min(1, MAX_TEXTURE / (columns * cardWidth), MAX_TEXTURE / (rows * cardHeight));
        const cellWidth = Math.max(1, Math.floor(cardWidth * scale));
        const cellHeight = Math.max(1, Math.floor(cardHeight * scale));
        const score = cellWidth * cellHeight;
        const unused = cells - cardCount - 1;
        const candidate = {
          columns, rows, cellWidth, cellHeight,
          width: columns * cellWidth, height: rows * cellHeight,
          count: cardCount, hiddenIndex: cells - 1, unused
        };
        // Maximize pixels per card. Then prefer fewer empty cells and smaller sheet.
        if (!best || score > best.score ||
            (score === best.score && (unused < best.unused ||
             (unused === best.unused && cells < best.columns * best.rows)))) {
          best = { ...candidate, score };
        }
      }
    }
    if (!best || best.width > MAX_TEXTURE || best.height > MAX_TEXTURE) {
      throw new Error('Cannot fit card deck into a supported texture size.');
    }
    delete best.score;
    return best;
  }

  function partitionDeck(total) {
    if (!Number.isInteger(total) || total < 0) throw new RangeError('Invalid card count.');
    const groups = [];
    for (let start = 0; start < total; start += MAX_PER_SHEET) {
      groups.push({ start, count: Math.min(MAX_PER_SHEET, total - start) });
    }
    return groups;
  }

  // Grids for platforms that do not reserve a hidden card position.
  function planSpriteSheet(cardCount, cardWidth, cardHeight) {
    if(!Number.isInteger(cardCount)||cardCount<1||cardCount>100)
      throw new RangeError('A sprite sheet requires 1 to 100 card faces.');
    if(![cardWidth,cardHeight].every(n=>Number.isFinite(n)&&n>0))
      throw new RangeError('Card dimensions must be positive.');
    let best=null;
    for(let columns=1;columns<=10;columns++)for(let rows=1;rows<=10;rows++){
      const slots=columns*rows;
      if(slots<cardCount)continue;
      const scale=Math.min(1,MAX_TEXTURE/(columns*cardWidth),MAX_TEXTURE/(rows*cardHeight));
      const cellWidth=Math.max(1,Math.floor(cardWidth*scale));
      const cellHeight=Math.max(1,Math.floor(cardHeight*scale));
      const pixels=cellWidth*cellHeight,unused=slots-cardCount;
      if(!best||pixels>best.pixels||(pixels===best.pixels&&unused<best.unused)) {
        best={columns,rows,cellWidth,cellHeight,width:columns*cellWidth,
          height:rows*cellHeight,unused,pixels,count:cardCount};
      }
    }
    if(!best||best.width>MAX_TEXTURE||best.height>MAX_TEXTURE)
      throw Error('Cannot fit sprite sheet into 4096-pixel bounds.');
    delete best.pixels;return best;
  }

  function partitionSprites(total) {
    if(!Number.isInteger(total)||total<0)throw new RangeError('Invalid face count.');
    const groups=[];
    for(let start=0;start<total;start+=100)
      groups.push({start,count:Math.min(100,total-start)});
    return groups;
  }


  // PDF.js renders the intersection of MediaBox and CropBox (when CropBox exists).
  // Keep a matching coordinate system for both raster and vector outputs.
  function visibleBox(media,crop) {
    if(!media || !crop || ![media.x,media.y,media.width,media.height,
      crop.x,crop.y,crop.width,crop.height].every(Number.isFinite) ||
      media.width<=0 || media.height<=0 || crop.width<=0 || crop.height<=0)
      throw new RangeError('Invalid PDF MediaBox or CropBox.');
    const x=Math.max(media.x,crop.x),y=Math.max(media.y,crop.y);
    const right=Math.min(media.x+media.width,crop.x+crop.width);
    const top=Math.min(media.y+media.height,crop.y+crop.height);
    if(right<=x||top<=y)throw new RangeError('PDF crop and media rectangles do not overlap.');
    return {x,y,width:right-x,height:top-y};
  }

  function trimFromBoxes(media, trim) {
    if (!media || !trim) throw new TypeError('Both MediaBox and TrimBox are required.');
    const left = trim.x - media.x;
    const bottom = trim.y - media.y;
    const right = media.x + media.width - (trim.x + trim.width);
    const top = media.y + media.height - (trim.y + trim.height);
    const values = [left, right, top, bottom];
    if (!values.every(n => Number.isFinite(n) && n >= -0.001) ||
        trim.width <= 0 || trim.height <= 0 ||
        values.every(n => Math.abs(n) < 0.001)) {
      throw new RangeError('No usable inset TrimBox in page MediaBox.');
    }
    return { left: Math.max(0,left), right: Math.max(0,right),
      top: Math.max(0,top), bottom: Math.max(0,bottom) };
  }

  return Object.freeze({ MAX_TEXTURE, MAX_PER_SHEET, planSheet, partitionDeck, planSpriteSheet, partitionSprites, visibleBox, trimFromBoxes });
});
