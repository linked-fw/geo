import {registerOntologies} from '../package.js';
import * as geosparql from './geosparql.js';

registerOntologies(
  [
    {
      name: 'geosparql',
      namespace: 'http://www.opengis.net/ont/geosparql#',
      terms: geosparql,
      suggestedPrefix: 'geo',
    },
  ],
  import.meta.url,
);
