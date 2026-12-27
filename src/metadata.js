import { guides } from './guides.js';
import { origin } from './pages.js';

export function metadata(page) {
  const { title: name, intro: description } = guides[page.slug];
  const title = name + ' | Stringline';
  const url = origin + page.path;
  const schema = {
    '@context': 'https://schema.org', '@type': 'WebApplication', name, url, description,
    applicationCategory: 'MusicApplication', operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  };
  return { title, description, url, schema };
}

export function updateHead(page) {
  const { title, description, url, schema } = metadata(page);
  document.title = title;
  document.querySelector('link[rel="canonical"]').href = url;
  document.querySelector('meta[name="description"]').content = description;
  document.querySelector('meta[property="og:url"]').content = url;
  for (const [key, value] of Object.entries({ title, description })) {
    document.querySelector('meta[property="og:' + key + '"]').content = value;
    document.querySelector('meta[name="twitter:' + key + '"]').content = value;
  }
  document.querySelector('script[type="application/ld+json"]').textContent = JSON.stringify(schema);
}
