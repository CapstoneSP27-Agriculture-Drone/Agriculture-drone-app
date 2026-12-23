import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Typography } from '../constants/typography';
import { WeatherSummaryHeader } from '../features/weather/components/WeatherSummaryHeader';
import { useWeatherLocation } from '../features/weather/useWeatherLocation';
import {
  formatPrecipitation,
  formatTableTemp,
  formatWindSpeed,
} from '../features/weather/weatherService';

const HIGHLIGHT_PILL_BG = '#0F766E';
const HIGHLIGHT_VALUE_COLOR = '#0F766E';
const LABEL_COL_WIDTH = 96;
const DATA_COL_WIDTH = 92;

export default function WeatherDetailScreen() {
  const router = useRouter();
  const {
    data,
    isLoading,
    isRefreshing,
    permissionState,
    error,
    refresh,
    openLocationSettings,
  } = useWeatherLocation();

  return (
    <LinearGradient
      colors={['#4FA8E8', '#5BB2EE', '#78C2F4']}
      locations={[0, 0.45, 1]}
      style={styles.root}
    >
      <StatusBar style="light" />

      {/* Subtle decorative cloud shapes */}
      <View style={styles.cloudTopRight} pointerEvents="none" />
      <View style={styles.cloudMidLeft} pointerEvents="none" />

      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Custom Header */}
        <View style={styles.headerBar}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            style={({ pressed }) => [
              styles.backButton,
              pressed ? styles.pressed : null,
            ]}
          >
            <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headerTitle}>Thời tiết</Text>
          <View style={styles.headerRightSpacer} />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                void refresh({ force: true, silent: false });
              }}
              tintColor="#FFFFFF"
              colors={['#0F766E']}
            />
          }
        >
          {/* Current Weather Summary */}
          <View style={styles.summaryWrap}>
            <WeatherSummaryHeader
              data={data}
              isLoading={isLoading}
              permissionState={permissionState}
              error={error}
              variant="dark"
              showChevron={false}
              onRetry={() => {
                void refresh({ force: true, silent: false });
              }}
              onOpenSettings={() => {
                void openLocationSettings();
              }}
            />
          </View>

          {/* Card 1: Hourly Forecast */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Dự báo hàng giờ</Text>

            {isLoading && !data ? (
              <View style={styles.cardPlaceholder}>
                <ActivityIndicator size="small" color="#0F766E" />
                <Text style={styles.cardPlaceholderText}>Đang tải dự báo hàng giờ...</Text>
              </View>
            ) : data && data.hourly.length > 0 ? (
              <View style={styles.tableWrap}>
                {/* Fixed left labels */}
                <View style={styles.labelColumn}>
                  <View style={styles.headerCell} />
                  <View style={styles.rowCell}>
                    <Text style={styles.rowLabel}>Nhiệt độ</Text>
                  </View>
                  <View style={styles.rowCell}>
                    <Text style={styles.rowLabel}>Lượng mưa</Text>
                  </View>
                  <View style={styles.rowCell}>
                    <Text style={styles.rowLabel}>Tốc độ gió</Text>
                  </View>
                </View>

                {/* Horizontal scrollable 24h columns */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.dataRowContainer}
                >
                  {data.hourly.map((item, idx) => {
                    const isFirst = idx === 0;
                    const valueStyle = [
                      styles.cellValue,
                      isFirst ? styles.highlightValue : null,
                    ];
                    return (
                      <View key={item.time} style={styles.dataColumn}>
                        <View style={styles.headerCell}>
                          <View style={isFirst ? styles.highlightPill : styles.normalPill}>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.colHeaderText,
                                isFirst ? styles.highlightPillText : null,
                              ]}
                            >
                              {item.hourLabel}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.rowCell}>
                          <Text numberOfLines={1} style={valueStyle}>
                            {formatTableTemp(item.temperatureC)}
                          </Text>
                        </View>
                        <View style={styles.rowCell}>
                          <Text numberOfLines={1} style={valueStyle}>
                            {formatPrecipitation(item.precipitationMm)}
                          </Text>
                        </View>
                        <View style={styles.rowCell}>
                          <Text numberOfLines={1} style={valueStyle}>
                            {formatWindSpeed(item.windSpeedMs)}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            ) : (
              <View style={styles.cardPlaceholder}>
                <Text style={styles.cardPlaceholderText}>Chưa có dữ liệu dự báo hàng giờ</Text>
              </View>
            )}
          </View>

          {/* Card 2: 7-Day Forecast */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Dự báo 7 ngày</Text>

            {isLoading && !data ? (
              <View style={styles.cardPlaceholder}>
                <ActivityIndicator size="small" color="#0F766E" />
                <Text style={styles.cardPlaceholderText}>Đang tải dự báo 7 ngày...</Text>
              </View>
            ) : data && data.daily.length > 0 ? (
              <View style={styles.tableWrap}>
                {/* Fixed left labels */}
                <View style={styles.labelColumn}>
                  <View style={styles.headerCell} />
                  <View style={styles.rowCell}>
                    <Text style={styles.rowLabel}>Cao</Text>
                  </View>
                  <View style={styles.rowCell}>
                    <Text style={styles.rowLabel}>Thấp</Text>
                  </View>
                  <View style={styles.rowCell}>
                    <Text style={styles.rowLabel}>Lượng mưa</Text>
                  </View>
                </View>

                {/* Horizontal scrollable 7-day columns */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.dataRowContainer}
                >
                  {data.daily.map((item, idx) => {
                    const isFirst = idx === 0;
                    const valueStyle = [
                      styles.cellValue,
                      isFirst ? styles.highlightValue : null,
                    ];
                    return (
                      <View key={item.date} style={styles.dataColumn}>
                        <View style={styles.headerCell}>
                          <View style={isFirst ? styles.highlightPill : styles.normalPill}>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.colHeaderText,
                                isFirst ? styles.highlightPillText : null,
                              ]}
                            >
                              {item.dayLabel}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.rowCell}>
                          <Text numberOfLines={1} style={valueStyle}>
                            {formatTableTemp(item.tempMaxC)}
                          </Text>
                        </View>
                        <View style={styles.rowCell}>
                          <Text numberOfLines={1} style={valueStyle}>
                            {formatTableTemp(item.tempMinC)}
                          </Text>
                        </View>
                        <View style={styles.rowCell}>
                          <Text numberOfLines={1} style={valueStyle}>
                            {formatPrecipitation(item.precipitationSumMm)}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            ) : (
              <View style={styles.cardPlaceholder}>
                <Text style={styles.cardPlaceholderText}>Chưa có dữ liệu dự báo 7 ngày</Text>
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  cloudTopRight: {
    position: 'absolute',
    top: -30,
    right: -40,
    width: 220,
    height: 140,
    borderRadius: 90,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  cloudMidLeft: {
    position: 'absolute',
    top: 150,
    left: -60,
    width: 190,
    height: 110,
    borderRadius: 70,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    height: 48,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...Typography.sectionTitle,
    fontSize: 15,
    lineHeight: 20,
    color: '#FFFFFF',
  },
  headerRightSpacer: {
    width: 44,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 28,
    gap: 16,
  },
  summaryWrap: {
    paddingHorizontal: 4,
    paddingBottom: 6,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 14,
    shadowColor: '#0F172A',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  cardTitle: {
    ...Typography.forecastCardTitle,
    color: '#111827',
    marginBottom: 14,
  },
  cardPlaceholder: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 24,
  },
  cardPlaceholderText: {
    fontSize: 13,
    color: '#6B7280',
  },
  tableWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  labelColumn: {
    width: LABEL_COL_WIDTH,
    paddingRight: 8,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: '#E5E7EB',
  },
  dataRowContainer: {
    paddingLeft: 4,
  },
  dataColumn: {
    width: DATA_COL_WIDTH,
    alignItems: 'center',
  },
  headerCell: {
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  rowCell: {
    height: 36,
    justifyContent: 'center',
  },
  rowLabel: {
    ...Typography.forecastTableLabel,
    color: '#6B7280',
  },
  highlightPill: {
    backgroundColor: HIGHLIGHT_PILL_BG,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  normalPill: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  colHeaderText: {
    ...Typography.forecastTableValue,
    color: '#4B5563',
  },
  highlightPillText: {
    ...Typography.forecastTableValue,
    color: '#FFFFFF',
  },
  cellValue: {
    ...Typography.forecastTableValue,
    color: '#1F2937',
    textAlign: 'center',
  },
  highlightValue: {
    ...Typography.forecastTableValue,
    color: HIGHLIGHT_VALUE_COLOR,
  },
  pressed: {
    opacity: 0.72,
  },
});
