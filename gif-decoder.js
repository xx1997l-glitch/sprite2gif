/**
 * 本地 GIF 拆帧解码器 + 轻量级标准 ZIP 打包器（零外部依赖）
 */
(() => {
  /**
   * 优先使用现代浏览器原生 ImageDecoder API 解析 GIF，
   * 完整保留透明通道、局部调色板、Disposal 合成逻辑及精确帧时长。
   * @param {ArrayBuffer} buffer GIF 二进制数据
   * @returns {Promise<{ width: number, height: number, frames: Array<{ canvas: HTMLCanvasElement, delayMs: number, width: number, height: number }> }>}
   */
  async function decodeWithImageDecoder(buffer) {
    const decoder = new window.ImageDecoder({
      data: buffer,
      type: 'image/gif',
    });

    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const frameCount = track ? track.frameCount : 1;

    const frames = [];
    let width = 0;
    let height = 0;

    for (let i = 0; i < frameCount; i++) {
      const result = await decoder.decode({ frameIndex: i });
      const vf = result.image;
      width = vf.displayWidth || vf.codedWidth;
      height = vf.displayHeight || vf.codedHeight;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(vf, 0, 0, width, height);

      // ImageDecoder 的 duration 单位为微秒
      const delayMs = vf.duration ? Math.max(20, Math.round(vf.duration / 1000)) : 100;
      vf.close();

      frames.push({ canvas, delayMs, width, height });
    }

    decoder.close();
    return { width, height, frames };
  }

  /**
   * 纯 JS 兜底 GIF87a/89a 解码器（当浏览器不支持 ImageDecoder 时自动启用）
   */
  async function decodeWithFallbackParser(buffer) {
    const bytes = new Uint8Array(buffer);
    let pos = 0;

    const readByte = () => bytes[pos++];
    const readShort = () => {
      const v = bytes[pos] | (bytes[pos + 1] << 8);
      pos += 2;
      return v;
    };
    const readSubBlocks = () => {
      const chunks = [];
      let total = 0;
      while (pos < bytes.length) {
        const len = readByte();
        if (len === 0) break;
        const slice = bytes.subarray(pos, pos + len);
        chunks.push(slice);
        total += len;
        pos += len;
      }
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
      }
      return out;
    };

    const header = String.fromCharCode(...bytes.subarray(0, 6));
    if (header !== 'GIF89a' && header !== 'GIF87a') {
      throw new Error('不是有效的 GIF 文件');
    }
    pos = 6;

    const width = readShort();
    const height = readShort();
    const packed = readByte();
    readByte(); // bgColorIndex
    readByte(); // pixelAspectRatio

    let globalColorTable = null;
    if (packed & 0x80) {
      const gctSize = 1 << ((packed & 0x07) + 1);
      globalColorTable = bytes.subarray(pos, pos + gctSize * 3);
      pos += gctSize * 3;
    }

    // 合成画布
    const compCanvas = document.createElement('canvas');
    compCanvas.width = width;
    compCanvas.height = height;
    const compCtx = compCanvas.getContext('2d', { willReadFrequently: true });

    const frames = [];
    let gce = { delayMs: 100, disposal: 0, transparentIndex: -1 };

    while (pos < bytes.length) {
      const blockId = readByte();
      if (blockId === 0x3b) break; // 文件结束

      if (blockId === 0x21) {
        const label = readByte();
        if (label === 0xf9) {
          readByte(); // blockSize = 4
          const gcePacked = readByte();
          const delayCs = readShort();
          const transIdx = readByte();
          readByte(); // terminator
          gce = {
            delayMs: Math.max(20, (delayCs || 10) * 10),
            disposal: (gcePacked >> 2) & 0x07,
            transparentIndex: (gcePacked & 0x01) ? transIdx : -1,
          };
        } else {
          readSubBlocks();
        }
      } else if (blockId === 0x2c) {
        const left = readShort();
        const top = readShort();
        const imgW = readShort();
        const imgH = readShort();
        const imgPacked = readByte();

        let colorTable = globalColorTable;
        if (imgPacked & 0x80) {
          const lctSize = 1 << ((imgPacked & 0x07) + 1);
          colorTable = bytes.subarray(pos, pos + lctSize * 3);
          pos += lctSize * 3;
        }
        const interlaced = Boolean(imgPacked & 0x40);
        const minCodeSize = readByte();
        const lzwData = readSubBlocks();
        const pixels = decodeLzw(minCodeSize, lzwData, imgW * imgH);

        // 若为 Restore to Previous (3)，绘制前先备份当前合成画面
        let prevBackup = null;
        if (gce.disposal === 3) {
          prevBackup = compCtx.getImageData(0, 0, width, height);
        }

        const patch = compCtx.getImageData(left, top, imgW, imgH);
        const pData = patch.data;

        const mapRow = (rowIdx) => {
          if (!interlaced) return rowIdx;
          const passes = [
            { start: 0, step: 8 },
            { start: 4, step: 8 },
            { start: 2, step: 4 },
            { start: 1, step: 2 },
          ];
          let count = 0;
          for (const p of passes) {
            const rowsInPass = Math.ceil((imgH - p.start) / p.step);
            if (rowIdx < count + rowsInPass) {
              return p.start + (rowIdx - count) * p.step;
            }
            count += rowsInPass;
          }
          return rowIdx;
        };

        for (let r = 0; r < imgH; r++) {
          const destRow = mapRow(r);
          for (let c = 0; c < imgW; c++) {
            const idx = pixels[r * imgW + c];
            if (idx === gce.transparentIndex || !colorTable) continue;
            const cOff = idx * 3;
            if (cOff + 2 >= colorTable.length) continue;
            const dstOff = (destRow * imgW + c) * 4;
            pData[dstOff] = colorTable[cOff];
            pData[dstOff + 1] = colorTable[cOff + 1];
            pData[dstOff + 2] = colorTable[cOff + 2];
            pData[dstOff + 3] = 255;
          }
        }
        compCtx.putImageData(patch, left, top);

        // 快照当前帧
        const frameCanvas = document.createElement('canvas');
        frameCanvas.width = width;
        frameCanvas.height = height;
        frameCanvas.getContext('2d').drawImage(compCanvas, 0, 0);
        frames.push({ canvas: frameCanvas, delayMs: gce.delayMs, width, height });

        // 处理 Disposal
        if (gce.disposal === 2) {
          compCtx.clearRect(left, top, imgW, imgH);
        } else if (gce.disposal === 3 && prevBackup) {
          compCtx.putImageData(prevBackup, 0, 0);
        }

        gce = { delayMs: 100, disposal: 0, transparentIndex: -1 };
      } else {
        break;
      }
    }

    return { width, height, frames };
  }

  /** GIF LZW 解码 */
  function decodeLzw(minCodeSize, data, pixelCount) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    const out = new Uint8Array(pixelCount);

    let bitPos = 0;
    const readCode = (size) => {
      let code = 0;
      for (let i = 0; i < size; i++) {
        const byteIdx = bitPos >> 3;
        if (byteIdx >= data.length) return eoiCode;
        const bit = (data[byteIdx] >> (bitPos & 7)) & 1;
        code |= bit << i;
        bitPos++;
      }
      return code;
    };

    let codeSize = minCodeSize + 1;
    let dict = [];
    const resetDict = () => {
      dict = [];
      for (let i = 0; i < clearCode; i++) dict[i] = [i];
      dict[clearCode] = [];
      dict[eoiCode] = [];
      codeSize = minCodeSize + 1;
    };

    resetDict();
    let outPos = 0;
    let prevSeq = null;

    while (outPos < pixelCount) {
      const code = readCode(codeSize);
      if (code === eoiCode) break;
      if (code === clearCode) {
        resetDict();
        prevSeq = null;
        continue;
      }

      let seq;
      if (dict[code]) {
        seq = dict[code];
      } else if (code === dict.length && prevSeq) {
        seq = prevSeq.concat(prevSeq[0]);
      } else {
        break;
      }

      for (let i = 0; i < seq.length && outPos < pixelCount; i++) {
        out[outPos++] = seq[i];
      }

      if (prevSeq && dict.length < 4096) {
        dict.push(prevSeq.concat(seq[0]));
        if (dict.length === (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      }
      prevSeq = seq;
    }
    return out;
  }

  /**
   * 统一 GIF 解码入口
   * @param {ArrayBuffer} buffer
   */
  async function decodeGif(buffer) {
    if (typeof window.ImageDecoder !== 'undefined') {
      try {
        const supported = await window.ImageDecoder.isTypeSupported('image/gif');
        if (supported) {
          return await decodeWithImageDecoder(buffer);
        }
      } catch (err) {
        console.warn('ImageDecoder 解码失败，切换至纯 JS 兜底解码器:', err);
      }
    }
    return await decodeWithFallbackParser(buffer);
  }

  // ---------- 轻量级标准 ZIP 打包器（STORE 无压缩模式，适合 PNG 打包） ----------

  const crcTable = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function calcCrc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  /**
   * 将多个文件打包成标准 ZIP Blob
   * @param {Array<{ name: string, data: Uint8Array }>} files
   * @returns {Blob}
   */
  function createZipBlob(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const file of files) {
      const nameBytes = encoder.encode(file.name);
      const data = file.data;
      const crc = calcCrc32(data);
      const size = data.length;

      // 本地文件头（30 + filename length）
      const localHeader = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(localHeader);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0, true);
      lv.setUint16(8, 0, true); // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(localHeader, 30).set(nameBytes);

      localParts.push(new Uint8Array(localHeader), data);

      // 中央目录记录（46 + filename length）
      const centralHeader = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(centralHeader);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(centralHeader, 46).set(nameBytes);

      centralParts.push(new Uint8Array(centralHeader));
      offset += 30 + nameBytes.length + size;
    }

    const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
      type: 'application/zip',
    });
  }

  window.SimpleGifDecoder = { decodeGif, createZipBlob };
})();
