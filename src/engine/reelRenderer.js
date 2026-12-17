export const WIDTH = 720;
export const HEIGHT = 1280;
export const CONTENT_TOP = 160;
export const CONTENT_BOTTOM = 1120;
export const CONTENT_H = CONTENT_BOTTOM - CONTENT_TOP; // 960 (3:4 portrait box)
export const FPS = 25;

export const DEFAULT_LINES = [
  'The End Of Hope',
  'The End Of Dreams',
  'The End Of Pain',
  'The End Of Love',
  'The End Of Trust',
  'The End Of Happiness',
  'The End Of Efforts',
  'The End Of Expectations',
  'The End Of Patience',
  'The End Of Innocence',
  'The End Of Friendship',
  'The End Of Loyalty',
  'The End Of Fake Smiles',
  'The End Of Waiting',
  'The End Of Regrets',
  'The End Of My Past',
  'The End Of My Old Self',
  'The End Of A Chapter',
  'The End Of Silence',
  'The End Of Loneliness',
  'The End Of Darkness',
  'The End Of Everything',
  'The End Of An Era',
];

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t) {
  const u = clamp01(t);
  return 1 - (1 - u) ** 3;
}

/**
 * Pre-crop & scale an uploaded HTMLImageElement/ImageBitmap onto an overscanned
 * offscreen canvas (864x1152) for crisp Ken Burns + shake without clipping edges.
 */
