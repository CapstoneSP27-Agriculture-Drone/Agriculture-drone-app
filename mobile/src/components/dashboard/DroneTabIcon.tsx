import Svg, { Path } from 'react-native-svg';

export interface DroneTabIconProps {
  size?: number;
  color?: string;
}

/** Quadcopter drone outline icon matching the 4-rotor tab bar glyph (24x24 viewBox). */
export function DroneTabIcon({ size = 24, color = '#475569' }: DroneTabIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      {/* Four open 3/4 rotor guards */}
      <Path
        d="M6.12 10.08A3.6 3.6 0 1 1 10.08 6.12"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M13.92 6.12A3.6 3.6 0 1 1 17.88 10.08"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M17.88 13.92A3.6 3.6 0 1 1 13.92 17.88"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M10.08 17.88A3.6 3.6 0 1 1 6.12 13.92"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />

      {/* Four diagonal rotor arms */}
      <Path
        d="M6.6 6.6L10.1 10.1M17.4 6.6L13.9 10.1M17.4 17.4L13.9 13.9M6.6 17.4L10.1 13.9"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}
