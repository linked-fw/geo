# @_linked/geo

Geometry in [Linked](https://github.com/linked-fw/core) queries: filter by place, measure distances
and areas, combine shapes. Importing the package adds the functions to `@_linked/core`; the store
answers them as [GeoSPARQL](https://docs.ogc.org/is/22-047r1/22-047r1.html).

```bash
npm install @_linked/geo
```

## Declare a property

A geometry property has the datatype `wktLiteral` and the type `Geo`:

```ts
import {Geo, wktLiteral} from '@_linked/geo';

@linkedShape
export class Shop extends Shape {
  static targetClass = shop.Shop;

  @literalProperty({path: shop.location, datatype: wktLiteral, maxCount: 1})
  get location(): Geo {
    return undefined as never;
  }
}
```

## Query

```ts
const here = Geo.point({lng: 4.9, lat: 52.37});

// Shops within 500 metres
await Shop.select((s) => s.name).where((s) => s.location.near(here, 500));

// What shows on a map
await Shop.select((s) => s.name).where((s) =>
  s.location.intersects(Geo.bounds({west: 4.8, south: 52.3, east: 5, north: 52.4})),
);

// The ten nearest, with their distance in metres
await Shop.select((s) => ({name: s.name, metres: s.location.distanceTo(here)}))
  .orderBy((s) => s.location.distanceTo(here))
  .limit(10);

// Every district with the shops inside it: two shapes that no property links
await District.select((d) => ({
  name: d.name,
  shops: Shop.match((s) => s.location.within(d.boundary)).select((s) => [s.name]),
}));
```

| | Methods of a geometry property |
|---|---|
| Filters | `near(other, metres)`, `intersects`, `within`, `encloses`, `touches`, `crosses`, `overlaps`, `disjoint`, `equals` |
| Numbers | `distanceTo(other)`, `length()`, `perimeter()` in metres, `area()` in square metres |
| New geometries | `centroid()`, `envelope()`, `convexHull()`, `buffer(metres)`, `intersection(other)`, `union(other)`, `difference(other)` |
| Over all values | `unionAll()`, `boundsAll()`, `centroidAll()`, `convexHullAll()` |

`other` is a `Geo`, a property of the query or a computed geometry, so calls chain:
`d.boundary.intersection(park).area()`. What an aggregate answers is a value of the result, not
something to call further methods on: `s.areas.unionAll().area()` does not exist.

## `Geo` values

A geometry property reads as a `Geo`, and takes one in `create` and `update`. A value does not
change.

- Make one: `Geo.point({lng, lat})`, `Geo.bounds({west, south, east, north})`, `Geo.fromGeoJSON(json)`,
  `Geo.fromWKT(text)`.
- Read one: `toLngLat()` (a point's), `toGeoJSON()`, `toWKT()`, `type`.

Coordinates are WGS 84, longitude first. A geometry in another reference system or format can be
stored and compared if the store knows it, but `Geo` cannot read its coordinates.

## The store has to support it

A dataset says that its store has the GeoSPARQL functions; a query that needs them is refused by one
that does not:

```ts
class MyDataset implements IDataset {
  supports = [...ALL_QUERY_FEATURES, 'geo'];
}
```

The functions are those of GeoSPARQL 1.1. `area`, `length`, `perimeter`, `centroid` and the
aggregates are new in 1.1; a store with GeoSPARQL 1.0 answers the others.

## Development

```bash
npm test                      # builds, then runs the tests
GEO_QUERY_URL=http://localhost:7878/geo/query GEO_UPDATE_URL=http://localhost:7878/geo/update npm test
                              # also against a store, on a dataset it may fill
```
