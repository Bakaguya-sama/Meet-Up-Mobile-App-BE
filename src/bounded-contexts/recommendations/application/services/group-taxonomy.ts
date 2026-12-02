import { GOOGLE_GROUP_DEFINITIONS } from './google-diverse-taxonomy';

export const CURRENT_TAXONOMY_VERSION = 'google-group-taxonomy-v4-unified';

export const LEGACY_CATEGORY_GROUPS: Readonly<Record<string, string>> = {
  restaurant: 'food',
  cafe: 'coffee',
  movie_theater: 'movie',
  park: 'park',
  bar: 'bar',
};

function buildTaxonomy() {
  const groups = GOOGLE_GROUP_DEFINITIONS;
  const tagRoots = new Map<string, string>();
  const evidence = new Map<string, Array<{ root: string; tag: string }>>();
  const addEvidence = (root: string, tag: string, types: readonly string[]) => {
    for (const type of new Set(types)) {
      const matches = evidence.get(type) ?? [];
      matches.push({ root, tag });
      evidence.set(type, matches);
    }
  };
  for (const [root, group] of Object.entries(groups)) {
    tagRoots.set(root, root);
    addEvidence(root, root, [group.root, ...group.evidence]);
    for (const [tag, types] of Object.entries(group.children)) {
      tagRoots.set(tag, root);
      addEvidence(root, tag, types);
    }
  }
  return { groups, tagRoots, evidence, rootOrder: Object.keys(groups) };
}

export const groupTaxonomy = buildTaxonomy();

export function groupVariants(groups: readonly string[]) {
  const variants: Array<{ root: string; type: string }> = [];
  const max = Math.max(
    0,
    ...groups.map((root) => groupTaxonomy.groups[root].variants?.length ?? 0),
  );
  for (let index = 0; index < max; index++) {
    for (const root of groups) {
      const type = groupTaxonomy.groups[root].variants?.[index];
      if (type) variants.push({ root, type });
    }
  }
  for (const root of groups) {
    for (const type of groupTaxonomy.groups[root].fallbackVariants ?? [])
      variants.push({ root, type });
  }
  return variants;
}

export function classifyPlace(
  types: readonly string[],
  primaryTypes: readonly string[],
) {
  const { evidence } = groupTaxonomy;
  const lookup = (values: readonly string[]) =>
    values.flatMap((type) => evidence.get(type) ?? []);
  const primary = lookup(primaryTypes);
  const secondary = lookup(types);
  const roots = [
    ...new Set(
      (primary.length ? primary : secondary).map((match) => match.root),
    ),
  ];
  const root = roots.length === 1 ? roots[0] : undefined;
  const matchingTags = new Set(
    [...primary, ...secondary]
      .filter((match) => match.root === root)
      .map((match) => match.tag),
  );
  // Keep the original parent-first catalog ordering for normalized tags.
  const tags = root
    ? [
        root,
        ...Object.keys(groupTaxonomy.groups[root].children).filter((tag) =>
          matchingTags.has(tag),
        ),
      ]
    : [];
  return {
    roots: root ? [root] : [],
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
        : root
          ? ('NOT_APPLICABLE' as const)
          : ('UNKNOWN' as const),
  };
}

export function matchGroupPreferences(
  placeTags: readonly string[],
  preferences: ReadonlyArray<{ tagCode: string; level: string }>,
): string[] {
  const { tagRoots } = groupTaxonomy;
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
