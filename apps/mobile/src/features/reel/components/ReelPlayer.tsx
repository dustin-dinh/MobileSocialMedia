import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';

import { ClayIcon } from '../../../components/icons/ClayIcon';
import { ClayButton } from '../../../components/ui/ClayButton';
import { ClayText } from '../../../components/ui/ClayText';
import { clayColors } from '../../../theme/colors';
import type { PostMedia } from '../../feed/types';
import type { ReelViewStats } from '../types';

/** How long a load may take before the spinner shows (avoids a flash on fast networks). */
const SPINNER_DELAY_MS = 300;
/** A forward jump larger than this between two ticks is a seek, not playback. */
const MAX_TICK_SECONDS = 2.5;
/** Cap fallback wall-clock watch delta when swiped away before the first timeUpdate tick. */
const MAX_FALLBACK_WATCH_MS = 2_500;

type ReelPlayerProps = {
  /** The reel is the one on screen: it plays; every other reel stays paused. */
  isActive: boolean;
  isMuted: boolean;
  media: PostMedia;
  onDoubleTap?: () => void;
  /** Called when the reel stops being active, with what was watched. */
  onViewEnd?: (stats: ReelViewStats) => void;
};

type PlayerStats = {
  durationMs: number;
  hasLoaded: boolean;
  hasStartedPlayback: boolean;
  lastTime: number;
  loops: number;
  playingSinceMs: number | null;
  watchMs: number;
};

/**
 * Full-bleed looping video for one reel. Tap toggles pause, double tap likes.
 * Measures real watch time (pauses and buffering excluded) for the view log.
 * Uses `replaceAsync` (never synchronous `replace`) so iOS and Android UI
 * threads stay responsive while swiping.
 */
