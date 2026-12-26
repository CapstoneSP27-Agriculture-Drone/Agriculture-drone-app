---
name: rn-conventions
description: Use when creating or modifying any code under mobile/ (screens, components, navigation, auth, state, hooks, API client, styling). Defines AgriDrone-specific React Native / Expo conventions.
---

# React Native Conventions (AgriDrone Mobile)

Repo-specific rules for `mobile/` (Expo SDK 58, React Native 0.88, React 19, Expo Router, TypeScript strict). General React Native performance rules live in `react-native-skills`; do not duplicate them here.

## Folder Structure

```text
mobile/src/
  api/          # Axios client (client.ts) + typed API modules (user.ts, partner.ts)
  app/          # Expo Router file-based routes
    _layout.tsx # Root providers (PaperProvider, QueryClientProvider, AuthProvider, WeatherLocationProvider, Toast)
    index.tsx   # Entry redirect based on AuthProvider session
    (auth)/     # login.tsx, verify-otp.tsx
    (tabs)/     # index.tsx (Dữ liệu), drones.tsx (Máy bay), map.tsx (Ruộng), bookings.tsx (Thiết bị), profile.tsx (Hồ sơ)
    kyc.tsx     # CCCD KYC verification screen
    weather.tsx # Detailed weather forecast screen
    partner/    # flight-profile.tsx, drone-form.tsx
  components/   # Shared reusable UI (DatePickerField.tsx, ImagePreviewModal.tsx, dashboard/*)
  constants/    # theme.ts (AgriColors), typography.ts (FontFamilies, Typography), layout.ts
  features/     # Feature-scoped logic & components (auth/, profile/, partner/, weather/)
  lib/          # Third-party clients (supabase.ts)
  ui/           # Design tokens & lightweight UI primitives (tokens.ts, states.tsx, Tap.tsx)
```

## Navigation & Auth Guard

- **Expo Router** file-based routing under `mobile/src/app/`.
- `AuthProvider` (`mobile/src/features/auth/AuthProvider.tsx`) wraps the root app, listens to `supabase.auth.onAuthStateChange`, and enforces the Auth Guard:
  - Unauthenticated users outside `(auth)` are redirected to `/(auth)/login`.
  - Authenticated users inside `(auth)` are redirected to `/(tabs)`.
- `signOut()` clears Supabase session, clears TanStack Query cache (`queryClient.clear()`), and redirects to `/(auth)/login`.
- Hide default tab headers (`headerShown: false`) on screens with custom edge-to-edge headers (`index`, `drones`, `profile`).

## Authentication & User Display Conventions

- **Passwordless Email OTP via Supabase Auth:**
  - `src/lib/supabase.ts` uses `@react-native-async-storage/async-storage` (`autoRefreshToken: true`, `persistSession: true`, `detectSessionInUrl: false`) with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
  - `(auth)/login.tsx` calls `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })` and routes to `/(auth)/verify-otp` with `{ email }`.
  - `(auth)/verify-otp.tsx` verifies 6-digit OTP via `supabase.auth.verifyOtp({ email, token, type: 'email' })` with a 60-second resend cooldown (`OTP_RESEND_COOLDOWN_SECONDS = 60`).
  - Map Supabase auth errors to Vietnamese via `mapSupabaseAuthError()` in `src/features/auth/schema.ts`.
- **3-tier display name fallback** (`resolveDisplayName(me, user)` in `src/features/profile/profileHelpers.ts`):
  1. `me.fullName` from Backend `GET /api/v1/users/me`.
  2. `user.user_metadata.full_name` or `user.user_metadata.name` (Supabase OAuth/metadata).
  3. Email prefix before `@` (e.g., `nguyenvana@gmail.com` -> `nguyenvana`).
  4. Default `"Người dùng AgriDrone"`.

## API Calls, State & Forms

