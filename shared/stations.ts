/**
 * 星港定义。
 *
 * 「星港」是内容分区的说法：一个星港对应一类训练材料，在大厅里是一颗发光节点。
 * 词网和星轨不是内容包集合，而是功能模块，所以 kind 区分开 ——
 * 前者点进去是题目列表，后者点进去是专门页面。
 *
 * 坐标是相对中心恒星的偏移（y 轴向上），单位与相机空间一致。
 * 布局照着旧版大厅的分布还原：左上密集、右下疏朗，避免点在投影后互相压字。
 */
import type { StationId } from './types'

export interface StationDef {
  id: StationId
  /** 中文名，显示在节点下方 */
  name: string
  /** 英文小标，对应 CEFR 之外的考试标签 */
  latin: string
  /** 节点展开时的说明 */
  desc: string
  /** 节点主色，同时用于界面上的强调色 */
  color: string
  /** 3D 位置 */
  pos: [number, number, number]
  /** 节点半径 */
  radius: number
  kind: 'pack' | 'module'
  /** 点击后的路由 */
  route: string
}

export const STATIONS: StationDef[] = [
  {
    id: 'cet4',
    name: '四级星港',
    latin: 'CET-4',
    desc: '基础阅读与核心词汇',
    color: '#4ec9a0',
    pos: [-12.6, 4.0, -1.4],
    radius: 0.62,
    kind: 'pack',
    route: '/station/cet4'
  },
  {
    id: 'cet6',
    name: '六级星港',
    latin: 'CET-6',
    desc: '长难句与学术语篇',
    color: '#6f8cff',
    pos: [7.6, -3.6, 0.9],
    radius: 0.66,
    kind: 'pack',
    route: '/station/cet6'
  },
  {
    id: 'postgrad',
    name: '考研星港',
    latin: 'POSTGRAD',
    desc: '长文精读与翻译',
    color: '#a98bff',
    pos: [-9.4, 1.0, 1.8],
    radius: 0.6,
    kind: 'pack',
    route: '/station/postgrad'
  },
  {
    id: 'elite',
    name: '精练苍穹',
    latin: 'ELITE',
    desc: '成套原创卷，按考场结构编排',
    color: '#f0b44c',
    pos: [9.6, 7.4, -1.6],
    radius: 0.72,
    kind: 'pack',
    route: '/station/elite'
  },
  {
    id: 'mock',
    name: '模拟星港',
    latin: 'MOCK TEST',
    desc: '限时综合演练',
    color: '#ff7a7d',
    pos: [11.2, -6.6, -0.6],
    radius: 0.58,
    kind: 'pack',
    route: '/station/mock'
  },
  {
    id: 'lexicon',
    name: '词网',
    latin: 'LEXICON',
    desc: '按主题与构词法看词',
    color: '#58d5e8',
    pos: [-12.0, -3.4, -1.2],
    radius: 0.54,
    kind: 'module',
    route: '/lexicon'
  },
  {
    id: 'orbit',
    name: '星轨',
    latin: 'ORBIT',
    desc: '练习轨迹与错题回顾',
    color: '#c9d4e8',
    pos: [-14.2, 7.2, 2.4],
    radius: 0.46,
    kind: 'module',
    route: '/orbit'
  }
]

export const STATION_MAP: Record<StationId, StationDef> = Object.fromEntries(
  STATIONS.map((s) => [s.id, s])
) as Record<StationId, StationDef>

/** 有内容包的星港，用于统计与筛选 */
export const PACK_STATIONS = STATIONS.filter((s) => s.kind === 'pack')

export function stationOf(id: string | undefined): StationDef {
  return (id && STATION_MAP[id as StationId]) || STATION_MAP.cet4
}
