import type { AvatarId, MapId } from './types'

export const AVATARS: Record<AvatarId, { name: string; title: string; file: string; preview: string; color: string }> = {
  corgi: { name: '尼莫', title: '奶油柯基', file: 'corgi.glb', preview: 'corgi.preview.png', color: '#e9a25f' },
  dino: { name: '阿绿', title: '抹茶恐龙', file: 'dino.glb', preview: 'dino.preview.png', color: '#9fcf75' },
  bunny: { name: '糯米', title: '云朵兔兔', file: 'bunny.glb', preview: 'bunny.preview.png', color: '#e9e3d7' },
}

export type MapClimate = 'sun' | 'mist' | 'snow'

export const MAPS: Record<MapId, {
  name: string
  region: string
  subtitle: string
  weather: string
  temperature: string
  sky: number
  fog: number
  grass: number
  path: number
  accent: string
  climate: MapClimate
  water: boolean
  seed: number
  landmarkName: string
  landmarkHeight: number
  landmarkWidth: number
  landmarkDepth: number
}> = {
  beijing: {
    name: '北京', region: '中国漫游 · 华北 01', subtitle: '故宫、天坛、颐和园与鸟巢，一城走遍京城地标',
    weather: '晴朗', temperature: '22°', sky: 0xb9deea, fog: 0xd9e5dc, grass: 0xa9bd91, path: 0xddd3bf, accent: '#c98662', climate: 'sun', water: false, seed: 1207,
    landmarkName: '重檐宫殿', landmarkHeight: 14, landmarkWidth: 22, landmarkDepth: 12,
  },
  shanghai: {
    name: '上海', region: '中国漫游 · 华东 02', subtitle: '外滩、东方明珠、豫园与武康路，一程读遍申城',
    weather: '晴间云', temperature: '24°', sky: 0xb9d9e4, fog: 0xd8e3df, grass: 0xa7bd98, path: 0xd9d2c7, accent: '#d49a72', climate: 'sun', water: false, seed: 2419,
    landmarkName: '东方明珠', landmarkHeight: 32, landmarkWidth: 8, landmarkDepth: 8,
  },
  guangzhou: {
    name: '广州', region: '中国漫游 · 华南 03', subtitle: '抬头看扭转的塔身，转身走进骑楼老街',
    weather: '晴朗', temperature: '28°', sky: 0xbddfdd, fog: 0xdde7d5, grass: 0xa4bf93, path: 0xe0d2ba, accent: '#dc9c61', climate: 'sun', water: false, seed: 3631,
    landmarkName: '广州塔', landmarkHeight: 34, landmarkWidth: 8, landmarkDepth: 8,
  },
  shenzhen: {
    name: '深圳', region: '中国漫游 · 华南 04', subtitle: '玻璃幕墙映着天空，现代街区一路向海',
    weather: '晴朗', temperature: '27°', sky: 0xb2dce7, fog: 0xd2e3dc, grass: 0xa6bfa0, path: 0xdcd4c6, accent: '#70a89b', climate: 'sun', water: false, seed: 4783,
    landmarkName: '平安金融中心', landmarkHeight: 36, landmarkWidth: 9, landmarkDepth: 9,
  },
  hangzhou: {
    name: '杭州', region: '中国漫游 · 华东 05', subtitle: '雷峰塔守望湖岸，白墙黛瓦映在微风里',
    weather: '薄雾', temperature: '20°', sky: 0xb0cbd0, fog: 0xc3d3c6, grass: 0x94ad94, path: 0xc9cbbd, accent: '#6fa591', climate: 'mist', water: true, seed: 5897,
    landmarkName: '雷峰塔', landmarkHeight: 22, landmarkWidth: 12, landmarkDepth: 12,
  },
  chengdu: {
    name: '成都', region: '中国漫游 · 西南 06', subtitle: '武侯祠、锦里、宽窄巷子与熊猫基地，漫行天府',
    weather: '轻雾', temperature: '21°', sky: 0xbdcec7, fog: 0xccd6c8, grass: 0xa5b69a, path: 0xd7cdbd, accent: '#b99b68', climate: 'mist', water: true, seed: 6911,
    landmarkName: '安顺廊桥', landmarkHeight: 14, landmarkWidth: 24, landmarkDepth: 10,
  },
  xian: {
    name: '西安', region: '中国漫游 · 西北 07', subtitle: '大雁塔、大唐不夜城、兵马俑与城墙，一步入长安',
    weather: '晴朗', temperature: '23°', sky: 0xc3dade, fog: 0xe0dfce, grass: 0xb5b795, path: 0xdccdb6, accent: '#b87855', climate: 'sun', water: false, seed: 7129,
    landmarkName: '西安钟楼', landmarkHeight: 20, landmarkWidth: 13, landmarkDepth: 13,
  },
  wuhan: {
    name: '武汉', region: '中国漫游 · 华中 08', subtitle: '黄鹤楼层层起檐，江风穿过开阔街衢',
    weather: '晴间云', temperature: '25°', sky: 0xb8dae2, fog: 0xd7e2d6, grass: 0xa8bb95, path: 0xd9cfbf, accent: '#cc8567', climate: 'sun', water: true, seed: 8243,
    landmarkName: '黄鹤楼', landmarkHeight: 24, landmarkWidth: 16, landmarkDepth: 16,
  },
  nanjing: {
    name: '南京', region: '中国漫游 · 华东 09', subtitle: '夫子庙前灯影温暖，梧桐挨着古老石门',
    weather: '薄雾', temperature: '21°', sky: 0xb7cbca, fog: 0xcbd5ca, grass: 0x9faf94, path: 0xd2cbbc, accent: '#87966b', climate: 'mist', water: false, seed: 9377,
    landmarkName: '夫子庙', landmarkHeight: 14, landmarkWidth: 20, landmarkDepth: 10,
  },
  changsha: {
    name: '长沙', region: '中国漫游 · 华中 10', subtitle: '爱晚亭藏在绿意里，书院街巷慢悠悠',
    weather: '晴朗', temperature: '26°', sky: 0xbedde1, fog: 0xdde4d2, grass: 0xacbd96, path: 0xdeccb2, accent: '#d68b63', climate: 'sun', water: false, seed: 104729,
    landmarkName: '爱晚亭', landmarkHeight: 14, landmarkWidth: 13, landmarkDepth: 13,
  },
}

