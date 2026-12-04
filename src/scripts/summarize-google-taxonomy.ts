import { readFile } from 'node:fs/promises';
import { groupTaxonomy } from '../bounded-contexts/recommendations/application/services/group-taxonomy';

type CollectorSummary = {
  count: number;
  requests: number;
  primaryTypeCounts: Record<string, number>;
  typeCounts: Record<string, number>;
};

async function main() {
  const path = process.argv[2] ?? 'outputs/place-data/hcmc-google-places.json';
  const { count, requests, primaryTypeCounts, typeCounts } = JSON.parse(
    await readFile(path, 'utf8'),
  ) as CollectorSummary;
  const rows = [...groupTaxonomy.tagRoots].map(([tag, root]) => ({
    tag,
    root,
    providerTypes: [...groupTaxonomy.evidence]
      .filter(([, matches]) => matches.some((match) => match.tag === tag))
      .map(([type]) => ({
        type,
        primary: primaryTypeCounts[type] ?? 0,
        inTypes: typeCounts[type] ?? 0,
      })),
  }));
  console.log(JSON.stringify({ count, requests, rows }, null, 2));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Summary failed');
  process.exitCode = 1;
});
