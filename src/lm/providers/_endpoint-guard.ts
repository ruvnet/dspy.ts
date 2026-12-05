/**
 * Shared SSRF guard for LM provider endpoints.
 *
 * Used by every provider so the check lives in one place.
 */

import { isIP } from 'node:net';
import { LMError } from '../base';

/**
 * True when a dotted-quad IPv4 address is loopback, private, link-local
 * (cloud metadata), carrier-grade NAT, or in the "this network" block.
 */
function isPrivateIPv4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 || // 10.0.0.0/8
    a === 127 || // 127.0.0.0/8
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10
    (a === 169 && b === 254) || // 169.254.0.0/16
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
    (a === 192 && b === 168) // 192.168.0.0/16
  );
}

/**
 * Expand a valid IPv6 literal into its eight 16-bit groups. An embedded
 * dotted-quad tail (e.g. ::ffff:127.0.0.1) is converted into two groups.
 */
function ipv6Groups(ip: string): number[] {
  let text = ip;
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  if (tail.includes('.')) {
    const [a, b, c, d] = tail.split('.').map(Number);
    text =
      text.slice(0, lastColon + 1) +
      ((a << 8) | b).toString(16) +
      ':' +
      ((c << 8) | d).toString(16);
  }
  const [head, rest] = text.split('::');
  const headGroups = head ? head.split(':') : [];
  const restGroups = rest === undefined ? [] : rest ? rest.split(':') : [];
  const fill = new Array(8 - headGroups.length - restGroups.length).fill('0');
  return [...headGroups, ...fill, ...restGroups].map((g) => parseInt(g, 16));
}

function isPrivateIPv6(ip: string): boolean {
  const g = ipv6Groups(ip);
  // ::/96 covers :: and ::1; ::ffff:0:0/96 is IPv4-mapped. Both embed an IPv4
  // address in the last 32 bits, which gets the IPv4 range check.
  const embedsV4 =
    g.slice(0, 5).every((x) => x === 0) && (g[5] === 0 || g[5] === 0xffff);
  if (embedsV4) {
    const v4 = [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff].join('.');
    return isPrivateIPv4(v4);
  }
  return (
    (g[0] & 0xfe00) === 0xfc00 || // fc00::/7 unique local
    (g[0] & 0xffc0) === 0xfe80 // fe80::/10 link-local
  );
}

/**
 * Validate that an LM API endpoint URL uses HTTPS and does not point at a
 * private, loopback or link-local address. This prevents SSRF when callers
 * supply a custom endpoint at runtime.
 *
 * Only literal hosts are checked: a public hostname that later resolves to a
 * private address (DNS rebinding) is not detected here.
 *
 * Callers that genuinely need to talk to a local mock server in tests should
 * pass their endpoint through an explicit allow-list rather than bypassing
 * this check.
 */
export function validateEndpoint(endpoint: string): void {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new LMError(`Invalid endpoint URL: ${endpoint}`, 'INVALID_CONFIG');
  }
  if (url.protocol !== 'https:') {
    throw new LMError(
      `Endpoint must use HTTPS. Got: ${url.protocol}`,
      'INVALID_CONFIG'
    );
  }
  // WHATWG URL returns IPv6 hosts in brackets ("[::1]"); strip them, and the
  // trailing root dot ("localhost.") that would otherwise dodge the name check.
  const host = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  const family = isIP(host);
  const isPrivate =
    family === 4
      ? isPrivateIPv4(host)
      : family === 6
        ? isPrivateIPv6(host)
        : host === 'localhost' || host.endsWith('.localhost');
  if (isPrivate) {
    throw new LMError(
      `Endpoint must not resolve to a private or loopback address. Got: ${host}`,
      'INVALID_CONFIG'
    );
  }
}
