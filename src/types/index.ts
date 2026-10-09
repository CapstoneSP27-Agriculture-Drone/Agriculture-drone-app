// Types dung chung toan app (port tu src/types.ts web).
// ScreenId duoc thay the boi expo-router file-based routes; giu lai cac type khac.

export type UserRole = 'customer' | 'mechanic';

export type EntryDestination = 'customer' | 'mechanic' | 'shop' | 'staff' | 'register';

export interface ServiceItem {
  id: string;
  name: string;
  desc: string;
  price: number;
  priceDisplay: string;
  badge?: string;
  badgeColor?: 'tertiary' | 'primary' | 'secondary';
  icon: string;
}

