const governmentDomains = [
  'canada.ca',
  'europa.eu',
  'bund.de',
  'service-public.fr',
  'gov',
  'gov.uk',
  'gov.au',
  'govt.nz',
  'gouv.fr',
  'gob.mx',
  'gov.in',
  'gov.br',
  'gov.za',
  'gov.sg',
  'gov.ph',
  'gov.my',
  'gov.ng',
  'gc.ca',
  'go.jp',
  'go.kr',
  'gov.cn',
  'gov.tw',
  'gov.hk',
  'gov.pk',
  'gov.bd',
  'gov.gh',
  'gov.ke',
  'gov.eg',
  'gov.tr',
  'mil',
];

export function formatSourcePageDate(pageAge) {
  if (typeof pageAge !== 'string' || !pageAge.trim()) return '';
  const value = pageAge.trim();
  const date = value.match(/^(\d{4}-\d{2}-\d{2})(?:T.*)?$/)?.[1];
  const timestamp = Date.parse(value);
  const dayTimestamp = date ? Date.parse(date) : Number.NaN;
  if (
    !Number.isFinite(timestamp)
    || !Number.isFinite(dayTimestamp)
    || new Date(dayTimestamp).toISOString().slice(0, 10) !== date
  ) return '';
  return date;
}

export function isGovernmentDomain(hostname) {
  if (typeof hostname !== 'string') return false;
  const normalizedHostname = hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  return governmentDomains.some((domain) => (
    normalizedHostname === domain || normalizedHostname.endsWith(`.${domain}`)
  ));
}

export function prioritizeOfficialSources(sources) {
  return sources
    .map((source, index) => ({ source, index }))
    .sort((left, right) => (
      Number(Boolean(right.source.isGovernmentSource)) - Number(Boolean(left.source.isGovernmentSource))
      || left.index - right.index
    ))
    .map(({ source }) => source);
}
