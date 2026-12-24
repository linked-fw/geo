import {TypedLiteral} from '@_linked/core/extensions/TypedLiteral';
import {wktLiteral} from './ontologies/geosparql.js';
import {parseWKT, writeWKT, type GeoJSONGeometry, type Position} from './wkt.js';

/** Degrees; `west` greater than `east` is an area over the 180th meridian. */
export type Bounds = {west: number; south: number; east: number; north: number};

function degrees(name: string, value: number, limit: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) {
    throw new Error(`${name} must be a number between -${limit} and ${limit}, not ${String(value)}.`);
  }
  return value;
}

/**
 * A geometry on the earth (WGS 84): a point, a line, an area or a collection. The value of a
 * property with `datatype: wktLiteral`, in results, creates, updates and filters. Immutable.
 */
export class Geo extends TypedLiteral {
  private parsed?: GeoJSONGeometry;

  /** From well-known text as it is stored, unchecked; {@link Geo.fromWKT} checks it. */
  constructor(wkt: string) {
    super(wkt, wktLiteral.id);
  }

  static point({lng, lat}: {lng: number; lat: number}): Geo {
    return Geo.fromGeoJSON({
      type: 'Point',
      coordinates: [degrees('lng', lng, 180), degrees('lat', lat, 90)],
    });
  }

  /** A box, such as the visible part of a map. Over the 180th meridian it is two. */
  static bounds({west, south, east, north}: Bounds): Geo {
    degrees('west', west, 180);
    degrees('east', east, 180);
    degrees('south', south, 90);
    degrees('north', north, 90);
    if (south > north) throw new Error(`south (${south}) is above north (${north}).`);
    const box = (w: number, e: number): Position[][] => [[[w, south], [e, south], [e, north], [w, north], [w, south]]];
    if (west <= east) return Geo.fromGeoJSON({type: 'Polygon', coordinates: box(west, east)});
    const sides = [[west, 180], [-180, east]].filter(([w, e]) => w < e).map(([w, e]) => box(w, e));
    if (sides.length === 0) sides.push(box(180, 180));
    return Geo.fromGeoJSON(
      sides.length === 1 ? {type: 'Polygon', coordinates: sides[0]} : {type: 'MultiPolygon', coordinates: sides},
    );
  }

  /** From a GeoJSON geometry, or a feature with one. */
  static fromGeoJSON(json: GeoJSONGeometry | {type: 'Feature'; geometry: GeoJSONGeometry | null}): Geo {
    if (json?.type === 'Feature') {
      if (!json.geometry) throw new Error('The GeoJSON feature has no geometry.');
      return new Geo(writeWKT(json.geometry));
    }
    return new Geo(writeWKT(json));
  }

  /** From well-known text: `POINT (4.9 52.37)`, longitude first. Throws when it is not. */
  static fromWKT(text: string): Geo {
    const geo = new Geo(text);
    geo.geometry();
    return geo;
  }

  private geometry(): GeoJSONGeometry {
    return (this.parsed ??= parseWKT(this.lexical));
  }

  /** `'Point'`, `'Polygon'`, … */
  get type(): GeoJSONGeometry['type'] {
    return this.geometry().type;
  }

  /** The GeoJSON geometry, for a map or another library. A copy: changing it does not change this value. */
  toGeoJSON(): GeoJSONGeometry {
    return structuredClone(this.geometry());
  }

  /** The coordinates of a point; throws for any other geometry (take its `centroid()` in the query). */
  toLngLat(): {lng: number; lat: number} {
    const geometry = this.geometry();
    if (geometry.type !== 'Point' || geometry.coordinates.length === 0) {
      throw new Error(`Only a point has one longitude and latitude; this is ${geometry.type === 'Point' ? 'an empty point' : `a ${geometry.type}`}.`);
    }
    const [lng, lat] = geometry.coordinates;
    return {lng, lat};
  }

  /** The well-known text. */
  toWKT(): string {
    return this.lexical;
  }
}
