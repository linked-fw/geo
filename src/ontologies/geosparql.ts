/**
 * The GeoSPARQL 1.1 terms shapes use, each with its full IRI (suggested prefix `geo`).
 */
const iri = (name: string) => ({id: `http://www.opengis.net/ont/geosparql#${name}`});

// Classes
export const SpatialObject = iri('SpatialObject');
export const Feature = iri('Feature');
export const Geometry = iri('Geometry');

// From a feature to its geometries
export const hasGeometry = iri('hasGeometry');
export const hasDefaultGeometry = iri('hasDefaultGeometry');
export const hasCentroid = iri('hasCentroid');
export const hasBoundingBox = iri('hasBoundingBox');

// From a geometry to its text
export const hasSerialization = iri('hasSerialization');
export const asWKT = iri('asWKT');

/** The datatype of a {@link Geo} value: `@literalProperty({path: …, datatype: wktLiteral})`. */
export const wktLiteral = iri('wktLiteral');
