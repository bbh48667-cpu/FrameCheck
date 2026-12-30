'use strict';
const $ = (id) => document.getElementById(id);
const {
  dims,
  verdicts,
  severity,
  categories,
  blank,
  clock,
  validate,
  validIssue,
  completePair,
  snapshot,
  csv,
} = FC;
const escapeHTML = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const paths = {
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M9 9a3 3 0 1 1 4 3c-1 .6-1 1-1 2 M12 17v.1',
  import: 'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M3 15v5h18v-5',
  play: 'M6 4l13 8-13 8z',
  pause: 'M8 4v16M16 4v16',
  next: 'M5 5l10 7-10 7zM19 5v14',
  prev: 'M19 5 9 12l10 7zM5 5v14',
  pin: 'M5 21V4m0 0h15l-4 5 4 5H5',
  grid: 'M3 3h18v18H3zM9 3v18m6 0V3M3 9h18m0 6H3',
  full: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  plus: 'M4 12h16M12 4v16',
  check: 'm4 13 5 5L20 6',
  sliders: 'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10M9 4v4m9 2v4M6 16v4',
  close: 'M5 5l14 14M19 5 5 19',
  book: 'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14',
  edit: 'm15 5 4 4M4 20l5-1L21 7l-4-4L5 15z',
};
function icon(name) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="' +
    (name === 'pause' ? 4 : 1.8) +
    '" fill="' +
    (name === 'play' ? 'currentColor' : 'none') +
    '" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3200);
}
const media = (name) => window.packedAssets?.[name] || 'media/' + name;
const builtin = (id, name, prompt) => ({
  id,
  name,
  prompt,
  choice: '',
  explain: '',
  versions: ['A', 'B'].map((label) => {
    const key = id + '-' + label.toLowerCase();
    return {
      label,
      key,
      src: media(key + '.mp4'),
      filename: key + '.mp4',
      fps: SIGNALS[key].fps,
      review: blank(),
    };
  }),
});
const cases = [
  builtin('rain', '霓虹雨巷', '雨夜，连帽行人撑伞向前走。保留霓虹氛围，动作与曝光要连贯。'),
  builtin('lake', '暮色天鹅', '夕阳下多只天鹅悠然滑行。保留群体关系、湖面倒影和前进方向的空间。'),
];
const cache = 'framecheck:demo:1';
let canSave = true;
try {
  const obj = JSON.parse(localStorage.getItem(cache) || '{}');
  for (const c of cases) {
    const saved = obj[c.id];
    if (!saved) continue;
    c.versions.forEach((v, i) => (v.review = saved.reviews[i]));
    c.choice = saved.choice;
    c.explain = saved.explain;
  }
} catch {
  canSave = false;
}
let ci = 0,
  vi = 0,
  metric = 'diff',
  frameLoop = 0,
  stripSeq = 0,
  openSeq = 0,
  selectedIssue = -1;
const current = () => cases[ci],
  variant = () => current().versions[vi],
  review = () => variant().review;
let videos = [],
  video = null;