export interface LakeLayout {
  x: number
  z: number
  shoreWidth: number
  shoreHeight: number
  waterRadius: number
  waterScaleX: number
  waterScaleZ: number
  waterY: number
  rotation: number
}

const DEFAULT_LAKE_LAYOUT: LakeLayout = {
  x: 28, z: 35, shoreWidth: 31, shoreHeight: 1.55, waterRadius: 11.6,
  waterScaleX: 0.78, waterScaleZ: 1, waterY: 0.62, rotation: 0.18,
}

export const LAKE_LAYOUTS: Partial<Record<MapId, LakeLayout>> = {
  hangzhou: {
    x: 42, z: 42, shoreWidth: 58, shoreHeight: 1.75, waterRadius: 22.4,
    waterScaleX: 1.05, waterScaleZ: 0.9, waterY: 0.72, rotation: 0.12,
  },
}

export function getLakeLayout(map: MapId) {
  return MAPS[map].water ? LAKE_LAYOUTS[map] ?? DEFAULT_LAKE_LAYOUT : null
}

export function insideLakeFootprint(map: MapId, x: number, z: number, padding = 0) {
  const lake = getLakeLayout(map)
  if (!lake) return false
  return Math.hypot(x - lake.x, z - lake.z) < lake.shoreWidth * 0.5 + padding
}

export function insideLakeWater(map: MapId, x: number, z: number, padding = 0) {
  const lake = getLakeLayout(map)
  if (!lake) return false
  const dx = x - lake.x
  const dz = z - lake.z
  const cos = Math.cos(lake.rotation)
  const sin = Math.sin(lake.rotation)
  const localX = cos * dx - sin * dz
  const localZ = sin * dx + cos * dz
  const radiusX = lake.waterRadius * lake.waterScaleX + padding
  const radiusZ = lake.waterRadius * lake.waterScaleZ + padding
  return (localX * localX) / (radiusX * radiusX) + (localZ * localZ) / (radiusZ * radiusZ) < 1
}

