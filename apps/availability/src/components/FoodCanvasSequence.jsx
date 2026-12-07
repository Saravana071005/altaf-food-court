import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  buildFrameUrl,
  FRAME_COUNT,
  getFrameIndexFromProgress,
  SEQUENCE_CONFIG,
} from '../data/foodProduct';

// Persistent in-memory image cache prevents duplicate HTTP downloads across mounts/renders
const frameCache = new Array(FRAME_COUNT).fill(null);
const framePromises = new Array(FRAME_COUNT).fill(null);

function loadAndDecodeFrame(index, url) {
  const cached = frameCache[index];
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  if (framePromises[index]) {
    return framePromises[index];
  }

  framePromises[index] = new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';

    const finishSuccess = () => {
      frameCache[index] = img;
      framePromises[index] = null;
      resolve(img);
    };

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finishSuccess).catch(finishSuccess);
      } else {
        finishSuccess();
      }
    };

    img.onerror = () => {
      framePromises[index] = null;
      resolve(null);
    };

    img.src = url;
  });

  return framePromises[index];
}

function getNearestCachedImage(targetIndex) {
  const direct = frameCache[targetIndex];
  if (direct && direct.complete && direct.naturalWidth > 0) {
    return { img: direct, actualIndex: targetIndex };
  }
  for (let offset = 1; offset < FRAME_COUNT; offset += 1) {
    const down = targetIndex - offset;
    const up = targetIndex + offset;
    if (down >= 0 && frameCache[down]?.complete && frameCache[down]?.naturalWidth > 0) {
      return { img: frameCache[down], actualIndex: down };
    }
    if (up < FRAME_COUNT && frameCache[up]?.complete && frameCache[up]?.naturalWidth > 0) {
      return { img: frameCache[up], actualIndex: up };
    }
  }
  return null;
}

/**
 * High-performance 118-frame scroll-driven Canvas renderer:
 * - Maps scrollProgress [0..1] to exact index = Math.floor(scrollProgress * 117) [0..117]
 * - Preserves original 1920x1080 proportions without stretching or cropping food
 * - Preloads essential frames first (with loader callback), then caches remaining frames in batches
 * - Renders via requestAnimationFrame with consistent optical contrast/clarity and zero frame flicker
 */
