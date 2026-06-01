/**
 * PricePredictionWidget.js
 *
 * Two exported React Native components:
 *
 *   PricePredictionWidget  – modal overlay with a 30-day price-forecast chart,
 *                            trend indicator, recommendation box and action buttons.
 *
 *   SmartSuggestionsWidget – "Chuyến bay đề xuất cho bạn" section showing
 *                            user-preference analysis + scored flight list.
 *
 * Design language: dark navy (#0f3460) headers, white cards, #1d4ed8 buttons.
 * Pure React Native – no chart library required.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { predictPrice, analyzeUserPreferences } from '../src/services/mlService';

// ─────────────────────────────────────────────────────────────────────────────
// Helper utilities
// ─────────────────────────────────────────────────────────────────────────────

function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + ' đ';
}

function shortDate(isoString) {
  const d = new Date(isoString);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// MiniBarChart – pure-RN 30-day bar chart (no SVG / no chart library)
//
// Props:
//   data            Array<{ date: string, price: number }>
//   currentPrice    number   (reference line)
//   width           number   (total chart width in px)
//   height          number   (total chart height in px)
// ─────────────────────────────────────────────────────────────────────────────
function MiniBarChart({ data, currentPrice, width = 300, height = 140 }) {
  if (!data || data.length === 0) return null;

  const prices  = data.map((d) => d.price);
  const minP    = Math.min(...prices);
  const maxP    = Math.max(...prices, currentPrice);
  const range   = maxP - minP || 1;

  const BAR_AREA_HEIGHT = height - 32; // leave room for x-axis labels
  const totalBars       = data.length;
  const GAP             = 2;
  const barWidth        = Math.max(1, (width - GAP * (totalBars - 1)) / totalBars);

  // Find min-price index
  const minIdx = prices.indexOf(minP);

  // Reference line Y position (from top)
  const refLineY = BAR_AREA_HEIGHT - ((currentPrice - minP) / range) * BAR_AREA_HEIGHT;

  // X-axis label indices: today, +7, +14, +21, today+29
  const labelIndices = [0, 7, 14, 21, 29];

  return (
    <View style={{ width, height }}>
      {/* Reference line */}
      <View
        style={[
          chartStyles.refLine,
          { top: refLineY, width },
        ]}
      />

      {/* Bars */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: BAR_AREA_HEIGHT }}>
        {data.map((item, idx) => {
          const barH = Math.max(2, ((item.price - minP) / range) * BAR_AREA_HEIGHT);
          const isMin = idx === minIdx;
          return (
            <View
              key={idx}
              style={[
                chartStyles.bar,
                {
                  width: barWidth,
                  height: barH,
                  marginRight: idx < totalBars - 1 ? GAP : 0,
                  backgroundColor: isMin ? '#22c55e' : '#3b82f6',
                  opacity: isMin ? 1 : 0.7,
                },
              ]}
            />
          );
        })}
      </View>

      {/* X-axis labels */}
      <View style={chartStyles.xAxisRow}>
        {labelIndices.map((li) => {
          const item = data[li];
          if (!item) return null;
          const leftPx = li * (barWidth + GAP) + barWidth / 2 - 18;
          return (
            <Text
              key={li}
              style={[chartStyles.xLabel, { position: 'absolute', left: leftPx }]}
            >
              {li === 0 ? 'Hôm nay' : shortDate(item.date)}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

const chartStyles = StyleSheet.create({
  refLine: {
    position: 'absolute',
    height: 1,
    backgroundColor: '#f59e0b',
    zIndex: 2,
    opacity: 0.8,
  },
  bar: {
    borderRadius: 2,
  },
  xAxisRow: {
    position: 'relative',
    height: 18,
    marginTop: 4,
  },
  xLabel: {
    fontSize: 9,
    color: '#94a3b8',
    width: 40,
    textAlign: 'center',
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// TrendIndicator – coloured badge showing rising / falling / stable
// ─────────────────────────────────────────────────────────────────────────────
function TrendIndicator({ trend }) {
  const config = {
    rising:  { icon: '⬆', label: 'Giá đang tăng',  color: '#ef4444', bg: '#fef2f2' },
    falling: { icon: '⬇', label: 'Giá đang giảm',  color: '#16a34a', bg: '#f0fdf4' },
    stable:  { icon: '→', label: 'Giá ổn định',     color: '#1d4ed8', bg: '#eff6ff' },
  };
  const c = config[trend] || config.stable;
  return (
    <View style={[styles.trendBadge, { backgroundColor: c.bg, borderColor: c.color }]}>
      <Text style={[styles.trendIcon, { color: c.color }]}>{c.icon}</Text>
      <Text style={[styles.trendLabel, { color: c.color }]}>{c.label}</Text>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PricePredictionWidget
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {{
 *   flight:  object,
 *   visible: boolean,
 *   onClose: () => void,
 *   onBook:  () => void,
 * }} props
 */
export function PricePredictionWidget({ flight, visible, onClose, onBook }) {
  const [tracking, setTracking] = useState(false);

  const prediction = useMemo(() => {
    if (!flight) return null;

    const today        = new Date();
    const depDate      = flight.departureDate
      ? new Date(flight.departureDate)
      : new Date(flight.departureTime || today);
    const msPerDay     = 1000 * 60 * 60 * 24;
    const daysLeft     = Math.max(1, Math.round((depDate.getTime() - today.getTime()) / msPerDay));

    return predictPrice({
      fromCode:            flight.fromCode || flight.from || '',
      toCode:              flight.toCode   || flight.to   || '',
      airline:             flight.airline  || '',
      departureDate:       depDate.toISOString().split('T')[0],
      daysBeforeDeparture: daysLeft,
      classType:           flight.classType || 'economy',
      currentPrice:        flight.price     || 0,
    });
  }, [flight]);

  if (!flight || !prediction) return null;

  const { predictedPrices, trend, recommendation, confidence, bestTimeToBuy, bestPrice } = prediction;

  const confidencePct = Math.round(confidence * 100);
  const recBoxColor   = trend === 'rising' ? '#fef2f2' : trend === 'falling' ? '#f0fdf4' : '#eff6ff';
  const recBorderColor = trend === 'rising' ? '#ef4444' : trend === 'falling' ? '#16a34a' : '#1d4ed8';
  const recTextColor   = trend === 'rising' ? '#b91c1c' : trend === 'falling' ? '#15803d' : '#1e40af';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          {/* ── Header ─────────────────────────────────────────────────── */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Phân tích giá vé</Text>
            <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={10}>
              <Text style={styles.closeBtnText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {/* ── Flight summary ────────────────────────────────────────── */}
            <View style={styles.flightSummaryCard}>
              <Text style={styles.flightRoute}>
                {flight.fromCode || flight.from} → {flight.toCode || flight.to}
              </Text>
              <Text style={styles.flightMeta}>
                {flight.airline}  •  {flight.flightCode || flight.flightId}
              </Text>
              <Text style={styles.currentPriceLabel}>Giá hiện tại</Text>
              <Text style={styles.currentPriceValue}>{formatVND(flight.price)}</Text>
            </View>

            {/* ── Trend indicator ───────────────────────────────────────── */}
            <TrendIndicator trend={trend} />

            {/* ── 30-day bar chart ──────────────────────────────────────── */}
            <View style={styles.chartCard}>
              <Text style={styles.chartTitle}>Dự báo giá 30 ngày tới</Text>

              <View style={styles.chartLegend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: '#3b82f6' }]} />
                  <Text style={styles.legendText}>Giá dự báo</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: '#22c55e' }]} />
                  <Text style={styles.legendText}>Giá tốt nhất</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendLine, { backgroundColor: '#f59e0b' }]} />
                  <Text style={styles.legendText}>Giá hiện tại</Text>
                </View>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <MiniBarChart
                  data={predictedPrices}
                  currentPrice={flight.price}
                  width={Math.max(300, predictedPrices.length * 11)}
                  height={150}
                />
              </ScrollView>

              {/* Y-axis hints */}
              <View style={styles.yAxisHints}>
                <Text style={styles.yHintText}>
                  Max: {formatVND(Math.max(...predictedPrices.map((p) => p.price)))}
                </Text>
                <Text style={styles.yHintText}>
                  Min: {formatVND(Math.min(...predictedPrices.map((p) => p.price)))}
                </Text>
              </View>
            </View>

            {/* ── Recommendation box ────────────────────────────────────── */}
            <View
              style={[
                styles.recommendationBox,
                { backgroundColor: recBoxColor, borderColor: recBorderColor },
              ]}
            >
              <View style={styles.recTopRow}>
                <Text style={[styles.recTitle, { color: recTextColor }]}>
                  Khuyến nghị
                </Text>
                <View style={[styles.confidenceBadge, { borderColor: recBorderColor }]}>
                  <Text style={[styles.confidenceText, { color: recTextColor }]}>
                    Độ tin cậy {confidencePct}%
                  </Text>
                </View>
              </View>
              <Text style={[styles.recBody, { color: recTextColor }]}>
                {recommendation}
              </Text>
            </View>

            {/* ── Best time to buy ──────────────────────────────────────── */}
            <View style={styles.bestTimeCard}>
              <Text style={styles.bestTimeIcon}>🗓</Text>
              <View style={styles.bestTimeTextWrap}>
                <Text style={styles.bestTimeLabel}>Mua tốt nhất</Text>
                <Text style={styles.bestTimeValue}>
                  {bestTimeToBuy} – {formatVND(bestPrice)}
                </Text>
              </View>
            </View>

            {/* ── Tracking notice ───────────────────────────────────────── */}
            {tracking && (
              <View style={styles.trackingNotice}>
                <Text style={styles.trackingText}>
                  Đã bật theo dõi giá. Bạn sẽ nhận thông báo khi giá thay đổi.
                </Text>
              </View>
            )}
          </ScrollView>

          {/* ── Action buttons ────────────────────────────────────────────── */}
          <View style={styles.actionRow}>
            <Pressable
              style={styles.trackBtn}
              onPress={() => setTracking((v) => !v)}
            >
              <Text style={styles.trackBtnText}>
                {tracking ? 'Đang theo dõi ✓' : 'Theo dõi giá'}
              </Text>
            </Pressable>
            <Pressable style={styles.bookBtn} onPress={onBook}>
              <Text style={styles.bookBtnText}>Đặt vé ngay</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SmartSuggestionsWidget
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {{
 *   suggestions:     Array<object>,  – scored flights from getSmartSuggestions()
 *   bookingHistory:  Array<object>,  – raw history used for preference card
 *   onSelectFlight:  (flight: object) => void,
 *   onShowPrediction: (flight: object) => void,
 * }} props
 */
export function SmartSuggestionsWidget({
  suggestions = [],
  bookingHistory = [],
  onSelectFlight,
  onShowPrediction,
}) {
  const prefs = useMemo(() => analyzeUserPreferences(bookingHistory), [bookingHistory]);

  if (suggestions.length === 0) return null;

  // Maximum possible ML score (40+30+20+10 = 100)
  const MAX_SCORE = 100;

  return (
    <View style={styles.suggestionsContainer}>
      {/* ── Section header ────────────────────────────────────────────────── */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionHeaderText}>Chuyến bay đề xuất cho bạn</Text>
        <Text style={styles.sectionSubText}>Dựa trên lịch sử đặt vé của bạn</Text>
      </View>

      {/* ── Preferences card ──────────────────────────────────────────────── */}
      {prefs.totalBookings > 0 && (
        <View style={styles.prefsCard}>
          <Text style={styles.prefsTitle}>Sở thích của bạn</Text>
          <View style={styles.prefsRow}>
            <PrefChip
              icon="✈"
              label="Tuyến ưa thích"
              value={prefs.favoriteRoute.replace('-', '→') || '—'}
            />
            <PrefChip
              icon="🏢"
              label="Hãng bay"
              value={prefs.favoriteAirline || '—'}
            />
          </View>
          <View style={[styles.prefsRow, { marginTop: 8 }]}>
            <PrefChip
              icon="💰"
              label="Chi tiêu TB"
              value={prefs.avgPrice > 0 ? formatVND(prefs.avgPrice) : '—'}
            />
            <PrefChip
              icon="💺"
              label="Hạng ghế"
              value={
                prefs.preferredClass === 'business'
                  ? 'Thương gia'
                  : 'Phổ thông'
              }
            />
          </View>
        </View>
      )}

      {/* ── Suggested flight list ─────────────────────────────────────────── */}
      {suggestions.map((flight, idx) => {
        const score    = flight._mlScore || 0;
        const matchPct = Math.min(100, Math.round((score / MAX_SCORE) * 100));
        const fCode    = flight.fromCode || flight.from || '';
        const tCode    = flight.toCode   || flight.to   || '';

        return (
          <Pressable
            key={flight.id || flight.flightId || idx}
            accessibilityRole={onSelectFlight ? 'button' : undefined}
            onPress={onSelectFlight ? () => onSelectFlight(flight) : undefined}
            style={({ pressed, hovered }) => [
              styles.suggestCard,
              pressed && styles.suggestCardPressed,
              hovered && styles.suggestCardHovered,
            ]}
          >
            {/* Match badge */}
            <View style={styles.matchBadge}>
              <Text style={styles.matchBadgeText}>{matchPct}% phù hợp</Text>
            </View>

            {/* Route */}
            <View style={styles.suggestTopRow}>
              <View>
                <Text style={styles.suggestRoute}>
                  {fCode} → {tCode}
                </Text>
                <Text style={styles.suggestAirline}>{flight.airline}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.suggestPrice}>{formatVND(flight.price)}</Text>
                <Text style={styles.suggestClass}>
                  {flight.classType === 'business' ? 'Thương gia' : 'Phổ thông'}
                </Text>
              </View>
            </View>

            {/* Score breakdown bar */}
            <View style={styles.scoreBarTrack}>
              <View
                style={[
                  styles.scoreBarFill,
                  { width: `${matchPct}%` },
                ]}
              />
            </View>

            {/* Flight meta */}
            <View style={styles.suggestMetaRow}>
              <Text style={styles.suggestMeta}>
                {flight.departureTime || flight.departureDate || ''}
              </Text>
              <Text style={styles.suggestMeta}>
                {flight.flightCode || flight.flightId || ''}
              </Text>
            </View>

            {/* Action buttons */}
            <View style={styles.suggestActions}>
              {onShowPrediction && (
                <Pressable
                  style={styles.predictionBtn}
                  onPress={() => onShowPrediction(flight)}
                >
                  <Text style={styles.predictionBtnText}>Xem dự báo giá</Text>
                </Pressable>
              )}
              {onSelectFlight && (
                <Pressable
                  style={styles.selectBtn}
                  onPress={() => onSelectFlight(flight)}
                >
                  <Text style={styles.selectBtnText}>Chọn chuyến</Text>
                </Pressable>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// ─── Small helper sub-component ───────────────────────────────────────────────
function PrefChip({ icon, label, value }) {
  return (
    <View style={styles.prefChip}>
      <Text style={styles.prefChipIcon}>{icon}</Text>
      <View>
        <Text style={styles.prefChipLabel}>{label}</Text>
        <Text style={styles.prefChipValue} numberOfLines={1}>{value}</Text>
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  // ── Modal / overlay ────────────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    overflow: 'hidden',
  },

  // ── Header ─────────────────────────────────────────────────────────────────
  header: {
    backgroundColor: '#0f3460',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },

  // ── Body scroll area ───────────────────────────────────────────────────────
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 16,
    paddingBottom: 8,
    gap: 14,
  },

  // ── Flight summary ─────────────────────────────────────────────────────────
  flightSummaryCard: {
    backgroundColor: '#f0f9ff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#bae6fd',
  },
  flightRoute: {
    color: '#0f3460',
    fontSize: 20,
    fontWeight: '800',
  },
  flightMeta: {
    color: '#64748b',
    fontSize: 13,
    marginTop: 4,
  },
  currentPriceLabel: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  currentPriceValue: {
    color: '#0f3460',
    fontSize: 24,
    fontWeight: '900',
    marginTop: 2,
  },

  // ── Trend badge ────────────────────────────────────────────────────────────
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    alignSelf: 'flex-start',
  },
  trendIcon: {
    fontSize: 18,
    fontWeight: '700',
  },
  trendLabel: {
    fontSize: 15,
    fontWeight: '700',
  },

  // ── Chart card ─────────────────────────────────────────────────────────────
  chartCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  chartTitle: {
    color: '#0f3460',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
  },
  chartLegend: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLine: {
    width: 14,
    height: 2,
    borderRadius: 1,
  },
  legendText: {
    color: '#64748b',
    fontSize: 11,
  },
  yAxisHints: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  yHintText: {
    color: '#94a3b8',
    fontSize: 10,
  },

  // ── Recommendation box ─────────────────────────────────────────────────────
  recommendationBox: {
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 16,
  },
  recTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  recTitle: {
    fontSize: 14,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  confidenceBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  confidenceText: {
    fontSize: 11,
    fontWeight: '700',
  },
  recBody: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
  },

  // ── Best time to buy ───────────────────────────────────────────────────────
  bestTimeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0fdf4',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    gap: 12,
  },
  bestTimeIcon: {
    fontSize: 28,
  },
  bestTimeTextWrap: {
    flex: 1,
  },
  bestTimeLabel: {
    color: '#15803d',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  bestTimeValue: {
    color: '#166534',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },

  // ── Tracking notice ────────────────────────────────────────────────────────
  trackingNotice: {
    backgroundColor: '#eff6ff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  trackingText: {
    color: '#1e40af',
    fontSize: 13,
    lineHeight: 19,
  },

  // ── Action row ─────────────────────────────────────────────────────────────
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    backgroundColor: '#ffffff',
  },
  trackBtn: {
    flex: 1,
    borderWidth: 2,
    borderColor: '#1d4ed8',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  trackBtnText: {
    color: '#1d4ed8',
    fontSize: 14,
    fontWeight: '700',
  },
  bookBtn: {
    flex: 2,
    backgroundColor: '#1d4ed8',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  bookBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },

  // ── Smart suggestions container ────────────────────────────────────────────
  suggestionsContainer: {
    gap: 12,
  },

  // ── Section header ─────────────────────────────────────────────────────────
  sectionHeader: {
    backgroundColor: '#0f3460',
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  sectionHeaderText: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '800',
  },
  sectionSubText: {
    color: '#93c5fd',
    fontSize: 12,
    marginTop: 4,
  },

  // ── Preferences card ───────────────────────────────────────────────────────
  prefsCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#0f3460',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  prefsTitle: {
    color: '#0f3460',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 12,
  },
  prefsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  prefChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f1f5f9',
    borderRadius: 12,
    padding: 10,
  },
  prefChipIcon: {
    fontSize: 20,
  },
  prefChipLabel: {
    color: '#64748b',
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  prefChipValue: {
    color: '#0f3460',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 1,
  },

  // ── Suggested flight card ──────────────────────────────────────────────────
  suggestCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#0f3460',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    zIndex: 10,
  },
  suggestCardPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
  suggestCardHovered: {
    borderColor: '#93c5fd',
  },
  matchBadge: {
    alignSelf: 'flex-end',
    backgroundColor: '#1d4ed8',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 8,
  },
  matchBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  suggestTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  suggestRoute: {
    color: '#0f3460',
    fontSize: 18,
    fontWeight: '800',
  },
  suggestAirline: {
    color: '#64748b',
    fontSize: 13,
    marginTop: 3,
  },
  suggestPrice: {
    color: '#1d4ed8',
    fontSize: 18,
    fontWeight: '900',
  },
  suggestClass: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 3,
    textAlign: 'right',
  },
  scoreBarTrack: {
    height: 4,
    backgroundColor: '#e2e8f0',
    borderRadius: 2,
    marginTop: 12,
    overflow: 'hidden',
  },
  scoreBarFill: {
    height: 4,
    backgroundColor: '#1d4ed8',
    borderRadius: 2,
  },
  suggestMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  suggestMeta: {
    color: '#94a3b8',
    fontSize: 12,
  },
  suggestActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    zIndex: 20,
  },
  predictionBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: '#1d4ed8',
    borderRadius: 12,
    alignItems: 'center',
    paddingVertical: 10,
    zIndex: 20,
  },
  predictionBtnText: {
    color: '#1d4ed8',
    fontSize: 13,
    fontWeight: '700',
  },
  selectBtn: {
    flex: 1,
    backgroundColor: '#1d4ed8',
    borderRadius: 12,
    alignItems: 'center',
    paddingVertical: 10,
  },
  selectBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// Exports
// ─────────────────────────────────────────────────────────────────────────────
export default PricePredictionWidget;
