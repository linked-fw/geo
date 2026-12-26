import {registerQueryExtension} from '@_linked/core/extensions/queryExtensions';
import {Geo} from './Geo.js';
import {AGGREGATE_METHODS, GeoExpression, type GeoMethods} from './GeoExpression.js';
import {wktLiteral} from './ontologies/geosparql.js';

declare module '@_linked/core/extensions/queryExtensions' {
  interface LinkedExtensions {
    geo: {value: Geo; methods: GeoMethods};
  }
}

const FUNCTION = 'http://www.opengis.net/def/function/geosparql/';
const METRE = 'http://www.opengis.net/def/uom/OGC/1.0/metre';

const plain = [
  'sfEquals', 'sfDisjoint', 'sfIntersects', 'sfTouches', 'sfCrosses', 'sfWithin', 'sfContains', 'sfOverlaps',
  'centroid', 'envelope', 'convexHull', 'intersection', 'union', 'difference',
];
const inMetres = ['distance', 'buffer', 'area', 'length', 'perimeter'];
const aggregates = ['aggUnion', 'aggBoundingBox', 'aggCentroid', 'aggConvexHull'];

registerQueryExtension({
  name: 'geo',
  functions: Object.fromEntries([
    ...plain.map((name) => [name, {iri: FUNCTION + name}]),
    ...inMetres.map((name) => [name, {iri: FUNCTION + name, trailing: [METRE]}]),
  ]),
  aggregates: Object.fromEntries(aggregates.map((name) => [name, {iri: FUNCTION + name}])),
  datatypes: [
    {datatype: wktLiteral.id, parse: (wkt) => new Geo(wkt), expression: GeoExpression, aggregateMethods: AGGREGATE_METHODS},
  ],
});
