/**
 * Central project metadata for the Settings About footer.
 */
const repo = 'tipsoup/miliastra-creator-insights';

export const PROJECT_META = {
  version: '2.3.0',
  license: 'MIT',
  authorName: '@tipsoup',
  authorGithubUrl: 'https://github.com/tipsoup',
  repositoryUrl: `https://github.com/${repo}`,
  issuesUrl: `https://github.com/${repo}/issues/new`,
  releasesUrl: `https://github.com/${repo}/releases`,
  latestReleaseApi: `https://api.github.com/repos/${repo}/releases/latest`,
} as const;
