module.exports = function(eleventyConfig) {
  // Pass through static assets
  eleventyConfig.addPassthroughCopy("src/assets");

  // Collection of all posts sorted by date (newest first)
  eleventyConfig.addCollection("posts", function(collectionApi) {
    return collectionApi.getFilteredByTag("post").sort((a, b) => b.date - a.date);
  });

  // Category collections
  eleventyConfig.addCollection("spotify-playlists", function(collectionApi) {
    return collectionApi.getFilteredByTag("post").filter(
      item => item.data.categories && item.data.categories.includes("spotify-playlists")
    ).sort((a, b) => b.date - a.date);
  });

  eleventyConfig.addCollection("mix-tapes", function(collectionApi) {
    return collectionApi.getFilteredByTag("post").filter(
      item => item.data.categories && item.data.categories.includes("mix-tapes")
    ).sort((a, b) => b.date - a.date);
  });

  eleventyConfig.addCollection("radio-shows", function(collectionApi) {
    return collectionApi.getFilteredByTag("post").filter(
      item => item.data.categories && item.data.categories.includes("radio-shows")
    ).sort((a, b) => b.date - a.date);
  });

  // Spotify embed shortcode: converts plain playlist URLs to iframes
  eleventyConfig.addShortcode("spotify", function(url) {
    // Extract playlist ID from URL
    const match = url.match(/playlist\/([a-zA-Z0-9]+)/);
    if (match) {
      return `<iframe style="border-radius:12px" src="https://open.spotify.com/embed/playlist/${match[1]}?utm_source=generator&theme=0" width="100%" height="352" frameBorder="0" allowfullscreen="" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
    }
    return `<a href="${url}">${url}</a>`;
  });

  // Date filter
  eleventyConfig.addFilter("dateFormat", function(date) {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric', month: 'long', day: 'numeric'
    });
  });

  return {
    dir: {
      input: "src",
      output: "_site",
      includes: "_includes",
      data: "_data"
    },
    templateFormats: ["njk", "md", "html"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk"
  };
};
