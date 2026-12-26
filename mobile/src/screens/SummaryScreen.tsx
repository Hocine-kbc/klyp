import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { Check, RotateCcw, Trash2, X } from 'lucide-react-native';
import { formatBytes, formatMonthYearFr } from '../types';
import { useKlyp } from '../context/KlypContext';
import { useTheme } from '../context/ThemeContext';
import { GlassButton, LiquidGlass } from '../components/LiquidGlass';
import { useTabChrome } from '../components/tabChrome';

interface MonthProgress {
  label: string;
  total: number;
  done: number;
  sortKey: string;
}

function ProgressRing({
  progress,
  size,
  stroke,
  color,
  trackColor,
  textColor,
  mutedColor,
}: {
  progress: number;
  size: number;
  stroke: number;
  color: string;
  trackColor: string;
  textColor: string;
  mutedColor: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct / 100);
  const inner = size - stroke * 2 - 8;
  const fillProgress = useSharedValue(0);
  const waveX = useSharedValue(0);
  const liquidColor = pct >= 100 ? 'rgba(52,199,89,0.88)' : 'rgba(0,122,255,0.82)';
  const waveColor = pct >= 100 ? 'rgba(52,199,89,0.55)' : 'rgba(0,122,255,0.5)';
  const labelColor = pct >= 48 ? '#fff' : textColor;
  const hintColor = pct >= 48 ? 'rgba(255,255,255,0.86)' : mutedColor;

  useEffect(() => {
    fillProgress.value = withTiming(pct / 100, {
      duration: 700,
      easing: Easing.out(Easing.cubic),
    });
  }, [fillProgress, pct]);

  useEffect(() => {
    waveX.value = 0;
    waveX.value = withRepeat(
      withTiming(-inner, { duration: 2600, easing: Easing.linear }),
      -1,
      false
    );
  }, [inner, waveX]);

  const fillStyle = useAnimatedStyle(() => ({
    height: `${fillProgress.value * 100}%`,
  }));
  const waveStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: waveX.value }],
  }));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View
        style={[
          styles.liquidOrb,
          {
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            backgroundColor: trackColor,
          },
        ]}
      >
        <Animated.View style={[styles.liquidFill, { backgroundColor: liquidColor }, fillStyle]}>
          {pct > 0 && pct < 100 ? (
            <Animated.View pointerEvents="none" style={[styles.liquidWave, waveStyle]}>
              <Svg width={inner * 2} height={16} viewBox="0 0 200 18" preserveAspectRatio="none">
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
        <View pointerEvents="none" style={styles.liquidSheen} />
      </View>
      <View style={styles.ringCenter} pointerEvents="none">
        <Text style={[styles.ringValue, { color: labelColor }]}>{pct}%</Text>
        <Text style={[styles.ringHint, { color: hintColor }]}>trié</Text>
      </View>
    </View>
  );
}

