import { StyleSheet, View } from 'react-native';

import { StatisticItem, type StatisticItemProps } from './StatisticItem';

export type DroneStatisticEntry = Pick<StatisticItemProps, 'value' | 'unit' | 'label'> & {
  id: string;
};

export interface DroneStatisticsProps {
  /** Three equally distributed statistic placeholders. */
  items?: readonly [DroneStatisticEntry, DroneStatisticEntry, DroneStatisticEntry];
}

export const DEFAULT_DRONE_STATISTICS: readonly [
  DroneStatisticEntry,
  DroneStatisticEntry,
  DroneStatisticEntry,
] = [
  { id: 'completed-area', value: '--', unit: 'ha', label: 'Completed Area' },
  { id: 'flight-hours', value: '--', unit: 'h', label: 'Flight Hours' },
  { id: 'total-flights', value: '--', label: 'Total Flights' },
];

export function DroneStatistics({ items = DEFAULT_DRONE_STATISTICS }: DroneStatisticsProps) {
  return (
    <View style={styles.row}>
      {items.map((item) => (
        <StatisticItem
          key={item.id}
          value={item.value}
          unit={item.unit}
          label={item.label}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
});
