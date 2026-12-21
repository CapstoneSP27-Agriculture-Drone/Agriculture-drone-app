import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  DashboardHeader,
  DashboardNavigationCard,
  DroneImageContainer,
  DroneInfoHeader,
  DroneStatistics,
  type DashboardIconName,
} from '../../components/dashboard';

interface NavigationPlaceholderItem {
  id: string;
  iconName: DashboardIconName;
  title: string;
  description: string;
}

const NAVIGATION_CARDS: readonly NavigationPlaceholderItem[] = [
  {
    id: 'device-information',
    iconName: 'hardware-chip-outline',
    title: 'Device Information',
    description: 'Hardware specifications and firmware placeholder',
  },
  {
    id: 'flight-history',
    iconName: 'time-outline',
    title: 'Flight History',
    description: 'Past missions and flight records placeholder',
  },
  {
    id: 'battery-information',
    iconName: 'battery-charging-outline',
    title: 'Battery Information',
    description: 'Battery health and cycle status placeholder',
  },
  {
    id: 'maintenance',
    iconName: 'construct-outline',
    title: 'Maintenance',
    description: 'Inspection checklist and service logs placeholder',
  },
  {
    id: 'faqs-tutorials',
    iconName: 'help-circle-outline',
    title: 'FAQs and Tutorials',
    description: 'User guides and troubleshooting placeholder',
  },
];

export default function DronesTab() {
  const { width } = useWindowDimensions();
  const horizontalPadding = width <= 375 ? 16 : width < 410 ? 18 : 20;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: horizontalPadding }]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.container}>
          {/* Section A: Header */}
          <DashboardHeader />

          {/* Section B: Drone information header */}
          <View style={styles.section}>
            <DroneInfoHeader />
          </View>

          {/* Section C: Main drone image container */}
          <View style={styles.section}>
            <DroneImageContainer />
          </View>

          {/* Section D: Drone statistics */}
          <View style={styles.section}>
            <DroneStatistics />
          </View>

          {/* Section E: Additional information cards */}
          <View style={styles.navigationList}>
            {NAVIGATION_CARDS.map((card) => (
              <DashboardNavigationCard
                key={card.id}
                iconName={card.iconName}
                title={card.title}
                description={card.description}
              />
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F6F8',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 28,
  },
  container: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
  },
  section: {
    marginTop: 12,
  },
  navigationList: {
    marginTop: 18,
    gap: 10,
  },
});