export function SummaryScreen() {
  const { colors } = useTheme();
  const { media, keptCount, state, setActiveScreen, openResetDialog } = useKlyp();
  const { headerHeight, tabBarHeight } = useTabChrome();

  const stats = useMemo(() => {
    let trashed = 0;
    let deleted = 0;
    let deletedBytes = 0;
    const byMonth = new Map<string, MonthProgress>();

    for (const item of media) {
      const isDeleted = Boolean(state.recentlyDeleted[item.id]);
      const decision = state.decisions[item.id];
      const isProcessed = isDeleted || Boolean(decision);
      if (isDeleted) {
        deleted += 1;
        deletedBytes += item.sizeBytes;
      } else if (decision === 'trash') {
        trashed += 1;
      }
      const date = new Date(item.capturedAt);
      const sortKey = Number.isNaN(date.getTime())
        ? '0000-00'
        : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const existing = byMonth.get(sortKey) ?? {
        label: formatMonthYearFr(item.capturedAt),
        total: 0,
        done: 0,
        sortKey,
      };
      existing.total += 1;
      if (isProcessed) existing.done += 1;
      byMonth.set(sortKey, existing);
    }

    const keptVisible = media.filter(
      (item) => state.decisions[item.id] === 'keep' && !state.recentlyDeleted[item.id]
    ).length;
    const kept = Math.max(keptCount, keptVisible);
    const total = media.length + Math.max(0, keptCount - keptVisible);
    const processed = kept + trashed + deleted;
    const remaining = Math.max(0, total - processed);
    const progress = total > 0 ? Math.min(1, processed / total) : 0;
    const months = Array.from(byMonth.values()).sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    const years = Array.from(new Set(months.map((month) => month.sortKey.slice(0, 4)))).sort((a, b) =>
      b.localeCompare(a)
    );

    return { total, kept, trashed, deleted, processed, remaining, progress, deletedBytes, months, years };
  }, [media, keptCount, state.decisions, state.recentlyDeleted]);

  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const activeYear = selectedYear ?? stats.years[0] ?? null;
  const visibleMonths = stats.months.filter((month) => !activeYear || month.sortKey.startsWith(activeYear));
  const stackTotal = Math.max(1, stats.total);

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.wrap, { paddingTop: headerHeight, paddingBottom: tabBarHeight + 16 }]}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}
    >
      <LiquidGlass variant="card" style={styles.hero}>
        <ProgressRing
          progress={stats.progress}
          size={168}
          stroke={14}
          color={stats.progress >= 1 ? colors.green : colors.blue}
          trackColor={colors.track}
          textColor={colors.text}
          mutedColor={colors.textMuted}
        />
        <Text style={[styles.heroTitle, { color: colors.text }]}>
          {stats.remaining > 0 ? `${stats.remaining} encore à trier` : 'Galerie triée'}
        </Text>
        <Text style={[styles.heroMeta, { color: colors.textMuted }]}>
          {stats.processed} / {stats.total} médias déjà vus
        </Text>
        {stats.deletedBytes > 0 ? (
          <Text style={[styles.heroSaved, { color: colors.green }]}>
            {formatBytes(stats.deletedBytes)} libérés
          </Text>
        ) : null}

        <View style={styles.stackTrack}>
          {stats.kept > 0 ? (
            <View style={[styles.stackSlice, { flex: stats.kept / stackTotal, backgroundColor: colors.green }]} />
          ) : null}
          {stats.trashed > 0 ? (
            <View style={[styles.stackSlice, { flex: stats.trashed / stackTotal, backgroundColor: colors.red }]} />
          ) : null}
          {stats.deleted > 0 ? (
            <View
              style={[styles.stackSlice, { flex: stats.deleted / stackTotal, backgroundColor: colors.textSoft }]}
            />
          ) : null}
          {stats.remaining > 0 ? (
            <View
              style={[styles.stackSlice, { flex: stats.remaining / stackTotal, backgroundColor: colors.track }]}
            />
          ) : null}
        </View>
        <View style={styles.legend}>
          <LegendDot color={colors.green} label="Gardées" textColor={colors.textMuted} />
          <LegendDot color={colors.red} label="Corbeille" textColor={colors.textMuted} />
          <LegendDot color={colors.textSoft} label="Supprimées" textColor={colors.textMuted} />
          <LegendDot color={colors.track} label="Restantes" textColor={colors.textMuted} />
        </View>
      </LiquidGlass>

      <View style={styles.statsRow}>
        <LiquidGlass variant="card" style={styles.statCard}>
          <View style={[styles.statIcon, { backgroundColor: 'rgba(52,199,89,0.16)' }]}>
            <Check size={16} color={colors.green} strokeWidth={2.4} />
          </View>
          <Text style={[styles.statValue, { color: colors.green }]}>{stats.kept}</Text>
          <Text style={[styles.statLabel, { color: colors.textMuted }]}>Conservées</Text>
        </LiquidGlass>
        <Pressable
          onPress={() => setActiveScreen('trash')}
          style={styles.statPress}
          accessibilityRole="button"
          accessibilityLabel="Ouvrir la corbeille"
        >
          <LiquidGlass variant="card" style={styles.statCard}>
            <View style={[styles.statIcon, { backgroundColor: 'rgba(255,59,48,0.14)' }]}>
              <Trash2 size={16} color={colors.red} strokeWidth={2.2} />
            </View>
            <Text style={[styles.statValue, { color: colors.red }]}>{stats.trashed}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Corbeille</Text>
            <Text style={[styles.statTotal, { color: colors.textMuted }]}>
              {state.deletedTotal} supprimée{state.deletedTotal > 1 ? 's' : ''} au total
            </Text>
          </LiquidGlass>
        </Pressable>
        <LiquidGlass variant="card" style={styles.statCard}>
          <View style={[styles.statIcon, { backgroundColor: 'rgba(148,163,184,0.16)' }]}>
            <X size={16} color={colors.textMuted} strokeWidth={2.2} />
          </View>
          <Text style={[styles.statValue, { color: colors.text }]}>{state.deletedTotal}</Text>
          <Text style={[styles.statLabel, { color: colors.textMuted }]}>Supprimées</Text>
        </LiquidGlass>
      </View>

      {stats.remaining > 0 ? (
        <GlassButton onPress={() => setActiveScreen('swipe')} style={styles.continueBtn}>
          <Text style={{ color: colors.blue, fontWeight: '700' }}>Continuer le tri</Text>
        </GlassButton>
      ) : null}

      <LiquidGlass variant="card" style={styles.monthCard}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Par mois</Text>
        {stats.years.length > 1 ? (
          <View style={styles.yearRow}>
            {stats.years.map((year) => {
              const active = year === activeYear;
              return (
                <Pressable
                  key={year}
                  onPress={() => setSelectedYear(year)}
                  style={[
                    styles.yearChip,
                    {
                      backgroundColor: active ? 'rgba(0,122,255,0.16)' : 'transparent',
                      borderColor: active ? colors.blue : colors.track,
                    },
                  ]}
                >
                  <Text style={{ color: active ? colors.blue : colors.textMuted, fontWeight: '700' }}>
                    {year}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {visibleMonths.length > 0 ? (
          visibleMonths.map((month) => {
            const pct = month.total > 0 ? month.done / month.total : 0;
            const done = pct >= 1;
            return (
              <View key={month.sortKey} style={styles.monthRow}>
                <View style={styles.monthTop}>
                  <Text style={[styles.monthName, { color: colors.text }]}>{month.label}</Text>
                  <Text style={[styles.monthPct, { color: done ? colors.green : colors.blue }]}>
                    {Math.round(pct * 100)}%
                  </Text>
                </View>
                <View style={[styles.monthTrack, { backgroundColor: colors.track }]}>
                  <View
                    style={[
                      styles.monthFill,
                      {
                        width: `${Math.round(pct * 100)}%`,
                        backgroundColor: done ? colors.green : colors.blue,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.monthCount, { color: colors.textMuted }]}>
                  {month.done} / {month.total} triés
                </Text>
              </View>
            );
          })
        ) : (
          <Text style={{ color: colors.textMuted }}>Aucune donnée pour le moment.</Text>
        )}
      </LiquidGlass>

      <GlassButton onPress={openResetDialog} style={styles.resetBtn}>
        <RotateCcw size={16} color={colors.red} />
        <Text style={{ color: colors.red, fontWeight: '700' }}>Réinitialiser le tri</Text>
      </GlassButton>
    </ScrollView>
  );
}

function LegendDot({
  color,
  label,
  textColor,
}: {
  color: string;
  label: string;
  textColor: string;
}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={[styles.legendText, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minHeight: 0 },
  wrap: { paddingHorizontal: 16, gap: 12 },
  hero: {
    borderRadius: 28,
    paddingVertical: 22,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 6,
  },
  liquidOrb: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  liquidFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'visible',
  },
  liquidWave: {
    position: 'absolute',
    top: -10,
    left: 0,
    height: 16,
  },
  liquidSheen: {
    ...StyleSheet.absoluteFill,
    borderRadius: 999,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  ringCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringValue: { fontSize: 34, fontWeight: '800', letterSpacing: -0.8 },
  ringHint: { marginTop: 2, fontSize: 13, fontWeight: '600' },
  heroTitle: { marginTop: 8, fontSize: 22, fontWeight: '700' },
  heroMeta: { fontSize: 13, fontWeight: '500' },
  heroSaved: { fontSize: 13, fontWeight: '700' },
  stackTrack: {
    marginTop: 14,
    width: '100%',
    height: 14,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: 'rgba(148,163,184,0.16)',
  },
  stackSlice: { height: '100%' },
  legend: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
    marginTop: 8,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, fontWeight: '600' },
  statsRow: { flexDirection: 'row', gap: 8 },
  statPress: { flex: 1 },
  statCard: {
    flex: 1,
    borderRadius: 22,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 6,
  },
  statIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { fontSize: 24, fontWeight: '800' },
  statLabel: { fontSize: 11, fontWeight: '600' },
  statTotal: { fontSize: 10, fontWeight: '600', textAlign: 'center', paddingHorizontal: 4 },
  continueBtn: {
    minHeight: 48,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCard: { borderRadius: 24, padding: 16, gap: 14 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  yearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  yearChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthRow: { gap: 6 },
  monthTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  monthName: { fontSize: 14, fontWeight: '600' },
  monthPct: { fontSize: 13, fontWeight: '800' },
  monthTrack: { height: 10, borderRadius: 999, overflow: 'hidden' },
  monthFill: { height: '100%', borderRadius: 999 },
  monthCount: { fontSize: 12, fontWeight: '500' },
  resetBtn: {
    minHeight: 48,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
