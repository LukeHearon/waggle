/**
 * Reads the display time of every video frame from the index of an MP4 or MOV file. Measuring playback instead is
 * not safe: browsers drop frames, and phone videos have uneven frame timing. Returns null for other kinds of file.
 */
export async function frameTimes(file: Blob): Promise<number[] | null> {
  try {
    for (let at = 0; at + 8 <= file.size;) {
      const h = new DataView(await file.slice(at, at + 16).arrayBuffer());
      let size = h.getUint32(0);
      if (size === 1 && h.byteLength >= 16) size = Number(h.getBigUint64(8));
      if (size === 0) size = file.size - at;
      if (size < 8) return null;
      if (type(h, 4) === 'moov') return fromMoov(new DataView(await file.slice(at, at + size).arrayBuffer()));
      at += size;
    }
  } catch { /* damaged or not an MP4 */ }
  return null;
}

const type = (d: DataView, o: number) => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));

function boxes(d: DataView): Record<string, DataView[]> {
  const out: Record<string, DataView[]> = {};
  for (let o = 0; o + 8 <= d.byteLength;) {
    let size = d.getUint32(o), head = 8;
    if (size === 1) { size = Number(d.getBigUint64(o + 8)); head = 16; }
    if (size === 0) size = d.byteLength - o;
    if (size < head || o + size > d.byteLength) break;
    (out[type(d, o + 4)] ??= []).push(new DataView(d.buffer, d.byteOffset + o + head, size - head));
    o += size;
  }
  return out;
}

function fromMoov(whole: DataView): number[] | null {
  const moov = boxes(new DataView(whole.buffer, whole.byteOffset + 8, whole.byteLength - 8));
  const scale = (d: DataView) => d.getUint32(d.getUint8(0) === 1 ? 20 : 12);
  for (const trak of moov.trak ?? []) {
    const t = boxes(trak), mdia = boxes(t.mdia[0]);
    if (type(mdia.hdlr[0], 8) !== 'vide') continue;
    const unit = scale(mdia.mdhd[0]), stbl = boxes(boxes(mdia.minf[0]).stbl[0]);
    const pts: number[] = [];
    const stts = stbl.stts[0];
    for (let i = 0, time = 0; i < stts.getUint32(4); i++) {
      const count = stts.getUint32(8 + i * 8), delta = stts.getUint32(12 + i * 8);
      for (let k = 0; k < count; k++, time += delta) pts.push(time);
    }
    const ctts = stbl.ctts?.[0];
    if (ctts) for (let i = 0, n = 0; i < ctts.getUint32(4); i++) {
      const count = ctts.getUint32(8 + i * 8), shift = ctts.getInt32(12 + i * 8);
      for (let k = 0; k < count && n < pts.length; k++) pts[n++] += shift;
    }
    // The edit list says where in the track playback starts, and any blank time before it.
    let start = 0, wait = 0;
    const elst = t.edts && boxes(t.edts[0]).elst?.[0];
    if (elst) {
      const v1 = elst.getUint8(0) === 1, row = v1 ? 20 : 12;
      for (let i = 0; i < elst.getUint32(4); i++) {
        const o = 8 + i * row;
        const dur = v1 ? Number(elst.getBigUint64(o)) : elst.getUint32(o), from = v1 ? Number(elst.getBigInt64(o + 8)) : elst.getInt32(o + 4);
        if (from < 0) wait += dur / scale(moov.mvhd[0]); else { start = from; break; }
      }
    }
    const times = pts.filter(p => p >= start).sort((a, b) => a - b).map(p => (p - start) / unit + wait);
    return times.length > 1 ? times : null;
  }
  return null;
}

/** Index of the frame shown at time t. */
export function frameAt(times: number[], t: number) {
  let lo = 0, hi = times.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (times[m] <= t) lo = m; else hi = m - 1; }
  return lo + 1 < times.length && times[lo + 1] - t < (times[lo + 1] - times[lo]) * 0.05 ? lo + 1 : lo;
}
/** A time safely inside frame i, so that rounding cannot land on its neighbour. */
export function insideFrame(times: number[], i: number) {
  const k = Math.min(Math.max(i, 0), times.length - 1);
  const gap = k + 1 < times.length ? times[k + 1] - times[k] : times[k] - times[k - 1];
  return times[k] + gap / 2;
}
