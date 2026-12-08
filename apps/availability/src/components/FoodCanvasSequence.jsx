import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  buildFrameUrl,
  FRAME_COUNT,
  MAX_FRAME_INDEX,
  selectSequenceProfile,
  SEQUENCE_PROFILES,
  supportsWebP,
} from '../data/foodProduct';

// Separate profile caches so Desktop (16:9 4K) and Mobile Portrait (9:16) never pollute or double-load each other
function createProfileBucket() {
  return {
    blobs: new Map(), // index -> Blob (bounded on mobile, full on desktop for instant reverse scrub)
    fetchPromises: new Map(),
    decoded: new Map(), // index -> { source, width, height, pinned }
    decodePromises: new Map(),
    urls: null,
  };
}

const profileBuckets = {
  desktop: createProfileBucket(),
  mobile: createProfileBucket(),
};

function isUsableSource(entry) {
  if (!entry || !entry.source) return false;
  if (typeof ImageBitmap !== 'undefined' && entry.source instanceof ImageBitmap) {
    return entry.source.width > 0 && entry.source.height > 0;
  }
  return Boolean(entry.source.complete && entry.source.naturalWidth > 0);
}

function getSourceDims(source, fallbackProfile) {
  if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
    return { w: source.width, h: source.height };
  }
  return {
    w: source.naturalWidth || fallbackProfile.width,
    h: source.naturalHeight || fallbackProfile.height,
  };
}

function evictOverflowBitmaps(bucket, maxDecoded, focusIndex) {
  if (bucket.decoded.size <= maxDecoded) return;
  const candidates = [];
  for (const [idx, entry] of bucket.decoded.entries()) {
    if (!entry.pinned && Math.abs(idx - focusIndex) > 1) {
      candidates.push({ idx, dist: Math.abs(idx - focusIndex), entry });
    }
  }
  candidates.sort((a, b) => b.dist - a.dist);
  while (bucket.decoded.size > maxDecoded && candidates.length > 0) {
    const victim = candidates.shift();
    bucket.decoded.delete(victim.idx);
    if (
      typeof ImageBitmap !== 'undefined' &&
      victim.entry.source instanceof ImageBitmap &&
      typeof victim.entry.source.close === 'function'
    ) {
      victim.entry.source.close();
    }
  }
}

function evictOverflowBlobs(bucket, maxBlobs, focusIndex) {
  if (bucket.blobs.size <= maxBlobs) return;
  const keys = Array.from(bucket.blobs.keys()).sort(
    (a, b) => Math.abs(b - focusIndex) - Math.abs(a - focusIndex)
  );
  while (bucket.blobs.size > maxBlobs && keys.length > 0) {
    const victimIdx = keys.shift();
    if (Math.abs(victimIdx - focusIndex) <= 2) break;
    bucket.blobs.delete(victimIdx);
  }
}

async function fetchFrameBlob(bucket, index, url, { maxBlobs = 118, focusIndex = index, signal } = {}) {
  const existing = bucket.blobs.get(index);
  if (existing) {
    bucket.blobs.delete(index);
    bucket.blobs.set(index, existing);
    return existing;
  }
  if (bucket.fetchPromises.has(index)) {
    return bucket.fetchPromises.get(index);
  }

  const job = fetch(url, { cache: 'force-cache', signal })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      bucket.blobs.set(index, blob);
      if (maxBlobs < FRAME_COUNT) {
        evictOverflowBlobs(bucket, maxBlobs, focusIndex);
      }
      return blob;
    })
    .catch(() => null)
    .finally(() => {
      bucket.fetchPromises.delete(index);
    });

  bucket.fetchPromises.set(index, job);
  return job;
}

function computeDecodeTarget(profile, viewportCW, viewportCH) {
  const aspect = profile.width / profile.height;
  let targetW;
  let targetH;

  if (profile.key === 'mobile') {
    // Cap decoded portrait GPU bitmap size cleanly for mobile memory efficiency while staying razor sharp on Retina
    targetW = Math.min(profile.width, Math.max(780, Math.min(1080, viewportCW)));
    targetH = Math.round(targetW / aspect);
  } else {
    // Desktop: match backing pixels cleanly up to full 3840x2160 4K
    const fitW = Math.min(profile.width, Math.max(viewportCW, Math.round(viewportCH * aspect)));
    targetW = Math.max(1440, fitW);
    targetH = Math.round(targetW / aspect);
  }

  return { targetW, targetH };
}

