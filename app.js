/* 이미지 도구 — 100% 브라우저 로컬 처리 (서버 전송·외부 라이브러리 없음) */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const els = {
    drop: $('drop'),
    input: $('fileInput'),
    listWrap: $('listWrap'),
    list: $('list'),
    count: $('countLabel'),
    clearAll: $('clearAll'),
    settings: $('settings'),
    format: $('format'),
    formatHint: $('formatHint'),
    quality: $('quality'),
    qualityValue: $('qualityValue'),
    qualityHint: $('qualityHint'),
    resizeMode: $('resizeMode'),
    dimsSetting: $('dimsSetting'),
    widthInput: $('widthInput'),
    heightInput: $('heightInput'),
    keepRatio: $('keepRatio'),
    dimsHint: $('dimsHint'),
    percentSetting: $('percentSetting'),
    percent: $('percent'),
    percentValue: $('percentValue'),
    resetSettings: $('resetSettings'),
    status: $('status'),
    runBtn: $('runBtn'),
    zipBtn: $('zipBtn'),
    summary: $('summary'),
    sumBefore: $('sumBefore'),
    sumAfter: $('sumAfter'),
    sumSave: $('sumSave'),
    toast: $('toast'),
    themeToggle: $('themeToggle'),
    year: $('year'),
    lightbox: $('lightbox'),
    lbImg: $('lbImg'),
    lbTitle: $('lbTitle'),
    lbMeta: $('lbMeta'),
    lbClose: $('lbClose')
  };

  const MAX_SIDE = 12000;        // 브라우저 캔버스 안전 한계
  const DEFAULTS = { format: 'auto', quality: 80, resizeMode: 'none', width: '', height: '', keepRatio: true, percent: 50 };

  /** @type {Array<Entry>} */
  const entries = [];
  let seq = 0;
  let running = false;
  let rerunQueued = false;
  let debounceTimer = null;
  let lastRunAt = 0;
  let hasResults = false;

  // ---------------------------------------------------------------- utilities
  const fmtBytes = (n) => {
    if (!Number.isFinite(n)) return '—';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
    return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 2 : 1)} MB`;
  };
  const fmtPct = (ratio) => {
    const v = Math.round(ratio * 100);
    return `${v < 0 ? '-' : v > 0 ? '+' : ''}${Math.abs(v)}%`;
  };
  const sanitizeName = (name) => name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'image';
  const extFor = (mime) => (mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'img');

  let toastTimer = null;
  function toast(message, isError = false) {
    els.toast.textContent = message;
    els.toast.classList.toggle('err', !!isError);
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
  }

  function setStatus(text, { busy = false, ok = false, err = false, progress = null } = {}) {
    const box = els.status;
    box.hidden = !text;
    box.classList.toggle('ok', ok);
    box.classList.toggle('err', err);
    box.querySelector('.status-text').textContent = text || '';
    const bar = box.querySelector('.progress');
    const fill = box.querySelector('.progress-bar');
    if (progress === null) { bar.hidden = true; }
    else { bar.hidden = false; fill.style.width = `${Math.max(0, Math.min(100, progress))}%`; }
    if (busy) box.querySelector('.spinner').style.display = ''; else box.querySelector('.spinner').style.display = 'none';
  }

  // ---------------------------------------------------------------- settings
  function readSettings() {
    return {
      format: els.format.value,
      quality: Number(els.quality.value),
      resizeMode: els.resizeMode.value,
      width: Number(els.widthInput.value) || 0,
      height: Number(els.heightInput.value) || 0,
      keepRatio: els.keepRatio.checked,
      percent: Number(els.percent.value)
    };
  }

  function paintRange(el) {
    const min = Number(el.min) || 0;
    const max = Number(el.max) || 100;
    const pct = ((Number(el.value) - min) / (max - min)) * 100;
    el.style.setProperty('--fill', `${pct}%`);
  }

  function syncSettingUI() {
    const s = readSettings();
    els.qualityValue.textContent = `${s.quality}%`;
    els.percentValue.textContent = `${s.percent}%`;
    paintRange(els.quality);
    paintRange(els.percent);

    els.dimsSetting.classList.toggle('is-hidden', s.resizeMode !== 'dimensions');
    els.percentSetting.classList.toggle('is-hidden', s.resizeMode !== 'percent');

    const png = s.format === 'image/png';
    els.quality.disabled = png;
    els.qualityHint.textContent = png
      ? 'PNG는 무손실이라 품질 값이 적용되지 않습니다. 사진에는 JPG·WebP가 유리합니다.'
      : s.format === 'image/webp'
        ? 'WebP에 적용됩니다. 75~85면 육안 차이가 거의 없습니다.'
        : 'JPG·WebP에 적용됩니다. 75~85면 육안 차이가 거의 없습니다.';

    const mode = s.resizeMode;
    els.formatHint.textContent =
      s.format === 'auto' ? '원본 형식을 그대로 두고 용량만 줄입니다.'
      : s.format === 'image/webp' ? '같은 화질에서 가장 작습니다. 최신 브라우저·블로그·SNS에서 지원됩니다.'
      : s.format === 'image/jpeg' ? '호환성이 가장 좋습니다. 투명 배경은 흰색으로 채워집니다.'
      : '무손실·투명 배경 지원. 사진을 PNG로 저장하면 용량이 커질 수 있습니다.';

    els.dimsHint.textContent = s.keepRatio
      ? (s.width || s.height
        ? '입력한 값에 맞춰 비율을 유지하며 줄입니다.'
        : '가로나 세로 중 하나만 입력하면 나머지는 자동 계산됩니다.')
      : '입력한 가로·세로 크기로 정확히 맞춥니다. 비율이 달라질 수 있습니다.';
  }

  function scheduleRerun(force = false) {
    if (!entries.length) { syncSettingUI(); return; }
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (running) { rerunQueued = true; return; }
      if (force || hasResults) runAll();
    }, 380);
    syncSettingUI();
  }

  // ---------------------------------------------------------------- image load
  async function loadImage(file) {
    if ('createImageBitmap' in window) {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        return { source: bmp, width: bmp.width, height: bmp.height, revoke: null };
      } catch (_) { /* fall back below */ }
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('decode'));
      img.src = url;
    });
    return { source: img, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, revoke: url };
  }

  // ---------------------------------------------------------------- list UI
  function createEntryEl(entry) {
    const li = document.createElement('li');
    li.className = 'img-item';
    li.dataset.id = String(entry.id);

    const body = document.createElement('div');
    body.className = 'img-item-body';

    const thumb = document.createElement('button');
    thumb.type = 'button';
    thumb.className = 'img-thumb';
    thumb.title = '미리보기';
    thumb.setAttribute('aria-label', `${entry.name} 미리보기`);
    const timg = document.createElement('img');
    timg.alt = '';
    timg.decoding = 'async';
    timg.src = entry.thumbUrl;
    thumb.appendChild(timg);
    thumb.addEventListener('click', () => openLightbox(entry));

    const info = document.createElement('div');
    info.className = 'img-info';
    const nameRow = document.createElement('div');
    nameRow.className = 'name-row';
    const name = document.createElement('span');
    name.className = 'file-name';
    name.textContent = entry.name;
    name.title = entry.name;
    const badge = document.createElement('span');
    badge.className = 'img-badge';
    badge.textContent = '결과';
    badge.hidden = true;
    nameRow.append(name, badge);
    const dims = document.createElement('span');
    dims.className = 'img-dims';
    dims.textContent = `${entry.width}×${entry.height} · ${fmtBytes(entry.file.size)}`;
    const result = document.createElement('span');
    result.className = 'img-result pending';
    result.textContent = '대기 중';
    info.append(nameRow, dims, result);

    const actions = document.createElement('div');
    actions.className = 'img-actions';
    const dl = document.createElement('button');
    dl.type = 'button';
    dl.className = 'btn-dl';
    dl.disabled = true;
    dl.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M4 21h16"/></svg>저장';
    dl.addEventListener('click', () => downloadEntry(entry));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn danger';
    del.title = '목록에서 빼기';
    del.setAttribute('aria-label', `${entry.name} 목록에서 빼기`);
    del.textContent = '✕';
    del.addEventListener('click', () => removeEntry(entry));
    actions.append(dl, del);

    body.append(thumb, info, actions);
    li.appendChild(body);

    entry.el = { li, thumb, img: timg, dims, result, dl, del, badge };
    return li;
  }

  function updateCount() {
    const total = entries.reduce((n, e) => n + e.file.size, 0);
    els.count.textContent = `${entries.length}장 · 총 ${fmtBytes(total)}`;
    els.listWrap.hidden = entries.length === 0;
    els.settings.hidden = entries.length === 0;
    els.runBtn.disabled = entries.length === 0 || running;
  }

  function setEntryProcessing(entry) {
    entry.el.li.classList.add('is-processing');
    entry.el.li.classList.remove('is-done', 'is-error');
    entry.el.result.className = 'img-result pending';
    entry.el.result.textContent = '변환 중…';
    entry.el.dl.disabled = true;
  }

  function renderEntryResult(entry, result) {
    const { li, thumb, img, dims, result: resultEl, dl } = entry.el;
    li.classList.remove('is-processing', 'is-error');
    li.classList.add('is-done');

    const before = entry.file.size;
    const after = result.blob.size;
    const ratio = before ? (after - before) / before : 0;

    dims.textContent = `${entry.width}×${entry.height} → ${result.width}×${result.height} · ${fmtBytes(before)}`;

    resultEl.className = 'img-result';
    resultEl.innerHTML = '';
    const b = document.createElement('span'); b.textContent = fmtBytes(before);
    const arrow = document.createElement('span'); arrow.className = 'arrow'; arrow.textContent = '→';
    const a = document.createElement('span'); a.className = 'after'; a.textContent = fmtBytes(after);
    const d = document.createElement('span');
    d.className = `delta ${ratio <= 0 ? 'down' : 'up'}`;
    if (result.kept) {
      d.textContent = '원본 유지';
      d.title = '다시 저장하면 용량이 커져서 원본 파일을 그대로 제공합니다.';
    } else {
      d.textContent = fmtBytes(after) === fmtBytes(before) && ratio === 0 ? '동일' : fmtPct(ratio);
    }
    resultEl.append(b, arrow, a, d);

    if (entry.thumbUrlResult) URL.revokeObjectURL(entry.thumbUrlResult);
    entry.thumbUrlResult = result.url;
    img.src = result.url;
    entry.el.badge.hidden = false;
    thumb.disabled = false;
    dl.disabled = false;
    entry.error = null;
  }

  function renderEntryError(entry, message) {
    entry.el.li.classList.remove('is-processing');
    entry.el.li.classList.add('is-error');
    entry.el.result.className = 'img-result';
    entry.el.result.textContent = message;
    entry.el.dl.disabled = true;
    entry.el.badge.hidden = true;
  }

  // ---------------------------------------------------------------- processing
  function targetSize(w, h, s) {
    const clamp = (v) => Math.max(1, Math.min(MAX_SIDE, Math.round(v)));
    if (s.resizeMode === 'percent') {
      const k = Math.max(1, Math.min(100, s.percent)) / 100;
      return [clamp(w * k), clamp(h * k)];
    }
    if (s.resizeMode === 'dimensions') {
      const W = s.width > 0 ? s.width : 0;
      const H = s.height > 0 ? s.height : 0;
      if (!W && !H) return [w, h];
      if (s.keepRatio) {
        if (W && H) {
          const k = Math.min(W / w, H / h);
          return [clamp(w * k), clamp(h * k)];
        }
        if (W) return [clamp(W), clamp((h * W) / w)];
        return [clamp((w * H) / h), clamp(H)];
      }
      return [clamp(W || w), clamp(H || h)];
    }
    return [w, h];
  }

  function outputMime(entry, s) {
    if (s.format !== 'auto') return s.format;
    const t = (entry.file.type || '').toLowerCase();
    if (t === 'image/jpeg' || t === 'image/webp' || t === 'image/png') return t;
    if (t === 'image/gif') return 'image/png';
    return 'image/jpeg';
  }

  function encodeCanvas(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      const done = (blob) => (blob ? resolve(blob) : reject(new Error('encode')));
      try {
        if (canvas.toBlob) canvas.toBlob(done, mime, quality);
        else {
          const data = canvas.toDataURL(mime, quality).split(',')[1];
          const bin = atob(data);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: mime }));
        }
      } catch (e) { reject(e); }
    });
  }

  async function processEntry(entry, s) {
    const [tw, th] = targetSize(entry.width, entry.height, s);
    const mime = outputMime(entry, s);
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d', { alpha: mime !== 'image/jpeg' });
    if (!ctx) throw new Error('canvas');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, tw, th);
    }
    ctx.drawImage(entry.source, 0, 0, tw, th);

    const quality = mime === 'image/png' ? undefined : Math.max(0.1, Math.min(1, s.quality / 100));
    let blob = await encodeCanvas(canvas, mime, quality);
    let actualMime = mime;

    // 브라우저가 요청한 형식을 지원하지 않으면(예: 구형 Safari의 WebP) JPEG로 대체
    if (blob.type && blob.type !== mime && !(mime === 'image/jpeg' && blob.type === 'image/jpg')) {
      actualMime = blob.type;
    }
    if (!blob.type) {
      actualMime = mime;
    }

    const base = sanitizeName(entry.name);
    const filename = `${base}-${tw}x${th}.${extFor(actualMime)}`;

    // 같은 형식·같은 크기인데 다시 저장한 결과가 더 크다면 원본을 그대로 씁니다.
    // (이미 최적화된 PNG·JPG를 다시 인코딩해 용량이 늘어나는 것을 막습니다.)
    const sameFormat = (entry.file.type || '').toLowerCase() === actualMime;
    const sameSize = tw === entry.width && th === entry.height;
    if (sameFormat && sameSize && blob.size >= entry.file.size) {
      return {
        blob: entry.file,
        mime: actualMime,
        width: tw,
        height: th,
        filename,
        url: URL.createObjectURL(entry.file),
        kept: true
      };
    }

    return {
      blob,
      mime: actualMime,
      width: tw,
      height: th,
      filename,
      url: URL.createObjectURL(blob)
    };
  }

  async function runAll() {
    if (running) { rerunQueued = true; return; }
    if (!entries.length) return;

    const s = readSettings();
    const active = entries.slice();
    running = true;
    rerunQueued = false;
    els.runBtn.disabled = true;
    els.zipBtn.hidden = true;
    els.summary.hidden = true;
    hasResults = false;

    let done = 0;
    let failed = 0;
    let before = 0;
    let after = 0;

    setStatus(`${active.length}장 변환 중…`, { busy: true, progress: 0 });

    for (const entry of active) {
      setEntryProcessing(entry);
      try {
        const result = await processEntry(entry, s);
        if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
        entry.result = result;
        renderEntryResult(entry, result);
        before += entry.file.size;
        after += result.blob.size;
        done++;
      } catch (err) {
        failed++;
        renderEntryError(entry, '변환할 수 없는 이미지입니다');
      }
      setStatus(`${active.length}장 변환 중…`, {
        busy: true,
        progress: ((done + failed) / active.length) * 100
      });
    }

    running = false;
    lastRunAt = Date.now();

    if (done) {
      hasResults = true;
      const ratio = before ? (after - before) / before : 0;
      els.sumBefore.textContent = fmtBytes(before);
      els.sumAfter.textContent = fmtBytes(after);
      els.sumSave.textContent = ratio === 0 ? '변화 없음' : `${fmtPct(ratio)} (${fmtBytes(Math.abs(before - after))} ${before >= after ? '절감' : '증가'})`;
      els.sumSave.classList.toggle('up', ratio > 0);
      els.summary.hidden = false;
      els.zipBtn.hidden = done < 2;
      setStatus(
        failed
          ? `${done}장 완료 · ${failed}장 실패 · ${fmtBytes(before)} → ${fmtBytes(after)}`
          : `${done}장 완료 · ${fmtBytes(before)} → ${fmtBytes(after)} (${fmtPct(ratio)})`,
        { ok: !failed, err: failed > 0 }
      );
    } else {
      setStatus(failed ? '변환에 실패했습니다. 다른 이미지로 시도해 주세요.' : '', { err: true });
    }

    updateCount();
    els.runBtn.disabled = entries.length === 0;

    if (rerunQueued) {
      rerunQueued = false;
      runAll();
    }
  }

  // ---------------------------------------------------------------- files
  async function addFiles(fileList) {
    const picked = Array.from(fileList || []);
    if (!picked.length) return;
    const images = [];
    let skipped = 0;
    for (const f of picked) {
      if (!/^image\//i.test(f.type || '')) { skipped++; continue; }
      if (entries.some((e) => e.file.name === f.name && e.file.size === f.size && e.file.lastModified === f.lastModified)) continue;
      images.push(f);
    }
    if (!images.length) {
      toast(skipped ? '이미지 파일이 아닙니다.' : '이미 추가된 파일입니다.', true);
      return;
    }

    let added = 0;
    for (const file of images) {
      const entry = {
        id: ++seq,
        file,
        name: file.name,
        width: 0,
        height: 0,
        source: null,
        thumbUrl: URL.createObjectURL(file),
        thumbUrlResult: null,
        result: null,
        error: null,
        el: null
      };
      try {
        const loaded = await loadImage(file);
        entry.source = loaded.source;
        entry.width = loaded.width;
        entry.height = loaded.height;
        if (loaded.revoke) entry.thumbUrlSource = loaded.revoke;
        if (!entry.width || !entry.height) throw new Error('size');
      } catch (_) {
        URL.revokeObjectURL(entry.thumbUrl);
        skipped++;
        continue;
      }
      entries.push(entry);
      els.list.appendChild(createEntryEl(entry));
      added++;
    }

    updateCount();
    syncSettingUI();
    if (!added) { toast('이미지를 열 수 없습니다.', true); return; }
    if (skipped) toast(`${skipped}개 파일은 이미지가 아니거나 열 수 없어 건너뛰었습니다.`, true);

    // 올리자마자 현재 설정으로 변환해 전후 용량을 보여줍니다.
    runAll();
  }

  function releaseEntry(entry) {
    if (entry.thumbUrl) URL.revokeObjectURL(entry.thumbUrl);
    if (entry.thumbUrlResult) URL.revokeObjectURL(entry.thumbUrlResult);
    if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
    if (entry.thumbUrlSource) URL.revokeObjectURL(entry.thumbUrlSource);
  }

  function removeEntry(entry) {
    const i = entries.indexOf(entry);
    if (i === -1) return;
    entries.splice(i, 1);
    releaseEntry(entry);
    entry.el.li.remove();
    updateCount();
    if (!entries.length) resetWorkspace();
    else if (hasResults) scheduleRerun(true);
  }

  function clearAll() {
    for (const e of entries) releaseEntry(e);
    entries.length = 0;
    els.list.innerHTML = '';
    resetWorkspace();
  }

  function resetWorkspace() {
    hasResults = false;
    els.listWrap.hidden = true;
    els.settings.hidden = true;
    els.summary.hidden = true;
    els.zipBtn.hidden = true;
    els.runBtn.disabled = true;
    els.count.textContent = '0장';
    setStatus('');
  }

  function downloadEntry(entry) {
    if (!entry.result) return;
    downloadBlob(entry.result.blob, entry.result.filename);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 20000);
  }

  // ---------------------------------------------------------------- ZIP (store only, no dependency)
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function dosDateTime(d) {
    const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((Math.floor(d.getSeconds() / 2)) & 0x1f);
    const date = (((d.getFullYear() - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
    return { time, date };
  }

  async function buildZip(items) {
    const enc = new TextEncoder();
    const now = new Date();
    const { time, date } = dosDateTime(now);
    const chunks = [];
    const central = [];
    let offset = 0;
    const used = new Map();

    for (const item of items) {
      const data = new Uint8Array(await item.blob.arrayBuffer());
      let name = item.name;
      const count = used.get(name) || 0;
      if (count) name = name.replace(/(\.[^.]*)?$/, `-${count + 1}$1`);
      used.set(item.name, count + 1);

      const nameBytes = enc.encode(name);
      const crc = crc32(data);

      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true);
      lh.setUint16(12, date, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true);
      lh.setUint32(22, data.length, true);
      lh.setUint16(26, nameBytes.length, true);
      lh.setUint16(28, 0, true);
      const lhBytes = new Uint8Array(lh.buffer);
      chunks.push(lhBytes, nameBytes, data);

      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true);
      ch.setUint16(14, date, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true);
      ch.setUint32(24, data.length, true);
      ch.setUint16(28, nameBytes.length, true);
      ch.setUint16(30, 0, true);
      ch.setUint16(32, 0, true);
      ch.setUint16(34, 0, true);
      ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), nameBytes);

      offset += 30 + nameBytes.length + data.length;
    }

    const centralSize = central.reduce((n, c) => n + c.length, 0);
    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true);
    eocd.setUint16(4, 0, true);
    eocd.setUint16(6, 0, true);
    eocd.setUint16(8, items.length, true);
    eocd.setUint16(10, items.length, true);
    eocd.setUint32(12, centralSize, true);
    eocd.setUint32(16, offset, true);
    eocd.setUint16(20, 0, true);

    return new Blob([...chunks, ...central, new Uint8Array(eocd.buffer)], { type: 'application/zip' });
  }

  async function downloadZip() {
    const ready = entries.filter((e) => e.result);
    if (!ready.length) return;
    if (ready.length < 2) { toast('한 장뿐이라 ZIP 대신 개별 저장을 사용하세요.'); return; }
    els.zipBtn.disabled = true;
    try {
      setStatus(`ZIP 만드는 중… (${ready.length}장)`, { busy: true });
      const blob = await buildZip(ready.map((e) => ({ name: e.result.filename, blob: e.result.blob })));
      downloadBlob(blob, `image-tools-${ready.length}.zip`);
      setStatus(`ZIP 완료 · ${ready.length}장 · ${fmtBytes(blob.size)}`, { ok: true });
    } catch (err) {
      console.error(err);
      setStatus('ZIP을 만들지 못했습니다. 개별 저장을 이용해 주세요.', { err: true });
    } finally {
      els.zipBtn.disabled = false;
    }
  }

  // ---------------------------------------------------------------- preview
  function openLightbox(entry) {
    const result = entry.result;
    els.lbImg.src = result ? result.url : entry.thumbUrl;
    els.lbTitle.textContent = entry.name;
    els.lbMeta.textContent = result
      ? `${result.width}×${result.height} · ${fmtBytes(result.blob.size)} · ${result.mime.replace('image/', '').toUpperCase()}${entry.file.size ? ` (원본 ${fmtBytes(entry.file.size)})` : ''}`
      : `${entry.width}×${entry.height} · ${fmtBytes(entry.file.size)} · 원본`;
    els.lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
    els.lbClose.focus();
  }

  function closeLightbox() {
    els.lightbox.hidden = true;
    els.lbImg.removeAttribute('src');
    document.body.style.overflow = '';
  }

  // ---------------------------------------------------------------- events
  function bind() {
    const openPicker = () => els.input.click();
    els.drop.addEventListener('click', openPicker);
    els.drop.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(); }
    });
    els.input.addEventListener('change', () => {
      addFiles(els.input.files);
      els.input.value = '';
    });

    ['dragenter', 'dragover'].forEach((type) => {
      els.drop.addEventListener(type, (e) => {
        e.preventDefault();
        els.drop.classList.add('is-drag');
      });
    });
    ['dragleave', 'dragend'].forEach((type) => {
      els.drop.addEventListener(type, () => els.drop.classList.remove('is-drag'));
    });
    els.drop.addEventListener('drop', (e) => {
      e.preventDefault();
      els.drop.classList.remove('is-drag');
      if (e.dataTransfer) addFiles(e.dataTransfer.files);
    });
    // 페이지 어디에 놓아도 브라우저가 이미지 파일을 열지 않도록
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      if (!els.drop.contains(e.target)) e.preventDefault();
    });

    els.format.addEventListener('change', () => scheduleRerun());
    els.quality.addEventListener('input', () => scheduleRerun());
    els.resizeMode.addEventListener('change', () => {
      syncSettingUI();
      scheduleRerun();
    });
    els.widthInput.addEventListener('input', () => { syncSettingUI(); scheduleRerun(); });
    els.heightInput.addEventListener('input', () => { syncSettingUI(); scheduleRerun(); });
    els.keepRatio.addEventListener('change', () => { syncSettingUI(); scheduleRerun(); });
    els.percent.addEventListener('input', () => scheduleRerun());

    els.resetSettings.addEventListener('click', () => {
      els.format.value = DEFAULTS.format;
      els.quality.value = String(DEFAULTS.quality);
      els.resizeMode.value = DEFAULTS.resizeMode;
      els.widthInput.value = '';
      els.heightInput.value = '';
      els.keepRatio.checked = DEFAULTS.keepRatio;
      els.percent.value = String(DEFAULTS.percent);
      syncSettingUI();
      scheduleRerun(true);
    });

    els.runBtn.addEventListener('click', () => runAll());
    els.zipBtn.addEventListener('click', downloadZip);
    els.clearAll.addEventListener('click', clearAll);
    els.lbClose.addEventListener('click', closeLightbox);
    els.lightbox.addEventListener('click', (e) => { if (e.target === els.lightbox) closeLightbox(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !els.lightbox.hidden) closeLightbox();
    });

    els.themeToggle.addEventListener('click', () => {
      const root = document.documentElement;
      const current = root.getAttribute('data-theme');
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const next = current ? (current === 'dark' ? 'light' : 'dark') : (prefersDark ? 'light' : 'dark');
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('imgtools-theme', next); } catch (_) {}
    });
  }

  function initTheme() {
    try {
      const saved = localStorage.getItem('imgtools-theme');
      if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);
    } catch (_) {}
  }

  function init() {
    initTheme();
    bind();
    if (els.year) els.year.textContent = String(new Date().getFullYear());
    syncSettingUI();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
