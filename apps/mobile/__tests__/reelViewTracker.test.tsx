import React from 'react';
import { act, render } from '@testing-library/react-native';

import {
  summarizeView,
  useReelViewTracker,
} from '../src/features/reel/hooks/useReelViewTracker';
import { ReelPlayer } from '../src/features/reel/components/ReelPlayer';
import { reelService } from '../src/features/reel/services/reelService';
import type { Post } from '../src/features/feed/types';
import type { ReelEvent, ReelViewStats } from '../src/features/reel/types';

const mockUseVideoPlayer = jest.requireMock('expo-video').useVideoPlayer as jest.Mock;

const samplePost: Post = {
  author: {
    avatarUrl: null,
    displayName: 'Author One',
    id: 'author-1',
    username: 'author1',
  },
  commentsCount: 0,
  content: 'Real reel',
  createdAt: '2026-12-28T00:00:00.000Z',
  id: 'post-real-1',
  isLiked: false,
  isSaved: false,
  likesCount: 0,
  media: [
    {
      durationMs: 12_000,
      height: 1280,
      id: 'media-1',
      order: 0,
      type: 'VIDEO',
      url: 'https://cdn.example.com/reels/video1.mp4',
      width: 720,
    },
  ],
  privacy: 'PUBLIC',
};

describe('summarizeView', () => {
  it('does not emit SKIP when the video has not loaded or started playing', () => {
    expect(summarizeView({ durationMs: 0, loops: 0, watchMs: 0 })).toEqual(['VIEW']);
    expect(
      summarizeView({ durationMs: 0, hasStartedPlayback: false, loops: 0, watchMs: 0 }),
    ).toEqual(['VIEW']);
  });

  it('emits VIEW and SKIP once loaded or playback started and swiped away under 2s', () => {
    expect(summarizeView({ durationMs: 10_000, loops: 0, watchMs: 0 })).toEqual([
      'VIEW',
      'SKIP',
    ]);
    expect(
      summarizeView({ durationMs: 0, hasStartedPlayback: true, loops: 0, watchMs: 500 }),
    ).toEqual(['VIEW', 'SKIP']);
  });

  it('emits COMPLETE and REPLAY with accurate playback stats', () => {
    expect(summarizeView({ durationMs: 10_000, loops: 0, watchMs: 9_100 })).toEqual([
      'VIEW',
      'COMPLETE',
    ]);
    expect(summarizeView({ durationMs: 10_000, loops: 1, watchMs: 12_000 })).toEqual([
      'VIEW',
      'COMPLETE',
      'REPLAY',
    ]);
  });
});

describe('useReelViewTracker', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function TrackerHarness({
    onReady,
  }: {
    onReady: (api: ReturnType<typeof useReelViewTracker>) => void;
  }) {
    const tracker = useReelViewTracker();
    onReady(tracker);
    return null;
  }

  it('sends only VIEW (no SKIP) for unloaded video (0, 0) and records real watchMs/durationMs when played', async () => {
    const sentBatches: ReelEvent[][] = [];
    jest
      .spyOn(reelService, 'sendInteractions')
      .mockImplementation(async (events: ReelEvent[]) => {
        sentBatches.push(events);
      });

    let api!: ReturnType<typeof useReelViewTracker>;
    const { unmount } = await render(<TrackerHarness onReady={(t) => { api = t; }} />);

    await act(async () => {
      const ctx = { position: 0, post: samplePost, requestId: 'req-1' };
      const unloaded: ReelViewStats = { durationMs: 0, hasStartedPlayback: false, loops: 0, watchMs: 0 };
      const shortPlayed: ReelViewStats = { durationMs: 12_000, hasStartedPlayback: true, loops: 0, watchMs: 1_200 };
      const completed: ReelViewStats = { durationMs: 12_000, hasStartedPlayback: true, loops: 0, watchMs: 11_500 };

      api.trackView(ctx, unloaded);
      api.trackView({ ...ctx, position: 1 }, shortPlayed);
      api.trackView({ ...ctx, position: 2 }, completed);
    });

    await unmount();
    await act(async () => {
      await Promise.resolve();
    });

    expect(sentBatches).toHaveLength(1);
    const events = sentBatches[0];

    expect(events.map((e) => ({ durationMs: e.durationMs, eventType: e.eventType, position: e.position, watchMs: e.watchMs }))).toEqual([
      { durationMs: 0, eventType: 'VIEW', position: 0, watchMs: 0 },
      { durationMs: 12_000, eventType: 'VIEW', position: 1, watchMs: 1_200 },
      { durationMs: 12_000, eventType: 'SKIP', position: 1, watchMs: 1_200 },
      { durationMs: 12_000, eventType: 'VIEW', position: 2, watchMs: 11_500 },
      { durationMs: 12_000, eventType: 'COMPLETE', position: 2, watchMs: 11_500 },
    ]);
  });
});

