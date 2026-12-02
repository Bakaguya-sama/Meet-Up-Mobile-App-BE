import type { PlaceCategoryMapping } from '../recommendation-config';
import { groupVariants, groupTaxonomy } from './group-taxonomy';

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
  requestedGroups?: readonly string[],
): GroupCategoryPlan {
  const { groups: definitions, tagRoots, rootOrder } = groupTaxonomy;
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
  const fallback = requestedGroups === undefined && roots.size === 0;
  const ordered =
    requestedGroups ??
    (fallback
      ? ['food', 'coffee']
      : [...roots.keys()].sort(
          (left, right) =>
            compareSupport(roots.get(left)!, roots.get(right)!) ||
            rootOrder.indexOf(left) - rootOrder.indexOf(right),
        ));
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
  for (const { root, type } of requestedGroups ? [] : groupVariants(selected)) {
    branches.push(job(root, type));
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
  };
}
