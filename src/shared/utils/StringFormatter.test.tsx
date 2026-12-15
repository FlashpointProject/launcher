import { render } from '@testing-library/react';
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { getDefaultLocalization } from '../lang';
import { formatString } from './StringFormatter';
import { splitVariableString } from './VariableString';

describe('formatString', () => {
  it('replaces indexed placeholders and preserves surrounding text', () => {
    expect(formatString('Hello {0}, you have {1} messages, {0}.', 'Sam', '3')).toBe('Hello Sam, you have 3 messages, Sam.');
  });

  it('renders React elements as placeholder values', () => {
    const formatted = formatString('Press {0} to continue.', React.createElement('strong', null, 'Start'));
    const { container } = render(<>{formatted}</>);

    expect(container.innerHTML).toBe('Press <strong>Start</strong> to continue.');
  });

  it('throws when a placeholder has no matching argument', () => {
    expect(() => formatString('Hello {0}.')).toThrow('Index out of bounds');
  });
});

describe('splitVariableString', () => {
  it('splits the default download status template into format parts', () => {
    const template = getDefaultLocalization().app.downloadStatus;

    expect(splitVariableString(template, { openChar: '{', closeChar: '}' })).toEqual([
      'DL: ',
      '0',
      '/s, ',
      '1',
      '/',
      '2',
    ]);
  });
});