const FoodCanvasSequence = forwardRef(function FoodCanvasSequence(
  { onPreloadProgress, onEssentialsReady, onFrameChange, onError, reducedMotion = false },
  ref
) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    urls: Array.from({ length: FRAME_COUNT }, (_, i) => buildFrameUrl(i)),
    scrollProgress: reducedMotion ? 1 : 0,
    lastDrawnKey: '',
    lastReportedFrame: -1,
    rafId: 0,
    dirty: false,
    destroyed: false,
  });

  const renderFrame = () => {
    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || st.destroyed) return;

    const targetIndex = getFrameIndexFromProgress(st.scrollProgress);
    const resolved = getNearestCachedImage(targetIndex);

    if (st.lastReportedFrame !== targetIndex) {
      st.lastReportedFrame = targetIndex;
      if (typeof onFrameChange === 'function') {
        onFrameChange(targetIndex);
      }
    }

    if (!resolved) return;
    const { img, actualIndex } = resolved;

    const isMobileViewport = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobileViewport ? 1.5 : 2);
    const cssWidth = Math.max(1, canvas.clientWidth);
    const cssHeight = Math.max(1, canvas.clientHeight);
    const cw = Math.round(cssWidth * dpr);
    const ch = Math.round(cssHeight * dpr);

    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const drawKey = `${actualIndex}:${cw}x${ch}`;
    if (st.lastDrawnKey === drawKey && !st.dirty) return;
    st.lastDrawnKey = drawKey;
    st.dirty = false;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cw, ch);

    // Maintain exact 1920x1080 proportions carefully (object-fit: contain without food cropping)
    const imgW = img.naturalWidth || SEQUENCE_CONFIG.width;
    const imgH = img.naturalHeight || SEQUENCE_CONFIG.height;
    const scale = Math.min(cw / imgW, ch / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const drawX = (cw - drawW) * 0.5;

    // On tall portrait mobile screens, sit cleanly below the top Glassmorphism panel
    const isPortrait = ch > cw * 1.15;
    const drawY = isPortrait
      ? Math.max(ch * 0.36, (ch - drawH) * 0.62)
      : (ch - drawH) * 0.5;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if ('filter' in ctx) {
      // Uniform subtle optical polish applied consistently across all 118 frames (zero flicker)
      ctx.filter = 'contrast(1.04) saturate(1.05) brightness(1.02)';
    }
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    ctx.restore();

    // Soft studio perimeter feather blending all 16:9 borders seamlessly under navy lighten mix-blend
    const edgePad = Math.max(10, drawH * 0.06);
    const sidePad = Math.max(10, drawW * 0.05);
    const topBlend = ctx.createLinearGradient(0, drawY, 0, drawY + edgePad);
    topBlend.addColorStop(0, '#000000');
    topBlend.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topBlend;
    ctx.fillRect(drawX - 1, drawY - 1, drawW + 2, edgePad + 2);

    const botBlend = ctx.createLinearGradient(0, drawY + drawH, 0, drawY + drawH - edgePad);
    botBlend.addColorStop(0, '#000000');
    botBlend.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = botBlend;
    ctx.fillRect(drawX - 1, drawY + drawH - edgePad - 1, drawW + 2, edgePad + 2);

    const leftBlend = ctx.createLinearGradient(drawX, 0, drawX + sidePad, 0);
    leftBlend.addColorStop(0, '#000000');
    leftBlend.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leftBlend;
    ctx.fillRect(drawX - 1, drawY - 1, sidePad + 2, drawH + 2);

    const rightBlend = ctx.createLinearGradient(drawX + drawW, 0, drawX + drawW - sidePad, 0);
    rightBlend.addColorStop(0, '#000000');
    rightBlend.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rightBlend;
    ctx.fillRect(drawX + drawW - sidePad - 1, drawY - 1, sidePad + 2, drawH + 2);

    // Soft subtle corner gradient at bottom-right perimeter so hard corner contrasts melt cleanly
    const cornerR = Math.max(28, drawW * 0.075);
    const cornerX = drawX + drawW * 0.918;
    const cornerY = drawY + drawH * 0.855;
    const cornerGrad = ctx.createRadialGradient(cornerX, cornerY, cornerR * 0.1, cornerX, cornerY, cornerR);
    cornerGrad.addColorStop(0, 'rgba(0,0,0,0.92)');
    cornerGrad.addColorStop(0.55, 'rgba(0,0,0,0.45)');
    cornerGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cornerGrad;
    ctx.fillRect(cornerX - cornerR, cornerY - cornerR, cornerR * 2, cornerR * 2);
  };

  useImperativeHandle(
    ref,
    () => ({
      setScrollProgress(progress) {
        const st = stateRef.current;
        st.scrollProgress = Math.max(0, Math.min(1, progress));
        if (!st.rafId && !st.destroyed) {
          st.rafId = window.requestAnimationFrame(() => {
            st.rafId = 0;
            renderFrame();
          });
        }
      },
      resize() {
        const st = stateRef.current;
        st.dirty = true;
        if (!st.rafId && !st.destroyed) {
          st.rafId = window.requestAnimationFrame(() => {
            st.rafId = 0;
            renderFrame();
          });
        }
      },
    }),
    []
  );

  useEffect(() => {
    const st = stateRef.current;
    st.destroyed = false;

    async function preloadAllFrames() {
      try {
        // Optional manifest validation preserving exact 118 original names without hard failure if offline
        try {
          const res = await fetch(SEQUENCE_CONFIG.manifestUrl, { cache: 'force-cache' });
          if (res.ok) {
            const manifest = await res.json();
            if (Array.isArray(manifest.frames) && manifest.frames.length === FRAME_COUNT) {
              const base = (manifest.basePath || SEQUENCE_CONFIG.basePath).replace(/\/+$/, '');
              st.urls = manifest.frames.map((name) => `${base}/${name}`);
            }
          }
        } catch {
          // Continue cleanly with exact deterministic ezgif-frame-001..118 URLs
        }

        if (st.destroyed) return;

        // Build essential anchor list: Frame 001 (index 0), Frame 118 (index 117), and strided keyframes
        const essentialSet = new Set([0, FRAME_COUNT - 1]);
        for (let i = 0; i < FRAME_COUNT; i += SEQUENCE_CONFIG.essentialStride) {
          essentialSet.add(i);
        }
        const essentialIndices = Array.from(essentialSet);

        let completedCount = frameCache.filter(Boolean).length;
        const isMobile = window.innerWidth < 768;
        const batchSize = isMobile
          ? SEQUENCE_CONFIG.mobileBatchSize
          : SEQUENCE_CONFIG.desktopBatchSize;

        // Stage A: Preload essential keyframes cleanly so Frame 001 & scrub anchors are ready immediately
        for (let i = 0; i < essentialIndices.length; i += batchSize) {
          if (st.destroyed) return;
          const slice = essentialIndices.slice(i, i + batchSize);
          await Promise.all(
            slice.map(async (idx) => {
              await loadAndDecodeFrame(idx, st.urls[idx]);
              completedCount = frameCache.filter(Boolean).length;
              if (!st.destroyed && typeof onPreloadProgress === 'function') {
                onPreloadProgress({
                  loaded: completedCount,
                  essentialLoaded: Math.min(essentialIndices.length, i + slice.length),
                  essentialTotal: essentialIndices.length,
                  total: FRAME_COUNT,
                });
              }
            })
          );
        }

        if (st.destroyed) return;

        // Render Frame 001 (or Frame 118 in reduced-motion mode) cleanly & dismiss loading indicator
        st.dirty = true;
        renderFrame();
        if (typeof onEssentialsReady === 'function') {
          onEssentialsReady();
        }

        // Stage B: Progressively cache remaining frames in background micro-batches without blocking scroll
        const remaining = [];
        for (let i = 0; i < FRAME_COUNT; i += 1) {
          if (!essentialSet.has(i)) remaining.push(i);
        }

        for (let i = 0; i < remaining.length; i += batchSize) {
          if (st.destroyed) return;
          const slice = remaining.slice(i, i + batchSize);
          await Promise.all(slice.map((idx) => loadAndDecodeFrame(idx, st.urls[idx])));

          if (!st.destroyed) {
            const targetIdx = getFrameIndexFromProgress(st.scrollProgress);
            if (slice.includes(targetIdx)) {
              st.dirty = true;
              if (!st.rafId) {
                st.rafId = window.requestAnimationFrame(() => {
                  st.rafId = 0;
                  renderFrame();
                });
              }
            }
            if (typeof onPreloadProgress === 'function') {
              onPreloadProgress({
                loaded: frameCache.filter(Boolean).length,
                essentialLoaded: essentialIndices.length,
                essentialTotal: essentialIndices.length,
                total: FRAME_COUNT,
              });
            }
          }

          // Yield briefly between batches on mobile to keep touch scrolling responsive
          if (isMobile) {
            await new Promise((r) => window.setTimeout(r, 12));
          }
        }
      } catch (err) {
        if (!st.destroyed && typeof onError === 'function') {
          onError(err);
        }
      }
    }

    preloadAllFrames();

    const handleResize = () => {
      st.dirty = true;
      renderFrame();
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    return () => {
      st.destroyed = true;
      if (st.rafId) window.cancelAnimationFrame(st.rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, [onError, onEssentialsReady, onPreloadProgress]);

  return (
    <canvas
      ref={canvasRef}
      className="food-sequence-canvas"
      aria-label="ALTHAF FOOD COURT 118-frame scroll food transformation"
    />
  );
});

export default FoodCanvasSequence;
