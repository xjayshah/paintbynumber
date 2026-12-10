export type Point = { x: number; y: number; radius: number }
export type Region = { color: number; path: string; points: Point[] }
export type Geometry = { width: number; height: number; palette: string[]; regions: Region[] }
export type Settings = { colors: number; detail: number; smoothing: number; line: number; numberSize: number; labels: number; resolution: number }
export const defaults: Settings = { colors: 16, detail: 45, smoothing: 1, line: 1.2, numberSize: 100, labels: 1, resolution: 3072 }
