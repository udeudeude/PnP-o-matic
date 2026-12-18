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

  // /Rotate is clockwise in the PDF viewer, whereas pdf-lib drawPage
  // rotates counterclockwise in Cartesian coordinates. All trim controls
  // remain in DISPLAY orientation, matching the PDF.js canvas preview.
  function normalizeRotation(angle) {
    if (!Number.isFinite(angle) || angle % 90 !== 0)
      throw new RangeError('PDF page rotation must be a multiple of 90 degrees.');
    return ((angle % 360) + 360) % 360;
  }

  function displaySize(width, height, angle) {
    const turn = normalizeRotation(angle);
    return turn === 90 || turn === 270
      ? {width: height, height: width} : {width, height};
  }

  function sourceInsetsToDisplay(raw, angle) {
    switch(normalizeRotation(angle)) {
      case 0: return {...raw};
      case 90: return {left:raw.bottom,right:raw.top,top:raw.left,bottom:raw.right};
      case 180: return {left:raw.right,right:raw.left,top:raw.bottom,bottom:raw.top};
      case 270: return {left:raw.top,right:raw.bottom,top:raw.right,bottom:raw.left};
    }
  }

  function displayInsetsToSource(display, angle) {
    switch(normalizeRotation(angle)) {
      case 0: return {...display};
      case 90: return {left:display.top,right:display.bottom,top:display.right,bottom:display.left};
      case 180: return {left:display.right,right:display.left,top:display.bottom,bottom:display.top};
      case 270: return {left:display.bottom,right:display.top,top:display.left,bottom:display.right};
    }
  }

  function trimSourceBox(visible, displayInsets, angle) {
    const v=displayInsetsToSource(displayInsets,angle);
    if(![v.left,v.right,v.top,v.bottom].every(x=>Number.isFinite(x)&&x>=0) ||
       visible.width-v.left-v.right<=0 || visible.height-v.top-v.bottom<=0)
      throw new RangeError('Display-space trim exceeds source PDF page.');
    return {left:visible.x+v.left,bottom:visible.y+v.bottom,
      right:visible.x+visible.width-v.right,top:visible.y+visible.height-v.top};
  }

  // Placement of an UNROTATED embedded PDF form into a finished output page,
  // respecting the source page's /Rotate metadata. PDF page embedding does
  // not apply /Rotate automatically; using an explicit rotation keeps vectors.
  function rotatedFormPlacement(width,height,angle) {
    switch(normalizeRotation(angle)) {
      case 0: return {x:0,y:0,angle:0};
      case 90: return {x:0,y:width,angle:-90};
      case 180: return {x:width,y:height,angle:180};
      case 270: return {x:height,y:0,angle:90};
    }
  }

  // Bound temporary AND visible PDF preview canvases. Previously the width
  // limit alone permitted a narrow, very tall PDF to create a 35,000-pixel
  // canvas on Safari. Reserve one pixel against floating-point ceil rounding.
  function previewScale(width,height) {
    if (![width,height].every(n=>Number.isFinite(n)&&n>0))
      throw new RangeError('Invalid PDF preview page dimensions.');
    return Math.min(2.5,849/width,1199/height);
  }

  return Object.freeze({ MAX_TEXTURE, MAX_PER_SHEET, previewScale, planSheet, partitionDeck, planSpriteSheet, partitionSprites, visibleBox, trimFromBoxes, normalizeRotation, displaySize, sourceInsetsToDisplay, displayInsetsToSource, trimSourceBox, rotatedFormPlacement });
});
