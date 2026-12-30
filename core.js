// Independently testable review rules. The scores never override the reviewer.
(function (root) {
  const dims = [
    ['构图层次', '主体被截断或背景争抢注意力', '主体可读，局部拥挤', '视线引导清楚，留白服务动作'],
    ['光影色彩', '明暗或偏色遮蔽关键信息', '气氛合适，局部层次损失', '主次光和冷暖关系支持情绪'],
    ['成像细节', '焦点失落或严重伪影', '主体可辨，边缘有少量瑕疵', '纹理、轮廓自然，焦点符合意图'],
    ['主体一致性', '主体身份、结构或关键物品突变', '局部细节漂移但可辨认', '跨帧外形与遮挡关系稳定'],
    ['运动连贯', '动作断裂、跳变或明显滑步', '动作可读，局部略生硬', '镜头与主体运动连续、有动机'],
    ['任务符合度', '遗漏关键对象或动作', '主要要求满足，次要条件有差距', '对象、动作、场景与要求均一致'],
  ];
  const verdicts = ['通过', '复核', '退回'];
  const severity = ['轻微', '明显', '阻断'];
  const categories = [
    '构图与裁切',
    '曝光与闪变',
    '色彩与光向',
    '模糊与伪影',
    '结构与身份',
    '停顿与跳变',
    '物理与遮挡',
    '任务偏离',
    '其他',
  ];
  const blank = () => ({
    scores: dims.map(() => null),
    issues: [],
    verdict: '',
    reason: '',
    done: false,
  });
  const clock = (seconds) => {
    const n = Math.max(0, Math.round((Number(seconds) || 0) * 100));
    const pad = (x) => String(x).padStart(2, '0');
    return pad(Math.floor(n / 6000)) + ':' + pad(Math.floor(n / 100) % 60) + '.' + pad(n % 100);
  };
  function validate(r) {
    if (
      r.scores.length !== dims.length ||
      !r.scores.every((n) => Number.isInteger(n) && n >= 1 && n <= 5)
    )
      return '请完成六个维度的评分';
    if (!verdicts.includes(r.verdict)) return '请选择本版结论';
    if (!r.reason.trim()) return '请写下可核对的判断依据';
    if (r.verdict === '通过' && r.issues.some((i) => i.level === '阻断'))
      return '仍有阻断问题，请更改结论或核实严重度';
    if (r.verdict === '退回' && !r.issues.length) return '退回时请至少标记一处问题，方便复查';
    return '';
  }
  function validIssue(i, duration) {
    return (
      Number.isFinite(i.start) &&
      Number.isFinite(i.end) &&
      i.start >= 0 &&
      i.start < duration &&
      i.start <= i.end &&
      i.end <= duration + 1e-6 &&
      severity.includes(i.level) &&
      categories.includes(i.type) &&
      !!i.text.trim()
    );
  }
  function completePair(c) {
    return c.versions.length === 2 && c.versions.every((v) => v.review.done);
  }
  function snapshot(cases) {
    return {
      schema: 'FrameCheck/1',
      scale: dims.map((d) => d[0]),
      exportedAt: new Date().toISOString(),
      cases: cases.map((c) => ({
        title: c.name,
        task: c.prompt,
        source: c.local ? 'local' : 'controlled',
        preference: completePair(c) ? c.choice : '',
        rationale: completePair(c) ? c.explain : '',
        versions: c.versions.map((v) => ({ name: v.label, asset: v.filename, ...v.review })),
      })),
    };
  }
  const cell = (x) => {
    let s = String(x ?? '');
    if (/^\s*[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  function csv(report) {
    // Exactly one row per video. JSON retains the full issue list and frame boxes.
    const rows = [
      [
        '任务名',
        '版本',
        '文件',
        '任务要求',
        '状态',
        ...report.scale,
        '结论',
        '依据',
        '问题数',
        '问题明细（秒）',
        '双版偏好',
        '对比依据',
      ],
    ];
    for (const c of report.cases)
      for (const v of c.versions) {
        const items = v.issues.map((i) => [i.start + '–' + i.end, i.type, i.level, i.text].join(' '));
        rows.push([
          c.title,
          v.name,
          v.asset,
          c.task,
          v.done ? '已完成' : '草稿',
          ...v.scores,
          v.verdict,
          v.reason,
          items.length,
          items.join('\n'),
          c.preference,
          c.rationale,
        ]);
      }
    return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
  }
  const api = {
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
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.FC = api;
})(globalThis);
