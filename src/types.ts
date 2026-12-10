export type Point = { x: number; y: number; radius: number }
export type Region = { color: number; path: string; points: Point[] }
export type Geometry = { width: number; height: number; palette: string[]; regions: Region[]; colorMap?: Uint8Array }
export type Settings = { colors: number; detail: number; smoothing: number; line: number; numberSize: number; labels: number; resolution: number; maxNumberSize: boolean }
export const defaults: Settings = { colors: 18, detail: 40, smoothing: 3, line: 1.6, numberSize: 100, labels: 3, resolution: 3072, maxNumberSize: false }