- **Axios client (`src/api/client.ts`):** Always use `apiClient` (never raw `axios`/`fetch` for backend calls). It automatically attaches `Authorization: Bearer <token>`, proactively refreshes expiring sessions (30s buffer), retries once on `401`, and deletes `Content-Type` when sending `FormData`.
- **Server state:** Use TanStack Query (`useQuery` / `useMutation`) with consistent query keys (`['user-me']`, `['partner-me']`, `['partner-drones']`). Update or invalidate affected keys on mutation success.
- **Forms:** Use `react-hook-form` + `zod` (`zodResolver`) with schemas in `src/features/<feature>/schema(s).ts`. Show user-facing API errors via `Toast.show` and `extractApiErrorMessage()`.
- **Image uploads:** Use helpers in `src/features/partner/imagePickerUpload.ts` (`pickAndUploadKycDocument`, `pickAndUploadPublicPhoto`) which upload via Base64 JSON fallback to avoid Expo Go `FormData` networking bugs.

## UI & Business Form Conventions

- **UI Kit & Typography:** Use `react-native-paper`, `@expo/vector-icons` (`Ionicons`), `expo-linear-gradient`, `react-native-safe-area-context`, and `FontFamilies` / `Typography` tokens from `src/constants/typography.ts` (`Roboto_400Regular`, `Roboto_700Bold`, `RobotoCondensed_*`).
  - **Android font rule:** Never combine `fontWeight` with an explicit `fontFamily` (e.g., `Roboto_700Bold`).
- **Profile screen (`(tabs)/profile.tsx`):** Minimalist light style (`#F6F7F9` background, soft pastel mint-to-cream top gradient, white `borderRadius: 16` cards, role label `Nông dân` / `Đối tác bay`, 3-column stats row, `EditNameModal` calling `PATCH /users/me`, KYC & Partner status cards, utilities card, sign-out card).
- **Mandatory KYC & Partner form rules:**
  - **Partner registration KYC gate:** Block opening `/partner/flight-profile` (both at Profile tap and inside `flight-profile.tsx` mount guard) when `me?.kycStatus !== 'APPROVED'`, showing Toast: `"Hãy vui lòng xác minh danh tính trước khi trở thành đối tác nhé!"`.
  - **Existing record submit button:** When a user already has a KYC record (`kycStatus !== 'UNSUBMITTED'`) or Partner profile (`registered === true`) — regardless of `PENDING`, `APPROVED`, or `REJECTED` — prefill the form, keep submit enabled, and set the submit button label to **`"Cập nhật"`**.
  - **Date fields:** Never use free-text `TextInput` for dates. Always use `DatePickerField` (`src/components/DatePickerField.tsx` backed by `@react-native-community/datetimepicker`), displaying `DD/MM/YYYY` in UI while keeping `YYYY-MM-DD` in form/API state (Android native dialog; iOS modal spinner with *Hủy / Xong*).
  - **Uploaded image preview:** Always render a compact thumbnail below each upload box and open `ImagePreviewModal` (`src/components/ImagePreviewModal.tsx`) on tap. For private KYC/license `storageKey`s, save `localUri` via `saveKycPreviewUri()` and resolve previews via `resolveKycPreviewUri()` (local cache -> `GET /uploads/kyc/signed-url` fallback).

## Verification & Do Not

- **Verification:** Always run `npx tsc --noEmit` inside `mobile/` and confirm **0 TypeScript errors** before finishing.
- **Do not** prepend `API_URL` to image URLs returned by Backend — Supabase Storage URLs (`avatarUrl`, `imageUrl`, Signed URLs) are already full `https://...` URLs.
- **Do not** use `StyleSheet.absoluteFillObject` (removed in RN 0.88) or pass `translucent`/`backgroundColor` props to `expo-status-bar` v58.
- **Do not** pass `TextInput` ref typed as `useRef<TextInput>(null)` directly in RN 0.88 / React 19; use `useRef<ComponentRef<typeof TextInput>>(null)`.
- **Do not** pass async functions directly to `onPress` / `onSubmitEditing` where `void` is expected; wrap as `() => { void fn(); }`.