export function preparePhotoCanvas(img, scaleFactor = 1.2) {
  const targetW = Math.round(WIDTH * scaleFactor);
  const targetH = Math.round(CONTENT_H * scaleFactor);
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const targetRatio = WIDTH / CONTENT_H;
  const curRatio = w / h;

  let sx = 0;
  let sy = 0;
  let sw = w;
  let sh = h;

  if (curRatio > targetRatio) {
    sw = Math.round(h * targetRatio);
    sx = Math.round((w - sw) / 2);
  } else {
    sh = Math.round(w / targetRatio);
    // Bias upper framing for tall portraits so faces stay intact
    sy = Math.round((h - sh) * 0.22);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return canvas;
}

const MOTIONS = [
  [1.0, 1.12, -0.35, 0.35, -0.15, 0.15],
  [1.12, 1.01, 0.35, -0.35, 0.15, -0.15],
  [1.02, 1.13, 0.0, 0.0, -0.25, 0.25],
  [1.03, 1.14, -0.25, 0.25, 0.2, -0.2],
];

function drawOverscanPhoto(ctx, overscan, zoom, panX, panY, alpha = 1, compositeOp = 'source-over') {
  if (alpha <= 0.005) return;
  const ow = overscan.width;
  const oh = overscan.height;
  const maxZoom = Math.min(ow / WIDTH, oh / CONTENT_H);
  const effZoom = Math.min(Math.max(zoom, 1.0), maxZoom);
  const cropW = Math.max(1, ow / effZoom);
  const cropH = Math.max(1, oh / effZoom);

  const slackX = (ow - cropW) * 0.5;
  const slackY = (oh - cropH) * 0.5;
  const sx = Math.max(0, Math.min(ow - cropW, slackX * (1 + panX)));
  const sy = Math.max(0, Math.min(oh - cropH, slackY * (1 + panY)));

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = compositeOp;
  ctx.drawImage(overscan, sx, sy, cropW, cropH, 0, 0, WIDTH, CONTENT_H);
  ctx.restore();
}

function drawShadowText(ctx, text, x, y, { font, fill, shadowAlpha = 0.72, align = 'left', baseline = 'top', offsetX = 2, offsetY = 2 }) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (shadowAlpha > 0) {
    ctx.shadowColor = `rgba(0, 0, 0, ${shadowAlpha})`;
    ctx.shadowBlur = 6;
    ctx.shadowOffsetX = offsetX;
    ctx.shadowOffsetY = offsetY;
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

let cachedWorkCanvas = null;
function getWorkCanvas() {
  if (!cachedWorkCanvas) {
    cachedWorkCanvas = document.createElement('canvas');
    cachedWorkCanvas.width = WIDTH;
    cachedWorkCanvas.height = CONTENT_H;
  }
  return cachedWorkCanvas;
}

/**
 * Draw a single frame at time `t` onto the 720x1280 target canvas context.
 */
export function drawReelFrame(ctx, preparedPhotos, config, t) {
  const {
    duration = 17,
    swapSpeed = 0.55,
    shakeIntensity = 0.65,
    transparency = 0.35,
    showTheEnd = false,
    headerText = 'NOT THE END OF THE YEAR',
    headerEmojis = '😔 🍂 🥀',
    topBadge = '365/365 GOODBYE',
    yearFrom = '2026',
    yearTo = '2027',
    bottomBadge = 'A NEW BEGINNING',
    lines = DEFAULT_LINES,
  } = config;

  // Fill entire 720x1280 canvas black (letterbox bars)
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  if (!preparedPhotos || preparedPhotos.length === 0) {
    ctx.fillStyle = '#141418';
    ctx.fillRect(0, CONTENT_TOP, WIDTH, CONTENT_H);
    drawShadowText(ctx, 'Upload 2–10 Photos to Preview', WIDTH / 2, HEIGHT / 2, {
      font: '600 26px "Segoe UI", system-ui, sans-serif',
      fill: 'rgba(255,255,255,0.65)',
      align: 'center',
      baseline: 'middle',
    });
    return;
  }

  const refPhoto = preparedPhotos[0];
  const overlayPhotos = preparedPhotos.length > 1 ? preparedPhotos.slice(1) : [refPhoto];

  const beatTime = duration <= 20 ? 2.2 : 2.85;
  const crossfade = Math.min(0.24, swapSpeed * 0.34);
  const darkMix = smoothstep(beatTime - 0.12, beatTime + 0.45, t);
  const outroFade = 1 - smoothstep(duration - 1.2, duration, t);

  // Compose inside workCanvas (720x960) so shake & double exposure stay cleanly clipped
  const work = getWorkCanvas();
  const wctx = work.getContext('2d');
  wctx.clearRect(0, 0, WIDTH, CONTENT_H);

  // 1. Base reference photo (slow zoom + sway)
  const baseZoom = 1.0 + 0.12 * (t / duration);
  const basePanX = 0.2 * Math.sin(t * 0.25);
  const basePanY = 0.12 * Math.cos(t * 0.2);
  drawOverscanPhoto(wctx, refPhoto, baseZoom, basePanX, basePanY, 1.0);

  // Dim base slightly after beatTime
  if (darkMix > 0) {
    wctx.fillStyle = `rgba(0, 0, 0, ${0.28 * darkMix})`;
    wctx.fillRect(0, 0, WIDTH, CONTENT_H);
  }

  // 2. Transparent double-exposure swapping photos
  let slotLocal = 999;
  if (t >= beatTime) {
    const tRel = t - beatTime;
    const slotIdx = Math.floor(tRel / swapSpeed);
    slotLocal = tRel - slotIdx * swapSpeed;

    const fgWeight = Math.max(0.25, Math.min(1.0, 1.0 - transparency)) * smoothstep(beatTime, beatTime + 0.45, t);
    const breathAlpha = clamp01(fgWeight + 0.035 * Math.sin(t * 2.4));

    const drawSlot = (sIdx, weight) => {
      const photo = overlayPhotos[sIdx % overlayPhotos.length];
      const [z0, z1, px0, px1, py0, py1] = MOTIONS[sIdx % MOTIONS.length];
      const prog = clamp01((tRel - sIdx * swapSpeed) / (swapSpeed + crossfade));
      const z = z0 + (z1 - z0) * prog;
      const px = px0 + (px1 - px0) * prog;
      const py = py0 + (py1 - py0) * prog;
      drawOverscanPhoto(wctx, photo, z, px, py, weight, 'source-over');
    };

    if (slotIdx > 0 && slotLocal < crossfade) {
      const cf = smoothstep(0, crossfade, slotLocal);
      drawSlot(slotIdx - 1, breathAlpha * (1 - cf));
      drawSlot(slotIdx, breathAlpha * cf);
    } else {
      drawSlot(slotIdx, breathAlpha);
    }

    // Gentle highlight screen pass for dreamy film double-exposure feel
    if (transparency > 0.05) {
      const curPhoto = overlayPhotos[slotIdx % overlayPhotos.length];
      drawOverscanPhoto(wctx, curPhoto, 1.04, 0, 0, 0.14 * transparency * darkMix, 'screen');
    }

    // Subtle dark tone for white text legibility
    wctx.fillStyle = `rgba(0, 0, 0, ${0.18 * darkMix})`;
    wctx.fillRect(0, 0, WIDTH, CONTENT_H);
  }

  // 3. Apply handheld shake + beat impact + swap micro-shake onto main canvas inside 720x960 clip
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, CONTENT_TOP, WIDTH, CONTENT_H);
  ctx.clip();

  const inMain = t >= beatTime;
  const swayAmp = (inMain ? 7.5 : 2.2) * shakeIntensity;
  let dx = swayAmp * (0.65 * Math.sin(t * 2.1) + 0.35 * Math.cos(t * 3.7));
  let dy = swayAmp * (0.6 * Math.cos(t * 1.8) + 0.4 * Math.sin(t * 3.3));
  let angleDeg = (inMain ? 0.75 : 0.2) * shakeIntensity * Math.sin(t * 1.55);
  let zoomPunch = 1.0;

  const dtBeat = t - beatTime;
  if (dtBeat >= 0 && dtBeat < 0.55) {
    const env = Math.exp(-dtBeat * 7.5) * shakeIntensity;
    dx += 16 * env * Math.sin(dtBeat * 38);
    dy += 12 * env * Math.cos(dtBeat * 33);
    angleDeg += 1.4 * env * Math.sin(dtBeat * 28);
    zoomPunch += 0.045 * env;
  }

  if (inMain && slotLocal >= 0 && slotLocal < 0.18) {
    const sEnv = Math.exp(-slotLocal * 14) * shakeIntensity;
    dx += 5.5 * sEnv * Math.sin(t * 52);
    dy += 4.5 * sEnv * Math.cos(t * 47);
    zoomPunch += 0.022 * sEnv;
  }

  const baseScale = (1 + 0.068 * shakeIntensity) * zoomPunch;
  ctx.save();
  ctx.translate(WIDTH / 2 + dx, CONTENT_TOP + CONTENT_H / 2 + dy);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.scale(baseScale, baseScale);
  ctx.drawImage(work, -WIDTH / 2, -CONTENT_H / 2);
  ctx.restore();

  // Soft vignette + right scrim for crisp white scrolling text
  if (darkMix > 0) {
    const grad = ctx.createLinearGradient(WIDTH * 0.42, 0, WIDTH, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${0.26 * darkMix})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, CONTENT_TOP, WIDTH, CONTENT_H);
  }

  // 4. Optional "THE END" intro text
  if (showTheEnd && t < beatTime + 0.15) {
    const aEnd = (1 - smoothstep(beatTime - 0.35, beatTime + 0.15, t)) * outroFade;
    if (aEnd > 0.01) {
      drawShadowText(ctx, 'THE END', WIDTH / 2, CONTENT_TOP + 485, {
        font: '900 48px "Arial Black", Impact, sans-serif',
        fill: `rgba(255,255,255,${0.98 * aEnd})`,
        align: 'center',
        baseline: 'middle',
      });
    }
  }

  // 5. Top-left Header + Emojis
  const hdrStart = beatTime * 0.32;
  if (t >= hdrStart) {
    const aHdr = smoothstep(hdrStart, hdrStart + 0.7, t) * outroFade;
    const hdrFont = '600 26px "Segoe UI", system-ui, sans-serif';
    drawShadowText(ctx, headerText, 26, CONTENT_TOP + 40, {
      font: hdrFont,
      fill: `rgba(255,255,255,${0.95 * aHdr})`,
      align: 'left',
      baseline: 'top',
    });
    if (headerEmojis.trim()) {
      ctx.save();
      ctx.font = hdrFont;
      const hdrW = ctx.measureText(headerText).width;
      ctx.globalAlpha = aHdr;
      ctx.font = '22px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(headerEmojis, 26 + hdrW * 0.5, CONTENT_TOP + 78);
      ctx.restore();
    }
  }

  // 6. Main Text Layers: "365/365 GOODBYE", Year Flip, "A NEW BEGINNING", Scrolling List
  if (t >= beatTime) {
    const aMain = smoothstep(beatTime, beatTime + 0.55, t) * outroFade;

    // 6a. Right-side scrolling list
    const scrollDur = Math.max(4, duration - beatTime - 1.2);
    const scrollT = clamp01((t - beatTime) / scrollDur);
    const lineH = 34;
    const listYStart = CONTENT_TOP + 940;
    const listYEnd = CONTENT_TOP + Math.min(-40, 620 - lines.length * lineH);
    const listY = listYStart + scrollT * (listYEnd - listYStart);

    for (let i = 0; i < lines.length; i++) {
      const ly = listY + i * lineH;
      if (ly < CONTENT_TOP - 40 || ly > CONTENT_BOTTOM + 10) continue;
      drawShadowText(ctx, lines[i], 545, ly, {
        font: '600 20px "Segoe UI", system-ui, sans-serif',
        fill: `rgba(255,255,255,${0.95 * aMain})`,
        shadowAlpha: 0.85 * aMain,
        align: 'center',
        baseline: 'top',
        offsetX: 1.5,
        offsetY: 2,
      });
    }

    // 6b. Middle-left Year Counter
    const yDigits = CONTENT_TOP + 345;
    const digitFont = '900 108px Impact, "Arial Narrow", sans-serif';
    ctx.save();
    ctx.font = digitFont;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const prefixFrom = yearFrom.slice(0, -1);
    const lastFrom = yearFrom.slice(-1);
    const lastTo = yearTo.slice(-1);
    const xBase = 36;

    drawShadowText(ctx, topBadge, xBase, yDigits - 22, {
      font: '700 15px "Segoe UI", system-ui, sans-serif',
      fill: `rgba(255,255,255,${0.92 * aMain})`,
      shadowAlpha: 0.7 * aMain,
      align: 'left',
      baseline: 'top',
    });

    // Render prefix digits matching the moody reference palette (dark -> silver -> white)
    let curX = xBase;
    for (let i = 0; i < prefixFrom.length; i++) {
      const ch = prefixFrom[i];
      if (i === 0) {
        ctx.fillStyle = `rgba(255,255,255,${0.22 * aMain})`;
        ctx.fillText(ch, curX - 1, yDigits - 1);
        ctx.fillStyle = `rgba(22,22,22,${0.86 * aMain})`;
        ctx.fillText(ch, curX, yDigits);
      } else if (i === 1) {
        ctx.fillStyle = `rgba(220,220,220,${0.7 * aMain})`;
        ctx.fillText(ch, curX, yDigits);
      } else {
        drawShadowText(ctx, ch, curX, yDigits, {
          font: digitFont,
          fill: `rgba(255,255,255,${0.96 * aMain})`,
          shadowAlpha: 0.55 * aMain,
          align: 'left',
          baseline: 'top',
        });
      }
      curX += ctx.measureText(ch).width + 3;
    }

    // Animated last digit flip (e.g. "6" -> "7")
    const flipStart = beatTime + 0.8;
    const flipDur = Math.max(3.0, (duration - beatTime) * 0.42);
    const flipP = easeOutCubic((t - flipStart) / flipDur);
    const shift = 104 * flipP;
    const yFrom = yDigits - shift;
    const yTo = yDigits + 104 - shift;
    const aFrom = (0.92 - 0.25 * flipP) * aMain;
    const aTo = 0.95 * smoothstep(0.05, 0.45, flipP) * aMain;

    if (aFrom > 0.01) {
      drawShadowText(ctx, lastFrom, curX + 2, yFrom, {
        font: digitFont,
        fill: `rgba(224,42,42,${aFrom})`,
        shadowAlpha: 0.45 * aMain,
        align: 'left',
        baseline: 'top',
      });
    }
    if (aTo > 0.01) {
      drawShadowText(ctx, lastTo, curX + 2, yTo, {
        font: digitFont,
        fill: `rgba(224,42,42,${aTo})`,
        shadowAlpha: 0.5 * aMain,
        align: 'left',
        baseline: 'top',
      });
    }

    drawShadowText(ctx, bottomBadge, xBase, yDigits + 114, {
      font: '700 15px "Segoe UI", system-ui, sans-serif',
      fill: `rgba(255,255,255,${0.92 * aMain})`,
      shadowAlpha: 0.7 * aMain,
      align: 'left',
      baseline: 'top',
    });

    ctx.restore();
  }

  // 7. Outro black fade
  if (outroFade < 0.999) {
    ctx.fillStyle = `rgba(0, 0, 0, ${1 - outroFade})`;
    ctx.fillRect(0, CONTENT_TOP, WIDTH, CONTENT_H);
  }

  ctx.restore();
}