function persist() {
  try {
    const demos = cases
      .filter((c) => !c.local)
      .map((c) => [
        c.id,
        { reviews: c.versions.map((v) => v.review), choice: c.choice, explain: c.explain },
      ]);
    localStorage.setItem(cache, JSON.stringify(Object.fromEntries(demos)));
    canSave = true;
  } catch {
    canSave = false;
  }
  $('storage').textContent =
    current().local || !canSave ? '仅本次会话，请导出记录' : '示例进度保存在本机';
}
function queue() {
  $('cases').innerHTML = cases
    .map(
      (c, i) =>
        '<button data-index="' +
        i +
        '" class="case ' +
        (i === ci ? 'active' : '') +
        '">' +
        (c.local ? icon('import') : '<img src="' + media(c.id + '.jpg') + '" alt="">') +
        '<b>' +
        escapeHTML(c.name) +
        '</b><span>' +
        c.versions.filter((v) => v.review.done).length +
        '/' +
        c.versions.length +
        '</span></button>',
    )
    .join('');
  const all = cases.flatMap((c) => c.versions),
    n = all.filter((v) => v.review.done).length;
  $('counter').textContent = n;
  $('progress').textContent = '已完成 ' + n + ' / ' + all.length + ' 版';
}
$('cases').onclick = (e) => {
  const b = e.target.closest('[data-index]');
  if (b) loadCase(+b.dataset.index);
};
function change() {
  review().done = false;
  current().choice = '';
  current().explain = '';
  $('notice').textContent = '草稿待提交';
  persist();
  queue();
}
function fit() {
  if (!video?.videoWidth) return;
  const box = $('screen'),
    w = Math.min(box.clientWidth, (box.clientHeight * video.videoWidth) / video.videoHeight);
  Object.assign($('stage').style, {
    width: w + 'px',
    height: (w * video.videoHeight) / video.videoWidth + 'px',
  });
}
new ResizeObserver(fit).observe($('screen'));
function loadCase(i, side = 0) {
  openSeq++;
  video?.pause();
  cancelAnimationFrame(frameLoop);
  videos.forEach((v) => {
    v.removeAttribute('src');
    v.load();
    v.remove();
  });
  ci = i;
  const c = current(),
    seq = openSeq;
  $('title').textContent = c.name;
  $('brief').lastElementChild.style.flex = '';
  $('brief').lastElementChild.textContent = c.prompt;
  if (c.local) {
    const input = document.createElement('input');
    input.value = c.prompt;
    input.maxLength = 400;
    input.placeholder = '填写原始提示词或验收要求';
    input.setAttribute('aria-label', input.placeholder);
    input.oninput = () => {
      c.prompt = input.value;
      c.versions.forEach((v) => (v.review.done = false));
      change();
    };
    $('brief').lastElementChild.replaceChildren(input);
    $('brief').lastElementChild.style.flex = 1;
  }
  $('reference').hidden = !!c.local;
  videos = c.versions.map((v) => {
    const item = document.createElement('video');
    item.muted = true;
    item.playsInline = true;
    item.preload = 'auto';
    item.hidden = true;
    item.onloadedmetadata = () => {
      if (seq === openSeq && item === video) ready();
    };
    item.onloadeddata = () => {
      if (seq === openSeq && item === video) {
        fit();
        refreshTime();
      }
    };
    item.onerror = () => {
      if (seq === openSeq && item === video) $('error').hidden = false;
    };
    item.onplay = () => {
      if (item === video) {
        $('playHint').hidden = true;
        $('play').innerHTML = icon('pause');
        tick();
      }
    };
    item.onpause = () => {
      if (item === video) {
        $('play').innerHTML = icon('play');
        refreshTime();
      }
    };
    item.onended = () => {
      if (item === video) $('playHint').hidden = false;
    };
    item.ontimeupdate = () => {
      if (item === video) refreshTime();
    };
    item.onseeked = () => {
      if (item === video) refreshTime();
    };
    item.src = v.src;
    $('movies').append(item);
    return item;
  });
  video = null;
  selectSide(side);
}
function selectSide(n) {
  if (!videos[n] || (video && vi === n)) return;
  const t = video?.currentTime || 0,
    playing = video && !video.paused;
  video?.pause();
  cancelAnimationFrame(frameLoop);
  vi = n;
  video = videos[n];
  videos.forEach((m) => (m.hidden = m !== video));
  selectedIssue = -1;
  $('error').hidden = !video.error;
  $('versions').innerHTML = current()
    .versions.map(
      (v, i) =>
        '<button class="' +
        (n === i ? 'selected' : '') +
        '" data-side="' +
        i +
        '">' +
        v.label +
        '</button>',
    )
    .join('');
  $('play').innerHTML = icon('play');
  $('playHint').hidden = t > 0;
  $('reference').title = '先独立判断，再查看样片来源和示范答案';
  video.playbackRate = +$('speed').value;
  $('info').textContent = '读取视频中';
  $('duration').textContent = '--';
  $('regions').replaceChildren();
  $('strip').getContext('2d').clearRect(0, 0, 1200, 60);
  stripSeq++;
  if (video.readyState >= 1) ready();
  video.currentTime = Number.isFinite(video.duration) ? Math.min(t, video.duration) : t;
  if (playing) video.play().catch(() => {});
  $('versionTag').textContent = variant().label;
  $('title').title = variant().filename;
  renderReview();
  persist();
  queue();
  refreshTime();
}
$('versions').onclick = (e) => {
  if (e.target.dataset.side != null) selectSide(+e.target.dataset.side);
};
function ready() {
  fit();
  const v = variant(),
    s = SIGNALS[v.key];
  $('duration').textContent = clock(video.duration);
  $('info').textContent =
    video.videoWidth +
    ' × ' +
    video.videoHeight +
    '  ·  ' +
    (s
      ? v.fps + ' fps  ·  ' + s.diff.length + ' 帧  ·  AI 素材对照练习'
      : v.filename + '  ·  步进约 1/30 秒');
  $('ticks').innerHTML = Array.from(
    { length: 6 },
    (_, i) => '<span>' + clock((video.duration * i) / 5).replace(/^00:/, '') + '</span>',
  ).join('');
  $('hint').textContent =
    metric === 'diff'
      ? '峰值可能来自切镜或快速运动，低值也可能是静景。点击曲线回看。'
      : '曲线反映画面整体明暗。局部霓虹变化也会影响均值。';
  document.querySelector('.analysis').hidden = !s;
  drawStrip(v.src, ++stripSeq);
  renderPins();
  refreshTime();
}
async function drawStrip(src, seq) {
  const probe = document.createElement('video'),
    ctx = $('strip').getContext('2d');
  probe.muted = true;
  probe.preload = 'auto';
  probe.playsInline = true;
  const wait = (event) =>
    new Promise((ok, no) => {
      probe['on' + event] = ok;
      probe.onerror = no;
    });
  try {
    const loaded = wait('loadeddata');
    probe.src = src;
    await loaded;
    for (let i = 0; i < 12 && stripSeq === seq; i++) {
      const seeked = wait('seeked');
      probe.currentTime = (probe.duration * (i + 0.5)) / 12;
      await seeked;
      if (stripSeq === seq) ctx.drawImage(probe, 100 * i, 0, 100, 60);
    }
  } catch {
    /* Playback and notes still work without thumbnails. */
  } finally {
    probe.onerror = null;
    probe.removeAttribute('src');
    probe.load();
  }
}
function seek(t) {
  if (!Number.isFinite(video?.duration)) return;
  video.pause();
  video.currentTime = Math.max(0, Math.min(t, video.duration));
  $('playHint').hidden = true;
  selectedIssue = -1;
  refreshTime();
}
function step(n) {
  const fps = variant().fps,
    last = Math.max(0, Math.round(video.duration * fps) - 1);
  const next = Math.min(last, Math.max(0, Math.floor(video.currentTime * fps + 1e-5) + n));
  seek(next / fps);
}
function toggle() {
  if (video.paused) video.play().catch(() => toast('无法播放，请检查视频格式'));
  else video.pause();
}
function tick() {
  cancelAnimationFrame(frameLoop);
  refreshTime();
  if (video && !video.paused) frameLoop = requestAnimationFrame(tick);
}
function refreshTime() {
  if (!video) return;
  const t = video.currentTime,
    d = video.duration || 1;
  $('now').textContent = clock(t);
  $('seek').value = t / d;
  $('needle').style.left = (100 * t) / d + '%';
  plot();
  renderRegion();
}
function plot() {
  const data = SIGNALS[variant().key];
  if (!data) return;
  const series = data[metric],
    n = series.length;
  const canvas = $('plot'),
    ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height;
  const max = Math.max(...series, 1),
    i = Math.min(n - 1, Math.floor(video.currentTime * data.fps + 0.00001));
  $('reading').textContent = 'F' + String(i).padStart(3, '0') + '  ·  ' + series[i].toFixed(2);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#32353a';
  for (let j = 0; j < 4; j++) ctx.fillRect(0, h - 1 - (j * h) / 4, w, 1);
  ctx.beginPath();
  series.forEach((v, j) => ctx.lineTo((j * w) / n, h - 3 - (v * (h - 6)) / max));
  ctx.strokeStyle = '#b7d699';
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fillStyle = '#d2fc7915';
  ctx.fill();
  ctx.fillStyle = '#e2ffaa';
  ctx.fillRect((w * i) / n, 0, 3, h);
}
$('plot').onclick = (e) => {
  const s = SIGNALS[variant().key];
  if (s) seek(Math.floor((e.offsetX / $('plot').clientWidth) * s.diff.length) / s.fps);
};
$('metric').onclick = (e) => {
  if (!e.target.dataset.type) return;
  metric = e.target.dataset.type;
  [...$('metric').children].forEach((b) => b.classList.toggle('selected', b === e.target));
  $('hint').textContent =
    metric === 'diff'
      ? '峰值可能来自切镜或快速运动，低值也可能是静景。点击曲线回看。'
      : '曲线反映画面整体明暗。局部霓虹变化也会影响均值。';
  plot();
};
$('play').onclick = $('screen').onclick = toggle;
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('seek').oninput = (e) => seek(+e.target.value * video.duration);
$('speed').onchange = () => (video.playbackRate = +$('speed').value);
$('thirds').onclick = () => {
  $('grid').hidden = !$('grid').hidden;
  $('thirds').setAttribute('aria-pressed', String(!$('grid').hidden));
};
$('full').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if ($('screen').requestFullscreen) await $('screen').requestFullscreen();
  else video.webkitEnterFullscreen?.();
};
function guide(idx) {
  const d = dims[idx];
  $('guidance').textContent = '1 分 · ' + d[1] + '　3 分 · ' + d[2] + '　5 分 · ' + d[3];
}
function renderReview() {
  const r = review();
  $('scores').innerHTML = dims
    .map(
      (d, i) =>
        '<div class="score" data-dim="' +
        i +
        '"><label>' +
        d[0] +
        '</label>' +
        [1, 2, 3, 4, 5]
          .map(
            (n) =>
              '<button data-score="' + n + '" aria-label="' + d[0] + ' ' + n + ' 分">' + n + '</button>',
          )
          .join('') +
        '</div>',
    )
    .join('');
  $('decisions').innerHTML = verdicts
    .map((s) => '<button data-v="' + s + '">' + s + '</button>')
    .join('');
  $('reason').value = r.reason;
  $('notice').textContent = r.done ? '已提交，可继续修改' : '';
  $('guidance').textContent = '1 分有严重问题，3 分基本可用，5 分表现出色。移到分项或点击查看示例。';
  paintScores();
  renderIssues();
}
function paintScores() {
  const r = review();
  $('rated').textContent = r.scores.filter(Boolean).length + ' / ' + dims.length + ' 项';
  function active(el, flag) {
    el.classList.toggle('selected', flag);
    el.setAttribute('aria-pressed', String(flag));
  }
  document
    .querySelectorAll('[data-score]')
    .forEach((b) => active(b, r.scores[b.parentNode.dataset.dim] === +b.dataset.score));
  document.querySelectorAll('[data-v]').forEach((b) => active(b, b.dataset.v === r.verdict));
}
$('scores').onmouseover = $('scores').onfocusin = (e) => {
  const row = e.target.closest('.score');
  if (row) guide(+row.dataset.dim);
};
$('scores').onclick = (e) => {
  const b = e.target.closest('[data-score]');
  if (!b) return;
  const idx = +b.parentNode.dataset.dim;
  review().scores[idx] = +b.dataset.score;
  guide(idx);
  paintScores();
  change();
};
$('decisions').onclick = (e) => {
  if (e.target.dataset.v) {
    review().verdict = e.target.dataset.v;
    paintScores();
    change();
  }
};
$('reason').oninput = (e) => {
  review().reason = e.target.value;
  change();
};
$('resetReview').onclick = () => {
  if (!confirm('清空当前版本的评分、标记、结论及双版偏好？此操作不可撤销。')) return;
  variant().review = blank();
  selectedIssue = -1;
  change();
  renderReview();
  seek(0);
  toast('当前版本已清空');
};
$('submit').onclick = () => {
  const r = review(),
    error = validate(r);
  if (error) {
    $('notice').textContent = error;
    toast(error);
    return;
  }
  if (!current().prompt.trim()) return toast('请补充任务要求');
  r.done = true;
  persist();
  queue();
  $('notice').textContent = '已提交，可继续修改';
  if (completePair(current())) {
    showReports();
    toast('两版已完成，请在报告中记录对比偏好');
  } else if (current().versions.length === 2) {
    selectSide(1 - vi);
    toast('已保存，切换到另一版');
  } else toast('已保存，可在质检报告中查看');
};
function renderPins() {
  const duration = video?.duration || 1;
  $('pins').innerHTML = review()
    .issues.map(
      (i) =>
        '<span style="left:' +
        (100 * i.start) / duration +
        '%;width:' +
        Math.max(0.35, (100 * (i.end - i.start)) / duration) +
        '%"></span>',
    )
    .join('');
}
function boxStyle(el, box) {
  if (!box) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  ['left', 'top', 'width', 'height'].forEach((k, i) => (el.style[k] = 100 * box[i] + '%'));
}
function renderRegion() {
  const i = review().issues[selectedIssue],
    el = $('regions');
  if (!i?.box || Math.abs(video.currentTime - i.frame) > 0.5 / variant().fps) {
    el.replaceChildren();
    return;
  }
  if (!el.firstChild) {
    const b = document.createElement('div');
    b.className = 'region';
    el.append(b);
  }
  boxStyle(el.firstChild, i.box);
}
function renderIssues() {
  $('total').textContent = review().issues.length;
  $('issues').innerHTML =
    review()
      .issues.map(
        (m, i) =>
          '<div class="issue"><div class="row">' +
          '<button data-jump="' +
          i +
          '">' +
          clock(m.start) +
          ' · ' +
          escapeHTML(m.type) +
          ' · ' +
          escapeHTML(m.level) +
          '</button><div class="spacer"></div>' +
          '<button title="编辑" class="icon" data-edit="' +
          i +
          '">' +
          icon('edit') +
          '</button>' +
          '<button title="删除" class="icon" data-delete="' +
          i +
          '">' +
          icon('close') +
          '</button></div><p>' +
          escapeHTML(m.text) +
          '</p></div>',
      )
      .join('') || '<div class="empty">播放时按 M，标出需要回看的片段</div>';
  renderPins();
  renderRegion();
}
function jumpIssue(i) {
  const m = review().issues[i];
  seek(m.frame);
  selectedIssue = i;
  renderRegion();
}
$('issues').onclick = (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const d = btn.dataset;
  if (d.jump != null) jumpIssue(+d.jump);
  if (d.edit != null) {
    jumpIssue(+d.edit);
    if (video.seeking) video.addEventListener('seeked', () => editIssue(+d.edit), { once: true });
    else editIssue(+d.edit);
  }
  if (d.delete != null && confirm('删除这条问题标记？')) {
    review().issues.splice(+d.delete, 1);
    selectedIssue = -1;
    change();
    renderIssues();
  }
};
function modal(title, content) {
  video?.pause();
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = content;
  $('dialog').showModal();
  $('dialog').scrollTop = 0;
}
$('close').onclick = () => $('dialog').close();
function options(items, value) {
  return items
    .map((s) => '<option ' + (s === value ? 'selected' : '') + '>' + escapeHTML(s) + '</option>')
    .join('');
}
const sec = (t) => Math.round(t * 1000) / 1000;
function editIssue(index = -1) {
  if (!video?.videoWidth || !Number.isFinite(video.duration)) return toast('视频加载后可标记');
  video.pause();
  const last = Math.max(0, video.duration - 1 / variant().fps),
    frame = sec(Math.min(video.currentTime, last));
  const old = review().issues[index] || {
    start: frame,
    end: frame,
    frame,
    type: '',
    level: '明显',
    text: '',
    box: null,
  };
  let region = old.box,
    origin;
  modal(
    index < 0 ? '标记问题 · ' + variant().label : '编辑问题',
    '<form id="defect"><div><div id="boxWrap"><canvas id="boxFrame"></canvas><div class="region" id="box" hidden></div></div>' +
      '<div class="row"><span class="muted">拖动框选此帧的局部区域，可选 · ' +
      clock(old.frame) +
      '</span><div class="spacer"></div><button type="button" class="flat" id="clearBox">清除框</button></div></div>' +
      '<div class="row"><label>开始（秒）<input required type="number" id="start" step="any" min="0" value="' +
      old.start +
      '"></label>' +
      '<label>结束（秒）<input required type="number" id="end" step="any" min="0" value="' +
      old.end +
      '"></label></div>' +
      '<div class="row"><label>问题分类<select id="type">' +
      options(categories, old.type) +
      '</select></label>' +
      '<label>严重度<select id="level">' +
      options(severity, old.level) +
      '</select></label></div>' +
      '<label>画面证据与影响<textarea id="evidence" rows="2" required maxlength="360" placeholder="画面哪里发生了什么变化？对观看或任务有何影响？">' +
      escapeHTML(old.text) +
      '</textarea></label>' +
      '<p id="invalid" class="note" hidden></p><button class="btn primary">保存标记</button></form>',
  );
  const canvas = $('boxFrame'),
    box = $('box');
  const scale = Math.min(
    520 / video.videoWidth,
    (innerHeight * 0.31) / video.videoHeight,
    (innerWidth * 0.92 - 42) / video.videoWidth,
  );
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  boxStyle(box, region);
  const point = (e) => {
    const rect = canvas.getBoundingClientRect(),
      clip = (x) => Math.max(0, Math.min(1, x));
    return [clip((e.clientX - rect.left) / rect.width), clip((e.clientY - rect.top) / rect.height)];
  };
  canvas.onpointerdown = (e) => {
    origin = point(e);
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!origin) return;
    const [x, y] = point(e),
      [a, b] = origin;
    region = [Math.min(x, a), Math.min(y, b), Math.abs(x - a), Math.abs(y - b)];
    boxStyle(box, region);
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    origin = null;
    if (region && (region[2] < 0.01 || region[3] < 0.01)) region = null;
    boxStyle(box, region);
  };
  $('clearBox').onclick = () => {
    region = null;
    boxStyle(box, null);
  };
  $('defect').onsubmit = (e) => {
    e.preventDefault();
    const m = {
      start: +$('start').value,
      end: +$('end').value,
      level: $('level').value,
      type: $('type').value,
      text: $('evidence').value.trim(),
      box: region?.map((n) => +n.toFixed(5)) || null,
    };
    const warn = (text) => {
      $('invalid').hidden = false;
      $('invalid').textContent = text;
    };
    if (!validIssue(m, video.duration))
      return warn('请填入有效说明和 0 到 ' + sec(video.duration) + ' 秒以内的时段，结束不能早于开始。');
    if (region && (old.frame < m.start || old.frame > m.end))
      return warn('框选帧需位于标记时段内。可清除框，或在对应位置重新标记。');
    m.frame = region ? old.frame : m.start;
    if (index < 0) review().issues.push(m);
    else review().issues[index] = m;
    review().issues.sort((a, b) => a.start - b.start);
    change();
    $('dialog').close();
    renderIssues();
    jumpIssue(review().issues.indexOf(m));
  };
}
$('mark').onclick = $('another').onclick = () => editIssue();
$('rubric').onclick = () =>
  modal(
    '评分标准 · 练习版',
    '<div class="copy">各分项独立判断。2 和 4 分表示介于相邻锚点之间。请结合任务与样例校准。' +
      dims
        .map(
          (d) => '<h3>' + d[0] + '</h3><p>1 分 ' + d[1] + '。3 分 ' + d[2] + '。5 分 ' + d[3] + '。</p>',
        )
        .join('') +
      '<h3>如何作决策</h3><p>轻微瑕疵通常不影响交付。明显问题要结合用途解释。阻断问题直接破坏核心要求，未解决前不能通过。遇到风格争议或证据不充分时，写明分歧并选复核。</p><p>示例采用独立结论，不以均分覆盖阻断项。它不代表任何公司的内部标准。</p></div>',
  );
