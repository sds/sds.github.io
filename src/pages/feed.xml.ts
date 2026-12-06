import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { render } from 'astro:content';
import { getPosts } from '../posts';

export async function GET({ site }: APIContext) {
  const container = await AstroContainer.create();
  const posts = await getPosts();
  const items = await Promise.all(posts.map(async (post) => {
    const { Content } = await render(post.entry);
    const url = new URL(post.url, site);
    const html = await container.renderToString(Content, { request: new Request(url) });
    return {
      title: post.title,
      description: post.description,
      link: post.url,
      pubDate: post.date,
      categories: post.tags,
      content: html.replace(
        /\b(href|src)="(\/(?!\/)[^"]*|#[^"]*)"/g,
        (_, attribute, path) => `${attribute}="${new URL(path, url).href}"`,
      ),
    };
  }));

  return rss({
    title: 'Shane da Silva',
    description: 'Coding by the woods',
    site: site!,
    items,
    trailingSlash: false,
  });
}
