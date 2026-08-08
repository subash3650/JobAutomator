import type { PlatformAdapter } from '@/src/core/state-machine/engine';
import { LinkedInAdapter } from './linkedin-adapter';
import { GreenhouseAdapter } from './greenhouse-adapter';
import { WorkdayAdapter } from './workday-adapter';
import { IndeedAdapter } from './indeed-adapter';
import { GenericAdapter } from './generic-adapter';

export function getPlatformAdapterForUrl(urlStr: string): PlatformAdapter {
  try {
    const url = new URL(urlStr);
    const host = url.hostname.toLowerCase();
    
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      return new LinkedInAdapter();
    }
    if (host === 'boards.greenhouse.io' || host.endsWith('.greenhouse.io') || host.includes('greenhouse')) {
      return new GreenhouseAdapter();
    }
    if (host.includes('workday') || host.includes('myworkday')) {
      return new WorkdayAdapter();
    }
    if (host === 'indeed.com' || host.endsWith('.indeed.com')) {
      return new IndeedAdapter();
    }
  } catch (err) {
    console.warn(`[Registry] Invalid URL for platform adapter mapping: ${urlStr}`);
  }
  return new GenericAdapter();
}
