import { album, setLength } from '../data/albums.js';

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

export function createClock({ mountId, onEnded, onFallback, onStateChange, onLength }) {
  let mode = 'drift';
  let t = 0;
  let playing = false;
  let player = null;
  let ready = false;
  let lastPoll = 0;
  let pendingSeek = null;
  let volume = 100;
  let wanted = false; // the visitor asked for the recording
  let heard = false; // the player has reported this very recording
  let loaded = ''; // the video it was given

  function setPlaying(p) {
    if (playing === p) return;
    playing = p;
    onStateChange && onStateChange(p);
  }

  async function startAlbum(fromT = 0) {
    mode = 'album';
    wanted = true;
    t = fromT;
    try {
      const YT = await loadYouTubeAPI();
      await new Promise((resolve, reject) => {
        const failTimer = setTimeout(() => reject(new Error('player timeout')), 9000);
        loaded = album.videoId;
        player = new YT.Player(mountId, {
          videoId: album.videoId,
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, start: Math.floor(fromT) },
          events: {
            onReady: () => {
              clearTimeout(failTimer);
              ready = true;
              player.setVolume(volume);
              // The visitor may have turned to the other record meanwhile.
              if (loaded !== album.videoId) load();
              else player.playVideo();
              resolve();
            },
            onStateChange: (e) => {
              if (mode !== 'album') return;
              if (e.data === YT.PlayerState.PLAYING) {
                heard = true;
                setPlaying(true);
                if (setLength(album, player.getDuration?.() || 0)) onLength?.();
              } else if (e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.BUFFERING) setPlaying(false);
              else if (e.data === YT.PlayerState.ENDED && heard) {
                setPlaying(false);
                onEnded && onEnded();
              }
            },
            onError: (e) => {
              clearTimeout(failTimer);
              const err = new Error('player error ' + e.data);
              ready && mode === 'album' ? drift(err) : reject(err);
            },
          },
        });
      });
    } catch (err) {
      ready = false;
      drift(err);
    }
  }
  function drift(err) {
    console.warn('[clock] falling back to drift mode:', err.message);
    mode = 'drift';
    onFallback && onFallback(err);
    setPlaying(true);
  }

  /** Another record on the same player. */
  function change(fromT = 0) {
    t = fromT;
    if (!wanted) return;
    // One upload may be gone and the other still there: always ask again.
    if (ready) {
      mode = 'album';
      setPlaying(false);
      load();
    }
  }
  function load() {
    heard = false;
    loaded = album.videoId;
    player.loadVideoById({ videoId: loaded, startSeconds: t });
  }

  function startDrift(fromT = 0) {
    mode = 'drift';
    t = fromT;
    setPlaying(true);
  }

  function update(dt, now) {
    if (playing) t += dt;
    if (mode === 'album' && ready && heard && now - lastPoll > 0.5) {
      lastPoll = now;
      const real = player.getCurrentTime ? player.getCurrentTime() : t;
      const state = player.getPlayerState ? player.getPlayerState() : -1;
      if (state === 1 && !playing) setPlaying(true);
      if (Math.abs(real - t) > 0.35) t = real;
    }
    if (mode === 'drift' && t >= album.end && playing) {
      setPlaying(false);
      onEnded && onEnded();
    }
    return t;
  }

  return {
    startAlbum,
    startDrift,
    change,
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
      t = Math.max(0, Math.min(album.end - 0.5, s));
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
