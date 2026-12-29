// Probe forms: the same small form in each window style, one question per form. Used by throwaway scripts in scratch/vertex:
//   const { probe } = require('../../scripts/vertex/probe.js');
//   probe('ord', ['text(1)= 1 1 "one"', 'text(1)= 2 1 "same index"']);          ord_only, ord_vxui, ord_rev2
//   probe('tab', [...], { styles: ['rev2'], field: false });
// Then: python scripts/vertex/native.py
const fs = require('fs'), path = require('path');

const FORMS = path.resolve(__dirname, '../../scratch/vertex/forms');
const STYLES = {
  only: ['vxdbase_winstyle= only'],
  vxui: ['vxdbase_winstyle= VXUI'],
  rev2: ['vxdbase_winstyle= VXUI', 'revision= 2'],
};

/** A group line; revision 2 takes one more number before the field indexes. */
const group = (style, indexes) => `group(1)= ${style === 'rev2' ? '0 1 0' : '0 1'} ${indexes.join(' ')}`;

/**
 * Writes scratch/vertex/forms/NAME_STYLE.vxf. `lines` is an array, or a function of the style.
 * Unless `field` is false, field(1) and its group are added: Vertex opens no form without a field.
 */
function probe(name, lines, { styles = Object.keys(STYLES), size = '22 80', field = true } = {}) {
  fs.mkdirSync(FORMS, { recursive: true });
  return styles.map(style => {
    const file = path.join(FORMS, `${name}_${style}.vxf`);
    fs.writeFileSync(file, [
      ...STYLES[style], `port_size= ${size}`, `header= "${name}"`,
      ...(field ? [`field(1)= "$PROBE" 1+4096 ${parseInt(size)} 20 10 7`, group(style, [1])] : []),
      ...(typeof lines === 'function' ? lines(style) : lines), '',
    ].join('\r\n'));
    return file;
  });
}

module.exports = { probe, group, STYLES };
