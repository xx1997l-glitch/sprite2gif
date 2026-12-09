/**
 * Sprite2GIF 核心应用逻辑
 * 支持智能网格识别、自由连通区域框选、手动行列切分、纯色抠图、实时预览与 GIF/WebM 导出
 */
(() => {
  // DOM 元素引用
  const els = {
    appModeTabs: document.getElementById('appModeTabs'),
    spriteTopActions: document.getElementById('spriteTopActions'),
    splitTopActions: document.getElementById('splitTopActions'),
    spriteView: document.getElementById('spriteView'),
    splitView: document.getElementById('splitView'),

    fileInput: document.getElementById('fileInput'),
    exportGifBtn: document.getElementById('exportGifBtn'),
    exportWebmBtn: document.getElementById('exportWebmBtn'),
    dropZone: document.getElementById('dropZone'),
    emptyHint: document.getElementById('emptyHint'),
    sheetCanvas: document.getElementById('sheetCanvas'),
    imageMetaBadge: document.getElementById('imageMetaBadge'),
    showBoxesToggle: document.getElementById('showBoxesToggle'),
    redetectBtn: document.getElementById('redetectBtn'),

    timelineStrip: document.getElementById('timelineStrip'),
    frameCountBadge: document.getElementById('frameCountBadge'),
    enableAllBtn: document.getElementById('enableAllBtn'),
    reverseOrderBtn: document.getElementById('reverseOrderBtn'),

    previewStage: document.getElementById('previewStage'),
    previewCanvas: document.getElementById('previewCanvas'),
    playStatusBadge: document.getElementById('playStatusBadge'),
    prevFrameBtn: document.getElementById('prevFrameBtn'),
    playPauseBtn: document.getElementById('playPauseBtn'),
    nextFrameBtn: document.getElementById('nextFrameBtn'),
    onionSkinToggle: document.getElementById('onionSkinToggle'),
    guideLineToggle: document.getElementById('guideLineToggle'),
    pixelArtToggle: document.getElementById('pixelArtToggle'),

    modeSegment: document.getElementById('modeSegment'),
    manualGridControls: document.getElementById('manualGridControls'),
    colsInput: document.getElementById('colsInput'),
    rowsInput: document.getElementById('rowsInput'),
    islandMergeControl: document.getElementById('islandMergeControl'),
    mergeGapRange: document.getElementById('mergeGapRange'),
    mergeGapVal: document.getElementById('mergeGapVal'),
    skipEmptyToggle: document.getElementById('skipEmptyToggle'),

    fpsRange: document.getElementById('fpsRange'),
    fpsVal: document.getElementById('fpsVal'),
    scaleRange: document.getElementById('scaleRange'),
    scaleVal: document.getElementById('scaleVal'),
    playModeSelect: document.getElementById('playModeSelect'),
    alignModeSelect: document.getElementById('alignModeSelect'),

    chromaKeyToggle: document.getElementById('chromaKeyToggle'),
    chromaOptions: document.getElementById('chromaOptions'),
    keyColorInput: document.getElementById('keyColorInput'),
    pickTopLeftBtn: document.getElementById('pickTopLeftBtn'),
    toleranceRange: document.getElementById('toleranceRange'),
    toleranceVal: document.getElementById('toleranceVal'),
    exportFileNameInput: document.getElementById('exportFileNameInput'),
    exportBgSelect: document.getElementById('exportBgSelect'),
    exportScaleSelect: document.getElementById('exportScaleSelect'),
    exportSizeHint: document.getElementById('exportSizeHint'),

    // GIF 拆帧模块元素
    gifFileInput: document.getElementById('gifFileInput'),
    gifDropZone: document.getElementById('gifDropZone'),
    gifEmptyHint: document.getElementById('gifEmptyHint'),
    splitFramesGrid: document.getElementById('splitFramesGrid'),
    gifMetaBadge: document.getElementById('gifMetaBadge'),
    splitSelectAllBtn: document.getElementById('splitSelectAllBtn'),
    splitInvertBtn: document.getElementById('splitInvertBtn'),
    splitKeepOddBtn: document.getElementById('splitKeepOddBtn'),
    splitFromCurrentBtn: document.getElementById('splitFromCurrentBtn'),
    splitPreviewTitle: document.getElementById('splitPreviewTitle'),
    splitPreviewTabs: document.getElementById('splitPreviewTabs'),
    splitSheetCanvas: document.getElementById('splitSheetCanvas'),
    splitAnimCanvas: document.getElementById('splitAnimCanvas'),
    sheetOutMetaBadge: document.getElementById('sheetOutMetaBadge'),
    splitColsMode: document.getElementById('splitColsMode'),
    splitColsInput: document.getElementById('splitColsInput'),
    splitPaddingRange: document.getElementById('splitPaddingRange'),
    splitPaddingVal: document.getElementById('splitPaddingVal'),
    splitBgSelect: document.getElementById('splitBgSelect'),
    splitExportNameInput: document.getElementById('splitExportNameInput'),
    exportSheetPngBtn: document.getElementById('exportSheetPngBtn'),
    exportFramesZipBtn: document.getElementById('exportFramesZipBtn'),
    exportSheetPngBtn2: document.getElementById('exportSheetPngBtn2'),
    exportFramesZipBtn2: document.getElementById('exportFramesZipBtn2'),
    sendToSpriteEditorBtn: document.getElementById('sendToSpriteEditorBtn'),

    toast: document.getElementById('toast'),
    toastMsg: document.getElementById('toastMsg'),
  };

  // 应用全局状态
  const state = {
    sourceImage: null,
    // 经过背景抠图处理后的离屏画布
    processedCanvas: document.createElement('canvas'),
    processedData: null,
    mode: 'auto-grid', // 'auto-grid' | 'auto-island' | 'manual-grid'
    cols: 4,
    rows: 3,
    mergeGap: 12,
    skipEmpty: true,
    showBoxes: true,
    chromaKey: false,
    keyColor: '#ffffff',
    tolerance: 30,

    // 切分出的帧列表：{ id, x, y, w, h, contentBox, enabled }
    frames: [],
    // 统一画布输出尺寸
    frameOutW: 256,
    frameOutH: 192,

    // 播放状态
    isPlaying: true,
    fps: 10,
    scale: 100,
    playMode: 'forward', // 'forward' | 'reverse' | 'pingpong'
    alignMode: 'original', // 'original' | 'bottom-center' | 'center'
    autoSwitchedAlign: false,
    onionSkin: false,
    guideLine: false,
    pixelArt: false,
    playCursor: 0,
    lastTickTime: 0,
    rafId: null,
  };

  const sheetCtx = els.sheetCanvas.getContext('2d');
  const previewCtx = els.previewCanvas.getContext('2d');

  // ---------- 工具函数 ----------

  function showToast(msg, duration = 0) {
    els.toastMsg.textContent = msg;
    els.toast.hidden = false;
    if (duration > 0) {
      clearTimeout(showToast._timer);
      showToast._timer = setTimeout(() => {
        els.toast.hidden = true;
      }, duration);
    }
  }

  function hideToast() {
    els.toast.hidden = true;
  }

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /** 清理文件名中的非法字符并去除扩展名 */
  function sanitizeFileName(raw, fallback) {
    const cleaned = String(raw || '')
      .trim()
      .replace(/\.[^/.]+$/, '')
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/^\.+|\.+$/g, '')
      .trim();
    return cleaned || fallback;
  }

  /** 将原图绘制到离屏画布，并根据需要执行纯色背景抠图 */
  function buildProcessedCanvas() {
    if (!state.sourceImage) return;
    const img = state.sourceImage;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;

    state.processedCanvas.width = w;
    state.processedCanvas.height = h;
    const ctx = state.processedCanvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    if (state.chromaKey) {
      const data = imgData.data;
      const key = hexToRgb(state.keyColor);
      const tolSq = state.tolerance * state.tolerance * 3;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        const dr = data[i] - key.r;
        const dg = data[i + 1] - key.g;
        const db = data[i + 2] - key.b;
        if (dr * dr + dg * dg + db * db <= tolSq) {
          data[i + 3] = 0;
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
    state.processedData = imgData;
  }

  /** 检测矩形区域内是否有有效非透明像素，并返回实际内容的紧致包围盒 */
  function inspectRegion(x, y, w, h) {
    const imgData = state.processedData;
    const imgW = imgData.width;
    const imgH = imgData.height;
    const data = imgData.data;

    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(imgW, Math.ceil(x + w));
    const y1 = Math.min(imgH, Math.ceil(y + h));

    let minX = x1, minY = y1, maxX = x0 - 1, maxY = y0 - 1;
    let count = 0;

    for (let py = y0; py < y1; py++) {
      const rowOffset = py * imgW * 4;
      for (let px = x0; px < x1; px++) {
        if (data[rowOffset + px * 4 + 3] > 16) {
          count++;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
    }

    // 过滤极少量噪点（少于 6 个像素视为空白）
    if (count < 6) return null;
    return {
      x: minX,
      y: minY,
      w: maxX - minX + 1,
      h: maxY - minY + 1,
      pixels: count,
    };
  }

  // ---------- 自动切帧算法 ----------

  /** 从一维布尔投影数组中提取连续非空区段 */
  function extractBands(flags, minBandSize = 4, minGap = 2) {
    const raw = [];
    let start = -1;
    for (let i = 0; i < flags.length; i++) {
      if (flags[i]) {
        if (start === -1) start = i;
      } else if (start !== -1) {
        raw.push({ start, end: i - 1 });
        start = -1;
      }
    }
    if (start !== -1) raw.push({ start, end: flags.length - 1 });

    // 合并过小间隔的区段
    const merged = [];
    for (const band of raw) {
      if (merged.length > 0 && band.start - merged[merged.length - 1].end <= minGap) {
        merged[merged.length - 1].end = band.end;
      } else {
        merged.push({ ...band });
      }
    }
    return merged.filter((b) => b.end - b.start + 1 >= minBandSize);
  }

  /** 智能推算规整网格的行列数 */
  function detectGridDimensions() {
    const imgData = state.processedData;
    const w = imgData.width;
    const h = imgData.height;
    const data = imgData.data;

    const colHas = new Uint8Array(w);
    const rowHas = new Uint8Array(h);

    for (let y = 0; y < h; y++) {
      const rowOff = y * w * 4;
      for (let x = 0; x < w; x++) {
        if (data[rowOff + x * 4 + 3] > 20) {
          colHas[x] = 1;
          rowHas[y] = 1;
        }
      }
    }

    const xBands = extractBands(colHas, 8, 3);
    const yBands = extractBands(rowHas, 8, 3);

    let detectedCols = xBands.length;
    let detectedRows = yBands.length;

    // 兜底逻辑：若投影未明显断开，通过切割线像素穿越成本评估常见网格
    if (detectedCols < 1 || detectedCols > 20) {
      detectedCols = findBestDivision(w, h, data, true);
    }
    if (detectedRows < 1 || detectedRows > 20) {
      detectedRows = findBestDivision(w, h, data, false);
    }

    return {
      cols: Math.max(1, detectedCols),
      rows: Math.max(1, detectedRows),
    };
  }

  /** 评估等分切割线上的非透明像素碰撞量，寻找最优等分数 */
  function findBestDivision(w, h, data, isVertical) {
    let bestN = 1;
    let bestScore = Infinity;
    const maxN = 12;

    for (let n = 2; n <= maxN; n++) {
      let hits = 0;
      let samples = 0;
      for (let k = 1; k < n; k++) {
        if (isVertical) {
          const x = Math.round((w * k) / n);
          for (let y = 0; y < h; y += 2) {
            samples++;
            if (data[(y * w + x) * 4 + 3] > 20) hits++;
          }
        } else {
          const y = Math.round((h * k) / n);
          for (let x = 0; x < w; x += 2) {
            samples++;
            if (data[(y * w + x) * 4 + 3] > 20) hits++;
          }
        }
      }
      const ratio = hits / Math.max(1, samples);
      if (ratio < 0.015 && ratio < bestScore) {
        bestScore = ratio;
        bestN = n;
      }
    }
    return bestN;
  }

  /** 自由连通区域框选算法（适合不规则排版序列帧） */
  function detectIslands(mergeGap) {
    const imgData = state.processedData;
    const w = imgData.width;
    const h = imgData.height;
    const data = imgData.data;

    // 降采样到最多 512px 宽进行连通域搜索，速度极快
    const step = Math.max(1, Math.floor(Math.max(w, h) / 512));
    const gw = Math.ceil(w / step);
    const gh = Math.ceil(h / step);
    const mask = new Uint8Array(gw * gh);

    for (let gy = 0; gy < gh; gy++) {
      const py = Math.min(h - 1, gy * step);
      for (let gx = 0; gx < gw; gx++) {
        const px = Math.min(w - 1, gx * step);
        if (data[(py * w + px) * 4 + 3] > 20) {
          mask[gy * gw + gx] = 1;
        }
      }
    }

    const visited = new Uint8Array(gw * gh);
    const boxes = [];
    const queue = new Int32Array(gw * gh);

    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const startIdx = gy * gw + gx;
        if (!mask[startIdx] || visited[startIdx]) continue;

        let head = 0;
        let tail = 0;
        queue[tail++] = startIdx;
        visited[startIdx] = 1;

        let minX = gx, maxX = gx, minY = gy, maxY = gy;
        let area = 0;

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % gw;
          const cy = (cur - cx) / gw;
          area++;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          // 8 邻域搜索
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            if (ny < 0 || ny >= gh) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              if (nx < 0 || nx >= gw) continue;
              const nIdx = ny * gw + nx;
              if (mask[nIdx] && !visited[nIdx]) {
                visited[nIdx] = 1;
                queue[tail++] = nIdx;
              }
            }
          }
        }

        if (area >= 4) {
          boxes.push({
            x: minX * step,
            y: minY * step,
            w: Math.min(w, (maxX + 1) * step) - minX * step,
            h: Math.min(h, (maxY + 1) * step) - minY * step,
          });
        }
      }
    }

    // 合并间距小于 mergeGap 的相邻碎片（例如挥砍特效与角色本体）
    let merged = boxes;
    let changed = true;
    while (changed) {
      changed = false;
      const next = [];
      const used = new Uint8Array(merged.length);

      for (let i = 0; i < merged.length; i++) {
        if (used[i]) continue;
        let cur = { ...merged[i] };
        used[i] = 1;

        for (let j = i + 1; j < merged.length; j++) {
          if (used[j]) continue;
          const other = merged[j];
          const overlapX = cur.x - mergeGap <= other.x + other.w && cur.x + cur.w + mergeGap >= other.x;
          const overlapY = cur.y - mergeGap <= other.y + other.h && cur.y + cur.h + mergeGap >= other.y;
          if (overlapX && overlapY) {
            const nx0 = Math.min(cur.x, other.x);
            const ny0 = Math.min(cur.y, other.y);
            const nx1 = Math.max(cur.x + cur.w, other.x + other.w);
            const ny1 = Math.max(cur.y + cur.h, other.y + other.h);
            cur = { x: nx0, y: ny0, w: nx1 - nx0, h: ny1 - ny0 };
            used[j] = 1;
            changed = true;
          }
        }
        next.push(cur);
      }
      merged = next;
    }

    // 按行聚类，再按从上到下、从左到右排序
    merged.sort((a, b) => a.y - b.y);
    const rows = [];
    for (const box of merged) {
      const cy = box.y + box.h / 2;
      let targetRow = rows.find((r) => cy >= r.minY && cy <= r.maxY);
      if (!targetRow) {
        targetRow = { minY: box.y, maxY: box.y + box.h, items: [] };
        rows.push(targetRow);
      } else {
        targetRow.minY = Math.min(targetRow.minY, box.y);
        targetRow.maxY = Math.max(targetRow.maxY, box.y + box.h);
      }
      targetRow.items.push(box);
    }

    const ordered = [];
    let id = 1;
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      for (const b of r.items) {
        const contentBox = inspectRegion(b.x, b.y, b.w, b.h);
        if (contentBox) {
          ordered.push({
            id: id++,
            x: contentBox.x,
            y: contentBox.y,
            w: contentBox.w,
            h: contentBox.h,
            contentBox,
            enabled: true,
          });
        }
      }
    }
    return ordered;
  }

  /** 根据当前模式执行切分并刷新整个界面 */
  function runSlicing(reDetectAuto = false) {
    if (!state.sourceImage) return;

    buildProcessedCanvas();
    const imgW = state.processedCanvas.width;
    const imgH = state.processedCanvas.height;

    let frames = [];

    if (state.mode === 'auto-island') {
      frames = detectIslands(state.mergeGap);
      // 自由框选模式下默认推荐底部居中对齐，避免角色抖动
    } else {
      if (state.mode === 'auto-grid' && reDetectAuto) {
        const detected = detectGridDimensions();
        state.cols = detected.cols;
        state.rows = detected.rows;
        els.colsInput.value = state.cols;
        els.rowsInput.value = state.rows;
      }

      const cellW = imgW / state.cols;
      const cellH = imgH / state.rows;
      let id = 1;

      for (let r = 0; r < state.rows; r++) {
        for (let c = 0; c < state.cols; c++) {
          const x = Math.round(c * cellW);
          const y = Math.round(r * cellH);
          const w = Math.round((c + 1) * cellW) - x;
          const h = Math.round((r + 1) * cellH) - y;
          const contentBox = inspectRegion(x, y, w, h);

          if (!contentBox && state.skipEmpty) continue;
          frames.push({
            id: id++,
            x,
            y,
            w,
            h,
            contentBox: contentBox || { x, y, w, h },
            enabled: true,
          });
        }
      }
    }

    state.frames = frames;
    computeOutputDimensions();
    state.playCursor = 0;

    updateControlsAvailability();
    renderSheetCanvas();
    renderTimeline();
    renderPreviewFrame();
  }

  /** 计算统一输出画布尺寸 */
  function computeOutputDimensions() {
    if (state.frames.length === 0) {
      state.frameOutW = 256;
      state.frameOutH = 192;
      return;
    }

    let maxW = 1;
    let maxH = 1;
    for (const f of state.frames) {
      if (state.alignMode === 'original') {
        maxW = Math.max(maxW, f.w);
        maxH = Math.max(maxH, f.h);
      } else {
        const cb = f.contentBox || f;
        maxW = Math.max(maxW, cb.w);
        maxH = Math.max(maxH, cb.h);
      }
    }

    // 紧致对齐时预留少量内边距避免边缘被裁
    const pad = state.alignMode === 'original' ? 0 : 12;
    state.frameOutW = Math.max(16, Math.round(maxW + pad * 2));
    state.frameOutH = Math.max(16, Math.round(maxH + pad * 2));
    updateTimingAndExportMeta();
  }

  /** 实时刷新 FPS 单帧时长、动画总时长与导出分辨率提示 */
  function updateTimingAndExportMeta() {
    const msPerFrame = Math.round(1000 / state.fps);
    const seqLen = getPlaybackSequence().length;
    if (seqLen > 0) {
      const totalSec = ((seqLen * 1000) / state.fps / 1000).toFixed(2);
      els.fpsVal.textContent = `${state.fps} FPS · ${msPerFrame}ms · 共 ${totalSec}s`;
    } else {
      els.fpsVal.textContent = `${state.fps} FPS · ${msPerFrame}ms`;
    }

    const scale = parseFloat(els.exportScaleSelect.value) || 1;
    const outW = Math.max(1, Math.round(state.frameOutW * scale));
    const outH = Math.max(1, Math.round(state.frameOutH * scale));
    els.exportSizeHint.textContent = state.frames.length > 0 ? `${outW} × ${outH}` : '-';
  }

  /** 获取当前启用的播放序列（考虑正向 / 倒放 / 乒乓） */
  function getPlaybackSequence() {
    const active = state.frames.filter((f) => f.enabled);
    if (active.length === 0) return [];
    if (state.playMode === 'reverse') {
      return [...active].reverse();
    }
    if (state.playMode === 'pingpong' && active.length > 2) {
      const back = active.slice(1, -1).reverse();
      return [...active, ...back];
    }
    return active;
  }

  /** 将指定帧渲染到目标 Canvas 上下文 */
  function drawFrameToContext(ctx, frame, outW, outH, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;

    if (state.alignMode === 'original') {
      const dx = Math.round((outW - frame.w) / 2);
      const dy = Math.round((outH - frame.h) / 2);
      ctx.drawImage(
        state.processedCanvas,
        frame.x, frame.y, frame.w, frame.h,
        dx, dy, frame.w, frame.h
      );
    } else {
      const cb = frame.contentBox || frame;
      const dx = Math.round((outW - cb.w) / 2);
      const dy = state.alignMode === 'bottom-center'
        ? Math.round(outH - cb.h - 6)
        : Math.round((outH - cb.h) / 2);

      ctx.drawImage(
        state.processedCanvas,
        cb.x, cb.y, cb.w, cb.h,
        dx, dy, cb.w, cb.h
      );
    }
    ctx.restore();
  }

  // ---------- 视图渲染 ----------

  /** 绘制左侧原图与切分框叠加层 */
  function renderSheetCanvas() {
    if (!state.sourceImage) return;
    const w = state.processedCanvas.width;
    const h = state.processedCanvas.height;

    els.sheetCanvas.width = w;
    els.sheetCanvas.height = h;
    els.sheetCanvas.style.display = 'block';
    els.emptyHint.style.display = 'none';

    sheetCtx.clearRect(0, 0, w, h);
    sheetCtx.drawImage(state.processedCanvas, 0, 0);

    if (!state.showBoxes) return;

    const seq = getPlaybackSequence();
    const currentFrame = seq.length > 0 ? seq[state.playCursor % seq.length] : null;

    for (let i = 0; i < state.frames.length; i++) {
      const f = state.frames[i];
      const isCurrent = currentFrame && currentFrame.id === f.id;

      sheetCtx.save();
      if (!f.enabled) {
        sheetCtx.fillStyle = 'rgba(15, 17, 23, 0.55)';
        sheetCtx.fillRect(f.x, f.y, f.w, f.h);
        sheetCtx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
        sheetCtx.setLineDash([5, 4]);
      } else if (isCurrent) {
        sheetCtx.strokeStyle = '#22d3ee';
        sheetCtx.lineWidth = Math.max(2, Math.round(w / 320));
        sheetCtx.fillStyle = 'rgba(34, 211, 238, 0.12)';
        sheetCtx.fillRect(f.x, f.y, f.w, f.h);
      } else {
        sheetCtx.strokeStyle = 'rgba(99, 102, 241, 0.85)';
        sheetCtx.lineWidth = Math.max(1.5, Math.round(w / 500));
      }

      sheetCtx.strokeRect(f.x + 1, f.y + 1, f.w - 2, f.h - 2);

      // 帧序号角标
      const tagW = 28;
      const tagH = 18;
      sheetCtx.fillStyle = !f.enabled
        ? 'rgba(244, 63, 94, 0.85)'
        : isCurrent
          ? '#0891b2'
          : 'rgba(99, 102, 241, 0.9)';
      sheetCtx.fillRect(f.x + 2, f.y + 2, tagW, tagH);

      sheetCtx.fillStyle = '#fff';
      sheetCtx.font = 'bold 11px sans-serif';
      sheetCtx.textBaseline = 'middle';
      sheetCtx.fillText(`#${i + 1}`, f.x + 6, f.y + 11);
      sheetCtx.restore();
    }
  }

  /** 渲染底部帧缩略图时间轴 */
  function renderTimeline() {
    const strip = els.timelineStrip;
    strip.innerHTML = '';

    const enabledCount = state.frames.filter((f) => f.enabled).length;
    els.frameCountBadge.textContent = `${enabledCount} / ${state.frames.length} 帧`;

    if (state.frames.length === 0) {
      strip.innerHTML = '<div class="timeline-empty">未检测到有效画面，请调整切分模式或行列参数</div>';
      return;
    }

    state.frames.forEach((frame, idx) => {
      const card = document.createElement('div');
      card.className = 'frame-card' + (frame.enabled ? '' : ' disabled');
      card.dataset.frameId = frame.id;
      card.draggable = true;

      // 拖拽调整帧顺序
      card.addEventListener('dragstart', (e) => {
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(idx));
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        els.timelineStrip.querySelectorAll('.drag-target').forEach((el) => el.classList.remove('drag-target'));
      });
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        card.classList.add('drag-target');
      });
      card.addEventListener('dragleave', () => {
        card.classList.remove('drag-target');
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        card.classList.remove('drag-target');
        const fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
        if (Number.isNaN(fromIdx) || fromIdx === idx) return;
        const [moved] = state.frames.splice(fromIdx, 1);
        state.frames.splice(idx, 0, moved);
        renderTimeline();
        renderSheetCanvas();
        renderPreviewFrame();
      });

      const wrap = document.createElement('div');
      wrap.className = 'frame-thumb-wrap checkerboard';

      const thumb = document.createElement('canvas');
      thumb.width = 80;
      thumb.height = 72;
      const tCtx = thumb.getContext('2d');
      const scale = Math.min(72 / frame.w, 64 / frame.h);
      const dw = frame.w * scale;
      const dh = frame.h * scale;
      tCtx.drawImage(
        state.processedCanvas,
        frame.x, frame.y, frame.w, frame.h,
        (80 - dw) / 2, (72 - dh) / 2, dw, dh
      );
      wrap.appendChild(thumb);

      const footer = document.createElement('div');
      footer.className = 'frame-footer';

      const label = document.createElement('span');
      label.textContent = `#${idx + 1}`;

      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'frame-toggle-btn';
      toggleBtn.title = frame.enabled ? '禁用此帧' : '启用此帧';
      toggleBtn.textContent = frame.enabled ? '👁' : '✕';
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        frame.enabled = !frame.enabled;
        updateControlsAvailability();
        renderTimeline();
        renderSheetCanvas();
        renderPreviewFrame();
      });

      footer.appendChild(label);
      footer.appendChild(toggleBtn);
      card.appendChild(wrap);
      card.appendChild(footer);

      // 左键点击跳转到该帧，右键快速启用/禁用
      card.addEventListener('click', () => {
        const seq = getPlaybackSequence();
        const pos = seq.findIndex((item) => item.id === frame.id);
        if (pos >= 0) {
          state.playCursor = pos;
          renderPreviewFrame();
          renderSheetCanvas();
        }
      });

      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        frame.enabled = !frame.enabled;
        updateControlsAvailability();
        renderTimeline();
        renderSheetCanvas();
        renderPreviewFrame();
      });

      strip.appendChild(card);
    });

    highlightActiveTimelineCard();
  }

  function highlightActiveTimelineCard() {
    const seq = getPlaybackSequence();
    const cur = seq.length > 0 ? seq[state.playCursor % seq.length] : null;
    const cards = els.timelineStrip.querySelectorAll('.frame-card');
    cards.forEach((card) => {
      card.classList.toggle('active', Boolean(cur && Number(card.dataset.frameId) === cur.id));
    });
  }

  /** 绘制右侧实时预览画布 */
  function renderPreviewFrame() {
    const seq = getPlaybackSequence();
    const outW = state.frameOutW;
    const outH = state.frameOutH;
    const scaleFactor = state.scale / 100;

    els.previewCanvas.width = Math.max(1, Math.round(outW * scaleFactor));
    els.previewCanvas.height = Math.max(1, Math.round(outH * scaleFactor));
    els.previewCanvas.style.imageRendering = state.pixelArt ? 'pixelated' : 'auto';
    previewCtx.imageSmoothingEnabled = !state.pixelArt;
    previewCtx.clearRect(0, 0, els.previewCanvas.width, els.previewCanvas.height);

    if (seq.length === 0) {
      els.playStatusBadge.textContent = '0 / 0';
      return;
    }

    const idx = ((state.playCursor % seq.length) + seq.length) % seq.length;
    const curFrame = seq[idx];
    const prevFrame = seq[(idx - 1 + seq.length) % seq.length];

    previewCtx.save();
    previewCtx.scale(scaleFactor, scaleFactor);

    // 辅助对齐线
    if (state.guideLine) {
      previewCtx.save();
      previewCtx.strokeStyle = 'rgba(34, 211, 238, 0.5)';
      previewCtx.setLineDash([4, 4]);
      previewCtx.beginPath();
      previewCtx.moveTo(outW / 2, 0);
      previewCtx.lineTo(outW / 2, outH);
      previewCtx.moveTo(0, outH / 2);
      previewCtx.lineTo(outW, outH / 2);
      previewCtx.stroke();
      previewCtx.restore();
    }

    // 洋葱皮（上一帧残影）
    if (state.onionSkin && seq.length > 1) {
      drawFrameToContext(previewCtx, prevFrame, outW, outH, 0.28);
    }

    // 当前帧
    drawFrameToContext(previewCtx, curFrame, outW, outH, 1);
    previewCtx.restore();

    els.playStatusBadge.textContent = `${idx + 1} / ${seq.length}`;
    highlightActiveTimelineCard();
  }

  // ---------- 动画主循环 ----------

  function animationLoop(timestamp) {
    if (!els.spriteView.hidden && state.isPlaying && state.frames.length > 0) {
      const interval = 1000 / state.fps;
      if (timestamp - state.lastTickTime >= interval) {
        state.lastTickTime = timestamp;
        const seq = getPlaybackSequence();
        if (seq.length > 0) {
          state.playCursor = (state.playCursor + 1) % seq.length;
          renderPreviewFrame();
          if (state.showBoxes) renderSheetCanvas();
        }
      }
    }

    // GIF 拆帧页右侧「动图预览」循环
    if (!els.splitView.hidden && splitState.previewMode === 'anim') {
      const selected = splitState.frames.filter((f) => f.selected);
      if (selected.length > 0) {
        const cur = selected[splitState.animCursor % selected.length];
        if (timestamp - splitState.lastAnimTime >= cur.delayMs) {
          splitState.lastAnimTime = timestamp;
          splitState.animCursor = (splitState.animCursor + 1) % selected.length;
          renderSplitAnimFrame();
        }
      }
    }

    state.rafId = requestAnimationFrame(animationLoop);
  }

  function updateControlsAvailability() {
    const hasImg = Boolean(state.sourceImage);
    const hasFrames = state.frames.some((f) => f.enabled);

    els.redetectBtn.disabled = !hasImg;
    els.enableAllBtn.disabled = !hasImg;
    els.reverseOrderBtn.disabled = !hasFrames;
    els.prevFrameBtn.disabled = !hasFrames;
    els.playPauseBtn.disabled = !hasFrames;
    els.nextFrameBtn.disabled = !hasFrames;
    els.exportGifBtn.disabled = !hasFrames;
    els.exportWebmBtn.disabled = !hasFrames;
    updateTimingAndExportMeta();
  }

  // ---------- 图片加载 ----------

  /** 检测图片是否自带透明通道（避免新载入透明 PNG 时被残留的纯色抠图误伤） */
  function detectImageHasAlpha(img) {
    const w = Math.min(256, img.naturalWidth || img.width);
    const h = Math.min(256, img.naturalHeight || img.height);
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const ctx = tmp.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] < 245) return true;
    }
    return false;
  }

  function applyLoadedImageSource(imgOrCanvas, label = '已加载', presetGrid = null) {
    state.sourceImage = imgOrCanvas;
    const w = imgOrCanvas.naturalWidth || imgOrCanvas.width;
    const h = imgOrCanvas.naturalHeight || imgOrCanvas.height;
    els.imageMetaBadge.textContent = `${w} × ${h} px`;

    // 自动根据源文件名填充默认导出名（用户可在导出前自由修改）
    const autoBase = sanitizeFileName(label.replace(/\s*\(拆帧导入\)$/, ''), 'sprite-animation');
    els.exportFileNameInput.value = autoBase;

    // 若新图片本身带有透明背景且此前开着纯色抠图，自动关闭以防误抠白色/浅色主体
    let autoDisabledChroma = false;
    if (state.chromaKey && detectImageHasAlpha(imgOrCanvas)) {
      state.chromaKey = false;
      els.chromaKeyToggle.checked = false;
      els.chromaOptions.style.display = 'none';
      autoDisabledChroma = true;
    }

    if (presetGrid && presetGrid.cols > 0 && presetGrid.rows > 0) {
      // 来自 GIF 拆帧等已知精确行列的场景，直接按精确网格切分，避免不透明实底图被误判为 1×1
      state.mode = 'manual-grid';
      state.cols = presetGrid.cols;
      state.rows = presetGrid.rows;
      els.colsInput.value = state.cols;
      els.rowsInput.value = state.rows;
      els.manualGridControls.style.display = 'grid';
      els.islandMergeControl.style.display = 'none';
      els.modeSegment.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === 'manual-grid');
      });
      state.alignMode = 'original';
      els.alignModeSelect.value = 'original';
      state.autoSwitchedAlign = false;
      runSlicing(false);
    } else {
      runSlicing(true);
    }

    const extra = autoDisabledChroma ? '（检测到透明图，已自动关闭纯色抠图）' : '';
    showToast(`已识别出 ${state.frames.length} 帧动画（${label}）${extra}`, 2800);
  }

  function loadImageFromSrc(src, label = '已加载', presetGrid = null) {
    const img = new Image();
    if (location.protocol.startsWith('http') && !src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => applyLoadedImageSource(img, label, presetGrid);
    img.onerror = () => {
      showToast('图片加载失败，请重试或选择其他图片文件', 3200);
    };
    img.src = src;
  }

  function loadFile(file) {
    if (!file) return;
    // 若上传的是 GIF 文件，自动切换到 GIF 拆帧模式处理
    if (file.type === 'image/gif' || /\.gif$/i.test(file.name || '')) {
      switchAppView('split');
      loadGifFile(file);
      return;
    }
    if (!file.type.startsWith('image/')) {
      showToast('请选择有效的图片文件（PNG / WebP / JPG / GIF）', 2200);
      return;
    }
    // 普通序列帧图片自动切回「序列帧 → 动图」视图
    switchAppView('sprite');
    const reader = new FileReader();
    reader.onload = (e) => loadImageFromSrc(e.target.result, file.name);
    reader.readAsDataURL(file);
  }

  // ---------- 双视图切换与 GIF 拆帧模块 ----------

  const splitState = {
    fileName: 'gif-frames',
    width: 0,
    height: 0,
    frames: [], // { index, canvas, delayMs, selected }
    colsMode: 'auto', // 'auto' | 'row' | 'custom'
    customCols: 4,
    padding: 0,
    bg: 'transparent',
    avgFps: 10,
    previewMode: 'sheet', // 'sheet' | 'anim'
    animCursor: 0,
    lastAnimTime: 0,
  };

  /** 绘制 GIF 拆帧页右侧的实时动图预览 */
  function renderSplitAnimFrame() {
    const selected = splitState.frames.filter((f) => f.selected);
    const canvas = els.splitAnimCanvas;
    const ctx = canvas.getContext('2d');
    if (selected.length === 0) {
      canvas.width = 320;
      canvas.height = 200;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (splitState.previewMode === 'anim') {
        els.sheetOutMetaBadge.textContent = '0 / 0';
      }
      return;
    }

    const idx = splitState.animCursor % selected.length;
    const frame = selected[idx];
    canvas.width = splitState.width;
    canvas.height = splitState.height;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (splitState.bg !== 'transparent') {
      ctx.fillStyle = splitState.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(frame.canvas, 0, 0);

    if (splitState.previewMode === 'anim') {
      els.sheetOutMetaBadge.textContent = `${idx + 1} / ${selected.length} · ${frame.delayMs}ms`;
    }
  }

  function switchAppView(view) {
    const isSplit = view === 'split';
    els.spriteView.hidden = isSplit;
    els.splitView.hidden = !isSplit;
    els.spriteTopActions.hidden = isSplit;
    els.splitTopActions.hidden = !isSplit;

    els.appModeTabs.querySelectorAll('.mode-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.view === view);
    });
  }

  async function loadGifFile(file) {
    if (!file) return;
    const baseName = (file.name || 'gif-frames').replace(/\.[^.]+$/, '');
    try {
      const buffer = await file.arrayBuffer();
      await decodeGifBuffer(buffer, baseName);
    } catch (err) {
      console.error(err);
      showToast('GIF 解析失败：' + err.message, 3200);
    }
  }

  async function decodeGifBuffer(buffer, baseName = 'gif-frames') {
    showToast('正在解析 GIF 帧序列...');
    await new Promise((r) => setTimeout(r, 30));

    try {
      const decoded = await window.SimpleGifDecoder.decodeGif(buffer);
      if (!decoded.frames || decoded.frames.length === 0) {
        throw new Error('未在 GIF 中解析到有效帧');
      }

      splitState.fileName = sanitizeFileName(baseName, 'gif-frames');
      els.splitExportNameInput.value = splitState.fileName;
      splitState.width = decoded.width;
      splitState.height = decoded.height;
      splitState.frames = decoded.frames.map((f, idx) => ({
        index: idx + 1,
        canvas: f.canvas,
        delayMs: f.delayMs,
        selected: true,
      }));

      const totalMs = splitState.frames.reduce((s, f) => s + f.delayMs, 0);
      splitState.avgFps = Math.max(
        1,
        Math.min(60, Math.round(1000 / Math.max(16, totalMs / splitState.frames.length)))
      );

      renderSplitFramesGrid();
      renderSplitSheetPreview();
      updateSplitControls();
      showToast(`已成功拆解出 ${splitState.frames.length} 帧！`, 2400);
    } catch (err) {
      console.error(err);
      showToast('GIF 拆帧失败：' + err.message, 3200);
    }
  }

  /** 将当前 Tab 1 的动画编码为 GIF 内存流并立即送入拆帧模式体验 */
  async function generateGifFromCurrentAndSplit() {
    const seq = getPlaybackSequence();
    if (seq.length === 0) {
      showToast('当前没有可转换的动画帧，请先在「序列帧 → 动图」加载图片', 2800);
      return;
    }

    showToast('正在从当前动画生成 GIF 并拆帧...');
    await new Promise((r) => setTimeout(r, 30));

    const outW = state.frameOutW;
    const outH = state.frameOutH;
    const delayMs = Math.round(1000 / state.fps);
    const encoder = new window.SimpleGifEncoder(outW, outH);
    encoder.start();

    const off = document.createElement('canvas');
    off.width = outW;
    off.height = outH;
    const ctx = off.getContext('2d', { willReadFrequently: true });

    for (const frame of seq) {
      ctx.clearRect(0, 0, outW, outH);
      drawFrameToContext(ctx, frame, outW, outH, 1);
      encoder.addFrame(ctx.getImageData(0, 0, outW, outH), delayMs, true);
    }

    const bytes = encoder.finish();
    await decodeGifBuffer(bytes.buffer, 'sample-animation');
  }

  function updateSplitControls() {
    const total = splitState.frames.length;
    const selectedCount = splitState.frames.filter((f) => f.selected).length;
    const hasAny = total > 0;
    const hasSelected = selectedCount > 0;

    els.gifMetaBadge.textContent = hasAny
      ? `${splitState.width} × ${splitState.height} · 已选 ${selectedCount}/${total} 帧 · ~${splitState.avgFps} FPS`
      : '未加载 GIF';

    els.splitSelectAllBtn.disabled = !hasAny;
    els.splitInvertBtn.disabled = !hasAny;
    els.splitKeepOddBtn.disabled = total < 2;
    els.exportSheetPngBtn.disabled = !hasSelected;
    els.exportFramesZipBtn.disabled = !hasSelected;
    els.exportSheetPngBtn2.disabled = !hasSelected;
    els.exportFramesZipBtn2.disabled = !hasSelected;
    els.sendToSpriteEditorBtn.disabled = !hasSelected;
  }

  function renderSplitFramesGrid() {
    const grid = els.splitFramesGrid;
    grid.innerHTML = '';

    if (splitState.frames.length === 0) {
      els.gifEmptyHint.style.display = 'block';
      grid.hidden = true;
      return;
    }

    els.gifEmptyHint.style.display = 'none';
    grid.hidden = false;

    splitState.frames.forEach((frame) => {
      const card = document.createElement('div');
      card.className = 'split-card' + (frame.selected ? ' selected' : '');

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'split-card-thumb checkerboard';

      const checkBadge = document.createElement('div');
      checkBadge.className = 'split-card-check';
      checkBadge.textContent = frame.selected ? '✓' : '';

      const thumbCanvas = document.createElement('canvas');
      const maxThumb = 140;
      const tScale = Math.min(1, maxThumb / Math.max(frame.canvas.width, frame.canvas.height));
      thumbCanvas.width = Math.max(1, Math.round(frame.canvas.width * tScale));
      thumbCanvas.height = Math.max(1, Math.round(frame.canvas.height * tScale));
      thumbCanvas.getContext('2d').drawImage(frame.canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

      thumbWrap.appendChild(checkBadge);
      thumbWrap.appendChild(thumbCanvas);

      const meta = document.createElement('div');
      meta.className = 'split-card-meta';

      const label = document.createElement('span');
      label.textContent = `#${frame.index} · ${frame.delayMs}ms`;

      const dlBtn = document.createElement('button');
      dlBtn.className = 'split-card-dl';
      dlBtn.title = '下载此帧 PNG';
      dlBtn.textContent = '⬇';
      dlBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        frame.canvas.toBlob((blob) => {
          if (blob) {
            const base = sanitizeFileName(els.splitExportNameInput.value, splitState.fileName || 'gif-frames');
            const num = String(frame.index).padStart(3, '0');
            triggerDownload(blob, `${base}_frame_${num}.png`);
          }
        }, 'image/png');
      });

      meta.appendChild(label);
      meta.appendChild(dlBtn);
      card.appendChild(thumbWrap);
      card.appendChild(meta);

      card.addEventListener('click', () => {
        frame.selected = !frame.selected;
        card.classList.toggle('selected', frame.selected);
        checkBadge.textContent = frame.selected ? '✓' : '';
        updateSplitControls();
        renderSplitSheetPreview();
      });

      grid.appendChild(card);
    });
  }

  /** 计算拼图行列并绘制序列帧大图预览 */
  function renderSplitSheetPreview() {
    const selected = splitState.frames.filter((f) => f.selected);
    const canvas = els.splitSheetCanvas;
    const ctx = canvas.getContext('2d');

    if (selected.length === 0) {
      canvas.width = 320;
      canvas.height = 200;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      els.sheetOutMetaBadge.textContent = '0 × 0';
      return;
    }

    let cols = 1;
    if (splitState.colsMode === 'row') {
      cols = selected.length;
    } else if (splitState.colsMode === 'custom') {
      cols = Math.max(1, Math.min(selected.length, splitState.customCols));
    } else {
      cols = Math.ceil(Math.sqrt(selected.length));
    }
    if (splitState.colsMode !== 'custom') {
      splitState.customCols = cols;
      els.splitColsInput.value = cols;
    }
    const rows = Math.ceil(selected.length / cols);

    const pad = splitState.padding;
    const fw = splitState.width;
    const fh = splitState.height;
    const outW = cols * fw + Math.max(0, cols - 1) * pad;
    const outH = rows * fh + Math.max(0, rows - 1) * pad;

    canvas.width = outW;
    canvas.height = outH;
    ctx.clearRect(0, 0, outW, outH);

    if (splitState.bg !== 'transparent') {
      ctx.fillStyle = splitState.bg;
      ctx.fillRect(0, 0, outW, outH);
    }

    selected.forEach((frame, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      ctx.drawImage(frame.canvas, c * (fw + pad), r * (fh + pad));
    });

    if (splitState.previewMode === 'sheet') {
      els.sheetOutMetaBadge.textContent = `${outW} × ${outH} (${cols}×${rows})`;
    } else {
      renderSplitAnimFrame();
    }
  }

  function exportSplitSheetPng() {
    const selected = splitState.frames.filter((f) => f.selected);
    if (selected.length === 0) return;
    renderSplitSheetPreview();
    const base = sanitizeFileName(els.splitExportNameInput.value, splitState.fileName || 'gif-frames');
    els.splitSheetCanvas.toBlob((blob) => {
      if (blob) {
        triggerDownload(blob, `${base}_spritesheet_${selected.length}f.png`);
        showToast('序列帧大图 PNG 导出成功！', 2400);
      } else {
        showToast('导出失败：拼图尺寸过大超出浏览器画布限制，请尝试减少帧数或改用自动网格', 3600);
      }
    }, 'image/png');
  }

  async function exportSplitFramesZip() {
    const selected = splitState.frames.filter((f) => f.selected);
    if (selected.length === 0) return;

    const base = sanitizeFileName(els.splitExportNameInput.value, splitState.fileName || 'gif-frames');
    showToast(`正在打包 ${selected.length} 帧 PNG 为 ZIP...`);
    await new Promise((r) => setTimeout(r, 30));

    try {
      const files = [];
      for (let i = 0; i < selected.length; i++) {
        const frame = selected[i];
        const blob = await new Promise((resolve) => frame.canvas.toBlob(resolve, 'image/png'));
        const buf = new Uint8Array(await blob.arrayBuffer());
        const num = String(i + 1).padStart(3, '0');
        files.push({
          name: `${base}_frame_${num}.png`,
          data: buf,
        });
      }
      const zipBlob = window.SimpleGifDecoder.createZipBlob(files);
      triggerDownload(zipBlob, `${base}_frames_${selected.length}f.zip`);
      showToast('逐帧 PNG 压缩包导出成功！', 2500);
    } catch (err) {
      console.error(err);
      showToast('ZIP 打包失败：' + err.message, 3200);
    }
  }

  function sendSplitSheetToEditor() {
    const selected = splitState.frames.filter((f) => f.selected);
    if (selected.length === 0) {
      showToast('请先至少勾选 1 帧再发送', 2200);
      return;
    }

    try {
      // 始终按接近正方形的紧凑网格拼合到独立离屏画布，避免「单行横向」超出浏览器画布最大宽度上限
      const cols = Math.ceil(Math.sqrt(selected.length));
      const rows = Math.ceil(selected.length / cols);
      const fw = splitState.width;
      const fh = splitState.height;
      const outW = cols * fw;
      const outH = rows * fh;

      if (outW > 16384 || outH > 16384) {
        showToast(`拼合尺寸过大（${outW}×${outH}），请先使用「抽帧」减少帧数后再发送`, 3600);
        return;
      }

      const offCanvas = document.createElement('canvas');
      offCanvas.width = outW;
      offCanvas.height = outH;
      const offCtx = offCanvas.getContext('2d');
      selected.forEach((frame, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        offCtx.drawImage(frame.canvas, c * fw, r * fh);
      });

      state.fps = Math.max(1, Math.min(60, splitState.avgFps || 10));
      els.fpsRange.value = state.fps;
      state.isPlaying = true;
      els.playPauseBtn.textContent = '⏸';

      switchAppView('sprite');
      const customName = sanitizeFileName(els.splitExportNameInput.value, splitState.fileName || 'gif-frames');
      // 直接同步传入离屏 Canvas，免去 toDataURL 编码开销与大体积限制
      applyLoadedImageSource(offCanvas, `${customName} (拆帧导入)`, { cols, rows });
    } catch (err) {
      console.error(err);
      showToast('发送到编辑器失败：' + err.message, 3200);
    }
  }

  // ---------- 导出功能 ----------

  async function exportGif() {
    if (exportGif._busy) return;
    const seq = getPlaybackSequence();
    if (seq.length === 0) return;

    exportGif._busy = true;
    els.exportGifBtn.disabled = true;

    const exportScale = parseFloat(els.exportScaleSelect.value) || 1;
    const outW = Math.max(1, Math.round(state.frameOutW * exportScale));
    const outH = Math.max(1, Math.round(state.frameOutH * exportScale));
    const bgMode = els.exportBgSelect.value;
    const transparent = bgMode === 'transparent';
    const delayMs = Math.round(1000 / state.fps);

    showToast('正在编码 GIF 动图，请稍候...');
    // 让 UI 有机会先渲染 Toast
    await new Promise((r) => setTimeout(r, 40));

    try {
      const encoder = new window.SimpleGifEncoder(outW, outH);
      encoder.start();

      const offCanvas = document.createElement('canvas');
      offCanvas.width = outW;
      offCanvas.height = outH;
      const offCtx = offCanvas.getContext('2d', { willReadFrequently: true });

      for (let i = 0; i < seq.length; i++) {
        offCtx.clearRect(0, 0, outW, outH);
        if (!transparent) {
          offCtx.fillStyle = bgMode;
          offCtx.fillRect(0, 0, outW, outH);
        }
        offCtx.save();
        offCtx.imageSmoothingEnabled = !state.pixelArt;
        offCtx.scale(exportScale, exportScale);
        drawFrameToContext(offCtx, seq[i], state.frameOutW, state.frameOutH, 1);
        offCtx.restore();

        const imgData = offCtx.getImageData(0, 0, outW, outH);
        encoder.addFrame(imgData, delayMs, transparent);
      }

      const bytes = encoder.finish();
      const blob = new Blob([bytes], { type: 'image/gif' });
      const baseName = sanitizeFileName(
        els.exportFileNameInput.value,
        `sprite-animation-${seq.length}f-${state.fps}fps`
      );
      triggerDownload(blob, `${baseName}.gif`);
      showToast(`已导出 ${baseName}.gif`, 2500);
    } catch (err) {
      console.error(err);
      showToast('GIF 导出失败：' + err.message, 3200);
    } finally {
      exportGif._busy = false;
      updateControlsAvailability();
    }
  }

  async function exportWebm() {
    const seq = getPlaybackSequence();
    if (seq.length === 0) return;
    if (typeof MediaRecorder === 'undefined') {
      showToast('当前浏览器不支持 WebM 录制导出', 2500);
      return;
    }

    const exportScale = parseFloat(els.exportScaleSelect.value) || 1;
    const outW = Math.max(2, Math.round(state.frameOutW * exportScale));
    const outH = Math.max(2, Math.round(state.frameOutH * exportScale));
    const bgMode = els.exportBgSelect.value;

    showToast('正在录制 WebM 动图...');

    const recCanvas = document.createElement('canvas');
    recCanvas.width = outW;
    recCanvas.height = outH;
    const recCtx = recCanvas.getContext('2d');

    const stream = recCanvas.captureStream(state.fps);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks = [];

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise((resolve) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const baseName = sanitizeFileName(
          els.exportFileNameInput.value,
          `sprite-animation-${seq.length}f-${state.fps}fps`
        );
        triggerDownload(blob, `${baseName}.webm`);
        resolve();
      };
    });

    recorder.start();
    const frameInterval = 1000 / state.fps;

    // 录制两轮循环，便于播放器流畅预览
    const loops = 2;
    for (let loop = 0; loop < loops; loop++) {
      for (let i = 0; i < seq.length; i++) {
        recCtx.clearRect(0, 0, outW, outH);
        if (bgMode !== 'transparent') {
          recCtx.fillStyle = bgMode;
          recCtx.fillRect(0, 0, outW, outH);
        }
        recCtx.save();
        recCtx.imageSmoothingEnabled = !state.pixelArt;
        recCtx.scale(exportScale, exportScale);
        drawFrameToContext(recCtx, seq[i], state.frameOutW, state.frameOutH, 1);
        recCtx.restore();
        await new Promise((r) => setTimeout(r, frameInterval));
      }
    }

    recorder.stop();
    await donePromise;
    showToast('WebM 视频导出成功！', 2500);
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ---------- 事件绑定 ----------

  function bindEvents() {
    // 文件选择
    els.fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        loadFile(e.target.files[0]);
        e.target.value = '';
      }
    });

    // 拖拽上传
    ['dragenter', 'dragover'].forEach((evt) => {
      els.dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        els.dropZone.classList.add('drag-over');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      els.dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        els.dropZone.classList.remove('drag-over');
      });
    });
    els.dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      globalDragCounter = 0;
      document.body.classList.remove('global-dragging');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) loadFile(file);
    });

    // 全窗口任意位置拖入图片/GIF（防止拖偏时浏览器直接打开文件覆盖页面）
    let globalDragCounter = 0;
    const isFileDrag = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');

    window.addEventListener('dragenter', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      globalDragCounter++;
      document.body.classList.add('global-dragging');
    });
    window.addEventListener('dragover', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
    });
    window.addEventListener('dragleave', (e) => {
      if (!isFileDrag(e)) return;
      globalDragCounter = Math.max(0, globalDragCounter - 1);
      if (globalDragCounter === 0) {
        document.body.classList.remove('global-dragging');
      }
    });
    window.addEventListener('drop', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      globalDragCounter = 0;
      document.body.classList.remove('global-dragging');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) loadFile(file);
    });

    // Ctrl + V 剪贴板粘贴图片
    window.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          loadFile(item.getAsFile());
          break;
        }
      }
    });

    // 原图画布点击切换对应帧启用状态（仅在显示切分框时生效，防止误点）
    els.sheetCanvas.addEventListener('click', (e) => {
      if (!state.sourceImage || !state.showBoxes || state.frames.length === 0) return;
      const rect = els.sheetCanvas.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * els.sheetCanvas.width;
      const sy = ((e.clientY - rect.top) / rect.height) * els.sheetCanvas.height;

      const hit = state.frames.find((f) => sx >= f.x && sx <= f.x + f.w && sy >= f.y && sy <= f.y + f.h);
      if (hit) {
        hit.enabled = !hit.enabled;
        updateControlsAvailability();
        renderSheetCanvas();
        renderTimeline();
        renderPreviewFrame();
      }
    });

    els.showBoxesToggle.addEventListener('change', (e) => {
      state.showBoxes = e.target.checked;
      renderSheetCanvas();
    });

    // 重新自动识别：若当前处于手动行列，自动切回智能网格再检测
    els.redetectBtn.addEventListener('click', () => {
      if (state.mode === 'manual-grid') {
        state.mode = 'auto-grid';
        els.modeSegment.querySelectorAll('.seg-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.mode === 'auto-grid');
        });
      }
      runSlicing(true);
    });

    // 时间轴支持滚轮横向滚动
    els.timelineStrip.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        els.timelineStrip.scrollLeft += e.deltaY;
      }
    }, { passive: false });

    // 时间轴快捷操作
    els.enableAllBtn.addEventListener('click', () => {
      state.frames.forEach((f) => (f.enabled = true));
      updateControlsAvailability();
      renderSheetCanvas();
      renderTimeline();
      renderPreviewFrame();
    });

    els.reverseOrderBtn.addEventListener('click', () => {
      state.frames.reverse();
      renderSheetCanvas();
      renderTimeline();
      renderPreviewFrame();
    });

    // 播放控制
    els.playPauseBtn.addEventListener('click', () => {
      state.isPlaying = !state.isPlaying;
      els.playPauseBtn.textContent = state.isPlaying ? '⏸' : '▶';
    });

    els.prevFrameBtn.addEventListener('click', () => {
      const seq = getPlaybackSequence();
      if (seq.length === 0) return;
      state.isPlaying = false;
      els.playPauseBtn.textContent = '▶';
      state.playCursor = (state.playCursor - 1 + seq.length) % seq.length;
      renderPreviewFrame();
      renderSheetCanvas();
    });

    els.nextFrameBtn.addEventListener('click', () => {
      const seq = getPlaybackSequence();
      if (seq.length === 0) return;
      state.isPlaying = false;
      els.playPauseBtn.textContent = '▶';
      state.playCursor = (state.playCursor + 1) % seq.length;
      renderPreviewFrame();
      renderSheetCanvas();
    });

    // 空格键快捷播放/暂停（捕获阶段拦截，避免被已聚焦的按钮重复触发或占用）
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.repeat) return;
      if (els.spriteView.hidden) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (els.playPauseBtn.disabled) return;

      e.preventDefault();
      e.stopPropagation();
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
        document.activeElement.blur();
      }
      state.isPlaying = !state.isPlaying;
      els.playPauseBtn.textContent = state.isPlaying ? '⏸' : '▶';
    }, true);

    els.onionSkinToggle.addEventListener('change', (e) => {
      state.onionSkin = e.target.checked;
      renderPreviewFrame();
    });

    els.guideLineToggle.addEventListener('change', (e) => {
      state.guideLine = e.target.checked;
      renderPreviewFrame();
    });

    els.pixelArtToggle.addEventListener('change', (e) => {
      state.pixelArt = e.target.checked;
      renderPreviewFrame();
    });

    // 预览背景切换
    document.querySelectorAll('.bg-dot').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.bg-dot').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const bg = btn.dataset.bg;
        els.previewStage.className = 'preview-stage ' + (bg === 'checker' ? 'checkerboard' : `bg-${bg}`);
      });
    });

    // 切分模式切换
    els.modeSegment.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        els.modeSegment.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.mode = btn.dataset.mode;

        const isIsland = state.mode === 'auto-island';
        els.manualGridControls.style.display = isIsland ? 'none' : 'grid';
        els.islandMergeControl.style.display = isIsland ? 'flex' : 'none';
        if (isIsland && state.alignMode === 'original') {
          state.alignMode = 'bottom-center';
          els.alignModeSelect.value = 'bottom-center';
          state.autoSwitchedAlign = true;
        } else if (!isIsland && state.autoSwitchedAlign) {
          state.alignMode = 'original';
          els.alignModeSelect.value = 'original';
          state.autoSwitchedAlign = false;
        }
        runSlicing(state.mode === 'auto-grid');
      });
    });

    // 手动行列输入
    const onGridInput = () => {
      state.cols = Math.max(1, Math.min(64, parseInt(els.colsInput.value, 10) || 1));
      state.rows = Math.max(1, Math.min(64, parseInt(els.rowsInput.value, 10) || 1));
      if (state.mode === 'auto-grid') {
        state.mode = 'manual-grid';
        els.modeSegment.querySelectorAll('.seg-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.mode === 'manual-grid');
        });
      }
      runSlicing(false);
    };
    els.colsInput.addEventListener('change', onGridInput);
    els.rowsInput.addEventListener('change', onGridInput);

    els.mergeGapRange.addEventListener('input', (e) => {
      state.mergeGap = parseInt(e.target.value, 10);
      els.mergeGapVal.textContent = `${state.mergeGap} px`;
      if (state.mode === 'auto-island') runSlicing(false);
    });

    els.skipEmptyToggle.addEventListener('change', (e) => {
      state.skipEmpty = e.target.checked;
      runSlicing(false);
    });

    // 播放与对齐参数
    els.fpsRange.addEventListener('input', (e) => {
      state.fps = parseInt(e.target.value, 10);
      updateTimingAndExportMeta();
    });

    els.scaleRange.addEventListener('input', (e) => {
      state.scale = parseInt(e.target.value, 10);
      els.scaleVal.textContent = `${state.scale}%`;
      renderPreviewFrame();
    });

    els.playModeSelect.addEventListener('change', (e) => {
      state.playMode = e.target.value;
      state.playCursor = 0;
      updateTimingAndExportMeta();
      renderPreviewFrame();
    });

    els.exportScaleSelect.addEventListener('change', () => {
      updateTimingAndExportMeta();
    });

    els.alignModeSelect.addEventListener('change', (e) => {
      state.alignMode = e.target.value;
      state.autoSwitchedAlign = false;
      computeOutputDimensions();
      renderPreviewFrame();
    });

    // 纯色抠图
    els.chromaKeyToggle.addEventListener('change', (e) => {
      state.chromaKey = e.target.checked;
      els.chromaOptions.style.display = state.chromaKey ? 'block' : 'none';
      runSlicing(state.mode === 'auto-grid');
    });

    els.keyColorInput.addEventListener('input', (e) => {
      state.keyColor = e.target.value;
      if (state.chromaKey) runSlicing(false);
    });

    els.pickTopLeftBtn.addEventListener('click', () => {
      if (!state.sourceImage) return;
      const tmp = document.createElement('canvas');
      tmp.width = 1;
      tmp.height = 1;
      const tCtx = tmp.getContext('2d');
      tCtx.drawImage(state.sourceImage, 0, 0, 1, 1, 0, 0, 1, 1);
      const px = tCtx.getImageData(0, 0, 1, 1).data;
      if (px[3] < 16) {
        showToast('原图左上角本身已是透明，无需抠图', 2400);
        return;
      }
      state.keyColor = rgbToHex(px[0], px[1], px[2]);
      els.keyColorInput.value = state.keyColor;
      if (state.chromaKey) runSlicing(false);
    });

    els.toleranceRange.addEventListener('input', (e) => {
      state.tolerance = parseInt(e.target.value, 10);
      els.toleranceVal.textContent = state.tolerance;
      if (state.chromaKey) runSlicing(false);
    });

    // 导出按钮
    els.exportGifBtn.addEventListener('click', exportGif);
    els.exportWebmBtn.addEventListener('click', exportWebm);

    // 顶部双模式 Tab 切换
    els.appModeTabs.querySelectorAll('.mode-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchAppView(tab.dataset.view));
    });

    // GIF 拆帧事件绑定
    els.gifFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        loadGifFile(e.target.files[0]);
        e.target.value = '';
      }
    });

    ['dragenter', 'dragover'].forEach((evt) => {
      els.gifDropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        els.gifDropZone.classList.add('drag-over');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      els.gifDropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        els.gifDropZone.classList.remove('drag-over');
      });
    });
    els.gifDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      globalDragCounter = 0;
      document.body.classList.remove('global-dragging');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) loadGifFile(file);
    });

    els.splitFromCurrentBtn.addEventListener('click', generateGifFromCurrentAndSplit);

    els.splitSelectAllBtn.addEventListener('click', () => {
      splitState.frames.forEach((f) => (f.selected = true));
      renderSplitFramesGrid();
      renderSplitSheetPreview();
      updateSplitControls();
    });

    els.splitInvertBtn.addEventListener('click', () => {
      splitState.frames.forEach((f) => (f.selected = !f.selected));
      renderSplitFramesGrid();
      renderSplitSheetPreview();
      updateSplitControls();
    });

    els.splitKeepOddBtn.addEventListener('click', () => {
      splitState.frames.forEach((f, idx) => (f.selected = idx % 2 === 0));
      renderSplitFramesGrid();
      renderSplitSheetPreview();
      updateSplitControls();
    });

    els.splitColsMode.addEventListener('change', (e) => {
      splitState.colsMode = e.target.value;
      els.splitColsInput.disabled = splitState.colsMode !== 'custom';
      renderSplitSheetPreview();
    });

    els.splitColsInput.addEventListener('change', (e) => {
      splitState.customCols = Math.max(1, Math.min(64, parseInt(e.target.value, 10) || 1));
      renderSplitSheetPreview();
    });

    els.splitPaddingRange.addEventListener('input', (e) => {
      splitState.padding = parseInt(e.target.value, 10);
      els.splitPaddingVal.textContent = `${splitState.padding} px`;
      renderSplitSheetPreview();
    });

    els.splitBgSelect.addEventListener('change', (e) => {
      splitState.bg = e.target.value;
      renderSplitSheetPreview();
    });

    // GIF 拆帧页右侧「拼图 / 动图」双预览切换
    els.splitPreviewTabs.querySelectorAll('.mini-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        els.splitPreviewTabs.querySelectorAll('.mini-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        splitState.previewMode = tab.dataset.preview;
        const isAnim = splitState.previewMode === 'anim';
        els.splitSheetCanvas.hidden = isAnim;
        els.splitAnimCanvas.hidden = !isAnim;
        els.splitPreviewTitle.textContent = isAnim ? '拆帧动图实时预览' : '拼合序列帧大图预览';
        if (isAnim) {
          splitState.animCursor = 0;
          splitState.lastAnimTime = performance.now();
          renderSplitAnimFrame();
        } else {
          renderSplitSheetPreview();
        }
      });
    });

    els.exportSheetPngBtn.addEventListener('click', exportSplitSheetPng);
    els.exportSheetPngBtn2.addEventListener('click', exportSplitSheetPng);
    els.exportFramesZipBtn.addEventListener('click', exportSplitFramesZip);
    els.exportFramesZipBtn2.addEventListener('click', exportSplitFramesZip);
    els.sendToSpriteEditorBtn.addEventListener('click', sendSplitSheetToEditor);
  }

  // 初始化入口
  bindEvents();
  requestAnimationFrame(animationLoop);
})();
