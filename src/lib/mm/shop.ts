export const SHOP = {
  name: "MM Enterprises",
  tagline: "Your trusted financial services partner",
  address: "Shop No 5, Heena Complex, opp. Madina Masjid, City Chowk, Juna Bazaar, Naralibag, Chhatrapati Sambhajinagar, Maharashtra 431001",
  phones: ["+91 86683 81238", "8087026535"],
} as const;

export const SHOP_PHONE = SHOP.phones.join(", ");
