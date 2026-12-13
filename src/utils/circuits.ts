import { CircuitDefinition, CircuitId } from '../types/study';

// Normalized circuit coordinates in [0.06..0.94] x [0.12..0.88] space
// Paired with generated top-down nadir aerial satellite terrain backdrops
export const CIRCUITS: Record<CircuitId, CircuitDefinition> = {
  suzuka: {
    id: 'suzuka',
    nameJa: '鈴鹿サーキット',
    nameEn: 'Suzuka International',
    country: '日本',
    lengthKm: 5.807,
    baseLapSeconds: 42,
    topSpeedKmh: 324,
    minCornerSpeedKmh: 68,
    sectorSplits: [0.34, 0.72],
    drsZones: [
      [0.91, 0.999],
      [0.0, 0.08],
    ],
    aerialImageUrl: '/src/assets/images/aerial_terrain_suzuka_1797118823811.jpg',
    speedTrapT: 0.97,
    drsLabelT: 0.96,
    overpassRange: [0.76, 0.85],
    ferrisWheel: { x: 0.72, y: 0.86, radius: 34 },
    controlPoints: [
      { x: 0.71, y: 0.67 }, // Main Straight Start/Finish
      { x: 0.84, y: 0.67 }, // Turn 1 braking
      { x: 0.88, y: 0.59 }, // Turn 1-2 apex
      { x: 0.81, y: 0.53 }, // S Curves entry
      { x: 0.85, y: 0.45 }, // S Curves mid
      { x: 0.78, y: 0.41 }, // S Curves exit
      { x: 0.72, y: 0.34 }, // Dunlop Curve
      { x: 0.63, y: 0.39 }, // Degner 1
      { x: 0.59, y: 0.47 }, // Degner 2
      { x: 0.53, y: 0.51 }, // Underpass approaching Hairpin
      { x: 0.45, y: 0.41 }, // Hairpin turn-in
      { x: 0.39, y: 0.48 }, // Hairpin exit
      { x: 0.31, y: 0.51 }, // 200R sweep
      { x: 0.16, y: 0.49 }, // Spoon entry
      { x: 0.11, y: 0.38 }, // Spoon apex 1
      { x: 0.16, y: 0.27 }, // Spoon exit
      { x: 0.31, y: 0.26 }, // Back straight
      { x: 0.49, y: 0.31 }, // Approach to 130R
      { x: 0.57, y: 0.39 }, // 130R overpass crossover
      { x: 0.58, y: 0.58 }, // Casio Triangle entry
      { x: 0.62, y: 0.66 }, // Chicane exit to main straight
    ],
    pitLanePoints: [
      { x: 0.63, y: 0.62 },
      { x: 0.72, y: 0.62 },
      { x: 0.81, y: 0.63 },
    ],
    pitEntryT: 0.915,
    pitExitT: 0.055,
    grandstands: [
      { x: 0.72, y: 0.73, w: 122, h: 17, angle: 0 }, // Main Grandstand
      { x: 0.92, y: 0.58, w: 68, h: 15, angle: -1.25 }, // Turn 1-2 Grandstand
      { x: 0.08, y: 0.39, w: 72, h: 14, angle: 1.52 }, // Spoon Grandstand
      { x: 0.74, y: 0.28, w: 58, h: 13, angle: 0.25 }, // Dunlop Grandstand
      { x: 0.50, y: 0.61, w: 56, h: 13, angle: 0.68 }, // Chicane Grandstand
    ],
    paddock: { x: 0.70, y: 0.55, w: 108, h: 38, angle: 0 },
    gravelZones: [
      { tStart: 0.05, tEnd: 0.13, side: 1, width: 22 }, // Turn 1-2 gravel
      { tStart: 0.27, tEnd: 0.35, side: 1, width: 18 }, // Dunlop / Degner gravel
      { tStart: 0.46, tEnd: 0.52, side: 1, width: 19 }, // Hairpin gravel
      { tStart: 0.61, tEnd: 0.71, side: 1, width: 22 }, // Spoon gravel
      { tStart: 0.86, tEnd: 0.92, side: -1, width: 16 }, // Chicane gravel
    ],
    corners: [
      { name: '1-2 コーナー', t: 0.09, offsetX: 34, offsetY: 16 },
      { name: 'S字', t: 0.20, offsetX: 24, offsetY: -18 },
      { name: 'ダンロップ', t: 0.29, offsetX: -4, offsetY: -22 },
      { name: 'デグナー', t: 0.35, offsetX: 36, offsetY: -10 },
      { name: 'ヘアピン', t: 0.49, offsetX: -36, offsetY: 20 },
      { name: 'スプーン', t: 0.67, offsetX: -12, offsetY: -26 },
      { name: '130R', t: 0.80, offsetX: 16, offsetY: -22 },
      { name: 'シケイン', t: 0.91, offsetX: -38, offsetY: 14 },
    ],
    turnNumbers: [
      { num: 1, t: 0.07, side: -1, dist: 19 },
      { num: 3, t: 0.16, side: 1, dist: 19 },
      { num: 4, t: 0.21, side: 1, dist: 20 },
      { num: 5, t: 0.26, side: 1, dist: 19 },
      { num: 6, t: 0.30, side: -1, dist: 19 },
      { num: 7, t: 0.34, side: -1, dist: 19 },
      { num: 9, t: 0.41, side: -1, dist: 19 },
      { num: 11, t: 0.48, side: -1, dist: 20 },
      { num: 12, t: 0.56, side: -1, dist: 18 },
      { num: 13, t: 0.63, side: -1, dist: 19 },
      { num: 14, t: 0.69, side: 1, dist: 20 },
      { num: 15, t: 0.81, side: -1, dist: 19 },
      { num: 16, t: 0.85, side: 1, dist: 19 },
      { num: 17, t: 0.90, side: -1, dist: 19 },
      { num: 18, t: 0.93, side: -1, dist: 18 },
    ],
  },

  monza: {
    id: 'monza',
    nameJa: 'モンツァ・サーキット',
    nameEn: 'Autodromo Nazionale Monza',
    country: 'イタリア',
    lengthKm: 5.793,
    baseLapSeconds: 36,
    topSpeedKmh: 348,
    minCornerSpeedKmh: 76,
    sectorSplits: [0.35, 0.71],
    drsZones: [
      [0.86, 0.999],
      [0.0, 0.14],
      [0.52, 0.68],
    ],
    aerialImageUrl: '/src/assets/images/aerial_terrain_monza_1797118844813.jpg',
    speedTrapT: 0.08,
    drsLabelT: 0.95,
    controlPoints: [
      { x: 0.56, y: 0.75 }, // Main Straight Start/Finish
      { x: 0.83, y: 0.75 }, // Braking for Rettifilo
      { x: 0.87, y: 0.68 }, // Prima Variante chicane
      { x: 0.83, y: 0.52 }, // Curva Grande
      { x: 0.73, y: 0.35 }, // Roggia entry
      { x: 0.65, y: 0.33 }, // Roggia exit
      { x: 0.61, y: 0.20 }, // Lesmo 1
      { x: 0.48, y: 0.20 }, // Lesmo 2
      { x: 0.38, y: 0.33 }, // Serraglio straight
      { x: 0.24, y: 0.39 }, // Ascari entry
      { x: 0.18, y: 0.46 }, // Ascari exit
      { x: 0.14, y: 0.64 }, // Back straight
      { x: 0.17, y: 0.78 }, // Parabolica entry
      { x: 0.33, y: 0.78 }, // Parabolica exit
    ],
    pitLanePoints: [
      { x: 0.47, y: 0.70 },
      { x: 0.61, y: 0.70 },
      { x: 0.74, y: 0.71 },
    ],
    pitEntryT: 0.92,
    pitExitT: 0.09,
    grandstands: [
      { x: 0.60, y: 0.82, w: 140, h: 17, angle: 0 }, // Central Grandstand
      { x: 0.89, y: 0.75, w: 54, h: 15, angle: -0.6 }, // Prima Variante
      { x: 0.17, y: 0.84, w: 72, h: 15, angle: 0.2 }, // Parabolica
      { x: 0.16, y: 0.36, w: 56, h: 14, angle: -0.6 }, // Ascari
    ],
    paddock: { x: 0.59, y: 0.63, w: 112, h: 36, angle: 0 },
    gravelZones: [
      { tStart: 0.12, tEnd: 0.20, side: 1, width: 20 }, // Prima Variante
      { tStart: 0.42, tEnd: 0.50, side: 1, width: 20 }, // Lesmo 1 & 2
      { tStart: 0.64, tEnd: 0.72, side: 1, width: 20 }, // Ascari
      { tStart: 0.81, tEnd: 0.90, side: 1, width: 24 }, // Parabolica
    ],
    corners: [
      { name: '第1シケイン', t: 0.15, offsetX: 28, offsetY: 16 },
      { name: 'クルヴァ・グランデ', t: 0.25, offsetX: 38, offsetY: 0 },
      { name: 'ロッジア', t: 0.36, offsetX: 14, offsetY: -20 },
      { name: 'レズモ', t: 0.46, offsetX: 0, offsetY: -22 },
      { name: 'アスカリ', t: 0.67, offsetX: -32, offsetY: -18 },
      { name: 'パラボリカ', t: 0.86, offsetX: -24, offsetY: 22 },
    ],
    turnNumbers: [
      { num: 1, t: 0.13, side: 1, dist: 19 },
      { num: 2, t: 0.17, side: -1, dist: 19 },
      { num: 3, t: 0.25, side: -1, dist: 19 },
      { num: 4, t: 0.34, side: 1, dist: 19 },
      { num: 5, t: 0.38, side: -1, dist: 19 },
      { num: 6, t: 0.44, side: -1, dist: 19 },
      { num: 7, t: 0.49, side: -1, dist: 19 },
      { num: 8, t: 0.65, side: 1, dist: 19 },
      { num: 9, t: 0.68, side: -1, dist: 19 },
      { num: 10, t: 0.71, side: 1, dist: 19 },
      { num: 11, t: 0.86, side: -1, dist: 20 },
    ],
  },

  monaco: {
    id: 'monaco',
    nameJa: 'モナコ市街地コース',
    nameEn: 'Circuit de Monaco',
    country: 'モナコ',
    lengthKm: 3.337,
    baseLapSeconds: 46,
    topSpeedKmh: 292,
    minCornerSpeedKmh: 52,
    sectorSplits: [0.34, 0.69],
    drsZones: [[0.89, 0.999]],
    aerialImageUrl: '/src/assets/images/aerial_terrain_monaco_1797118848251.jpg',
    speedTrapT: 0.61,
    drsLabelT: 0.95,
    tunnelRange: [0.53, 0.63],
    controlPoints: [
      { x: 0.27, y: 0.72 }, // Start/Finish Straight (Boulevard Albert 1er)
      { x: 0.41, y: 0.65 }, // Sainte Devote
      { x: 0.47, y: 0.49 }, // Beau Rivage climb
      { x: 0.56, y: 0.31 }, // Massenet
      { x: 0.70, y: 0.22 }, // Casino Square
      { x: 0.77, y: 0.30 }, // Mirabeau Haute
      { x: 0.66, y: 0.37 }, // Fairmont Hairpin
      { x: 0.74, y: 0.45 }, // Portier
      { x: 0.64, y: 0.55 }, // Tunnel along coast
      { x: 0.50, y: 0.63 }, // Nouvelle Chicane
      { x: 0.39, y: 0.57 }, // Tabac
      { x: 0.27, y: 0.53 }, // Swimming Pool 1
      { x: 0.22, y: 0.61 }, // Swimming Pool 2
      { x: 0.14, y: 0.73 }, // La Rascasse
      { x: 0.19, y: 0.79 }, // Anthony Noghes
    ],
    pitLanePoints: [
      { x: 0.22, y: 0.77 },
      { x: 0.31, y: 0.73 },
      { x: 0.38, y: 0.69 },
    ],
    pitEntryT: 0.94,
    pitExitT: 0.085,
    grandstands: [
      { x: 0.33, y: 0.79, w: 94, h: 14, angle: -0.42 }, // Main Straight Grandstand
      { x: 0.45, y: 0.69, w: 46, h: 14, angle: -0.55 }, // Sainte Devote
      { x: 0.33, y: 0.47, w: 58, h: 13, angle: 0.3 }, // Tabac / Pool
      { x: 0.75, y: 0.18, w: 52, h: 14, angle: 0.4 }, // Casino
    ],
    paddock: { x: 0.31, y: 0.63, w: 72, h: 28, angle: -0.35 },
    gravelZones: [
      { tStart: 0.08, tEnd: 0.13, side: 1, width: 12 }, // Ste Devote escape
      { tStart: 0.64, tEnd: 0.69, side: 1, width: 12 }, // Nouvelle Chicane runoff
    ],
    corners: [
      { name: 'サン・デヴォート', t: 0.11, offsetX: -28, offsetY: -22 },
      { name: 'カジノ広場', t: 0.29, offsetX: 14, offsetY: -22 },
      { name: 'フェアモントヘアピン', t: 0.44, offsetX: -46, offsetY: -14 },
      { name: 'トンネル', t: 0.58, offsetX: 28, offsetY: 18 },
      { name: 'ヌーベルシケイン', t: 0.68, offsetX: 24, offsetY: 24 },
      { name: 'スイミングプール', t: 0.79, offsetX: -28, offsetY: -22 },
      { name: 'ラスカス', t: 0.91, offsetX: -26, offsetY: 20 },
    ],
    turnNumbers: [
      { num: 1, t: 0.09, side: 1, dist: 18 },
      { num: 3, t: 0.24, side: -1, dist: 18 },
      { num: 4, t: 0.30, side: -1, dist: 18 },
      { num: 5, t: 0.38, side: 1, dist: 18 },
      { num: 6, t: 0.44, side: 1, dist: 18 },
      { num: 8, t: 0.51, side: 1, dist: 18 },
      { num: 10, t: 0.66, side: -1, dist: 18 },
      { num: 12, t: 0.73, side: 1, dist: 18 },
      { num: 14, t: 0.80, side: -1, dist: 18 },
      { num: 18, t: 0.91, side: 1, dist: 18 },
      { num: 19, t: 0.95, side: 1, dist: 18 },
    ],
  },

  silverstone: {
    id: 'silverstone',
    nameJa: 'シルバーストン',
    nameEn: 'Silverstone Circuit',
    country: 'イギリス',
    lengthKm: 5.891,
    baseLapSeconds: 40,
    topSpeedKmh: 330,
    minCornerSpeedKmh: 78,
    sectorSplits: [0.32, 0.66],
    drsZones: [
      [0.24, 0.35],
      [0.72, 0.84],
    ],
    aerialImageUrl: '/src/assets/images/aerial_terrain_silverstone_1797118826938.jpg',
    speedTrapT: 0.30,
    drsLabelT: 0.80,
    controlPoints: [
      { x: 0.36, y: 0.78 }, // Hamilton Straight
      { x: 0.54, y: 0.74 }, // Abbey
      { x: 0.60, y: 0.62 }, // Village
      { x: 0.52, y: 0.55 }, // The Loop
      { x: 0.66, y: 0.44 }, // Wellington Straight
      { x: 0.80, y: 0.36 }, // Brooklands
      { x: 0.85, y: 0.47 }, // Luffield
      { x: 0.78, y: 0.55 }, // Woodcote
      { x: 0.73, y: 0.25 }, // Copse
      { x: 0.55, y: 0.21 }, // Maggotts
      { x: 0.43, y: 0.28 }, // Becketts
      { x: 0.31, y: 0.23 }, // Chapel
      { x: 0.16, y: 0.44 }, // Hangar Straight
      { x: 0.14, y: 0.64 }, // Stowe
      { x: 0.22, y: 0.75 }, // Vale & Club
    ],
    pitLanePoints: [
      { x: 0.29, y: 0.73 },
      { x: 0.39, y: 0.72 },
      { x: 0.48, y: 0.71 },
    ],
    pitEntryT: 0.93,
    pitExitT: 0.085,
    grandstands: [
      { x: 0.41, y: 0.84, w: 118, h: 17, angle: -0.2 }, // Hamilton / Club Grandstand
      { x: 0.89, y: 0.44, w: 62, h: 15, angle: 1.45 }, // Luffield Grandstand
      { x: 0.46, y: 0.16, w: 80, h: 14, angle: 0.1 }, // Becketts Grandstand
      { x: 0.09, y: 0.65, w: 58, h: 15, angle: 1.4 }, // Stowe Grandstand
    ],
    paddock: { x: 0.39, y: 0.66, w: 106, h: 32, angle: -0.18 }, // Silverstone Wing Paddock
    gravelZones: [
      { tStart: 0.08, tEnd: 0.15, side: 1, width: 20 }, // Abbey / Village
      { tStart: 0.34, tEnd: 0.43, side: 1, width: 20 }, // Brooklands / Luffield
      { tStart: 0.52, tEnd: 0.58, side: 1, width: 22 }, // Copse
      { tStart: 0.83, tEnd: 0.90, side: 1, width: 22 }, // Stowe
    ],
    corners: [
      { name: 'アビー', t: 0.09, offsetX: 24, offsetY: 16 },
      { name: 'ブルックランズ', t: 0.35, offsetX: 26, offsetY: -18 },
      { name: 'コプス', t: 0.54, offsetX: 24, offsetY: -16 },
      { name: 'マゴッツ＆ベケッツ', t: 0.66, offsetX: -12, offsetY: -24 },
      { name: 'ハンガーストレート', t: 0.76, offsetX: -54, offsetY: -10 },
      { name: 'ストウ', t: 0.87, offsetX: -26, offsetY: 18 },
      { name: 'クラブ', t: 0.95, offsetX: -16, offsetY: 22 },
    ],
    turnNumbers: [
      { num: 1, t: 0.08, side: -1, dist: 19 },
      { num: 3, t: 0.15, side: 1, dist: 19 },
      { num: 4, t: 0.20, side: -1, dist: 19 },
      { num: 6, t: 0.35, side: -1, dist: 19 },
      { num: 7, t: 0.40, side: -1, dist: 19 },
      { num: 9, t: 0.54, side: -1, dist: 19 },
      { num: 11, t: 0.63, side: 1, dist: 19 },
      { num: 12, t: 0.67, side: -1, dist: 19 },
      { num: 13, t: 0.70, side: 1, dist: 19 },
      { num: 15, t: 0.86, side: -1, dist: 19 },
      { num: 16, t: 0.91, side: 1, dist: 19 },
      { num: 18, t: 0.96, side: -1, dist: 19 },
    ],
  },
};

export const CIRCUIT_LIST: CircuitDefinition[] = [
  CIRCUITS.suzuka,
  CIRCUITS.monza,
  CIRCUITS.monaco,
  CIRCUITS.silverstone,
];
