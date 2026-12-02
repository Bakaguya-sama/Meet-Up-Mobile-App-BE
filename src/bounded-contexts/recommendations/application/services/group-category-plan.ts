import type { PlaceCategoryMapping } from '../recommendation-config';

export const GROUP_TAXONOMY_VERSION = 'google-group-taxonomy-v1';

interface TaxonomyGroup {
  root: string;
  children: Record<string, string[]>;
  evidence: string[];
  variants?: string[];
}

// Root order follows the stable Auth catalog IDs.
const definitions: Record<string, TaxonomyGroup> = {
  food: {
    root: 'restaurant',
    children: {
      food_noodles: ['noodle_shop', 'ramen_restaurant'],
      food_hot_pot: ['hot_pot_restaurant'],
      food_family: ['family_restaurant'],
    },
    evidence: [
      'bistro',
      'korean_restaurant',
      'japanese_restaurant',
      'vietnamese_restaurant',
      'fast_food_restaurant',
    ],
  },
  coffee: {
    root: 'cafe',
    children: {},
    evidence: ['coffee_shop'],
    variants: ['coffee_shop'],
  },
  movie: { root: 'movie_theater', children: {}, evidence: [] },
  mall: { root: 'shopping_mall', children: {}, evidence: [] },
  park: { root: 'park', children: {}, evidence: [] },
  entertainment: {
    root: 'amusement_center',
    children: {
      entertainment_bowling: ['bowling_alley'],
      entertainment_karaoke: ['karaoke'],
    },
    evidence: [],
  },
  dessert: {
    root: 'dessert_shop',
    children: {
      dessert_ice_cream: ['ice_cream_shop'],
      dessert_bakery: ['bakery'],
    },
    evidence: [],
    variants: ['ice_cream_shop', 'bakery'],
  },
  bar: { root: 'bar', children: {}, evidence: [] },
  culture: {
    root: 'museum',
    children: {
      culture_museum: ['museum', 'art_museum'],
      culture_gallery: ['art_gallery'],
    },
    evidence: [],
  },
};
const rootOrder = Object.keys(definitions);
const tagRoots = new Map<string, string>();
for (const [root, definition] of Object.entries(definitions)) {
  tagRoots.set(root, root);
  for (const child of Object.keys(definition.children))
    tagRoots.set(child, root);
}

type Preference = { tagCode: string; level: string };
type Support = { people: Set<string>; high: Set<string> };

export interface GroupCategoryPlan {
  groups: string[];
  jobs: PlaceCategoryMapping[];
  omittedGroups: number;
  omittedBranches: number;
  fallback: boolean;
}

export function planGroupCategories(
  members: ReadonlyArray<{
    participantId: string;
    tags: readonly Preference[];
  }>,
  groupLimit: number,
  pageLimit: number,
): GroupCategoryPlan {
  const roots = new Map<string, Support>();
  const children = new Map<string, Support>();
  for (const { participantId, tags } of members) {
    for (const { tagCode, level } of tags) {
      if (level !== 'high' && level !== 'normal') continue;
      const root = tagRoots.get(tagCode);
      if (!root) continue;
      addSupport(roots, root, participantId, level);
      if (tagCode !== root) addSupport(children, tagCode, participantId, level);
    }
  }
  const fallback = roots.size === 0;
  const ordered = fallback
    ? ['food', 'coffee']
    : [...roots.keys()].sort(
        (left, right) =>
          compareSupport(roots.get(left)!, roots.get(right)!) ||
          rootOrder.indexOf(left) - rootOrder.indexOf(right),
      );
  const selected = ordered.slice(0, Math.min(groupLimit, pageLimit));
  const jobs = selected.map((root) => job(root, definitions[root].root));
  const branches = [...children.keys()]
    .filter((child) => selected.includes(tagRoots.get(child)!))
    .sort(
      (left, right) =>
        compareSupport(children.get(left)!, children.get(right)!) ||
        left.localeCompare(right),
    )
    .map((child) =>
      job(
        tagRoots.get(child)!,
        definitions[tagRoots.get(child)!].children[child][0],
      ),
    );
  for (const root of selected) {
    for (const variant of definitions[root].variants ?? []) {
      branches.push(job(root, variant));
    }
  }
  const plannedTypes = new Set(jobs.map((item) => item.includedType));
  const branchJobs = branches.filter(({ includedType }) => {
    if (plannedTypes.has(includedType)) return false;
    plannedTypes.add(includedType);
    return true;
  });
  return {
    groups: selected,
    jobs: [...jobs, ...branchJobs].slice(0, pageLimit),
    omittedGroups: ordered.length - selected.length,
    omittedBranches: Math.max(0, branchJobs.length + jobs.length - pageLimit),
    fallback,
  };
}

function addSupport(
  target: Map<string, Support>,
  tag: string,
  participantId: string,
  level: string,
) {
  const support = target.get(tag) ?? {
    people: new Set<string>(),
    high: new Set<string>(),
  };
  support.people.add(participantId);
  if (level === 'high') support.high.add(participantId);
  target.set(tag, support);
}

function compareSupport(left: Support, right: Support): number {
  return (
    right.people.size - left.people.size || right.high.size - left.high.size
  );
}

function job(root: string, includedType: string): PlaceCategoryMapping {
  return {
    internalCategory: root,
    includedType,
    textQuery: includedType.replaceAll('_', ' '),
    candidateTags: [],
    supportsOpenAtRequestTime: true,
  };
}

export function classifyPlace(
  types: readonly string[],
  primaryTypes: readonly string[],
) {
  const recognizedRoots = (evidence: readonly string[]) =>
    rootOrder.filter((root) => {
      const definition = definitions[root];
      return [
        definition.root,
        ...definition.evidence,
        ...Object.values(definition.children).flat(),
      ].some((type) => evidence.includes(type));
    });
  const primaryRoots = recognizedRoots(primaryTypes);
  const roots = primaryRoots.length ? primaryRoots : recognizedRoots(types);
  const evidence = [...types, ...primaryTypes];
  const ambiguous = roots.length > 1;
  const resolvedRoots = ambiguous ? [] : roots;
  const tags = resolvedRoots.flatMap((root) => [
    root,
    ...Object.entries(definitions[root].children)
      .filter(([, accepted]) =>
        accepted.some((type) => evidence.includes(type)),
      )
      .map(([tag]) => tag),
  ]);
  const root = resolvedRoots[0];
  return {
    roots: resolvedRoots,
    tags,
    exposure:
      root === 'park'
        ? ('OUTDOOR' as const)
        : root === 'movie' || root === 'mall'
          ? ('INDOOR' as const)
          : ('UNKNOWN' as const),
    foodApplicability:
      root === 'food' || root === 'coffee' || root === 'dessert'
        ? ('APPLICABLE' as const)
        : !root
          ? ('UNKNOWN' as const)
          : ('NOT_APPLICABLE' as const),
  };
}

export function matchGroupPreferences(
  placeTags: readonly string[],
  preferences: readonly Preference[],
): string[] {
  const levels = new Map(
    preferences.map((preference) => [preference.tagCode, preference.level]),
  );
  const priority: Record<string, number> = { avoid: 0, high: 1, normal: 2 };
  const matches = new Map<string, string>();
  for (const tag of [...placeTags].sort()) {
    const root = tagRoots.get(tag);
    const level = levels.get(tag);
    if (!root || !level) continue;
    const previous = matches.get(root);
    if (
      !previous ||
      (tag !== root &&
        (previous === root ||
          priority[level] < priority[levels.get(previous)!]))
    ) {
      matches.set(root, tag);
    }
  }
  return [...matches.values()].sort();
}
