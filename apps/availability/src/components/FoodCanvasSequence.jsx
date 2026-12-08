import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  buildFrameUrl,
  FRAME_COUNT,
  getFrameIndexFromProgress,
  SEQUENCE_CONFIG,
} from '../data/foodProduct';

// Persistent compressed Blob cache & LRU-bounded decoded ImageBitmap/Image cache
// Prevents 118 x 4K uncompressed bitmaps (~3.9 GB) from exhausting tab/mobile RAM
const blobCache = new Array(FRAME_COUNT).fill(null);
const fetchPromises = new Array(FRAME_COUNT).fill(null);
const decodedMap = new Map(); // index -> { source, width, height, pinned }
const decodePromises = new Map();

function isUsableSource(entry) {
  if (!entry || !entry.source) return false;
  if (typeof ImageBitmap !== 'undefined' && entry.source instanceof ImageBitmap) {
    return entry.source.width > 0 && entry.source.height > 0;
  }
  return Boolean(entry.source.complete && entry.source.naturalWidth > 0);
}

function getSourceDims(source) {
  if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
    return { w: source.width, h: source.height };
  }
  return {
    w: source.naturalWidth || SEQUENCE_CONFIG.width,
    h: source.naturalHeight || SEQUENCE_CONFIG.height,
  };
}

function evictOverflowBitmaps(maxDecoded, focusIndex) {
  if (decodedMap.size <= maxDecoded) return;
  const candidates = [];
  for (const [idx, entry] of decodedMap.entries()) {
    if (!entry.pinned && idx !== focusIndex) {
      candidates.push({ idx, dist: Math.abs(idx - focusIndex), entry });
    }
  }
  // Evict frames furthest from active scroll frame first
  candidates.sort((a, b) => b.dist - a.dist);
  while (decodedMap.size > maxDecoded && candidates.length > 0) {
    const victim = candidates.shift();
    decodedMap.delete(victim.idx);
    if (
      typeof ImageBitmap !== 'undefined' &&
      victim.entry.source instanceof ImageBitmap &&
      typeof victim.entry.source.close === 'function'
    ) {
      victim.entry.source.close();
    }
  }
}

async function fetchFrameBlob(index, url) {
  if (blobCache[index]) return blobCache[index];
  if (fetchPromises[index]) return fetchPromises[index];

  fetchPromises[index] = fetch(url, { cache: 'force-cache' })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      // Keep compressed blob references only on desktop; mobile relies cleanly on HTTP disk cache
      if (typeof window !== 'undefined' && window.innerWidth >= 768) {
        blobCache[index] = blob;
      }
      fetchPromises[index] = null;
      return blob;
    })
    .catch(() => {
      fetchPromises[index] = null;
      return null;
    });

  return fetchPromises[index];
}

function computeDecodeTarget(viewportW, viewportH) {
  const aspect = SEQUENCE_CONFIG.width / SEQUENCE_CONFIG.height;
  // Decode at true canvas backing density (up to full 3840x2160 4K on HiDPI/4K monitors)
  const fitW = Math.min(SEQUENCE_CONFIG.width, Math.max(viewportW, Math.round(viewportH * aspect)));
  const clampedW = Math.max(1280, fitW);
  const clampedH = Math.round(clampedW / aspect);
  return { targetW: clampedW, targetH: clampedH };
}

async function loadAndDecodeFrame(
  index,
  url,
  { pinned = false, targetW = SEQUENCE_CONFIG.width, targetH = SEQUENCE_CONFIG.height, maxDecoded = 40, focusIndex = index } = {}
) {
  const existing = decodedMap.get(index);
  if (isUsableSource(existing) && existing.width >= targetW - 32) {
    if (pinned) existing.pinned = true;
    // Touch LRU order
    decodedMap.delete(index);
    decodedMap.set(index, existing);
    return existing.source;
  }

  if (decodePromises.has(index)) {
    return decodePromises.get(index);
  }

  const job = (async () => {
    try {
      if (typeof window !== 'undefined' && typeof window.createImageBitmap === 'function') {
        const blob = await fetchFrameBlob(index, url);
        if (blob) {
          const opts =
            targetW < SEQUENCE_CONFIG.width
              ? { resizeWidth: targetW, resizeHeight: targetH, resizeQuality: 'high' }
              : undefined;
          const bitmap = opts
            ? await window.createImageBitmap(blob, opts)
            : await window.createImageBitmap(blob);

          const prev = decodedMap.get(index);
          if (
            prev &&
            prev.source instanceof ImageBitmap &&
            typeof prev.source.close === 'function'
          ) {
            prev.source.close();
          }

          decodedMap.set(index, {
            source: bitmap,
            width: bitmap.width,
            height: bitmap.height,
            pinned: Boolean(pinned || prev?.pinned),
          });
          evictOverflowBitmaps(maxDecoded, focusIndex);
          return bitmap;
        }
      }

      // Fallback HTMLImageElement decode path
      const img = await new Promise((resolve) => {
        const el = new Image();
        el.decoding = 'async';
        const done = () => resolve(el);
        el.onload = () => {
          if (typeof el.decode === 'function') {
            el.decode().then(done).catch(done);
          } else {
            done();
          }
        };
        el.onerror = () => resolve(null);
        el.src = url;
      });

      if (img) {
        decodedMap.set(index, {
          source: img,
          width: img.naturalWidth || SEQUENCE_CONFIG.width,
          height: img.naturalHeight || SEQUENCE_CONFIG.height,
          pinned: Boolean(pinned),
        });
        evictOverflowBitmaps(maxDecoded, focusIndex);
      }
      return img;
    } finally {
      decodePromises.delete(index);
    }
  })();

  decodePromises.set(index, job);
  return job;
}