export const WORLD = {
  homeWidth: 18.2,
  homeDepth: 14.7,
  homeHeight: 9.7125,
  // Spawn in the middle of the house so the arrival feels grounded and
  // the player discovers the rooms by walking rather than appearing at the
  // stairwell threshold.
  homeSpawn: { x: 0, z: 0, yaw: 0 },
  plazaSpawn: { x: 0, z: 28, yaw: Math.PI },
  lakeSpawn: { x: 11, z: 28, yaw: Math.atan2(-31, -14) },
  landmarkPosition: { x: 0, z: 66 },
  upperFloorY: 4.363158,
  mirrorPosition: { x: 1.1, y: 0, z: 0.88 },
  mirrorScale: 0.75,
  mirrorRotation: -Math.PI / 2,
  globePosition: { x: -4.275, z: 2.025 },
  // Front door — keeps the original courtyard exit near the garden gate.
  doorPosition: { x: 3.2425, z: 3.9375 },
  // Stair landing at the ground-floor end of the blocked stairwell. The
  // player can walk up to this point and choose between 出门 or 上楼.
  stairsPosition: { x: 3.5, z: 2.15 },
  // Upper landing where the player teleports to when ascending.
  stairsUpperPosition: { x: 3.0, z: -1.5, yaw: Math.PI },
  // Free-floor centre of the second floor (away from upper stairs landing)
  // so the descend interaction does not trap the player against furniture.
  secondFloorCenter: { x: -2.5, z: 0.8, yaw: 0 },
  // Core travel-app anchors use the furniture already present in the reference home.
  travelDeskPosition: { x: -3.53, y: 4.363158, z: -0.15 },
  calendarPosition: { x: 0.55, y: 0, z: 2.92 },
  weatherPosition: { x: 4.72, y: 0, z: -0.3 },
  favoritesPosition: { x: 0.12, y: 4.363158, z: -2.28 },
  bounds: 78,
  playerHeight: 1.62,
  walkSpeed: 2.45,
  runSpeed: 4.4,
  avatarTurnSpeed: 2.8,
  avatarTurnSmoothing: 4.2,
  walkGaitSpeed: 6.2,
  runGaitSpeed: 9.8,
}

export interface CityLandmarkConfig {
  id: string
  name: string
  shortName: string
  file: string
  detail: string
  height: number
  width: number
  depth: number
  radius: number
  position: { x: number; z: number }
  view: { x: number; z: number; yaw: number }
  mapLeft: string
  mapTop: string
  rotation?: number
  baseY?: number
}

export const BEIJING_LANDMARKS = [
  {
    id: 'forbidden-city', name: '北京故宫', shortName: '故宫', file: 'forbidden-city.glb',
    detail: '中轴殿群 · 红墙金瓦', height: 10, width: 26, depth: 24, radius: 18,
    position: { x: 0, z: 66 }, view: { x: 0, z: 40, yaw: Math.PI },
    mapLeft: '50%', mapTop: '10%',
  },
  {
    id: 'temple-of-heaven', name: '北京天坛', shortName: '天坛', file: 'temple-of-heaven.glb',
    detail: '祈年殿 · 三重蓝瓦檐', height: 16, width: 23, depth: 22, radius: 17,
    position: { x: 46, z: 46 }, view: { x: 46, z: 20, yaw: Math.PI },
    mapLeft: '79%', mapTop: '31%',
  },
  {
    id: 'summer-palace', name: '北京颐和园', shortName: '颐和园', file: 'summer-palace.glb',
    detail: '佛香阁 · 园林与湖岸', height: 13, width: 26, depth: 25, radius: 18,
    position: { x: -46, z: 46 }, view: { x: -46, z: 20, yaw: Math.PI },
    mapLeft: '20%', mapTop: '31%',
  },
  {
    id: 'birds-nest', name: '北京鸟巢', shortName: '鸟巢', file: 'birds-nest.glb',
    detail: '国家体育场 · 编织钢结构', height: 7, width: 27, depth: 27, radius: 18,
    position: { x: 42, z: 3 }, view: { x: 16, z: 3, yaw: -Math.PI / 2 },
    mapLeft: '80%', mapTop: '76%',
  },
] as const

