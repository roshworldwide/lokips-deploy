import { useEffect } from 'react';

interface SEOProps {
  title: string;
  description: string;
  keywords?: string;
  ogImage?: string;
  canonical?: string;
}

export function SEO({
  title,
  description,
  keywords = '',
  ogImage = '/lokips-logo.jpg',
  canonical,
}: SEOProps): null {
  useEffect(() => {
    // Clear any existing title and force update
    document.title = '';
    
    // Update document title immediately
    document.title = `${title} | Lokips`;
    
    // Force title update multiple times to override caching
    setTimeout(() => {
      document.title = `${title} | Lokips`;
    }, 0);
    
    setTimeout(() => {
      document.title = `${title} | Lokips`;
    }, 100);
    
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, `${title} | Lokips`, window.location.href);
    }

    // Update or create meta tags
    const updateMetaTag = (name: string, content: string, property?: boolean) => {
      const selector = property ? `meta[property="${name}"]` : `meta[name="${name}"]`;
      let meta = document.querySelector(selector) as HTMLMetaElement;
      
      if (!meta) {
        meta = document.createElement('meta');
        if (property) {
          meta.setAttribute('property', name);
        } else {
          meta.setAttribute('name', name);
        }
        document.head.appendChild(meta);
      }
      
      meta.setAttribute('content', content);
    };

    // Basic SEO meta tags
    updateMetaTag('description', description);
    if (keywords) updateMetaTag('keywords', keywords);
    
    // Open Graph meta tags
    updateMetaTag('og:title', `${title} | Lokips`, true);
    updateMetaTag('og:description', description, true);
    updateMetaTag('og:image', ogImage, true);
    updateMetaTag('og:type', 'website', true);
    updateMetaTag('og:site_name', 'Lokips', true);
    
    // Twitter Card meta tags
    updateMetaTag('twitter:card', 'summary_large_image');
    updateMetaTag('twitter:title', `${title} | Lokips`);
    updateMetaTag('twitter:description', description);
    updateMetaTag('twitter:image', ogImage);
    
    // Canonical URL — defaults to the current path (no query/hash) so pages that
    // don't pass one explicitly still avoid duplicate-content issues.
    const canonicalHref = canonical || `${window.location.origin}${window.location.pathname}`;
    let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', canonicalHref);
    
    // Viewport meta tag (ensure it exists)
    if (!document.querySelector('meta[name="viewport"]')) {
      const viewport = document.createElement('meta');
      viewport.setAttribute('name', 'viewport');
      viewport.setAttribute('content', 'width=device-width, initial-scale=1.0');
      document.head.appendChild(viewport);
    }
  }, [title, description, keywords, ogImage, canonical]);

  return null; // This component doesn't render anything
}