async function loadAndDecodeFrame(
  bucket,
  profile,
  index,
  url,
  { pinned = false, targetW, targetH, maxDecoded = 44, maxBlobs = 118, focusIndex = index, signal } = {}
) {
  const existing = bucket.decoded.get(index);
  if (isUsableSource(existing) && existing.width >= targetW - 48) {
    if (pinned) existing.pinned = true;
    bucket.decoded.delete(index);
    bucket.decoded.set(index, existing);
    return existing.source;
  }

  if (bucket.decodePromises.has(index)) {
    return bucket.decodePromises.get(index);
  }

  const job = (async () => {
    try {
      if (signal?.aborted) return null;

      if (typeof window !== 'undefined' && typeof window.createImageBitmap === 'function') {
        const blob = await fetchFrameBlob(bucket, index, url, { maxBlobs, focusIndex, signal });
        if (blob && !signal?.aborted) {
          const needsResize = targetW < profile.width;
          const opts = needsResize
            ? { resizeWidth: targetW, resizeHeight: targetH, resizeQuality: 'high' }
            : undefined;
          const bitmap = opts
            ? await window.createImageBitmap(blob, opts)
            : await window.createImageBitmap(blob);

          if (signal?.aborted) {
            if (typeof bitmap.close === 'function') bitmap.close();
            return null;
          }

          const prev = bucket.decoded.get(index);
          if (
            prev &&
            prev.source instanceof ImageBitmap &&
            typeof prev.source.close === 'function'
          ) {
            prev.source.close();
          }

          bucket.decoded.set(index, {
            source: bitmap,
            width: bitmap.width,
            height: bitmap.height,
            pinned: Boolean(pinned || prev?.pinned),
          });
          evictOverflowBitmaps(bucket, maxDecoded, focusIndex);
          return bitmap;
        }
      }

      if (signal?.aborted) return null;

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

      if (img && !signal?.aborted) {
        bucket.decoded.set(index, {
          source: img,
          width: img.naturalWidth || profile.width,
          height: img.naturalHeight || profile.height,
          pinned: Boolean(pinned),
        });
        evictOverflowBitmaps(bucket, maxDecoded, focusIndex);
      }
      return img;
    } finally {
      bucket.decodePromises.delete(index);
    }
  })();

  bucket.decodePromises.set(index, job);
  return job;
}

function getExactOrNearestSource(bucket, targetIndex) {
  const direct = bucket.decoded.get(targetIndex);
  if (isUsableSource(direct)) {
    return { source: direct.source, actualIndex: targetIndex, isExact: true };
  }
  for (let offset = 1; offset < FRAME_COUNT; offset += 1) {
    const down = targetIndex - offset;
    const up = targetIndex + offset;
    const downEntry = down >= 0 ? bucket.decoded.get(down) : null;
    if (isUsableSource(downEntry)) {
      return { source: downEntry.source, actualIndex: down, isExact: false };
    }
    const upEntry = up < FRAME_COUNT ? bucket.decoded.get(up) : null;
    if (isUsableSource(upEntry)) {
      return { source: upEntry.source, actualIndex: up, isExact: false };
    }
  }
  return null;
}

/**
 * Responsive Cinematic 118-Frame Scroll Canvas Renderer:
 * - Auto-selects Landscape (3840x2160 WebP) on Desktop/Laptop/Landscape vs Portrait (2160x3840 WebP) on Mobile/Portrait Tablet
 * - Smooth single-RAF delta-time exponential interpolation + sub-frame dual-frame blending (zero stuttering or sudden jumps)
 * - Orientation changes switch asset sequences cleanly while maintaining exact animation progress
 * - Bounded LRU ImageBitmap cache with native resize decode & .close() memory reclamation
 */
