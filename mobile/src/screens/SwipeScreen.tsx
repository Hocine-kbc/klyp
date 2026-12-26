import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Dimensions, LayoutChangeEvent, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedProps,
  useDerivedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import {
  Check,
  CheckCircle2,
  Dices,
  FolderOpen,
  Heart,
  Images,
  RotateCcw,
  Share as ShareIcon,
  ThumbsUp,
  Trash2,
  Undo2,
  X,
} from 'lucide-react-native';
import { Decision, FAVORITES_ALBUM_NAME, MediaItem, formatDateShortFr, formatTimeFr } from '../types';
import { useKlyp } from '../context/KlypContext';
import { useTheme } from '../context/ThemeContext';
import { KlypLoader } from '../components/KlypLoader';
import { fitMediaSize, GlassButton, LiquidGlass } from '../components/LiquidGlass';
import { MediaView } from '../components/MediaView';
import { Dust } from '../components/Dust';
import { AlbumSheet } from '../components/AlbumSheet';
import { useTabChrome } from '../components/tabChrome';
import { resolveAssetUri } from '../lib/library';
import { getPhotoDisplay, getPhotoOriginal, getPhotoThumbnail, peekPhotoThumbnail, prefetchPhotos } from '../lib/photoThumbnails';

const SWIPE_THRESHOLD = 56;
const SWIPE_VELOCITY = 720;
const REVEAL_DISTANCE = 150;
const UNDER_FADE = 0.38;
const DUST_MS = 750;
// Part de l'éclatement atteinte tant que le doigt tient la photo.
const HELD_DUST = 0.3;
const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

