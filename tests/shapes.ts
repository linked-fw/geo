import {ShapeSet} from '@_linked/core/collections/ShapeSet';
import {linkedPackage} from '@_linked/core/utils/Package';
import {literalProperty, objectProperty} from '@_linked/core/shapes/SHACL';
import {Shape} from '@_linked/core/shapes/Shape';
import {type Geo, wktLiteral} from '@_linked/geo';

const {linkedShape} = linkedPackage('geo-tests');
export const NS = 'https://example.org/geo/';
const iri = (name: string) => ({id: NS + name});

@linkedShape
export class District extends Shape {
  static targetClass = iri('District');
  @literalProperty({path: iri('name'), maxCount: 1})
  get name(): string {
    return '';
  }
  @literalProperty({path: iri('boundary'), datatype: wktLiteral, maxCount: 1})
  get boundary(): Geo {
    return undefined as never;
  }
}

@linkedShape
export class Shop extends Shape {
  static targetClass = iri('Shop');
  @literalProperty({path: iri('name'), maxCount: 1})
  get name(): string {
    return '';
  }
  @literalProperty({path: iri('location'), datatype: wktLiteral, maxCount: 1})
  get location(): Geo {
    return undefined as never;
  }
  /** Where it delivers, as any number of areas. */
  @literalProperty({path: iri('delivers'), datatype: wktLiteral})
  get deliversTo(): Geo[] {
    return [];
  }
  @literalProperty({path: iri('kind'), maxCount: 1})
  get kind(): string {
    return '';
  }
  @objectProperty({path: iri('near'), shape: Shop})
  get neighbours(): ShapeSet<Shop> {
    return undefined as never;
  }
}
