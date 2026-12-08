export interface ProviderGroup {
  root: string;
  children: Readonly<Record<string, readonly string[]>>;
  evidence: readonly string[];
  variants?: readonly string[];
  fallbackVariants?: readonly string[];
}

/** Product tag codes and Google Places evidence. Root order follows catalog IDs. */
export const GOOGLE_GROUP_DEFINITIONS: Readonly<Record<string, ProviderGroup>> =
  {
    food: {
      root: 'restaurant',
      children: {
        food_noodles: [
          'noodle_shop',
          'ramen_restaurant',
          'chinese_noodle_restaurant',
        ],
        food_hot_pot: ['hot_pot_restaurant'],
        food_family: ['family_restaurant'],
        food_bbq: ['barbecue_restaurant', 'korean_barbecue_restaurant'],
        food_buffet: ['buffet_restaurant'],
        food_pizza: ['pizza_restaurant'],
        food_sushi: ['sushi_restaurant'],
        food_seafood: ['seafood_restaurant'],
        food_vegetarian: ['vegetarian_restaurant', 'vegan_restaurant'],
      },
      evidence: [
        'bistro',
        'korean_restaurant',
        'japanese_restaurant',
        'vietnamese_restaurant',
        'fast_food_restaurant',
        'barbecue_restaurant',
        'buffet_restaurant',
        'chinese_restaurant',
        'food_court',
        'indian_restaurant',
        'italian_restaurant',
        'korean_barbecue_restaurant',
        'pizza_restaurant',
        'seafood_restaurant',
        'steak_house',
        'sushi_restaurant',
        'thai_restaurant',
        'vegan_restaurant',
        'vegetarian_restaurant',
      ],
      variants: [
        'seafood_restaurant',
        'buffet_restaurant',
        'pizza_restaurant',
        'food_court',
      ],
    },
    coffee: {
      root: 'cafe',
      children: {
        coffee_tea_house: ['tea_house'],
        coffee_cat_cafe: ['cat_cafe'],
      },
      evidence: [
        'coffee_shop',
        'cat_cafe',
        'coffee_roastery',
        'dog_cafe',
        'tea_house',
      ],
      variants: ['tea_house', 'cat_cafe'],
      fallbackVariants: ['coffee_shop'],
    },
    movie: {
      root: 'movie_theater',
      children: {},
      evidence: [],
    },
    mall: {
      root: 'shopping_mall',
      children: {
        mall_flea_market: ['flea_market'],
      },
      evidence: ['department_store', 'flea_market', 'gift_shop'],
      variants: ['department_store', 'flea_market'],
    },
    park: {
      root: 'park',
      children: {
        park_botanical: ['botanical_garden'],
      },
      evidence: [
        'city_park',
        'botanical_garden',
        'national_park',
        'state_park',
      ],
      variants: ['botanical_garden', 'city_park'],
    },
    entertainment: {
      root: 'amusement_center',
      children: {
        entertainment_bowling: ['bowling_alley'],
        entertainment_karaoke: ['karaoke'],
        entertainment_arcade: ['video_arcade'],
      },
      evidence: [
        'amusement_park',
        'video_arcade',
        'aquarium',
        'comedy_club',
        'go_karting_venue',
        'ice_skating_rink',
        'miniature_golf_course',
        'planetarium',
        'water_park',
        'zoo',
      ],
      variants: ['video_arcade', 'comedy_club', 'aquarium'],
    },
    dessert: {
      root: 'dessert_shop',
      children: {
        dessert_ice_cream: ['ice_cream_shop'],
        dessert_bakery: ['bakery', 'cake_shop', 'donut_shop', 'pastry_shop'],
        dessert_cake_shop: ['cake_shop'],
      },
      evidence: [
        'candy_store',
        'chocolate_shop',
        'confectionery',
        'dessert_restaurant',
      ],
      variants: ['cake_shop', 'chocolate_shop'],
      fallbackVariants: ['ice_cream_shop', 'bakery'],
    },
    bar: {
      root: 'bar',
      children: {},
      evidence: [
        'cocktail_bar',
        'irish_pub',
        'lounge_bar',
        'pub',
        'sports_bar',
        'wine_bar',
      ],
      variants: ['cocktail_bar', 'pub'],
    },
    culture: {
      root: 'museum',
      children: {
        culture_museum: ['museum', 'art_museum', 'history_museum'],
        culture_gallery: ['art_gallery'],
      },
      evidence: [
        'cultural_landmark',
        'historical_place',
        'performing_arts_theater',
      ],
      variants: ['art_gallery', 'history_museum', 'performing_arts_theater'],
    },
    sports: {
      root: 'sports_complex',
      children: {
        sports_tennis: ['tennis_court'],
        sports_swimming: ['swimming_pool'],
      },
      evidence: ['sports_club'],
    },
    live_music: {
      root: 'live_music_venue',
      children: {},
      evidence: ['concert_hall'],
      fallbackVariants: ['concert_hall'],
    },
  };