$('help').onclick = () =>
  modal(
    '审片台使用说明',
    '<div class="copy"><h3>1　先正常看一遍</h3><p>按空格播放，A / B 同时间切换，方向键逐帧检查，G 显示三分网格，F 全屏。快捷键在输入时暂停。导入一个视频可单评，两个可对比，按所选文件列表的顺序分配 A、B。</p>' +
      '<h3>2　留证据，分开评价</h3><p>按 M 暂停，在弹窗中拖动框选，调整起止秒数。点击已存标记回到取证帧。框仅属于这一帧。片段用起始包含、结束不含的区间，起止相同表示单点。</p>' +
      '<p>内置帧信号基于 96 × 54 灰度图，首帧帧间差记零，帧号从 0 开始。每条曲线按自身最大值缩放，请对照读数。高低仅提示回看。</p>' +
      '<h3>3　提交和导出</h3><p>先给每一版单独评级并写结论，再到报告记录双版偏好。修改任一版会清除上次偏好。CSV 一版一行，JSON 另含框坐标。导出含草稿和文件名，请检查后再分享。</p>' +
      '<p>示例在浏览器允许时保存于本机。导入文件只在当前页面有效，刷新前请导出。自带视频已静音，导入视频也按画面静音评审，步进时间约 1/30 秒。</p></div>',
  );