export const HANGZHOU_LANDMARKS = [
  {
    id: 'leifeng-pagoda', name: '杭州雷峰塔', shortName: '雷峰塔', file: 'leifeng-pagoda.glb',
    detail: '五层八角 · 湖山相望', height: 22, width: 15, depth: 15, radius: 15,
    position: { x: 0, z: 66 }, view: { x: 0, z: 32, yaw: Math.PI },
    mapLeft: '50%', mapTop: '10%',
  },
  {
    id: 'west-lake', name: '杭州西湖', shortName: '西湖', file: 'west-lake.glb',
    detail: '三潭印月 · 湖心亭与荷塘', height: 10, width: 29, depth: 26, radius: 19,
    position: { x: -46, z: 46 }, view: { x: -46, z: 18, yaw: Math.PI },
    mapLeft: '20%', mapTop: '31%',
  },
  {
    id: 'broken-bridge', name: '杭州断桥', shortName: '断桥', file: 'broken-bridge.glb',
    detail: '湖上白堤石桥 · 单拱与石栏', height: 7, width: 30, depth: 13, radius: 18,
    position: { x: 42, z: 42 }, view: { x: 11, z: 28, yaw: Math.atan2(-31, -14) },
    mapLeft: '79%', mapTop: '35%', baseY: 0.26,
  },
  {
    id: 'lingyin-temple', name: '杭州灵隐寺', shortName: '灵隐寺', file: 'lingyin-temple.glb',
    detail: '重檐大殿 · 松院香炉', height: 12, width: 25, depth: 21, radius: 17,
    position: { x: 42, z: 3 }, view: { x: 16, z: 3, yaw: -Math.PI / 2 },
    mapLeft: '80%', mapTop: '76%',
  },
] as const satisfies readonly CityLandmarkConfig[]

export const SHANGHAI_LANDMARKS = [
  {
    id: 'oriental-pearl', name: '上海东方明珠', shortName: '东方明珠', file: 'oriental-pearl.glb',
    detail: '双球塔身 · 斜撑柱与尖刹', height: 32, width: 14, depth: 14, radius: 16,
    position: { x: 0, z: 66 }, view: { x: 0, z: 10, yaw: Math.PI },
    mapLeft: '50%', mapTop: '10%',
  },
  {
    id: 'bund', name: '上海外滩', shortName: '外滩', file: 'bund.glb',
    detail: '万国建筑群 · 钟楼与柱廊', height: 14, width: 31, depth: 19, radius: 19,
    position: { x: -46, z: 46 }, view: { x: -46, z: 12, yaw: Math.PI },
    mapLeft: '20%', mapTop: '31%', rotation: -Math.PI / 2,
  },
  {
    id: 'yu-garden', name: '上海豫园', shortName: '豫园', file: 'yu-garden.glb',
    detail: '湖心茶楼 · 曲桥与重檐', height: 12, width: 25, depth: 23, radius: 18,
    position: { x: 46, z: 46 }, view: { x: 46, z: 17, yaw: Math.PI },
    mapLeft: '79%', mapTop: '31%', rotation: Math.PI / 2,
  },
  {
    id: 'wukang-road', name: '上海武康路', shortName: '武康路', file: 'wukang-road.glb',
    detail: '武康大楼 · 船形红砖立面', height: 17, width: 18, depth: 25, radius: 17,
    position: { x: 42, z: 3 }, view: { x: 6, z: 3, yaw: -Math.PI / 2 },
    mapLeft: '80%', mapTop: '76%',
  },
] as const satisfies readonly CityLandmarkConfig[]

