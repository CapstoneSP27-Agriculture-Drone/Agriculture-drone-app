---
name: rn-conventions
description: Use when creating or modifying any code under mobile/ (screens, components, navigation, auth, state, hooks, API client, styling, feedback). Defines AgriDrone-specific React Native / Expo conventions.
---

# React Native Conventions (AgriDrone Mobile)

Repo-specific rules for `mobile/` (Expo SDK 58, React Native 0.88, React 19, Expo Router, TypeScript strict). General performance rules live in `react-native-skills`; do not duplicate them here.

## Folder Structure & Navigation

- **Expo Router** routes live in `mobile/src/app/` (`(auth)/`, `(tabs)/`, `kyc.tsx`, `weather.tsx`, `profile-edit.tsx`, `partner/*`, `garden/*`).
- Shared reusable UI lives in `mobile/src/components/` and `mobile/src/ui/`; feature modules live in `mobile/src/features/<feature>/`; API modules live in `mobile/src/api/`.
- `AuthProvider` (`src/features/auth/AuthProvider.tsx`) wraps the root app, manages Supabase Email OTP sessions via `AsyncStorage`, redirects unauthenticated users to `/(auth)/login`, and blocks `ADMIN` accounts on mobile.
- Hide default tab headers (`headerShown: false`) on custom edge-to-edge header screens (`index`, `drones`, `map`, `profile`).

## API Calls, State & Auth

- Always call Backend via `apiClient` (`src/api/client.ts`): auto-attaches Supabase Bearer JWT, proactively refreshes within 30s of expiry, retries once on `401`, and strips `Content-Type` for `FormData`.
- Use TanStack Query (`useQuery` / `useMutation`) with consistent keys (`['user-me']`, `['partner-me']`, `['partner-drone', id]`), React Hook Form + Zod (`zodResolver`), and `extractApiErrorMessage()` (matching Backend `ApiError.fieldErrors: Record<string, string>`).
- **3-tier display name fallback** (`resolveDisplayName` in `src/features/profile/profileHelpers.ts`): `me.fullName` -> Supabase `user_metadata` -> email prefix before `@` -> `"Người dùng AgriDrone"`.

## Feedback System: Toast & Confirmation Bottom Sheet (Mandatory)

Never use native `Alert.alert(...)` or `react-native-toast-message`. Always use the sunlit high-contrast global providers mounted in `src/app/_layout.tsx` (`src/ui/feedback`):
- **Design rules:** Pure white `#FFFFFF` surface, `#111827` title, `#374151` body, `#E5E7EB` border (no glassmorphism). Semantic colors: `success` `#16A34A`/`#DCFCE7`, `error`/`danger` `#DC2626`/`#FEE2E2`, `warning` `#D97706`/`#FEF3C7`, `info` `#2563EB`/`#DBEAFE`. Keep copy short (<= 10-12 words for toast titles).
- **Top Floating Toast** (`toast.success`, `toast.error`, `toast.warning`, `toast.info`): slides down below safe-area top, auto-dismisses (2.8s normal / 3.5s error), swipe-up or tap to dismiss.
- **Confirmation Bottom Sheet** (`confirm(...)` / `useConfirm()`): slides up from bottom with drag handle, semantic icon, centered title/message, and two `48px` equal-width thumb-friendly buttons.

```ts
import { confirm, toast } from '../../ui/feedback';

toast.success('Đã lưu thửa ruộng');
toast.error('Lưu thất bại', extractApiErrorMessage(err));

const ok = await confirm({
  variant: 'warning', // 'warning' | 'danger' | 'info' | 'success'
  title: 'Vẽ lại ranh giới ruộng?',
  message: 'Vẽ lại ranh giới ruộng sẽ chuyển bản duyệt sang trạng thái chờ duyệt.',
  cancelText: 'Hủy',
  confirmText: 'Đồng ý',
});
if (ok) { /* proceed */ }
```

## UI & Business Form Conventions

- **Typography:** Use `FontFamilies` / `Typography` from `src/constants/typography.ts`. On Android, never combine `fontWeight` with an explicit `fontFamily` (e.g., `Roboto_700Bold`).
- **Partner KYC gate:** Block `/partner/flight-profile` when `me?.kycStatus !== 'APPROVED'` with `toast.warning`.
- **Existing records:** Prefill form and label submit button **`"Cập nhật"`** when KYC (`kycStatus !== 'UNSUBMITTED'`) or partner profile (`registered === true`) already exists.
- **Date & Image fields:** Always use `DatePickerField` (`DD/MM/YYYY` UI, `YYYY-MM-DD` API) and render thumbnail previews + `ImagePreviewModal` (`kycPreviewCache` with Signed URL fallback for private keys).

## Verification & Do Not

- Always run `npx tsc --noEmit` in `mobile/` (must be **0 errors**).
- **Do not** use `Alert.alert` or `react-native-toast-message` in new code.
- **Do not** prepend `API_URL` to Supabase Storage URLs (already full `https://...` URLs).
- **Do not** use `StyleSheet.absoluteFillObject` (removed in RN 0.88), pass `translucent`/`backgroundColor` to `expo-status-bar` v58, or pass bare async functions directly to `onPress` (wrap as `() => { void fn(); }`).
