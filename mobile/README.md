# AgriDrone Mobile

Ứng dụng di động **AgriDrone** dành cho Nông dân/Khách hàng & Phi công (đặt lịch bay phun thuốc/rải hạt, theo dõi chuyến bay realtime, định vị GPS và nhận thông báo).

## Tech Stack (v1.2M)
- **Core:** React Native + Expo SDK 58 + TypeScript (Node 22 / npm)
- **Build:** EAS Development Build (`expo-dev-client`)
- **Navigation:** Expo Router (`src/app/`)
- **UI:** React Native Paper
- **API & Cache:** TanStack Query + Axios
- **State & Form:** Zustand + React Hook Form + Zod
- **Auth & Storage:** Supabase Auth + `expo-secure-store`
- **Realtime & GPS:** `@stomp/stompjs`, `expo-location`, `expo-task-manager`, `expo-notifications`

## Khởi chạy nhanh
```bash
cp .env.example .env
npm install --legacy-peer-deps
npx tsc --noEmit
npm start
```
