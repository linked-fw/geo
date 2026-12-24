/**
 * Geometry in Linked queries. Importing this module adds the functions to `@_linked/core`.
 */
import './ontologies/index.js';
import './extension.js';

export {Geo, type Bounds} from './Geo.js';
export {GeoExpression, type GeoInput, type GeoMethods, type NumberInput} from './GeoExpression.js';
export type {GeoJSONGeometry, Position} from './wkt.js';
export {wktLiteral} from './ontologies/geosparql.js';
