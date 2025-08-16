// Smart Profile Photo (BG + Suit) — FIXED
// - Correct Human constructor
// - Backend fallback (webgl→wasm) & warmup
// - Robust segmentation drawing (draw.tensor)
// - Better error messages

(() => {
  const status = (msg) => {
    const el = document.getElementById('status');
    el.textContent = msg || '';
  };

  // Human.js configuration
  const humanConfig = {
    backend: 'webgl',
    debug: false,
    // Ensure trailing slash for model path:
    modelBasePath: 'https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.5/models/',
    face: { enabled: false }, // not needed here
    hand: { enabled: false },
    object: { enabled: false },
    gesture: { enabled: false },
    body: { enabled: true }, // pose keypoints for shoulders
    segmentation: { enabled: true, mode: 'foreground', ratio: 0.6 }, // person-only RGBA
  };

  // ✅ Correct: global exposes Human class directly
  const human = new Human(humanConfig);
  // expose for debugging
  window.__human = human;

  const els = {
    file: document.getElementById('fileInput'),
    processBtn: document.getElementById('processBtn'),
    downloadBtn: document.getElementById('downloadBtn'),
    preview: document.getElementById('preview'),
    original: document.getElementById('original'),
    dropzone: document.getElementById('dropzone'),
    suitColor: document.getElementById('suitColor'),
    tieColor: document.getElementById('tieColor'),
    enableSuit: document.getElementById('enableSuit'),
    cropSquare: document.getElementById('cropSquare'),
    exportFormat: document.getElementById('exportFormat'),
    exportSize: document.getElementById('exportSize'),
  };

  let sourceImage = null; // HTMLImageElement
  let bgColor = '#0A66C2';

  function readBgChoice() {
    const sel = document.querySelector('input[name="bg"]:checked');
    bgColor = sel ? sel.value : '#0A66C2';
  }
  document.querySelectorAll('input[name="bg"]').forEach(r => r.addEventListener('change', readBgChoice));

  // Drag & drop UX
  ['dragenter', 'dragover'].forEach(ev => {
    els.dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      els.dropzone.style.borderColor = '#0A66C2';
    });
  });
  ['dragleave', 'drop'].forEach(ev => {
    els.dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      els.dropzone.style.borderColor = '#274469';
    });
  });
  els.dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  });

  els.file.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  });

  function handleFile(file) {
    if (!file.type.startsWith('image/')) {
      alert('Please choose an image file.');
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      sourceImage = img;
      const { w, h } = fitWithin(img.width, img.height, 1600, 1600);
      els.original.width = w;
      els.original.height = h;
      const octx = els.original.getContext('2d');
      octx.clearRect(0, 0, w, h);
      octx.drawImage(img, 0, 0, img.width, img.height, 0, 0, w, h);

      els.processBtn.disabled = false;
      els.downloadBtn.disabled = true;
      status('Ready. Click Process.');
    };
    img.onerror = () => alert('Could not load image.');
    img.src = url; // blob URL, same-origin
  }

  function fitWithin(sw, sh, maxW, maxH) {
    const r = Math.min(maxW / sw, maxH / sh, 1);
    return { w: Math.round(sw * r), h: Math.round(sh * r) };
  }

  async function downloadCanvas(canvas, format, sizePx) {
    const aspect = canvas.width / canvas.height;
    let outW = sizePx, outH = Math.round(sizePx / aspect);
    const o = document.createElement('canvas');
    o.width = outW; o.height = outH;
    const ctx = o.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, outW, outH);

    const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
    const quality = format === 'jpg' ? 0.95 : 1.0;
    o.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `profile-${Date.now()}.${format}`;
      a.click();
      URL.revokeObjectURL(a.href);
    }, mime, quality);
  }

  function roundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shadeHex(color, amt) {
    const c = color.replace('#', '');
    const num = parseInt(c, 16);
    let r = (num >> 16) & 0xff;
    let g = (num >> 8) & 0xff;
    let b = num & 0xff;
    const f = (v) => Math.max(0, Math.min(255, Math.round(v + (amt * 255))));
    r = f(r); g = f(g); b = f(b);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function drawSuit(ctx, kp, suitHex, tieHex) {
    if (!kp) return;
    const get = (name) => kp.find(k => k.part === name)?.position;
    const ls = get('leftShoulder');
    const rs = get('rightShoulder');
    const lh = get('leftHip');
    const rh = get('rightHip');
    if (!ls || !rs) return;

    const midShoulder = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
    const shoulderWidth = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    const hipY = (lh && rh) ? (lh.y + rh.y) / 2 : (midShoulder.y + shoulderWidth * 1.2);
    const torsoLen = Math.max(shoulderWidth * 1.6, hipY - midShoulder.y);
    const jacketW = shoulderWidth * 1.35;
    const jacketH = torsoLen * 1.05;
    const x = midShoulder.x - jacketW / 2;
    const y = midShoulder.y - shoulderWidth * 0.15;

    const ctxSave = ctx.save.bind(ctx);
    const ctxRestore = ctx.restore.bind(ctx);

    ctxSave();
    const shirtY = y + shoulderWidth * 0.25;
    ctx.beginPath();
    ctx.moveTo(midShoulder.x, shirtY + shoulderWidth * 0.15);
    ctx.lineTo(x + jacketW * 0.25, shirtY + jacketH * 0.12);
    ctx.lineTo(x + jacketW * 0.75, shirtY + jacketH * 0.12);
    ctx.closePath();
    const shirtGrad = ctx.createLinearGradient(0, shirtY, 0, shirtY + jacketH * 0.2);
    shirtGrad.addColorStop(0, '#ffffff');
    shirtGrad.addColorStop(1, '#e9eef4');
    ctx.fillStyle = shirtGrad;
    ctx.fill();

    const tieTop = { x: midShoulder.x, y: shirtY + shoulderWidth * 0.05 };
    const tieWidth = Math.max(8, shoulderWidth * 0.14);
    const tieLen = torsoLen * 0.55;
    ctx.beginPath();
    ctx.moveTo(tieTop.x, tieTop.y);
    ctx.lineTo(tieTop.x - tieWidth * 0.5, tieTop.y + tieWidth * 0.7);
    ctx.lineTo(tieTop.x, tieTop.y + tieWidth * 1.1);
    ctx.lineTo(tieTop.x + tieWidth * 0.5, tieTop.y + tieWidth * 0.7);
    ctx.closePath();
    ctx.fillStyle = tieHex;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tieTop.x - tieWidth * 0.5, tieTop.y + tieWidth * 0.7);
    ctx.lineTo(tieTop.x + tieWidth * 0.5, tieTop.y + tieWidth * 0.7);
    ctx.lineTo(tieTop.x + tieWidth * 0.35, tieTop.y + tieLen);
    ctx.lineTo(tieTop.x - tieWidth * 0.35, tieTop.y + tieLen);
    ctx.closePath();
    const tieGrad = ctx.createLinearGradient(tieTop.x, tieTop.y, tieTop.x, tieTop.y + tieLen);
    tieGrad.addColorStop(0, shadeHex(tieHex, 0.15));
    tieGrad.addColorStop(1, shadeHex(tieHex, -0.1));
    ctx.fillStyle = tieGrad;
    ctx.fill();

    const radius = 14;
    const jacketGrad = ctx.createLinearGradient(x, y, x, y + jacketH);
    jacketGrad.addColorStop(0, shadeHex(suitHex, 0.25));
    jacketGrad.addColorStop(1, shadeHex(suitHex, -0.15));
    ctx.fillStyle = jacketGrad;
    roundedRect(ctx, x, y, jacketW, jacketH, radius);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(midShoulder.x, shirtY + shoulderWidth * 0.2);
    ctx.lineTo(x + jacketW * 0.22, y + shoulderWidth * 0.25);
    ctx.lineTo(x + jacketW * 0.35, shirtY + jacketH * 0.35);
    ctx.closePath();
    ctx.fillStyle = shadeHex(suitHex, -0.25);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(midShoulder.x, shirtY + shoulderWidth * 0.2);
    ctx.lineTo(x + jacketW * 0.78, y + shoulderWidth * 0.25);
    ctx.lineTo(x + jacketW * 0.65, shirtY + jacketH * 0.35);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#000';
    ctx.fillRect(x, shirtY, jacketW, 6);
    ctxRestore();
  }

  async function process() {
    if (!sourceImage) return;
    readBgChoice();

    els.processBtn.disabled = true;
    els.downloadBtn.disabled = true;

    try {
      status('Loading models…');
      // backend selection with fallback
      const tf = human.tf;
      try {
        await tf.setBackend('webgl');
      } catch (e) {
        console.warn('webgl backend failed, falling back to wasm:', e);
        await tf.setBackend('wasm');
      }
      await tf.ready();

      await human.load();
      await human.warmup?.(); // optional

      status('Analyzing pose & segmentation…');
      const det = await human.detect(sourceImage);
      const kp = det?.body?.[0]?.keypoints || det?.persons?.[0]?.body?.keypoints || null;

      // Segmentation → tensor (RGBA)
      const segTensor = await human.segmentation(sourceImage, { mode: 'foreground' });

      // Draw background then foreground tensor
      // First prepare a temp canvas with the segmentation tensor
      const temp = document.createElement('canvas');
      // Use helper that can draw tensors directly & handles shape
      await human.draw.tensor(temp, segTensor);
      segTensor.dispose?.();

      // Fit to preview size
      const maxSide = 1600;
      const natW = temp.width, natH = temp.height;
      const { w, h } = fitWithin(natW, natH, maxSide, maxSide);
      els.preview.width = w;
      els.preview.height = h;

      const pctx = els.preview.getContext('2d');
      pctx.clearRect(0, 0, w, h);
      pctx.fillStyle = bgColor;
      pctx.fillRect(0, 0, w, h);
      pctx.drawImage(temp, 0, 0, natW, natH, 0, 0, w, h);

      if (els.enableSuit.checked) {
        try {
          drawSuit(pctx, kp, els.suitColor.value, els.tieColor.value);
        } catch (e) {
          console.warn('Suit overlay failed:', e);
        }
      }

      if (els.cropSquare.checked) {
        const side = Math.min(w, h);
        const cx = (w - side) / 2;
        const cy = (h - side) / 2;
        const out = document.createElement('canvas');
        out.width = side; out.height = side;
        out.getContext('2d').drawImage(els.preview, cx, cy, side, side, 0, 0, side, side);
        els.preview.width = side;
        els.preview.height = side;
        els.preview.getContext('2d').drawImage(out, 0, 0);
      }

      els.downloadBtn.disabled = false;
      status('Done ✔︎');
    } catch (err) {
      console.error(err);
      status('Error: ' + (err?.message || err));
    } finally {
      els.processBtn.disabled = false;
    }
  }

  els.processBtn.addEventListener('click', process);
  els.downloadBtn.addEventListener('click', () => {
    const fmt = els.exportFormat.value;
    const size = parseInt(els.exportSize.value, 10);
    downloadCanvas(els.preview, fmt, size);
  });
})();
