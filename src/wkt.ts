/**
 * Well-Known Text (the lexical form of `geo:wktLiteral`) to GeoJSON geometry and back.
 */

/** Longitude, latitude and an optional height in metres, as GeoJSON orders them. */
export type Position = number[];

/** A GeoJSON geometry (RFC 7946). Assignable to and from the types of `@types/geojson`. */
export type GeoJSONGeometry =
  | {type: 'Point'; coordinates: Position}
  | {type: 'MultiPoint'; coordinates: Position[]}
  | {type: 'LineString'; coordinates: Position[]}
  | {type: 'MultiLineString'; coordinates: Position[][]}
  | {type: 'Polygon'; coordinates: Position[][]}
  | {type: 'MultiPolygon'; coordinates: Position[][][]}
  | {type: 'GeometryCollection'; geometries: GeoJSONGeometry[]};

const CRS84 = 'http://www.opengis.net/def/crs/OGC/1.3/CRS84';
/** WGS 84 written latitude first, as its definition says. */
const EPSG_4326 = /^https?:\/\/www\.opengis\.net\/def\/crs\/EPSG\/[^/]+\/4326$/;

const TYPES = {
  POINT: 'Point',
  MULTIPOINT: 'MultiPoint',
  LINESTRING: 'LineString',
  MULTILINESTRING: 'MultiLineString',
  POLYGON: 'Polygon',
  MULTIPOLYGON: 'MultiPolygon',
  GEOMETRYCOLLECTION: 'GeometryCollection',
} as const;
type Tag = keyof typeof TYPES;

/** How deep the coordinates of a type nest: a list of positions is 1. */
const DEPTH = {Point: 0, MultiPoint: 1, LineString: 1, MultiLineString: 2, Polygon: 2, MultiPolygon: 3} as const;

/** Collections may nest; a depth no real geometry has must not exhaust the stack. */
const MAX_NESTING = 64;

const TOKEN = /\s*(?:([A-Za-z]+)|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|([(),]))/y;

export function parseWKT(text: string): GeoJSONGeometry {
  let at = 0;
  let latitudeFirst = false;
  const crs = /^\s*<([^>]*)>/.exec(text);
  if (crs) {
    at = crs[0].length;
    if (EPSG_4326.test(crs[1])) latitudeFirst = true;
    else if (crs[1] !== CRS84) {
      throw new Error(`Cannot read a geometry in the reference system <${crs[1]}> as longitude and latitude.`);
    }
  }

  const fail = (expected: string): never => {
    const found = text.slice(at).trim().slice(0, 20);
    throw new Error(`Not well-known text: expected ${expected} at ${found ? `'${found}'` : 'the end'}.`);
  };
  type Token = {word?: string; number?: number; mark?: string; end: number};
  const peek = (): Token | undefined => {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(text);
    if (!match) return undefined;
    const end = TOKEN.lastIndex;
    if (match[1]) return {word: match[1].toUpperCase(), end};
    if (match[2]) return {number: Number(match[2]), end};
    return {mark: match[3], end};
  };
  const takeMark = (mark: string): boolean => {
    const token = peek();
    if (token?.mark !== mark) return false;
    at = token.end;
    return true;
  };
  const expectMark = (mark: string) => {
    if (!takeMark(mark)) fail(`'${mark}'`);
  };
  const takeWord = (...words: string[]): string | undefined => {
    const token = peek();
    if (!token?.word || !words.includes(token.word)) return undefined;
    at = token.end;
    return token.word;
  };

  /** One item or more, separated by commas, in brackets; or EMPTY. */
  const list = <T>(item: () => T): T[] => {
    if (takeWord('EMPTY')) return [];
    expectMark('(');
    const items = [item()];
    while (takeMark(',')) items.push(item());
    expectMark(')');
    return items;
  };

  const geometry = (nesting: number): GeoJSONGeometry => {
    if (nesting > MAX_NESTING) throw new Error('A geometry collection nested too deeply.');
    const token = peek();
    const word = token?.word ?? fail('a geometry type');
    // `POINT Z (…)`, and `POINTZ(…)` as some writers put it
    const tag = (Object.keys(TYPES) as Tag[]).find((t) => word === t || (word.startsWith(t) && /^(Z|M|ZM)$/.test(word.slice(t.length))));
    if (!tag) return fail('a geometry type');
    at = token!.end;
    const dimensions = word.slice(tag.length) || takeWord('Z', 'M', 'ZM') || '';
    const measured = dimensions.endsWith('M');
    const size = dimensions ? 2 + dimensions.length : undefined;

    const position = (): Position => {
      const numbers: number[] = [];
      for (let token = peek(); token?.number !== undefined; token = peek()) {
        numbers.push(token.number);
        at = token.end;
      }
      if (size === undefined ? numbers.length < 2 || numbers.length > 3 : numbers.length !== size) {
        return fail(`${size ?? 2} coordinates`);
      }
      // GeoJSON has no measure
      if (measured) numbers.pop();
      if (latitudeFirst) [numbers[0], numbers[1]] = [numbers[1], numbers[0]];
      return numbers;
    };
    const bracketed = (): Position => {
      if (takeWord('EMPTY')) return [];
      expectMark('(');
      const p = position();
      expectMark(')');
      return p;
    };
    const lines = () => list(() => list(position));

    const type = TYPES[tag];
    switch (type) {
      case 'Point':
        return {type, coordinates: bracketed()};
      case 'MultiPoint':
        // `MULTIPOINT ((1 2), (3 4))`, and `MULTIPOINT (1 2, 3 4)` as older writers put it
        return {type, coordinates: list(() => (peek()?.number === undefined ? bracketed() : position()))};
      case 'LineString':
        return {type, coordinates: list(position)};
      case 'MultiLineString':
      case 'Polygon':
        return {type, coordinates: lines()};
      case 'MultiPolygon':
        return {type, coordinates: list(lines)};
      case 'GeometryCollection':
        return {type, geometries: list(() => geometry(nesting + 1))};
    }
  };

  const result = geometry(0);
  if (text.slice(at).trim()) fail('the end');
  return result;
}

