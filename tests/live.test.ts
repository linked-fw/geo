/**
 * Against a real store with GeoSPARQL, when `GEO_QUERY_URL` and `GEO_UPDATE_URL` name its SPARQL
 * query and update endpoints; skipped otherwise. The dataset is emptied of the test's own data only.
 */
import assert from 'node:assert/strict';
import {after, before, describe, test} from 'node:test';
import type {QueryFeature} from '@_linked/core/queries/queryFeatures';
import {ALL_QUERY_FEATURES} from '@_linked/core/queries/queryFeatures';
import {SparqlDataset} from '@_linked/core/sparql';
import {LinkedStorage} from '@_linked/core/utils/LinkedStorage';
import {Geo} from '@_linked/geo';
import {District, NS, Shop} from './shapes.js';

const queryUrl = process.env.GEO_QUERY_URL;
const updateUrl = process.env.GEO_UPDATE_URL;

class Store extends SparqlDataset {
  override readonly supports: readonly QueryFeature[] = [...ALL_QUERY_FEATURES, 'geo'];
  private async send(url: string, type: string, body: string) {
    const response = await fetch(url, {method: 'POST', headers: {'Content-Type': type, Accept: 'application/sparql-results+json'}, body});
    if (!response.ok) throw new Error(`${response.status} ${await response.text()}\n${body}`);
    return response;
  }
  protected async executeSparqlSelect(sparql: string): Promise<never> {
    return (await this.send(queryUrl!, 'application/sparql-query', sparql)).json() as Promise<never>;
  }
  protected async executeSparqlUpdate(sparql: string) {
    await this.send(updateUrl!, 'application/sparql-update', sparql);
  }
}

// Two squares of about 6.8 by 11.1 km side by side, and shops in and around them
const box = (west: number, east: number) => Geo.bounds({west, south: 52, east, north: 52.1});
const center = Geo.point({lng: 5.05, lat: 52.05});
const byName = <T extends {name: string}>(rows: T[]) => [...rows].sort((a, b) => (a.name < b.name ? -1 : 1));

