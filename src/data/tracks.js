// Endless Tide (ゆくえなき夜に), 1993 — the visual score.
// Times are seconds into the album as uploaded in full on YouTube.
// Inside each track, keyframes use seconds relative to the track's start:
//   moods:    [t, preset, transitionSeconds]
//   shots:    [t, shot, transitionSeconds]
//   whispers: [t, text, holdSeconds]
// The inner moments were placed by ear from the author's own description of each piece.

export const VIDEO_ID = '9fvGgaqo61s';
export const ALBUM_END = 2613;

export const TRACKS = [
  {
    n: 1,
    start: 0,
    kanji: 'いざない',
    romaji: 'Izanai',
    title: 'Introduction',
    meaning: 'An invitation',
    season: 'Spring',
    line: 'The sea arrives first. Then low strings, like a hand held out.',
    credit: 'Composed by Tomoyuki Asakawa',
    moods: [
      [0, 'veil', 0],
      [2, 'spring', 26],
      [140, 'hope', 50],
      [290, 'spring', 50],
    ],
    shots: [
      [0, 'cover', 0],
      [24, 'coverNear', 120],
      [160, 'open', 160],
      [325, 'drift', 110],
    ],
    whispers: [
      [70, 'Naive, the way calm things are.', 8],
      [215, 'Every low string leaves a ring of light.', 8],
    ],
  },
  {
    n: 2,
    start: 360,
    kanji: 'いとなみ',
    romaji: 'Itonami',
    title: 'Itonami',
    meaning: 'The workings of life',
    season: 'Spring',
    line: 'A story told the way waves are: it goes, and it comes back.',
    credit: 'Composed by Tomoyuki Asakawa',
    moods: [
      [0, 'joy', 24],
      [138, 'whisper', 22],
      [205, 'joy', 26],
      [262, 'spring', 20],
      [292, 'cascade', 6],
      [314, 'spring', 12],
    ],
    shots: [
      [0, 'drift', 40],
      [55, 'open', 85],
      [140, 'low', 22],
      [164, 'lowClose', 36],
      [205, 'open', 45],
      [262, 'drift', 50],
    ],
    whispers: [
      [150, 'Come closer.', 6],
      [166, 'It wants to tell you something.', 9],
      [184, 'Something only the tide remembers.', 9],
    ],
  },
  {
    n: 3,
    start: 682,
    kanji: '未知',
    romaji: 'Michi',
    title: 'Unknown',
    meaning: 'The unknown',
    season: 'Summer',
    line: 'Calm and torrential at once. Michi also sounds like 道: the path.',
    credit: 'Composed by Tomoyuki Asakawa',
    moods: [
      [0, 'cold', 26],
      [48, 'torrent', 60],
      [200, 'salvation', 30],
      [272, 'neutral', 35],
      [318, 'dark', 40],
      [350, 'cold', 30],
      [390, 'ascent', 40],
      [455, 'spring', 26],
    ],
    shots: [
      [0, 'open', 30],
      [38, 'swell', 70],
      [190, 'drift', 40],
      [272, 'open', 50],
      [378, 'high', 62],
      [448, 'drift', 34],
    ],
    whispers: [
      [120, 'Calm. And still, everything at once.', 8],
      [214, 'Something found.', 7],
      [400, 'Higher.', 5],
    ],
  },
  {
    n: 4,
    start: 1166,
    kanji: 'さざめき',
    romaji: 'Sazameki',
    title: 'Sazameki',
    meaning: 'A murmur, a ripple of voices',
    season: 'Summer, remembered',
    line: 'A childhood evening. Happy, and still you want to cry.',
    credit: 'Flute & alto flute — 相馬充 Mitsuru Sōma',
    moods: [
      [0, 'memory', 26],
      [160, 'tears', 40],
    ],
    shots: [
      [0, 'hill', 40],
      [118, 'tearsShot', 90],
    ],
    whispers: [
      [70, 'You were small. The evening was long.', 8],
      [196, 'Happy. And still, the tears.', 8],
    ],
  },
  {
    n: 5,
    start: 1435,
    kanji: 'たゆたい',
    romaji: 'Tayutai',
    title: 'Tayutai',
    meaning: 'Drifting, wavering',
    season: 'Autumn',
    line: 'The cello leans close. Something is drifting out of reach.',
    credit: 'Cello — 堀沢真己 Masami Horisawa',
    moods: [
      [0, 'sorrow', 20],
      [95, 'storm', 20],
      [140, 'sorrow', 25],
      [190, 'storm', 18],
      [226, 'sorrow', 30],
    ],
    shots: [
      [0, 'sorrow', 30],
      [60, 'sorrowClose', 60],
      [180, 'sorrow', 60],
    ],
    whispers: [[238, 'Some lights do not come back.', 9]],
    hold: { start: 40, end: 205 },
  },
  {
    n: 6,
    start: 1709,
    kanji: '群青',
    romaji: 'Gunjō',
    title: 'Prussian Blue',
    meaning: 'Ultramarine, the deepest blue',
    season: 'The threshold',
    line: 'The sea turns without you. Below, the memories no one recorded.',
    credit: 'Composed by Tomoyuki Asakawa',
    moods: [
      [0, 'vastness', 22],
      [150, 'abyss', 22],
      [260, 'deep', 45],
    ],
    shots: [
      [0, 'figure', 10],
      [14, 'pullback', 92],
      [108, 'vast', 38],
      [150, 'dive', 22],
      [174, 'under', 18],
      [200, 'deep', 150],
    ],
    whispers: [
      [46, 'The sea does not know your name.', 8],
      [208, 'Photographs no one will look for again.', 9],
      [292, 'Known only to the dark.', 7],
    ],
  },
  {
    n: 7,
    start: 2070,
    kanji: 'ゆらめき',
    romaji: 'Yurameki',
    title: 'Yurameki',
    meaning: 'A flickering, a trembling light',
    season: 'The threshold',
    line: 'Far above, a light trembles. Everything that happened, rising.',
    credit: 'Composed by Tomoyuki Asakawa',
    moods: [
      [0, 'deep', 10],
      [18, 'emergence', 60],
      [168, 'surface', 26],
    ],
    shots: [
      [0, 'deep', 0],
      [8, 'ascend', 125],
      [146, 'emerge', 46],
    ],
    whispers: [
      [64, 'All of it. The torrent, the gold, the rain.', 9],
      [190, 'Breathe.', 5],
    ],
  },
  {
    n: 8,
    start: 2280,
    kanji: 'ゆくえなき夜に',
    romaji: 'Yukue naki yoru ni',
    title: 'Endless Tide',
    meaning: 'Into a night with no destination',
    season: 'Winter',
    line: 'After the storms, the sea is still here. So are you.',
    credit: 'Flute — 相馬充 Mitsuru Sōma · Cello — 堀沢真己 Masami Horisawa',
    moods: [
      [0, 'winter', 26],
      [182, 'starlight', 42],
      [292, 'epilogue', 22],
    ],
    shots: [
      [0, 'horizon', 40],
      [150, 'starsWide', 60],
      [272, 'cover', 44],
    ],
    whispers: [
      [42, 'After the waves. After the storm.', 8],
      [122, 'The tide has no destination.', 8],
      [232, 'It simply goes on.', 8],
    ],
  },
];

TRACKS.forEach((t, i) => {
  t.end = i < TRACKS.length - 1 ? TRACKS[i + 1].start : ALBUM_END;
  t.duration = t.end - t.start;
});

export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

export function trackAt(t) {
  for (let i = TRACKS.length - 1; i >= 0; i--) if (t >= TRACKS[i].start) return TRACKS[i];
  return TRACKS[0];
}

export function fmtTime(s) {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