export const CHENGDU_LANDMARKS = [
  {
    id: 'wuhou-shrine', name: '成都武侯祠', shortName: '武侯祠', file: 'wuhou-shrine.glb',
    detail: '红墙门殿 · 重檐与灯笼', height: 12, width: 25, depth: 18, radius: 17,
    position: { x: 0, z: 66 }, view: { x: 0, z: 34, yaw: Math.PI },
    mapLeft: '50%', mapTop: '10%', rotation: Math.PI / 2,
  },
  {
    id: 'jinli-street', name: '成都锦里', shortName: '锦里', file: 'jinli-street.glb',
    detail: '川西老街 · 木商铺与红灯笼', height: 12, width: 30, depth: 24, radius: 19,
    position: { x: -46, z: 46 }, view: { x: -46, z: 16, yaw: Math.PI },
    mapLeft: '20%', mapTop: '31%', rotation: Math.PI / 2,
  },
  {
    id: 'kuanzhai-alley', name: '成都宽窄巷子', shortName: '宽窄巷子', file: 'kuanzhai-alley.glb',
    detail: '青砖院落 · 拱门与灰瓦', height: 9, width: 28, depth: 18, radius: 18,
    position: { x: 46, z: 46 }, view: { x: 46, z: 18, yaw: Math.PI },
    mapLeft: '79%', mapTop: '31%', rotation: Math.PI / 2,
  },
  {
    id: 'panda-base', name: '成都熊猫基地', shortName: '熊猫基地', file: 'panda-base.glb',
    detail: '竹林栖居 · 大熊猫与原木平台', height: 13, width: 22, depth: 20, radius: 17,
    position: { x: 42, z: 3 }, view: { x: 10, z: 3, yaw: -Math.PI / 2 },
    mapLeft: '80%', mapTop: '76%',
  },
] as const satisfies readonly CityLandmarkConfig[]

export const XIAN_LANDMARKS = [
  {
    id: 'dayan-pagoda', name: '西安大雁塔', shortName: '大雁塔', file: 'dayan-pagoda.glb',
    detail: '七层方塔 · 密檐与拱窗', height: 30, width: 16, depth: 16, radius: 16,
    position: { x: 0, z: 66 }, view: { x: 0, z: 10, yaw: Math.PI },
    mapLeft: '50%', mapTop: '10%',
  },
  {
    id: 'datang-everbright', name: '西安大唐不夜城', shortName: '不夜城', file: 'datang-everbright.glb',
    detail: '唐风门殿 · 金檐与红灯笼', height: 14, width: 31, depth: 23, radius: 19,
    position: { x: -46, z: 46 }, view: { x: -46, z: 12, yaw: Math.PI },
    mapLeft: '20%', mapTop: '31%', rotation: Math.PI / 2,
  },
  {
    id: 'terracotta-warriors', name: '西安兵马俑', shortName: '兵马俑', file: 'terracotta-warriors.glb',
    detail: '陶俑军阵 · 铠甲与发髻', height: 9, width: 26, depth: 21, radius: 18,
    position: { x: 46, z: 46 }, view: { x: 46, z: 18, yaw: Math.PI },
    mapLeft: '79%', mapTop: '31%', rotation: Math.PI / 2,
  },
  {
    id: 'city-wall', name: '西安城墙', shortName: '城墙', file: 'city-wall.glb',
    detail: '古城门 · 城砖与三重城楼', height: 16, width: 30, depth: 20, radius: 19,
    position: { x: 42, z: 3 }, view: { x: 6, z: 3, yaw: -Math.PI / 2 },
    mapLeft: '80%', mapTop: '76%', rotation: 0,
  },
] as const satisfies readonly CityLandmarkConfig[]

export type BeijingLandmarkId = typeof BEIJING_LANDMARKS[number]['id']
export type BeijingLandmarkConfig = typeof BEIJING_LANDMARKS[number]
export type HangzhouLandmarkId = typeof HANGZHOU_LANDMARKS[number]['id']
export type ShanghaiLandmarkId = typeof SHANGHAI_LANDMARKS[number]['id']
export type ChengduLandmarkId = typeof CHENGDU_LANDMARKS[number]['id']
export type XianLandmarkId = typeof XIAN_LANDMARKS[number]['id']

export const CITY_LANDMARKS: Partial<Record<MapId, readonly CityLandmarkConfig[]>> = {
  beijing: BEIJING_LANDMARKS,
  hangzhou: HANGZHOU_LANDMARKS,
  shanghai: SHANGHAI_LANDMARKS,
  chengdu: CHENGDU_LANDMARKS,
  xian: XIAN_LANDMARKS,
}

export const DURATION = 52
