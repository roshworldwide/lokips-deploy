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
  ogImage = '/og-image.jpg',
  canonical 
}: SEOProps): null {
  useEffect(() => {
    document.title = '';
    
    document.title = `${title} | Lokips`;
    
    setTimeout(() => {
      document.title = `${title} | Lokips`;
    }, 0);
    
    setTimeout(() => {
      document.title = `${title} | Lokips`;
    }, 100);
    
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, `${title} | Lokips`, window.location.href);
    }
    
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

    updateMetaTag('description', description);
    if (keywords) updateMetaTag('keywords', keywords);
    
    updateMetaTag('og:title', `${title} | Lokips`, true);
    updateMetaTag('og:description', description, true);
    updateMetaTag('og:image', ogImage, true);
    updateMetaTag('og:type', 'website', true);
    updateMetaTag('og:site_name', 'Lokips', true);
    
    updateMetaTag('twitter:card', 'summary_large_image');
    updateMetaTag('twitter:title', `${title} | Lokips`);
    updateMetaTag('twitter:description', description);
    updateMetaTag('twitter:image', ogImage);
    
    if (canonical) {
      let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        document.head.appendChild(link);
      }
      link.setAttribute('href', canonical);
    }
    
    if (!document.querySelector('meta[name="viewport"]')) {
      const viewport = document.createElement('meta');
      viewport.setAttribute('name', 'viewport');
      viewport.setAttribute('content', 'width=device-width, initial-scale=1.0');
      document.head.appendChild(viewport);
    }
  }, [title, description, keywords, ogImage, canonical]);

  return null;
}