const FoodCanvasSequence = forwardRef(function FoodCanvasSequence(
  { onPreloadProgress, onEssentialsReady, onError, reducedMotion = false },
  ref
) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    profile:
      typeof window !== 'undefined'
        ? selectSequenceProfile(window.innerWidth, window.innerHeight)
        : SEQUENCE_PROFILES.desktop,
    useWebP: supportsWebP(),
    targetProgress: reducedMotion ? 1 : 0,
    smoothProgress: reducedMotion ? 1 : 0,
    lastTickTime: 0,
    lastDrawnSignature: '',
    rafId: 0,
    dirty: false,
    destroyed: false,
    activeController: null,
    targetW: 1920,
    targetH: 1080,
    maxDecoded: 44,
    maxBlobs: 118,
  });

  const drawFrameAtProgress = (progress) => {
    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || st.destroyed) return;

    const profile = st.profile;
    const bucket = profileBuckets[profile.key];
    const urls =
      bucket.urls ||
      Array.from({ length: FRAME_COUNT }, (_, i) => buildFrameUrl(i, profile, st.useWebP));

    const clamped = progress >= 0.996 ? 1 : Math.max(0, Math.min(1, progress));
    const exactFrame = clamped * MAX_FRAME_INDEX;
    const idxA = Math.max(0, Math.min(MAX_FRAME_INDEX, Math.floor(exactFrame)));
    const idxB = Math.min(MAX_FRAME_INDEX, idxA + 1);
    const blend = idxB > idxA ? exactFrame - idxA : 0;

    // Prioritize exact & next frame immediately if missing from active LRU window
    for (const reqIdx of blend > 0.02 && idxB !== idxA ? [idxA, idxB] : [idxA]) {
      const entry = bucket.decoded.get(reqIdx);
      if (!isUsableSource(entry)) {
        loadAndDecodeFrame(bucket, profile, reqIdx, urls[reqIdx], {
          targetW: st.targetW,
          targetH: st.targetH,
          maxDecoded: st.maxDecoded,
          maxBlobs: st.maxBlobs,
          focusIndex: idxA,
          signal: st.activeController?.signal,
        }).then((src) => {
          if (src && !st.destroyed) {
            st.dirty = true;
            ensureTicker();
          }
        });
      }
    }

    let resolvedA = getExactOrNearestSource(bucket, idxA);
    let drawProfile = profile;
    // During an orientation flip before first frame of new profile decodes, keep showing previous profile seamlessly (0 blank frame!)
    if (!resolvedA) {
      const altProfile =
        profile.key === 'mobile' ? SEQUENCE_PROFILES.desktop : SEQUENCE_PROFILES.mobile;
      const altResolved = getExactOrNearestSource(profileBuckets[altProfile.key], idxA);
      if (altResolved) {
        resolvedA = altResolved;
        drawProfile = altProfile;
      } else {
        return;
      }
    }

    const exactBEntry =
      drawProfile.key === profile.key && resolvedA.isExact && idxB > idxA && blend > 0.02
        ? bucket.decoded.get(idxB)
        : null;
    const hasBlend = isUsableSource(exactBEntry);

    const isMobileViewport = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobileViewport ? 2 : 2);
    const cssWidth = Math.max(1, canvas.clientWidth);
    const cssHeight = Math.max(1, canvas.clientHeight);
    const cw = Math.round(cssWidth * dpr);
    const ch = Math.round(cssHeight * dpr);

    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const desired = computeDecodeTarget(profile, cw, ch);
    st.targetW = desired.targetW;
    st.targetH = desired.targetH;
    st.maxDecoded = profile.key === 'mobile' || isMobileViewport ? 28 : 46;
    st.maxBlobs = profile.key === 'mobile' || isMobileViewport ? 42 : FRAME_COUNT;

    const blendQuant = hasBlend ? Math.round(blend * 30) : 0;
    const sig = `${drawProfile.key}:${resolvedA.actualIndex}:${hasBlend ? idxB : -1}:${blendQuant}:${cw}x${ch}`;
    if (st.lastDrawnSignature === sig && !st.dirty) return;
    st.lastDrawnSignature = sig;
    st.dirty = false;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cw, ch);

    const dims = getSourceDims(resolvedA.source, drawProfile);
    const imgW = dims.w;
    const imgH = dims.h;

    const isPortraitCanvas = ch > cw * 1.05;
    const isPortraitImage = imgH > imgW;

    let drawW;
    let drawH;
    let drawX;
    let drawY;

    if (isPortraitCanvas && isPortraitImage) {
      // Dedicated 9:16 mobile portrait asset: fill full width & span below the compact 52px header
      const headerSafeTop = Math.round(48 * dpr);
      const availH = Math.max(1, ch - headerSafeTop);
      const scale = Math.min(cw / imgW, availH / imgH);
      drawW = imgW * scale;
      drawH = imgH * scale;
      drawX = (cw - drawW) * 0.5;
      drawY = headerSafeTop + (availH - drawH) * 0.45;
    } else if (isPortraitCanvas) {
      // Fallback if displaying landscape asset momentarily during orientation switch
      const scale = Math.min(cw / imgW, ch / imgH);
      drawW = imgW * scale;
      drawH = imgH * scale;
      drawX = (cw - drawW) * 0.5;
      drawY = Math.max(ch * 0.28, (ch - drawH) * 0.58);
    } else {
      const scale = Math.min(cw / imgW, ch / imgH);
      drawW = imgW * scale;
      drawH = imgH * scale;
      drawX = (cw - drawW) * 0.5;
      drawY = (ch - drawH) * 0.5;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 1;
    ctx.drawImage(resolvedA.source, drawX, drawY, drawW, drawH);

    // Smooth optical sub-frame cross-blend eliminates micro-step stutter across both slow scrolls and 120Hz displays
    if (hasBlend) {
      ctx.save();
      ctx.globalAlpha = blend;
      ctx.drawImage(exactBEntry.source, drawX, drawY, drawW, drawH);
      ctx.restore();
    }
  };

  const prewarmNearbyFrames = (centerIdx) => {
    const st = stateRef.current;
    const profile = st.profile;
    const bucket = profileBuckets[profile.key];
    const urls =
      bucket.urls ||
      Array.from({ length: FRAME_COUNT }, (_, i) => buildFrameUrl(i, profile, st.useWebP));
    const sig = st.activeController?.signal;

    for (const offset of [-3, -2, -1, 1, 2, 3, 4]) {
      const idx = centerIdx + offset;
      if (idx >= 0 && idx < FRAME_COUNT) {
        const entry = bucket.decoded.get(idx);
        if (!isUsableSource(entry)) {
          loadAndDecodeFrame(bucket, profile, idx, urls[idx], {
            targetW: st.targetW,
            targetH: st.targetH,
            maxDecoded: st.maxDecoded,
            maxBlobs: st.maxBlobs,
            focusIndex: centerIdx,
            signal: sig,
          });
        }
      }
    }
  };

  const tick = (now) => {
    const st = stateRef.current;
    st.rafId = 0;
    if (st.destroyed) return;

    const dt = st.lastTickTime ? Math.min(0.12, Math.max(0.004, (now - st.lastTickTime) / 1000)) : 0.016;
    st.lastTickTime = now;

    const diff = st.targetProgress - st.smoothProgress;
    if (Math.abs(diff) <= 0.00025) {
      st.smoothProgress = st.targetProgress;
    } else {
      // Responsive frame-rate-independent damping (~41ms tau) for instant response & smooth scrub
      const alpha = 1 - Math.exp(-24 * dt);
      st.smoothProgress += diff * alpha;
    }

    drawFrameAtProgress(st.smoothProgress);

    if (Math.abs(st.targetProgress - st.smoothProgress) > 0.00025 || st.dirty) {
      st.rafId = window.requestAnimationFrame(tick);
    } else {
      st.lastTickTime = 0;
    }
  };

  const ensureTicker = () => {
    const st = stateRef.current;
    if (!st.rafId && !st.destroyed) {
      st.rafId = window.requestAnimationFrame(tick);
    }
  };

  const startProfilePipeline = async (nextProfile, isInitialMount = false) => {
    const st = stateRef.current;
    if (st.activeController) {
      st.activeController.abort();
    }
    const controller = new AbortController();
    st.activeController = controller;
    st.profile = nextProfile;

    const bucket = profileBuckets[nextProfile.key];
    const isMobileViewport = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round((canvasRef.current?.clientWidth || window.innerWidth) * dpr));
    const ch = Math.max(1, Math.round((canvasRef.current?.clientHeight || window.innerHeight) * dpr));
    const desired = computeDecodeTarget(nextProfile, cw, ch);

    st.targetW = desired.targetW;
    st.targetH = desired.targetH;
    st.maxDecoded = nextProfile.key === 'mobile' || isMobileViewport ? 28 : 46;
    st.maxBlobs = nextProfile.key === 'mobile' || isMobileViewport ? 42 : FRAME_COUNT;

    try {
      if (!bucket.urls) {
        let urls = Array.from({ length: FRAME_COUNT }, (_, i) =>
          buildFrameUrl(i, nextProfile, st.useWebP)
        );
        if (st.useWebP) {
          try {
            const res = await fetch(nextProfile.manifestUrl, {
              cache: 'force-cache',
              signal: controller.signal,
            });
            if (res.ok) {
              const manifest = await res.json();
              if (Array.isArray(manifest.frames) && manifest.frames.length === FRAME_COUNT) {
                const base = (manifest.basePath || nextProfile.basePath).replace(/\/+$/, '');
                urls = manifest.frames.map((name) => `${base}/${name}`);
              }
            }
          } catch {
            // Retain deterministic fallback URL list
          }
        }
        bucket.urls = urls;
      }

      if (controller.signal.aborted || st.destroyed) return;
      const urls = bucket.urls;

      const currentIdx = Math.max(
        0,
        Math.min(MAX_FRAME_INDEX, Math.round(st.smoothProgress * MAX_FRAME_INDEX))
      );

      // Build priority essentials: current active frame first, then 0, 117, and strided anchors
      const essentialSet = new Set([currentIdx, 0, FRAME_COUNT - 1]);
      for (let i = 0; i < FRAME_COUNT; i += nextProfile.essentialStride) {
        essentialSet.add(i);
      }
      const essentialIndices = Array.from(essentialSet);

      const batchSize =
        nextProfile.key === 'mobile' || isMobileViewport
          ? nextProfile.mobileBatchSize
          : nextProfile.desktopBatchSize;

      // 1. Decode current anchor frame immediately for instant first paint / seamless orientation flip
      await loadAndDecodeFrame(bucket, nextProfile, currentIdx, urls[currentIdx], {
        pinned: true,
        targetW: st.targetW,
        targetH: st.targetH,
        maxDecoded: st.maxDecoded,
        maxBlobs: st.maxBlobs,
        focusIndex: currentIdx,
        signal: controller.signal,
      });

      if (controller.signal.aborted || st.destroyed) return;

      st.dirty = true;
      drawFrameAtProgress(st.smoothProgress);

      let essentialCompleted = 1;
      if (isInitialMount && typeof onPreloadProgress === 'function') {
        onPreloadProgress({
          loaded: bucket.decoded.size,
          essentialLoaded: essentialCompleted,
          essentialTotal: essentialIndices.length,
          total: FRAME_COUNT,
        });
      }

      // 2. Decode remaining keyframe anchors (plus immediate neighbors of currentIdx)
      const restEssentials = essentialIndices.filter((idx) => idx !== currentIdx);
      for (let i = 0; i < restEssentials.length; i += batchSize) {
        if (controller.signal.aborted || st.destroyed) return;
        const slice = restEssentials.slice(i, i + batchSize);
        await Promise.all(
          slice.map(async (idx) => {
            await loadAndDecodeFrame(bucket, nextProfile, idx, urls[idx], {
              pinned: true,
              targetW: st.targetW,
              targetH: st.targetH,
              maxDecoded: st.maxDecoded,
              maxBlobs: st.maxBlobs,
              focusIndex: currentIdx,
              signal: controller.signal,
            });
            essentialCompleted += 1;
            if (isInitialMount && !controller.signal.aborted && typeof onPreloadProgress === 'function') {
              onPreloadProgress({
                loaded: bucket.decoded.size,
                essentialLoaded: essentialCompleted,
                essentialTotal: essentialIndices.length,
                total: FRAME_COUNT,
              });
            }
          })
        );
      }

      if (controller.signal.aborted || st.destroyed) return;

      st.dirty = true;
      drawFrameAtProgress(st.smoothProgress);
      if (isInitialMount && typeof onEssentialsReady === 'function') {
        onEssentialsReady();
      }

      // 3. Stream remaining frames sorted outward by distance from current scroll position (even stride first for crisp scrub)
      const remainingEven = [];
      const remainingOdd = [];
      for (let i = 0; i < FRAME_COUNT; i += 1) {
        if (!essentialSet.has(i)) {
          if (i % 2 === 0) remainingEven.push(i);
          else remainingOdd.push(i);
        }
      }
      remainingEven.sort((a, b) => Math.abs(a - currentIdx) - Math.abs(b - currentIdx));
      remainingOdd.sort((a, b) => Math.abs(a - currentIdx) - Math.abs(b - currentIdx));
      const remaining = [...remainingEven, ...remainingOdd];

      let prefetched = essentialIndices.length;
      for (let i = 0; i < remaining.length; i += batchSize) {
        if (controller.signal.aborted || st.destroyed) return;
        const slice = remaining.slice(i, i + batchSize);
        const activeIdx = Math.round(st.smoothProgress * MAX_FRAME_INDEX);

        await Promise.all(
          slice.map(async (idx) => {
            const dist = Math.abs(idx - activeIdx);
            if (dist <= (nextProfile.key === 'mobile' ? 10 : 16)) {
              await loadAndDecodeFrame(bucket, nextProfile, idx, urls[idx], {
                pinned: false,
                targetW: st.targetW,
                targetH: st.targetH,
                maxDecoded: st.maxDecoded,
                maxBlobs: st.maxBlobs,
                focusIndex: activeIdx,
                signal: controller.signal,
              });
            } else {
              await fetchFrameBlob(bucket, idx, urls[idx], {
                maxBlobs: st.maxBlobs,
                focusIndex: activeIdx,
                signal: controller.signal,
              });
            }
            prefetched += 1;
          })
        );

        if (!controller.signal.aborted && !st.destroyed) {
          const activeNow = Math.floor(st.smoothProgress * MAX_FRAME_INDEX);
          if (slice.includes(activeNow) || slice.includes(activeNow + 1)) {
            st.dirty = true;
            ensureTicker();
          }
          if (typeof onPreloadProgress === 'function') {
            onPreloadProgress({
              loaded: Math.min(FRAME_COUNT, prefetched),
              essentialLoaded: essentialIndices.length,
              essentialTotal: essentialIndices.length,
              total: FRAME_COUNT,
            });
          }
        }

        if (isMobileViewport) {
          await new Promise((r) => window.setTimeout(r, 8));
        }
      }
    } catch (err) {
      if (!controller.signal.aborted && !st.destroyed && isInitialMount && typeof onError === 'function') {
        onError(err);
      }
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      setScrollProgress(progress) {
        const st = stateRef.current;
        st.targetProgress = Math.max(0, Math.min(1, progress));
        const targetIdx = Math.round(st.targetProgress * MAX_FRAME_INDEX);
        prewarmNearbyFrames(targetIdx);
        ensureTicker();
      },
      resize() {
        const st = stateRef.current;
        const nextProfile = selectSequenceProfile(window.innerWidth, window.innerHeight);
        if (nextProfile.key !== st.profile.key) {
          startProfilePipeline(nextProfile, false);
        } else {
          st.dirty = true;
          ensureTicker();
        }
      },
    }),
    []
  );

  useEffect(() => {
    const st = stateRef.current;
    st.destroyed = false;

    const initialProfile = selectSequenceProfile(window.innerWidth, window.innerHeight);
    startProfilePipeline(initialProfile, true);

    const handleResize = () => {
      const nextProfile = selectSequenceProfile(window.innerWidth, window.innerHeight);
      if (nextProfile.key !== st.profile.key) {
        startProfilePipeline(nextProfile, false);
      } else {
        st.dirty = true;
        ensureTicker();
      }
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    return () => {
      st.destroyed = true;
      if (st.activeController) st.activeController.abort();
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
