import { ALBUM_END } from '../data/tracks.js';

// The album clock. In "album" mode the YouTube player is the source of truth and a local
// clock interpolates between its (coarse) time reports. In "drift" mode it is internal.

let apiPromise = null;
function loadYouTubeAPI(timeoutMs = 7000) {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const timer = setTimeout(() => reject(new Error('YouTube API timeout')), timeoutMs);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      prev && prev();
      resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      clearTimeout(timer);
      reject(new Error('YouTube API failed to load'));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export function createClock({ videoId, mountId, onEnded, onFallback, onStateChange }) {
  let mode = 'drift';
  let t = 0;
  let playing = false;
  let player = null;
  let ready = false;
  let lastPoll = 0;
  let pendingSeek = null;
  let volume = 100;

  function setPlaying(p) {
    if (playing === p) return;
    playing = p;
    onStateChange && onStateChange(p);
  }

  async function startAlbum(fromT = 0) {
    mode = 'album';
    t = fromT;
    try {
      const YT = await loadYouTubeAPI();
      await new Promise((resolve, reject) => {
        const failTimer = setTimeout(() => reject(new Error('player timeout')), 9000);
        player = new YT.Player(mountId, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, start: Math.floor(fromT) },
          events: {
            onReady: () => {
              clearTimeout(failTimer);
              ready = true;
              player.setVolume(volume);
              player.playVideo();
              resolve();
            },
            onStateChange: (e) => {
              if (e.data === YT.PlayerState.PLAYING) setPlaying(true);
              else if (e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.BUFFERING) setPlaying(false);
              else if (e.data === YT.PlayerState.ENDED) {
                setPlaying(false);
                onEnded && onEnded();
              }
            },
            onError: (e) => {
              clearTimeout(failTimer);
              reject(new Error('player error ' + e.data));
            },
          },
        });
      });
    } catch (err) {
      console.warn('[clock] falling back to drift mode:', err.message);
      mode = 'drift';
      ready = false;
      onFallback && onFallback(err);
      setPlaying(true);
    }
  }

  function startDrift(fromT = 0) {
    mode = 'drift';
    t = fromT;
    setPlaying(true);
  }

  function update(dt, now) {
    if (playing) t += dt;
    if (mode === 'album' && ready && player && now - lastPoll > 0.5) {
      lastPoll = now;
      const real = player.getCurrentTime ? player.getCurrentTime() : t;
      const state = player.getPlayerState ? player.getPlayerState() : -1;
      if (state === 1 && !playing) setPlaying(true);
      if (Math.abs(real - t) > 0.35) t = real;
    }
    if (mode === 'drift' && t >= ALBUM_END && playing) {
      setPlaying(false);
      onEnded && onEnded();
    }
    return t;
  }

  return {
    startAlbum,
    startDrift,
    update,
    get time() {
      return t;
    },
    get mode() {
      return mode;
    },
    get playing() {
      return playing;
    },
    seek(s) {
      t = Math.max(0, Math.min(ALBUM_END - 0.5, s));
      if (mode === 'album' && ready) player.seekTo(t, true);
      else pendingSeek = t;
    },
    play() {
      if (mode === 'album' && ready) player.playVideo();
      else setPlaying(true);
    },
    pause() {
      if (mode === 'album' && ready) player.pauseVideo();
      setPlaying(false);
    },
    toggle() {
      playing ? this.pause() : this.play();
    },
    setVolume(v) {
      volume = v;
      if (mode === 'album' && ready) player.setVolume(v);
    },
  };
}
