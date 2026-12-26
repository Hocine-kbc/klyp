import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Film, Pause, Play, Volume2, VolumeX } from 'lucide-react-native';
import { formatDuration, MediaItem } from '../types';
import { resolveAssetUri } from '../lib/library';
import {
  getPhotoDisplay,
  getPhotoOriginal,
  getPhotoThumbnail,
  nativeThumbnailModuleAvailable,
  peekPhotoDisplay,
  peekPhotoThumbnail,
} from '../lib/photoThumbnails';

function displayUri(src: string): string {
  if (src.includes('://')) return src;
  if (Platform.OS === 'ios') return `ph://${src}`;
  return src;
}

interface MediaViewProps {
  item: MediaItem;
  thumbnail?: boolean;
  interactiveVideo?: boolean;
  showOriginal?: boolean;
  blurred?: boolean;
  style?: object;
  contentFit?: 'cover' | 'contain';
  onOriginalState?: (state: 'idle' | 'loading' | 'ready' | 'error', detail?: string) => void;
}

function VideoPlayerCard({
  item,
  interactive,
}: {
  item: MediaItem;
  interactive: boolean;
}) {
  const [uri, setUri] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const player = useVideoPlayer(null, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  // La carte peut être swipée pendant le chargement : le lecteur natif est alors déjà libéré.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    setUri(null);
    setPlaying(false);
    setElapsed(0);
    player.pause();
  }, [item.id, player]);

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    const sub = player.addListener('timeUpdate', ({ currentTime }) => {
      setElapsed(currentTime);
    });
    return () => sub.remove();
  }, [player]);

  const togglePlay = () => {
    if (player.playing) {
      player.pause();
      setPlaying(false);
      return;
    }

    const startPlayback = async () => {
      let nextUri = uri;
      if (!nextUri) {
        nextUri = await resolveAssetUri(item.id);
        if (!mounted.current) return;
        await player.replaceAsync(nextUri);
        if (!mounted.current) return;
        setUri(nextUri);
      }
      player.play();
      setPlaying(true);
    };

    startPlayback().catch((error) => {
      if (mounted.current) console.warn('Lecture vidéo impossible', error);
    });
  };

  return (
    <View style={styles.fill}>
      <LibraryThumbnail item={item} contentFit="contain" />
      {uri ? (
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          nativeControls={false}
        />
      ) : null}
      {interactive ? (
        <>
          {!playing ? (
            <Pressable onPress={togglePlay} style={styles.playCenter}>
              <Play size={28} color="#fff" fill="#fff" />
            </Pressable>
          ) : null}
          <View style={styles.videoBar}>
            <View style={styles.timePill}>
              <Film size={12} color="#fff" />
              <Text style={styles.timeText}>
                {formatDuration(elapsed)} / {formatDuration(item.durationSec || player.duration)}
              </Text>
            </View>
            <View style={styles.videoActions}>
              <Pressable onPress={() => setMuted((v) => !v)} style={styles.roundDark}>
                {muted ? <VolumeX size={16} color="#fff" /> : <Volume2 size={16} color="#fff" />}
              </Pressable>
              <Pressable onPress={togglePlay} style={styles.roundDark}>
                {playing ? <Pause size={16} color="#fff" fill="#fff" /> : <Play size={16} color="#fff" fill="#fff" />}
              </Pressable>
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

function LibraryThumbnail({
  item,
  style,
  contentFit,
  showOriginal = false,
  blurred = false,
  onOriginalState,
}: {
  item: MediaItem;
  style?: object;
  contentFit: 'cover' | 'contain';
  showOriginal?: boolean;
  blurred?: boolean;
  onOriginalState?: (state: 'idle' | 'loading' | 'ready' | 'error', detail?: string) => void;
}) {
  const nativeAvailable = nativeThumbnailModuleAvailable();
  const [thumbnailUri, setThumbnailUri] = useState<string | null>(() => peekPhotoThumbnail(item.id));
  const [previewUri, setPreviewUri] = useState<string | null>(() => peekPhotoDisplay(item.id));
  const [thumbnailFailed, setThumbnailFailed] = useState(!nativeAvailable);
  const [originalUri, setOriginalUri] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cachedDisplay = peekPhotoDisplay(item.id);
    const cachedThumb = peekPhotoThumbnail(item.id);
    setThumbnailUri(cachedThumb);
    setPreviewUri(cachedDisplay);
    setThumbnailFailed(!nativeAvailable);

    if (!nativeAvailable) return undefined;
    if (cachedDisplay) return undefined;

    getPhotoThumbnail(item.id)
      .then((uri) => {
        if (cancelled) return;
        if (uri) setThumbnailUri((current) => current || uri);
        else if (!peekPhotoDisplay(item.id)) setThumbnailFailed(true);
      })
      .catch(() => {
        if (!cancelled && !peekPhotoDisplay(item.id)) setThumbnailFailed(true);
      });

    const loadDisplay = (attempt: number) => {
      getPhotoDisplay(item.id)
        .then((uri) => {
          if (cancelled) return;
          const sharpUri = peekPhotoDisplay(item.id);
          if (sharpUri) {
            setPreviewUri(sharpUri);
            setThumbnailUri(sharpUri);
            return;
          }
          if (uri) setThumbnailUri(uri);
          if (attempt < 2) {
            setTimeout(() => {
              if (!cancelled) loadDisplay(attempt + 1);
            }, 700);
          }
        })
        .catch(() => undefined);
    };

    loadDisplay(0);

    return () => {
      cancelled = true;
    };
  }, [item.id, nativeAvailable]);

  useEffect(() => {
    let cancelled = false;
    if (!showOriginal) {
      setOriginalUri(null);
      onOriginalState?.('idle');
      return undefined;
    }

    onOriginalState?.('loading');
    let reason: string | undefined;
    getPhotoOriginal(item.id)
      .catch((error: Error) => {
        reason = error.message;
        return null;
      })
      .then(async (nativeUri) => {
        if (cancelled) return;
        if (nativeUri) {
          setOriginalUri(nativeUri);
          onOriginalState?.('ready');
          return;
        }
        const uri = await resolveAssetUri(item.id);
        if (cancelled) return;
        if (uri && !uri.startsWith('ph://') && uri !== item.id) {
          setOriginalUri(uri);
          onOriginalState?.('ready');
          return;
        }
        setOriginalUri(null);
        onOriginalState?.('error', reason);
      })
      .catch(() => {
        if (!cancelled) {
          setOriginalUri(null);
          onOriginalState?.('error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item.id, onOriginalState, showOriginal]);

  const fallbackToCurrentAsset = !nativeAvailable || thumbnailFailed;
  const sharpUri = originalUri || previewUri;
  const uri = sharpUri || thumbnailUri || (fallbackToCurrentAsset ? displayUri(item.src) : null);

  return (
    <View style={[styles.fill, style]}>
      {thumbnailUri ? (
        <Image
          source={{ uri: thumbnailUri }}
          style={StyleSheet.absoluteFill}
          contentFit={contentFit}
          cachePolicy="memory-disk"
          transition={80}
          blurRadius={blurred ? 28 : 0}
          recyclingKey={`${item.id}-preview`}
        />
      ) : null}
      {uri && uri !== thumbnailUri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit={contentFit}
          cachePolicy="memory-disk"
          transition={90}
          blurRadius={blurred ? 28 : 0}
          recyclingKey={`${item.id}-${showOriginal ? 'hd' : 'display'}`}
        />
      ) : null}
      {!uri && !thumbnailUri ? <View style={styles.thumbnailPlaceholder} /> : null}
      {showOriginal ? (
        <View style={styles.hdBadge}>
          <Text style={styles.hdBadgeText}>{originalUri ? 'HD' : 'Chargement HD…'}</Text>
        </View>
      ) : null}
      {item.type === 'video' ? (
        <View style={styles.badge}>
          <Play size={10} color="#fff" fill="#fff" />
          <Text style={styles.badgeText}>{formatDuration(item.durationSec)}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function MediaView({
  item,
  thumbnail = false,
  interactiveVideo = false,
  showOriginal = false,
  blurred = false,
  style,
  contentFit = 'cover',
  onOriginalState,
}: MediaViewProps) {
  if (item.type === 'video' && interactiveVideo && !thumbnail) {
    return (
      <View style={[styles.fill, style]}>
        <VideoPlayerCard item={item} interactive />
      </View>
    );
  }

  return (
    <LibraryThumbnail
      item={item}
      style={style}
      contentFit={contentFit}
      showOriginal={showOriginal}
      blurred={blurred}
      onOriginalState={onOriginalState}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  thumbnailPlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(148,163,184,0.18)',
  },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15,23,42,0.5)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  hdBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(0,122,255,0.82)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  hdBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  playCenter: {
    position: 'absolute',
    alignSelf: 'center',
    top: '42%',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(15,23,42,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15,23,42,0.5)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  timeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  videoActions: {
    flexDirection: 'row',
    gap: 6,
  },
  roundDark: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(15,23,42,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
