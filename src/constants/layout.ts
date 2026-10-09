/** Shared layout limits, in logical pixels rather than physical screen pixels. */
export const Layout = {
  maxContentWidth: 800,
  compactWidth: 375,
  wideWidth: 600,
  shortHeight: 700,
  gridGap: 12,
  pageBottomSpace: 24,
} as const;

type Viewport = {
  width: number;
  height: number;
  fontScale?: number;
  insets?: { top: number; right: number; bottom: number; left: number };
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function getResponsiveLayout({ width, height, fontScale = 1, insets }: Viewport) {
  const availableWidth = Math.max(0, width - (insets?.left ?? 0) - (insets?.right ?? 0));
  const availableHeight = Math.max(0, height - (insets?.top ?? 0) - (insets?.bottom ?? 0));
  const contentWidth = Math.min(availableWidth, Layout.maxContentWidth);
  const gutter = contentWidth < Layout.compactWidth ? 12 : contentWidth < 440 ? 16 : contentWidth < Layout.wideWidth ? 20 : 24;
  const innerWidth = Math.max(0, contentWidth - gutter * 2);
  const isCompact = contentWidth < Layout.compactWidth || fontScale >= 1.3;
  const isShort = availableHeight < Layout.shortHeight;
  // Large system text gets a single column before labels become cramped.
  const columns = innerWidth < 280 || fontScale >= 1.5 ? 1 : contentWidth >= Layout.wideWidth && fontScale < 1.3 ? 3 : 2;
  const cardWidth = Math.max(0, (innerWidth - Layout.gridGap * (columns - 1)) / columns);

  return {
    contentWidth,
    innerWidth,
    gutter,
    columns,
    cardWidth,
    gridGap: Layout.gridGap,
    isCompact,
    isShort,
    sectionGap: isShort ? 12 : 16,
    bottomSpace: Layout.pageBottomSpace,
    homeMapHeight: Math.round(clamp(Math.min(innerWidth * 0.5, availableHeight * 0.25), 144, 240)),
    mapHeight: Math.round(clamp(availableHeight * 0.32, 176, 340)),
    radarHeight: Math.round(clamp(availableHeight * 0.38, 240, 380)),
    heroPadding: isShort ? 20 : 32,
  };
}
