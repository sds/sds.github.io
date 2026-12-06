import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    published: z.coerce.date().optional(),
    source: z.url().optional(),
    sourceLabel: z.string().default('Paragraph'),
    image: z.string().optional(),
    tags: z.array(z.string()).optional(),
  }),
});

export const collections = { posts };