$('reference').onclick = () => {
  const rain = current().id === 'rain';
  const body = rain
    ? '<h3>建议选 B，A 退回</h3><p>两版都有青紫霓虹和路面反射，街道透视线把视线带向行人。A 暗部更亮，但连续行走需要时序稳定。</p>' +
      '<button data-go="0,2">A · 2.00 秒</button><p>2.00 到 2.20 秒，伞面、衣服和街道全局抬亮又恢复。前一帧平均灰度约 110，这一帧升至约 169。对比 B 同一处，排查霓虹本身的变化。</p>' +
      '<button data-go="0,3.6">A · 3.60 秒</button><button data-go="0,4.08">A · 4.08 秒</button><button data-go="1,3.6">B · 同段</button>' +
      '<p>3.60 到 4.08 秒，A 的步态和路面反光一起停住，恢复时位置跳变。B 同段保持变化。以连续行走为硬要求，A 记阻断。B 的帽下暗部细节仍可优化。</p>' +
      '<h3>样片来源</h3><p>VulcanSphere 发布的 Hailuo AI 作品，CC0。B 为等比转码版，A 另做提亮、短时曝光突变和重复帧，用于检验判断。上述两处异常系人为加入。</p>'
    : '<h3>按群体叙事任务，倾向 A</h3><p>A 的水面留白让倒影和不同距离的天鹅形成层次。B 放大后前景更醒目，但游动方向上的留白不足。</p>' +
      '<button data-go="1,1.5">B · 1.50 秒</button><button data-go="1,5.25">B · 5.25 秒</button><button data-go="0,5.25">A · 同段</button>' +
      '<p>B 开头左侧个体不完整，约 5.25 秒前景天鹅的头颈已受左边界裁切。A 同段仍可读到这只天鹅的头颈。B 可退回重构图，或在允许单体特写时送复核。A 片尾也有靠边风险。</p>' +
      '<p>低帧率会影响流畅观感。自然游出画面与画面内部凭空消失需要分别判断。</p><h3>样片来源</h3><p>VulcanSphere 发布的 CogVideoX 作品，CC0。A 是原构图转码版，B 是同源固定裁切练习。</p>';
  modal(
    '参考判读 · ' + current().name,
    '<div class="copy">' +
      body +
      '<p class="muted">任务为练习设置。结论可讨论，完整来源见 README。</p></div>',
  );
  document.querySelectorAll('[data-go]').forEach(
    (b) =>
      (b.onclick = () => {
        const [side, t] = b.dataset.go.split(',').map(Number);
        $('dialog').close();
        selectSide(side);
        if (video.readyState > 0) seek(t);
        else video.addEventListener('loadedmetadata', () => seek(t), { once: true });
      }),
  );
};
function openWorkspace(index = ci, side = vi) {
  $('reportView').hidden = true;
  $('workspace').hidden = false;
  $('reports').classList.remove('active');
  $('bench').classList.add('active');
  if (index !== ci || side !== vi) loadCase(index, side);
  window.scrollTo(0, 0);
}
function showReports() {
  video.pause();
  $('reportView').hidden = false;
  $('workspace').hidden = true;
  $('reports').classList.add('active');
  $('bench').classList.remove('active');
  const all = cases.flatMap((c) => c.versions).map((v) => v.review),
    done = all.filter((r) => r.done);
  const stats = [
    ['已审版本', done.length + ' / ' + all.length],
    ...verdicts.map((s) => [s, done.filter((r) => r.verdict === s).length]),
    ['已审问题数', done.reduce((n, r) => n + r.issues.length, 0)],
  ];
  $('summary').innerHTML = stats
    .map(([k, v]) => '<div class="panel">' + k + '<b>' + v + '</b></div>')
    .join('');
  $('records').innerHTML =
    cases
      .map((c, index) => {
        const text = c.versions
          .map((v, n) => {
            const r = v.review;
            return (
              '<div class="record"><div class="row"><h3>' +
              v.label +
              '　' +
              (r.done ? escapeHTML(r.verdict) : '草稿') +
              '　·　' +
              escapeHTML(v.filename) +
              '</h3><div class="spacer"></div>' +
              '<button class="btn" data-review="' +
              index +
              ',' +
              n +
              '">回看</button></div><p class="muted">' +
              dims.map((d, k) => d[0] + ' ' + (r.scores[k] || '—')).join('　') +
              '</p><p>' +
              escapeHTML(r.reason || '尚未填写依据') +
              '</p>' +
              r.issues
                .map(
                  (m) =>
                    '<p class="note">' +
                    clock(m.start) +
                    ' – ' +
                    clock(m.end) +
                    '　' +
                    escapeHTML(m.type) +
                    ' / ' +
                    escapeHTML(m.level) +
                    '　' +
                    escapeHTML(m.text) +
                    '</p>',
                )
                .join('') +
              '</div>'
            );
          })
          .join('');
        const pair = completePair(c)
          ? '<div class="pair"><label>双版偏好<select data-pair="' +
            index +
            '">' +
            options(['请选择', 'A 更好', 'B 更好', '相当', '均不适用'], c.choice) +
            '</select></label><textarea data-note="' +
            index +
            '" rows="2" maxlength="500" aria-label="对比依据" placeholder="写下决定偏好的关键差异">' +
            escapeHTML(c.explain) +
            '</textarea></div>'
          : c.versions.length > 1
            ? '<div class="note">提交两版结论后可记录对比偏好。</div>'
            : '';
        return (
          '<div class="panel"><h2>' +
          escapeHTML(c.name) +
          '</h2><p class="muted">' +
          escapeHTML(c.prompt) +
          '</p>' +
          text +
          pair +
          '</div>'
        );
      })
      .join('') +
    '<p class="muted">汇总仅含已提交的版本。导出文件也包含草稿、文件名和评语，请确认后再分享。</p>';
  window.scrollTo(0, 0);
}
$('records').onclick = (e) => {
  if (e.target.dataset.review) openWorkspace(...e.target.dataset.review.split(',').map(Number));
};
$('records').oninput = (e) => {
  const { pair, note } = e.target.dataset;
  if (pair != null) cases[pair].choice = e.target.selectedIndex ? e.target.value : '';
  if (note != null) cases[note].explain = e.target.value;
  persist();
};
function download(ext) {
  const report = snapshot(cases),
    isCSV = ext === 'csv';
  const data = isCSV ? csv(report) : JSON.stringify(report, null, 2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([data], { type: isCSV ? 'text/csv;charset=utf-8' : 'application/json' }),
  );
  link.download = 'FrameCheck-' + Date.now() + '.' + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
$('csv').onclick = () => download('csv');
$('json').onclick = () => download('json');
$('reports').onclick = showReports;
$('bench').onclick = () => openWorkspace();
$('open').onclick = () => $('file').click();
$('file').onchange = (e) => {
  const files = Array.from(e.target.files);
  e.target.value = '';
  if (!files.length) return;
  if (files.length > 2) return toast('每次请选择一条或两条视频');
  cases.push({
    name: '本地任务 ' + (cases.length - 1),
    id: 'local-' + cases.length,
    local: true,
    prompt: '',
    choice: '',
    explain: '',
    versions: files.map((f, k) => ({
      key: 'local',
      label: k ? 'B' : 'A',
      src: URL.createObjectURL(f),
      filename: f.name,
      fps: 30,
      review: blank(),
    })),
  });
  openWorkspace(cases.length - 1, 0);
  $('cases').lastElementChild.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  toast('本地视频仅在本页有效，离开前请导出');
};
window.addEventListener('keydown', (e) => {
  if (
    e.metaKey ||
    e.altKey ||
    e.ctrlKey ||
    $('dialog').open ||
    $('workspace').hidden ||
    e.target.matches('textarea,select,input:not([type=range]),[contenteditable]')
  )
    return;
  const k = e.key.toLowerCase();
  const actions = {
    ' ': toggle,
    arrowleft: () => step(-1),
    arrowright: () => step(1),
    a: () => selectSide(0),
    b: () => selectSide(1),
    g: () => $('thirds').click(),
    f: () => $('full').click(),
    m: () => {
      if (!document.fullscreenElement) editIssue();
    },
  };
  if (Object.hasOwn(actions, k)) {
    e.preventDefault();
    actions[k]();
  }
});
loadCase(0);
