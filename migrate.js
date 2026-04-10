#!/usr/bin/env node

/**
 * WordPress to 11ty Migration Script
 *
 * Fetches all posts and pages from the WordPress REST API at
 * music.steelwagstaff.info and writes them as Markdown files
 * under src/posts/ and src/pages/.
 *
 * Usage: node migrate.js
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

const WP_BASE = 'https://music.steelwagstaff.info';
const POSTS_DIR = path.join(__dirname, 'src', 'posts');
const PAGES_DIR = path.join(__dirname, 'src', 'pages');
const IMAGES_DIR = path.join(__dirname, 'src', 'assets', 'images', 'posts');

// Category ID → slug map (from WP REST API)
const CATEGORY_MAP = {
  2: 'mix-tapes',
  3: 'radio-shows',
  4: 'spotify-playlists'
};

function fetch(url) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    mod.get(url, { headers: { 'User-Agent': 'WP-11ty-migrator/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(fetch(res.headers.location));
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ data, headers: res.headers, statusCode: res.statusCode }));
    }).on('error', reject);
  });
}

function fetchBinary(url, dest) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    mod.get(url, { headers: { 'User-Agent': 'WP-11ty-migrator/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(fetchBinary(res.headers.location, dest));
      }
      if (res.statusCode !== 200) {
        return resolve(null); // skip missing images
      }
      const file = fs.createWriteStream(dest);
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(dest); });
    }).on('error', reject);
  });
}

function decodeHtml(html) {
  return html
    .replace(/&#8211;/g, '\u2013')
    .replace(/&#8212;/g, '\u2014')
    .replace(/&#8216;/g, '\u2018')
    .replace(/&#8217;/g, '\u2019')
    .replace(/&#8220;/g, '\u201C')
    .replace(/&#8221;/g, '\u201D')
    .replace(/&#038;/g, '&')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&hellip;/g, '\u2026')
    .replace(/&#8230;/g, '\u2026');
}

function cleanContent(html) {
  let content = html;

  // Remove WordPress sharing buttons
  content = content.replace(/<div class="sharedaddy[\s\S]*?<\/div><\/div><\/div>/g, '');

  // Convert Spotify plain links to embed iframes
  content = content.replace(
    /<a href="(https:\/\/open\.spotify\.com\/playlist\/[^"]+)">[^<]*<\/a>/g,
    (match, url) => {
      const playlistMatch = url.match(/playlist\/([a-zA-Z0-9]+)/);
      if (playlistMatch) {
        return `<iframe style="border-radius:12px" src="https://open.spotify.com/embed/playlist/${playlistMatch[1]}?utm_source=generator&theme=0" width="100%" height="352" frameBorder="0" allowfullscreen="" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
      }
      return match;
    }
  );

  // Convert Spotify album links to embeds
  content = content.replace(
    /<a href="(https:\/\/open\.spotify\.com\/album\/[^"]+)">[^<]*<\/a>/g,
    (match, url) => {
      const albumMatch = url.match(/album\/([a-zA-Z0-9]+)/);
      if (albumMatch) {
        return `<iframe style="border-radius:12px" src="https://open.spotify.com/embed/album/${albumMatch[1]}?utm_source=generator&theme=0" width="100%" height="352" frameBorder="0" allowfullscreen="" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
      }
      return match;
    }
  );

  // Clean up WordPress-specific markup
  content = content.replace(/<!-- .* -->/g, '');

  // Decode HTML entities
  content = decodeHtml(content);

  return content.trim();
}

async function getMediaUrl(mediaId) {
  if (!mediaId) return null;
  try {
    const res = await fetch(`${WP_BASE}/wp-json/wp/v2/media/${mediaId}?_fields=source_url`);
    const media = JSON.parse(res.data);
    return media.source_url || null;
  } catch {
    return null;
  }
}

async function downloadImage(imageUrl) {
  if (!imageUrl) return null;
  const filename = path.basename(new URL(imageUrl).pathname);
  const dest = path.join(IMAGES_DIR, filename);

  if (fs.existsSync(dest)) {
    return `/assets/images/posts/${filename}`;
  }

  const result = await fetchBinary(imageUrl, dest);
  if (result) {
    return `/assets/images/posts/${filename}`;
  }
  return imageUrl; // fallback to remote URL
}

async function fetchAllPosts() {
  const allPosts = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages) {
    const url = `${WP_BASE}/wp-json/wp/v2/posts?per_page=100&page=${page}&_fields=id,slug,title,date,content,categories,featured_media`;
    console.log(`  Fetching posts page ${page}...`);
    const res = await fetch(url);
    totalPages = parseInt(res.headers['x-wp-totalpages'] || '1', 10);
    const posts = JSON.parse(res.data);
    allPosts.push(...posts);
    page++;
  }

  return allPosts;
}

async function fetchAllPages() {
  const url = `${WP_BASE}/wp-json/wp/v2/pages?per_page=100&_fields=id,slug,title,date,content`;
  console.log('  Fetching pages...');
  const res = await fetch(url);
  return JSON.parse(res.data);
}

function writePost(post, localImage) {
  const title = decodeHtml(post.title.rendered);
  const date = post.date.split('T')[0];
  const slug = post.slug;
  const categories = (post.categories || []).map(id => CATEGORY_MAP[id]).filter(Boolean);
  const content = cleanContent(post.content.rendered);

  let frontmatter = `---\nlayout: layouts/post.njk\ntitle: "${title.replace(/"/g, '\\"')}"\ndate: ${date}\ntags:\n  - post\npermalink: /${slug}/\n`;

  if (categories.length > 0) {
    frontmatter += `categories:\n`;
    categories.forEach(cat => { frontmatter += `  - ${cat}\n`; });
  }

  if (localImage) {
    frontmatter += `featured_image: ${localImage}\n`;
  }

  frontmatter += `---\n\n`;

  const filePath = path.join(POSTS_DIR, `${slug}.md`);
  fs.writeFileSync(filePath, frontmatter + content);
  return filePath;
}

function writePage(page) {
  const title = decodeHtml(page.title.rendered);
  const slug = page.slug;
  const content = cleanContent(page.content.rendered);

  const frontmatter = `---\nlayout: layouts/page.njk\ntitle: "${title.replace(/"/g, '\\"')}"\npermalink: /${slug}/\n---\n\n`;

  const filePath = path.join(PAGES_DIR, `${slug}.md`);
  fs.writeFileSync(filePath, frontmatter + content);
  return filePath;
}

async function main() {
  console.log('🎵 WordPress → 11ty Migration for Steel\'s Magnolias');
  console.log('='.repeat(50));

  // Create directories
  [POSTS_DIR, PAGES_DIR, IMAGES_DIR].forEach(dir => {
    fs.mkdirSync(dir, { recursive: true });
  });

  // Fetch all posts
  console.log('\n📄 Fetching posts...');
  const posts = await fetchAllPosts();
  console.log(`  Found ${posts.length} posts`);

  // Download featured images and write posts
  console.log('\n📸 Downloading featured images & writing posts...');
  let imageCount = 0;
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    let localImage = null;

    if (post.featured_media) {
      const mediaUrl = await getMediaUrl(post.featured_media);
      if (mediaUrl) {
        localImage = await downloadImage(mediaUrl);
        if (localImage && localImage.startsWith('/assets')) imageCount++;
      }
    }

    writePost(post, localImage);
    if ((i + 1) % 25 === 0) {
      console.log(`  Processed ${i + 1}/${posts.length} posts...`);
    }
  }
  console.log(`  ✅ Wrote ${posts.length} posts (${imageCount} images downloaded)`);

  // Fetch and write pages
  console.log('\n📃 Fetching pages...');
  const pages = await fetchAllPages();
  console.log(`  Found ${pages.length} pages`);
  pages.forEach(p => writePage(p));
  console.log(`  ✅ Wrote ${pages.length} pages`);

  console.log('\n🎉 Migration complete!');
  console.log(`  Posts: ${posts.length} → src/posts/`);
  console.log(`  Pages: ${pages.length} → src/pages/`);
  console.log(`  Images: ${imageCount} → src/assets/images/posts/`);
  console.log('\nNext steps:');
  console.log('  npm run dev    # Start the dev server');
  console.log('  npm run build  # Build for production');
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
