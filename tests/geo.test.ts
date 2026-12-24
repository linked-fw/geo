import assert from 'node:assert/strict';
import {describe, test} from 'node:test';
import {Geo, type GeoJSONGeometry} from '@_linked/geo';

describe('Geo', () => {
  test('a point', () => {
    const p = Geo.point({lng: 4.9, lat: 52.37});
    assert.equal(p.toWKT(), 'POINT (4.9 52.37)');
    assert.equal(p.datatype, 'http://www.opengis.net/ont/geosparql#wktLiteral');
    assert.deepEqual(p.toLngLat(), {lng: 4.9, lat: 52.37});
    assert.deepEqual(p.toGeoJSON(), {type: 'Point', coordinates: [4.9, 52.37]});
    assert.throws(() => Geo.point({lng: 52, lat: 104}), /lat must be a number between -90 and 90/);
    assert.throws(() => Geo.point({lng: NaN, lat: 1}), /lng must be/);
    assert.equal(Geo.point({lng: 1e-7, lat: -1e-9}).toWKT(), 'POINT (0.0000001 -0.000000001)');
    assert.equal(Geo.point({lng: -0, lat: 0}).toWKT(), 'POINT (0 0)');
  });

  test('bounds, also over the 180th meridian', () => {
    assert.equal(Geo.bounds({west: 1, south: 2, east: 3, north: 4}).toWKT(), 'POLYGON ((1 2, 3 2, 3 4, 1 4, 1 2))');
    assert.equal(
      Geo.bounds({west: 170, south: -5, east: -170, north: 5}).toWKT(),
      'MULTIPOLYGON (((170 -5, 180 -5, 180 5, 170 5, 170 -5)), ((-180 -5, -170 -5, -170 5, -180 5, -180 -5)))',
    );
    assert.equal(Geo.bounds({west: 170, south: 0, east: -180, north: 5}).type, 'Polygon');
    assert.throws(() => Geo.bounds({west: 1, south: 5, east: 3, north: 4}), /above north/);
  });

  const geometries: GeoJSONGeometry[] = [
    {type: 'Point', coordinates: [1, 2, 3]},
    {type: 'Point', coordinates: []},
    {type: 'MultiPoint', coordinates: [[1, 2], [3, 4]]},
    {type: 'LineString', coordinates: [[1, 2], [3, 4], [-5.25, 0.125]]},
    {type: 'MultiLineString', coordinates: [[[1, 2], [3, 4]], [[5, 6], [7, 8]]]},
    {type: 'Polygon', coordinates: [[[0, 0], [9, 0], [9, 9], [0, 0]], [[1, 1], [2, 1], [2, 2], [1, 1]]]},
    {type: 'MultiPolygon', coordinates: [[[[0, 0], [9, 0], [9, 9], [0, 0]]], [[[1, 1], [2, 1], [2, 2], [1, 1]]]]},
    {type: 'MultiPolygon', coordinates: []},
    {type: 'GeometryCollection', geometries: [{type: 'Point', coordinates: [1, 2]}, {type: 'LineString', coordinates: [[0, 0], [1, 1]]}]},
    {type: 'GeometryCollection', geometries: []},
  ];
  test('GeoJSON there and back', () => {
    for (const geometry of geometries) {
      const geo = Geo.fromGeoJSON(geometry);
      assert.deepEqual(Geo.fromWKT(geo.toWKT()).toGeoJSON(), geometry);
      assert.equal(geo.type, geometry.type);
    }
    assert.equal(Geo.fromGeoJSON({type: 'Feature', geometry: geometries[0]}).toWKT(), 'POINT Z (1 2 3)');
  });

  test('a copy: changing the answer does not change the value', () => {
    const geo = Geo.point({lng: 1, lat: 2});
    (geo.toGeoJSON() as {coordinates: number[]}).coordinates[0] = 99;
    assert.deepEqual(geo.toLngLat(), {lng: 1, lat: 2});
  });

  test('well-known text as others write it', () => {
    const json = (wkt: string) => Geo.fromWKT(wkt).toGeoJSON();
    assert.deepEqual(json('point(1 2)'), {type: 'Point', coordinates: [1, 2]});
    assert.deepEqual(json('POINTZ(1 2 3)'), {type: 'Point', coordinates: [1, 2, 3]});
    assert.deepEqual(json('POINT ZM (1 2 3 4)'), {type: 'Point', coordinates: [1, 2, 3]});
    assert.deepEqual(json('POINT M (1 2 4)'), {type: 'Point', coordinates: [1, 2]});
    assert.deepEqual(json('MULTIPOINT ((1 2), (3 4))'), {type: 'MultiPoint', coordinates: [[1, 2], [3, 4]]});
    assert.deepEqual(json('MULTIPOINT (1 2, 3 4)'), {type: 'MultiPoint', coordinates: [[1, 2], [3, 4]]});
    assert.deepEqual(json(' LINESTRING( 1.5e1 -2 ,.5 +4 ) '), {type: 'LineString', coordinates: [[15, -2], [0.5, 4]]});
    // The reference system: WGS 84 by its EPSG code is written latitude first
    assert.deepEqual(json('<http://www.opengis.net/def/crs/OGC/1.3/CRS84> POINT(4 52)'), {type: 'Point', coordinates: [4, 52]});
    assert.deepEqual(json('<http://www.opengis.net/def/crs/EPSG/0/4326> POINT(52 4)'), {type: 'Point', coordinates: [4, 52]});
    assert.throws(() => json('<http://www.opengis.net/def/crs/EPSG/0/28992> POINT(1 2)'), /reference system/);
  });

  test('what is not a geometry is refused', () => {
    for (const wkt of ['', 'POINT', 'POINT (1)', 'POINT (1 2', 'POINT (1 2) x', 'POINT Z (1 2)', 'POINT (1, 2)', 'CIRCLE (1 2)', 'POLYGON (1 2, 3 4)', 'LINESTRING ()', '1 2']) {
      assert.throws(() => Geo.fromWKT(wkt), /Not well-known text/, wkt);
    }
    assert.throws(() => Geo.fromWKT('GEOMETRYCOLLECTION ('.repeat(5000)), /nested too deeply/);
    const bad = (json: unknown) => () => Geo.fromGeoJSON(json as GeoJSONGeometry);
    assert.throws(bad({type: 'FeatureCollection', features: []}), /type is "FeatureCollection"/);
    assert.throws(bad({type: 'constructor'}), /Not a GeoJSON geometry/);
    assert.throws(bad(null), /Not a GeoJSON geometry/);
    assert.throws(bad({type: 'Feature', geometry: null}), /no geometry/);
    assert.throws(bad({type: 'Point', coordinates: [52.3, 104.9]}), /longitude, latitude/);
    assert.throws(bad({type: 'Point', coordinates: ['1', 2]}), /finite number/);
    assert.throws(bad({type: 'LineString', coordinates: [[1, 2], [1, 2, 3]]}), /some have none/);
    assert.throws(bad({type: 'Polygon', coordinates: [[1, 2]]}), /malformed|position/);
  });

  test('only a point has a longitude and latitude', () => {
    assert.throws(() => Geo.fromWKT('LINESTRING (0 0, 1 1)').toLngLat(), /this is a LineString/);
    assert.throws(() => Geo.fromWKT('POINT EMPTY').toLngLat(), /empty point/);
  });
});
