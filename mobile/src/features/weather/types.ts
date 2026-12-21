export interface LocationAddress {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  source: 'expo' | 'nominatim' | 'coordinates';
}

export interface CurrentWeather {
  time: string;
  temperatureC: number;
  precipitationMm: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  weatherCode: number;
  isDay: boolean;
}

export interface HourlyForecastItem {
  time: string;
  hourLabel: string;
  temperatureC: number;
  precipitationMm: number;
  windSpeedMs: number;
  weatherCode: number;
}

export interface DailyForecastItem {
  date: string;
  dayLabel: string;
  tempMaxC: number;
  tempMinC: number;
  precipitationSumMm: number;
  weatherCode: number;
}

export interface WeatherSnapshot {
  location: LocationAddress;
  current: CurrentWeather;
  hourly: HourlyForecastItem[];
  daily: DailyForecastItem[];
  fetchedAt: number;
}

export type WeatherPermissionState =
  | 'undetermined'
  | 'granted'
  | 'denied'
  | 'denied_forever';
