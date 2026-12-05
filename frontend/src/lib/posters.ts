// @ts-nocheck —— 这段是从 UI 设计稿 v3 原样搬来的画图代码（纯字符串拼 SVG），不做类型检查
/** 用代码画的占位海报，返回 SVG 字符串。kind: stage / moon / street / curtain / space */
let posterSeq = 0;
export function poster(kind) {
  const gid = `bg-${kind}-${++posterSeq}`;
  const S = (inner, a, b) => `<svg class="art" viewBox="0 0 400 360" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="360" fill="url(#${gid})"/>${inner}</svg>`;
  if (kind === 'stage') {
    const beams = [[90, '#ffd6ff'], [200, '#c8b6ff'], [310, '#9fc3ff']].map(([x, c]) => `<polygon points="${x - 8},0 ${x + 8},0 ${x + 90},360 ${x - 90},360" fill="${c}" opacity=".16"/>`).join('');
    return S(`${beams}<ellipse cx="200" cy="330" rx="230" ry="40" fill="#ffb8f0" opacity=".25"/><circle cx="90" cy="14" r="10" fill="#fff" opacity=".8"/><circle cx="200" cy="14" r="10" fill="#fff" opacity=".8"/><circle cx="310" cy="14" r="10" fill="#fff" opacity=".8"/>
      <g fill="#120a24" opacity=".85"><circle cx="140" cy="232" r="16"/><rect x="124" y="250" width="32" height="70" rx="14"/><circle cx="262" cy="222" r="17"/><rect x="245" y="241" width="34" height="80" rx="15"/></g>`, '#1b1035', '#4a1f7a');
  }
  if (kind === 'moon') {
    const waves = Array.from({ length: 6 }, (_, i) => { const y = 230 + i * 22; return `<path d="M0 ${y} Q 50 ${y - 14} 100 ${y} T 200 ${y} T 300 ${y} T 400 ${y}" fill="none" stroke="#bfe3ff" stroke-width="2" opacity="${0.5 - i * 0.06}"/>`; }).join('');
    return S(`<circle cx="270" cy="120" r="120" fill="#ffe9b8" opacity=".12"/><circle cx="270" cy="120" r="70" fill="#fff1cf"/><circle cx="295" cy="100" r="62" fill="#14315f" opacity=".18"/>${waves}<g fill="#fff">${Array.from({ length: 18 }, (_, i) => `<circle cx="${(i * 73) % 400}" cy="${(i * 37) % 160}" r="${i % 3 ? 1 : 1.8}" opacity=".7"/>`).join('')}</g>`, '#0a1a38', '#1d5aa0');
  }
  if (kind === 'street') {
    const blds = [[0, 140, 70], [60, 100, 60], [115, 170, 75], [185, 120, 55], [235, 90, 70], [300, 150, 60], [355, 110, 60]].map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="${360 - y}" fill="#2a1a10" opacity=".75"/>${Array.from({ length: 6 }, (_, j) => `<rect x="${x + 10 + (j % 2) * 24}" y="${y + 18 + Math.floor(j / 2) * 34}" width="12" height="16" fill="#ffcf7a" opacity="${(j + x) % 3 ? .55 : .15}"/>`).join('')}`).join('');
    return S(`<circle cx="320" cy="70" r="46" fill="#ffd9a0" opacity=".55"/>${blds}<rect x="0" y="320" width="400" height="40" fill="#1a0f08"/><g><rect x="96" y="230" width="3" height="90" fill="#140c06"/><circle cx="98" cy="226" r="9" fill="#ffd27a"/><circle cx="98" cy="226" r="26" fill="#ffd27a" opacity=".2"/></g>`, '#6b4426', '#d89a5a');
  }
  if (kind === 'curtain') {
    const folds = Array.from({ length: 14 }, (_, i) => `<rect x="${i * 30 - 5}" y="0" width="16" height="360" fill="#3a060c" opacity=".28"/>`).join('');
    return S(`${folds}<path d="M0 0 H400 V40 Q 300 90 200 60 Q 100 90 0 40Z" fill="#7a0d18"/><path d="M0 40 Q 100 90 200 60 Q 300 90 400 40" fill="none" stroke="#f2c86b" stroke-width="3"/><circle cx="200" cy="230" r="70" fill="none" stroke="#f2c86b" stroke-width="2" opacity=".6"/><text x="200" y="250" text-anchor="middle" font-size="58" font-weight="800" fill="#f2c86b" opacity=".9">贺岁</text>`, '#8f1622', '#c42b36');
  }
  if (kind === 'space') {
    return S(`<g fill="#fff">${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 97) % 400}" cy="${(i * 53) % 360}" r="${i % 4 ? .9 : 1.8}" opacity="${.3 + (i % 5) / 8}"/>`).join('')}</g><circle cx="230" cy="190" r="80" fill="#2fd1c5" opacity=".85"/><circle cx="210" cy="170" r="80" fill="#0b2a33" opacity=".35"/><ellipse cx="230" cy="190" rx="150" ry="28" fill="none" stroke="#9ff3ea" stroke-width="3" opacity=".7" transform="rotate(-18 230 190)"/><circle cx="90" cy="80" r="14" fill="#ffd27a"/>`, '#020d12', '#0d4d57');
  }
  return '';
}

const KIND = { 综艺: 'stage', 动画电影: 'moon', 电影: 'curtain', 剧集: 'street', 游戏: 'space', 业务: 'street', 公司动态: 'moon' }
/** 按作品类型选一张海报 */
export const posterFor = (type) => poster(KIND[type] || 'moon')
