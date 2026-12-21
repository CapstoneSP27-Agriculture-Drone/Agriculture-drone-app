import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

interface WeatherStatusIconProps {
  isRaining: boolean;
  size?: number;
}

/**
 * Dynamic SVG weather icon for AgriDrone headers:
 * - isRaining = false: golden sun (#FDE047 -> #F59E0B) peeking top-right behind a smooth white cloud.
 * - isRaining = true : soft gray cloud (#CBD5E1 -> #94A3B8) with 3 slanted blue rain streaks (#38BDF8).
 */
export function WeatherStatusIcon({ isRaining, size = 64 }: WeatherStatusIconProps) {
  if (isRaining) {
    return (
      <Svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        accessibilityLabel="Thời tiết có mưa"
      >
        <Defs>
          <LinearGradient id="rainCloudGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#E2E8F0" />
            <Stop offset="0.45" stopColor="#CBD5E1" />
            <Stop offset="1" stopColor="#94A3B8" />
          </LinearGradient>
        </Defs>

        {/* Soft gray rain cloud */}
        <Path
          d="M19.5 41H46.5C52.299 41 57 36.418 57 30.767C57 25.495 52.91 21.145 47.624 20.594C45.927 14.487 40.256 10 33.5 10C25.928 10 19.723 15.636 18.923 22.87C13.903 23.437 10 27.59 10 32.633C10 37.254 14.253 41 19.5 41Z"
          fill="url(#rainCloudGrad)"
        />

        {/* 3 slanted blue rain streaks */}
        <Line
          x1="23"
          y1="46"
          x2="19.5"
          y2="55"
          stroke="#38BDF8"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <Line
          x1="34"
          y1="46"
          x2="30.5"
          y2="55"
          stroke="#38BDF8"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <Line
          x1="45"
          y1="46"
          x2="41.5"
          y2="55"
          stroke="#38BDF8"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </Svg>
    );
  }

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      accessibilityLabel="Thời tiết không mưa"
    >
      <Defs>
        <LinearGradient id="sunGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FDE047" />
          <Stop offset="1" stopColor="#F59E0B" />
        </LinearGradient>
        <LinearGradient id="sunnyCloudGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#E2E8F0" />
        </LinearGradient>
      </Defs>

      {/* Golden sun peeking out top-right behind the cloud */}
      <Circle cx="43" cy="21" r="12" fill="url(#sunGrad)" />

      {/* Smooth white cloud in front */}
      <Path
        d="M17.5 48H45.5C51.299 48 56 43.418 56 37.767C56 32.495 51.91 28.145 46.624 27.594C44.927 21.487 39.256 17 32.5 17C24.928 17 18.723 22.636 17.923 29.87C12.903 30.437 9 34.59 9 39.633C9 44.254 12.806 48 17.5 48Z"
        fill="url(#sunnyCloudGrad)"
      />
    </Svg>
  );
}
