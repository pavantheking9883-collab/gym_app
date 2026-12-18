import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@gym/ui', '@gym/localization', '@gym/types', '@gym/api-client'],
};

export default nextConfig;
