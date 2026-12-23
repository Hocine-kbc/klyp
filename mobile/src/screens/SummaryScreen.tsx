import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { RotateCcw } from 'lucide-react-native';
import { formatBytes, formatMonthYearFr } from '../types';
import { useKlyp } from '../context/KlypContext';
import { useTheme } from '../context/ThemeContext';
import { GlassButton, LiquidGlass } from '../components/LiquidGlass';
import { useTabChrome } from '../components/tabChrome';

export function SummaryScreen() {
  const { colors } = useTheme();
  const { media, keptCount, state, setActiveScreen, openResetDialog } = useKlyp();
  const { headerHeight, tabBarHeight } = useTabChrome();

  const stats = useMemo(() => {
    let trashed = 0;
    let deleted = 0;
    let deletedBytes = 0;
    const byMonth = new Map<string, { label: string; total: number; done: number; sortKey: string }>();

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
      const d = new Date(item.capturedAt);
      const sortKey = Number.isNaN(d.getTime())
        ? '0000-00'
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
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
    const progressPct = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
    const months = Array.from(byMonth.values()).sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    return { total, kept, trashed, deleted, processed, progressPct, deletedBytes, months };
  }, [media, keptCount, state.decisions, state.recentlyDeleted]);

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (stats.progressPct / 100) * circumference;

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.wrap, { paddingTop: headerHeight, paddingBottom: tabBarHeight + 12 }]}
      contentInsetAdjustmentBehavior="never"
    >
      <LiquidGlass variant="card" style={styles.progressCard}>
        <View style={styles.ring}>
          <Svg width={80} height={80} viewBox="0 0 88 88">
            <Circle cx="44" cy="44" r={radius} fill="none" stroke={colors.track} strokeWidth="7" />
            <Circle
              cx="44"
              cy="44"
              r={radius}
              fill="none"
              stroke={colors.blue}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={strokeDashoffset}
              transform="rotate(-90 44 44)"
            />
          </Svg>
          <View style={styles.ringLabel}>
            <Text style={[styles.pct, { color: colors.text }]}>{stats.progressPct}%</Text>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.progressTitle, { color: colors.text }]}>Progression</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12.5 }}>
            {stats.processed} / {stats.total} médias triés
          </Text>
          {stats.deleted > 0 && stats.deletedBytes > 0 ? (
            <Text style={{ color: colors.green, fontWeight: '600', marginTop: 2 }}>
              {formatBytes(stats.deletedBytes)} libérés
            </Text>
          ) : null}
        </View>
      </LiquidGlass>

      <View style={styles.statsRow}>
        <LiquidGlass variant="card" style={styles.stat}>
          <Text style={[styles.statValue, { color: colors.green }]}>{stats.kept}</Text>
          <Text style={[styles.statLabel, { color: colors.textMuted }]}>Conservées</Text>
        </LiquidGlass>
        <Pressable onPress={() => setActiveScreen('trash')} style={{ flex: 1 }}>
          <LiquidGlass variant="card" style={styles.stat}>
            <Text style={[styles.statValue, { color: colors.red }]}>{stats.trashed}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Corbeille</Text>
          </LiquidGlass>
        </Pressable>
        <LiquidGlass variant="card" style={styles.stat}>
          <Text style={[styles.statValue, { color: colors.text }]}>{stats.deleted}</Text>
          <Text style={[styles.statLabel, { color: colors.textMuted }]}>Supprimées</Text>
        </LiquidGlass>
      </View>

      <LiquidGlass variant="card" style={styles.monthCard}>
        <Text style={[styles.monthTitle, { color: colors.text }]}>Par mois</Text>
        {stats.months.length > 0 ? (
          stats.months.map((month) => {
            const pct = month.total > 0 ? Math.round((month.done / month.total) * 100) : 0;
            return (
              <View key={month.sortKey} style={{ marginBottom: 10 }}>
                <View style={styles.monthRow}>
                  <Text style={{ color: colors.text, fontWeight: '500' }}>{month.label}</Text>
                  <Text style={{ color: colors.textMuted }}>
                    {month.done} / {month.total}
                  </Text>
                </View>
                <View style={[styles.track, { backgroundColor: colors.track }]}>
                  <View style={[styles.fill, { width: `${pct}%`, backgroundColor: colors.blue }]} />
                </View>
              </View>
            );
          })
        ) : (
          <Text style={{ color: colors.textMuted }}>Aucune donnée pour le moment.</Text>
        )}
      </LiquidGlass>

      <GlassButton onPress={openResetDialog} style={styles.reset}>
        <RotateCcw size={16} color={colors.red} />
        <Text style={{ color: colors.red, fontWeight: '600' }}>Réinitialiser le tri</Text>
      </GlassButton>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minHeight: 0 },
  wrap: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 12 },
  progressCard: {
    borderRadius: 20,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  ring: { width: 80, height: 80 },
  ringLabel: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pct: { fontSize: 17, fontWeight: '700' },
  progressTitle: { fontSize: 16, fontWeight: '600' },
  statsRow: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    borderRadius: 20,
    paddingVertical: 12,
    alignItems: 'center',
  },
  statValue: { fontSize: 22, fontWeight: '700' },
  statLabel: { marginTop: 6, fontSize: 10.5, fontWeight: '500' },
  monthCard: { borderRadius: 20, padding: 14 },
  monthTitle: { fontSize: 14, fontWeight: '600', marginBottom: 10 },
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  track: { height: 6, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  reset: {
    minHeight: 44,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
