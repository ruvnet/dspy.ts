import { validateEndpoint } from '../../src/lm/providers/_endpoint-guard';
import { LMError } from '../../src/lm/base';

describe('validateEndpoint', () => {
  const blocked = [
    'https://localhost/v1',
    'https://localhost./v1',
    'https://api.localhost/v1',
    'https://127.0.0.1/v1',
    'https://10.1.2.3/v1',
    'https://172.16.0.1/v1',
    'https://172.31.255.255/v1',
    'https://192.168.1.1/v1',
    'https://169.254.169.254/latest/meta-data',
    'https://0.0.0.0/v1',
    'https://100.64.0.1/v1',
    'https://100.127.255.255/v1',
    'https://2130706433/v1', // decimal form of 127.0.0.1
    'https://[::1]/v1',
    'https://[::]/v1',
    'https://[fd00::1]/v1',
    'https://[fc00::1]/v1',
    'https://[fe80::1]/v1',
    'https://[::ffff:127.0.0.1]/v1',
    'https://[::ffff:169.254.169.254]/v1',
    'https://[::ffff:10.0.0.1]/v1',
  ];

  it.each(blocked)('blocks %s', (endpoint) => {
    expect(() => validateEndpoint(endpoint)).toThrow(LMError);
  });

  const allowed = [
    'https://api.openai.com/v1',
    'https://openrouter.ai/api/v1',
    'https://8.8.8.8/v1',
    'https://172.15.0.1/v1',
    'https://172.32.0.1/v1',
    'https://100.63.255.255/v1',
    'https://100.128.0.1/v1',
    'https://169.253.0.1/v1',
    'https://[2606:4700:4700::1111]/v1',
    'https://[::ffff:8.8.8.8]/v1',
  ];

  it.each(allowed)('allows %s', (endpoint) => {
    expect(() => validateEndpoint(endpoint)).not.toThrow();
  });

  it('rejects non-HTTPS and malformed URLs', () => {
    expect(() => validateEndpoint('http://api.openai.com/v1')).toThrow(/HTTPS/);
    expect(() => validateEndpoint('not a url')).toThrow(/Invalid endpoint/);
  });
});
