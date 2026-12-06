import { describe, it, expect } from 'vitest';
import { xmlPretty, xmlMinify, xmlError, xmlTokens } from '../format/xml';

const two = { size: 2, tabs: false, str: '  ' };

describe('XML tools', () => {
  it('pretty-prints nested elements, keeping short text inline', () => {
    expect(xmlPretty('<?xml version="1.0"?><a><b>hi</b><c/><d></d></a>', two))
      .toBe('<?xml version="1.0"?>\n<a>\n  <b>hi</b>\n  <c/>\n  <d></d>\n</a>\n');
  });
  it('minifies', () => {
    expect(xmlMinify('<a>\n  <b>hi</b>\n</a>\n')).toBe('<a><b>hi</b></a>');
  });
  it('tokenizes comments and CDATA as single tokens', () => {
    expect(xmlTokens('<a><!-- x <y> --><![CDATA[<z>]]></a>').map(t => t.k)).toEqual(['open', 'other', 'other', 'close']);
  });
  it('reports malformed XML', () => {
    expect(xmlError('<a><b></a>')).toBeInstanceOf(Error);
    expect(xmlError('<a><b/></a>')).toBeNull();
  });
});