describe('a store with GeoSPARQL', {skip: queryUrl && updateUrl ? false : 'GEO_QUERY_URL and GEO_UPDATE_URL are not set'}, () => {
  const clear = () => new Store()['executeSparqlUpdate'](`DELETE WHERE { ?s a <${NS}Shop> ; ?p ?o }; DELETE WHERE { ?s a <${NS}District> ; ?p ?o }`);
  before(async () => {
    LinkedStorage.setDefaultDataset(new Store());
    await clear();
    await District.create({name: 'West', boundary: box(5, 5.1)});
    await District.create({name: 'East', boundary: box(5.1, 5.2)});
    await District.create({name: 'Sea', boundary: box(3, 3.1)});
    await Shop.create({name: 'A', kind: 'food', location: center, deliversTo: [box(5, 5.02), box(5.01, 5.04)]});
    await Shop.create({name: 'B', kind: 'food', location: Geo.point({lng: 5.06, lat: 52.05})});
    await Shop.create({name: 'C', kind: 'books', location: Geo.point({lng: 5.15, lat: 52.01})});
    await Shop.create({name: 'D', kind: 'books', location: Geo.point({lng: 9, lat: 50})});
    await Shop.create({name: 'E', kind: 'none'});
  });
  after(clear);

  test('a geometry read is a Geo', async () => {
    const rows = byName(await Shop.select((s) => ({name: s.name, at: s.location, areas: s.deliversTo})));
    assert.ok(rows[0].at instanceof Geo);
    assert.deepEqual(rows[0].at.toLngLat(), {lng: 5.05, lat: 52.05});
    assert.equal(rows[0].areas.length, 2);
    assert.equal(rows[4].at ?? null, null);
  });

  test('what a map shows, and what is near', async () => {
    const shown = await Shop.select((s) => [s.name]).where((s) => s.location.intersects(Geo.bounds({west: 5, south: 52, east: 5.2, north: 52.1})));
    assert.deepEqual(byName(shown).map((s) => s.name), ['A', 'B', 'C']);
    const near = await Shop.select((s) => [s.name]).where((s) => s.location.near(center, 1000));
    assert.deepEqual(byName(near).map((s) => s.name), ['A', 'B']);
    const other = await Shop.select((s) => [s.name]).where((s) => s.location.equals(Geo.fromWKT('POINT(5.050 52.050)')));
    assert.deepEqual(other.map((s) => s.name), ['A']);
  });

  test('nearest first, a page', async () => {
    const rows = await Shop.select((s) => ({name: s.name, metres: s.location.distanceTo(center)}))
      .where((s) => s.location.isDefined())
      .orderBy((s) => s.location.distanceTo(center))
      .limit(3);
    assert.deepEqual(rows.map((r) => r.name), ['A', 'B', 'C']);
    assert.equal(rows[0].metres, 0);
    // 0.01° of longitude at 52.05° north: 686 m on the ellipsoid
    assert.ok(Math.abs(rows[1].metres - 686) < 3, String(rows[1].metres));
  });

  test('shops by district, and districts without any', async () => {
    const rows = byName(
      await District.select((d) => ({
        name: d.name,
        shops: Shop.match((s) => s.location.within(d.boundary)).select((s) => ({name: s.name, metres: s.location.distanceTo(d.boundary.centroid()).round()})),
      })),
    );
    assert.deepEqual(rows.map((r) => [r.name, byName(r.shops).map((s) => s.name)]), [['East', ['C']], ['Sea', []], ['West', ['A', 'B']]]);
    assert.ok(byName(rows[2].shops)[0].metres <= 5, 'A is in the middle of West');
    const outside = await Shop.select((s) => [s.name]).where((s) => District.match((d) => s.location.within(d.boundary)).none());
    assert.deepEqual(byName(outside).map((s) => s.name), ['D', 'E']);
    const touching = await District.select((d) => ({name: d.name, beside: District.match((o) => o.boundary.touches(d.boundary)).size()}));
    assert.deepEqual(byName(touching).map((d) => d.beside), [1, 0, 1]);
  });

  test('areas and combined geometries', async () => {
    const [west] = await District.select((d) => ({
      name: d.name,
      area: d.boundary.area(),
      around: d.boundary.perimeter(),
      half: d.boundary.intersection(box(5, 5.05)).area(),
      rest: d.boundary.difference(box(5, 5.05)).area(),
      both: d.boundary.union(box(5.1, 5.2)),
      grown: d.boundary.buffer(100).area(),
      middle: d.boundary.centroid(),
    })).where((d) => d.name.equals('West'));
    // 6.86 km by 11.13 km
    assert.ok(Math.abs(west.area - 76.3e6) < 0.3e6, String(west.area));
    assert.ok(Math.abs(west.around - 35.96e3) < 100, String(west.around));
    assert.ok(Math.abs(west.half * 2 - west.area) < 1e3);
    assert.ok(Math.abs(west.half + west.rest - west.area) < 1e3);
    assert.ok(west.grown > west.area + 3.4e6 && west.grown < west.area + 3.8e6, String(west.grown - west.area));
    assert.ok(west.both instanceof Geo && west.both.type === 'Polygon', west.both.toWKT());
    assert.ok(Math.abs(west.middle.toLngLat().lng - 5.05) < 1e-6);
  });

  test('aggregates', async () => {
    const groups = await Shop.select((s) => ({kind: s.kind, box: s.location.boundsAll(), middle: s.location.centroidAll()}))
      .where((s) => s.location.isDefined())
      .groupBy('kind');
    const books = groups.find((g) => g.kind === 'books')!;
    const ring = (books.box.toGeoJSON() as {coordinates: number[][][]}).coordinates[0];
    assert.deepEqual([Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0]))], [5.15, 9]);
    assert.ok(books.middle instanceof Geo);
    const [a] = await Shop.select((s) => ({name: s.name, all: s.deliversTo.unionAll()})).where((s) => s.name.equals('A'));
    assert.equal(a.all.type, 'Polygon');
  });

  test('computed in an update', async () => {
    await Shop.update((s) => ({deliversTo: s.location.buffer(1000) as never})).where((s) => s.name.equals('B'));
    const [b] = await Shop.select((s) => ({at: s.location, area: s.deliversTo})).where((s) => s.name.equals('B'));
    assert.equal(b.area.length, 1);
    assert.ok(b.area[0].type === 'Polygon');
  });
});
