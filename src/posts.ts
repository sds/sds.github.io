import { getCollection } from 'astro:content';

const shortDate = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

export const formatDate = (date: Date) => shortDate.format(date);

export async function getPosts() {
  const entries = await getCollection('posts');
  return entries.map((entry) => {
    const dateStamp = entry.id.slice(0, 10);
    const slug = entry.id.slice(11);
    const date = entry.data.published ?? new Date(dateStamp + 'T00:00:00Z');
    const legacyPath = dateStamp.replaceAll('-', '/') + '/' + slug;
    return {
      entry,
      date,
      slug,
      legacyPath,
      url: entry.data.source ? `/writing/${slug}.html` : `/${legacyPath}.html`,
      ...entry.data,
    };
  }).sort((a, b) => b.date.getTime() - a.date.getTime());
}

export type Post = Awaited<ReturnType<typeof getPosts>>[number];
