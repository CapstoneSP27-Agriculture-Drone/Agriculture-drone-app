/**
 * Typography tokens for AgriDrone Mobile (adjusted -3pt across all tokens).
 *
 * IMPORTANT (React Native / Android):
 * Never combine `fontWeight` with an explicit `fontFamily` (e.g. `Roboto_700Bold`),
 * otherwise Android may fall back to the system font or render incorrect weights.
 */
export const FontFamilies = {
  robotoRegular: 'Roboto_400Regular',
  robotoBold: 'Roboto_700Bold',
  robotoCondensedRegular: 'RobotoCondensed_400Regular',
  robotoCondensedBold: 'RobotoCondensed_700Bold',
} as const;

export const Typography = {
  address: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  temperatureHero: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 45,
    lineHeight: 54,
  },
  temperatureUnit: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 17,
    lineHeight: 22,
  },
  weatherMeta: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  forecastCardTitle: {
    fontFamily: FontFamilies.robotoCondensedBold,
    fontSize: 13,
    lineHeight: 18,
  },
  forecastTableLabel: {
    fontFamily: FontFamilies.robotoCondensedRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  forecastTableValue: {
    fontFamily: FontFamilies.robotoCondensedRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  sectionTitle: {
    fontFamily: FontFamilies.robotoBold,
    fontSize: 17,
    lineHeight: 24,
  },
  sectionLink: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 15,
    lineHeight: 20,
  },
  dateRange: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  emptyState: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 17,
    lineHeight: 24,
  },
  tabLabel: {
    fontFamily: FontFamilies.robotoRegular,
    fontSize: 9,
    lineHeight: 13,
  },
} as const;
