import {isTypedLiteral} from '@_linked/core/extensions/TypedLiteral';
import {
  extensionCall,
  ExpressionNode,
  ValueExpression,
  type AggregateExpression,
  type ExpressionInput,
  type TracedPath,
} from '@_linked/core/expressions/ExpressionNode';
import type {Geo} from './Geo.js';
import {wktLiteral} from './ontologies/geosparql.js';

/** A geometry to compare or combine with: a value, a property of the query, or a computed one. */
export type GeoInput = Geo | ExpressionNode | TracedPath;
/** A number, or a numeric property or expression of the query. */
export type NumberInput = number | ExpressionNode | TracedPath;

function geometry(method: string, input: GeoInput): ExpressionInput {
  if (typeof input === 'string') {
    throw new Error(`.${method}() needs a geometry, not text: Geo.fromWKT(${JSON.stringify(input)}).`);
  }
  if (!input || typeof input !== 'object' || input instanceof Date) {
    if (typeof input !== 'function') throw new Error(`.${method}() needs a geometry, not ${String(input)}.`);
  }
  if (isTypedLiteral(input) && input.datatype !== wktLiteral.id) {
    throw new Error(`.${method}() needs a geometry, not a <${input.datatype}>.`);
  }
  return input as ExpressionInput;
}

function metres(method: string, input: NumberInput, least: number): ExpressionInput {
  if (typeof input === 'number' && !(Number.isFinite(input) && input >= least)) {
    throw new Error(`.${method}() needs a distance in metres, not ${input}.`);
  }
  return input as ExpressionInput;
}

/**
 * What a geometry property answers in a query. Lengths and distances are in metres, areas in
 * square metres, over the earth's surface.
 */
export class GeoExpression extends ValueExpression<Geo> {
  private test(name: string, method: string, other: GeoInput): ValueExpression<boolean> {
    return extensionCall(ValueExpression<boolean>, `geo.${name}`, this, geometry(method, other));
  }
  private measure(name: string, ...args: ExpressionInput[]): ValueExpression<number> {
    return extensionCall(ValueExpression<number>, `geo.${name}`, this, ...args);
  }
  private shape(name: string, ...args: ExpressionInput[]): GeoExpression {
    return extensionCall(GeoExpression, `geo.${name}`, this, ...args);
  }
  private all(name: string): AggregateExpression<Geo> {
    return extensionCall(ValueExpression, `geo.${name}`, this) as unknown as AggregateExpression<Geo>;
  }

  /** At most `distance` metres apart, at their nearest points. */
  near(other: GeoInput, distance: NumberInput): ExpressionNode {
    return this.measure('distance', geometry('near', other)).lte(metres('near', distance, 0));
  }
  /** Share at least one point. What shows on a map: `.intersects(Geo.bounds(…))`. */
  intersects(other: GeoInput): ValueExpression<boolean> {
    return this.test('sfIntersects', 'intersects', other);
  }
  /** Lies in the other. The opposite of {@link encloses}. */
  within(other: GeoInput): ValueExpression<boolean> {
    return this.test('sfWithin', 'within', other);
  }
  /** Has the other inside. The opposite of {@link within}. */
  encloses(other: GeoInput): ValueExpression<boolean> {
    return this.test('sfContains', 'encloses', other);
  }
  /** Meet at their borders only. */
  touches(other: GeoInput): ValueExpression<boolean> {
    return this.test('sfTouches', 'touches', other);
  }
  /** Go through each other, as a road through a park. */
  crosses(other: GeoInput): ValueExpression<boolean> {
    return this.test('sfCrosses', 'crosses', other);
  }
  /** Two areas (or two lines) that share a part, neither inside the other. */
  overlaps(other: GeoInput): ValueExpression<boolean> {
    return this.test('sfOverlaps', 'overlaps', other);
  }
  /** Share no point. */
  disjoint(other: GeoInput): ValueExpression<boolean> {
    return this.test('sfDisjoint', 'disjoint', other);
  }
  /** Cover the same points, however they are written. */
  override equals(other: ExpressionInput): ValueExpression<boolean> {
    return this.test('sfEquals', 'equals', other as GeoInput);
  }
  override eq(other: ExpressionInput): ValueExpression<boolean> {
    return this.equals(other);
  }
  override neq(other: ExpressionInput): ExpressionNode {
    return this.equals(other).not();
  }
  override notEquals(other: ExpressionInput): ExpressionNode {
    return this.neq(other);
  }

  /** Metres between their nearest points; 0 where they meet. */
  distanceTo(other: GeoInput): ValueExpression<number> {
    return this.measure('distance', geometry('distanceTo', other));
  }
  /** Square metres. */
  area(): ValueExpression<number> {
    return this.measure('area');
  }
  /** Metres along a line. */
  length(): ValueExpression<number> {
    return this.measure('length');
  }
  /** Metres around an area. */
  perimeter(): ValueExpression<number> {
    return this.measure('perimeter');
  }

  /** The middle point. */
  centroid(): GeoExpression {
    return this.shape('centroid');
  }
  /** The smallest box around it. */
  envelope(): GeoExpression {
    return this.shape('envelope');
  }
  /** The smallest area around it without dents. */
  convexHull(): GeoExpression {
    return this.shape('convexHull');
  }
  /** Everything within `distance` metres of it. A negative distance shrinks an area. */
  buffer(distance: NumberInput): GeoExpression {
    return this.shape('buffer', metres('buffer', distance, -Infinity));
  }
  /** What both have. */
  intersection(other: GeoInput): GeoExpression {
    return this.shape('intersection', geometry('intersection', other));
  }
  /** What either has. */
  union(other: GeoInput): GeoExpression {
    return this.shape('union', geometry('union', other));
  }
  /** What this has and the other does not. */
  difference(other: GeoInput): GeoExpression {
    return this.shape('difference', geometry('difference', other));
  }

  /** Aggregate: all geometries of the group as one. */
  unionAll(): AggregateExpression<Geo> {
    return this.all('aggUnion');
  }
  /** Aggregate: the smallest box around all geometries of the group. */
  boundsAll(): AggregateExpression<Geo> {
    return this.all('aggBoundingBox');
  }
  /** Aggregate: the middle of all geometries of the group. */
  centroidAll(): AggregateExpression<Geo> {
    return this.all('aggCentroid');
  }
  /** Aggregate: the smallest area without dents around all geometries of the group. */
  convexHullAll(): AggregateExpression<Geo> {
    return this.all('aggConvexHull');
  }
}

/** The names of the methods that aggregate, which a property with many values answers too. */
export const AGGREGATE_METHODS = ['unionAll', 'boundsAll', 'centroidAll', 'convexHullAll'] as const;

/** The methods of a geometry property. */
export type GeoMethods = Pick<
  GeoExpression,
  | 'near'
  | 'intersects'
  | 'within'
  | 'encloses'
  | 'touches'
  | 'crosses'
  | 'overlaps'
  | 'disjoint'
  | 'distanceTo'
  | 'area'
  | 'length'
  | 'perimeter'
  | 'centroid'
  | 'envelope'
  | 'convexHull'
  | 'buffer'
  | 'intersection'
  | 'union'
  | 'difference'
  | (typeof AGGREGATE_METHODS)[number]
>;