export const ReelPlayer = memo(function ReelPlayer({
  isActive,
  isMuted,
  media,
  onDoubleTap,
  onViewEnd,
}: ReelPlayerProps) {
  const player = useVideoPlayer(null, (instance) => {
    instance.loop = true;
    instance.muted = isMuted;
    instance.timeUpdateEventInterval = 0.25;
  });
  const [hasFirstFrame, setHasFirstFrame] = useState(false);
  const [isUserPaused, setIsUserPaused] = useState(false);
  const [showSpinner, setShowSpinner] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [progress, setProgress] = useState(0);

  const isMountedRef = useRef(true);
  const loadIdRef = useRef(0);
  const isSourceReadyRef = useRef(false);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const isUserPausedRef = useRef(isUserPaused);
  isUserPausedRef.current = isUserPaused;

  const statsRef = useRef<PlayerStats>({
    durationMs: 0,
    hasLoaded: false,
    hasStartedPlayback: false,
    lastTime: 0,
    loops: 0,
    playingSinceMs: null,
    watchMs: 0,
  });
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onViewEndRef = useRef(onViewEnd);
  onViewEndRef.current = onViewEnd;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      loadIdRef.current += 1;
    };
  }, []);

  const readPlayerDurationMs = useCallback((): number => {
    try {
      const duration = player.duration;
      return Number.isFinite(duration) && duration > 0 ? Math.round(duration * 1000) : 0;
    } catch {
      return 0;
    }
  }, [player]);

  // ── Async source loading (safe on unmount & source switch) ────────────
  const loadSource = useCallback(
    async (sourceUrl: string) => {
      const loadId = ++loadIdRef.current;
      isSourceReadyRef.current = false;
      statsRef.current = {
        ...statsRef.current,
        durationMs: 0,
        hasLoaded: false,
        hasStartedPlayback: false,
        lastTime: 0,
        loops: 0,
        playingSinceMs: null,
        watchMs: 0,
      };
      setHasError(false);
      setHasFirstFrame(false);
      setProgress(0);

      try {
        // Guard keeps unit tests using minimal mocks safe; real Android/iOS always call replaceAsync.
        if (typeof player.replaceAsync === 'function') {
          await player.replaceAsync(sourceUrl);
        }

        if (!isMountedRef.current || loadId !== loadIdRef.current) {
          return;
        }

        isSourceReadyRef.current = true;
        const durationMs = readPlayerDurationMs();
        if (durationMs > 0) {
          statsRef.current.durationMs = durationMs;
          statsRef.current.hasLoaded = true;
        }

        if (isActiveRef.current && !isUserPausedRef.current) {
          try {
            player.currentTime = 0;
            player.play();
          } catch {
            // Player may be released concurrently during fast scrolling.
          }
        }
      } catch {
        if (!isMountedRef.current || loadId !== loadIdRef.current) {
          return;
        }

        setHasError(true);
        setShowSpinner(false);
      }
    },
    [player, readPlayerDurationMs],
  );

  useEffect(() => {
    void loadSource(media.url);
  }, [loadSource, media.url]);

  // ── Play only while active ────────────────────────────────────────────
  useEffect(() => {
    if (!isActive) {
      return;
    }

    statsRef.current = {
      ...statsRef.current,
      hasStartedPlayback: false,
      lastTime: 0,
      loops: 0,
      playingSinceMs: null,
      watchMs: 0,
    };
    setIsUserPaused(false);
    setProgress(0);

    if (isSourceReadyRef.current) {
      try {
        player.currentTime = 0;
        player.play();
      } catch {
        // Player may be released during rapid unmounts.
      }
    }

    return () => {
      const stats = statsRef.current;
      let watchMs = stats.watchMs;

      // Capture elapsed playback if user swiped before the first timeUpdate tick fired.
      if (watchMs === 0 && stats.hasStartedPlayback && stats.playingSinceMs !== null) {
        const elapsed = Math.max(0, Date.now() - stats.playingSinceMs);
        watchMs += Math.min(elapsed, stats.durationMs || MAX_FALLBACK_WATCH_MS);
      }

      const liveDurationMs = readPlayerDurationMs();
      try {
        player.pause();
      } catch {
        // The player may already be released when the row unmounts.
      }

      const hasStartedPlayback = stats.hasStartedPlayback || watchMs > 0;
      const durationMs =
        liveDurationMs ||
        stats.durationMs ||
        (hasStartedPlayback && media.durationMs ? Math.round(media.durationMs) : 0);

      onViewEndRef.current?.({
        durationMs,
        hasStartedPlayback,
        loops: stats.loops,
        watchMs: Math.round(watchMs),
      });
    };
  }, [isActive, media.durationMs, player, readPlayerDurationMs]);

  useEffect(() => {
    try {
      player.muted = isMuted;
    } catch {
      // Ignore if player has been released.
    }
  }, [isMuted, player]);

  // ── Source metadata, playback state, and watch time ───────────────────
  useEventListener(player, 'sourceLoad', ({ duration }) => {
    if (Number.isFinite(duration) && duration > 0) {
      statsRef.current.durationMs = Math.round(duration * 1000);
      statsRef.current.hasLoaded = true;
    }
  });

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    const stats = statsRef.current;
    if (isPlaying && isActiveRef.current) {
      stats.hasStartedPlayback = true;
      if (stats.playingSinceMs === null) {
        stats.playingSinceMs = Date.now();
      }
      const durationMs = readPlayerDurationMs();
      if (durationMs > 0) {
        stats.durationMs = durationMs;
        stats.hasLoaded = true;
      }
    } else {
      stats.playingSinceMs = null;
    }
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    const stats = statsRef.current;
    const durationMs = readPlayerDurationMs();
    if (durationMs > 0) {
      stats.durationMs = durationMs;
      stats.hasLoaded = true;
    }

    if (isActiveRef.current) {
      const delta = currentTime - stats.lastTime;

      if (delta > 0 && delta <= MAX_TICK_SECONDS) {
        stats.watchMs += delta * 1000;
        stats.hasStartedPlayback = true;
      } else if (delta < -1) {
        // Time went back to the start: the video looped.
        stats.loops += 1;
        stats.hasStartedPlayback = true;
      }
    }

    stats.lastTime = currentTime;
    const durationSeconds = stats.durationMs / 1000;
    setProgress(durationSeconds > 0 ? Math.min(1, currentTime / durationSeconds) : 0);
  });

  // ── Loading and errors ────────────────────────────────────────────────
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') {
      statsRef.current.hasLoaded = true;
      const durationMs = readPlayerDurationMs();
      if (durationMs > 0) {
        statsRef.current.durationMs = durationMs;
      }
    }

    setHasError(status === 'error');

    if (status !== 'loading') {
      setShowSpinner(false);
    }
  });

  const isWaiting = isActive && !hasFirstFrame && !hasError;

  useEffect(() => {
    if (!isWaiting) {
      setShowSpinner(false);
      return;
    }

    const timer = setTimeout(() => setShowSpinner(true), SPINNER_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isWaiting]);

  useEffect(
    () => () => {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
      }
    },
    [],
  );

  // ── Gestures ──────────────────────────────────────────────────────────
  const handlePress = () => {
    const now = Date.now();

    if (now - lastTapRef.current < 280) {
      // Second tap: it is a like, so cancel the pending pause toggle.
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }

      lastTapRef.current = 0;
      onDoubleTap?.();
      return;
    }

    lastTapRef.current = now;
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      setIsUserPaused((paused) => {
        try {
          if (paused) {
            player.play();
          } else {
            player.pause();
          }
        } catch {
          // Ignore if player has been released.
        }

        return !paused;
      });
    }, 280);
  };

  const handleRetry = () => {
    void loadSource(media.url);
  };

  // A landscape video would lose most of its picture if it filled a tall screen.
  const contentFit =
    media.width && media.height && media.width > media.height ? 'contain' : 'cover';

  return (
    <View style={styles.container}>
      <VideoView
        contentFit={contentFit}
        nativeControls={false}
        onFirstFrameRender={() => setHasFirstFrame(true)}
        player={player}
        style={StyleSheet.absoluteFill}
      />

      {/* Poster until the first frame is drawn, so the reel is never a black box. */}
      {!hasFirstFrame && media.thumbnailUrl ? (
        <Image
          contentFit={contentFit}
          // Signed URL changes per load: cache by media id.
          source={{ cacheKey: `post-thumb-${media.id}`, uri: media.thumbnailUrl }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      <Pressable
        accessibilityLabel={isUserPaused ? 'Phát video' : 'Tạm dừng video'}
        accessibilityRole="button"
        onPress={handlePress}
        style={styles.touchLayer}
      >
        {hasError ? (
          <View style={styles.center}>
            <ClayText style={styles.overlayText} variant="body">
              Không phát được video
            </ClayText>
            <ClayButton
              accessibilityLabel="Thử phát lại video"
              onPress={handleRetry}
              size="sm"
              title="Thử lại"
              variant="secondary"
            />
          </View>
        ) : showSpinner ? (
          <ActivityIndicator color={clayColors.onPrimary} size="large" />
        ) : isUserPaused ? (
          <View style={styles.pauseBadge}>
            <ClayIcon color={clayColors.onPrimary} name="Play" size={32} weight="fill" />
          </View>
        ) : null}
      </Pressable>

      <View pointerEvents="none" style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    gap: 12,
  },
  container: {
    // Media viewers keep a black ground.
    backgroundColor: '#000000',
    flex: 1,
    overflow: 'hidden',
  },
  overlayText: {
    color: clayColors.onPrimary,
  },
  // A neutral disc keeps the white glyph readable on a bright frame.
  pauseBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    borderRadius: 36,
    height: 72,
    justifyContent: 'center',
    width: 72,
  },
  progressFill: {
    backgroundColor: clayColors.onPrimary,
    height: 2,
  },
  progressTrack: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    bottom: 0,
    height: 2,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  touchLayer: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
});