function LiquidGauge({
  trashCount,
  batchLimit,
  onPress,
}: {
  trashCount: number;
  batchLimit: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const fillRatio = batchLimit > 0 ? Math.min(1, trashCount / batchLimit) : 0;
  const fillPct = Math.round(fillRatio * 100);
  const targetFill = trashCount === 0 ? 0 : Math.max(20, fillPct);
  const limitReached = trashCount >= batchLimit && batchLimit > 0;
  const liquidColor =
    fillRatio >= 0.85 ? 'rgba(255,59,48,0.86)' : fillRatio >= 0.5 ? 'rgba(255,149,0,0.84)' : 'rgba(52,199,89,0.8)';
  const waveColor =
    fillRatio >= 0.85 ? 'rgba(255,59,48,0.56)' : fillRatio >= 0.5 ? 'rgba(255,149,0,0.52)' : 'rgba(52,199,89,0.48)';
  const waveX = useSharedValue(0);
  const fillHeight = useSharedValue(0);
  const gaugeSize = useSharedValue(44);
  const pulse = useSharedValue(1);

  useEffect(() => {
    waveX.value = 0;
    waveX.value = withRepeat(
      withTiming(-44, { duration: 3400, easing: Easing.linear }),
      -1,
      false
    );
  }, [waveX]);

  useEffect(() => {
    fillHeight.value = withTiming(targetFill, {
      duration: 500,
      easing: Easing.out(Easing.cubic),
    });
  }, [fillHeight, targetFill]);

  useEffect(() => {
    if (limitReached) {
      pulse.value = withRepeat(
        withTiming(1.045, { duration: 950, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      );
    } else {
      pulse.value = withTiming(1, { duration: 220 });
    }
  }, [limitReached, pulse]);

  const waveStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: waveX.value }],
  }));
  const fillStyle = useAnimatedStyle(() => ({
    height: (fillHeight.value / 100) * gaugeSize.value,
  }));
  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  return (
    <Pressable
      onPress={onPress}
      style={styles.round44}
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir la corbeille (${trashCount} sur ${batchLimit})`}
      onLayout={(event) => {
        const size = event.nativeEvent.layout.height;
        if (size > 0) gaugeSize.value = size;
      }}
    >
      <Animated.View style={pulseStyle}>
        <LiquidGlass style={styles.gauge}>
          <Animated.View style={[styles.gaugeFill, { backgroundColor: liquidColor }, fillStyle]}>
            {trashCount > 0 && fillPct < 100 ? (
              <Animated.View pointerEvents="none" style={[styles.wave, waveStyle]}>
                <Svg width={88} height={9} viewBox="0 0 200 18" preserveAspectRatio="none">
                  <Path
                    d="M0,9 C25,0 50,18 75,9 C100,0 125,18 150,9 C175,0 200,18 200,9 L200,18 L0,18 Z"
                    fill={waveColor}
                  />
                  <Path
                    d="M0,11 C25,3 50,18 75,11 C100,3 125,18 150,11 C175,3 200,18 200,11 L200,18 L0,18 Z"
                    fill={liquidColor}
                  />
                </Svg>
              </Animated.View>
            ) : null}
          </Animated.View>
          <View pointerEvents="none" style={styles.gaugeSheen} />
          <View pointerEvents="none" style={styles.gaugeIcon}>
            <Trash2 size={19} color={fillPct >= 50 ? '#fff' : colors.text} strokeWidth={1.95} />
          </View>
        </LiquidGlass>
      </Animated.View>
    </Pressable>
  );
}

interface LeavingCard {
  item: MediaItem;
  decision: Decision;
  startX: number;
  startY: number;
  velocityX: number;
  fromButton: boolean;
}

function flyDuration(distance: number, velocityX: number) {
  'worklet';
  const speed = Math.max(Math.abs(velocityX), 2200);
  return Math.min(220, Math.max(120, (distance / speed) * 1000));
}

function shouldCommitSwipe(translationX: number, velocityX: number) {
  'worklet';
  if (translationX <= -SWIPE_THRESHOLD || translationX >= SWIPE_THRESHOLD) return true;
  if (translationX < -18 && velocityX <= -SWIPE_VELOCITY) return true;
  if (translationX > 18 && velocityX >= SWIPE_VELOCITY) return true;
  return false;
}

function Stamp({ Icon, label, color }: { Icon: typeof ThumbsUp; label: string; color: string }) {
  // Verre teinté : fond sombre translucide, voile et bordure de la couleur. Pas de BlurView,
  // son rendu se dégrade sous une opacité animée.
  const tint = <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.34 }]} />;
  return (
    <>
      <View style={[styles.stampBadge, { borderColor: color, shadowColor: color }]}>
        <View style={styles.stampGlass}>
          {tint}
          <View style={styles.stampSheen} />
          <Icon size={30} color="#fff" strokeWidth={2} />
        </View>
      </View>
      <View style={[styles.stampPill, { borderColor: color }]}>
        {tint}
        <Text style={styles.stampText}>{label}</Text>
      </View>
    </>
  );
}

// Affiche la pastille puis l'efface. Lancé sur le thread UI, à l'instant du lâcher.
function flashStamp(flash: SharedValue<number>) {
  'worklet';
  flash.value = withSequence(
    withTiming(1, { duration: 0 }),
    withDelay(300, withTiming(0, { duration: 200 }))
  );
}

// Toujours montée et indépendante de la carte, qui part aussitôt.
function ReleasedStamp({ keep, color, flash }: { keep: boolean; color: string; flash: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({
    opacity: flash.value,
    transform: [{ scale: 1 + flash.value * 0.15 }, { rotate: keep ? '-8deg' : '8deg' }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      style={[styles.stamp, keep ? styles.stampLeft : styles.stampRight, style]}
    >
      <Stamp Icon={keep ? ThumbsUp : Trash2} label={keep ? 'Conserver' : 'Supprimer'} color={color} />
    </Animated.View>
  );
}

function DeckCard({
  item,
  active,
  leaving,
  leaveDecision,
  leaveVelocityX,
  leaveFromButton,
  leaveStartX = 0,
  leaveStartY = 0,
  exitDistance,
  width,
  height,
  left,
  top,
  keepColor,
  trashColor,
  showOriginal,
  reveal,
  keepFlash,
  trashFlash,
  onDecide,
  onLeaveDone,
  onOriginalState,
}: {
  item: MediaItem;
  active: boolean;
  leaving: boolean;
  leaveDecision?: Decision;
  leaveVelocityX?: number;
  leaveFromButton?: boolean;
  leaveStartX?: number;
  leaveStartY?: number;
  exitDistance: number;
  width: number;
  height: number;
  left: number;
  top: number;
  keepColor: string;
  trashColor: string;
  showOriginal?: boolean;
  reveal: SharedValue<number>;
  keepFlash: SharedValue<number>;
  trashFlash: SharedValue<number>;
  onDecide: (decision: Decision, startX: number, startY: number, velocityX: number) => void;
  onLeaveDone?: (mediaId: string) => void;
  onOriginalState?: (state: 'idle' | 'loading' | 'ready' | 'error', detail?: string) => void;
}) {
  const translateX = useSharedValue(leaving ? leaveStartX : 0);
  const translateY = useSharedValue(leaving ? leaveStartY : 0);
  const zoom = useSharedValue(active || leaving ? 1 : 0.93);
  const fade = useSharedValue(active || leaving ? 1 : UNDER_FADE);
  const appear = useSharedValue(active || leaving ? 1 : 0);
  const blurOpacity = useSharedValue(active || leaving ? 0 : 1);
  const flyingOut = useSharedValue(0);
  const activeSV = useSharedValue(active ? 1 : 0);
  const leavingSV = useSharedValue(leaving ? 1 : 0);
  const dust = useSharedValue(0);
  const dustReady = useSharedValue(0);
  const evaporating = leaving && leaveDecision === 'trash';
  const wasActive = useRef(active);
  const leaveStarted = useRef(false);
  const onDecideRef = useRef(onDecide);
  const onLeaveDoneRef = useRef(onLeaveDone);
  onDecideRef.current = onDecide;
  onLeaveDoneRef.current = onLeaveDone;

  const notifyLeft = useCallback(() => {
    onLeaveDoneRef.current?.(item.id);
  }, [item.id]);

  const emitDecide = useCallback(
    (decision: Decision, startX: number, startY: number, velocityX: number) => {
      onDecideRef.current(decision, startX, startY, velocityX);
    },
    []
  );

  const markLeaveStarted = useCallback(() => {
    leaveStarted.current = true;
  }, []);

  useEffect(() => {
    activeSV.value = active ? 1 : 0;
    leavingSV.value = leaving ? 1 : 0;
  }, [active, activeSV, leaving, leavingSV]);

  useEffect(() => {
    if (!leaving) return undefined;
    const timer = setTimeout(() => {
      notifyLeft();
    }, evaporating ? DUST_MS + 100 : 260);
    return () => clearTimeout(timer);
  }, [evaporating, leaving, notifyLeft]);

  useEffect(() => {
    if (evaporating && leaveFromButton) {
      translateX.value = withTiming(-exitDistance * 0.8, { duration: DUST_MS, easing: Easing.inOut(Easing.sin) });
      dust.value = withTiming(1, { duration: DUST_MS, easing: Easing.linear });
    }
  }, [evaporating, leaveFromButton, dust, exitDistance, translateX]);

  useEffect(() => {
    if (active || leaving) {
      appear.value = 1;
      return;
    }
    appear.value = 0;
    appear.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.quad) });
  }, [active, appear, leaving]);

  useAnimatedReaction(
    () => reveal.value,
    (progress) => {
      if (leavingSV.value || activeSV.value) return;
      zoom.value = 0.93 + progress * 0.07;
      fade.value = UNDER_FADE + progress * (1 - UNDER_FADE);
      blurOpacity.value = 1 - progress;
    }
  );

  useEffect(() => {
    if (leaving) {
      if (leaveDecision !== 'trash' && !leaveStarted.current && (leaveFromButton || flyingOut.value === 0)) {
        leaveStarted.current = true;
        flyingOut.value = 1;
        const dest = exitDistance;
        const duration = flyDuration(Math.abs(dest - translateX.value), leaveVelocityX ?? 0);
        translateX.value = withTiming(dest, {
          duration,
          easing: Easing.bezier(0.22, 0.72, 0.18, 1),
        });
        translateY.value = withTiming(translateY.value + -20, {
          duration,
          easing: Easing.bezier(0.22, 0.72, 0.18, 1),
        });
        zoom.value = withTiming(0.96, { duration, easing: Easing.out(Easing.quad) });
        fade.value = withDelay(
          duration * 0.62,
          withTiming(0, { duration: duration * 0.38, easing: Easing.in(Easing.quad) }, (finished) => {
            if (finished) runOnJS(notifyLeft)();
          })
        );
      }
      wasActive.current = false;
      return;
    }

    if (active) {
      flyingOut.value = 0;
      leaveStarted.current = false;
      if (!wasActive.current) {
        translateX.value = 0;
        translateY.value = 0;
        zoom.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) });
        fade.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.quad) });
        blurOpacity.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) });
      } else {
        zoom.value = 1;
        fade.value = 1;
        blurOpacity.value = 0;
      }
    } else {
      zoom.value = 0.93;
      fade.value = UNDER_FADE;
      blurOpacity.value = 1;
      translateX.value = 0;
      translateY.value = 0;
    }
    wasActive.current = active;
  }, [
    active,
    exitDistance,
    fade,
    flyingOut,
    leaveDecision,
    leaveFromButton,
    leaveVelocityX,
    leaving,
    blurOpacity,
    translateX,
    translateY,
    zoom,
  ]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(active && !leaving)
        .activeOffsetX([-10, 10])
        // Un nouveau swipe efface aussitôt la pastille du précédent.
        .onStart(() => {
          keepFlash.value = 0;
          trashFlash.value = 0;
        })
        .onUpdate((event) => {
          translateX.value = event.translationX;
          translateY.value = event.translationY * 0.16;
          dust.value = HELD_DUST * Math.min(1, Math.max(0, -event.translationX) / (SWIPE_THRESHOLD * 2));
          reveal.value = Math.min(1, Math.abs(event.translationX) / REVEAL_DISTANCE);
        })
        .onEnd((event) => {
          const startX = event.translationX;
          const startY = event.translationY * 0.16;
          if (!shouldCommitSwipe(startX, event.velocityX)) {
            translateX.value = withSpring(0, { damping: 20, stiffness: 280 });
            translateY.value = withSpring(0, { damping: 20, stiffness: 280 });
            reveal.value = withSpring(0, { damping: 20, stiffness: 280 });
            dust.value = withTiming(0, { duration: 220 });
            return;
          }
          const decision: Decision =
            startX < 0 || (startX === 0 && event.velocityX < 0) ? 'trash' : 'keep';
          flashStamp(decision === 'keep' ? keepFlash : trashFlash);
          if (decision === 'trash') {
            flyingOut.value = 1;
            reveal.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) });
            translateX.value = withTiming(-exitDistance * 0.8, { duration: DUST_MS, easing: Easing.out(Easing.sin) });
            translateY.value = withTiming(startY - 40, { duration: DUST_MS, easing: Easing.out(Easing.sin) });
            dust.value = withTiming(1, { duration: DUST_MS, easing: Easing.linear }, (finished) => {
              if (finished) runOnJS(notifyLeft)();
            });
            runOnJS(markLeaveStarted)();
            runOnJS(emitDecide)(decision, startX, startY, event.velocityX);
            return;
          }
          const dest = exitDistance;
          const duration = flyDuration(Math.abs(dest - startX), event.velocityX);
          flyingOut.value = 1;
          translateX.value = withTiming(dest, {
            duration,
            easing: Easing.out(Easing.cubic),
          });
          translateY.value = withTiming(startY + -16, {
            duration,
            easing: Easing.out(Easing.cubic),
          });
          reveal.value = withTiming(1, { duration, easing: Easing.out(Easing.cubic) });
          fade.value = withDelay(
            duration * 0.7,
            withTiming(0, { duration: duration * 0.3, easing: Easing.in(Easing.quad) }, (finished) => {
              if (finished) runOnJS(notifyLeft)();
            })
          );
          runOnJS(markLeaveStarted)();
          runOnJS(emitDecide)(decision, startX, startY, event.velocityX);
        }),
    [active, emitDecide, exitDistance, fade, flyingOut, leaving, markLeaveStarted, notifyLeft, reveal, translateX, translateY, dust, keepFlash, trashFlash]
  );

  const cardStyle = useAnimatedStyle(() => {
    const dusting = dust.value > 0 && dustReady.value === 1;
    return {
    backgroundColor: dusting ? 'transparent' : '#0f172a',
    overflow: dusting ? 'visible' : 'hidden',
    shadowOpacity: dusting ? 0 : 0.32,
    // Sans poussière (vidéo, image pas prête, web), la carte disparaît en fondu.
    opacity: (leavingSV.value ? fade.value : 1) * (dustReady.value ? 1 : 1 - dust.value),
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { rotate: `${translateX.value * 0.04}deg` },
      { scale: zoom.value },
    ],
    };
  });
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: leavingSV.value
      ? 0
      : Math.min(1, (1 - appear.value) * 0.92 + (1 - fade.value) * 0.62),
  }));
  const blurProps = useAnimatedProps(() => ({
    intensity: Math.max(1, Math.round(blurOpacity.value * 36)),
  }));

  // La photo cède la place aux grains dès le départ.
  const wholeStyle = useAnimatedStyle(() => ({
    opacity: dust.value > 0 && dustReady.value ? 0 : 1,
  }));

  // Rebond quand le swipe est assez loin pour être validé.
  const keepPop = useDerivedValue(() =>
    withSpring(translateX.value >= SWIPE_THRESHOLD ? 1 : 0, { damping: 8, stiffness: 260 })
  );
  const trashPop = useDerivedValue(() =>
    withSpring(translateX.value <= -SWIPE_THRESHOLD ? 1 : 0, { damping: 8, stiffness: 260 })
  );
  const keepStyle = useAnimatedStyle(() => {
    const progress = Math.max(0, Math.min(1, translateX.value / SWIPE_THRESHOLD));
    return {
      opacity: flyingOut.value || leavingSV.value || !active || leaving ? 0 : progress,
      transform: [
        { scale: 0.5 + progress * 0.45 + keepPop.value * 0.2 },
        { rotate: `${-18 + keepPop.value * 10}deg` },
      ],
    };
  });
  const trashStyle = useAnimatedStyle(() => {
    const progress = Math.max(0, Math.min(1, -translateX.value / SWIPE_THRESHOLD));
    return {
      opacity: flyingOut.value || leavingSV.value || !active || leaving ? 0 : progress,
      transform: [
        { scale: 0.5 + progress * 0.45 + trashPop.value * 0.2 },
        { rotate: `${18 - trashPop.value * 10}deg` },
      ],
    };
  });

  return (
    <>
      <GestureDetector gesture={pan}>
        <Animated.View
          pointerEvents={active && !leaving ? 'auto' : 'none'}
          style={[
            styles.card,
            leaving ? styles.flyingCard : active ? styles.activeCard : styles.nextCard,
            width > 0 ? { width, height, left, top, maxWidth: width, maxHeight: height } : null,
            cardStyle,
          ]}
        >
          <Animated.View style={[StyleSheet.absoluteFill, wholeStyle]}>
            <MediaView
              item={item}
              interactiveVideo={active && !leaving}
              showOriginal={Boolean(active && !leaving && showOriginal)}
              contentFit="cover"
              onOriginalState={active && !leaving ? onOriginalState : undefined}
            />
          </Animated.View>
          {(active || evaporating) && item.type === 'photo' && width > 0 ? (
            <Dust
              assetId={item.id}
              src={item.src}
              width={width}
              height={height}
              progress={dust}
              ready={dustReady}
            />
          ) : null}
          {!active && !leaving ? (
            <>
              <AnimatedBlurView
                pointerEvents="none"
                tint="dark"
                animatedProps={blurProps}
                style={StyleSheet.absoluteFill}
              />
              <Animated.View pointerEvents="none" style={[styles.underScrim, scrimStyle]} />
            </>
          ) : null}
        </Animated.View>
      </GestureDetector>
      {active && !leaving ? (
        <>
          <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampLeft, keepStyle]}>
            <Stamp Icon={ThumbsUp} label="Conserver" color={keepColor} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampRight, trashStyle]}>
            <Stamp Icon={Trash2} label="Supprimer" color={trashColor} />
          </Animated.View>
        </>
      ) : null}
    </>
  );
}

export function SwipeScreen() {
  const { colors } = useTheme();
  const { headerHeight, tabBarHeight } = useTabChrome();
  const {
    permissionGranted,
    loadingLibrary,
    remainingMedia,
    scopedMedia,
    media,
    processedCount,
    trashMedia,
    state,
    activeFilterLabel,
    canUndo,
    handleDecide,
    handleUndo,
    handleChangeSortOrder,
    handleSelectScope,
    setActiveScreen,
    openResetDialog,
    requestAccess,
    showToast,
  } = useKlyp();

  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [leaving, setLeaving] = useState<LeavingCard[]>([]);
  const [deckIds, setDeckIds] = useState<string[]>([]);
  const [pinnedNextId, setPinnedNextId] = useState<string | null>(null);
  const deckResetKey = `${state.sortOrder}|${state.sortScope}|${state.selectedAlbum ?? ''}|${state.smartFilter ?? ''}`;
  const deckResetRef = useRef(deckResetKey);

  useEffect(() => {
    const remainingIds = remainingMedia.map((item) => item.id);
    if (deckResetRef.current !== deckResetKey) {
      deckResetRef.current = deckResetKey;
      setDeckIds(remainingIds);
      return;
    }
    setDeckIds((prev) => {
      const remainingSet = new Set(remainingIds);
      const kept = prev.filter((id) => remainingSet.has(id));
      const prevSet = new Set(prev);
      const hasNewItems = remainingIds.some((id) => !prevSet.has(id));
      const next = prev.length === 0 || hasNewItems ? remainingIds : kept;
      return next.length === prev.length && next.every((id, index) => id === prev[index]) ? prev : next;
    });
  }, [deckResetKey, remainingMedia]);

  const queue = useMemo(() => {
    const byId = new Map(remainingMedia.map((item) => [item.id, item]));
    const orderedIds = deckIds.length > 0 ? deckIds : remainingMedia.map((item) => item.id);
    const visible = orderedIds
      .map((id) => byId.get(id))
      .filter((item): item is MediaItem => item != null && !skippedIds.includes(item.id));
    if (pinnedNextId) {
      const pinnedIndex = visible.findIndex((item) => item.id === pinnedNextId);
      if (pinnedIndex > 0) {
        const [pinned] = visible.splice(pinnedIndex, 1);
        visible.unshift(pinned);
      }
    }
    if (visible.length > 0 || remainingMedia.length === 0 || leaving.length > 0) {
      return visible;
    }
    return remainingMedia;
  }, [deckIds, leaving.length, pinnedNextId, remainingMedia, skippedIds]);
  const current = queue[0] ?? null;
  const upcoming = queue[1] ?? null;
  const reveal = useSharedValue(0);
  const [albumOpen, setAlbumOpen] = useState(false);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [showOriginal, setShowOriginal] = useState(false);
  const [hdState, setHdState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const keepFlash = useSharedValue(0);
  const trashFlash = useSharedValue(0);
  const pendingId = useRef<string | null>(null);
  const pendingButtonDecisions = useRef<Map<string, Decision>>(new Map());
  const handleDecideRef = useRef(handleDecide);
  handleDecideRef.current = handleDecide;
  const exitDistance = Math.max(stage.w, 360) + 220;

  const launchDecision = (
    item: MediaItem,
    decision: Decision,
    startX = 0,
    startY = 0,
    velocityX = 0,
    fromButton = false
  ) => {
    if (pendingId.current === item.id) return;
    pendingId.current = item.id;
    setPinnedNextId(upcoming?.id ?? null);
    setSkippedIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    setLeaving((prev) => [
      ...prev.filter((entry) => entry.item.id !== item.id).slice(-4),
      { item, decision, startX, startY, velocityX, fromButton },
    ]);
    if (fromButton) {
      // The button uses the same leaving animation as a manual swipe.
      // The decision is committed only when that animation finishes.
      pendingButtonDecisions.current.set(item.id, decision);
    } else {
      handleDecide(item.id, decision);
    }
  };
  const launchDecisionRef = useRef(launchDecision);
  launchDecisionRef.current = launchDecision;
  const onStackDecide = useCallback(
    (item: MediaItem, decision: Decision, startX: number, startY: number, velocityX: number) => {
      launchDecisionRef.current(item, decision, startX, startY, velocityX);
    },
    []
  );

  const decide = (decision: Decision) => {
    if (!current) return;
    flashStamp(decision === 'keep' ? keepFlash : trashFlash);
    launchDecision(current, decision, 0, 0, 0, true);
  };

  const [sharing, setSharing] = useState(false);
  const currentIdRef = useRef(current?.id);
  currentIdRef.current = current?.id;

  const shareCurrent = async () => {
    if (!current || sharing) return;
    const { id, type } = current;
    setSharing(true);
    try {
      // Pour envoyer, on prend l'original (téléchargé d'iCloud si besoin).
      const original = type === 'photo' ? await getPhotoOriginal(id).catch(() => null) : null;
      const uri = original ?? (await resolveAssetUri(id));
      if (!uri.startsWith('file://')) throw new Error('Fichier indisponible sur l’iPhone');
      // Photo swipée pendant le téléchargement : ne pas ouvrir le partage sur l'ancienne.
      if (currentIdRef.current === id) await Share.share({ url: uri });
    } catch (error) {
      Alert.alert('Partage impossible', error instanceof Error ? error.message : undefined);
    } finally {
      setSharing(false);
    }
  };

  const handleOriginalState = useCallback(
    (state: 'idle' | 'loading' | 'ready' | 'error', detail?: string) => {
      setHdState(state);
      if (state === 'error') {
        setShowOriginal(false);
        // Alerte et non toast : le détail iOS doit rester lisible.
        Alert.alert('Impossible de charger l’original HD', detail);
      }
    },
    []
  );

  const finishLeave = useCallback((mediaId: string) => {
    const pendingDecision = pendingButtonDecisions.current.get(mediaId);
    if (pendingDecision) {
      pendingButtonDecisions.current.delete(mediaId);
      handleDecideRef.current(mediaId, pendingDecision);
    }
    setLeaving((prev) => {
      const next = prev.filter((entry) => entry.item.id !== mediaId);
      if (next.length === 0) setPinnedNextId(null);
      return next;
    });
  }, []);

  useEffect(() => {
    setShowOriginal(false);
    setHdState('idle');
    reveal.value = 0;
  }, [current?.id, reveal]);

  useEffect(() => {
    const upcomingItems = queue.slice(0, 3);
    void prefetchPhotos(upcomingItems.map((item) => item.id));
    upcomingItems.forEach((item) => {
      void getPhotoThumbnail(item.id);
      void getPhotoDisplay(item.id);
    });
  }, [queue]);

  useEffect(() => {
    const remainingIds = new Set(remainingMedia.map((item) => item.id));
    setSkippedIds((prev) => {
      const next = prev.filter((id) => remainingIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    if (pendingId.current && (!current || pendingId.current !== current.id)) {
      pendingId.current = null;
    }
  }, [current, remainingMedia]);

  const isAlbumActive = state.sortScope === 'album' && Boolean(state.selectedAlbum);
  const isFavoritesActive = isAlbumActive && state.selectedAlbum === FAVORITES_ALBUM_NAME;

  const onStageLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStage({ w: width, h: height });
  };

  return (
    <View style={[styles.wrap, { paddingTop: headerHeight, paddingBottom: tabBarHeight }]}>
      <View style={styles.topBar}>
        <LiquidGlass style={styles.datePill}>
          <Text style={[styles.dateText, { color: colors.text }]} numberOfLines={1}>
            {current
              ? activeFilterLabel !== 'Toutes les photos'
                ? activeFilterLabel
                : `${formatDateShortFr(current.capturedAt)} · ${formatTimeFr(current.capturedAt)}`
              : activeFilterLabel || 'Terminé'}
          </Text>
        </LiquidGlass>
        <GlassButton
          onPress={() => handleChangeSortOrder(state.sortOrder === 'random' ? 'chronological' : 'random')}
          style={[
            styles.round44,
            state.sortOrder === 'random' ? { borderColor: 'rgba(0,122,255,0.42)' } : null,
          ]}
        >
          <Dices size={20} color={state.sortOrder === 'random' ? colors.blue : colors.text} />
        </GlassButton>
        <GlassButton
          onPress={() => setAlbumOpen(true)}
          style={[
            styles.round44,
            isFavoritesActive
              ? { borderColor: 'rgba(255,45,85,0.4)' }
              : isAlbumActive
                ? { borderColor: 'rgba(0,122,255,0.42)' }
                : null,
          ]}
        >
          {isFavoritesActive ? (
            <Heart size={19} color={colors.pink} fill="rgba(255,45,85,0.25)" />
          ) : (
            <FolderOpen size={20} color={isAlbumActive ? colors.blue : colors.text} />
          )}
        </GlassButton>
        <LiquidGauge
          trashCount={trashMedia.length}
          batchLimit={state.batchLimit}
          onPress={() => setActiveScreen('trash')}
        />
        <GlassButton
          onPress={() => {
            if (current?.type !== 'photo') {
              showToast('HD disponible pour les photos');
              return;
            }
            setShowOriginal((value) => !value);
          }}
          style={[
            styles.round44,
            styles.hdButton,
            showOriginal ? { backgroundColor: 'rgba(0,122,255,0.24)', borderColor: 'rgba(0,122,255,0.62)' } : null,
          ]}
          accessibilityLabel={showOriginal ? 'Afficher l’aperçu' : 'Afficher l’original en haute qualité'}
        >
          <Text style={[styles.hdText, { color: showOriginal ? colors.blue : colors.text }]}>
            {hdState === 'loading' ? '…' : 'HD'}
          </Text>
        </GlassButton>
        <GlassButton onPress={() => setActiveScreen('home')} style={[styles.round44, styles.closeButton]}>
          <X size={20} color={colors.text} />
        </GlassButton>
      </View>

      <View style={styles.stage} onLayout={onStageLayout}>
        {!permissionGranted ? (
          <View style={styles.stageCenter}>
            <LiquidGlass variant="card" style={styles.emptyCard}>
              <Images size={42} color={colors.textMuted} />
              <Text style={[styles.doneTitle, { color: colors.text }]}>Aucune photo à afficher</Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Autorise l’accès à tes photos pour commencer le tri.
              </Text>
              <GlassButton onPress={() => void requestAccess()} style={styles.cta}>
                <Text style={{ color: colors.blue, fontWeight: '700' }}>Autoriser Photos</Text>
              </GlassButton>
            </LiquidGlass>
          </View>
        ) : loadingLibrary && remainingMedia.length === 0 && scopedMedia.length === 0 ? (
          <View style={styles.stageCenter}>
            <KlypLoader />
            <Text style={{ color: colors.textMuted, marginTop: 16 }}>Ouverture de la galerie…</Text>
          </View>
        ) : current || leaving.length > 0 ? (
          <>
            {[
              ...(upcoming &&
              upcoming.id !== current?.id &&
              !leaving.some((entry) => entry.item.id === upcoming.id)
                ? [{ item: upcoming, leave: null as LeavingCard | null }]
                : []),
              ...(current && !leaving.some((entry) => entry.item.id === current.id)
                ? [{ item: current, leave: null as LeavingCard | null }]
                : []),
              ...leaving.map((entry) => ({ item: entry.item, leave: entry })),
            ].map(({ item, leave }) => {
              const windowSize = Dimensions.get('window');
              const maxStageW = Math.max(200, windowSize.width - 16);
              const maxStageH = Math.max(
                220,
                windowSize.height - headerHeight - tabBarHeight - 56 - (current || leaving.length > 0 ? 104 : 0)
              );
              const stageW = stage.w > 0 ? Math.min(stage.w, maxStageW) : maxStageW;
              const stageH = stage.h > 0 ? Math.min(stage.h, maxStageH) : maxStageH;
              const size = fitMediaSize(stageW * 0.94, stageH * 0.96, item.width, item.height);
              const left = (stageW - size.width) / 2;
              const top = (stageH - size.height) / 2;
              return (
                <View
                  key={item.id}
                  pointerEvents={leave ? 'none' : 'box-none'}
                  style={[
                    StyleSheet.absoluteFill,
                    { zIndex: leave ? 8 : item.id === current?.id ? 4 : 1 },
                  ]}
                >
                  <DeckCard
                    item={item}
                    active={!leave && item.id === current?.id}
                    leaving={Boolean(leave)}
                    leaveDecision={leave?.decision}
                    leaveVelocityX={leave?.velocityX}
                    leaveFromButton={leave?.fromButton}
                    leaveStartX={leave?.startX}
                    leaveStartY={leave?.startY}
                    exitDistance={exitDistance}
                    width={size.width}
                    height={size.height}
                    left={left}
                    top={top}
                    keepColor={colors.green}
                    trashColor={colors.red}
                    showOriginal={showOriginal}
                    reveal={reveal}
                    keepFlash={keepFlash}
                    trashFlash={trashFlash}
                    onOriginalState={handleOriginalState}
                    onDecide={(decision, startX, startY, velocityX) =>
                      onStackDecide(item, decision, startX, startY, velocityX)
                    }
                    onLeaveDone={finishLeave}
                  />
                </View>
              );
            })}
          </>
        ) : (
          <View style={styles.stageCenter}>
            <LiquidGlass variant="card" style={styles.doneCard}>
              {scopedMedia.length === 0 ? (
                <>
                  <Images size={44} color={colors.textMuted} />
                  <Text style={[styles.doneTitle, { color: colors.text }]}>Aucune photo à trier</Text>
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    {activeFilterLabel !== 'Toutes les photos'
                      ? `Aucune photo dans « ${activeFilterLabel} ».`
                      : 'Aucune photo disponible dans cette galerie.'}
                  </Text>
                </>
              ) : (
                <>
                  <CheckCircle2 size={44} color={colors.green} />
                  <Text style={[styles.doneTitle, { color: colors.text }]}>
                    {activeFilterLabel !== 'Toutes les photos' ? `${activeFilterLabel} trié` : 'Galerie triée'}
                  </Text>
                  <Text style={{ color: colors.textMuted }}>
                    {processedCount} / {scopedMedia.length} médias traités
                  </Text>
                </>
              )}
              {trashMedia.length > 0 ? (
                <GlassButton onPress={() => setActiveScreen('trash')} style={styles.cta}>
                  <Text style={{ color: colors.blue, fontWeight: '700' }}>
                    Vérifier la corbeille ({trashMedia.length})
                  </Text>
                </GlassButton>
              ) : (
                <GlassButton onPress={() => setActiveScreen('summary')} style={styles.cta}>
                  <Text style={{ color: colors.blue, fontWeight: '700' }}>Voir le bilan</Text>
                </GlassButton>
              )}
              {isAlbumActive ? (
                <GlassButton onPress={() => handleSelectScope('all', null)} style={styles.cta}>
                  <Images size={16} color={colors.text} />
                  <Text style={{ color: colors.text, fontWeight: '600' }}>Toutes les photos</Text>
                </GlassButton>
              ) : (
                <GlassButton onPress={openResetDialog} style={styles.cta}>
                  <RotateCcw size={16} color={colors.text} />
                  <Text style={{ color: colors.text, fontWeight: '600' }}>Recommencer</Text>
                </GlassButton>
              )}
            </LiquidGlass>
          </View>
        )}
        <ReleasedStamp keep color={colors.green} flash={keepFlash} />
        <ReleasedStamp keep={false} color={colors.red} flash={trashFlash} />
      </View>

      {current ? (
        <View style={styles.actions}>
          <View style={styles.actionCol}>
            <GlassButton onPress={() => decide('trash')} style={styles.round68}>
              <Trash2 size={26} color={colors.red} strokeWidth={2} />
            </GlassButton>
            <Text style={[styles.actionLabel, { color: colors.textMuted }]}>Corbeille</Text>
          </View>
          <View style={[styles.actionCol, { paddingTop: 6 }]}>
            <GlassButton onPress={handleUndo} disabled={!canUndo} style={styles.round56}>
              <Undo2 size={22} color={colors.blue} strokeWidth={2} />
            </GlassButton>
            <Text style={[styles.actionLabel, { color: colors.textMuted }]}>Annuler</Text>
          </View>
          {/* Share.share n'envoie un fichier que sur iOS. */}
          {Platform.OS === 'ios' ? (
            <View style={[styles.actionCol, { paddingTop: 6 }]}>
              <GlassButton
                onPress={() => void shareCurrent()}
                disabled={sharing}
                style={styles.round56}
                accessibilityLabel="Partager"
              >
                <ShareIcon size={22} color={colors.blue} strokeWidth={2} />
              </GlassButton>
              <Text style={[styles.actionLabel, { color: colors.textMuted }]}>
                {sharing ? 'Préparation…' : 'Partager'}
              </Text>
            </View>
          ) : null}
          <View style={styles.actionCol}>
            <GlassButton onPress={() => decide('keep')} style={styles.round68}>
              <Check size={28} color={colors.green} strokeWidth={2.4} />
            </GlassButton>
            <Text style={[styles.actionLabel, { color: colors.textMuted }]}>Garder</Text>
          </View>
        </View>
      ) : null}

      <AlbumSheet visible={albumOpen} onClose={() => setAlbumOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 0, paddingHorizontal: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
    paddingVertical: 6,
  },
  datePill: {
    flex: 1,
    minWidth: 0,
    height: 44,
    maxWidth: 148,
    borderRadius: 999,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  dateText: { fontSize: 12.5, fontWeight: '600' },
  round44: {
    width: 44,
    height: 44,
    flexShrink: 0,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButton: {
    marginLeft: 'auto',
  },
  hdButton: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  hdText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  gauge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gaugeFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'visible',
  },
  wave: {
    position: 'absolute',
    top: -7,
    left: 0,
    width: 88,
    height: 9,
  },
  gaugeSheen: {
    position: 'absolute',
    top: 2,
    left: 6,
    right: 6,
    height: '38%',
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.28)',
    zIndex: 2,
  },
  gaugeIcon: {
    zIndex: 3,
  },
  stage: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  stageCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextCard: {
    zIndex: 1,
  },
  activeCard: {
    zIndex: 4,
  },
  flyingCard: {
    zIndex: 8,
  },
  leavingLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 8,
  },
  underScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0f172a',
  },
  card: {
    position: 'absolute',
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#0f172a',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.32,
    shadowRadius: 24,
    elevation: 10,
  },
  stampBadge: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8,
  },
  stampGlass: {
    flex: 1,
    borderRadius: 33,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.5)',
  },
  stampSheen: {
    position: 'absolute',
    top: 4,
    left: 13,
    right: 13,
    height: 20,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  stampPill: {
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: 'rgba(15,23,42,0.5)',
  },
  stamp: {
    position: 'absolute',
    top: '42%',
    alignItems: 'center',
    gap: 6,
    zIndex: 12,
  },
  stampLeft: { left: 16 },
  stampRight: { right: 16 },
  stampText: { fontSize: 13, fontWeight: '800', color: '#fff' },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 22,
    paddingBottom: 8,
    paddingTop: 8,
  },
  actionCol: { alignItems: 'center', gap: 6 },
  round68: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  round56: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 12, fontWeight: '600' },
  doneCard: {
    width: '92%',
    maxHeight: '100%',
    alignSelf: 'center',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyCard: {
    width: '92%',
    maxHeight: '100%',
    alignSelf: 'center',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: {
    textAlign: 'center',
    lineHeight: 20,
  },
  doneTitle: { fontSize: 22, fontWeight: '700' },
  cta: {
    minHeight: 48,
    width: '100%',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
});
