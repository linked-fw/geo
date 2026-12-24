import assert from 'node:assert/strict';
import {describe, test} from 'node:test';
import {fromJSON} from '@_linked/core/queries/fromJSON';
import {lower} from '@_linked/core/queries/lower';
import {assertQuerySupported} from '@_linked/core/queries/queryDispatch';
import {ALL_QUERY_FEATURES} from '@_linked/core/queries/queryFeatures';
import {createToSparql, selectToSparql} from '@_linked/core/sparql/irToAlgebra';
import {Geo} from '@_linked/geo';
import {District, Shop} from './shapes.js';

const F = 'http://www.opengis.net/def/function/geosparql/';
const METRE = '<http://www.opengis.net/def/uom/OGC/1.0/metre>';
const WKT = '<http://www.opengis.net/ont/geosparql#wktLiteral>';
const here = Geo.point({lng: 4.9, lat: 52.37});
const HERE = `"POINT (4.9 52.37)"^^${WKT}`;

const sparql = (query: unknown) => selectToSparql(lower(query as never) as never).replace(/\s+/g, ' ');
/** The SPARQL, which the query's DSL-JSON must give too. */
const both = (query: {toJSON(): unknown}) => {
  const text = sparql(query);
  assert.equal(sparql(fromJSON(JSON.parse(JSON.stringify(query.toJSON())))), text);
  return text;
};
const has = (text: string, part: string) => assert.ok(text.includes(part), `${part}\nnot in\n${text}`);

