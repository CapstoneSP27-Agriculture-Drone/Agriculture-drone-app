import type {
  CurrentWeather,
  DailyForecastItem,
  HourlyForecastItem,
  LocationAddress,
  WeatherSnapshot,
} from './types';

const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const FETCH_TIMEOUT_MS = 10_000;
const VIETNAMESE_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

interface OpenMeteoResponse {
  current?: {
    time: string;
    temperature_2m: number;
    precipitation: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
    weather_code: number;
    is_day: number;
  };
  hourly?: {
    time: string[];
    temperature_2m: number[];
    precipitation: number[];
    wind_speed_10m: number[];
    weather_code: number[];
  };
  daily?: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    weather_code: number[];
  };
}

export function formatPrecipitation(mm: number): string {
  if (!Number.isFinite(mm) || mm < 0.1) {
    return 'Không mưa';
  }
  return `${mm.toFixed(1)} mm`;
}

export function formatWindSpeed(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  return `${safe.toFixed(1)} m/s`;
}

export function formatTableTemp(tempC: number): string {
  return `${Math.round(tempC)} °C`;
}

function extractHourLabel(isoLocalTime: string): string {
  const timePart = isoLocalTime.split('T')[1];
  return timePart ? timePart.slice(0, 5) : isoLocalTime;
}

function weekdayLabelFromIsoDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  // Use UTC midnight to avoid local timezone day-shift when computing weekday
  const dayIndex = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return VIETNAMESE_WEEKDAYS[dayIndex] ?? isoDate;
}

function buildHourlyItems(
  currentTime: string,
  hourly?: OpenMeteoResponse['hourly'],
): HourlyForecastItem[] {
  if (!hourly || !hourly.time.length) return [];

  // Open-Meteo returns local ISO strings (e.g. "2026-12-21T21:07" and "2026-12-21T22:00").
  // Lexicographical comparison works reliably for same-timezone YYYY-MM-DDTHH:MM strings.
  const currentPrefix = currentTime.slice(0, 16);
  let startIndex = hourly.time.findIndex((t) => t.slice(0, 16) > currentPrefix);
  if (startIndex < 0) startIndex = 0;

  const endIndex = Math.min(startIndex + 24, hourly.time.length);
  const items: HourlyForecastItem[] = [];
  for (let i = startIndex; i < endIndex; i++) {
    items.push({
      time: hourly.time[i],
      hourLabel: extractHourLabel(hourly.time[i]),
      temperatureC: Math.round(hourly.temperature_2m[i] ?? 0),
      precipitationMm: hourly.precipitation[i] ?? 0,
      windSpeedMs: hourly.wind_speed_10m[i] ?? 0,
      weatherCode: hourly.weather_code[i] ?? 0,
    });
  }
  return items;
}

function buildDailyItems(daily?: OpenMeteoResponse['daily']): DailyForecastItem[] {
  if (!daily || daily.time.length <= 1) return [];

  // Skip index 0 (today); take next 7 days starting tomorrow
  const sliceEnd = Math.min(daily.time.length, 8);
  const items: DailyForecastItem[] = [];
  for (let i = 1; i < sliceEnd; i++) {
    const date = daily.time[i];
    items.push({
      date,
      dayLabel: i === 1 ? 'Ngày mai' : weekdayLabelFromIsoDate(date),
      tempMaxC: Math.round(daily.temperature_2m_max[i] ?? 0),
      tempMinC: Math.round(daily.temperature_2m_min[i] ?? 0),
      precipitationSumMm: daily.precipitation_sum[i] ?? 0,
      weatherCode: daily.weather_code[i] ?? 0,
    });
  }
  return items;
}

export async function fetchWeatherForecast(location: LocationAddress): Promise<WeatherSnapshot> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: 'temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,weather_code,is_day',
    hourly: 'temperature_2m,precipitation,wind_speed_10m,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code',
    wind_speed_unit: 'ms',
    timezone: 'auto',
    forecast_days: '8',
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(`${OPEN_METEO_ENDPOINT}?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }

    const payload = (await response.json()) as OpenMeteoResponse;
    if (!payload.current) {
      throw new Error('Thiếu dữ liệu thời tiết hiện tại từ Open-Meteo');
    }

    const current: CurrentWeather = {
      time: payload.current.time,
      temperatureC: Math.round(payload.current.temperature_2m),
      precipitationMm: payload.current.precipitation ?? 0,
      windSpeedMs: payload.current.wind_speed_10m ?? 0,
      windDirectionDeg: payload.current.wind_direction_10m ?? 0,
      weatherCode: payload.current.weather_code ?? 0,
      isDay: payload.current.is_day === 1,
    };

    return {
      location,
      current,
      hourly: buildHourlyItems(current.time, payload.hourly),
      daily: buildDailyItems(payload.daily),
      fetchedAt: Date.now(),
    };
  } finally {
    clearTimeout(timer);
  }
}