const TAGS = Object.fromEntries(Object.entries(TYPES).map(([tag, type]) => [type, tag])) as Record<
  GeoJSONGeometry['type'],
  Tag
>;

/** Without an exponent, which not every store reads. */
function numberText(n: number): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`A coordinate must be a finite number, not ${String(n)}.`);
  const text = String(n);
  if (!text.includes('e')) return text;
  if (Math.abs(n) >= 1) throw new Error(`The coordinate ${text} is out of range.`);
  return n.toFixed(20).replace(/\.?0+$/, '').replace(/^-0$/, '0');
}

export function writeWKT(geometry: GeoJSONGeometry, nesting = 0): string {
  const type = geometry?.type;
  const tag = Object.prototype.hasOwnProperty.call(TAGS, type ?? '') ? TAGS[type] : undefined;
  if (!tag) throw new Error(`Not a GeoJSON geometry: its type is ${JSON.stringify(type)}.`);
  if (nesting > MAX_NESTING) throw new Error('A geometry collection nested too deeply.');
  if (geometry.type === 'GeometryCollection') {
    if (!Array.isArray(geometry.geometries)) throw new Error('A GeoJSON GeometryCollection needs `geometries`.');
    if (geometry.geometries.length === 0) return `${tag} EMPTY`;
    return `${tag} (${geometry.geometries.map((g) => writeWKT(g, nesting + 1)).join(', ')})`;
  }

  let size = 0;
  const position = (value: unknown): string => {
    if (!Array.isArray(value) || value.length < 2) throw new Error(`Not a GeoJSON position: ${JSON.stringify(value)}.`);
    // RFC 7946: anything after the height has no meaning
    const numbers = value.slice(0, 3);
    size ||= numbers.length;
    if (numbers.length !== size) throw new Error('Some positions of the geometry have a height and some have none.');
    const text = numbers.map(numberText);
    if (Math.abs(numbers[1]) > 90) {
      throw new Error(`The latitude ${numbers[1]} is not between -90 and 90. A position is [longitude, latitude].`);
    }
    return text.join(' ');
  };
  const write = (value: unknown, depth: number): string => {
    if (!Array.isArray(value)) throw new Error(`A GeoJSON ${geometry.type} with malformed coordinates.`);
    if (value.length === 0) return 'EMPTY';
    if (depth === 0) return `(${position(value)})`;
    return `(${value.map((v) => (depth === 1 && geometry.type !== 'MultiPoint' ? position(v) : write(v, depth - 1))).join(', ')})`;
  };
  const body = write(geometry.coordinates, DEPTH[geometry.type]);
  return `${tag}${size === 3 ? ' Z' : ''} ${body}`;
}