describe('geometry in a query', () => {
  test('relations', () => {
    for (const [method, name] of [
      ['intersects', 'sfIntersects'],
      ['within', 'sfWithin'],
      ['encloses', 'sfContains'],
      ['touches', 'sfTouches'],
      ['crosses', 'sfCrosses'],
      ['overlaps', 'sfOverlaps'],
      ['disjoint', 'sfDisjoint'],
      ['equals', 'sfEquals'],
    ] as const) {
      has(both(Shop.select((s) => s.name).where((s) => s.location[method](here))), `FILTER(<${F}${name}>(?a0_location, ${HERE}))`);
    }
  });

  test('distance: as a filter, a value and an order, in metres', () => {
    has(both(Shop.select((s) => s.name).where((s) => s.location.near(here, 500))), `<${F}distance>(?a0_location, ${HERE}, ${METRE}) <= "500"`);
    const nearest = Shop.select((s) => ({name: s.name, metres: s.location.distanceTo(here)}))
      .orderBy((s) => s.location.distanceTo(here))
      .limit(10);
    const text = both(nearest);
    has(text, `(<${F}distance>(?a0_location, ${HERE}, ${METRE}) AS ?`);
    has(text, 'LIMIT 10');
  });

  test('measures and computed geometries, chained', () => {
    has(both(District.select((d) => ({km2: d.boundary.area().divide(1e6)}))), `<${F}area>(?a0_boundary, ${METRE})`);
    has(both(District.select((d) => ({x: d.boundary.length()}))), `<${F}length>(?a0_boundary, ${METRE})`);
    has(both(District.select((d) => ({x: d.boundary.perimeter()}))), `<${F}perimeter>(?a0_boundary, ${METRE})`);
    has(
      both(Shop.select((s) => ({x: s.location.buffer(250).intersection(Geo.bounds({west: 4, south: 52, east: 5, north: 53})).area()}))),
      `<${F}area>(<${F}intersection>(<${F}buffer>(?a0_location, "250"`,
    );
    for (const method of ['centroid', 'envelope', 'convexHull'] as const) {
      has(both(District.select((d) => ({x: d.boundary[method]()}))), `<${F}${method}>(?a0_boundary)`);
    }
    for (const method of ['union', 'difference'] as const) {
      has(both(District.select((d) => ({x: d.boundary[method](here)}))), `<${F}${method}>(?a0_boundary, ${HERE})`);
    }
  });

  test('aggregates: of a property with many values, and of a group', () => {
    has(both(Shop.select((s) => ({area: s.deliversTo.unionAll()}))), `<${F}aggUnion>(?a0_deliversTo)`);
    const grouped = Shop.select((s) => ({kind: s.kind, box: s.location.boundsAll(), middle: s.location.centroidAll()})).groupBy('kind');
    const text = both(grouped);
    has(text, `<${F}aggBoundingBox>(?a0_location)`);
    has(text, `<${F}aggCentroid>(?a0_location)`);
    has(text, 'GROUP BY ?a0_kind');
    has(both(Shop.select((s) => ({kind: s.kind, hull: s.location.convexHullAll()})).groupBy('kind')), `<${F}aggConvexHull>(`);
  });

  test('two shapes compared', () => {
    const query = District.select((d) => ({name: d.name, shops: Shop.match((s) => s.location.within(d.boundary)).select((s) => [s.name])}));
    has(both(query), `<${F}sfWithin>(?a1_location, ?a0_boundary)`);
    both(Shop.select((s) => s.name).where((s) => District.match((d) => d.boundary.encloses(s.location)).none()));
    both(Shop.select((s) => ({close: s.neighbours.where((n) => n.location.near(s.location, 100)).size()})));
  });

  test('a value is written typed, and carried in DSL-JSON as such', () => {
    const create = Shop.create({name: 'A', location: here, deliversTo: [Geo.bounds({west: 1, south: 1, east: 2, north: 2})]});
    has(createToSparql(lower(create as never) as never), HERE);
    const json = JSON.parse(JSON.stringify(create));
    assert.deepEqual(json.data.location, {'@value': 'POINT (4.9 52.37)', '@type': 'http://www.opengis.net/ont/geosparql#wktLiteral'});
    has(createToSparql(lower(fromJSON(json) as never) as never), HERE);
  });

  test('a mistaken argument is refused where it is written', () => {
    const where = (fn: (s: any) => unknown) => () => sparql(Shop.select((s) => s.name).where(fn as never));
    assert.throws(where((s) => s.location.within('POINT (1 2)')), /Geo\.fromWKT\("POINT \(1 2\)"\)/);
    assert.throws(where((s) => s.location.within(undefined)), /needs a geometry, not undefined/);
    assert.throws(where((s) => s.location.near(here)), /./);
    assert.throws(where((s) => s.location.near(here, -1)), /distance in metres, not -1/);
    assert.throws(where((s) => s.location.near(here, NaN)), /distance in metres/);
  });

  test('a dataset must declare geo', () => {
    const query = Shop.select((s) => s.name).where((s) => s.location.near(here, 5));
    assert.throws(() => assertQuerySupported({supports: ALL_QUERY_FEATURES} as never, query as never), /geo/);
    assertQuerySupported({supports: [...ALL_QUERY_FEATURES, 'geo']} as never, query as never);
    // Reading and writing a geometry needs no function
    assertQuerySupported({supports: []} as never, Shop.select((s) => s.location) as never);
  });

  test('the types of the answers', () => {
    const check = async () => {
      const [row] = await Shop.select((s) => ({
        at: s.location,
        metres: s.location.distanceTo(here),
        middle: s.location.buffer(1).centroid(),
        near: s.location.intersects(here),
      }));
      const at: Geo = row.at;
      const metres: number = row.metres;
      const middle: Geo = row.middle;
      const near: boolean = row.near;
      const [group] = await Shop.select((s) => ({kind: s.kind, box: s.location.boundsAll()})).groupBy('kind');
      const box: Geo = group.box;
      // @ts-expect-error a string has no geometry methods
      Shop.select((s) => s.name.within(here));
      // @ts-expect-error a geometry is not text
      Shop.select((s) => s.location.within('POINT (1 2)'));
      return [at, metres, middle, near, box];
    };
    assert.equal(typeof check, 'function');
  });
});
