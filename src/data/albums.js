// The albums the island can play. Everything that differs from one to the
// other lives here; the rest of the site only ever asks for `album`.
import { TRACKS, VIDEO_ID, ALBUM_END } from './tracks.js';
import { DREAM_TRACKS, DREAM_VIDEO, DREAM_END } from './dream.js';
import { COMPASS, SCORE_PALETTE } from './moods.js';
import { WATER_COMPASS, WATER_PALETTE } from './waterMoods.js';
import { ABOUT } from './content.js';
import { ABOUT_DREAM } from './aboutDream.js';

function timed(tracks, end) {
  tracks.forEach((t, i) => {
    t.end = i < tracks.length - 1 ? tracks[i + 1].start : end;
    t.duration = t.end - t.start;
  });
  return tracks;
}

export const ALBUMS = [
  {
    id: 'tide',
    title: 'Endless Tide',
    jp: 'ゆくえなき夜に',
    year: 1993,
    place: 'The coast',
    count: 'Eight pieces',
    words: 'Night, deep, open sea',
    desc: 'Eight pieces. One living coast on a dark sea.<br />Watch the tide unfold, or walk the shore yourself.',
    explore: 'Explore the coast',
    series: ['A tribute in eight pieces', 'Endless Tide, 1993'],
    videoId: VIDEO_ID,
    end: ALBUM_END,
    measured: true,
    tracks: timed(TRACKS, ALBUM_END),
    mood: 'cover',
    shot: 'cover',
    home: 'beach', // where a visitor starts to walk
    walkFrom: 28, // the hour of the album they find there
    walkAfter: 2320, // and the one after the last note
    lights: 7, // index of the piece that carries the visitors' words
    lightsAfter: 250,
    endLine: 'The tide has no destination.<br />It simply goes on.',
    compass: COMPASS,
    compassText: 'Shape the sea yourself. The six emotions of the album, the way its author hears them. Drag the light between them.',
    palette: SCORE_PALETTE,
    about: ABOUT,
    region: 'coast',
  },
  {
    id: 'dream',
    title: 'Dream',
    jp: '夢',
    year: 2002,
    place: 'The water garden',
    count: 'Five pieces',
    words: 'Soft, bright, still water',
    desc: 'Five pieces. A lagoon with a season on every shore.<br />Lie in the hammock, play the harp, or follow the water.',
    explore: 'Explore the garden',
    series: ['A tribute in five pieces', 'Dream, 2002'],
    videoId: DREAM_VIDEO,
    end: DREAM_END,
    measured: false,
    tracks: timed(DREAM_TRACKS, DREAM_END),
    mood: 'garden',
    shot: 'water:cover',
    home: 'veranda',
    walkFrom: 30,
    walkAfter: 1040,
    lights: 3,
    lightsAfter: 108,
    endLine: 'You can open your eyes now.<br />The water remembers the rest.',
    compass: WATER_COMPASS,
    compassText: 'Shape the garden yourself. Six hours of the lagoon, one for each way of being at peace. Drag the light between them.',
    palette: WATER_PALETTE,
    about: ABOUT_DREAM,
    region: 'garden',
  },
];

export let album = ALBUMS[0];
export const albumById = (id) => ALBUMS.find((a) => a.id === id);
export function chooseAlbum(id) {
  album = albumById(id) || album;
  return album;
}

/** The player knows how long the recording really is. */
export function setLength(which, seconds) {
  const last = which.tracks.at(-1);
  if (which.measured || !(seconds > last.start + 60) || Math.abs(seconds - which.end) < 0.5) return false;
  which.measured = true;
  which.end = seconds;
  timed(which.tracks, seconds);
  return true;
}

export function trackAt(t) {
  const { tracks } = album;
  for (let i = tracks.length - 1; i >= 0; i--) if (t >= tracks[i].start) return tracks[i];
  return tracks[0];
}
