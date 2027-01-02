import { parseDesignFileName } from './design-code-parser.ts';

const sample = parseDesignFileName('A07FBR020_247_2X28.bmp');

if (sample.designCode !== 'A07') throw new Error('Design code should be A07');
if (sample.modifierCode !== 'F') throw new Error('Modifier should be retained independently');
if (sample.colorCandidate !== 'BR') throw new Error('BR should be a provisional color candidate');
if (sample.variantCode !== '020') throw new Error('020 should remain an independent string');
if (sample.machinePatternCode !== '247') throw new Error('247 should remain raw and unchanged');
if (sample.dimensionCode !== '2X28') throw new Error('Dimension token should remain raw');
if (sample.dimensionValues?.[0] !== 2 || sample.dimensionValues?.[1] !== 28) {
  throw new Error('Dimension values should be parsed without unit conversion');
}

const unusualModifier = parseDesignFileName('A07-REVBR020_247_2X28.jpg');
if (unusualModifier.modifierCode !== '-REV') {
  throw new Error('Variable modifier must not be hardcoded to F');
}

const unknown = parseDesignFileName('design-name-final.bmp');
if (unknown.originalCode !== 'design-name-final') {
  throw new Error('Unrecognized names must still be preserved');
}