function getNearestCachedSource(targetIndex) {
  const direct = decodedMap.get(targetIndex);
  if (isUsableSource(direct)) {
    return { source: direct.source, actualIndex: targetIndex };
  }
  for (let offset = 1; offset < FRAME_COUNT; offset += 1) {
    const down = targetIndex - offset;
    const up = targetIndex + offset;
    const downEntry = down >= 0 ? decodedMap.get(down) : null;
    if (isUsableSource(downEntry)) {
      return { source: downEntry.source, actualIndex: down };
    }
    const upEntry = up < FRAME_COUNT ? decodedMap.get(up) : null;
    if (isUsableSource(upEntry)) {
      return { source: upEntry.source, actualIndex: up };
    }
  }
  return null;
}

/**
 * High-performance 118-frame 4K (3840x2160) scroll-driven Canvas renderer:
 * - Maps scrollProgress [0..1] to exact index = Math.floor(scrollProgress * 117) [0..117]
 * - Preserves exact 16:9 4K composition on a pure #000000 backdrop with zero color overlay
 * - Uses bounded LRU ImageBitmap windowing + priority anchor caching to keep VRAM/RAM lightweight
 * - Streams crisp 4K frames cleanly during both forward and reverse scroll with zero flicker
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
    targetW: SEQUENCE_CONFIG.width,
    targetH: SEQUENCE_CONFIG.height,
    maxDecoded: 40,
  });

  const renderFrame = () => {
    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || st.destroyed) return;

    const targetIndex = getFrameIndexFromProgress(st.scrollProgress);
    const resolved = getNearestCachedSource(targetIndex);

    if (st.lastReportedFrame !== targetIndex) {
      st.lastReportedFrame = targetIndex;
      if (typeof onFrameChange === 'function') {
        onFrameChange(targetIndex);
      }
    }

    // If the exact active frame was evicted from the LRU window, lazily decode it from cache & redraw
    if (!resolved || resolved.actualIndex !== targetIndex) {
      loadAndDecodeFrame(targetIndex, st.urls[targetIndex], {
        targetW: st.targetW,
        targetH: st.targetH,
        maxDecoded: st.maxDecoded,
        focusIndex: targetIndex,
      }).then((src) => {
        if (src && !st.destroyed && getFrameIndexFromProgress(st.scrollProgress) === targetIndex) {
          st.dirty = true;
          if (!st.rafId) {
            st.rafId = window.requestAnimationFrame(() => {
              st.rafId = 0;
              renderFrame();
            });
          }
        }
      });
    }

    if (!resolved) return;
    const { source, actualIndex } = resolved;

    const isMobileViewport = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobileViewport ? 1.75 : 2);
    const cssWidth = Math.max(1, canvas.clientWidth);
    const cssHeight = Math.max(1, canvas.clientHeight);
    const cw = Math.round(cssWidth * dpr);
    const ch = Math.round(cssHeight * dpr);

    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const desired = computeDecodeTarget(cw, ch);
    st.targetW = desired.targetW;
    st.targetH = desired.targetH;
    st.maxDecoded = isMobileViewport ? 22 : 42;

    const drawKey = `${actualIndex}:${cw}x${ch}`;
    if (st.lastDrawnKey === drawKey && !st.dirty) return;
    st.lastDrawnKey = drawKey;
    st.dirty = false;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    // Pure obsidian #000000 studio surround matching enhanced_4k_frames seamlessly
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cw, ch);

    const dims = getSourceDims(source);
    const imgW = dims.w;
    const imgH = dims.h;
    const scale = Math.min(cw / imgW, ch / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const drawX = (cw - drawW) * 0.5;

    // On tall portrait mobile screens, sit cleanly below the top Brand panel
    const isPortrait = ch > cw * 1.15;
    const drawY = isPortrait
      ? Math.max(ch * 0.36, (ch - drawH) * 0.62)
      : (ch - drawH) * 0.5;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, drawX, drawY, drawW, drawH);
  };

  useImperativeHandle(
    ref,
    () => ({
      setScrollProgress(progress) {
        const st = stateRef.current;
        st.scrollProgress = Math.max(0, Math.min(1, progress));
        const activeIdx = getFrameIndexFromProgress(st.scrollProgress);

        // Pre-warm immediate neighboring frames (+/- 2) for silky scrub forward & reverse
        for (const offset of [-2, -1, 1, 2]) {
          const nIdx = activeIdx + offset;
          if (nIdx >= 0 && nIdx < FRAME_COUNT && !decodedMap.has(nIdx)) {
            loadAndDecodeFrame(nIdx, st.urls[nIdx], {
              targetW: st.targetW,
              targetH: st.targetH,
              maxDecoded: st.maxDecoded,
              focusIndex: activeIdx,
            });
          }
        }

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
          // Continue cleanly with exact deterministic frame-001..118 PNG URLs
        }

        if (st.destroyed) return;

        const isMobile = window.innerWidth < 768;
        const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2);
        const initCW = Math.max(1, Math.round((canvasRef.current?.clientWidth || window.innerWidth) * dpr));
        const initCH = Math.max(1, Math.round((canvasRef.current?.clientHeight || window.innerHeight) * dpr));
        const desired = computeDecodeTarget(initCW, initCH);
        st.targetW = desired.targetW;
        st.targetH = desired.targetH;
        st.maxDecoded = isMobile ? 22 : 42;

        // Stage A: Essential pinned anchors (Frame 001, Frame 118, strided checkpoints)
        const essentialSet = new Set([0, FRAME_COUNT - 1]);
        for (let i = 0; i < FRAME_COUNT; i += SEQUENCE_CONFIG.essentialStride) {
          essentialSet.add(i);
        }
        const essentialIndices = Array.from(essentialSet);

        const batchSize = isMobile
          ? SEQUENCE_CONFIG.mobileBatchSize
          : SEQUENCE_CONFIG.desktopBatchSize;

        let essentialCompleted = 0;
        // Load Frame 001 immediately first so initial paint is instant
        await loadAndDecodeFrame(0, st.urls[0], {
          pinned: true,
          targetW: st.targetW,
          targetH: st.targetH,
          maxDecoded: st.maxDecoded,
          focusIndex: 0,
        });
        essentialCompleted += 1;
        if (!st.destroyed) {
          st.dirty = true;
          renderFrame();
          if (typeof onPreloadProgress === 'function') {
            onPreloadProgress({
              loaded: decodedMap.size,
              essentialLoaded: essentialCompleted,
              essentialTotal: essentialIndices.length,
              total: FRAME_COUNT,
            });
          }
        }

        const restEssentials = essentialIndices.filter((idx) => idx !== 0);
        for (let i = 0; i < restEssentials.length; i += batchSize) {
          if (st.destroyed) return;
          const slice = restEssentials.slice(i, i + batchSize);
          await Promise.all(
            slice.map(async (idx) => {
              await loadAndDecodeFrame(idx, st.urls[idx], {
                pinned: true,
                targetW: st.targetW,
                targetH: st.targetH,
                maxDecoded: st.maxDecoded,
                focusIndex: 0,
              });
              essentialCompleted += 1;
              if (!st.destroyed && typeof onPreloadProgress === 'function') {
                onPreloadProgress({
                  loaded: decodedMap.size,
                  essentialLoaded: essentialCompleted,
                  essentialTotal: essentialIndices.length,
                  total: FRAME_COUNT,
                });
              }
            })
          );
        }

        if (st.destroyed) return;

        st.dirty = true;
        renderFrame();
        if (typeof onEssentialsReady === 'function') {
          onEssentialsReady();
        }

        // Stage B: Progressively cache remaining frames (warm HTTP disk cache + active window)
        // Prioritize even frames first, then odd frames so scroll responsiveness reaches 100% rapidly
        const remainingEven = [];
        const remainingOdd = [];
        for (let i = 0; i < FRAME_COUNT; i += 1) {
          if (!essentialSet.has(i)) {
            if (i % 2 === 0) remainingEven.push(i);
            else remainingOdd.push(i);
          }
        }
        const remaining = [...remainingEven, ...remainingOdd];

        let prefetchedCount = essentialIndices.length;
        for (let i = 0; i < remaining.length; i += batchSize) {
          if (st.destroyed) return;
          const slice = remaining.slice(i, i + batchSize);
          const currentActive = getFrameIndexFromProgress(st.scrollProgress);

          await Promise.all(
            slice.map(async (idx) => {
              // On desktop cache blobs + decode within active radius; always warm browser cache
              const dist = Math.abs(idx - currentActive);
              if (dist <= 20) {
                await loadAndDecodeFrame(idx, st.urls[idx], {
                  pinned: false,
                  targetW: st.targetW,
                  targetH: st.targetH,
                  maxDecoded: st.maxDecoded,
                  focusIndex: currentActive,
                });
              } else {
                await fetchFrameBlob(idx, st.urls[idx]);
              }
              prefetchedCount += 1;
            })
          );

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
                loaded: Math.min(FRAME_COUNT, prefetchedCount),
                essentialLoaded: essentialIndices.length,
                essentialTotal: essentialIndices.length,
                total: FRAME_COUNT,
              });
            }
          }

          if (isMobile) {
            await new Promise((r) => window.setTimeout(r, 15));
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
      aria-label="ALTHAF FOOD COURT 118-frame 4K scroll food transformation"
    />
  );
});

export default FoodCanvasSequence;
