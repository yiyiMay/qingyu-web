/**
 * 传媒内容管线：v0.2 将由 /api/titles 提供。
 * 以下作品名、状态与角色全部为虚构示例，仅用于展示界面。
 */
export interface PipelineItem { status: '在映' | '待映' | '在播' | '待播' | '储备'; title: string; note: string }

export const PIPELINE: Record<string, PipelineItem[]> = {
  '300251': [
    { status: '在映', title: '《潮汐之城》', note: '动画电影 · 主投 + 发行' },
    { status: '待映', title: '《纸上山河》', note: '真人电影 · 联合出品 · 定档 2027 春节档' },
    { status: '储备', title: '《小满》', note: '剧集 · 出品 · 已备案' },
  ],
  '300413': [
    { status: '在播', title: '《夏夜来信》', note: 'S+ 剧集 · 独播' },
    { status: '待播', title: '《后台》', note: '季播综艺 · 自制' },
    { status: '储备', title: '《山海客》', note: 'AI 长剧 · 已备案' },
  ],
  '300133': [
    { status: '在播', title: '《长街》', note: '年代剧 · 主控出品' },
    { status: '储备', title: '《雾港》', note: '中剧 · 已备案' },
  ],
}

export const GLOSSARY = [
  { term: '定档', text: '片方公布上映日期，常伴随股价异动' },
  { term: '分账', text: '票房在影院、发行方、片方之间的分配' },
  { term: '集均 V30', text: '每集上线 30 天累计有效播放的平均值' },
  { term: '版号', text: '游戏上线运营需取得的出版许可' },
]

/** 示意指数（首页展示用，非真实行情） */
export const DEMO_INDICES = [
  { name: '上证指数', value: '3,412.56', change: 0.42 },
  { name: '深证成指', value: '10,986.21', change: -0.18 },
  { name: '创业板指', value: '2,231.07', change: 0.77 },
  { name: '沪深 300', value: '4,028.33', change: 0.25 },
]

export const HOT_CODES = ['300251', '300413', '300750', '002739', '002555', '000001']