describe('ReelPlayer replaceAsync', () => {
  afterEach(() => {
    mockUseVideoPlayer.mockReset();
    mockUseVideoPlayer.mockImplementation(() => ({
      pause: jest.fn(),
      play: jest.fn(),
      replace: jest.fn(),
    }));
  });

  it('uses replaceAsync instead of synchronous replace and handles unmount mid-load', async () => {
    let rejectLoad!: (reason?: unknown) => void;
    const replaceAsync = jest.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectLoad = reject;
        }),
    );
    const replace = jest.fn();
    const player = {
      addListener: jest.fn(() => ({ remove: jest.fn() })),
      currentTime: 0,
      duration: 0,
      muted: false,
      pause: jest.fn(),
      play: jest.fn(),
      replace,
      replaceAsync,
    };
    mockUseVideoPlayer.mockReturnValue(player);

    const onViewEnd = jest.fn();
    const { unmount } = await render(
      <ReelPlayer
        isActive
        isMuted={false}
        media={samplePost.media[0]}
        onViewEnd={onViewEnd}
      />,
    );

    expect(replaceAsync).toHaveBeenCalledWith(samplePost.media[0].url);
    expect(replace).not.toHaveBeenCalled();

    await unmount();

    // Reject after unmount: must resolve cleanly with no unhandled error.
    await act(async () => {
      rejectLoad(new Error('Aborted after unmount'));
      await Promise.resolve();
    });

    expect(onViewEnd).toHaveBeenCalledWith(
      expect.objectContaining({
        durationMs: 0,
        hasStartedPlayback: false,
        loops: 0,
        watchMs: 0,
      }),
    );
  });
});

describe('storyService feed cooldown and invalidation', () => {
  it('reuses cached feed within cooldown, deduplicates in-flight calls, and refetches on force or mutation', async () => {
    let runAssertions!: Promise<void>;

    jest.isolateModules(() => {
      const requestJson = jest.fn(async () => ({ data: [] }));
      const requestVoid = jest.fn(async () => undefined);

      jest.doMock('../src/config/runtime', () => ({ USE_MOCK_API: false }));
      jest.doMock('../src/services/httpClient', () => ({
        httpClient: { requestJson, requestVoid },
      }));

      const { storyService: liveStoryService } = require('../src/features/stories/services/storyService');
      liveStoryService.resetFeedCache();

      runAssertions = (async () => {
        // Concurrent calls share the same in-flight GET stories/feed request.
        await Promise.all([
          liveStoryService.getFeed({ userId: 'u1' }),
          liveStoryService.getFeed({ userId: 'u1' }),
        ]);
        expect(requestJson).toHaveBeenCalledTimes(1);

        // Routine focus return within 30s reuses cache.
        await liveStoryService.getFeed({ userId: 'u1' });
        expect(requestJson).toHaveBeenCalledTimes(1);

        // Explicit force refresh (pull-to-refresh / mute) refetches immediately.
        await liveStoryService.getFeed({ force: true, userId: 'u1' });
        expect(requestJson).toHaveBeenCalledTimes(2);

        // Watching or deleting invalidates cache so next focus refreshes immediately.
        await liveStoryService.markViewed('story-1');
        await liveStoryService.getFeed({ userId: 'u1' });
        expect(requestJson).toHaveBeenCalledTimes(3);

        await liveStoryService.remove('story-2');
        await liveStoryService.getFeed({ userId: 'u1' });
        expect(requestJson).toHaveBeenCalledTimes(4);
      })();
    });

    await runAssertions;
  });
});
