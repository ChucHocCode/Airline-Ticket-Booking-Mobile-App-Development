import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

// Simple, dependency-free bar chart component tailored to the screenshot.
// Props:
// - title: string
// - color: string (bar color)
// - prices: number[] (values for each day)
// - labels: string[] (short labels under each bar)
// - currentPrice: number
// - trend: 'up' | 'down' | 'flat'
export default function PriceBarChart({ title, color = '#1d4ed8', prices = [], labels = [], currentPrice, trend = 'flat' }) {
  const max = Math.max(...prices, 1);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text style={styles.title}>{title}</Text>
        </View>
        <View style={styles.rightInfo}>
          <Text style={styles.trendText}>{trend === 'up' ? '↑ Tăng' : trend === 'down' ? '↓ Giảm' : ''}</Text>
        </View>
      </View>

      <Text style={styles.currentPrice}>{currentPrice != null ? `${new Intl.NumberFormat('vi-VN').format(currentPrice)} đ` : ''}</Text>

      <View style={styles.chartRow}>
        <View style={styles.barsRow}>
          {prices.map((v, i) => {
            const height = Math.round((v / max) * 80) + 6; // px height
            return (
              <View key={i} style={styles.barCol}>
                <View style={[styles.bar, { height, backgroundColor: color }]} />
                <Text numberOfLines={1} style={styles.barLabel}>{labels[i] || ''}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <Text style={styles.hint}>Nên đặt vé ngay hôm nay!</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginVertical: 8,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 3,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titleWrap: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  title: { fontSize: 16, fontWeight: '700', color: '#16365f' },
  rightInfo: { alignItems: 'flex-end' },
  trendText: { color: '#dc2626', fontWeight: '700' },
  currentPrice: { marginTop: 6, fontSize: 14, color: '#315d97', fontWeight: '700' },
  chartRow: { marginTop: 8 },
  barsRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  barCol: { alignItems: 'center', width: 28, marginHorizontal: 6 },
  bar: { width: 22, borderRadius: 4 },
  barLabel: { marginTop: 6, fontSize: 10, color: '#8b98ab' },
  hint: { marginTop: 10, color: '#6b7d94', fontSize: 13 },
});
