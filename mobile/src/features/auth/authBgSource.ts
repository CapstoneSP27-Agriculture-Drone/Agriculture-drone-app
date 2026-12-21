import type { VideoSource } from 'expo-video';

/**
 * Background video asset for the Auth screens.
 *
 * Metro resolves `require(...)` statically at bundle time, so leaving this `null`
 * keeps the app safe until `assets/videos/auth-bg.mp4` is added to the repo.
 * Once you place your video at `mobile/assets/videos/auth-bg.mp4`, replace `null` with:
 *   require('../../../assets/videos/auth-bg.mp4')
 */
export const AUTH_BG_VIDEO_SOURCE: VideoSource | null = require('../../../assets/bgVideos/auth-bg.mp4');