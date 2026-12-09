/**
 * 轻量级本地 GIF89a 编码器
 * 支持透明通道、逐帧自适应 255 色调色板以及 LZW 压缩
 */
class SimpleGifEncoder {
  /**
   * @param {number} width 输出宽度
   * @param {number} height 输出高度
   */
  constructor(width, height) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.bytes = [];
    this.started = false;
  }

  /** 写入单字节 */
  writeByte(b) {
    this.bytes.push(b & 0xff);
  }

  /** 写入 16 位小端整数 */
  writeShort(v) {
    this.bytes.push(v & 0xff, (v >> 8) & 0xff);
  }

  /** 写入 ASCII 字符串 */
  writeString(str) {
    for (let i = 0; i < str.length; i++) {
      this.bytes.push(str.charCodeAt(i) & 0xff);
    }
  }

  /** 写入 GIF89a 文件头与无限循环扩展块 */
  start() {
    if (this.started) return;
    this.started = true;

    // 签名与版本
    this.writeString('GIF89a');
    // 逻辑屏幕描述符
    this.writeShort(this.width);
    this.writeShort(this.height);
    // 无全局调色板，颜色分辨率 8 位
    this.writeByte(0x70);
    this.writeByte(0); // 背景色索引
    this.writeByte(0); // 像素宽高比

    // NETSCAPE2.0 循环扩展块（0 表示无限循环）
    this.writeByte(0x21);
    this.writeByte(0xff);
    this.writeByte(11);
    this.writeString('NETSCAPE2.0');
    this.writeByte(3);
    this.writeByte(1);
    this.writeShort(0);
    this.writeByte(0);
  }

  /**
   * 从 RGBA 像素数据构建局部 256 色调色板（索引 255 固定预留给透明像素）
   * 使用 5-5-5 位量化桶统计高频颜色，并用最近色匹配剩余像素
   */
  quantizeFrame(rgba, useTransparency) {
    const pixelCount = this.width * this.height;
    const TRANSPARENT_IDX = 255;
    const maxColors = useTransparency ? 255 : 256;

    // 统计 15-bit 颜色箱（每通道 5 位）的出现频次与 RGB 累加值
    const bucketMap = new Map();
    for (let i = 0; i < pixelCount; i++) {
      const off = i * 4;
      const a = rgba[off + 3];
      if (useTransparency && a < 128) continue;

      const r = rgba[off];
      const g = rgba[off + 1];
      const b = rgba[off + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

      let entry = bucketMap.get(key);
      if (!entry) {
        entry = { count: 0, rSum: 0, gSum: 0, bSum: 0 };
        bucketMap.set(key, entry);
      }
      entry.count++;
      entry.rSum += r;
      entry.gSum += g;
      entry.bSum += b;
    }

    // 按像素频次降序选取最具代表性的颜色
    const sortedBuckets = Array.from(bucketMap.values()).sort((a, b) => b.count - a.count);
    const palette = new Uint8Array(256 * 3);
    const paletteLen = Math.min(maxColors, sortedBuckets.length);

    for (let i = 0; i < paletteLen; i++) {
      const bk = sortedBuckets[i];
      palette[i * 3] = Math.round(bk.rSum / bk.count);
      palette[i * 3 + 1] = Math.round(bk.gSum / bk.count);
      palette[i * 3 + 2] = Math.round(bk.bSum / bk.count);
    }

    // 若整帧全透明，至少保留一个黑色项
    const effectiveLen = Math.max(1, paletteLen);

    // 颜色缓存表，加速重复颜色索引查找
    const indexCache = new Map();
    const indices = new Uint8Array(pixelCount);

    for (let i = 0; i < pixelCount; i++) {
      const off = i * 4;
      const a = rgba[off + 3];
      if (useTransparency && a < 128) {
        indices[i] = TRANSPARENT_IDX;
        continue;
      }

      const r = rgba[off];
      const g = rgba[off + 1];
      const b = rgba[off + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

      let bestIdx = indexCache.get(key);
      if (bestIdx === undefined) {
        bestIdx = 0;
        let minDist = Infinity;
        for (let p = 0; p < effectiveLen; p++) {
          const dr = r - palette[p * 3];
          const dg = g - palette[p * 3 + 1];
          const db = b - palette[p * 3 + 2];
          const dist = dr * dr + dg * dg + db * db;
          if (dist < minDist) {
            minDist = dist;
            bestIdx = p;
            if (dist === 0) break;
          }
        }
        indexCache.set(key, bestIdx);
      }
      indices[i] = bestIdx;
    }

    return { palette, indices, transparentIndex: TRANSPARENT_IDX };
  }

  /**
   * 对索引数组执行 GIF 标准 LZW 压缩并写入子块
   */
  writeLzwImageData(indices) {
    const minCodeSize = 8;
    const clearCode = 1 << minCodeSize; // 256
    const eoiCode = clearCode + 1;      // 257

    this.writeByte(minCodeSize);

    const subBlock = [];
    let bitBuffer = 0;
    let bitCount = 0;

    const flushSubBlock = () => {
      if (subBlock.length === 0) return;
      this.writeByte(subBlock.length);
      for (let i = 0; i < subBlock.length; i++) {
        this.writeByte(subBlock[i]);
      }
      subBlock.length = 0;
    };

    const emitCode = (code, size) => {
      bitBuffer |= code << bitCount;
      bitCount += size;
      while (bitCount >= 8) {
        subBlock.push(bitBuffer & 0xff);
        bitBuffer >>= 8;
        bitCount -= 8;
        if (subBlock.length === 255) {
          flushSubBlock();
        }
      }
    };

    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    const dict = new Map();

    // 起始重置字典
    emitCode(clearCode, codeSize);

    if (indices.length > 0) {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const suffix = indices[i];
        const combinedKey = (prefix << 8) | suffix;
        const found = dict.get(combinedKey);

        if (found !== undefined) {
          prefix = found;
        } else {
          emitCode(prefix, codeSize);

          if (nextCode < 4096) {
            dict.set(combinedKey, nextCode);
            nextCode++;
            if (nextCode > (1 << codeSize) && codeSize < 12) {
              codeSize++;
            }
          } else {
            emitCode(clearCode, codeSize);
            dict.clear();
            codeSize = minCodeSize + 1;
            nextCode = eoiCode + 1;
          }
          prefix = suffix;
        }
      }
      emitCode(prefix, codeSize);
    }

    emitCode(eoiCode, codeSize);

    // 刷新剩余不足 8 位的缓冲位
    if (bitCount > 0) {
      subBlock.push(bitBuffer & 0xff);
    }
    flushSubBlock();
    // 子块结束标志
    this.writeByte(0);
  }

  /**
   * 添加一帧画面
   * @param {ImageData} imageData 画布像素数据
   * @param {number} delayMs 帧间隔（毫秒）
   * @param {boolean} transparent 是否启用透明背景
   */
  addFrame(imageData, delayMs, transparent = true) {
    if (!this.started) this.start();

    const { palette, indices, transparentIndex } = this.quantizeFrame(imageData.data, transparent);
    const delayCs = Math.max(2, Math.round(delayMs / 10));

    // 图形控制扩展块（Disposal=2 恢复背景色，避免透明帧叠影）
    this.writeByte(0x21);
    this.writeByte(0xf9);
    this.writeByte(4);
    const packed = (2 << 2) | (transparent ? 1 : 0);
    this.writeByte(packed);
    this.writeShort(delayCs);
    this.writeByte(transparent ? transparentIndex : 0);
    this.writeByte(0);

    // 图像描述符（启用 256 色局部调色板：0x87）
    this.writeByte(0x2c);
    this.writeShort(0);
    this.writeShort(0);
    this.writeShort(this.width);
    this.writeShort(this.height);
    this.writeByte(0x87);

    // 写入局部调色板（256 * 3 字节）
    for (let i = 0; i < palette.length; i++) {
      this.writeByte(palette[i]);
    }

    // 写入 LZW 压缩后的索引流
    this.writeLzwImageData(indices);
  }

  /** 完成编码并返回 Uint8Array */
  finish() {
    this.writeByte(0x3b); // GIF 结束符
    return new Uint8Array(this.bytes);
  }
}

window.SimpleGifEncoder = SimpleGifEncoder;
