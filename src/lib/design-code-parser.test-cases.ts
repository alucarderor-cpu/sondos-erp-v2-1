import { parseDesignFileName } from './design-code-parser.ts';
const cases = [
{name:'A11BR_456_2X28',design:'A11',modifier:null,color:'BR',code:'456',size:'2X28',suffix:null,machine:104,tooth:56},
{name:'A12GN_348_2X28H',design:'A12',modifier:null,color:'GN',code:'348',size:'2X28',suffix:null,machine:104,tooth:56},
{name:'A18BR_348_2X28SH',design:'A18',modifier:null,color:'BR',code:'348',size:'2X28',suffix:null,machine:103,tooth:48},
{name:'A59FGR_481_2X28SK',design:'A59',modifier:'F',color:'GR',code:'481',size:'2X28',suffix:null,machine:104,tooth:81},
{name:'A07FBR020_247_2X28.bmp',design:'A07',modifier:'F',color:'BR',code:'247',size:'2X28',suffix:null,variant:'020',machine:102,tooth:47},
{name:'A07-REVBR020_247_2X28.jpg',design:'A07',modifier:'-REV',color:'BR',code:'247',size:'2X28',suffix:null,variant:'020',machine:102,tooth:47},
];
for(const t of cases){
 const p=parseDesignFileName(t.name);
 if(p.designCode!==t.design||p.modifierCode!==t.modifier||p.colorCandidate!==t.color||p.machinePatternCode!==t.code||p.dimensionCode!==t.size||p.dimensionSuffix!==t.suffix||p.machineNumber!==t.machine||p.drawingTooth!==t.tooth) throw new Error('Parse mismatch: '+t.name);
 if('variant' in t && p.variantCode!==t.variant) throw new Error('Variant mismatch: '+t.name);
 if(p.dimensionValues?.[0]!==2||p.dimensionValues?.[1]!==28) throw new Error('Dimensions mismatch: '+t.name);
}
if(parseDesignFileName('design-name-final.bmp').originalCode!=='design-name-final') throw new Error('Unknown filename was not preserved');
