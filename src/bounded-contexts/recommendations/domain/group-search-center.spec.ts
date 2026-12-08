import {
  calculateAverageSearchCenter,
  searchRadiusLevels,
} from './group-search-center';

describe('average search center', () => {
  it.each([
    [
      [
        { latitude: 10, longitude: 106 },
        { latitude: 10.002, longitude: 106.002 },
      ],
      { latitude: 10.001, longitude: 106.001 },
    ],
    [
      [
        { latitude: 10, longitude: 106 },
        { latitude: 10, longitude: 106 },
        { latitude: 10, longitude: 106.12 },
      ],
      { latitude: 10, longitude: 106.04 },
    ],
    [
      [
        { latitude: 10, longitude: 106 },
        { latitude: 10, longitude: 106.08 },
      ],
      { latitude: 10, longitude: 106.04 },
    ],
    [
      [
        { latitude: 10, longitude: 106 },
        { latitude: 10, longitude: 106 },
      ],
      { latitude: 10, longitude: 106 },
    ],
    [
      [
        { latitude: 10, longitude: -179 },
        { latitude: 12, longitude: 179 },
      ],
      { latitude: 11, longitude: -180 },
    ],
  ])('calculates a deterministic center for %j', (members, expected) => {
    const actual = calculateAverageSearchCenter(members);
    expect(actual.latitude).toBeCloseTo(expected.latitude, 10);
    expect(actual.longitude).toBeCloseTo(expected.longitude, 10);
    expect(calculateAverageSearchCenter([...members].reverse())).toEqual(
      actual,
    );
  });

  it('adds at most two steps and clamps the final radius', () => {
    expect(searchRadiusLevels(2000, 10000, 1000, 2)).toEqual([
      2000, 3000, 4000,
    ]);
    expect(searchRadiusLevels(9500, 10000, 1000, 2)).toEqual([9500, 10000]);
    expect(searchRadiusLevels(10000, 10000, 1000, 2)).toEqual([10000]);
  });
});
