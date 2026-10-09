import { useWindowDimensions, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getResponsiveLayout } from '../constants/layout';

/** Recomputes on window, safe-area and accessibility text-size changes. */
export function useResponsiveLayout() {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const layout = getResponsiveLayout({ ...window, insets });
  const contentStyle: ViewStyle = {
    width: layout.contentWidth,
    alignSelf: 'center',
  };
  const paddedContentStyle: ViewStyle = {
    ...contentStyle,
    paddingHorizontal: layout.gutter,
    paddingBottom: layout.bottomSpace,
  };

  return { ...layout, insets, contentStyle, paddedContentStyle };
}
