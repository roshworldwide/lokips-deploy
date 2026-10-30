import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link2, Check } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface ShareDropdownProps {
  isOpen: boolean;
  onClose: () => void;
  itemUrl: string;
  buttonRef: React.RefObject<HTMLButtonElement>;
}

export function ShareDropdown({ isOpen, onClose, itemUrl, buttonRef }: ShareDropdownProps) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [showAbove, setShowAbove] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Always show dropdown above the button to prevent overlapping with next post
  useEffect(() => {
    if (isOpen) {
      setShowAbove(true);
    }
  }, [isOpen]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    
    function handleClickOutside(e: MouseEvent | TouchEvent) {
      if (
        dropdownRef.current && 
        !dropdownRef.current.contains(e.target as Node) &&
        buttonRef.current && 
        !buttonRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    }
    
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen, onClose, buttonRef]);

  const handleCopyLink = async (e: React.MouseEvent) => {
    e.stopPropagation();
    
    try {
      await navigator.clipboard.writeText(itemUrl);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        onClose();
      }, 1000);
      console.log('📋 Link copied to clipboard:', itemUrl);
    } catch (error) {
      console.error('Failed to copy link:', error);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={dropdownRef}
          initial={{ opacity: 0, scale: 0.95, y: showAbove ? 10 : -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: showAbove ? 10 : -10 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          className={`
            absolute z-[9999] 
            ${showAbove ? 'bottom-full mb-2' : 'top-full mt-2'}
            left-0
            bg-background 
            border border-border 
            rounded-xl 
            shadow-2xl 
            overflow-hidden
            min-w-[200px]
          `}
          style={{
            boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(0, 0, 0, 0.05)'
          }}
        >
          <button
            onClick={handleCopyLink}
            className="
              w-full 
              flex items-center gap-3 
              px-4 py-3 
              text-left 
              hover:bg-accent/50 
              transition-colors
              text-foreground
              font-medium
            "
          >
            {copied ? (
              <>
                <Check className="w-5 h-5 text-green-500 flex-shrink-0" />
                <span className="text-green-500">{t('feed.copied', 'Copied!')}</span>
              </>
            ) : (
              <>
                <Link2 className="w-5 h-5 flex-shrink-0" />
                <span>{t('feed.copy_link', 'Copy link')}</span>
              </>
            )}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
